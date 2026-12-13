# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Diretor da tela 29: confere o trabalho só em 4 pontos e, se reprovar, devolve o motivo UMA vez à IA da função.

Pontos: plano × pedido, roteiro antes da voz, cenas e prompts, revisão final. Não fica ligado o tempo todo.
Ligado quando `ia_diretor` (lista de IAs, ex. ["claude"]) está em config.json; as predefinições da tela 29 gravam isso.
O motivo de cada devolução vira aviso no projeto (aparece no registro e na conversa).
"""
from __future__ import annotations

from ..config import cfg
from ..util import log

PONTOS = {"plano": "o plano bate com o pedido do usuário?",
          "roteiro": "o roteiro está pronto para virar voz (fiel ao pedido e ao plano, sem erro grave)?",
          "cenas": "as cenas e os prompts mostram o que a fala diz?",
          "final": "o vídeo pode ser entregue?"}
S = {"type": "object", "properties": {"aprovado": {"type": "boolean"}, "motivo": {"type": "string"}}, "required": ["aprovado", "motivo"]}
LIMITE = 60_000  # caracteres do trabalho mostrados ao diretor: conferência leve, não refação


def ligado() -> bool:
    return bool(cfg().get("ia_diretor"))


def conferir(p, ponto: str, pedido: str, texto: str, trabalho, perguntar, refazer=None):
    """Devolve o trabalho, refeito uma vez se o diretor reprovar. `perguntar` é o do módulo que chama (testes trocam).
    Diretor que falha não trava a produção: vira aviso visível e o trabalho segue como estava."""
    if not ligado():
        return trabalho
    log(f"  diretor: conferindo {ponto}")
    try:
        r = perguntar(f"Você é o diretor do MOTOR MORPH, estúdio de vídeo. Ponto de conferência: {PONTOS[ponto]}\n"
                      "Reprove só problema sério, que o espectador notaria ou que foge do pedido; detalhe de gosto passa. "
                      "Em 'motivo', diga em até duas frases o que corrigir (vazio se aprovado).\n\n"
                      f"PEDIDO DO USUÁRIO:\n{pedido}\n\nTRABALHO:\n{texto[:LIMITE]}",
                      S, projeto=p, etapa=f"diretor.{ponto}", timeout=600)
        aprovado, motivo = r["aprovado"] is True, str(r.get("motivo") or "").strip()[:400] or "sem motivo informado"
    except Exception as e:
        p.aviso("DIRETOR_FALHOU", f"o diretor não conseguiu conferir '{ponto}' ({str(e)[:160]}); seguiu sem a conferência")
        return trabalho
    if aprovado:
        log(f"  diretor aprovou: {ponto}")
        return trabalho
    if refazer is None:
        p.aviso("DIRETOR_DEVOLVEU", f"{ponto}: {motivo}")
        return trabalho
    p.aviso("DIRETOR_DEVOLVEU", f"{ponto}: {motivo} → devolvido à IA da função para refazer uma vez")
    try:
        novo = refazer(motivo)
    except Exception as e:
        from ..roteiro_modelo import repassar_cota
        repassar_cota(e)  # roteiro do vídeo longo sem cota do modelo fixo: o vídeo espera
        p.aviso("DIRETOR_REFAZER_FALHOU", f"{ponto}: a IA da função não refez ({str(e)[:160]}); ficou a versão anterior")
        return trabalho
    log(f"  {ponto} refeito com o motivo do diretor")
    return novo
