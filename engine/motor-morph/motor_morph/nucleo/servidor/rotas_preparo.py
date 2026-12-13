# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Preparo da versão grátis (sistema anti-burro): o que falta para produzir e os botões que resolvem.

GET  /api/preparo                  -> {pronto, itens, comando_codex, abrir_assistente}  (só lê: nunca chama IA)
POST /api/preparo/auto             -> Pegar leve + teste das IAs (gasta um pouquinho da cota: a tela avisa antes)
POST /api/preparo/instalar-claude  -> abre a janela visível do instalador oficial (a tela confirma antes)
"""
from __future__ import annotations

from .. import preparo


def GET(partes, dados, h):
    if partes == ["api", "preparo"]:
        return preparo.checar()
    return None


def POST(partes, dados, h):
    if partes == ["api", "preparo", "auto"]:
        return preparo.deixar_tudo_pronto()
    if partes == ["api", "preparo", "instalar-claude"]:
        return preparo.instalar_claude()
    return None
