# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""MOTOR MORPH: título/ideia/roteiro → vídeo faceless pronto."""
import sys

__version__ = "0.1.0"

if sys.platform == "win32":  # beta F02: programa quebrado vira erro calado (os filhos herdam), nunca aviso do Windows na tela
    import ctypes
    ctypes.windll.kernel32.SetErrorMode(0x0001 | 0x0002 | 0x8000)  # FAILCRITICALERRORS | NOGPFAULTERRORBOX | NOOPENFILEERRORBOX
