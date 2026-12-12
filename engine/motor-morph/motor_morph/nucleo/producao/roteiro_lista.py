# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Título que promete uma lista ("12 Itens…", "As 10 PIORES Coisas…"): o número do título, a conta dos itens do plano
e o trecho que avisa a pesquisa. Só texto e conta, sem IA: quem chama a pesquisa e o plano é o roteiro.py.
"""
from __future__ import annotations

import re

# número de item: nem preço, nem medida ("Nº 4 a 30 km do centro" não é a faixa 4 a 30)
_N_ITEM = r"\d{1,2}(?!\d|[.,]\d|\s*(?:%|(?:mil|km|ha|hectares?|alqueires?|a[nñ]os?|min|minutos?|horas?)\b))"
_ITEM_POR_EXTENSO = re.compile(rf"\b(?:N[úu]meros?\s+|N[º°]\.?\s*)({_N_ITEM}(?:\s*(?:,|e|y|a|al|ao|[-–])\s*{_N_ITEM}){{0,9}})", re.I)
_ITEM_MINUSCULO = re.compile(r"\bn[º°]\.?\s*(\d{1,2})\b")  # sem o "no": "no 18 de março" é data, não item


# "[X]", "[N]", "[?]", "{preço}", os nomes dos modelos de título dos canais ("[LUGAR]", "[ANO]") e "US$X" (revisão 11/12)
MARCADOR = re.compile(r"\[(?:[A-Za-z]|\?{1,3}|…|\.{3}|(?i:lugar|estado|pa[ií]s|ano|cidade|nome|n[uú]mero|valor|data|pre[cç]o|"
                      r"tema|assunto|item|marca))\]|\{[^{}\n]{1,30}\}|(?:US\$|R\$|€|\$)\s?X\b")


def marcador_no_titulo(titulo: str) -> str:
    """O marcador que o modelo de título deixou no lugar de um dado ("US$[X]", "{preço}"); vazio se não há. "[4K]" e
    "Século XX" não contam (auditoria 11/12: "US$[X]" foi para a pasta, a descrição e a ficha da capa)."""
    m = MARCADOR.search(titulo or "")
    return m.group(0) if m else ""


def numeros_do_titulo(titulo: str) -> set[int]:
    """Os números do título que podem ser o tamanho de uma lista (3 a 30). Preço e ano não contam ("US$25.000", "7万円",
    "2026", "R$ 20 Mil"), nem a posição ("A Nº 1")."""
    return {int(m.group(1)) for m in re.finditer(r"(?<![\d$€£.,])(\d{1,2})(?!\d|[.,]\d|[万円%€$]|\s*mil\b)", titulo or "", re.I)
            if 3 <= int(m.group(1)) <= 30}


def pedido_de_lista(titulo: str) -> str:
    """Trecho que entra no pedido da pesquisa (04/12: "8 a 12 fatos" não sustentam 10 itens com 3 dados cada; a
    pesquisa parava em 3 a 5 candidatas e o vídeo saía com metade da lista)."""
    ns = sorted(numeros_do_titulo(titulo))
    if not ns:
        return ""
    qual = f"o número {ns[0]}" if len(ns) == 1 else "os números " + ", ".join(map(str, ns))  # com dois, a IA vê qual é a lista
    return (f"\nLISTA DO TÍTULO: o título traz {qual}. Se é o tamanho de uma lista (N cidades, N tipos, N motivos), a quantidade "
            "de fatos pedida acima não vale: a pesquisa só está completa quando houver, para CADA item da lista, os dados que o "
            "pedido exige (um fato por dado, com fonte e link). Comece por uma fonte que já traga a lista ou o ranking "
            "inteiro (tabela oficial, levantamento, matéria com o ranking) e depois complete item por item. Se as fontes não "
            "sustentarem a lista inteira, diga nos alertas quantos itens estão sustentados e o que falta em cada um. Nunca "
            "complete de memória. Em 'itens_que_faltam', devolva quantos itens da lista ainda NÃO têm todos os dados que o "
            "pedido exige (0 quando a lista inteira fechou). Se o número não é o tamanho de uma lista (idade, duração, versão, "
            "nome de produto), ignore este aviso e devolva 0 em 'itens_que_faltam'.\n")


RODADAS = 3  # pesquisas a mais, além da primeira, enquanto a própria pesquisa disser que a lista não fechou


def pesquisar_em_rodadas(titulo: str, pesquisa: dict, pesquisar_falta) -> dict:
    """04/12: uma pesquisa só fechava 2 ou 3 dos 9 ou 10 itens, e o plano numerava a lista inteira
    sem dado, então a conta dos itens do plano não acusava nada. Aqui quem diz é a pesquisa ('itens_que_faltam': ela vê
    qual número do título é a lista): enquanto faltar item e a rodada anterior tiver trazido fato novo,
    `pesquisar_falta(pesquisa, o que falta)` roda de novo. Sem a conta, ou com 0, nada roda."""
    for _ in range(RODADAS):
        falta = pesquisa.get("itens_que_faltam")
        if not numeros_do_titulo(titulo) or type(falta) is not int or falta <= 0:
            break
        nova = pesquisar_falta(pesquisa, f"pela conta da própria pesquisa ainda {'falta 1 item' if falta == 1 else f'faltam {falta} itens'}")
        if len(nova["fatos"]) <= len(pesquisa["fatos"]):
            break
        pesquisa = nova
    return pesquisa


def titulo_vs_itens(titulo: str, plano: dict, so_curta: bool = False) -> str | None:
    """O título promete N itens e o plano do roteiro tem outro número (ex.: "15 lugares…" com
    dado honesto só para 10; a etapa fechou "ok"). Vira pendência visível antes da voz: o número do título é decisão de
    quem usa, nunca se completa a lista inventando. `so_curta`: só acusa o plano com MENOS itens que o título (o que uma
    nova pesquisa pode resolver)."""
    from ..midia.geografia import MARCA_ITEM
    # os NÚMEROS de item que o plano declara (#10, Nº12, 10位), sem ler o nome: "#10 <nome> y #9 <nome>" e os
    # nomes que começam com número ("<N> de <mês>") confundiam a leitura do nome e davam 7 em vez de 10
    textos = [str(x.get("objetivo") or "") for x in (plano or {}).get("partes") or []]
    marcados = {int(re.search(r"\d{1,2}", m.group(0)).group(0)) for t in textos for m in MARCA_ITEM.finditer(t)}
    # marcas que o MARCA_ITEM não lê: "nº 4" no meio da frase (04/12: "Nº 5 <nome> e nº 4 <nome>" dava
    # 2 itens em vez de 5) e por extenso, "Números 5 e 4", "Número 1", "Números 10 a 8" (04/12: a conta dava zero)
    soltos = {int(m.group(1)) for t in textos for m in _ITEM_MINUSCULO.finditer(t)}
    for m in (m for t in textos for m in _ITEM_POR_EXTENSO.finditer(t)):
        ns = [int(x) for x in re.findall(r"\d{1,2}", m.group(1))]
        if len(ns) == 2 and ns[1] - ns[0] <= 4 and re.search(r"\d\s+(?:a|al|ao)\s+\d", m.group(1), re.I):
            soltos |= set(range(min(ns), max(ns) + 1))  # faixa: "Números 10 a 8", "Nº 1 a 3"
            continue
        for i, n in enumerate(ns):  # "Nº 10, 9 e 8": só o que continua a contagem; em "Nº 4 – <N> de <mês>" o <N> é do nome
            if i and abs(n - ns[i - 1]) != 1:
                break
            soltos.add(n)
    todos = marcados | soltos  # só valem se fecham a contagem inteira (N…1): "el número 1" ou "a nº 1" soltos, num plano
    if len(todos) >= 3 and todos == set(range(1, max(todos) + 1)):  # que lista por nome, não são a lista
        marcados = todos
    itens = len(marcados)
    numeros = numeros_do_titulo(titulo)
    if itens and numeros and itens not in numeros and (not so_curta or itens < min(numeros)):
        return (f"o título promete {', '.join(map(str, sorted(numeros)))} itens e o roteiro tem {itens}: troque o número do "
                "título ou complete com dado honesto (escolha de quem usa)")
    return None
