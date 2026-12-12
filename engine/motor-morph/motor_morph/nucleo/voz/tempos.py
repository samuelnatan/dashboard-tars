# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Etapa TEMPOS: instante de cada palavra na narração final.

O Whisper (PyTorch ROCm, na GPU AMD) reconhece palavras com tempo. No modo PC fraco (motor_morph/nucleo/pc_fraco.py), o
Gemini e o Groq pela internet (voz/gemini.py, voz/groq.py), depois o Whisper pequeno no processador limitado e, se nada
disso ouvir, os tempos pelas pausas da narração (estimar_pelas_pausas). Como já
conhecemos o texto certo (o roteiro), alinhamos as palavras do roteiro às
reconhecidas por correspondência de sequência; o texto exibido é sempre o do
roteiro, e o tempo é o real. Palavras sem par recebem tempo interpolado e ficam
marcadas como 'estimada' (nunca se finge precisão).
"""
from __future__ import annotations

import difflib
import re
import unicodedata

from .. import numeros
from ..config import cfg
from ..util import gravar_json, ler_json, log, rodar_gpu, sha


def _norm(w: str) -> str:
    w = unicodedata.normalize("NFKD", w.lower()).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", w)


def _placa_pequena() -> bool:
    """Placa com menos de 7,5 GB, pela medida do ajuste da placa (runtime/ajuste_gpu.json, gravado no instalador)."""
    from ..util import RUNTIME
    v = (ler_json(RUNTIME / "ajuste_gpu.json", {}) or {}).get("verificacao") or {}
    return ((v.get("itens") or {}).get("pytorch_placa", {}).get("valor") or {}).get("total_gb", 99) < 7.5


WHISPER_RAM_GB = 4.5  # o trabalhador do Whisper grande ocupa ~4,3 GB de RAM (medido em 11/11)


def _ram_curta() -> bool:
    """O PC trava acima do limite de RAM (config limite_ram_pct, 80% = ~25 GB no PC de referência). Logo depois da voz o
    motor ainda segura ~3 GB com o modelo carregado: somado ao Whisper passava do limite (11/11: 25,4 GB). Com a RAM
    curta, o motor parado é solto antes de o Whisper abrir (custa ~20 s para a voz do próximo bloco recarregar)."""
    from ..util import ram_curta
    return ram_curta(WHISPER_RAM_GB)


def _soltar_voz() -> bool:
    """Nota (b) de um testador (GTX 1050 Ti, 4 GB): logo depois da voz, o motor OmniVoice ainda segura a placa (modelo e o
    Whisper da revisão) e o Whisper dos tempos caía com 0xC0000005. Solta o motor parado; devolve se soltou."""
    from .omnivoice import motor
    try:
        est = motor.gpu_estado().get("omnivoice") or {}
        if est.get("modelo_carregado") and not est.get("gerando"):
            motor.controle("unload")  # espera a geração atual e fecha o trabalhador: a placa volta a 0 MB
            return True
    except Exception as e:  # motor desligado ou sem resposta: nada a soltar
        log(f"  motor de voz sem resposta ao soltar a placa ({str(e)[:80]})")
    return False


def reconhecer(audio_path, destino, idioma: str = "pt", janela: float | None = None) -> list[dict]:
    """Whisper na GPU AMD (PyTorch ROCm). No modo PC fraco: o Gemini e o Groq (chaves grátis), um depois do outro; sem as
    chaves, se os dois falharem ou na segunda escuta (janela curta, coisa do Whisper local), o Whisper pequeno no
    processador, preso a 2 núcleos."""
    from .. import pc_fraco
    from . import gemini, groq
    fraco = pc_fraco.ligado()
    for nome, servico in ((("Gemini", gemini), ("Groq", groq)) if fraco and not janela else ()):
        if servico.chave():
            try:
                palavras = servico.transcrever(audio_path, destino, idioma)
            except Exception as e:  # noqa: BLE001  rede, cota ou chave: segue para a próxima transcrição
                log(f"  {nome}: {str(e)[:200]}; tentando a próxima transcrição")
                continue
            if palavras:
                return palavras
            log(f"  {nome}: não devolveu nenhuma palavra; tentando a próxima transcrição")
    modelo = pc_fraco.WHISPER if fraco else cfg()["whisper_modelo"]
    log(f"  Whisper '{modelo}' " + ("no processador, modo PC fraco (2 núcleos; uns minutos)" if fraco else "na GPU")
        + " (primeira vez baixa o modelo)")
    idioma = idioma if idioma and idioma != "auto" else "auto"  # voz_cfg aceita "auto"; o Whisper detecta sozinho
    args = ("whisper_gpu.py", audio_path, destino, modelo, idioma, *([str(janela)] if janela else []))
    if _placa_pequena() or _ram_curta():
        _soltar_voz()
    try:
        rodar_gpu(*args)
    except Exception as e:
        if not _soltar_voz():
            raise
        log(f"  Whisper caiu com o motor de voz na placa ({str(e)[:80]}); motor solto, tentando de novo")
        rodar_gpu(*args)
    r = ler_json(destino)
    log(f"  {r['gpu']}: pico de {r['vram_pico_mb']} MB de VRAM")
    return r["palavras"]


def _partes(w: str, idioma: str) -> list[str]:
    """As palavras de comparação de uma palavra: o algarismo vira o número por extenso e as formas do mesmo número
    (feminino, forma curta) ficam iguais. Palavra comum: ela mesma, normalizada."""
    return [numeros.canonico(_norm(x), idioma) for x in numeros.expandir(w, idioma)] or [""]


SEM_ESPACO = ("ja", "zh")  # idiomas escritos sem espaço entre as palavras
_PONT_CJK = set("、。！？!?・「」『』（）()…ー〜,.%％" + chr(0xFFFD))  # fora da comparação (U+FFFD = byte quebrado que sobrou do Whisper)


def sem_espaco(idioma: str) -> bool:
    return str(idioma or "").lower().split("-")[0] in SEM_ESPACO


def _chars(s: str, idioma: str = "ja") -> list[str]:
    s = numeros.trocar_algarismos(s, idioma)  # "2023" e "二千二十三" casam
    return [c for c in s if c not in _PONT_CJK and not c.isspace()]


def _alinhar_cjk(texto: str, reconhecidas: list[dict], duracao: float) -> list[dict]:
    """Japonês e chinês ("92% não reconhecidas" com a comparação por espaço e ASCII): o roteiro vira trechos
    cortados na pontuação (、。！？) e os dois lados são comparados CARACTERE a caractere; o tempo de cada pedaço do Whisper
    é repartido pelos caracteres dele. Cada trecho faz o papel de uma "palavra" no resto do MOTOR MORPH."""
    trechos = re.findall(r"[^、。！？!?\s]+[、。！？!?」』）]*", texto)
    a = [(c, k) for k, t in enumerate(trechos) for c in _chars(t)]
    b = []
    for r in reconhecidas:
        cs = _chars(r["t"])
        d = (r["fim"] - r["ini"]) / max(1, len(cs))
        b += [(c, round(r["ini"] + i * d, 3), round(r["ini"] + (i + 1) * d, 3)) for i, c in enumerate(cs)]
    casadas: dict[int, list[tuple]] = {}
    for bl in difflib.SequenceMatcher(None, [x for x, _ in a], [x for x, _, _ in b], autojunk=False).get_matching_blocks():
        for k in range(bl.size):
            casadas.setdefault(a[bl.a + k][1], []).append(b[bl.b + k])
    saida: list[dict | None] = [None] * len(trechos)
    for k, achou in casadas.items():
        if len(achou) >= max(1, len(_chars(trechos[k])) // 3):  # trecho com ao menos 1/3 dos caracteres reconhecidos
            saida[k] = {"t": trechos[k], "ini": min(x[1] for x in achou), "fim": max(x[2] for x in achou), "origem": "reconhecida"}
    _interpolar(saida, trechos, duracao, lambda t: len(_chars(t)))
    for k in range(1, len(saida)):  # tempos sempre crescentes
        if saida[k]["ini"] < saida[k - 1]["fim"]:
            saida[k]["ini"] = saida[k - 1]["fim"]
            saida[k]["fim"] = max(saida[k]["fim"], saida[k]["ini"] + 0.05)
    return saida  # type: ignore[return-value]


def _interpolar(saida: list, roteiro: list[str], duracao: float, tamanho) -> None:
    """Lacunas entre âncoras: tempo proporcional ao tamanho de cada palavra (ou trecho), marcado 'estimada'."""
    i = 0
    while i < len(saida):
        if saida[i] is not None:
            i += 1
            continue
        j = i
        while j < len(saida) and saida[j] is None:
            j += 1
        t0 = saida[i - 1]["fim"] if i > 0 else 0.0
        t1 = saida[j]["ini"] if j < len(saida) else duracao
        pesos = [max(1, tamanho(roteiro[k])) for k in range(i, j)]
        tot, acc = sum(pesos), t0
        for k, pz in zip(range(i, j), pesos):
            d = (t1 - t0) * pz / tot
            saida[k] = {"t": roteiro[k], "ini": round(acc, 3), "fim": round(acc + d, 3), "origem": "estimada"}
            acc += d
        i = j


def alinhar(texto: str, reconhecidas: list[dict], duracao: float, idioma: str = "pt") -> list[dict]:
    """Japonês e chinês vão por caractere (_alinhar_cjk). O roteiro escreve os números por extenso ("siete mil setecientas quince") e o Whisper devolve algarismos
    ("7.715"): os dois lados viram palavras antes de casar, e o tempo do algarismo é repartido entre as palavras dele.
    Sem isso todo número ficava com tempo estimado (num vídeo longo em espanhol: 15% das palavras, 93% delas em número)."""
    if sem_espaco(idioma):
        return _alinhar_cjk(texto, reconhecidas, duracao)
    roteiro = texto.split()
    a = [(x, k) for k, w in enumerate(roteiro) for x in _partes(w, idioma)]  # (palavra de comparação, palavra do roteiro)
    b = []  # (palavra de comparação, início, fim)
    for r in reconhecidas:
        ps = _partes(r["t"], idioma)
        if len(ps) == 1:
            b.append((ps[0], r["ini"], r["fim"]))
            continue
        tot, acc = sum(max(1, len(x)) for x in ps), r["ini"]
        for x in ps:
            d = (r["fim"] - r["ini"]) * max(1, len(x)) / tot
            b.append((x, round(acc, 3), round(acc + d, 3)))
            acc += d
    casadas: dict[int, list[tuple]] = {}
    for bloco in difflib.SequenceMatcher(None, [x for x, _ in a], [x for x, _, _ in b], autojunk=False).get_matching_blocks():
        for k in range(bloco.size):
            casadas.setdefault(a[bloco.a + k][1], []).append(b[bloco.b + k])
    saida: list[dict | None] = [None] * len(roteiro)
    for k, achou in casadas.items():  # palavra do roteiro com algarismo ("2023"): vale do 1.º ao último pedaço que casou
        saida[k] = {"t": roteiro[k], "ini": min(x[1] for x in achou), "fim": max(x[2] for x in achou), "origem": "reconhecida"}
    _interpolar(saida, roteiro, duracao, lambda w: len(_norm(w)))
    return saida  # type: ignore[return-value]


def frases(palavras: list[dict], idioma: str = "pt") -> list[dict]:
    """Agrupa em frases (fim em . ! ? … e, em japonês e chinês, 。！？) para a direção de cenas."""
    out, atual, junta = [], [], "" if sem_espaco(idioma) else " "
    for i, w in enumerate(palavras):
        atual.append(i)
        if re.search(r"[.!?…。！？]['\"”»)」』）]?$", w["t"]) or i == len(palavras) - 1:
            out.append({"i0": atual[0], "i1": atual[-1], "ini": palavras[atual[0]]["ini"],
                        "fim": palavras[atual[-1]]["fim"], "texto": junta.join(palavras[k]["t"] for k in atual)})
            atual = []
    return out


JANELA_CURTA_S = 14.0


def _taxa(pal: list[dict]) -> float:
    return sum(1 for w in pal if w["origem"] == "estimada") / max(1, len(pal))


def dentro_do_audio(pal: list[dict], duracao: float) -> list[dict]:
    """Nenhuma palavra passa do fim real do áudio: o Whisper marcou "descripción." até 1.112,3 s num áudio de 1.104,6 s
    e a direção esticou a última cena além da narração (vídeo longo em espanhol)."""
    for w in pal:
        w["fim"] = min(w["fim"], duracao)
        w["ini"] = min(w["ini"], w["fim"])
    return pal


def crescentes(pal: list[dict]) -> list[dict]:
    """Cada palavra começa quando a anterior termina. O reconhecedor estica a última palavra de um trecho dele até o fim
    do trecho e começa o seguinte antes ("vuelto." 22,12–22,90 e "Ahora" 22,49): toda frase nova começava antes de a
    anterior terminar e a conferência da legenda reprovava todo bloco (26/11). A palavra sem tempo nenhum
    (estimada entre duas âncoras coladas: "cidade." 109,13–109,13) fica com o fim da anterior."""
    for a, b in zip(pal, pal[1:]):
        if b["ini"] < a["fim"]:
            if b["ini"] > a["ini"]:
                a["fim"] = b["ini"]   # quem sobra é a cauda esticada da anterior
            else:
                b["ini"] = a["fim"]   # começaram juntas: a seguinte espera
        b["fim"] = max(b["fim"], b["ini"])
        if b["fim"] - b["ini"] < 0.05 and a["fim"] - a["ini"] > 0.1:
            a["fim"] = b["ini"] = round(a["fim"] - min(0.3, (a["fim"] - a["ini"]) / 2), 3)
    return pal


def _muda(wav) -> bool | None:
    """A narração é só silêncio (pico abaixo de -50 dB)? None quando o arquivo não abre."""
    import soundfile as sf
    try:
        a, _ = sf.read(str(wav), dtype="float32")
    except (OSError, RuntimeError, sf.LibsndfileError):
        return None
    return bool(a.size == 0 or float(abs(a).max()) < 0.0032)


def sem_tempos(taxa: float, ouvidas: list[dict], wav) -> str:
    """O aviso quando a maior parte do roteiro ficou sem tempo: diz o que aconteceu de fato e onde clicar na tela (nunca
    um comando). Só os casos em que outra voz pode resolver trazem "não corresponde ao roteiro": é o sinal para a
    produção em blocos narrar o bloco de novo uma vez (blocos._voz_e_tempos). Transcrição que não ouve nada num áudio
    com som não é culpa da voz: refazer a voz gastaria a placa à toa."""
    if not ouvidas:
        if _muda(wav):
            return ("A narração não corresponde ao roteiro: a voz saiu muda (o áudio é só silêncio). Abra a etapa Voz e "
                    "clique em Narrar de novo; se repetir, escolha outra voz.")
        from .. import pc_fraco
        quem = "a transcrição sem a placa (modo PC fraco)" if pc_fraco.ligado() else "a transcrição na placa de vídeo"
        return ("A transcrição não reconheceu nenhuma palavra na narração. Ouça a narração na etapa Voz: se estiver muda "
                f"ou estranha, clique em Narrar de novo. Se a fala estiver certa, quem falhou foi {quem}: copie o "
                "relatório em Ajustes › Suporte (Copiar relatório) e mande na comunidade.")
    amostra = " ".join(str(w.get("t") or "").strip() for w in ouvidas[:15]).strip()
    return (f"A narração não corresponde ao roteiro: {taxa:.0%} das palavras do roteiro não foram ouvidas. A transcrição "
            f'ouviu: "{amostra[:140]}". Isso acontece quando a voz fala outro texto ou outro idioma. Abra a etapa Voz, '
            "escolha outra voz e clique em Narrar de novo.")


def _silabas(w: str) -> int:
    return max(1, len(re.findall(r"[aeiouyáàâãéêíóôõúü]+", w.lower())))  # grupos de vogais: quase as sílabas


def _falas(wav) -> list[tuple[float, float]]:
    """Trechos com voz na narração: energia de 20 ms acima de -30 dB do pico; pausa de 0,25 s ou mais separa."""
    import numpy as np
    import soundfile as sf
    a, sr = sf.read(str(wav), dtype="float32", always_2d=True)
    n = max(1, int(sr * 0.02))
    e = np.sqrt((a.mean(1)[: len(a) // n * n].reshape(-1, n) ** 2).mean(1))
    voz = e > max(float(e.max(initial=0)) * 0.0316, 1e-4)
    trechos: list[list[float]] = []
    for k in np.flatnonzero(voz):
        ini = float(k) * 0.02
        if trechos and ini - trechos[-1][1] < 0.25:
            trechos[-1][1] = ini + 0.02
        else:
            trechos.append([ini, ini + 0.02])
    return [(round(a0, 3), round(a1, 3)) for a0, a1 in trechos]


def estimar_pelas_pausas(texto: str, wav, duracao: float) -> list[dict]:
    """Tempos pelas pausas, sem transcrição (último recurso do modo PC fraco): as palavras ocupam só o tempo com voz, na
    proporção das sílabas, e o fim de cada frase (. ! ? ; :) vai para a pausa real mais perto. Ficam 'estimada'."""
    roteiro = texto.split()
    falas = _falas(wav) or [(0.0, float(duracao))]
    marcos, s = [], 0.0  # (tempo de fala acumulado, fim da fala, começo da próxima) em cada pausa
    for (a0, a1), prox in zip(falas, falas[1:] + [None]):
        s += a1 - a0
        if prox:
            marcos.append((s, a1, prox[0]))
    total, pesos = s, [_silabas(w) for w in roteiro]

    def real(x: float, depois: bool) -> float:  # tempo de fala → tempo do áudio; na pausa: o fim (False) ou a volta (True)
        acc = 0.0
        for a0, a1 in falas:
            if x < acc + (a1 - a0) or (x == acc + (a1 - a0) and not depois):
                return a0 + x - acc
            acc += a1 - a0
        return falas[-1][1]
    ancoras, k0, s0, livres = [(0, 0.0)], 0, 0.0, list(marcos)
    for k, w in enumerate(roteiro[:-1]):
        if not re.search(r"[.!?…;:]['\"”»)]?$", w):
            continue
        esperado = s0 + (total - s0) * sum(pesos[k0:k + 1]) / max(1, sum(pesos[k0:]))
        perto = min((m for m in livres if m[0] > s0), key=lambda m: abs(m[0] - esperado), default=None)
        if perto and abs(perto[0] - esperado) < 1.5:
            ancoras.append((k + 1, perto[0]))
            livres = [m for m in livres if m[0] > perto[0]]
            k0, s0 = k + 1, perto[0]
    ancoras.append((len(roteiro), total))
    saida = []
    for (i, x0), (j, x1) in zip(ancoras, ancoras[1:]):
        tot, acc = max(1, sum(pesos[i:j])), x0
        for k in range(i, j):
            fim = x1 if k == j - 1 else acc + (x1 - x0) * pesos[k] / tot  # a última cai certinho na âncora
            saida.append({"t": roteiro[k], "ini": round(real(acc, True), 3), "fim": round(real(fim, False), 3), "origem": "estimada"})
            acc = fim
    return saida


def etapa_tempos(p) -> str:
    texto = ler_json(p.caminho("roteiro.json"))["texto"]
    voz = ler_json(p.caminho("audio", "voz.json"))
    from ..idioma_tela import codigo  # sem idioma da voz: o do projeto; idioma que o MOTOR MORPH não conhece, o Whisper detecta
    idioma = (p.entrada.get("voz_cfg") or {}).get("idioma") or {"xx": "auto"}.get(c := codigo(p.entrada), c)
    try:
        rec = reconhecer(p.caminho("audio", "narracao.wav"), p.caminho("tempos", "whisper.json"), idioma)
    except Exception as e:  # noqa: BLE001  modo PC fraco sem nenhuma transcrição: os tempos pelas pausas, com aviso
        from ..pc_fraco import ligado
        if not ligado() or p.entrada.get("alinhamento") == "transcricao" or sem_espaco(idioma):
            raise
        log(f"  nenhuma transcrição respondeu ({str(e)[:160]}); tempos pelas pausas da narração")
        p.aviso("TEMPOS_PELAS_PAUSAS", "Nenhuma transcrição respondeu: os tempos da legenda saíram das pausas da narração "
                "(a frase acerta; o destaque por palavra pode adiantar ou atrasar um pouco). Ponha a chave do Gemini em Conexões "
                "e refaça os tempos para ficar exato.")
        return _gravar_tempos(p, crescentes(dentro_do_audio(estimar_pelas_pausas(texto, p.caminho("audio", "narracao.wav"),
                                                                                  float(voz["duracao"])), float(voz["duracao"]))),
                              voz, idioma)
    if p.entrada.get("alinhamento") == "transcricao":  # áudio pronto que não lê o roteiro: vale o que foi falado
        pal = [{"t": w["t"], "ini": w["ini"], "fim": w["fim"], "origem": "reconhecida"} for w in rec]
        if not pal:
            raise RuntimeError("A transcrição não reconheceu nenhuma palavra no áudio. Confira se o arquivo tem fala.")
    else:
        pal = alinhar(texto, rec, voz["duracao"], idioma)
        if _taxa(pal) > 0.15:  # o Whisper às vezes pula metade de uma janela de 28 s (10/11): ouve de novo
            log(f"  {_taxa(pal):.0%} das palavras sem tempo reconhecido; ouvindo de novo em janelas de {JANELA_CURTA_S:g} s")
            curto = reconhecer(p.caminho("audio", "narracao.wav"), p.caminho("tempos", "whisper_janela_curta.json"), idioma, JANELA_CURTA_S)
            pal2 = alinhar(texto, curto, voz["duracao"], idioma)
            rec = rec or curto  # para o aviso: o que a segunda escuta ouviu, se a primeira não ouviu nada
            if _taxa(pal2) < _taxa(pal):
                pal = pal2
    crescentes(dentro_do_audio(pal, float(voz["duracao"])))
    estimadas = sum(1 for w in pal if w["origem"] == "estimada")
    taxa = estimadas / max(1, len(pal))
    if taxa > 0.5:
        gravar_json(p.caminho("tempos", "tempos_rejeitados.json"), {"palavras": pal, "taxa_estimada": taxa})
        raise RuntimeError(sem_tempos(taxa, rec, p.caminho("audio", "narracao.wav")))
    if taxa > 0.15:
        p.aviso("TEMPOS_FRACOS", f"{taxa:.0%} das palavras tiveram tempo estimado; a narração pode ter "
                "pulado ou trocado trechos do roteiro. Ouça antes de publicar.")
    return _gravar_tempos(p, pal, voz, idioma)


def _gravar_tempos(p, pal: list[dict], voz: dict, idioma: str) -> str:
    estimadas = sum(1 for w in pal if w["origem"] == "estimada")
    taxa = estimadas / max(1, len(pal))
    dados = {"duracao": voz["duracao"], "palavras": pal, "frases": frases(pal, idioma),
             "qualidade": {"total": len(pal), "estimadas": estimadas, "taxa_estimada": round(taxa, 3)}}
    gravar_json(p.caminho("tempos", "tempos.json"), dados)
    log(f"  {len(pal)} palavras, {len(dados['frases'])} frases, {taxa:.1%} estimadas")
    return sha(repr([(w["ini"], w["fim"]) for w in pal]))
