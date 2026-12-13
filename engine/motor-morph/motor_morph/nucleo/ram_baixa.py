# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""PC com menos memória RAM que o recomendado para gravar (aviso do instalador
num PC de 7,8 GB).

Abaixo de RECOMENDADA_GB a memória que o render pede nunca sobra: em vez de esperar 6 horas e falhar, ele espera pouco (o que
o MOTOR MORPH solta e o alívio dos outros programas) e grava, com o aviso de que o PC pode ficar lento ou travar enquanto grava.
O teto de memória do MOTOR MORPH (util.limitar_recursos) vira a RAM inteira nesses PCs: 80% de 7,8 GB (6,2 GB) negaria ao render
a memória dele. Nada passa para o processador: o Windows usa o disco no lugar da memória que falta, e é isso que deixa lento.
"""
from __future__ import annotations

RECOMENDADA_GB = 13  # o Windows (~4 GB) e um render (~5,5 GB) só cabem com folga daqui para cima (perfil_maquina.recomendar)
ESPERA_S = 120       # o que o MOTOR MORPH solta volta em segundos; esperar mais não faz a memória aparecer


def total_gb() -> float:
    import psutil
    return psutil.virtual_memory().total / 2**30


def pouca() -> bool:
    """Este PC tem menos RAM que o recomendado para gravar? Leitura que falha conta como não: vale o caminho de sempre."""
    try:
        return total_gb() < RECOMENDADA_GB
    except Exception:  # noqa: BLE001
        return False


def aviso() -> str:
    """A ressalva no registro da produção, na hora em que o render abre sem a memória recomendada."""
    gb = f"{total_gb():.1f}".replace(".", ",")
    return (f"  Memória RAM abaixo do recomendado ({gb} GB; o recomendado é 16 GB ou mais): o render grava mesmo assim. "
            "Enquanto grava, o PC pode ficar lento ou travar; feche o navegador e outros programas.")
