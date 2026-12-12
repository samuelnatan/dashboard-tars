# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Vigia de silêncio da produção (auditoria 11/12): quando ela deu sinal de vida pela última vez. Os nomes continuam
valendo em web (web.ultimo_sinal, web.CPU_VISTA)."""
from __future__ import annotations

import os
import time
from pathlib import Path

CPU_VISTA: dict[int, list] = {}  # pid da produção -> [processador somado da árvore, quando subiu por último]


def ultimo_sinal(pasta: Path, pid: int) -> float:
    """Quando a produção deu sinal de vida pela última vez (auditoria 11/12: 2h26 muda com a tela dizendo "rodando"):
    arquivo novo no projeto ou nas pastas de trabalho (o registro ganha uma linha a cada 5 min nas esperas longas),
    a trava da placa com um processo desta produção (o trabalho na placa tem vigia próprio) ou processador andando."""
    import psutil
    from ..util import dono_da_trava
    t = 0.0
    # + cada bloco, as pastas de trabalho dele e a pasta de cada cena da mídia (relato de 11/12: o trabalho do bloco fica
    # um e dois níveis abaixo, e as esperas de rede da voz, da direção e dos downloads não gastam processador)
    fundo = [x for g in ("blocos/*", "blocos/*/*", "blocos/*/midia/*", "midia/*") for x in pasta.glob(g) if x.is_dir()]
    for d in [pasta] + [x for x in pasta.iterdir() if x.is_dir()] + fundo:
        try:
            with os.scandir(d) as it:
                t = max([t] + [x.stat().st_mtime for x in it if x.is_file()])
        except OSError:
            pass
    try:  # o registro fica aberto durante a produção: no Windows a data lida pela pasta atrasa; a do arquivo não
        t = max(t, os.stat(pasta / "execucao.log").st_mtime)
    except OSError:
        pass
    try:
        pai = psutil.Process(pid)
        arvore = [pai] + pai.children(recursive=True)
        if int(dono_da_trava().get("pid") or 0) in {x.pid for x in arvore}:
            t = max(t, float(dono_da_trava().get("atualizado") or 0))
        cpu = 0.0
        for x in arvore:
            try:
                cpu += sum(x.cpu_times()[:2])
            except psutil.Error:
                pass
        visto = CPU_VISTA.get(pid)
        if not visto:  # 1ª leitura (estúdio recém-aberto): só a base; não conta como sinal agora
            CPU_VISTA[pid] = [cpu, 0.0]
        elif cpu > visto[0] + 2:  # 2 s de processador desde a última subida: FFmpeg, Node ou Python trabalhando
            CPU_VISTA[pid] = [cpu, time.time()]
        elif cpu < visto[0]:  # um filho pesado terminou e a soma caiu: nova base, sem mexer na hora
            visto[0] = cpu
        t = max(t, CPU_VISTA[pid][1])
    except (psutil.Error, ValueError):
        pass
    return t
