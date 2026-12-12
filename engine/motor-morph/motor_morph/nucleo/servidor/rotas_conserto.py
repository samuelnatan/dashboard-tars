# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Conserte o MOTOR MORPH (versão grátis): a conferência do PC e os consertos da lista fechada (motor_morph/nucleo/conserto.py).

GET  /api/conserto              -> {itens, consertos, problemas}  (só lê; não chama IA)
POST /api/conserto/aplicar {id} -> {ok, msg, fechar?}  (sempre depois do clique em Fazer na tela)
O reparo da instalação abre o instalador numa janela que espera este servidor fechar; por isso, depois de responder, o
servidor sai (produção em andamento roda em processo próprio, mas o reparo nem começa com vídeo sendo feito).
"""
from __future__ import annotations

import os
import threading

from .. import conserto


def GET(partes, dados, h):
    if partes == ["api", "conserto"]:
        return conserto.conferir_pc()
    return None


def POST(partes, dados, h):
    if partes == ["api", "conserto", "aplicar"]:
        r = conserto.aplicar_conserto(str((dados or {}).get("id") or ""))
        if r.get("fechar"):
            threading.Timer(1.5, lambda: os._exit(0)).start()  # a resposta sai antes; a janela do reparo espera este fim
        return r
    return None
