# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Montagem — motion e ritmo (tela 20).

Quanto motion entra no vídeo, de quanto em quanto tempo, quanto dura cada entrada,
se fica sobre a filmagem ou ocupa a cena inteira, e o ritmo (duração) das cenas.
"""
from __future__ import annotations

import bisect
import json
import re
import time
from pathlib import Path

from . import leitura
from ..util import PASTA_GUIAS, RESPIRO_S, guia_pacote

RITMOS = {  # nome: (mínimo, máximo) em segundos por cena
    "ultra_rapido": (1, 5), "rapido": (3, 8), "intercalado": (4, 12), "padrao": (5, 12), "suave": (7, 15),
    "lento": (10, 20), "muito_lento": (15, 30), "turtle": (30, 60),
    "filmagem_rapido": (4, 7), "filmagem_padrao": (5, 9), "filmagem_lento": (7, 9.5),  # ritmos de filmagem (p. 88)
}
PADRAO = {"motion_pct": 40, "cada_s": 5.0, "dur_s": 2.0, "modo": "sobre", "ritmo": "rapido",
          "min_s": 3.0, "max_s": 8.0, "ajustar_fala": True, "inicio_animado": False, "formato": ""}
# formatos prontos code2mp4 (M03): orientam o plano; não renderizam
FORMATOS = {"tutorial": "tutorial-video", "social": "social-short", "legendas": "caption-reel",
            "audio": "audio-reactive", "marca": "motion-brand", "produto": "product-launch"}


def validar(d: dict | None) -> tuple[dict, list[str]]:
    """Normaliza a configuração e devolve avisos de combinações impossíveis (sem travar)."""
    c = {**PADRAO, **(d or {})}
    if c.get("tipos"):
        return _validar_painel(c)
    c["motion_pct"] = max(0, min(100, int(round(float(c["motion_pct"])))))
    c["cada_s"] = max(1.0, min(120.0, float(c["cada_s"])))
    c["dur_s"] = max(0.5, min(60.0, float(c["dur_s"])))
    c["modo"] = "cena" if c["modo"] == "cena" else "sobre"
    c["ajustar_fala"] = bool(c["ajustar_fala"])
    c["inicio_animado"] = bool(c.get("inicio_animado"))
    c["formato"] = c.get("formato") if c.get("formato") in FORMATOS else ""
    if c["ritmo"] in RITMOS:
        c["min_s"], c["max_s"] = map(float, RITMOS[c["ritmo"]])
    else:
        c["ritmo"] = "personalizado"
        c["min_s"] = max(0.5, min(120.0, float(c["min_s"])))
        c["max_s"] = max(c["min_s"], min(180.0, float(c["max_s"])))
    avisos = []
    if c["motion_pct"] == 100 and c["modo"] == "sobre":
        avisos.append("Com 100% o motion fica o vídeo todo na tela: a frequência e a duração das entradas deixam de valer. Use Cena inteira.")
    elif c["modo"] == "sobre" and c["motion_pct"]:
        if min(c["dur_s"], c["cada_s"] * c["motion_pct"] / 100) >= c["cada_s"]:
            avisos.append(f"Cada entrada dura o intervalo inteiro ({c['cada_s']:g} s): o motion nunca sai da tela.")
        possivel = min(100, round(100 * c["dur_s"] / c["cada_s"]))
        if possivel < c["motion_pct"] - 5:
            avisos.append(f"{c['dur_s']:g} s a cada {c['cada_s']:g} s só chega a {possivel}%, não {c['motion_pct']}%.")
        elif possivel > c["motion_pct"] + 5:
            avisos.append(f"Para ficar em {c['motion_pct']}%, cada entrada cai para "
                          f"{c['cada_s'] * c['motion_pct'] / 100:.1f} s.")
    if c["modo"] == "cena" and c["motion_pct"] and c["dur_s"] < c["min_s"]:
        avisos.append(f"No modo cena inteira o motion dura uma cena ({c['min_s']:g}–{c['max_s']:g} s), não {c['dur_s']:g} s.")
    if c["max_s"] - c["min_s"] < 1:
        avisos.append("Ritmo com mínimo e máximo quase iguais: cortes vão ficar mecânicos.")
    return c, avisos


SINC_ANTES = 0.4  # o motion entra 0,3–0,5 s antes da palavra que ilustra


def _norm(s: str) -> str:
    return re.sub(r"\W", "", s.lower())


def chaves_motion(m: dict) -> set[str]:
    """Palavras do texto do motion que dá para achar na fala (4+ letras ou número)."""
    return {k for w in " ".join(str(m.get(c) or "") for c in ("valor", "texto", "titulo", "rotulo")).split()
            if len(k := _norm(w)) >= 4 or (k and k.isdigit())}


def sobreposicoes(cenas: list[dict], palavras: list[dict], duracao: float, c: dict) -> list[dict]:
    """Planeja as entradas de motion por cima da filmagem: uma a cada `cada_s`, durando `dur_s`.

    Com 'ajustar à fala', cada entrada começa no início da palavra mais próxima e
    não atravessa troca de cena. Os dados vêm da cena (motion com evidência ou frase-chave).
    """
    painel = bool(c.get("tipos"))
    if painel:  # painel dos vídeos longos: o motion por cima é "X por minuto", fora dos 100%
        if not c["sobre_min"]:
            return []
        c = {**c, "modo": "sobre", "motion_pct": 100, "cada_s": 60 / c["sobre_min"], "dur_s": min(c["motion_max_s"], SOBRE_S)}
    if c["modo"] != "sobre" or not c["motion_pct"]:
        return []
    dur = min(c["dur_s"], c["cada_s"] * c["motion_pct"] / 100)  # a % manda: encurta a entrada se preciso
    inicios = [w["ini"] for w in palavras]
    abertura = c.get("abertura_s") or (min(60.0, duracao * 0.25) if c["inicio_animado"] else 0.0)
    passo_ab, passo_resto = c["cada_s"], c["cada_s"]
    if abertura:  # "começar com mais animações": entradas mais próximas no início, compensadas no resto (mesma meta)
        passo_ab = c["cada_s"] * 0.6
        restantes = max(1.0, duracao / c["cada_s"] - abertura / passo_ab)
        passo_resto = max(c["cada_s"], (duracao - abertura) / restantes)
    out, t = [], min(passo_ab, c["cada_s"]) / 2
    while t + 0.5 < duracao:
        ini = min(inicios, key=lambda x: abs(x - t)) if c["ajustar_fala"] and inicios else t
        cena = next((s for s in cenas if s["ini"] <= ini < s["fim"]), None)
        if painel and cena and not tem_dado(cena.get("motion")):  # longo: só onde a fala tem dado, nunca decorativo (10/11)
            livre = out[-1]["fim"] if out else 0.0
            perto = [s for s in cenas if s["tipo"] not in ("motion", "preto") and tem_dado(s.get("motion"))
                     and s["fim"] > livre + 0.6 and abs(max(s["ini"], livre) - t) <= c["cada_s"] / 2]
            cena = min(perto, key=lambda s: abs(max(s["ini"], livre) - t), default=None)
            ini = max(cena["ini"], livre) if cena else ini
        if cena and cena["tipo"] not in ("motion", "preto") and (not out or ini >= out[-1]["fim"]):
            m = cena.get("motion")  # lista/comparação trazem titulo/itens/rotulo, não texto: contam como preenchidos
            if not (m and any(m.get(k) for k in ("texto", "valor", "titulo", "rotulo", "itens"))):
                m = {"modelo": "palavra_chave", "texto": cena.get("frase_chave") or ""}  # sem dado na fala: a frase-chave da cena
            if c["ajustar_fala"]:  # entra junto da palavra que o motion mostra, não no meio da grade
                ch = chaves_motion(m)
                alvo = next((w["ini"] for w in palavras if cena["ini"] <= w["ini"] < cena["fim"] and _norm(w["t"]) in ch), None)
                if alvo is not None:
                    ini = max(alvo - SINC_ANTES, cena["ini"], out[-1]["fim"] if out else 0.0)  # sem sair da cena nem encavalar
            fim = min(ini + dur, cena["fim"] if c["ajustar_fala"] else duracao, duracao)
            if c["ajustar_fala"] and fim - ini < dur - 0.05:  # cena curta: a entrada passa do corte e termina no fim de uma palavra
                fins = [w for w in palavras if ini + dur * 0.75 <= w["fim"] <= ini + dur + 0.4]
                fim = max((w["fim"] for w in fins if FIM_FRASE.search(w["t"])), default=0) or min(ini + dur, duracao)
            if fim - ini >= 0.6 and (m.get("texto") or m.get("valor") or m.get("titulo") or m.get("rotulo") or m.get("itens")):
                # a entrada por cima dura menos que a cena: o texto é medido contra a janela dela (motor_morph/nucleo/producao/leitura.py)
                m = leitura.ajustar(m, fim - ini, str(cena.get("frase_chave") or ""))[0]
                out.append({"cena": cena["n"], "ini": round(ini, 3), "fim": round(fim, 3), "motion": m})
        t += passo_ab if t < abertura else passo_resto
    return out


def tem_dado(m: dict | None) -> bool:
    """Motion com dado da fala (número, data, lista, comparação, lugar, citação): a palavra-chave solta não conta."""
    return bool(m and m.get("modelo") != "palavra_chave" and any(m.get(k) for k in ("texto", "valor", "titulo", "rotulo", "itens")))


def uniao(intervalos: list[tuple[float, float]]) -> float:
    """Soma do tempo coberto: trechos que se sobrepõem contam uma vez."""
    total, fim = 0.0, float("-inf")
    for a, b in sorted(intervalos):
        if b > fim:
            total += b - max(a, fim)
            fim = b
    return total


def cobertura(cenas: list[dict], sobre: list[dict], duracao: float, meios: dict | None = None) -> float:
    """% do tempo com motion na tela pela união dos intervalos (legenda comum não conta).
    `meios` = meio final de cada cena após a mídia."""
    if duracao <= 0:
        return 0.0
    cheias = [(s["ini"], s["fim"]) for s in cenas if (meios.get(s["n"]) if meios else s["tipo"]) == "motion"]
    tudo = cheias + [(o["ini"], o["fim"]) for o in sobre]
    return round(100 * min(duracao, uniao([(max(0.0, a), min(duracao, b)) for a, b in tudo if b > a])) / duracao, 1)


# ---------------- painel de montagem dos vídeos longos (decisão de 03/11) ----------------
# As porcentagens valem sobre o áudio real (a narração já existe e dá os segundos). Tudo aqui é regra, sem IA.

TIPOS = {  # material: (tipo na direção, prefere vídeo no banco, nome na tela)
    "video_real": ("estoque", True, "Vídeo real"),
    "imagem_real": ("estoque", False, "Imagem real"),
    "imagem_gerada": ("ia", False, "Imagem gerada"),
    "video_gerado": ("ia", True, "Vídeo gerado"),
    "motion_inteiro": ("motion", False, "Motion inteiro"),
}
PASSOS = {  # ritmo dos takes: (mínimo, alvo, máximo) em segundos; o intercalado alterna um curto e um longo
    "rapido": ((2.5, 4.0, 6.0),),
    "intercalado": ((4.0, 5.0, 6.0), (8.0, 10.0, 12.0)),  # 04/11: o curto ficou mais calmo (era 2,5 a 5 s)
    "lento": ((9.0, 12.0, 15.0),),
}
TETO_VIDEO_S = 12.0  # nenhum plano passa disso (o vídeo de referência vai até 11,9 s)
TETO_PLANO_S = {"imagem_real": 7.0, "imagem_gerada": 7.0}  # foto parada cansa antes do vídeo (prova dos dinossauros, 10/11)
SOBRE_S = 4.0      # duração de cada motion por cima (limitada pelo tempo máximo do motion)
CAUDA_S = 0.3       # a última imagem segura um respiro depois da última palavra; o resto vira tela preta
PRETO_MIN_S, PRETO_MAX_S = 1.0, 2.0  # a sobra do fim vira 1 a 2 s de tela preta
FIM_FRASE = re.compile(r"[.!?…]['\"”»)]?$")


def soma_100(d: dict) -> dict:
    """Porcentagens dos tipos marcados, inteiras e somando 100 (os maiores restos levam a sobra do arredondamento)."""
    v = {k: max(0.0, float(d[k])) for k in TIPOS if k in d} or {"video_real": 1.0}  # a tela não deixa desmarcar tudo
    if not sum(v.values()):
        v = dict.fromkeys(v, 1.0)
    tot = sum(v.values())
    bruto = {k: x * 100 / tot for k, x in v.items()}
    out = {k: int(x) for k, x in bruto.items()}
    for k in sorted(bruto, key=lambda k: bruto[k] - out[k], reverse=True)[:100 - sum(out.values())]:
        out[k] += 1
    return out


def _validar_painel(c: dict) -> tuple[dict, list[str]]:
    c["tipos"] = soma_100(c["tipos"])
    c["ritmo"] = c["ritmo"] if c["ritmo"] in PASSOS else "lento"
    c["min_s"], c["max_s"] = map(float, RITMOS[c["ritmo"]])
    c["sobre_min"] = max(0.0, min(6.0, float(c.get("sobre_min") or 0)))
    c["motion_max_s"] = max(1.0, min(30.0, float(c.get("motion_max_s") or 6)))
    c["freq_modo"] = "ciclos" if c.get("freq_modo") == "ciclos" else "segundos"
    c["freq_n"] = max(1.0, min(300.0, float(c.get("freq_n") or 20)))
    c["abertura_s"] = max(30.0, min(120.0, float(c["abertura_s"]))) if c.get("abertura_s") else 0.0
    m, dur = c["tipos"].get("motion_inteiro", 0), min(c["motion_max_s"], SOBRE_S)
    # campos antigos derivados: guias de motion, mistura e créditos continuam lendo estes
    c.update(motion_pct=m or min(100, round(c["sobre_min"] * dur / 0.6)), modo="cena" if m else "sobre", dur_s=dur,
             cada_s=round(60 / c["sobre_min"], 2) if c["sobre_min"] else PADRAO["cada_s"], ajustar_fala=True,
             inicio_animado=bool(c["abertura_s"]))
    avisos = []
    if m:
        outros = len([k for k, v in c["tipos"].items() if v and k != "motion_inteiro"])
        medio = sum(p[1] for p in PASSOS[c["ritmo"]]) / len(PASSOS[c["ritmo"]])
        passo = c["freq_n"] if c["freq_modo"] == "segundos" else c["motion_max_s"] + c["freq_n"] * outros * medio
        teto = round(100 * c["motion_max_s"] / max(passo, c["motion_max_s"]))
        if outros and teto < m - 5:
            avisos.append(f"Motion inteiro de até {c['motion_max_s']:g} s com essa frequência chega a uns {teto}% do vídeo, "
                          f"não {m}%: o resto vai para os outros materiais.")
    return c, avisos


def texto_seguido_s(c: dict | None) -> float:
    """Teto de tempo SEGUIDO só de texto animado na tela: dois motions no máximo (guias/producao/motion.md). Em
    25/11, cenas de material real que caíram no motion uma a uma somaram até 3 min seguidos de cartões."""
    c = c or {}
    return 2 * float(c.get("motion_max_s") or c.get("max_s") or 6)


def _cortes(palavras: list[dict]) -> list[tuple[float, int]]:
    """Onde a imagem pode trocar: no começo da palavra seguinte, nunca no meio de uma.
    Peso 2 = fim de frase, 1 = vírgula ou respiro (pausa de 0,3 s ou mais), 0 = só entre palavras."""
    return [(b["ini"], 2 if FIM_FRASE.search(a["t"]) else 1 if a["t"].endswith((",", ";", ":")) or b["ini"] - a["fim"] >= 0.3 else 0)
            for a, b in zip(palavras, palavras[1:])]


def _corte(cortes: list[tuple[float, int]], t: float, lo: float, alvo: float, hi: float, folga: float = 1.6) -> float:
    """Melhor troca entre t+lo e t+hi: fim de frase vale mais, perto do alvo também. Sem ponto, vírgula nem respiro na
    faixa, espera o próximo até hi×folga (o motion, com tempo máximo, usa folga 1); só sem nenhum corta entre palavras
    (perto do alvo e, havendo, sem passar de hi)."""
    dentro = [x for x in cortes if t + lo <= x[0] <= t + hi and x[1]]
    if dentro:
        return max(dentro, key=lambda x: x[1] - 1.5 * abs(x[0] - t - alvo) / max(0.5, hi - lo))[0]
    pausa = next((x for x in cortes if t + hi < x[0] <= t + hi * folga and x[1]), None)
    if pausa:
        return pausa[0]
    depois = [x for x in cortes if x[0] > t + 0.5]
    perto = [x for x in depois if x[0] <= t + hi] or depois
    return min(perto, key=lambda x: abs(x[0] - t - alvo))[0] if perto else t + alvo


def _fim_do_take(cortes, t: float, fim_img: float, lo: float, meta: float, hi: float, teto: float | None = None) -> float:
    if fim_img - t <= hi and not (teto and fim_img - t > teto):
        return fim_img
    fim = _corte(cortes, t, lo, meta, hi, 1.0 if teto else 1.6)
    if not teto and fim_img - fim < max(1.0, lo * 0.5):  # sobra curta demais: o último take vai até o fim
        fim = fim_img
    return min(fim_img, fim if fim > t + 0.3 else t + meta)


def plano(palavras: list[dict], duracao: float, c: dict) -> dict:
    """Linha do tempo da montagem: cada take com o seu material, cortado no fim de frase ou respiro mais perto do ritmo.

    O material de cada take é o mais atrasado em relação à porcentagem pedida (em segundos, não em número de cenas);
    o motion inteiro respeita o tempo máximo e a frequência. Na abertura os takes ficam pela metade e o motion aparece
    mais, compensado no resto do vídeo. A sobra depois da última palavra vira tela preta de fim.
    """
    alvo = {k: v / 100 for k, v in c["tipos"].items() if v > 0}
    outros = [k for k in alvo if k != "motion_inteiro"]
    cortes, total = _cortes(palavras), duracao + RESPIRO_S
    fala_fim = palavras[-1]["fim"] if palavras else duracao
    fim_img = max(fala_fim, min(fala_fim + CAUDA_S, total - PRETO_MIN_S), total - PRETO_MAX_S)
    ab, passos = c["abertura_s"], PASSOS[c["ritmo"]]
    usado = dict.fromkeys(alvo, 0.0)
    takes, t, ult_motion, sem_motion = [], 0.0, None, 10 ** 6
    while t < fim_img - 0.05:
        if takes and t >= fala_fim:  # silêncio longo no fim do áudio: a imagem anterior segura até a tela preta
            takes[-1]["fim"] = round(fim_img, 3)
            break
        abre = t < ab
        lo, meta, hi = passos[len(takes) % len(passos)]
        if abre:
            lo, meta, hi = max(1.5, lo * 0.5), max(2.0, meta * 0.5), max(3.0, hi * 0.6)
        pesos, m = dict(alvo), alvo.get("motion_inteiro", 0)
        if abre and outros and 0 < m < 1:  # abertura intensa: o dobro de motion (até 60%) enquanto ela dura
            novo = min(0.6, max(2 * m, m + 0.15))
            pesos = {k: novo if k == "motion_inteiro" else v * (1 - novo) / (1 - m) for k, v in pesos.items()}
        livres = list(pesos)
        if m and outros:
            n = c["freq_n"] * (0.5 if abre else 1)
            longe = (ult_motion is None or t - ult_motion >= n) if c["freq_modo"] == "segundos" else sem_motion >= max(1, round(n * len(outros)))
            if not takes or not longe or fim_img - t < 1.0:  # o vídeo nunca abre em motion inteiro
                livres.remove("motion_inteiro")

        fim = _fim_do_take(cortes, t, fim_img, lo, meta, hi)  # o corte vem antes: sabendo a duração, o material erra menos
        tipo = max(livres, key=lambda k: pesos[k] * fim - usado[k])
        teto = c["motion_max_s"] if tipo == "motion_inteiro" else TETO_PLANO_S.get(tipo, TETO_VIDEO_S)
        if fim - t > teto:  # plano longo sem contexto cansa (prova 10/11): corta no respiro mais perto, ou entre palavras
            hi = min(hi, teto)
            fim = _fim_do_take(cortes, t, fim_img, min(lo, hi * 0.6), min(meta, hi * 0.85), hi, teto)
        takes.append({"ini": round(t, 3), "fim": round(fim, 3), "material": tipo, "abertura": abre})
        usado[tipo] += fim - t
        ult_motion, sem_motion = (t, 0) if tipo == "motion_inteiro" else (ult_motion, sem_motion + 1)
        t = takes[-1]["fim"]
    inis = [w["ini"] for w in palavras]
    juntos = []
    for tk in takes:
        tk["i0"] = bisect.bisect_left(inis, tk["ini"] - 1e-6) if juntos else 0
        tk["i1"] = bisect.bisect_left(inis, tk["fim"] - 1e-6) - 1
        if juntos and tk["i1"] < tk["i0"]:  # take sem nenhuma palavra (pausa longa): a imagem anterior segura
            juntos[-1]["fim"] = tk["fim"]
        else:
            juntos.append(tk)
    seg = dict.fromkeys(c["tipos"], 0.0)
    for tk in juntos:
        seg[tk["material"]] += tk["fim"] - tk["ini"]
    img = sum(seg.values()) or 1.0
    meta_s = {k: v / 100 * img for k, v in c["tipos"].items()}
    for _ in range(len(juntos)):  # acerto fino: um take troca de material (nunca o motion) enquanto isso aproximar do pedido
        melhor = (1e-6, None, None)
        for tk in juntos:
            a, d = tk["material"], tk["fim"] - tk["ini"]
            for b in outros if a != "motion_inteiro" else ():
                ganho = (abs(seg[a] - meta_s[a]) + abs(seg[b] - meta_s[b])
                         - abs(seg[a] - d - meta_s[a]) - abs(seg[b] + d - meta_s[b])) if b != a and d <= TETO_PLANO_S.get(b, TETO_VIDEO_S) + 0.05 else 0
                if ganho > melhor[0]:
                    melhor = (ganho, tk, b)
        if not melhor[1]:
            break
        _, tk, b = melhor
        seg[tk["material"]] -= tk["fim"] - tk["ini"]
        seg[b] += tk["fim"] - tk["ini"]
        tk["material"] = b
    pct = {k: round(100 * v / img, 1) for k, v in seg.items()}
    avisos = [f"{TIPOS[k][2]} ficou em {str(pct[k]).replace('.', ',')}% do tempo (pedido {v}%)"
              + (": o tempo máximo e a frequência do motion não deixam mais." if k == "motion_inteiro" and pct[k] < v else ".")
              for k, v in c["tipos"].items() if abs(pct[k] - v) > 5]
    return {"takes": juntos, "preto": {"ini": round(fim_img, 3), "fim": round(total, 3)}, "duracao": round(total, 3),
            "abertura_s": ab, "segundos": {k: round(v, 1) for k, v in seg.items()}, "pct": pct, "avisos": avisos}


def previa(palavras: list[dict], duracao: float, c: dict) -> dict:
    """O plano mais as marcas do motion por cima, para a barra do tempo (tela 10) antes de gastar IA."""
    pl = plano(palavras, duracao, c)
    falsas = [{"n": i, "ini": tk["ini"], "fim": tk["fim"], "tipo": TIPOS[tk["material"]][0], "frase_chave": "·",
               "motion": {"modelo": "numero", "valor": "·"}}  # antes da direção: toda cena conta como "com dado"
              for i, tk in enumerate(pl["takes"])]
    pl["sobre"] = [{"ini": o["ini"], "fim": o["fim"]} for o in sobreposicoes(falsas, palavras, duracao, c)]
    return pl


# ---------------- cérebro do plano (M02/M03): guias de guias/plano (no pacote), só os pertinentes ----------------

def _repos() -> Path:
    from ..config import cfg
    from ..motion.motion_estilos import REPOS_PADRAO
    return Path(cfg().get("repos_dir") or REPOS_PADRAO) / "Repositórios aprovados"


# id: (função, nome, caminho relativo, seções que interessam ao plano)
GUIAS = {
    "video-beats": ("M02", "Motion sobre a fala", "herk-edit-kit/codigo-fonte/.agents/skills/hyperframes-video-beats/SKILL.md",
                    ("Pacing Heuristics", "Timing Method", "Content Writing", "Coverage Scan")),
    "storytelling": ("M02", "Mundo visual persistente", "herk-edit-kit/codigo-fonte/.agents/skills/video-storytelling/SKILL.md",
                     ("If it doesn't get a word", "Give the viewer one thing", "Motion", "Open loops")),
    **{f"code2mp4-{k}": ("M03", f"Formato pronto: {k}", f"code2mp4/video-skills/{v}/SKILL.md", ("Workflow", "Anti-patterns", "Animation rules"))
       for k, v in FORMATOS.items()},
    "code2mp4-reviewer": ("M03", "Revisão do formato", "code2mp4/video-skills/code2mp4-reviewer/SKILL.md", ()),
}

PACOTE = {"code2mp4-reviewer": "formato-revisao"}  # id → nome do arquivo em guias/plano (os outros: code2mp4-x → formato-x)


def guias_plano(c: dict, entrada: dict | None = None) -> list[dict]:
    """Quais guias a escolha pede. 0% de motion não carrega nada; M02/M03 orientam, nunca viram clipe."""
    c = validar(c)[0]
    if not c["motion_pct"]:
        return []
    ids = ["video-beats"] if c["modo"] == "sobre" else []
    if c["modo"] == "cena" or c["motion_pct"] >= 60 or int((entrada or {}).get("chars_alvo") or 0) >= 15000:
        ids.append("storytelling")  # explicação visual longa: um mundo que continua entre as cenas
    if c["formato"]:
        ids += [f"code2mp4-{c['formato']}", "code2mp4-reviewer"]
    out = []
    for i in ids:
        arq = arquivo_guia(i)
        out.append({"id": i, "funcao": GUIAS[i][0], "nome": GUIAS[i][1], "caminho": str(arq), "existe": arq.exists()})
    return out


def arquivo_guia(i: str) -> Path:
    """O guia do pacote (guias/plano) primeiro; a pasta de origem só se ele faltar (achado 2.7 da Beta 2)."""
    return guia_pacote(f"plano/{PACOTE.get(i, i.replace('code2mp4-', 'formato-'))}.md", _repos() / GUIAS[i][2])


def _secoes(texto: str, nomes: tuple) -> str:
    texto = re.sub(r"\A---.*?---\s*", "", texto, flags=re.S)  # sem o cabeçalho da skill
    if not nomes:
        return texto
    partes = re.split(r"(?m)^(?=#{2,4} )", texto)
    return "\n".join(x for x in partes if any(x.lstrip("# ").startswith(n) for n in nomes)) or texto


def orientacao(c: dict, entrada: dict | None = None, p=None, limite: int = 5000) -> str:
    """Texto dos guias pertinentes (guias/plano; a pasta de origem só se faltar) para o diretor de motion.
    Com `p`, registra em direcao/guias_usados.json quais entraram."""
    guias = guias_plano(c, entrada)
    blocos, usados = [], []
    for g in guias:
        if not g["existe"]:
            if p is not None:
                p.aviso("GUIA_AUSENTE", f"{g['nome']}: {g['caminho']}")
            continue
        do_pacote = Path(g["caminho"]).is_relative_to(PASTA_GUIAS)  # o guia do pacote já é só o essencial: vai inteiro
        txt = _secoes(Path(g["caminho"]).read_text(encoding="utf-8", errors="replace"), () if do_pacote else GUIAS[g["id"]][3])
        blocos.append(f"### {g['funcao']} · {g['nome']}\n{txt[: limite // len(guias)]}")
        usados.append({k: g[k] for k in ("id", "funcao", "nome", "caminho")})
    if p is not None:
        arq = p.caminho("direcao", "guias_usados.json")
        arq.write_text(json.dumps({"quando": time.strftime("%Y-%m-%d %H:%M"), "guias": usados}, ensure_ascii=False, indent=1), encoding="utf-8")
    return "\n\n".join(blocos)
