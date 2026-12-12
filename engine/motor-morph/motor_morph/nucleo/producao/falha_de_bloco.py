# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Falha dentro de um bloco: o vídeo mostra "falhou" com o motivo e, no automático, o bloco ganha UMA nova chance sozinho.
Vídeo de 03/12: um alarme falso no render do bloco 1 derrubou o processo e o vídeo ficou "parado", sem motivo na tela,
por 13 minutos, até alguém retomar à mão."""
from __future__ import annotations

from ..projeto import Projeto, falha_da_ia, ordem_de


def espelhar(p, k: int, pasta_do_bloco, e: Exception) -> None:
    """O erro nasce no projeto.json do bloco e o resumo da tela lê o do vídeo: a etapa que falhou fica marcada lá também
    (sem etapa marcada no bloco, como numa falha do revisor, vale o render das cenas)."""
    etapas = Projeto(pasta_do_bloco).m.get("etapas") or {}
    nome = next((n for n in ordem_de(p.entrada) if (etapas.get(n) or {}).get("status") == "falhou"), "render_cenas")
    # "no bloco N:" e não "bloco N": a junção já tem erros que começam com "bloco N" e pedem o contrário (refazer o bloco)
    # "ia": parou por causa da IA de texto, a tela abre a janela para trocar a IA (11/12)
    p.m["etapas"][nome] = {"status": "falhou", "bloco": k + 1, "erro": f"no bloco {k + 1}: {e}"[:400],
                           "ia": falha_da_ia(e) or (etapas.get(nome) or {}).get("ia")}
    p.salvar()


def limpar(p) -> None:
    """Os blocos voltaram a rodar: a marca da rodada anterior sai (a junção remarca as etapas feitas nos blocos)."""
    velhas = [n for n, r in p.m["etapas"].items() if r.get("status") == "falhou" and r.get("bloco")]
    for n in velhas:
        del p.m["etapas"][n]
    if velhas:
        p.salvar()


def com_nova_chance(p, k: int, executar):
    """O executar do bloco que, ao falhar, roda de novo UMA vez, sem forçar: o que já ficou pronto é reaproveitado e só a
    etapa que falhou se repete. Erro que volta na segunda vez sobe (e o vídeo fica "falhou", com o motivo)."""
    gasta = []

    def tentar(f, forcar=None, ate=None):
        try:
            return executar(f, forcar=forcar, ate=ate)
        except Exception as e:
            if gasta:
                raise
            gasta.append(1)
            p.aviso("BLOCO_REFEITO_SOZINHO", f"bloco {k + 1} falhou ({str(e)[:160]}) e foi tentado de novo sozinho, uma vez")
            return executar(f, forcar=None, ate=ate)  # o mesmo objeto: ele já sabe qual etapa falhou
    return tentar
