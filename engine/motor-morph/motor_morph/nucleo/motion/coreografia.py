# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Coreografias de imagem: a foto não ganha só zoom. Ela ENTRA (desliza, cai, salta, é
revelada por máscara), POUSA numa moldura (às vezes com um texto ao lado) e SAI crescendo até a tela cheia.

Tudo aqui é conta simples, sem IA e sem placa: `plano()` escolhe uma coreografia por cena de foto, variando, e
`quadros()` devolve o estado de cada quadro (tamanho, posição, giro, máscara, moldura, texto). O render da placa
(gpu/render_gpu.py, `desenhar_coreografia`) só desenha esse estado. As entradas são as animações do NetWorking
(motor_morph/nucleo/motion/networking.py): a biblioteca cresce em biblioteca/networking.json ("animacoes" e "coreografias").
"""
from __future__ import annotations

import math
import random

from .networking import ARQUIVO, biblioteca
from ..util import ler_json

FPS = 30
CRESCE_S = 0.55      # a moldura cresce até a tela cheia neste tempo
MIN_S = 1.8          # plano mais curto que isso fica só com a câmera
MIN_MOLDURA_S = 2.8  # entrar, pousar e crescer precisa de tempo para ler
ZOOM_DENTRO = 0.035  # a foto continua chegando devagar dentro da moldura: nunca fica parada
SEM = None           # de cada 3 fotos, uma fica só com a câmera (respiro)

# onde a foto pousa: tamanho (1 = tela cheia) e centro (fração da tela; + = direita/baixo); "texto" = centro do texto
LAYOUTS = {
    "centro": {"escala": 0.64, "x": 0.0, "y": -0.02},
    "esquerda": {"escala": 0.56, "x": -0.19, "y": 0.0, "texto": (0.30, 0.0)},
    "direita": {"escala": 0.56, "x": 0.19, "y": 0.0, "texto": (-0.30, 0.0)},
    "polaroide": {"escala": 0.58, "x": 0.0, "y": -0.02, "giro": -3.5},
    "cheia": {"escala": 1.0, "x": 0.0, "y": 0.0},
}
# o repertório de partida: entrada (animação do NetWorking ou máscara) × pouso × saída
COREOGRAFIAS = {
    "desliza_moldura_cresce": {"entrada": "entra_direita", "layout": "esquerda", "saida": "cresce", "texto": True},
    "desliza_esquerda_cresce": {"entrada": "entra_esquerda", "layout": "direita", "saida": "cresce", "texto": True},
    "sobe_moldura_cresce": {"entrada": "sobe", "layout": "centro", "saida": "cresce"},
    "polaroide_cai": {"entrada": "cai_quica", "layout": "polaroide", "saida": "cresce"},
    "salta_moldura": {"entrada": "pop", "layout": "centro", "saida": "cresce"},
    "gira_moldura_texto": {"entrada": "gira_entra", "layout": "esquerda", "saida": "cresce", "texto": True},
    "cortina": {"mascara": "cortina_x", "layout": "cheia", "saida": "fica"},
    "iris": {"mascara": "circulo", "layout": "cheia", "saida": "fica"},
    "faixas": {"mascara": "faixas", "layout": "cheia", "saida": "fica"},
    "empurra_anterior": {"entrada": "empurra", "layout": "cheia", "saida": "fica", "fundo": "anterior"},
    "divide_tela": {"mascara": "meia", "layout": "cheia", "saida": "fica", "texto": True},
    "cheia_recua": {"layout": "centro", "saida": "recua"},
}


def repertorio() -> dict:
    """As coreografias em uso: as de partida mais as que esta instalação criou (biblioteca/networking.json)."""
    return {**COREOGRAFIAS, **((ler_json(ARQUIVO, {}) or {}).get("coreografias") or {})}


def curva(nome: str, k: float) -> float:
    k = min(1.0, max(0.0, k))
    if nome == "linear":
        return k
    if nome == "entrada_suave":
        return k ** 3
    if nome == "entra_e_sai_suave":
        return k * k * (3 - 2 * k)
    if nome == "mola":      # passa um pouco do ponto e assenta
        return 1 - math.exp(-6 * k) * math.cos(9 * k) if k < 1 else 1.0
    if nome == "quique":    # cai e quica duas vezes
        for a, b, c in ((1 / 2.75, 0.0, 0.0), (2 / 2.75, 1.5 / 2.75, 0.75), (2.5 / 2.75, 2.25 / 2.75, 0.9375), (1.0, 2.625 / 2.75, 0.984375)):
            if k < a or a == 1.0:
                return 7.5625 * (k - b) ** 2 + c
    if nome == "seco":
        return 1.0
    return 1 - (1 - k) ** 3  # saida_suave


def _linhas(txt: str, largura: int = 14, maximo: int = 3) -> list[str]:
    out, atual = [], ""
    for w in str(txt or "").upper().split():
        if atual and len(atual) + 1 + len(w) > largura:
            out.append(atual)
            atual = w
        else:
            atual = (atual + " " + w).strip()
    return (out + [atual] if atual else out)[:maximo]


def plano(cenas: list[dict], meios: dict, semente, retrato: bool = False, com_motion: set | None = None,
          so: list[str] | None = None, fixas: dict | None = None) -> dict:
    """{n da cena: coreografia} para as cenas de FOTO, variando: nunca a mesma em seguida, uma de cada 3 fica só com a
    câmera, texto só onde cabe (plano sem motion por cima e frase-chave curta). A mesma semente dá o mesmo plano.
    `so`: as escolhidas a dedo na tela (vazio = sorteio entre todas).
    `fixas`: {n: id ou None} do render anterior (decididas()). Foto que já tinha a sua fica como estava: o sorteio segue a
    ordem das fotos, então trocar a mídia de 4 planos mudava a coreografia das seguintes e regravava 15 (12/11)."""
    rep, rng = repertorio(), random.Random(f"coreo-{semente}")
    rep = {k: v for k, v in rep.items() if k in so} if so and any(k in rep for k in so) else rep
    ordem = list(rep)
    rng.shuffle(ordem)
    fila, saida, ultima, k = [], {}, None, rng.randrange(3)
    for c in cenas:
        dur = float(c.get("dur") or 0)
        if meios.get(c["n"]) != "foto" or dur < MIN_S:
            continue
        # tela em pé: a legenda ocupa o lugar do texto (prova na placa, 12/11); a moldura entra sem ele
        texto = [] if retrato else _linhas(c.get("frase_chave")) if c["n"] not in (com_motion or ()) and len(str(c.get("frase_chave") or "")) <= 30 else []

        def nao_cabe(cid):
            r = rep[cid]
            return (r.get("layout") != "cheia" and dur < MIN_MOLDURA_S) or (r.get("texto") and not texto and not retrato) or (cid == "divide_tela" and retrato) \
                or (r.get("fundo") == "anterior" and c is cenas[0])
        if str(c["n"]) in (fixas or {}):
            cid = fixas[str(c["n"])]
            if cid is SEM or (cid in rep and not nao_cabe(cid)):
                if cid is not SEM:
                    saida[c["n"]] = {"id": cid, **rep[cid], "texto": texto if rep[cid].get("texto") else [], "retrato": retrato}
                ultima = cid
                continue
        k += 1
        if k % 3 == 0:
            ultima = SEM
            continue
        for _ in range(len(ordem)):
            if not fila:
                fila = ordem[:]
            cid = fila.pop(0)
            r = rep[cid]
            if (cid == ultima and len(ordem) > 1) or nao_cabe(cid):
                continue
            saida[c["n"]] = {"id": cid, **r, "texto": texto if r.get("texto") else [], "retrato": retrato}
            ultima = cid
            break
    return saida


def decididas(cenas: list[dict], meios: dict, coreos: dict) -> dict:
    """{n: id ou None} de toda foto que passou pelo sorteio (None = só a câmera): o que o próximo render mantém (`fixas`)."""
    return {str(c["n"]): (coreos.get(c["n"]) or {}).get("id") for c in cenas
            if meios.get(c["n"]) == "foto" and float(c.get("dur") or 0) >= MIN_S}


TEXTO_SAI_S = 0.25  # o texto ao lado some neste tempo, e termina antes de a foto começar a crescer


def _sai_antes(t: float, t_foto: float) -> float:
    """Fator do texto ao lado: 1 até sair, 0 antes de a foto se mexer (antes ele sumia DURANTE o crescimento e a foto
    passava por cima dele ainda visível: caso real, 17/11)."""
    return 1 - min(1.0, max(0.0, (t - (t_foto - TEXTO_SAI_S - 0.05)) / TEXTO_SAI_S))


def quadros(co: dict, n: int, fps: int = FPS) -> list[list[float]]:
    """Estado de cada quadro: [escala, x, y, giro (graus), opacidade, máscara (0–1), moldura (0–1), texto (0–1),
    zoom dentro da foto, deslocamento do fundo]. x e y em frações da tela (1 = uma tela inteira)."""
    L = dict(LAYOUTS[co.get("layout", "centro")])
    if co.get("retrato"):  # tela em pé: quem ia para o lado vai para cima, e o texto fica embaixo
        if co.get("layout") != "cheia":  # a foto fica em cima, longe da legenda (prova na placa, 12/11)
            L["x"], L["y"], L["escala"] = 0.0, -0.17, 0.62
    anim = (biblioteca()["animacoes"].get(co.get("entrada") or "") or {}) if co.get("entrada") else {}
    de, te, cv = anim.get("de") or {}, float(anim.get("dur_s") or 0.5) * (1.2 if anim else 1.0), anim.get("curva", "saida_suave")
    masc, saida, dur = co.get("mascara"), co.get("saida", "fica"), n / fps
    moldura = 0.0 if co.get("layout") == "cheia" else 1.0
    t_muda = min(max(te + 1.0, dur * 0.5), dur - CRESCE_S - 0.9) if saida == "cresce" else dur * 0.42 if saida == "recua" else None
    out = []
    for q in range(n):
        t = q / fps
        k = curva(cv, t / te) if te else 1.0
        e = {"escala": L["escala"] * (float(de.get("escala", 1.0)) + (1 - float(de.get("escala", 1.0))) * k),
             "x": L["x"] + float(de.get("x", 0.0)) * (1 - k), "y": L["y"] + float(de.get("y", 0.0)) * (1 - k),
             "giro": float(L.get("giro", 0.0)) + float(de.get("giro", 0.0)) * (1 - k),
             "opac": float(de.get("opacidade", 1.0)) + (1 - float(de.get("opacidade", 1.0))) * min(1.0, k * 1.5),
             "masc": 1.0, "moldura": moldura, "texto": 0.0, "fundo": float(de.get("empurra_anterior", 0.0)) * -k}
        if "mascara_x" in de or "mascara_y" in de:  # a entrada é a própria revelação (cortina)
            e["masc"] = k
        if de.get("piscadas") and k < 1:
            e["opac"] = float(int(t / te * float(de["piscadas"]) * 2) % 2)
        if masc == "meia":     # tela dividida: a foto ocupa a metade esquerda e depois abre para a tela inteira
            abre = curva("entra_e_sai_suave", (t - max(1.4, dur * 0.55)) / CRESCE_S)
            e["masc"], e["x"] = 0.5 * curva("saida_suave", t / 0.5) + 0.5 * abre, -0.25 * (1 - abre)
            e["texto"] = min(1.0, max(0.0, (t - 0.45) / 0.25)) * _sai_antes(t, max(1.4, dur * 0.55))
        elif masc:
            e["masc"] = curva("entra_e_sai_suave", t / 0.7)
        if saida == "cresce":
            g = curva("entra_e_sai_suave", (t - t_muda) / CRESCE_S)
            for a, alvo in (("escala", 1.0), ("x", 0.0), ("y", 0.0), ("giro", 0.0), ("moldura", 0.0)):
                e[a] += (alvo - e[a]) * g
            e["texto"] = min(1.0, max(0.0, (t - te - 0.1) / 0.25)) * _sai_antes(t, t_muda)
        elif saida == "recua":  # começa na tela cheia e recua para a moldura
            g = curva("entra_e_sai_suave", (t - t_muda) / CRESCE_S)
            for a, ini in (("escala", 1.0), ("x", 0.0), ("y", 0.0), ("giro", 0.0), ("moldura", 0.0)):
                e[a] = ini + (e[a] - ini) * g
        out.append([round(e[a], 4) for a in ("escala", "x", "y", "giro", "opac", "masc", "moldura", "texto")]
                   + [round(1 + ZOOM_DENTRO * t / max(dur, 0.1), 4), round(e["fundo"], 4)])
    return out


# ---- overlays × animações (NetWorking): cada motion por cima entra com uma animação do pacote do TIPO dele ----
OVERLAY_DO_MODELO = {"numero": "A", "titulo": "B", "palavra_chave": "C", "lista": "D", "data": "E", "local": "F",
                     "citacao": "G", "comparacao": "H"}
_DESENHA = {"x", "y", "escala", "opacidade", "giro", "mascara_x", "mascara_y", "piscadas"}  # o que a placa sabe desenhar num painel


def desenhaveis() -> list[str]:
    """As animações de entrada que a placa sabe desenhar num painel (as que a tela oferece para escolher a dedo)."""
    return [a for a, v in biblioteca()["animacoes"].items() if set(v.get("de") or {"?": 0}) <= _DESENHA]


def entradas_dos_overlays(sobre: list[dict], semente, so: list[str] | None = None) -> list[dict]:
    """Uma animação de entrada para cada motion por cima da filmagem, tirada do pacote do overlay daquele tipo
    (número = A, título = B...), nunca a mesma em seguida. A mesma semente dá o mesmo sorteio.
    `so`: as animações escolhidas a dedo na tela (valem para todos os tipos; vazio = o pacote de cada tipo)."""
    b, rng, ultima, out = biblioteca(), random.Random(f"overlay-{semente}"), None, []
    escolhidas = [a for a in so or [] if a in desenhaveis()]
    for o in sobre:
        letra = OVERLAY_DO_MODELO.get((o.get("motion") or {}).get("modelo"), "C")
        pacote = escolhidas or [a for a in b["overlays"][letra]["animacoes"] if a in b["animacoes"] and set(b["animacoes"][a].get("de") or {"?": 0}) <= _DESENHA]
        ultima = rng.choice([a for a in pacote if a != ultima] or pacote or ["surge"])
        out.append({"overlay": letra, "animacao": ultima})
    return out


def entrada_do_overlay(animacao: str, fps: int = FPS) -> dict:
    """Os quadros da entrada de um overlay (o motion entra como um painel inteiro), prontos para a placa."""
    anim = biblioteca()["animacoes"][animacao]
    de = anim.get("de") or {}
    qs = quadros({"layout": "cheia", "entrada": animacao, "saida": "fica"}, int(round(float(anim.get("dur_s") or 0.5) * 1.2 * fps)) + 1, fps)
    for e in qs:
        e[8] = 1.0  # o texto do motion não cresce por dentro
    return {"animacao": animacao, "mascara": "cortina_x" if "mascara_x" in de else "cortina_y" if "mascara_y" in de else None, "quadros": qs}


def sorteio_do_video(pasta) -> dict:
    """O que foi sorteado para um vídeo (a tela mostra): soma o projeto e os blocos dele (render/networking.json)."""
    from collections import Counter
    from pathlib import Path
    pasta, coreos, overlays, b = Path(pasta), Counter(), Counter(), biblioteca()
    for arq in [pasta / "render" / "networking.json", *sorted(pasta.glob("blocos/*/render/networking.json"))]:
        d = ler_json(arq, {}) or {}
        coreos.update((d.get("coreografias") or {}).values())
        overlays.update((o["overlay"], o["animacao"]) for o in d.get("overlays") or [])
    return {"variacoes": len(coreos) + len(overlays),
            "coreografias": [{"nome": k.replace("_", " "), "vezes": v} for k, v in coreos.most_common()],
            "overlays": [{"overlay": o, "tipo": (b["overlays"].get(o) or {}).get("tipo", ""), "animacao": a.replace("_", " "), "vezes": v}
                         for (o, a), v in overlays.most_common()]}


def para_o_render(co: dict, n: int, fps: int = FPS) -> dict:
    """O que vai no trabalho da placa: só números prontos (a placa não decide nada)."""
    L = LAYOUTS[co.get("layout", "centro")]
    tx, ty = L.get("texto") or (0.30, 0.0)
    if co.get("mascara") == "meia":
        tx, ty = 0.25, 0.0
    if co.get("retrato"):
        tx, ty = 0.0, 0.225
    return {"id": co["id"], "mascara": co.get("mascara"), "fundo": co.get("fundo", "borrado"),
            "texto": {"linhas": co["texto"], "x": tx, "y": ty} if co.get("texto") else None, "quadros": quadros(co, n, fps)}


def texto_sob_a_foto(r: dict, largura: int = 1920, altura: int = 1080) -> list[int]:
    """Conferência por conta (sem placa): os quadros em que o texto ao lado ainda aparece e a foto (com o papel da
    moldura) já está em cima dele. `r` é o que vai para a placa (para_o_render). Vazio = nenhum quadro com sobreposição."""
    t = r.get("texto")
    if not t or not t.get("linhas"):
        return []
    W, H = largura, altura
    tam = H * (0.085 if W >= H else 0.05)  # os mesmos do desenho na placa (gpu/render_gpu.py, Coreografia)
    larg = min(W * (0.36 if W >= H else 0.84), max(len(l) for l in t["linhas"]) * 0.56 * tam)
    alt = tam * 1.15 * len(t["linhas"])
    cx, cy = W * (0.5 + t["x"]), H * (0.5 + t["y"])
    borda = max(6.0, 0.012 * H)
    out = []
    for q, (s, x, y, giro, opac, masc, mold, txt, *_resto) in enumerate(r["quadros"]):
        if txt <= 0.05 or opac < 0.05:
            continue
        g = math.radians(abs(giro))
        hw0, hh0 = s * W / 2 + borda * mold, s * H / 2 + borda * mold
        hw, hh = hw0 * math.cos(g) + hh0 * math.sin(g), hw0 * math.sin(g) + hh0 * math.cos(g)
        fx0, fx1, fy0, fy1 = W * (0.5 + x) - hw, W * (0.5 + x) + hw, H * (0.5 + y) - hh, H * (0.5 + y) + hh
        if r.get("mascara") == "meia":  # a foto só aparece até a ponta da máscara
            fx1 = min(fx1, masc * W)
        if fx0 < cx + larg / 2 and fx1 > cx - larg / 2 and fy0 < cy + alt / 2 and fy1 > cy - alt / 2:
            out.append(q)
    return out
