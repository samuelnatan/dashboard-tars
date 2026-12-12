# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Whisper com tempo por palavra na GPU (PyTorch ROCm), sem pipeline do transformers.

Uso: python whisper_gpu.py <narracao.wav> <saida.json> <modelo hf>
Roda no Python com torch ROCm (config: python_gpu). Aborta se a GPU não estiver
disponível; só o modo PC fraco manda o processador (o Whisper pequeno, 4 threads).
"""
import json
import sys
import wave

import numpy as np
import torch
import render_gpu  # noqa: E402,F401  (ao importar: espera a GPU dormindo, sem girar um núcleo)

JANELA_S = 28.0  # janela < 30 s do Whisper, cortada no ponto mais silencioso


# cópia de motor_morph/nucleo/perfil_maquina.piso_de_memoria (este script roda fora do pacote): as duas mudam juntas
def piso_de_memoria(repo: str) -> int:
    pequeno = any(p in repo.lower() for p in ("small", "base", "tiny"))
    return int(1.2 * 2**30) if pequeno else 3 * 2**30


def cortes_em_silencio(a16: torch.Tensor, janela: float = JANELA_S) -> list[tuple[int, int]]:
    """Janelas de até `janela` s terminando no trecho de menor energia (calculado na GPU)."""
    n, sr = a16.shape[0], 16000
    energia = torch.nn.functional.avg_pool1d((a16 ** 2)[None, None], 320, 160)[0, 0]  # 20 ms / passo 10 ms
    janelas, ini = [], 0
    while ini < n:
        fim = min(n, ini + int(janela * sr))
        if fim < n:
            a, b = (ini + int(max(1.0, janela - 8) * sr)) // 160, fim // 160
            fim = (a + int(torch.argmin(energia[a:b]))) * 160
        janelas.append((ini, fim))
        ini = fim
    return janelas


def palavras_dos_tokens(seq, ts, decodificar, eos, desloc, sem_espaco=False):
    """Tokens → palavras com tempo. O texto de cada palavra sai da lista de tokens INTEIRA dela: um ideograma pode vir
    partido em dois tokens, e decodificar um token por vez deixava U+FFFD (o caractere quebrado) no japonês. Em japonês e chinês
    (sem espaço) cada token completo vira uma unidade, para o tempo não ficar em uma "palavra" do tamanho da janela."""
    out, atual = [], None
    for k, t_id in enumerate(seq):
        if t_id >= eos:  # tokens especiais
            continue
        pedaco = decodificar([t_id])
        t0 = ts[k - 1] if k > 0 else ts[k]
        if atual is None or pedaco.startswith(" ") or (sem_espaco and not atual["t"].endswith(chr(0xFFFD))):
            if atual and atual["t"].strip():
                out.append({x: atual[x] for x in ("t", "ini", "fim")})
            atual = {"ids": [t_id], "t": pedaco.strip(), "ini": desloc + t0, "fim": desloc + ts[k]}
        else:
            atual["ids"].append(t_id)
            atual["t"] = decodificar(atual["ids"]).strip()
            atual["fim"] = desloc + ts[k]
    if atual and atual["t"].strip():
        out.append({x: atual[x] for x in ("t", "ini", "fim")})
    return out


def main():
    wav, saida, repo = sys.argv[1], sys.argv[2], sys.argv[3]
    idioma = sys.argv[4] if len(sys.argv) > 4 else "pt"  # versões do Short em outros idiomas
    idioma = None if idioma in ("", "auto") else idioma  # None: o Whisper detecta o idioma sozinho
    janela = float(sys.argv[5]) if len(sys.argv) > 5 else JANELA_S  # nova escuta dos tempos: janelas menores
    dev = render_gpu.DEV  # "cpu" só no modo PC fraco (o Whisper pequeno, 4 threads); sem placa fora dele, já parou
    tipo = torch.float16 if dev == "cuda" else torch.float32  # meia precisão é da placa; no processador ela é lenta
    livre, _ = torch.cuda.mem_get_info() if dev == "cuda" else (2**40, 0)
    piso = piso_de_memoria(repo)
    if livre < piso:
        sys.exit(f"ERRO_VRAM: só {livre // 2**20} MB livres na GPU e o modelo {repo} precisa de {piso // 2**20} MB "
                 "(outro programa usando?). Abortado.")
    from transformers import WhisperForConditionalGeneration, WhisperProcessor

    with wave.open(wav, "rb") as w:
        sr = w.getframerate()
        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    a = torch.from_numpy(pcm.astype(np.float32) / 32768.0).to(dev)
    a16 = torch.nn.functional.interpolate(a[None, None], size=int(len(pcm) * 16000 / sr), mode="linear")[0, 0]

    proc = WhisperProcessor.from_pretrained(repo)
    modelo = WhisperForConditionalGeneration.from_pretrained(
        repo, dtype=tipo, attn_implementation="eager").to(dev).eval()
    tok = proc.tokenizer

    palavras, ouvido = [], None  # ouvido: o idioma que o Whisper marcou (<|pl|>), para o idioma da tela sem configuração
    for ini, fim in cortes_em_silencio(a16, janela):
        trecho = a16[ini:fim].float().cpu().numpy()
        feats = proc(trecho, sampling_rate=16000, return_tensors="pt").input_features.to(dev, tipo)
        with torch.inference_mode():
            out = modelo.generate(feats, language=idioma, task="transcribe", return_token_timestamps=True)
        seq, ts = out["sequences"][0].tolist(), out["token_timestamps"][0].tolist()
        for t_id in seq:
            if t_id >= tok.eos_token_id and ouvido is None:  # tokens especiais
                marca = tok.decode([t_id])
                if len(marca) in (6, 7) and marca.startswith("<|") and marca.endswith("|>") and marca[2:-2].isalpha():
                    ouvido = marca[2:-2]
        palavras += palavras_dos_tokens(seq, ts, tok.decode, tok.eos_token_id, ini / 16000,
                                        (idioma or ouvido or "") in ("ja", "zh"))
        print(json.dumps({"progresso_s": round(fim / 16000, 1)}), flush=True)  # sinal de vida para o vigia da trava
    for p in palavras:
        p["ini"], p["fim"] = round(p["ini"], 3), round(max(p["fim"], p["ini"] + 0.05), 3)
    with open(saida, "w", encoding="utf-8") as f:
        json.dump({"palavras": palavras, "idioma": idioma or ouvido,
                   "gpu": torch.cuda.get_device_name(0) if dev == "cuda" else "processador",
                   "vram_pico_mb": int(torch.cuda.max_memory_allocated() / 2**20) if dev == "cuda" else 0}, f, ensure_ascii=False)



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
        main()
    except BaseException:  # inclusive sys.exit("ERRO_VRAM"): fecha sem a finalização do ROCm, que pendura
        import traceback
        traceback.print_exc()
        _encerrar(1)
    _encerrar(0)
