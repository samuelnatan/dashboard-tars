# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Em quais núcleos do processador o MOTOR MORPH pode rodar (usado por util.limitar_recursos)."""
from __future__ import annotations

import os


def mascara_nucleos(nucleos: int, logicos: int | None = None, fisicos: int | None = None) -> int:
    """Máscara de afinidade dos ÚLTIMOS `nucleos` núcleos físicos (com os dois fios de cada um, quando o processador tem
    SMT). O núcleo 0 fica livre para o Windows e a tela. 0 = sem limite (nucleos <= 0 ou >= todos os núcleos)."""
    import psutil
    logicos = logicos or os.cpu_count() or 1
    fisicos = fisicos or psutil.cpu_count(logical=False) or logicos
    if nucleos <= 0 or nucleos >= fisicos:
        return 0
    bits = nucleos * max(1, logicos // fisicos)
    # shortcut: até 64 processadores lógicos (um grupo do Windows); PC com mais que isso fica sem a trava de núcleo
    return 0 if logicos > 64 else ((1 << bits) - 1) << (logicos - bits)


def afinidade_atual() -> str:
    """O limite que vale para ESTE processo, lido de volta do Windows: vai para o registro de cada produção (04/12: os
    vídeos de 03/12 não diziam com quantos núcleos tinham rodado)."""
    import psutil
    try:
        fios = psutil.Process().cpu_affinity()
    except (AttributeError, OSError, psutil.Error):
        return "afinidade não lida"
    return f"{len(fios)} de {psutil.cpu_count()} processadores lógicos (de {fios[0]} a {fios[-1]})"
