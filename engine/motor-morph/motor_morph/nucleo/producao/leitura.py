# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Tempo de leitura do texto de motion e o que cabe na janela da fala. Regra em código, sem IA (meta final: a decisão
sai da IA para o código, e a IA barata deixa de ser quem acerta ou erra o tamanho do texto).

O cartão precisa de tempo para entrar e para ser lido:
    leitura = BASE_S + POR_PALAVRA_S por palavra de conteúdo (palavra de ligação não conta), entre MINIMO_S e TETO_S
    o texto cabe se ENTRADA_S + leitura + RESPIRO_S <= janela da fala
O que não cabe é recusado e encurtado aqui, do complemento para o dado, e quem chama registra: nada some calado.

Os números são os do nosso guia de motion (0,5 s + 0,3 s por palavra, mínimo de 1,2 s, entrada de 0,8 s), conferidos
em vídeo de lugares (14/11): os motions de tela inteira duram 4,0 s na mediana (de 2,6 a 5,8) com 5 palavras na mediana
(até 11). Com o respiro de 0,2 s (a cena fecha 0,22 s antes do fim) a janela de 2,6 s leva 3 palavras de conteúdo, a
de 4 s leva 8 e a de 5 s leva 11: o que o vídeo já mostrava bem passa, e a comparação de 6 palavras em 2,6 s não.
"""
from __future__ import annotations

import re
import unicodedata

ENTRADA_S = 0.8      # a animação de entrada: antes disso o texto ainda não está parado na tela
BASE_S = 0.5         # achar o texto na tela
POR_PALAVRA_S = 0.3  # cada palavra de conteúdo
MINIMO_S = 1.2       # nem a palavra solta é lida em menos que isto
TETO_S = 6.0         # acima disto não é cartão: é parágrafo (cabem 18 palavras de conteúdo)
RESPIRO_S = 0.2      # o texto fica parado um instante antes de a cena fechar

# Palavras de ligação (português, espanhol e inglês, sem acento): o olho passa por elas sem parar. Artigo, preposição,
# conjunção, pronome e os verbos "ser", "estar" e "haver". Número por extenso, "menos" e "nunca" são conteúdo.
CONECTIVOS = frozenset("""
a o as os um uma uns umas de do da dos das em no na nos nas num numa por para pra pro com sem sob sobre entre ate desde e ou
mas nem que se como quando onde quem qual ao aos pelo pela pelos pelas ja nao so tambem sao foi era ser estar esta estao ha
tem seu sua seus suas esse essa isso este isto ele ela eles elas eu voce me te lhe
el la los las un una unos unas del al y u en con sin hasta pero ni si donde cuando quien quienes cual lo le les su sus ya no
tambien es son fue estan hay tiene esto ese esa eso ella ellos yo tu usted
the an of in on at to and or but for with by from is are was were be it this that these those not
w we z ze na do od po za przy przez dla pod nad bez i oraz lub czy ale ze sie jest sa to jak
""".split())  # polonês: sem ele, um rótulo curto com "w" contava uma palavra a mais e era cortado na tela
# japonês e chinês não separam palavras por espaço: cada 3 caracteres (kanji, kana) contam como uma palavra de conteúdo
# (a palavra japonesa tem 2 a 3 caracteres); antes a frase japonesa inteira valia 1 palavra e nunca era encurtada
_CJK = "぀-ヿ㐀-鿿豈-﫿ｦ-ﾟ"
_PALAVRA = re.compile(rf"\d[\d.,]*%?|[{_CJK}]{{1,3}}|[^\W\d_{_CJK}]+")
# 17/11: legenda de referência lê ~4 caracteres/s em japonês e ~9 em chinês. Em japonês (texto com kana) cada caractere
# vale uma palavra (0,3 s: ~3,3 caracteres/s, um pouco mais devagar que a referência, de propósito); no chinês, 3 por palavra
_PALAVRA_JA = re.compile(rf"\d[\d.,]*%?|[{_CJK}]|[^\W\d_{_CJK}]+")
_KANA = re.compile("[぀-ヿ]")
_TEM_CJK = re.compile(f"[{_CJK}]")
_PAUSA = r"[,;:—–?!、。！？：]"


def _padrao(texto: str):
    return _PALAVRA_JA if _KANA.search(texto) else _PALAVRA


def _plana(w: str) -> str:
    return unicodedata.normalize("NFKD", w.lower()).encode("ascii", "ignore").decode()


def palavras_de_conteudo(texto) -> list[str]:
    """As palavras que contam na leitura: tudo menos as de ligação; um número com ponto, vírgula ou % é uma palavra só."""
    texto = str(texto or "")
    return [w for w in _padrao(texto).findall(texto) if _plana(w) not in CONECTIVOS]


def tempo_de_leitura(texto) -> float:
    """Segundos para ler o texto parado na tela (0 se não há o que ler)."""
    n = len(palavras_de_conteudo(texto))
    return min(TETO_S, max(MINIMO_S, BASE_S + POR_PALAVRA_S * n)) if n else 0.0


def cabem(janela_s: float) -> int:
    """Quantas palavras de conteúdo a janela leva. Nunca menos que 1: a fala existe, e o cartão não fica vazio."""
    util = min(float(janela_s) - ENTRADA_S - RESPIRO_S, TETO_S)
    return max(1, int((util - BASE_S) / POR_PALAVRA_S + 1e-6))


def cabe(texto, janela_s: float) -> bool:
    return len(palavras_de_conteudo(texto)) <= cabem(janela_s)


def encurtar(texto, janela_s: float, palavras: int | None = None) -> str:
    """O começo do texto que cabe na janela (ou em `palavras` de conteúdo). Corta em palavra inteira, nunca termina em
    palavra de ligação ("Tres cuartas partes del" vira "Tres cuartas partes") e, se houver pausa escrita antes do
    corte (vírgula, dois-pontos, travessão), para nela: meia frase com sentido vale mais que uma frase sem fim."""
    texto, limite, n, fim = str(texto or ""), cabem(janela_s) if palavras is None else palavras, 0, 0
    for m in _padrao(texto).finditer(texto):
        if _plana(m.group()) not in CONECTIVOS:
            n += 1
            if n > limite:
                break
            fim = m.end()
    if n <= limite:
        return texto.strip()
    pausa = max((p.end() for p in re.finditer(_PAUSA, texto[:fim]) if palavras_de_conteudo(texto[:p.start()])), default=0)
    if not pausa and _TEM_CJK.search(texto):
        # japonês e chinês não têm espaço: sem pausa escrita, o corte cai no meio da palavra;
        # fica inteiro e o cartão encolhe a letra
        return texto.strip()
    return texto[:pausa or fim].strip(" ,;:/—–-、")


def cjk_cortado(texto, inteiro) -> bool:
    """Texto japonês/chinês que é o começo de `inteiro` sem pausa escrita no ponto do corte: palavra cortada no meio
    (18/11: o texto parou no meio de uma palavra)."""
    t, i = str(texto or "").strip(), str(inteiro or "").strip()
    return bool(_TEM_CJK.search(t)) and len(i) > len(t) and i.startswith(t) and not re.match(_PAUSA, i[len(t)])


def texto_do_motion(m: dict) -> str:
    """Tudo o que o motion põe na tela, numa linha só (é o que se mede)."""
    partes = [str(m[k]) for k in ("texto", "titulo", "valor", "rotulo", "valor_b", "rotulo_b", "autor") if m.get(k)]
    partes += [str(x.get("texto") or "") if isinstance(x, dict) else str(x) for x in m.get("itens") or []]
    return " ".join(partes)


def ajustar(m: dict, janela_s: float, reserva: str = "") -> tuple[dict, str | None]:
    """O motion como cabe na janela da fala: (motion, o que foi feito) ou (o mesmo motion, None) se já cabia.
    Encurta do complemento para o dado: o número, a data e o nome do lugar ficam e o rótulo cede; a lista perde os
    últimos itens (nunca abaixo de 3). A citação não é encurtada (cortar muda o que a pessoa disse) e a comparação precisa dos dois lados:
    as duas, quando não cabem, viram palavra-chave com a `reserva` (a frase-chave da cena)."""
    if cabe(texto_do_motion(m), janela_s):
        return m, None
    modelo, n, vagas = m.get("modelo"), dict(m), cabem(janela_s)
    if modelo == "titulo":  # cartão de item ("Número 7" + o nome): os dois são o dado; quem resolve é a duração do cartão
        return m, None
    if modelo in ("numero", "data", "local"):  # o dado fica inteiro (meio nome de cidade não é nome): cede o rótulo
        dado = "valor" if modelo in ("numero", "data") else "texto"
        sobra, rotulo = max(0, vagas - len(palavras_de_conteudo(n.get(dado)))), palavras_de_conteudo(n.get("rotulo"))
        # rótulo curto é tudo ou nada ("Número 7" cortado em "Número" não diz nada); o comprido para na pausa ou na palavra
        n["rotulo"] = "" if len(rotulo) <= 3 else encurtar(n.get("rotulo"), janela_s, sobra)
        return n, "o complemento foi encurtado" if n["rotulo"] else "ficou só o dado, sem o complemento"
    if modelo == "lista" and len(n.get("itens") or []) > 3:  # com 3 itens a lista é tudo ou nada: 2 de 3 perde informação
        n["itens"] = list(n["itens"])
        while len(n["itens"]) > 3 and not cabe(texto_do_motion(n), janela_s):
            n["itens"].pop()
        if cabe(texto_do_motion(n), janela_s):
            return n, f"a lista ficou com {len(n['itens'])} itens"
    if modelo == "palavra_chave":  # a frase-chave da cena (2 a 5 palavras inteiras) vale mais que a frase cortada
        if reserva.strip() and cabe(reserva, janela_s) and _plana(reserva) != _plana(str(n.get("texto") or "")):
            return {**n, "texto": reserva.strip()}, "ficou a frase-chave da cena"
        curta = encurtar(n.get("texto"), janela_s)
        if len(palavras_de_conteudo(curta)) < 2 <= len(palavras_de_conteudo(n.get("texto"))):
            curta = str(n.get("texto") or "").strip()  # palavra solta não diz nada (a marca sem o modelo do carro, 25/11)
        return {**n, "texto": curta}, "a frase foi encurtada" if curta != str(n.get("texto") or "").strip() else             "a frase não cabe e ficou inteira (palavra solta ou japonês/chinês sem pausa não é cortado)"
    curta = encurtar(reserva or n.get("rotulo") or n.get("texto") or texto_do_motion(m), janela_s)
    return {"modelo": "palavra_chave", "texto": curta, "evidencia": m.get("evidencia", "")}, "não cabia: virou palavra-chave"
