# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Quem escreve o roteiro do vídeo longo: um modelo fixo, chamado pelo nome completo.
Quem escolhe é o "roteiro_modelo_fixo" do config.json; vazio (o padrão) = a escolha da tela Inteligência."""
from __future__ import annotations

from .config import cfg, cortes

FIXO = "claude-sonnet-5-5"
NOMES = {FIXO: "Sonnet 5.5"}  # nome completo → como aparece nos avisos


def fixo(etapa: str, projeto) -> str:
    """O modelo que escreve o roteiro do vídeo longo ("" = vale a escolha da tela Inteligência).
    Vale em todo passo `roteiro.*` de um projeto de vídeo longo 16:9, acima do conjunto da tela, da exceção do projeto
    (entrada.modelos) e da chave "Escolher o modelo pela tarefa", e sem reserva: sem cota dele o passo falha com aviso e
    o vídeo espera. O Diretor (etapas `diretor.*`), Shorts, cortes, idiomas e descrição seguem a escolha da tela.
    PC sem o Claude: "roteiro_modelo_fixo": "" no config.json devolve o roteiro à escolha da tela.
    Na gratuita o padrão é a escolha da tela; outro modelo escrito no config.json continua valendo."""
    if projeto is None or not etapa.startswith("roteiro."):
        return ""
    e = projeto.entrada
    longo = (e.get("formato", "16:9") == "16:9" and not e.get("short") and not e.get("motor_pessoal")
             and e.get("modo") not in ("cortes", "recorte"))
    if not longo:
        return ""
    v = str(cfg().get("roteiro_modelo_fixo", FIXO) or "")
    # config.json copiado do exemplo antigo ainda traz o FIXO: na gratuita ele vale "sem escolha", senão quem não tem o Claude fica sem roteiro
    return "" if v == FIXO and "turbo" in (cortes().get("fora") or ()) else v


def parar_sem_cota(parar: bool, ia: str, etapa: str, motivo: str) -> None:
    """Sem cota do modelo fixo não há reserva: o passo falha e o vídeo espera (o aviso IA_COTA já saiu)."""
    if parar:
        from .llm import ErroCota
        raise ErroCota(f"{ia} sem cota em '{etapa}' ({motivo}). O roteiro do vídeo longo é sempre dele: o vídeo espera; "
                       "retome quando a cota voltar.")


def repassar_cota(e: Exception) -> None:
    """Para o passo que engole falha de IA (acabamento): a falta de cota do modelo fixo do roteiro não se engole."""
    from .llm import ErroCota
    if isinstance(e, ErroCota):  # só o modelo fixo deixa o ErroCota sair de `perguntar`; nas outras funções a reserva assume
        raise e
