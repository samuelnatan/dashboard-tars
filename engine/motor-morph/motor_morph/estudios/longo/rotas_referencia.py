# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Referência do roteiro por link (tela da referência, t05): a fala do começo do vídeo vira texto.

- POST /api/referencia/link {url}: primeiro a legenda que o vídeo já tem (a do dono ou a automática, no idioma do vídeo),
  pelo próprio yt-dlp, sem a placa de vídeo (11/12: funciona até em PC sem placa compatível). Sem legenda: baixa só o
  áudio (yt-dlp, rede) e o Whisper escreve na placa de vídeo (tempos.reconhecer → rodar_gpu, com a trava da placa).
  A resposta diz de onde veio o texto ("origem"). O mesmo link não é ouvido duas vezes (cache).
- GET /api/referencia/link: em que passo está o "Ouvir o link" em curso (a janela pergunta a cada 2 s).
No processador fica só a leitura da legenda e a conversão do áudio para o formato do Whisper (FFmpeg, leve)."""
from __future__ import annotations

from ...nucleo.midia.ouvir_link import andamento, transcrever_link


def GET(partes, dados, h):
    if partes == ["api", "referencia", "link"]:
        return andamento()
    return None


def POST(partes, dados, h):
    if partes == ["api", "referencia", "link"]:
        return transcrever_link(dados)
    return None
