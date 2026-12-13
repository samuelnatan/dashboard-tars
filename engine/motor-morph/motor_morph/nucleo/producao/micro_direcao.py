# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Micro-skills da direção (item 8, lote 2). Cada uma confere por CÓDIGO um pedaço do que a direção escreveu e, se
reprovar, refaz SÓ as cenas reprovadas numa pergunta curta (formato de motor_morph/nucleo/micro.py, com memória no projeto).

1ª: as buscas de banco de imagens. Os bancos (Pexels, Pixabay, Openverse, Wikimedia por texto) procuram em inglês e em
letra latina. Num vídeo em outro idioma, a direção às vezes escreve a busca no idioma da fala e o
banco volta vazio ou com outra coisa. Conferência só da FORMA (o conteúdo de lugar é do Chefão da mídia): cena de banco
(tipo "estoque") com 2 a 3 buscas, todas em letra latina e sem o que o perfil de busca do estilo manda evitar. Nome de
lugar com acento passa. Pelo código, sem pergunta: corta o que passa de 3 e tira "footage/photo" e
data (midia.limpar_busca, a mesma limpeza que a mídia faz).
"""
from __future__ import annotations

import re

from .. import micro
from ..llm import perguntar

MIN_BUSCAS, MAX_BUSCAS = 2, 3
# escritas que os bancos não entendem: japonês, chinês, coreano, cirílico, grego, árabe, hebraico, tailandês, devanágari
_NAO_LATINA = re.compile("[Ͱ-ϿЀ-ԯ֐-ۿऀ-ॿ฀-๿"
                         "぀-ヿ㐀-鿿가-힯ｦ-ﾟ]")
S_BUSCAS = {"type": "object", "properties": {"cenas": {"type": "array", "items": {"type": "object", "properties": {
    "n": {"type": "integer"}, "busca": {"type": "array", "items": {"type": "string"}}}, "required": ["n", "busca"]}}},
    "required": ["cenas"]}


def proibidas(e: dict) -> list[str]:
    """Os termos do 'evitar' do perfil de busca do estilo (ou do projeto), em minúsculas."""
    from ..estilos import perfil_busca
    ev = perfil_busca(e or {}).get("evitar") or ""
    ev = ", ".join(map(str, ev)) if isinstance(ev, (list, tuple)) else str(ev)
    return [t.strip().lower() for t in re.split(r"[,;\n/]+", ev) if len(t.strip()) >= 3]


def _ruim(c: dict, evitar=()) -> str | None:
    if c.get("tipo") != "estoque":
        return None
    b = [x for x in c.get("busca") or [] if str(x).strip()]
    if not b:
        return "sem busca"
    fora = [x for x in b if _NAO_LATINA.search(str(x))]
    if fora:
        return f"busca fora do inglês: {', '.join(fora)}"
    ruim = [t for t in evitar for x in b if re.search(rf"\b{re.escape(t)}\b", str(x).lower())]
    if ruim:
        return f"busca com o que o estilo manda evitar: {', '.join(dict.fromkeys(ruim))}"
    return f"só {len(b)} busca" if len(b) < MIN_BUSCAS else None


def motivos(cenas: list[dict], evitar=()) -> list[str]:
    return [f"cena {c['n']}: {m}" for c in cenas if (m := _ruim(c, evitar))]


def buscas(p, cenas: list[dict]) -> list[dict]:
    """Limpa e corta pelo código, confere e refaz uma vez só as cenas reprovadas; o que sobrar vira aviso."""
    from ..midia.julgamento import limpar_busca
    evitar = proibidas(getattr(p, "entrada", {}))
    for c in cenas:
        if c.get("busca"):
            c["busca"] = list(dict.fromkeys(limpar_busca(x) for x in c["busca"] if str(x).strip()))[:MAX_BUSCAS]

    def pedir(mot: list[str]) -> list[dict]:
        ruins = [c for c in cenas if _ruim(c, evitar)]
        lista = "\n".join(f"- cena {c['n']}: fala “{str(c.get('fala') or '')[:160]}” · descrição: {str(c.get('descricao') or '')[:160]}"
                          f" · busca atual: {', '.join(c.get('busca') or []) or '(nenhuma)'}" for c in ruins)
        r = perguntar("Estas cenas vão buscar foto e vídeo em bancos de imagens, que só entendem buscas em INGLÊS. Para cada uma, "
                      f"escreva de {MIN_BUSCAS} a {MAX_BUSCAS} buscas curtas e concretas em inglês, da mais específica (o nome exato, com o "
                      "nome do lugar como se escreve em letra latina) para a mais ampla (a categoria)"
                      + (f", sem nada disto: {', '.join(evitar)}" if evitar else "") + ". Devolva o 'n' e a 'busca' "
                      f"de cada cena.\n\nProblemas: {'; '.join(mot)}\n\nCENAS:\n{lista}",
                      S_BUSCAS, projeto=p, etapa="direcao.buscas")
        novas = {x["n"]: [b for b in x["busca"] if str(b).strip()][:MAX_BUSCAS] for x in r.get("cenas") or []}
        return [{**c, "busca": novas[c["n"]]} if c["n"] in novas and novas[c["n"]] else c for c in cenas]

    saida, sobra = micro.rodar(p, micro.Micro("direcao.buscas", pedir, lambda cs: motivos(cs, evitar)), cenas)
    if sobra:
        p.aviso("BUSCA_FORA_DO_INGLES", f"{len(sobra)} cena(s) com busca fora da forma (inglês, 2 a 3, sem o que o estilo evita): {'; '.join(sobra)[:300]}")
    return saida


# 2ª: o prompt da imagem gerada (cena tipo "ia"). O gerador entende inglês; prompt vazio vira a descrição da cena (que
# pode estar em português) e prompt curto sai genérico. Conferência só da FORMA: em letra latina, sem cara de português,
# com pelo menos PROMPT_MIN_PALAVRAS palavras (o pedido da direção é "sujeito com a quantidade, pose, lugar, época,
# luz, enquadramento"). O conteúdo de lugar continua com o Chefão da mídia.
PROMPT_MIN_PALAVRAS = 8
S_PROMPTS = {"type": "object", "properties": {"cenas": {"type": "array", "items": {"type": "object", "properties": {
    "n": {"type": "integer"}, "prompt_ia": {"type": "string"}}, "required": ["n", "prompt_ia"]}}}, "required": ["cenas"]}


def _prompt_ruim(c: dict) -> str | None:
    if c.get("tipo") != "ia":
        return None
    from ..idioma_tela import parece_portugues
    t = str(c.get("prompt_ia") or "").strip()
    if not t:
        return "sem prompt"
    if _NAO_LATINA.search(t) or parece_portugues(t, "en"):
        return "prompt fora do inglês"
    n = len(t.split())
    return f"prompt curto ({n} palavras)" if n < PROMPT_MIN_PALAVRAS else None


def motivos_prompt(cenas: list[dict]) -> list[str]:
    return [f"cena {c['n']}: {m}" for c in cenas if (m := _prompt_ruim(c))]


def prompts(p, cenas: list[dict]) -> list[dict]:
    """Confere a forma do prompt das cenas de imagem gerada e refaz uma vez só as reprovadas; o que sobrar vira aviso."""
    def pedir(mot: list[str]) -> list[dict]:
        ruins = [c for c in cenas if _prompt_ruim(c)]
        lista = "\n".join(f"- cena {c['n']}: fala “{str(c.get('fala') or '')[:160]}” · descrição: {str(c.get('descricao') or '')[:200]}"
                          f" · prompt atual: {str(c.get('prompt_ia') or '(nenhum)')[:200]}" for c in ruins)
        r = perguntar("Estas cenas são imagens geradas por IA, que entende prompts em INGLÊS. Para cada uma, escreva o 'prompt_ia' "
                      "em inglês, detalhado: o sujeito com a quantidade (a single...), pose ou ação, lugar, época, luz e "
                      f"enquadramento, sem texto na imagem, com pelo menos {PROMPT_MIN_PALAVRAS} palavras. Devolva o 'n' e o "
                      f"'prompt_ia' de cada cena.\n\nProblemas: {'; '.join(mot)}\n\nCENAS:\n{lista}",
                      S_PROMPTS, projeto=p, etapa="direcao.prompts")
        novos = {x["n"]: str(x.get("prompt_ia") or "").strip() for x in r.get("cenas") or []}
        return [{**c, "prompt_ia": novos[c["n"]]} if novos.get(c["n"]) else c for c in cenas]

    saida, sobra = micro.rodar(p, micro.Micro("direcao.prompts", pedir, motivos_prompt), cenas)
    if sobra:
        p.aviso("PROMPT_FORA_DA_FORMA", f"{len(sobra)} cena(s) de imagem gerada com prompt fora da forma (inglês, detalhado): "
                + "; ".join(sobra)[:300])
    return saida
