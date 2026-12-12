# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Lançador do servidor MCP do MOTOR MORPH (o 'plugue' da IA guia): funciona aberto de qualquer pasta."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from motor_morph.nucleo.servidor.mcp import main  # noqa: E402

sys.exit(main())
