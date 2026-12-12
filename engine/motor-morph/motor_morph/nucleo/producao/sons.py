# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Desenho de som automático: onde cada efeito sintetizado (gpu/sons_gpu.py) entra. Só regras, sem IA.

Cada gráfico e cada corte pede o seu som,
mas "barulhinho, não toda hora". Os tempos saem do render (quadro exato de cada corte).
"""
from __future__ import annotations

from ..util import FPS

# som de destaque logo depois que o gráfico entra, pelo modelo de motion da cena
ACENTO = {"numero": "baque", "data": "baque", "lista": "tique", "citacao": "papel", "comparacao": "estalo",
          "local": "zumbido"}
PRIORIDADE = {"impacto": 9, "baque": 8, "subida": 7, "sopro": 6, "sino": 6, "papel": 5, "estalo": 5, "zumbido": 4,
              "digitar": 4, "estatica": 4, "passada": 3, "tique": 2}
PASSADA_MIN_S = 4.0     # corte de foto com som no máximo a cada 4 s, e só um corte sim, outro não


def planejar(cenas: list[dict], render: list[dict], sobre: list[dict], gancho_fim: float = 0.0) -> list[dict]:
    """gancho_fim: fim da abertura montada (direcao/gancho.json): tensão subindo até ela e um impacto no título."""
    corte = {r["n"]: r["f0"] / FPS for r in render}
    ev, ultima_passada, alterna = [{"t": 0.0, "som": "impacto"}], -99.0, False
    if gancho_fim >= 2.5:
        ev += [{"t": gancho_fim - 1.8, "som": "subida"}, {"t": gancho_fim, "som": "impacto"}]
    for c in cenas:
        tc = corte.get(c["n"])
        if not tc or c.get("tipo") == "preto":  # a tela preta de fim entra em silêncio
            continue
        if c.get("tipo") == "motion":
            ev.append({"t": max(0.0, tc - 0.25), "som": "sopro"})          # o ar passa por cima do corte
            acento = ACENTO.get((c.get("motion") or {}).get("modelo"))
            if acento:
                ev.append({"t": tc + 0.35, "som": acento})
        else:
            alterna = not alterna
            if alterna and (tc < gancho_fim or tc - ultima_passada >= PASSADA_MIN_S):   # no gancho, cortes rápidos
                ev.append({"t": max(0.0, tc - 0.12), "som": "passada"})
                ultima_passada = tc
    ev += [{"t": float(s["ini"]), "som": "estalo"} for s in sobre]
    return faxina(ev)


def faxina(ev: list[dict]) -> list[dict]:
    """Menos sons e mais limpos: o mesmo som duas vezes em 0,25 s toca uma vez; dois sons a menos de 0,08 s ficam
    só com o mais importante."""
    out: list[dict] = []
    for e in sorted(ev, key=lambda e: e["t"]):
        if any(o["som"] == e["som"] and e["t"] - o["t"] < 0.25 for o in out[-6:]):
            continue
        if out and e["t"] - out[-1]["t"] < 0.08:
            if PRIORIDADE.get(e["som"], 0) > PRIORIDADE.get(out[-1]["som"], 0):
                out[-1] = e
            continue
        out.append(e)
    return [{"t": round(e["t"], 3), "som": e["som"]} for e in out]
