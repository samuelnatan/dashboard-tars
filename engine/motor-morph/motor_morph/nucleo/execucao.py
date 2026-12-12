# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Produções vivas do estúdio: o processo gravado no execucao.pid de cada projeto, as abertas pelo terminal e a trava
de iniciar. Núcleo: a tela (web.py), o Buscar atualização e o Conserte o MOTOR MORPH perguntam daqui se há vídeo sendo
feito, sem o núcleo depender do servidor."""
from __future__ import annotations

import threading
from pathlib import Path

from .util import RAIZ

PASTA_PROJETOS = RAIZ / "projetos"
TRAVA_INICIAR = threading.Lock()  # duplo clique, tela e IA guia ao mesmo tempo ou Buscar atualização: um de cada vez


def pid_vivo(pasta: Path) -> int | None:
    import psutil

    arq = pasta / "execucao.pid"
    if not arq.exists():
        return None
    try:
        pid, *criado = arq.read_text().split()
        proc = psutil.Process(int(pid))
        # o Windows reaproveita PIDs: só vale se for o mesmo processo que a produção abriu
        if "python" in proc.name().lower() and (not criado or abs(proc.create_time() - float(criado[0])) < 2):
            return proc.pid
    except Exception:
        pass
    return None


def rodando() -> list[str]:
    """Produções vivas: as da interface (execucao.pid) e as do terminal, que não gravam o pid. Como no Reinado, todo
    `-m motor_morph` que não é o servidor nem a ponte pode estar produzindo."""
    from .reinado.estado import SO_SERVE
    from .reinado.leitura import processos
    vivos = [a.parent.name for a in PASTA_PROJETOS.glob("*/execucao.pid") if pid_vivo(a.parent)]
    terminal = any("-m motor_morph" in v["cmd"] and not SO_SERVE.search(v["cmd"]) for v in (processos(forcar=True) or {}).values())
    return vivos or (["aberta pelo terminal"] if terminal else [])
