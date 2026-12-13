# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Onde o cartão da figura em foco entra (lote 3): nunca em cima da figura.

A placa projeta a máscara da região na tela (no começo e no fim do comentário, por causa da deriva da câmera), reduz e
manda aqui só a grade de ocupado (alguns milhares de células). Daqui sai o lugar do cartão: a área livre mais longe da
figura, com folga, e a porcentagem do cartão que cai sobre a máscara (tem de ser 0; o render avisa se não for).
Só numpy: o teste roda sem placa (testes/test_mapa_obra.py).
"""
from __future__ import annotations

import numpy as np

GRADE = (9, 7)  # posições testadas: colunas × linhas, de borda a borda dentro da margem


def _somas(integ: np.ndarray, x: int, y: int, w: int, h: int) -> int:
    H, W = integ.shape[0] - 1, integ.shape[1] - 1
    x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
    if x1 <= x0 or y1 <= y0:
        return 0
    return int(integ[y1, x1] - integ[y0, x1] - integ[y1, x0] + integ[y0, x0])


def lugar(ocupado: np.ndarray, tw: int, th: int, margem: int, folga: int) -> tuple[int, int, float]:
    """(x, y, % do cartão sobre a figura) no tamanho de `ocupado` (True = figura). `folga`: distância mínima da figura.
    Prefere o lugar sem figura nem na folga e, entre esses, o mais longe do centro da figura (empate: mais embaixo)."""
    H, W = ocupado.shape
    integ = np.pad(ocupado.astype(np.int64).cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    ys, xs = np.nonzero(ocupado)
    cx, cy = (xs.mean(), ys.mean()) if len(xs) else (W / 2, H / 2)
    cands = []
    for gx in np.linspace(margem, max(margem, W - tw - margem), GRADE[0]):
        for gy in np.linspace(margem, max(margem, H - th - margem), GRADE[1]):
            x, y = int(round(gx)), int(round(gy))
            perto = _somas(integ, x - folga, y - folga, tw + 2 * folga, th + 2 * folga)
            sobre = _somas(integ, x, y, tw, th)
            dist = float(np.hypot(x + tw / 2 - cx, y + th / 2 - cy))
            cands.append((perto > 0, sobre, -dist, -y, x, y))
    _, sobre, _, _, x, y = min(cands)
    return x, y, round(100.0 * sobre / max(1, tw * th), 2)


# ------------------------- tamanho do cartão: sempre cabe na largura (18/11: o fim de um título saía cortado) -------------------------
TAMANHOS = {"balao": (20, 34), "maquina": (20, 28), "galeria": (20, 28), "cinematico": (28, 26),
            "impasto": (30, 31), "cinejornal": (24, 28)}  # (nome da figura, comentário) em px a 1080, antes de encolher
TRACK = {"cinematico": 0.14, "cinejornal": 0.17, "impasto": 0.04}  # espaço entre letras do nome (fração do tamanho); outros 0,25
LINHAS_MAX = 4


def quebrar(txt: str, f, larg: float) -> list[str]:
    linhas, atual = [], ""
    for p in txt.split():
        t = f"{atual} {p}".strip()
        if atual and f.getlength(t) > larg:
            linhas.append(atual)
            atual = p
        else:
            atual = t
    return linhas + ([atual] if atual else [])


def largura_espacada(txt: str, f, track: float) -> float:
    return sum(f.getlength(ch) for ch in txt) + track * max(0, len(txt) - 1)


def medidas(mod: str, titulo: str, texto: str, fontes: dict, u: float, larg_max: int) -> dict:
    """Letras e linhas que CABEM: o nome encolhe até caber numa linha; o comentário quebra em até LINHAS_MAX linhas e encolhe
    se ainda passar (palavra comprida ou texto longo). No impasto as pontas da faixa de tinta são inclinadas: folga dos dois lados."""
    from PIL import ImageFont
    pad = int(24 * u)
    esq, dir_ = (int(30 * u), int(36 * u)) if mod == "impasto" else (0, 0)
    util = larg_max - 2 * pad - esq - dir_
    tit, (tk, tt) = titulo.upper(), TAMANHOS[mod]
    for s in range(tk, 5, -1):  # nome longo de letras largas encolhe mais: nunca sai da caixa
        fk = ImageFont.truetype(fontes["rotulo"], max(8, int(s * u)))
        track = TRACK.get(mod, 0.25) * fk.size
        if largura_espacada(tit, fk, track) <= util:
            break
    for s in range(tt, 9, -1):
        ft = ImageFont.truetype(fontes["texto"], max(8, int(s * u)))
        linhas = quebrar(texto, ft, util)
        if len(linhas) <= LINHAS_MAX and max(ft.getlength(x) for x in linhas) <= util:
            break
    larg = max(max(ft.getlength(x) for x in linhas), largura_espacada(tit, fk, track))
    return {"fk": fk, "ft": ft, "track": track, "tit": tit, "linhas": linhas[:LINHAS_MAX], "pad": pad, "esq": esq,
            "tw": int(min(larg_max, larg + 2 * pad + esq + dir_)), "util": util}
