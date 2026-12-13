# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Trazer estilo novo (tela Estilos › Importar): POST /api/estilos/importar, corpo cru.

O corpo é o .zip (cabeçalho X-Nome); ou, sem corpo, X-Pasta com o caminho de uma pasta deste computador. X-Instalar: 1
instala; sem ele só confere. É função do MOTOR MORPH Turbo: a versão distribuída recebe os estilos novos pelas atualizações.
"""
from __future__ import annotations

import uuid
from urllib.parse import unquote

from ..config import cortes
from ..motion import importar_estilo

TURBO = "Importar estilo é do MOTOR MORPH Turbo; nesta versão os estilos novos chegam pelas atualizações."


def receber(h, tam: int) -> None:
    try:
        if cortes().get("estilos"):  # versão distribuída (gratuita ou Beta)
            return h._erro(TURBO, 403)
        instalar, pasta = h.headers.get("X-Instalar") == "1", unquote(h.headers.get("X-Pasta", ""))
        if pasta:
            return h._json(importar_estilo.importar(pasta, instalar))
        if not 0 < tam <= importar_estilo.LIM_ZIP:
            raise ValueError("Escolha um .zip de até 80 MB.")
        importar_estilo.CACHE.mkdir(parents=True, exist_ok=True)
        zip_ = importar_estilo.CACHE / f"envio-{uuid.uuid4().hex}.zip"
        try:
            falta = tam
            with open(zip_, "wb") as f:  # em blocos, sem pôr o .zip inteiro na memória
                while falta > 0 and (bloco := h.rfile.read(min(1 << 20, falta))):
                    f.write(bloco)
                    falta -= len(bloco)
            if falta:
                raise ValueError("Envio interrompido.")
            h._json(importar_estilo.importar(zip_, instalar))
        finally:
            zip_.unlink(missing_ok=True)
    except ValueError as e:
        h._erro(str(e))
    except Exception as e:  # a rota crua não tem o try do POST comum (web.py)
        h._erro(f"{type(e).__name__}: {str(e)[:300]}", 500)
