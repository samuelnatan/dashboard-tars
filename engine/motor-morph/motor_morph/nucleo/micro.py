# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Micro-skills encadeadas pelo código.

Uma micro-skill faz UMA tarefa: `pedir(motivos)` produz a saída (os motivos da reprovação anterior vão junto, vazio na
1ª vez) e `conferir(saida)` devolve os motivos de reprovação, por CÓDIGO sempre que dá. `rodar` encadeia: confere a saída
que já existe (ou pede a primeira), refaz até `refazer_max` vezes com os motivos e devolve o que sobrou reprovado (quem
chama transforma em aviso visível: nada passa calado). Cada rodada fica em projetos/<p>/micro/<nome>.json: é a memória
da micro-skill (tentativas, motivos de cada uma, quanto tempo levou), lida para medir e para a próxima rodada.
"""
from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any, Callable

from .util import gravar_json, ler_json, log

GUARDA = 20  # rodadas guardadas por micro-skill em cada projeto


@dataclass
class Micro:
    nome: str
    pedir: Callable[[list[str]], Any]
    conferir: Callable[[Any], list[str]]
    refazer_max: int = 1


def rodar(p, m: Micro, inicial: Any = None) -> tuple[Any, list[str]]:
    """Devolve (saída, motivos que sobraram). `inicial`: a saída que a corrente já tem (só confere; pede se reprovar).
    Se refazer falhar (IA fora do ar, resposta quebrada), fica a última saída boa e o motivo da falha."""
    t0, tentativas = time.time(), []
    saida = m.pedir([]) if inicial is None else inicial
    motivos = list(m.conferir(saida))
    tentativas.append({"pediu": inicial is None, "motivos": motivos})
    while motivos and len(tentativas) <= m.refazer_max:
        log(f"  {m.nome}: reprovado ({'; '.join(motivos)[:120]}); refazendo")
        try:
            nova = m.pedir(motivos)
        except Exception as e:  # noqa: BLE001  a micro que falha não derruba a corrente: vira motivo
            from .roteiro_modelo import repassar_cota
            repassar_cota(e)  # menos o roteiro do vídeo longo sem cota do modelo fixo: o vídeo espera
            motivos = motivos + [f"refazer falhou: {str(e)[:120]}"]
            tentativas.append({"pediu": True, "erro": str(e)[:200]})
            break
        saida, motivos = nova, list(m.conferir(nova))
        tentativas.append({"pediu": True, "motivos": motivos})
    _memoria(p, m.nome, {"quando": time.strftime("%Y-%m-%d %H:%M"), "segundos": round(time.time() - t0, 1),
                         "tentativas": tentativas, "passou": not motivos})
    return saida, motivos


def _memoria(p, nome: str, rodada: dict) -> None:
    pasta = getattr(p, "pasta", None)
    if pasta is None or not hasattr(pasta, "joinpath"):
        return
    arq = pasta / "micro" / f"{nome}.json"
    try:
        arq.parent.mkdir(parents=True, exist_ok=True)
        gravar_json(arq, ((ler_json(arq, []) or []) + [rodada])[-GUARDA:])
    except OSError:
        pass  # a memória é registro: não derruba a produção
