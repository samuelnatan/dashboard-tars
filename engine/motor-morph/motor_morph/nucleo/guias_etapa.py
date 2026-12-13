# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Guia (MD) de cada etapa que pede algo a uma IA: o MOTOR MORPH é um conjunto de skills (regra do estúdio).

Toda chamada de `llm.perguntar` leva, antes do pedido, o guia geral (guias/producao/geral.md) e o guia da etapa
(o arquivo do prefixo mais longo do nome da etapa em MAPA). Assim a regra de produto não depende da memória de uma IA
treinada num PC específico: qualquer IA (Gemini, GPT, modelo local) recebe a mesma instrução. Os guias são curtos
(testes/test_guias_etapa.py limita o tamanho e falha se uma etapa nova ficar sem guia).
"""
from __future__ import annotations

from functools import lru_cache

from .util import PROGRAMA, RAIZ

PASTA = PROGRAMA / "guias" / "producao"
GERAL = "geral.md"
MAPA = {  # prefixo do nome da etapa → guia (o prefixo mais longo vale)
    "roteiro.pesquisa": "pesquisa.md", "roteiro.verificar": "pesquisa.md", "roteiro.checagem_revisao": "pesquisa.md",
    "mapa_obra": "objetos-obra.md",  # análise de pintura: o que o detector procura no quadro e o rótulo no idioma do vídeo
    "roteiro.figuras": "figuras-obra.md",  # análise de pintura: trecho → região do mapa da obra + cartão
    "roteiro": "roteiro.md",
    "direcao.motion": "motion.md",
    "direcao.animado": "animado.md",  # vídeo 100% animado: as cenas do motor de animação (producao/animado.py)
    "direcao": "direcao.md", "capricho": "direcao.md", "efeitos_sonoros": "direcao.md",
    "midia": "juiz-midia.md",
    "revisor_visual": "revisor-visual.md",
    "conferencia_midia.diretor": "diretor-troca.md",  # o 2.º degrau: o Diretor decide a troca das cenas teimosas (25/11)
    "conferencia_midia": "conferencia-midia.md",  # a mídia escolhida, cena a cena, antes de gravar (25/11)
    "miniatura": "miniatura.md",
    "entrega": "entrega.md",
    "diretor.preferencias": "preferencias.md",  # o comentário do dono vira regra (motor_morph/nucleo/preferencias.py)
    "diretor": "diretor.md",
    "idiomas": "idiomas.md",
}
# guia que vai junto: as regras de texto na tela, motion e sobreposição têm UMA fonte (motion.md), lida também pela direção
JUNTO = {"direcao.md": "motion.md",
         "conferencia-midia.md": "marca-dagua.md"}  # a conferência vê a versão do Flow da foto com marca (midia._versao_flow)
# formatos fora do vídeo longo: ganham guia no lote 2 (o teste falha se aparecer etapa nova fora do MAPA e desta lista)
PENDENTES = ("cortes", "recorte", "personagem", "mimico")


def arquivo(etapa: str) -> str | None:
    chaves = [k for k in MAPA if etapa.startswith(k)]
    return MAPA[max(chaves, key=len)] if chaves else None


@lru_cache(maxsize=64)
def _ler(nome: str) -> str:
    arq = PASTA / nome
    return arq.read_text(encoding="utf-8").strip() if arq.exists() else ""


def no_pedido(etapa: str, prompt: str, projeto=None) -> str:
    """O pedido com o guia geral, o da etapa e as preferências aprendidas do dono que valem para o projeto na frente
    (sem etapa ou sem guia: o pedido como veio)."""
    nome = arquivo(etapa or "")
    if not nome:
        return prompt
    from .preferencias import bloco
    guia = "\n\n".join(x for x in (_ler(GERAL), _ler(nome), _ler(JUNTO[nome]) if nome in JUNTO else "", bloco(etapa, projeto)) if x)
    return f"GUIA DA ETAPA (regras do produto; valem acima de qualquer costume seu):\n{guia}\n\n---\n\n{prompt}" if guia else prompt
