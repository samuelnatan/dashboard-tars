# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Temporários das ferramentas e dos testes ficam no disco do projeto, nunca no disco do Windows.

Cada conferência deixa ~190 MB na pasta temporária e cada montagem ~45 MB, e o Windows não apaga essas sobras
sozinho: num disco do Windows pequeno elas enchem o disco. Importar este módulo já vale:
tempfile, TEMP e TMP (os processos filhos herdam) passam a apontar para <disco do projeto>\\temp_motor_morph, e as sobras com
mais de 2 dias saem dali. Projeto instalado no próprio disco do Windows: nada muda."""
import os
import shutil
import tempfile
import time
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
BASE = Path(RAIZ.anchor) / "temp_motor_morph"
ATIVO = RAIZ.drive.upper() != os.environ.get("SystemDrive", "C:").upper()
_SOBRAS = ("motor_morph_", "puppeteer_dev_chrome_profile-", "tmp")  # só o que as ferramentas e os testes criam
_VELHO_S = 2 * 86400

if ATIVO:
    BASE.mkdir(exist_ok=True)
    tempfile.tempdir = os.environ["TEMP"] = os.environ["TMP"] = str(BASE)
    for _p in BASE.iterdir():
        try:
            if _p.is_dir() and _p.name.startswith(_SOBRAS) and time.time() - _p.stat().st_mtime > _VELHO_S:
                shutil.rmtree(_p, ignore_errors=True)
        except OSError:
            pass


def pasta_fixa(nome: str) -> Path:
    """Pasta de trabalho de nome fixo, esvaziada a cada uso (em vez de uma nova por rodada, que acumula)."""
    if not ATIVO:
        return Path(tempfile.mkdtemp(prefix=nome + "_"))
    p = BASE / nome
    shutil.rmtree(p, ignore_errors=True)
    p.mkdir(parents=True, exist_ok=True)
    return p


if __name__ == "__main__":  # conferência rápida: python -B ferramentas/temporarios.py
    assert not ATIVO or (Path(tempfile.gettempdir()) == BASE and Path(tempfile.mkdtemp(prefix="motor_morph_teste_")).parent == BASE)
    f = pasta_fixa("conferencia_0")
    (f / "x").write_text("1")
    assert not (pasta_fixa("conferencia_0") / "x").exists()
    shutil.rmtree(f, ignore_errors=True)
    print("temporários em", tempfile.gettempdir(), "| redirecionado:", ATIVO)
