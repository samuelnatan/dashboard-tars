# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Efeitos de filme ligados à história, sem chamada nova de IA.

- Viradas: cenas cuja `funcao` (já escrita pela direção) é uma virada ou um novo capítulo. Com
  `edicao.transicao.luz_nas_viradas` no pacote, o corte para elas vira o clarão "luz", com 12 s de folga entre clarões.
- Passado: cenas que a direção marcou `passado` (lembrança, flashback) ficam envelhecidas, no máximo 1/3 do vídeo.
"""
from __future__ import annotations

VIRADAS = ("virada", "reviravolta", "novo capitulo", "novo capítulo", "capitulo", "capítulo", "revelacao", "revelação")
FOLGA_S = 12.0


def virada(c: dict) -> bool:
    return (c.get("funcao") or "").strip().lower() in VIRADAS


def transicoes(trs: list, cenas: list[dict], ed_cfg: dict | None) -> list:
    """trs[i] é a transição que entra na cena i (pacotes.transicoes)."""
    if not ((ed_cfg or {}).get("transicao") or {}).get("luz_nas_viradas"):
        return trs
    out, ultimo = list(trs), -FOLGA_S
    for i, c in enumerate(cenas):
        if i and virada(c) and c["ini"] - ultimo >= FOLGA_S:
            out[i], ultimo = "luz", c["ini"]
    return out


def passado(cenas: list[dict]) -> set:
    marcadas = [c["n"] for c in cenas if c.get("passado")]
    return set(marcadas[: max(1, len(cenas) // 3)])
