# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""O que o MOTOR MORPH já sabe do login no Flow (perfil do próprio MOTOR MORPH): lido pela tela Conexões, gravado por conferir_login."""
from __future__ import annotations

import time

from ..util import RAIZ, gravar_json, ler_json

ARQ = RAIZ / "cache" / "navegador_login.json"  # {provedor: {"ok_em": epoch, "falha_em": epoch, "falha_msg": texto}}


def registrar(provedor: str, ok: bool, msg: str = "") -> None:
    d = ler_json(ARQ, {}) or {}
    # só o resultado mais novo fica: duas conferências no mesmo tique do relógio do Windows (15 ms) empatavam na hora
    d[provedor] = {"ok_em": time.time()} if ok else {"falha_em": time.time(), "falha_msg": msg[:200]}
    gravar_json(ARQ, d)
    from ..servidor import navegador_historico  # dentro da função: midia não importa o servidor no topo
    navegador_historico.anotar("login_ok" if ok else "login_falhou", site=provedor, texto="" if ok else msg)


def ler(provedor: str = "flow") -> dict:
    """Só o que foi gravado ou medido agora; nada aqui prova que o Flow gera (isso depende do login dele)."""
    from . import geracao, teto_flow
    x = (ler_json(ARQ, {}) or {}).get(provedor) or {}
    ok, falha = x.get("ok_em"), x.get("falha_em")
    return {"login_ok_em": ok if ok and (not falha or ok > falha) else None,
            "falha_em": falha if falha and (not ok or falha > ok) else None, "falha_msg": x.get("falha_msg") or "",
            "janela_aberta": geracao.perfil_em_uso(geracao.NAVEGADOR_IA / "perfil"),
            "teto_por_video": teto_flow.limite()}
