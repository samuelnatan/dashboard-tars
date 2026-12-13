# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Edição com semente e um botão de intensidade 0–100 (regra do estúdio).

A intensidade dá o ritmo, a densidade de motion, as transições e o respiro (não só a força de cada cena). Cada papel tem
uma cota por minuto e uma distância mínima entre dois iguais; uma janela de diversidade recusa o que repetiria estilo,
família, posição e força perto do anterior; depois de um momento forte vem um respiro obrigatório. Mesma semente, mesma
edição; "Gerar de novo" usa outra semente (ela só desempata e embaralha a ordem de quem tem a mesma prioridade).

Momento: {"id", "t", "papel", "estilo", "familia", "posicao", "forca" (0–1)}. Devolve (escolhidos, recusas com motivo).
"""
from __future__ import annotations

import math
import random

PAPEIS = ("abertura", "capitulo", "frase_forte", "enfase", "dado", "apoio", "fecho")
COTA_MIN = {"abertura": 1, "capitulo": 1.5, "frase_forte": 2, "enfase": 4, "dado": 4, "apoio": 3, "fecho": 1}  # por minuto, em 100
DIST_S = {"abertura": 0, "capitulo": 40, "frase_forte": 20, "enfase": 8, "dado": 8, "apoio": 10, "fecho": 0}   # em 100
PRIORIDADE = {p: i for i, p in enumerate(("abertura", "fecho", "capitulo", "dado", "frase_forte", "enfase", "apoio"))}
JANELA_S = 15.0   # diversidade: o que o vídeo mostrou nos últimos 15 s
FORTE = 0.75      # força a partir da qual vem o respiro


def parametros(intensidade: float) -> dict:
    """O que o botão 0–100 controla além dos momentos: motion por minuto, fração de cortes com transição e o respiro."""
    k = max(0.0, min(100.0, float(intensidade))) / 100
    return {"sobre_min": round(1 + 7 * k, 1), "transicoes": round(0.1 + 0.5 * k, 2), "respiro_s": round(4.0 - 2.5 * k, 2),
            "fator_cota": round(0.25 + 0.75 * k, 3), "fator_dist": round(1.8 - 0.8 * k, 3)}


def planejar(momentos: list[dict], duracao: float, intensidade: float = 50, semente: int = 0) -> tuple[list[dict], list[dict]]:
    par, rng = parametros(intensidade), random.Random(semente)
    minutos = max(duracao, 1.0) / 60
    teto = {p: (1 if p in ("abertura", "fecho") else max(1, math.floor(COTA_MIN[p] * par["fator_cota"] * minutos))) for p in PAPEIS}
    ordem = sorted(momentos, key=lambda m: (PRIORIDADE.get(m.get("papel"), 9), -float(m.get("forca") or 0), rng.random()))
    escolhidos, recusas, conta = [], [], {p: 0 for p in PAPEIS}

    def perto(m, outro):
        return abs(outro["t"] - m["t"]) < JANELA_S

    for m in ordem:
        papel = m.get("papel") if m.get("papel") in PAPEIS else "apoio"
        motivo = None
        if conta[papel] >= teto[papel]:
            motivo = f"cota de '{papel}' cheia ({teto[papel]} neste vídeo com intensidade {intensidade:g})"
        else:
            dist = DIST_S[papel] * par["fator_dist"]
            igual = next((o for o in escolhidos if (o.get("papel") or "apoio") == papel and abs(o["t"] - m["t"]) < dist), None)
            forte = next((o for o in escolhidos if float(o.get("forca") or 0) >= FORTE and 0 < m["t"] - o["t"] < par["respiro_s"]), None)
            vizinhos = [o for o in escolhidos if perto(m, o)]
            repete = max((sum(o.get(c) is not None and o.get(c) == m.get(c) for c in ("estilo", "familia", "posicao"))
                          + (round(float(o.get("forca") or 0), 1) == round(float(m.get("forca") or 0), 1)) for o in vizinhos), default=0)
            if igual:
                motivo = f"outro '{papel}' a {abs(igual['t'] - m['t']):.1f} s (mínimo {dist:.0f} s)"
            elif forte and papel not in ("abertura", "fecho"):
                motivo = f"respiro de {par['respiro_s']:g} s depois do momento forte em {forte['t']:.1f} s"
            elif repete >= 3:
                motivo = "repetiria estilo, família, posição e força perto demais do anterior"
        if motivo:
            recusas.append({"id": m.get("id"), "motivo": motivo})
            continue
        conta[papel] += 1
        escolhidos.append(m)
    return sorted(escolhidos, key=lambda m: m["t"]), recusas


def papel_do_motion(o: dict) -> str:
    """O papel de uma entrada de motion por cima, pelo tipo que a direção escolheu."""
    if o.get("titulo_video"):
        return "abertura"
    return {"numero": "dado", "data": "dado", "comparacao": "dado", "citacao": "frase_forte", "palavra_chave": "enfase",
            "lista": "apoio", "local": "apoio"}.get((o.get("motion") or {}).get("modelo"), "apoio")
