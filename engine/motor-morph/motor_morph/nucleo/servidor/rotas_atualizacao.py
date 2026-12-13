# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Buscar atualização, só na versão grátis: o botão da barra da esquerda confere o GitHub e,
se houver versão nova, avança a pasta até ela (git fetch + merge --ff-only), o mesmo que o ATUALIZAR_MOTOR_MORPH.bat faz.

- POST /api/atualizacao/buscar  -> {mudou, msg, reinstalar}
- GET  /api/atualizacao/versao   -> {estado, msg, local, publicada}: a última conferência (refeita a cada 30 min)
- POST /api/atualizacao/conferir -> o mesmo, conferindo agora
- GET  /api/atualizacao/novidades -> {atual, notas, abrir}: as notas do NOVIDADES.md (janela O que mudou)
- POST /api/atualizacao/novidades/vistas -> marca que a janela já mostrou as notas desta versão
estado: "atualizado", "nova" ou "sem_conferir". Nunca "atualizado" sem ter lido a versão publicada: sem internet, sem
resposta do GitHub ou sem número para comparar, a tela diz que não conseguiu conferir.
Projetos, vozes, configuração e programas instalados ficam fora do git (.gitignore): atualizar não mexe neles. Com
produção rodando, só avisa que há versão nova: trocar o código no meio estragaria a produção."""
from __future__ import annotations

from ..atualizacao import buscar, conferir_versao, marcar_vistas, novidades


def GET(partes, dados, h):
    if partes == ["api", "atualizacao", "versao"]:
        return conferir_versao()
    if partes == ["api", "atualizacao", "novidades"]:
        return novidades()
    return None


def POST(partes, dados, h):
    if partes == ["api", "atualizacao", "buscar"]:
        return buscar()
    if partes == ["api", "atualizacao", "conferir"]:
        return conferir_versao(agora=True)
    if partes == ["api", "atualizacao", "novidades", "vistas"]:
        return marcar_vistas(novidades()["atual"])
    return None
