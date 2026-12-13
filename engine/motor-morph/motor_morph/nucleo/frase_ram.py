# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""A frase do registro quando a RAM fica perto do limite ao abrir um trabalhador da placa, e os programas que mais ocupam a
memória (separados de util.py, que tem teto de linhas; util reexporta maiores_programas)."""
from __future__ import annotations


def maiores_programas(n: int = 3) -> str:
    """Os n programas que mais ocupam a RAM agora ('nome X GB, ...'); vazio se a leitura falhar."""
    try:
        import psutil
        lidos = []
        for pr in psutil.process_iter(["name", "memory_info"]):
            mem = pr.info.get("memory_info")
            if mem:  # sem permissão de leitura volta None: fica de fora
                lidos.append((mem.rss, pr.info.get("name") or "?"))
        lidos.sort(reverse=True)
        return ", ".join(f"{nome} {rss / 2**30:.1f} GB" for rss, nome in lidos[:n])
    except Exception:
        return ""


def frase_ram(script: str) -> str:
    """'RAM perto do limite ao abrir X: em uso, total, limite e os maiores programas'; sem os números se a leitura falhar."""
    try:
        import psutil
        from .config import cfg
        vm = psutil.virtual_memory()
        gb = lambda b: f"{b / 2**30:.1f}".replace(".", ",")
        limite = vm.total * int(cfg().get("limite_ram_pct", 80)) / 100
        quem = maiores_programas()
        numeros = f": {gb(vm.total - vm.available)} GB em uso de {gb(vm.total)} GB, limite de {gb(limite)} GB" \
                  + (f"; os que mais ocupam: {quem}" if quem else "")
    except Exception:  # a frase nunca derruba a produção
        numeros = ""
    return f"  RAM perto do limite ao abrir {script}{numeros}. Feche o que puder"


_AVISADA = [0.0]  # GB em uso no último aviso deste processo (0 = ainda não avisou ou a RAM voltou a ter folga)
SUBIU_GB = 2.0


def frase_ram_se_nova(script: str) -> str:
    """A frase só no 1.º aperto da produção, e de novo se o uso subir SUBIU_GB ou depois de a RAM ter folga; senão "".
    No teste de 09/12, num PC de 32 GB, cada trabalhador da placa repetia o mesmo aviso: 3 vezes num vídeo de 2 min."""
    try:
        import psutil
        vm = psutil.virtual_memory()
        em_uso = (vm.total - vm.available) / 2**30
    except Exception:  # sem a leitura não dá para comparar: avisa
        return frase_ram(script)
    if _AVISADA[0] and em_uso < _AVISADA[0] + SUBIU_GB:
        return ""
    _AVISADA[0] = em_uso
    return frase_ram(script)


def ram_folgada() -> None:
    """A RAM voltou a ter folga: o próximo aperto avisa de novo."""
    _AVISADA[0] = 0.0
