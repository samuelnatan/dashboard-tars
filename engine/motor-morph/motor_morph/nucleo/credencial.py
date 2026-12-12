# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Credencial local por instalação (auditoria do amigo, item "Alta": API local sem credencial).

Antes, qualquer programa ou extensão do PC que falasse com 127.0.0.1:4330 lia os projetos (Host, Origin e Sec-Fetch já
barravam sites e DNS rebinding). Agora a API pede uma credencial aleatória desta instalação:
- a página do estúdio recebe a credencial num cookie fechado (HttpOnly, SameSite=Strict) quando o servidor entrega a
  página; o navegador manda o cookie em todo pedido dela, inclusive <img> e <video>, sem mudar o JavaScript;
- programas locais do próprio MOTOR MORPH (MCP da IA guia, o desligar do servidor) leem a credencial deste arquivo e mandam
  no cabeçalho X-Motor MORPH-Chave;
- a extensão usa um CÓDIGO curto e separado (cabeçalho X-Motor MORPH-Extensao), que a pessoa cola uma vez no painel dela
  (Geração no navegador › Conectar a extensão). Outra extensão, sem o código, não recebe nada.
O arquivo fica em cache/ (fora do git e da Beta): cada instalação gera a sua na primeira vez.
"""
from __future__ import annotations

import hmac
import json
import secrets
from http.cookies import CookieError, SimpleCookie

from .util import RAIZ, gravar_json, ler_json

ARQ = RAIZ / "cache" / "credencial_local.json"
CABECALHO = "X-Motor MORPH-Chave"
CABECALHO_EXTENSAO = "X-Motor MORPH-Extensao"
_MEM: dict = {}


def _dados() -> dict:
    if not _MEM:
        d = ler_json(ARQ, {}) or {}
        if not d.get("pagina") or not d.get("extensao"):
            novo = {"pagina": secrets.token_hex(24), "extensao": "-".join(secrets.token_hex(2) for _ in range(4))}
            ARQ.parent.mkdir(parents=True, exist_ok=True)
            try:  # criação exclusiva: o servidor e o MCP da IA guia nascendo juntos ficam com a MESMA credencial
                with open(ARQ, "x", encoding="utf-8") as f:
                    json.dump(novo, f)
                d = novo
            except FileExistsError:
                d = ler_json(ARQ, {}) or {}
                if not d.get("pagina") or not d.get("extensao"):  # arquivo estragado: refaz (a página recarrega o cookie)
                    gravar_json(ARQ, novo)
                    d = novo
        _MEM.update(d)
    return _MEM


def pagina() -> str:
    return _dados()["pagina"]


def extensao() -> str:
    """O código que a pessoa cola no painel da extensão (ex.: 3f9a-0c21-77be-d410)."""
    return _dados()["extensao"]


def _igual(dado, esperado: str) -> bool:
    return bool(dado) and hmac.compare_digest(str(dado).strip().lower(), esperado)


def cabecalho() -> dict:
    """Para programas locais do MOTOR MORPH que chamam a API."""
    return {CABECALHO: pagina()}


def nome_do_cookie() -> str:
    """Cookie não separa por porta: o nome leva um pedaço da credencial, e duas instalações no mesmo PC não se apagam."""
    return f"motor_morph_{pagina()[:8]}"


def cookie() -> str:
    return f"{nome_do_cookie()}={pagina()}; Path=/; HttpOnly; SameSite=Strict"


def da_pagina(headers) -> bool:
    """O pedido traz a credencial da página (cookie) ou de programa local (cabeçalho)?"""
    if _igual(headers.get(CABECALHO), pagina()):
        return True
    try:
        c = SimpleCookie(headers.get("Cookie") or "")
    except CookieError:
        return False
    return nome_do_cookie() in c and _igual(c[nome_do_cookie()].value, pagina())


def da_extensao(headers) -> bool:
    return _igual(headers.get(CABECALHO_EXTENSAO), extensao())
