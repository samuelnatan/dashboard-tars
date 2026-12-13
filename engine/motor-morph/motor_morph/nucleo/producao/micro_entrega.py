# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Conferências por CÓDIGO da entrega (item 8, formato de motor_morph/nucleo/micro.py, com memória no projeto): tiram trabalho da IA e
do chat que corrigia à mão. O que o código conserta sozinho, conserta; o que não dá para consertar vira aviso visível.

- créditos: toda mídia com licença que exige atribuição (CC BY, CC BY-SA, Mapillary, Openverse, Wikimedia) tem autor,
  licença e link no creditos.txt;
- legenda (SRT): no idioma do áudio, sem trecho vazio, sem sobreposição de tempo e sem caractere quebrado (U+FFFD);
- miniatura: o texto nos limites do modelo de capa do canal (motor_morph/miniatura_modelo.py; sem modelo, os padrões):
  linhas, palavras (até 10 caracteres em japonês e chinês), número só se o canal usa e igual ao do título.
"""
from __future__ import annotations

import re

from .. import micro

# licença que pede o nome do autor: qualquer CC com BY; e os bancos cujas fotos são, na maioria, CC BY/BY-SA
_PEDE_AUTOR = re.compile(r"\bBY\b|attribution|atribui", re.I)
_LIVRE = re.compile(r"\bCC0\b|public domain|domínio público|\bPDM\b", re.I)
BANCOS_COM_ATRIBUICAO = ("mapillary", "openverse", "wikimedia", "europeana")
QUEBRADO = chr(0xFFFD)


def _pede_atribuicao(fonte: dict) -> bool:
    lic = str(fonte.get("licenca") or "")
    if _LIVRE.search(lic):
        return False
    return bool(_PEDE_AUTOR.search(lic)) or str(fonte.get("provedor") or "").lower() in BANCOS_COM_ATRIBUICAO


def faltas_de_credito(midia: list[dict]) -> list[str]:
    """Cada mídia que pede atribuição e não tem autor, licença ou link (um motivo por mídia)."""
    out = []
    for m in midia or []:
        f = m.get("fonte") or {}
        if not isinstance(f, dict) or not _pede_atribuicao(f):
            continue
        falta = [n for n, k in (("autor", "autor"), ("licença", "licenca"), ("link", "pagina")) if not str(f.get(k) or "").strip()
                 or (k == "autor" and str(f.get(k)).strip() == "?")]
        if falta:
            nome = f.get("titulo") or f.get("pagina") or f.get("provedor") or f"cena {m.get('n')}"
            out.append(f"cena {m.get('n')} ({str(nome)[:60]}): sem {', '.join(falta)}")
    return out


def creditos(p, midia: list[dict]) -> list[str]:
    """Confere os créditos antes de gravar o creditos.txt. Não há como inventar autor: o que falta vira aviso."""
    _, sobra = micro.rodar(p, micro.Micro("entrega.creditos", lambda _m: midia, faltas_de_credito, refazer_max=0), midia)
    if sobra:
        p.aviso("CREDITO_INCOMPLETO", f"{len(sobra)} mídia(s) com licença que pede atribuição sem autor, licença ou link: "
                + "; ".join(sobra)[:300] + ". Complete na Linha do tempo ou troque a mídia antes de publicar.")
    return sobra


def problemas_legenda(frases: list[dict], idioma: str) -> list[str]:
    from ..idioma_tela import parece_portugues
    out, ult = [], -1.0
    for k, f in enumerate(frases, 1):
        t = str(f.get("texto") or "")
        if not t.strip():
            out.append(f"trecho {k} vazio")
        if QUEBRADO in t:
            out.append(f"trecho {k} com caractere quebrado")
        if f["ini"] < ult - 1e-3:
            out.append(f"trecho {k} começa antes do anterior terminar")
        if f["fim"] <= f["ini"]:
            out.append(f"trecho {k} sem duração")
        ult = max(ult, f["fim"])
    if idioma and idioma != "pt":
        pt = [k for k, f in enumerate(frases, 1) if parece_portugues(str(f.get("texto") or ""), idioma)]
        if pt:
            out.append(f"{len(pt)} trecho(s) em português num vídeo em outro idioma (ex.: trecho {pt[0]})")
    return out


def _consertar_legenda(frases: list[dict]) -> list[dict]:
    """O que o código conserta sozinho: tira trecho vazio e o caractere quebrado, e encosta o fim no começo do próximo."""
    limpas = [{**f, "texto": str(f.get("texto") or "").replace(QUEBRADO, "").strip()} for f in frases]
    limpas = [f for f in limpas if f["texto"]]
    for a, b in zip(limpas, limpas[1:]):
        if b["ini"] < a["fim"]:
            a["fim"] = b["ini"]
    return [f for f in limpas if f["fim"] > f["ini"]]


def legenda(p, frases: list[dict], idioma: str) -> list[dict]:
    """Confere o SRT antes de gravar; conserta por código o que dá e avisa o resto (ex.: idioma errado)."""
    saida, sobra = micro.rodar(p, micro.Micro("entrega.legenda", lambda _m: _consertar_legenda(frases),
                                              lambda fs: problemas_legenda(fs, idioma)), frases)
    if sobra:
        p.aviso("LEGENDA_PROBLEMA", "legenda: " + "; ".join(sobra)[:300])
    return saida


# miniatura: padrão sem modelo do canal = 2 linhas e 6 palavras + 1 linha de número; regra de toda capa: um número só, o do
# título (26/11: "US$ 12.500/HA" numa capa cujo título dizia US$ 30.000); a marcação do miniatura_gpu (! faixa, * vermelha,
# + amarela, $> número)
MINI_PALAVRAS, MINI_CJK, MINI_LINHAS, MINI_LINHA_LETRAS = 6, 10, 2, 24
_MARCA = re.compile(r"^\s*(?:\$>|[!+$])|\*")
_CJK = re.compile("[぀-ヿ㐀-鿿]")
_POR_UNIDADE = re.compile(r"\d\s*(?:[^\W\d_]{0,4}\s*)?/\s*(?:HA|M2|M²|MES|MÊS|ANO|AÑO)\b", re.I)


def _numeros(t: str, idioma: str) -> list[float]:
    """Os números escritos em algarismo (por extenso não conta: "UN AUTO" não é preço)."""
    from ..numeros import valores
    return [v for v, _, a, _ in valores(t, idioma) if t[a:a + 1].isdigit()]


def problemas_miniatura(texto: str, titulo: str = "", idioma: str = "", lim: dict | None = None) -> list[str]:
    """`lim`: os limites do modelo de capa do canal (miniatura_modelo.limites); sem ele, os padrões."""
    lim = lim or {}
    max_linhas, max_palavras, preco = lim.get("linhas", MINI_LINHAS), lim.get("palavras", MINI_PALAVRAS), lim.get("preco", True)
    brutas = [l.strip() for l in str(texto or "").split("|") if l.strip()]
    precos = [l for l in brutas if l.startswith("$")]
    limpas = [_MARCA.sub("", l).strip() for l in brutas]
    linhas = [l for b, l in zip(brutas, limpas) if l and not b.startswith("$")]
    if not any(limpas):
        return ["texto vazio"]
    out = []
    if len(linhas) > max_linhas:
        out.append(f"{len(linhas)} linhas de texto (no máximo {max_linhas}" + (", mais 1 de preço)" if preco else ")"))
    if len(precos) > (1 if preco else 0):
        out.append(f"{len(precos)} linhas de preço (no máximo 1)" if preco else "linha de número ($>): o modelo do canal não usa")
    if linhas and _CJK.search(linhas[0]):
        if len(linhas[0].replace(" ", "")) > MINI_CJK:
            out.append(f"linha principal com {len(linhas[0])} caracteres (no máximo {MINI_CJK})")
    elif (n := sum(len(l.split()) for l in linhas)) > max_palavras:
        out.append(f"{n} palavras (no máximo {max_palavras}, sem contar o preço)")
    longas = [l for l in limpas if len(l) > (MINI_CJK if _CJK.search(l) else MINI_LINHA_LETRAS)]
    if longas:
        out.append(f"linha longa demais para a letra grande: {longas[0][:40]}")
    junto = " | ".join(limpas)
    nums = _numeros(junto, idioma)
    if len(nums) > 1:
        out.append(f"{len(nums)} números na capa (só um, o do título)")
    if _POR_UNIDADE.search(junto):
        out.append("preço por unidade (/ha, /m²): use o número inteiro do título")
    do_titulo = [v for v in _numeros(str(titulo or ""), idioma) if v >= 100]  # o preço do título (o "10" do ranking não conta)
    if nums and do_titulo and not any(abs(n - t) <= 0.05 * t for n in nums for t in do_titulo):  # 5%: o redondo do mesmo número
        out.append(f"número da capa diferente do título (o título diz {', '.join(f'{t:g}' for t in do_titulo)})")
    return out


S_MINI = {"type": "object", "properties": {"texto": {"type": "string"}}, "required": ["texto"]}


def miniatura(p, texto: str, idioma_nome: str = "", titulo: str = "", idioma: str = "", nao=(), lim: dict | None = None,
              modelo: str = "") -> str:
    """Confere o texto da miniatura; reprovado, a IA reescreve só o texto uma vez (mesma marcação); o que sobra avisa.
    `nao`: as perguntas da lista de conferência a que a IA da proposta respondeu "não" (valem para o texto dela).
    `lim` e `modelo`: os limites e as regras do modelo de capa do canal (sem eles, os padrões)."""
    from ..llm import perguntar
    lim = lim or {}
    n_linhas, n_palavras = lim.get("linhas", MINI_LINHAS), lim.get("palavras", MINI_PALAVRAS)

    def pedir(mot: list[str]) -> str:
        r = perguntar(f"Reescreva o texto de uma miniatura de YouTube: no máximo {n_linhas} linhas e {n_palavras} palavras ENORMES "
                      "em MAIÚSCULAS, separadas por |" + (", mais 1 linha $> com o número do título se houver" if lim.get("preco", True)
                                                          else ", sem linha de número")
                      + "; mesma marcação (! no começo = faixa vermelha, * antes de uma palavra = vermelha, + no começo = linha "
                      "amarela, $> = número). Nunca contradiz o título; se tem número, um só, o mesmo do título"
                      + (f". Modelo de capa do canal: {modelo[:800]}" if modelo else "")
                      + (f". Título: {titulo}" if titulo else "") + (f". Em {idioma_nome}" if idioma_nome else "")
                      + f". Problemas: {'; '.join(mot)}. TEXTO ATUAL: {texto}",
                      S_MINI, projeto=p, etapa="miniatura.texto")
        return str(r.get("texto") or "").strip() or texto

    def conferir(t: str) -> list[str]:  # o "não" da IA vale para o texto dela: reescrito, fica a conferência do código
        return problemas_miniatura(t, titulo, idioma, lim) + ([f"não: {q}" for q in nao] if t == texto else [])

    saida, sobra = micro.rodar(p, micro.Micro("entrega.miniatura", pedir, conferir), texto)
    if sobra:
        p.aviso("MINIATURA_TEXTO", f"texto da miniatura fora do modelo: {'; '.join(sobra)[:200]}")
    return saida
