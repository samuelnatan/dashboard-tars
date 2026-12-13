# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""A IA propõe O QUÊ, o código decide QUANDO (regra do estúdio): para motion por cima, cartões e palavras na tela
a IA indica só o estilo e a palavra-âncora de cada frase; aqui se calcula a entrada e a saída pela palavra dita.

Choque entre vizinhos, nesta ordem: 1) corta a sobra do anterior (sem passar do tempo de leitura dele); 2) senão atrasa
a entrada do novo (até ATRASO_MAX depois da palavra); 3) senão recusa. Toda recusa volta com o motivo, e `ensaio` mostra
as mesmas recusas sem aplicar nada (é a mesma conta, sem gravar).

Proposta: {"id", "ancora": palavra dita, "texto": o que vai na tela, "estilo", "dur": duração desejada,
"ini_min"/"fim_max": limites (cena)}; sem âncora e com "ini"/"fim", a entrada fica onde está e conta nos choques.
Palavras: [{"t", "ini", "fim"}] dos tempos da voz.
"""
from __future__ import annotations

import re
import unicodedata

from . import leitura

ANTES = 0.4        # a entrada vem 0,4 s antes da palavra (o olho chega junto com o ouvido)
FOLGA = 0.15       # espaço mínimo entre duas entradas
ATRASO_MAX = 0.8   # quanto a entrada pode atrasar depois da palavra antes de perder o sentido
DUR_MAX = 4.0


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", str(s or "").lower()).encode("ascii", "ignore").decode()
    return re.sub(r"[^0-9a-z]+", "", s)


def _momento(ancora: str, palavras: list[dict], ini_min: float, fim_max: float) -> dict | None:
    """A primeira vez que a palavra-âncora é dita dentro dos limites (âncora de várias palavras: a primeira delas)."""
    alvo = _norm((str(ancora or "").split() or [""])[0])
    return next((w for w in palavras if alvo and ini_min <= w["ini"] < fim_max and _norm(w["t"]) == alvo), None) if alvo else None


def encaixar(propostas: list[dict], palavras: list[dict]) -> tuple[list[dict], list[dict]]:
    """Devolve (entradas com ini/fim, recusas com motivo). Determinístico: a mesma entrada dá o mesmo resultado."""
    postas, recusas = [], []
    for pr in propostas:
        ini_min, fim_max = float(pr.get("ini_min", 0.0)), float(pr.get("fim_max", 1e9))
        if not pr.get("ancora") and "ini" in pr:  # entrada já marcada (sem âncora): entra como está e conta nos choques
            postas.append({**pr, "_w": {"ini": pr["ini"] + ANTES}, "_leitura": min(pr["fim"] - pr["ini"], leitura.tempo_de_leitura(pr.get("texto") or ""))})
            continue
        w = _momento(pr.get("ancora"), palavras, ini_min, fim_max)
        if w is None:
            recusas.append({"id": pr.get("id"), "motivo": f"a palavra-âncora '{pr.get('ancora')}' não é dita nesse trecho"})
            continue
        leitura_s = leitura.tempo_de_leitura(pr.get("texto") or pr.get("ancora") or "")
        postas.append({**pr, "_w": w, "_leitura": leitura_s, "ini": max(ini_min, w["ini"] - ANTES),
                       "fim": min(fim_max, max(w["ini"] - ANTES, ini_min) + min(DUR_MAX, max(leitura_s, float(pr.get("dur") or 1.2))))})
    postas.sort(key=lambda e: e["ini"])
    out: list[dict] = []
    for e in postas:
        if e["fim"] - e["ini"] < e["_leitura"] - 1e-6:
            recusas.append({"id": e.get("id"), "motivo": f"não cabe: o trecho tem {e['fim'] - e['ini']:.1f} s e a leitura pede {e['_leitura']:.1f} s"})
            continue
        ant = out[-1] if out else None
        if ant and e["ini"] < ant["fim"] + FOLGA:
            corte = e["ini"] - FOLGA
            if corte - ant["ini"] >= ant["_leitura"]:          # 1) corta a sobra do anterior
                ant["fim"] = corte
            else:                                               # 2) atrasa a entrada do novo
                novo_ini = ant["fim"] + FOLGA
                if novo_ini - e["_w"]["ini"] <= ATRASO_MAX and min(e.get("fim_max", 1e9), novo_ini + (e["fim"] - e["ini"])) - novo_ini >= e["_leitura"]:
                    dur = e["fim"] - e["ini"]
                    e["ini"], e["fim"] = novo_ini, min(float(e.get("fim_max", 1e9)), novo_ini + dur)
                else:                                           # 3) recusa
                    recusas.append({"id": e.get("id"), "motivo": f"choca com '{ant.get('id')}' e atrasar passaria de {ATRASO_MAX} s depois da palavra"})
                    continue
        out.append(e)
    return [{k: (round(v, 3) if k in ("ini", "fim") else v) for k, v in e.items() if not k.startswith("_")} for e in out], recusas


def ensaio(propostas: list[dict], palavras: list[dict]) -> list[dict]:
    """Ensaio a seco: as recusas que `encaixar` daria, sem aplicar nada."""
    return encaixar([dict(p) for p in propostas], palavras)[1]
