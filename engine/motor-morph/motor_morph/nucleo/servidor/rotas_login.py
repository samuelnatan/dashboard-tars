# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Login das IAs de verdade (12/11): o rodapé do estúdio dizia "login vencido" enquanto existisse qualquer projeto
antigo que falhou por login, mesmo com o login de volta. Agora vale o registro das chamadas (llm.marcar_login):
a IA só aparece como vencida se a ÚLTIMA chamada dela foi recusada por login.

GET /api/login-ia → {"vencidos": ["Claude Code", ...]}
"""
from .. import llm


def GET(partes, dados, h):
    if partes == ["api", "login-ia"]:
        return {"vencidos": llm.logins_vencidos()}
    return None
