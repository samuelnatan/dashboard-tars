# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Sinais da fala detectados por código: ano, data, número, porcentagem, dinheiro, contagem e nome próprio.

A fala que traz UM dado factual vira cartão de dado aqui, sem perguntar à IA (meta final: IA barata, mesma qualidade;
a decisão sai da IA para o código). O valor e o rótulo saem da própria fala, e a `evidencia` é o trecho literal: nada é
inventado. Fala de opinião ("creo que...", "acho que...") nunca vira cartão de dado. Com dois dados fortes na mesma
fala (pode ser comparação) ou nenhum, a decisão continua com a direção.

O roteiro escreve os números por extenso para a voz ("dos mil veinte", "duzentos e treze mil"): o leitor daqui entende
espanhol e português. Sem IA, sem rede.
"""
from __future__ import annotations

import re
import unicodedata

from .leitura import CONECTIVOS, palavras_de_conteudo

_UNIDADES = {
    "es": {"cero": 0, "uno": 1, "un": 1, "una": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5, "seis": 6, "siete": 7, "ocho": 8, "nueve": 9,
           "diez": 10, "once": 11, "doce": 12, "trece": 13, "catorce": 14, "quince": 15, "dieciseis": 16, "diecisiete": 17, "dieciocho": 18,
           "diecinueve": 19, "veinte": 20, "veintiun": 21, "veintiuno": 21, "veintiuna": 21, "veintidos": 22, "veintitres": 23,
           "veinticuatro": 24, "veinticinco": 25, "veintiseis": 26, "veintisiete": 27, "veintiocho": 28, "veintinueve": 29, "treinta": 30,
           "cuarenta": 40, "cincuenta": 50, "sesenta": 60, "setenta": 70, "ochenta": 80, "noventa": 90, "cien": 100, "ciento": 100,
           "doscientos": 200, "trescientos": 300, "cuatrocientos": 400, "quinientos": 500, "seiscientos": 600, "setecientos": 700,
           "ochocientos": 800, "novecientos": 900},
    "pt": {"zero": 0, "um": 1, "uma": 1, "dois": 2, "duas": 2, "tres": 3, "quatro": 4, "cinco": 5, "seis": 6, "sete": 7, "oito": 8, "nove": 9,
           "dez": 10, "onze": 11, "doze": 12, "treze": 13, "catorze": 14, "quatorze": 14, "quinze": 15, "dezesseis": 16, "dezasseis": 16,
           "dezessete": 17, "dezassete": 17, "dezoito": 18, "dezenove": 19, "dezanove": 19, "vinte": 20, "trinta": 30, "quarenta": 40,
           "cinquenta": 50, "sessenta": 60, "setenta": 70, "oitenta": 80, "noventa": 90, "cem": 100, "cento": 100, "duzentos": 200,
           "trezentos": 300, "quatrocentos": 400, "quinhentos": 500, "seiscentos": 600, "setecentos": 700, "oitocentos": 800, "novecentos": 900},
}
_MIL = {"mil": 1_000, "millon": 1_000_000, "millones": 1_000_000, "milhao": 1_000_000, "milhoes": 1_000_000, "bilhao": 10 ** 9, "bilhoes": 10 ** 9}
_UM = frozenset("un una uno um uma".split())       # sozinho é artigo ("una ciudad"), não número
_LIGA = {"es": "y", "pt": "e"}                     # "treinta y cinco", "trinta e cinco"
MESES = {m: k % 12 + 1 for k, m in enumerate(
    "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre "
    "janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro".split())}
MESES["setiembre"] = 9
_MES_CURTO = {"es": "ene feb mar abr may jun jul ago sep oct nov dic".split(), "pt": "jan fev mar abr mai jun jul ago set out nov dez".split()}
MOEDAS = frozenset("dolares dolar pesos peso euros euro reales reais libras".split())
_ANTES_DO_ANO = frozenset("en em de del desde hasta ate ano durante para".split())
_APROX = frozenset("unos unas casi cerca aproximadamente mas menos uns umas quase perto".split())
# opinião de quem fala (1.ª pessoa ou dúvida). "dicen" e "según" não entram: é fato atribuído a alguém
OPINIAO = re.compile(r"\b(creo|pienso|opino|supongo|calculo|diria|siento que|me parece|para mi\b|a mi juicio|en mi opinion|quizas?|tal vez|"
                     r"a lo mejor|capaz que|no se\b|no lo se|acho|penso|suponho|sinto que|pra mim|para mim|na minha opiniao|talvez|"
                     r"quem sabe|nao sei)\b")
FORTES = ("percentual", "dinheiro", "data", "contagem", "ano")  # os que sustentam um cartão de dado
CONTAGEM_MIN = 10  # "dos preguntas", "tres números" não são dado: conta de 10 para cima (medido em 14/11)
_TEMPO = frozenset("anos ano meses mes semanas dias dia horas minutos segundos veces vezes".split())  # "doce años antes" é duração, não dado
_FRACAO = frozenset("cuartas cuartos tercios tercio quintos mitad medio media partes quartos tercos terco metade meio meia".split())
_PAUSA = re.compile(r"[.,;:!?…()]")
_TOKEN = re.compile(r"US\$|U\$S|R\$|\$|\d[\d.,]*\d|\d|%|[^\W\d_]+")


def _plana(w: str) -> str:
    return unicodedata.normalize("NFKD", w.lower()).encode("ascii", "ignore").decode()


def _digitos(t: str) -> float | None:
    """'213.000' = 213000; '15,2' = 15.2; '2023' = 2023 (ponto e vírgula como se escreve em espanhol e português)."""
    if not t[:1].isdigit():
        return None
    if re.fullmatch(r"\d{1,3}(\.\d{3})+", t):
        return float(t.replace(".", ""))
    try:
        return float(t.replace(".", "").replace(",", ".")) if "," in t else float(t)
    except ValueError:
        return None


def _numero(palavras: list[str], i: int, idioma: str) -> tuple[float, int] | None:
    """O número que começa na palavra i (em algarismos ou por extenso): (valor, quantas palavras ocupa)."""
    v = _digitos(palavras[i])
    if v is not None:
        if i + 1 < len(palavras) and palavras[i + 1] in _MIL:  # "3 millones", "40 mil"
            return v * _MIL[palavras[i + 1]], 2
        return v, 1
    unidades, liga = _UNIDADES.get(idioma, _UNIDADES["es"]), _LIGA.get(idioma, "y")
    if palavras[i] in _UM and palavras[i + 1:i + 2] and palavras[i + 1] in unidades:
        return None  # "un ciento setenta y tres por ciento": o "un" é artigo; o número começa na palavra seguinte (173, não 174)
    total = atual = 0
    k, usou = i, 0
    while k < len(palavras):
        w = palavras[k]
        if w.endswith("as") and w[:-2] + "os" in unidades:  # "cuatrocientas noventa", "duzentas casas"
            w = w[:-2] + "os"
        if w in unidades:
            atual += unidades[w]
        elif w in _MIL:
            total, atual = total + max(atual, 1) * _MIL[w], 0
        elif w == liga and usou and k + 1 < len(palavras) and (palavras[k + 1] in unidades or palavras[k + 1] in _MIL):
            k += 1
            continue
        else:
            break
        k, usou = k + 1, k + 1 - i
    if not usou:
        return None
    if palavras[i + usou:i + usou + 1] in (["coma"], ["virgula"]) and (dec := _numero(palavras, i + usou + 1, idioma)) and dec[0] < 100:
        return total + atual + dec[0] / (10 if dec[0] < 10 else 100), usou + 1 + dec[1]  # "uno coma siete" = 1,7
    if usou == 1 and palavras[i] in _UM:
        return None
    return float(total + atual), usou


def _mostra(v: float, idioma: str) -> str:
    """O número como vai para a tela: 213000 = '213.000'; 3000000 = '3 millones'; 15.2 = '15,2'."""
    if v >= 1_000_000 and v % 100_000 == 0:
        nome = ("milhão" if v == 1_000_000 else "milhões") if idioma == "pt" else ("millón" if v == 1_000_000 else "millones")
        return f"{v / 1_000_000:g}".replace(".", ",") + f" {nome}"
    if v != int(v):
        return f"{v:g}".replace(".", ",")
    return f"{int(v):,}".replace(",", ".")  # 3871 = '3.871' (o ano não passa por aqui: sai como '2023')


def opiniao(frase: str) -> bool:
    """A frase é opinião ou palpite de quem fala? Número dentro dela não é dado: não vira cartão."""
    return bool(OPINIAO.search(_plana(frase)))


def _comeco(texto: str, n: int) -> str:
    """As primeiras palavras do trecho, como foram ditas, até `n` palavras de conteúdo (para na pausa escrita)."""
    from .leitura import encurtar
    ditas = encurtar(_PAUSA.split(texto.strip())[0], 0, n).split()
    while ditas and _plana(re.sub(r"[^\w]", "", ditas[-1])) in CONECTIVOS:  # o rótulo não termina em palavra de ligação
        ditas.pop()
    return " ".join(ditas)


def _fim(texto: str, n: int) -> str:
    """As últimas palavras do trecho, como foram ditas, com até `n` palavras de conteúdo; sem "unos", "casi" na ponta."""
    partes = [p for p in _PAUSA.split(texto) if palavras_de_conteudo(p)]
    achados = list(re.finditer(r"[^\W_]+", partes[-1])) if partes else []
    while achados and (_plana(achados[-1].group()) in CONECTIVOS or _plana(achados[-1].group()) in _APROX):
        achados.pop()
    conta, ini = 0, None
    for m in reversed(achados):
        if _plana(m.group()) not in CONECTIVOS:
            conta += 1
            if conta > n:
                break
        ini = m.start()
    return partes[-1][ini:achados[-1].end()].strip() if achados and ini is not None else ""


def sinais(fala: str, idioma: str = "es", antes: str = "", depois: str = "") -> list[dict]:
    """Os sinais da fala, na ordem em que aparecem: {tipo, valor, rotulo, trecho, opiniao}. `trecho` é literal (serve de
    evidência). `rotulo` são as palavras ditas ao lado do número, que dizem o que ele mede: as de depois, na mesma
    oração; sem elas, as de antes. `antes` e `depois` são o resto da frase quando o take corta a frase no meio.
    Tipos: percentual, dinheiro, data, ano, contagem (número de 10 para cima com o que conta), numero (solto),
    fracao ("tres cuartas partes", "uno de cada tres") e nome. `opiniao` marca a frase de palpite."""
    idioma = "pt" if str(idioma or "").lower().startswith("pt") else "es"
    achados = [(m.group(), m.start(), m.end()) for m in _TOKEN.finditer(fala)]
    palavras = [_plana(t) for t, _, _ in achados]
    todo = f"{antes} {fala} {depois}"
    def frase_de(pos):  # a frase inteira em que o número está, contando o que ficou fora do take
        p = pos + len(antes) + 1
        return next((todo[a:b] for a, b in ((m.start(), m.end()) for m in re.finditer(r"[^.!?…]+[.!?…]*", todo)) if a <= p < b), todo)
    out, i = [], 0
    while i < len(palavras):
        num = None if (i and palavras[i - 1] in ("numero", "number", "n")) else _numero(palavras, i, idioma)  # "Número cinco" é item de lista
        if num is None:
            if palavras[i] in _UM and palavras[i + 1:i + 2] and palavras[i + 1] in _FRACAO:  # "un tercio de su gente"
                out.append({"tipo": "fracao", "valor": "", "rotulo": "", "trecho": fala[achados[i][1]:achados[i + 1][2]], "opiniao": False})
            i += 1
            continue
        v, n = num
        if any(achados[k][0][:1].isupper() for k in range(i + 1, i + n) if palavras[k] != _LIGA[idioma]):
            i += n  # "Vinte e Três": a 2.ª palavra com maiúscula diz que é nome (de um lugar), não o número 23
            continue
        j, ini = i + n, achados[i][1]
        # as palavras seguintes só valem se estão na mesma oração (sem pausa escrita no meio)
        segue, fim = [], achados[j - 1][2]
        for k in range(j, min(j + 3, len(palavras))):
            if _PAUSA.search(fala[fim:achados[k][1]]):
                break
            segue.append(palavras[k])
            fim = achados[k][2]
        fim = achados[j - 1][2]
        atras = palavras[i - 1] if i else ""
        tipo, valor = "numero", _mostra(v, idioma)
        if segue[:1] == ["%"] or segue[:2] in (["por", "ciento"], ["por", "cento"]):
            tipo, valor, j = "percentual", valor + "%", j + (1 if segue[:1] == ["%"] else 2)
        elif palavras[max(0, i - 2):i] == ["de", "cada"] or segue[:1] and segue[0] in _FRACAO or segue[:2] in (["y", "medio"], ["e", "meio"]):
            tipo = "fracao"
        elif segue[:1] and segue[0] in MOEDAS:
            tipo, valor, j = "dinheiro", f"{valor} {achados[j][0]}", j + 1
        elif atras in ("us$", "u$s", "r$", "$"):
            tipo, valor, ini = "dinheiro", f"{achados[i - 1][0]} {valor}", achados[i - 1][1]
        elif len(segue) > 1 and segue[0] in ("de", "del") and segue[1] in MESES and 1 <= v <= 31:
            mes, j = MESES[segue[1]], j + 2  # "20 de noviembre [de 2006]"
            ano = _numero(palavras, j + 1, idioma) if palavras[j:j + 1] in (["de"], ["del"]) and j + 1 < len(palavras) else None
            ano = ano if ano and 1000 <= ano[0] <= 2100 else None
            tipo, valor, j = "data", f"{int(v)} {_MES_CURTO[idioma][mes - 1]}" + (f" {int(ano[0])}" if ano else ""), j + (1 + ano[1] if ano else 0)
        elif 1000 <= v <= 2100 and v == int(v) and i >= 2 and palavras[i - 2] in MESES and atras in ("de", "del"):
            tipo, valor, ini = "data", f"{_MES_CURTO[idioma][MESES[palavras[i - 2]] - 1]} {int(v)}", achados[i - 2][1]  # "septiembre de 2020"
        elif 1500 <= v <= 2100 and v == int(v) and (atras in _ANTES_DO_ANO or n == 1 and len(achados[i][0]) == 4) \
                and not (v % 100 == 0 and segue[:1] and segue[0] not in CONECTIVOS):
            tipo, valor = "ano", str(int(v))
        fim = achados[j - 1][2]
        # número cortado pelo take ("...Censo dos mil" | "veintitrés..."): o valor daqui está incompleto e não vale como dado
        unidades, liga = _UNIDADES[idioma], _LIGA[idioma]
        parte = lambda w: w in unidades or w in _MIL or w == liga  # noqa: E731
        vizinha = [_plana(t) for t in _TOKEN.findall(depois)[:1]] if j >= len(palavras) and not _PAUSA.search(fala[fim:]) else []
        anterior = [_plana(t) for t in _TOKEN.findall(antes)[-1:]] if i == 0 and not _PAUSA.search(antes.rstrip()[-1:]) else []
        if (vizinha and parte(vizinha[0]) and vizinha[0] not in _UM) or (anterior and parte(anterior[0]) and anterior[0] not in _UM) \
                or palavras[j:] == [liga]:  # "ochocientas treinta y" | "una muertes": acaba no "y", o resto ficou no take seguinte
            tipo = "fracao"
        resto = fala[fim:] + (" " + depois if not re.search(r"[.!?…]", fala[fim:]) else "")
        resto = re.split(r"\s\d", " " + resto.strip())[0]  # o rótulo para antes de outro número ("habitantes en 2011 a 81...")
        rotulo = "" if _PAUSA.match(resto.strip()[:1] or ".") else _comeco(resto, 4)
        if not palavras_de_conteudo(rotulo):
            rotulo = _fim(re.split(r"[.!?…]", f"{antes} {fala[:ini]}")[-1], 5)  # 5: "<nome> pasó por <lugar>" inteiro
            # o que vem ANTES só serve de rótulo se diz de quem é o número: um nome ("<nome>, unos...") ou 2 palavras
            # de conteúdo; "pasa de setecientos cuarenta mil" daria o rótulo "pasa"
            if len(palavras_de_conteudo(rotulo)) < 2 and not re.search(r"[A-ZÁÉÍÓÚÑÂÊÔÃÕÇ]", rotulo):
                rotulo = ""
        depois_dele = [] if _PAUSA.match(resto.strip()[:1] or ".") else palavras_de_conteudo(_comeco(resto, 4))
        duracao = bool(depois_dele) and _plana(depois_dele[0]) in _TEMPO  # "un millón de años", "doce años antes"
        if tipo == "numero" and palavras_de_conteudo(rotulo) and not duracao and (v >= 1000 or v >= CONTAGEM_MIN and depois_dele):
            tipo = "contagem"  # o número com o que ele conta: de 10 para cima, ou o número grande com o sujeito antes
        out.append({"tipo": tipo, "valor": valor, "rotulo": rotulo.strip(), "trecho": fala[ini:fim], "opiniao": opiniao(frase_de(ini))})
        i = max(j, i + 1)
    for m in re.finditer(r"(?<![.!?…¿¡]\s)(?<!^)\b[A-ZÁÉÍÓÚÑÂÊÔÃÕÇ][\wÀ-ÿ]+(?:\s+(?:de|del|la|los|las|do|da|dos|das)\s+[A-ZÁÉÍÓÚÑÂÊÔÃÕÇ][\wÀ-ÿ]+|\s+[A-ZÁÉÍÓÚÑÂÊÔÃÕÇ][\wÀ-ÿ]+)*", fala):
        out.append({"tipo": "nome", "valor": m.group(), "rotulo": "", "trecho": m.group(), "opiniao": opiniao(frase_de(m.start()))})
    return out


def frase_com(texto: str, trecho: str) -> str:
    """A frase do texto em que o trecho aparece (o texto inteiro se não achar)."""
    pos = texto.find(trecho) if trecho else -1
    return next((m.group() for m in re.finditer(r"[^.!?…]+[.!?…]*", texto) if m.start() <= pos < m.end()), texto) if pos >= 0 else texto


def cartao(fala: str, idioma: str = "es", antes: str = "", depois: str = "") -> dict | None:
    """O cartão de dado que a fala sustenta sozinha, ou None. Só quando há UM dado forte (porcentagem, dinheiro, data,
    contagem ou ano), com o rótulo dito ao lado dele, e a frase não é opinião. Com dois dados, pode ser comparação ou
    lista; com fração ("tres cuartas partes") ou número solto, falta contexto: nesses casos quem decide é a direção."""
    achados = [x for x in sinais(fala, idioma, antes, depois) if x["tipo"] != "nome"]
    fortes = [x for x in achados if x["tipo"] in FORTES]
    if len(fortes) != 1 or len(achados) != 1 or fortes[0]["opiniao"] or not palavras_de_conteudo(fortes[0]["rotulo"]):
        return None
    x = fortes[0]
    return {"modelo": "data" if x["tipo"] in ("data", "ano") else "numero", "valor": x["valor"], "rotulo": x["rotulo"],
            "evidencia": x["trecho"], "por_codigo": x["tipo"]}
