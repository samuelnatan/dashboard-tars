# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Processamento de áudio na GPU (PyTorch ROCm).

Uso:
  python audio_gpu.py normalizar <entrada.wav 48k mono> <saida.wav> <cortar_silencios 0|1> <saida.json>
  python audio_gpu.py mixar <voz.wav 48k mono> <musica.wav qualquer taxa> <saida.wav> <volume_db>

normalizar: loudness integrada ITU-R BS.1770 (ponderação K por FFT, janelas com
gate) até -14 LUFS (unidade de volume percebido), teto de pico -1,5 dBFS, e
encurtamento de pausas > 0,7 s para 0,35 s.
mixar: trilha em loop que abaixa sozinha quando há voz (envelope calculado na GPU).
efeitos: <entrada.wav> <eventos.json> <saida.wav> — sons sintetizados (sons_gpu.py) ou importados, nos instantes dados.
"""
import json
import math
import sys
import wave

import numpy as np
import torch
import render_gpu  # noqa: E402,F401  (ao importar: espera a GPU dormindo, sem girar um núcleo)
import torch.nn.functional as F

DEV, SR = render_gpu.DEV, 48000  # "cpu" só no modo PC fraco; fora dele, sem placa o render_gpu já parou com ERRO_GPU


def ler(caminho, mono=False):
    """Lê WAV 16 bits de qualquer taxa; reamostra para 48 kHz na GPU (FFT)."""
    with wave.open(caminho, "rb") as w:
        sr, ch = w.getframerate(), w.getnchannels()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    t = torch.from_numpy(x.astype(np.float32) / 32768).to(DEV).view(-1, ch).T  # (ch, n)
    if mono and ch > 1:
        t = t.mean(0, keepdim=True)
    if sr != SR:
        n, n_novo = t.shape[-1], int(round(t.shape[-1] * SR / sr))
        # completa com silêncio até L·2^k (saída M·2^k): tamanho que a FFT da placa já sabe calcular. No tamanho exato da
        # música ela compilava o cálculo a cada vídeo (41,8 s na música de um vídeo, 8,3 s na narração; agora 4,4 s e 1,8 s)
        g = math.gcd(sr, SR)
        L, M = sr // g, SR // g
        k2 = 1 << max(0, math.ceil(math.log2(-(-n // L))))
        espec = torch.fft.rfft(F.pad(t.double(), (0, L * k2 - n)), dim=-1)
        k = M * k2 // 2 + 1
        espec = espec[:, :k] if espec.shape[-1] >= k else F.pad(espec, (0, k - espec.shape[-1]))
        t = (torch.fft.irfft(espec, n=M * k2, dim=-1)[:, :n_novo] * (M / L)).float()
    return t


def gravar(caminho, x):
    pcm = (x.clamp(-1, 1) * 32767).round().to(torch.int16).T.contiguous().cpu().numpy()
    with wave.open(caminho, "wb") as w:
        w.setnchannels(x.shape[0])
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def biquad_resp(b, a, n):
    """Resposta em frequência de um biquad avaliada na grade da rFFT."""
    w = torch.linspace(0, torch.pi, n // 2 + 1, device=DEV, dtype=torch.float64)
    z = torch.exp(-1j * w)
    return (b[0] + b[1] * z + b[2] * z ** 2) / (a[0] + a[1] * z + a[2] * z ** 2)


def _tamanho_fft(n: int) -> int:
    """Menor tamanho >= n só com fatores 2, 3 e 5: a FFT da placa calcula direto. Depois do corte de pausas o tamanho é
    qualquer (com fator primo grande) e a cuFFT em double falhava (CUFFT_INTERNAL_ERROR) em narração longa numa placa de 4 GB."""
    melhor = 1 << max(0, (n - 1).bit_length())
    p5 = 1
    while p5 < melhor:
        p35 = p5
        while p35 < melhor:
            m = p35
            while m < n:
                m *= 2
            melhor = min(melhor, m)
            p35 *= 3
        p5 *= 5
    return melhor


def lufs(x: torch.Tensor) -> float:
    n = x.shape[-1]
    nf = _tamanho_fft(n)  # completa com silêncio; o resultado é cortado em n, então não entra na medida
    # coeficientes BS.1770 a 48 kHz (pré-filtro de prateleira + passa-altas RLB)
    h = biquad_resp([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585], nf) * \
        biquad_resp([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621], nf)
    y = torch.fft.irfft(torch.fft.rfft(x.double(), n=nf) * h, n=nf)[..., :n].float()
    bloco, passo = int(0.4 * SR), int(0.1 * SR)
    if n < bloco:
        return -70.0
    ms = F.avg_pool1d((y ** 2)[None], bloco, passo)[0].sum(0)  # soma dos canais
    l = -0.691 + 10 * torch.log10(ms + 1e-12)
    ms = ms[l > -70]
    if len(ms) == 0:
        return -70.0
    rel = -0.691 + 10 * torch.log10(ms.mean()) - 10
    l2 = -0.691 + 10 * torch.log10(ms + 1e-12)
    return float(-0.691 + 10 * torch.log10(ms[l2 > rel].mean()))


def limitar(x: torch.Tensor, teto_db: float = -1.5) -> torch.Tensor:
    """Limitador de pico com antecipação de 5 ms e soltura de ~60 ms: só reduz onde estoura."""
    teto = 10 ** (teto_db / 20)
    pico = x.abs().amax(0)
    g = (teto / pico.clamp(min=1e-9)).clamp(max=1.0)
    ant = int(0.005 * SR) | 1
    g = -F.max_pool1d(-g[None, None], ant, 1, ant // 2)[0, 0]       # mínimo numa janela (antecipa)
    sol = int(0.06 * SR) | 1
    g = F.avg_pool1d(F.pad(g[None, None], (sol // 2, sol // 2), mode="replicate"), sol, 1)[0, 0]
    g = torch.minimum(g, (teto / pico.clamp(min=1e-9)).clamp(max=1.0))  # garante o teto
    return x * g


def encurtar_silencios(a, limiar_db=-40.0, min_s=0.7, manter_s=0.35):
    jan = int(SR * 0.01)
    n = a.shape[-1] // jan
    rms = (a[0, : n * jan].view(n, jan) ** 2).mean(1).sqrt()
    sil = (20 * torch.log10(rms + 1e-9) < limiar_db).int()
    borda = torch.diff(F.pad(sil, (1, 1)))
    inis = torch.nonzero(borda == 1).flatten().tolist()
    fins = torch.nonzero(borda == -1).flatten().tolist()
    manter = torch.ones(a.shape[-1], dtype=torch.bool, device=DEV)
    removido = 0.0
    meio = int(manter_s / 2 * SR)
    for i, j in zip(inis, fins):
        if (j - i) * 0.01 > min_s and i > 0 and j < n:
            c0, c1 = i * jan + meio, j * jan - meio
            manter[c0:c1] = False
            removido += (c1 - c0) / SR
    return a[:, manter], removido


def normalizar(entrada, saida, cortar, saida_json):
    a = ler(entrada, mono=True)
    antes = lufs(a)
    for _ in range(2):  # ganho + limitador; a 2ª passada compensa o que o limitador tirou
        a = limitar(a * 10 ** ((-14.0 - lufs(a)) / 20))
    removido = 0.0
    if cortar == "1":
        a, removido = encurtar_silencios(a)
    gravar(saida, a)
    json.dump({"lufs_antes": round(antes, 2), "lufs_depois": round(lufs(a), 2), "silencio_removido_s": round(removido, 2),
               "amostras": int(a.shape[-1]), "duracao": round(a.shape[-1] / SR, 3)},
              open(saida_json, "w", encoding="utf-8"))


def mixar(voz_wav, musica_wav, saida, vol_db, opcoes="{}"):
    """Música de fundo (tela 26): abaixa na fala, pode subir nas pausas e no primeiro minuto, entra e sai suave."""
    o = {"voz_db": 0.0, "reduzir_na_fala": True, "sobe_nas_pausas": False, "primeiro_minuto": False,
         "entrada_s": 2.0, "saida_s": 3.0, "nivelar_db": None, **json.loads(opcoes)}
    v = ler(voz_wav) * 10 ** (float(o["voz_db"]) / 20)
    v = v.expand(2, -1) if v.shape[0] == 1 else v
    m = ler(musica_wav)
    m = m.expand(2, -1) if m.shape[0] == 1 else m[:2]
    if o["nivelar_db"] is not None:  # a faixa no volume de referência antes dos dB pedidos: as faixas da biblioteca variam 21 dB
        m = m * (10 ** (float(o["nivelar_db"]) / 20) / m.pow(2).mean().sqrt().clamp_min(1e-5))
    n = v.shape[-1]
    reps = -(-n // m.shape[-1])
    m = m.repeat(1, reps)[:, :n] * 10 ** (float(vol_db) / 20)
    # envelope da voz (janelas de 50 ms), ataque rápido e soltura lenta por suavização
    env = F.max_pool1d(v.abs().mean(0)[None, None], 2400, 240)[0, 0]
    ativo = (env > 0.03).float()
    ativo = F.max_pool1d(ativo[None, None], 9, 1, 4)[0, 0]           # segura ~0,4 s
    ativo = F.avg_pool1d(ativo[None, None], 21, 1, 10, count_include_pad=False)[0, 0]  # suaviza ~1 s
    ativo = F.interpolate(ativo[None, None], size=n, mode="linear")[0, 0]
    ganho = 1 - 0.7 * ativo if o["reduzir_na_fala"] else torch.ones(n, device=DEV)
    if o["sobe_nas_pausas"]:
        ganho = ganho * (1 + (10 ** (4 / 20) - 1) * (1 - ativo))   # +4 dB onde não há fala
    if o["primeiro_minuto"]:
        t = torch.arange(n, device=DEV) / SR
        ganho = ganho * (1 + (10 ** (3 / 20) - 1) * ((60 - t) / 15).clamp(0, 1))  # +3 dB, volta ao normal entre 45 e 60 s
    fade = torch.ones(n, device=DEV)
    ki, k = min(n, int(float(o["entrada_s"]) * SR)), min(n, int(float(o["saida_s"]) * SR))
    if ki > 0:
        fade[:ki] = torch.linspace(0, 1, ki, device=DEV)
    if k > 0:
        fade[-k:] = fade[-k:] * torch.linspace(1, 0, k, device=DEV)
    out = v + m * ganho * fade
    pico = float(out.abs().max())
    if pico > 0.98:
        out = out * (0.98 / pico)
    gravar(saida, out)



def efeitos(entrada, eventos_json, saida):
    """Efeitos sonoros por cima do áudio pronto: sintetizados (sons_gpu) ou importados (WAV já decodificado)."""
    import sons_gpu
    x = ler(entrada)
    x = x.expand(2, -1).clone() if x.shape[0] == 1 else x[:2].clone()
    n, cache = x.shape[-1], {}
    for e in json.load(open(eventos_json, encoding="utf-8")):
        chave = e.get("som") or e["arquivo"]
        if chave not in cache:
            s = sons_gpu.som(chave) if e.get("som") else ler(e["arquivo"])
            cache[chave] = s.expand(2, -1) if s.shape[0] == 1 else s[:2]
        s = cache[chave]
        nivel = float(e.get("ganho_db", sons_gpu.NIVEL_DB.get(chave, -18)))
        i = int(round(float(e["t"]) * SR))
        k = min(s.shape[-1], n - i)
        if i >= 0 and k > 0:
            x[:, i:i + k] += s[:, :k] * 10 ** (nivel / 20)
    pico = float(x.abs().max())
    gravar(saida, x * (0.98 / pico) if pico > 0.98 else x)


def trechos(plano_json, saida):
    """Áudio do programa da linha do tempo: cada trecho {arquivo, de, dur, em, ganho, fade_in, fade_out} (segundos) colado
    no lugar dele, com rampa curta nas bordas para o corte não estalar."""
    plano = json.load(open(plano_json, encoding="utf-8"))
    n = int(round(float(plano["duracao_s"]) * SR))
    x, cache = torch.zeros(2, n, device=DEV), {}
    for t in plano["trechos"]:
        if t["arquivo"] not in cache:
            s = ler(t["arquivo"])
            cache[t["arquivo"]] = s.expand(2, -1) if s.shape[0] == 1 else s[:2]
        s = cache[t["arquivo"]]
        a, i = int(round(float(t["de"]) * SR)), int(round(float(t["em"]) * SR))
        p = s[:, a:a + int(round(float(t["dur"]) * SR))]
        k = min(p.shape[-1], n - i)
        if i < 0 or k <= 0:
            continue
        p = p[:, :k] * float(t.get("ganho", 1.0))
        for lado, d in (("in", t.get("fade_in", 0)), ("out", t.get("fade_out", 0))):
            m = min(k, max(int(0.004 * SR), int(float(d or 0) * SR)))
            r = torch.linspace(0.0, 1.0, m, device=DEV)
            if lado == "in":
                p[:, :m] = p[:, :m] * r
            else:
                p[:, k - m:] = p[:, k - m:] * r.flip(0)
        x[:, i:i + k] += p
    pico = float(x.abs().max()) if n else 0.0
    gravar(saida, x * (0.98 / pico) if pico > 0.98 else x)


def picos(entrada, saida_json, por_s="20"):
    """Forma de onda para a tela (linha do tempo): o maior valor de cada janela (1/por_s segundo), de 0 a 1."""
    x = ler(entrada, mono=True)[0].abs()
    n = SR // int(por_s)
    dur = x.shape[-1] / SR
    x = F.pad(x, (0, (-x.shape[-1]) % n)).view(-1, n).amax(1)
    x = x / x.max().clamp(min=1e-6)
    with open(saida_json, "w", encoding="utf-8") as f:
        json.dump({"por_s": int(por_s), "duracao": round(dur, 3), "picos": [round(v, 3) for v in x.tolist()]}, f)


def _encerrar(codigo: int = 0):
    """Fecha o processo sem passar pela finalização do driver ROCm (que às vezes pendura no Windows)."""
    import ctypes
    import os
    import sys
    print('{"fim_worker": %d}' % codigo, flush=True)  # o rodar_gpu encerra de fora se a saída do ROCm pendurar
    sys.stdout.flush()
    sys.stderr.flush()
    if os.name == "nt":
        k = ctypes.windll.kernel32
        k.TerminateProcess(k.GetCurrentProcess(), codigo)
    os._exit(codigo)

if __name__ == "__main__":
    try:
        modos = {"normalizar": normalizar, "mixar": mixar, "efeitos": efeitos, "trechos": trechos, "picos": picos}
        if sys.argv[1] == "lote":  # vários passos num processo só (música e efeitos da montagem): uma partida da GPU
            for passo in json.load(open(sys.argv[2], encoding="utf-8")):
                modos[passo[0]](*passo[1:])
        else:
            modos[sys.argv[1]](*sys.argv[2:])
    except BaseException:  # inclusive sys.exit("ERRO_VRAM"): fecha sem a finalização do ROCm, que pendura
        import traceback
        traceback.print_exc()
        _encerrar(1)
    _encerrar(0)
