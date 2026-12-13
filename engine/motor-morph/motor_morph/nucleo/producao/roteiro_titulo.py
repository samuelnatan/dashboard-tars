# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Título com marcador ("US$[X]"): a IA troca pelo dado da pesquisa e o código confere número com número contra o
fato (auditoria 11/12). O nome continua valendo em roteiro (roteiro.preencher_marcador)."""
from __future__ import annotations

import re

from ..roteiro_modelo import repassar_cota
from ..util import log
from .roteiro_lista import marcador_no_titulo

S_TITULO = {
    "type": "object",
    "properties": {"titulo": {"type": "string", "description": "o título com o marcador trocado pelo dado; vazio se os fatos não trazem o dado"},
                   "fato": {"type": "string", "description": "a frase dos fatos confirmados de onde saiu o dado, copiada"}},
    "required": ["titulo", "fato"],
}


def _so_letras(t: str) -> str:
    return " ".join(re.sub(r"[^\w$€£%]+", " ", t.lower()).split())


def preencher_marcador(p, titulo: str, fatos: str, perguntar) -> str:
    """Título com marcador ("US$[X]"): a IA troca o marcador pelo dado da pesquisa e o código confere que o dado está
    num fato confirmado (a frase copiada existe nos fatos e traz os mesmos algarismos). Sem o dado: vazio, e quem chama
    abre a pendência; o número nunca é inventado (auditoria 11/12)."""
    from .roteiro import SISTEMA
    marca = marcador_no_titulo(titulo)
    antes, depois = titulo.split(marca, 1)
    try:
        r = perguntar(f"O título abaixo tem o marcador {marca} no lugar de um dado. Troque SÓ o marcador pelo dado real que "
                      "está nos fatos confirmados (preço, número, ano, nome), no idioma e no formato do título; o resto do "
                      "título fica igual, letra por letra. Copie em 'fato' a frase dos fatos de onde tirou o dado. Se os "
                      "fatos não trazem esse dado, devolva 'titulo' vazio: nunca invente nem estime.\n\n"
                      f"TÍTULO: {titulo}\n\nFatos confirmados:\n{fatos}", S_TITULO, sistema=SISTEMA, projeto=p,
                      etapa="roteiro.titulo", timeout=300)
    except Exception as ex:  # sem resposta: pendência, nunca o marcador no ar
        repassar_cota(ex)
        log(f"  título com {marca}: a IA não respondeu ({str(ex)[:120]})")
        return ""
    novo, fato = str(r.get("titulo") or "").strip(), str(r.get("fato") or "")
    ok = novo.startswith(antes.strip()) and novo.endswith(depois.strip()) and len(novo) > len((antes + depois).strip())
    valor = novo[len(antes.strip()):len(novo) - len(depois.strip())] if ok else ""
    # número com número (revisão 11/12: "US$5.000" passava contra "US$ 45.000", que contém "5000"); sem algarismo, o
    # valor escrito tem de estar no fato
    numeros = lambda t: {re.sub(r"[.,]", "", n) for n in re.findall(r"\d[\d.,]*\d|\d", t)}  # noqa: E731
    confere = numeros(valor) <= numeros(fato) if numeros(valor) else _so_letras(valor) in _so_letras(fato)
    if not valor.strip() or marcador_no_titulo(novo) or not _so_letras(fato) or _so_letras(fato) not in _so_letras(fatos) \
            or not confere:
        log(f"  título com {marca}: a IA não achou o dado nos fatos (devolveu “{novo[:80]}”)")
        return ""
    log(f"  título com {marca}: preenchido com “{valor.strip()}” (fato: {fato[:100]})")
    return novo
