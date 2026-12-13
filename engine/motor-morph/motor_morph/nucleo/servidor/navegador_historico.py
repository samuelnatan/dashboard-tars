# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Histórico da geração no navegador (tela Flow): uma linha por fato (entrega, recusa, pausa, login, reserva) em
cache/navegador_historico.jsonl. Um histórico que falha nunca pode derrubar uma entrega."""
from __future__ import annotations

import json
import threading
import time

from ..util import RAIZ

ARQ = RAIZ / "cache" / "navegador_historico.jsonl"
TIPOS = {"entregue", "recusada", "pausa", "continuou", "login_ok", "login_falhou", "reserva"}
_CORTES = {"site": 80, "projeto": 120, "arquivo": 160, "texto": 300}
_MAX_BYTES, _MANTER = 400_000, 1000
_TRAVA = threading.Lock()


def anotar(tipo: str, *, site: str = "", projeto: str = "", arquivo: str = "", texto: str = "") -> None:
    if tipo not in TIPOS:
        return
    campos = {"site": site, "projeto": projeto, "arquivo": arquivo, "texto": texto}
    linha = {"quando": time.time(), "tipo": tipo} | {k: str(campos[k] or "")[:n] for k, n in _CORTES.items()}
    try:
        with _TRAVA:
            ARQ.parent.mkdir(parents=True, exist_ok=True)
            with open(ARQ, "a", encoding="utf-8") as f:
                f.write(json.dumps(linha, ensure_ascii=False) + "\n")
            if ARQ.stat().st_size > _MAX_BYTES:  # poda: só as últimas linhas ficam
                ultimas = ARQ.read_text(encoding="utf-8", errors="replace").splitlines()[-_MANTER:]
                ARQ.write_text("\n".join(ultimas) + "\n", encoding="utf-8")
    except (OSError, ValueError):
        pass


def ler(limite: int = 200) -> dict:
    try:
        linhas = ARQ.read_text(encoding="utf-8", errors="replace").splitlines()
    except (OSError, ValueError):
        return {"itens": [], "desde": None}
    itens = []
    for l in linhas:
        try:
            d = json.loads(l)
            if isinstance(d, dict) and d.get("tipo") in TIPOS and isinstance(d.get("quando"), (int, float)):
                itens.append(d)
        except ValueError:
            continue  # linha estragada
    return {"itens": itens[::-1][:limite], "desde": itens[0]["quando"] if itens else None}
