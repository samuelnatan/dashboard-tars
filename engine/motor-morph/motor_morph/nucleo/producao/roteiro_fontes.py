# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""A lista de fontes não é narrada (18/11: lida em voz alta e escrita na tela). As fontes ficam só
na descrição; o roteiro fecha com o convite a comentar. "As fontes estão na descrição" é aviso certo e fica. Só texto,
sem IA: quem tira a lista do roteiro é o roteiro.py.
"""
from __future__ import annotations

import re

_FONTE = r"(fontes?|fuentes?|sources?|[źz]r[óo]d[łl]\w*|quellen?|fonti|r[ée]f[ée]rences?|refer[êe]ncias?|referencias|bibliograf\w*|出典|参考文献|参考資料|情報源)"
_CABECALHO_FONTES = re.compile(rf"^\W*{_FONTE}[^\n:：]{{0,40}}[:：]", re.I)
_TEM_FONTE = re.compile(_FONTE, re.I)
_NA_DESCRICAO = re.compile(r"descri[çc][ãa]o|descripci[óo]n|description|descrizione|beschreibung|\bopis\w*|概要欄|説明欄", re.I)
# tópico: "- " ou "• ", ou a linha que começa com espaço (o que sobra do "* " do markdown depois da limpeza para a fala);
# o travessão ("– Eu nasci aqui") é fala, não tópico
_TOPICO = re.compile(r"\s*[-•]\s+\S|[ \t]+\S")
# linha com cara de fonte: data entre parênteses "(23/12/2025)", link, ou o separador que sobra no fim da linha quando a
# limpeza para a fala apaga o link. Ano solto na frase não conta: "- Eu nasci aqui em 1950." é fala
_DE_FONTE = re.compile(r"\b(19|20)\d\d\)|https?://|[:—–-]\s*$")
NOTA_FONTES = "\n(Do programa: a lista de fontes vai pronta para a descrição e não entra no texto narrado; a falta dela no roteiro não é motivo de devolução.)"


def _fim_em_lista(linhas: list[str]) -> int:
    """Quantas linhas do fim do parágrafo são lista de fontes: 3 ou mais seguidas, em tópico ou com cara de fonte, duas em
    cada três com cara de fonte (04/12: 20 linhas assim, sem a palavra "fontes", ficaram no fim da narração). O
    cabeçalho sem a palavra ("Dados usados:") entra pela cara de fonte e sai junto.
    shortcut: linhas de fonte separadas por linha em branco e lista numerada ("1. IBGE") não saem, quando aparecerem num
    roteiro de verdade entram aqui (numerada com linha em branco é também o jeito de escrever "10. Cidade…" numa contagem)."""
    n = next((i for i, l in enumerate(reversed(linhas)) if not (_TOPICO.match(l) or _DE_FONTE.search(l))), len(linhas))
    return n if n >= 3 and 3 * sum(bool(_DE_FONTE.search(l)) for l in linhas[-n:]) >= 2 * n else 0


def lista_de_fontes(texto: str, so_topicos: bool = False) -> list[str]:
    """Os trechos do roteiro que leem a lista de fontes: as linhas em lista do fim de um parágrafo (_fim_em_lista) e, no
    que sobra dele, o cabeçalho ("Źródła:", "Fontes:") ou o parágrafo que cita fonte e enumera 3 ou mais títulos/linhas
    ("「<nome>」「<nome>」…"), sem mandar para a descrição. `so_topicos`: só as linhas em lista (o passe de antes da revisão
    de segurança; o parágrafo corrido que cita site é assunto dela, que reescreve frase a frase)."""
    out = []
    for par in (x.strip() for x in re.split(r"\n\s*\n", texto)):
        linhas = par.split("\n")
        if n := _fim_em_lista(linhas):
            out.append("\n".join(linhas[-n:]))
            linhas = linhas[:-n]
            par = "\n".join(linhas).strip()  # o resto do parágrafo ("As fontes estão na descrição.") segue as regras de sempre
        if so_topicos or not par or _NA_DESCRICAO.search(par):
            continue
        itens = max(par.count("「"), len(linhas) - 1, len(re.findall(r"wikip[ée]dia|ウィキペディア", par, re.I)))
        if _CABECALHO_FONTES.match(par) or (_TEM_FONTE.search(par) and itens >= 3):
            out.append(par)
    return out
