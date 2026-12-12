# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Números por extenso, só para COMPARAR o roteiro com o que o Whisper ouviu (nunca muda o texto que vai para a voz).

O roteiro escreve os números por extenso ("siete mil setecientas quince") e a transcrição devolve algarismos ("7.715").
Sem igualar os dois lados, a revisão da voz dava alarme falso e refazia bloco bom, e a etapa de tempos marcava as
palavras do número como estimadas (num vídeo longo: 6 blocos marcados e 15% das palavras, 93% delas em número).
"""
from __future__ import annotations

import re

IDIOMAS = {"pt": "pt_BR", "es": "es", "en": "en", "fr": "fr", "it": "it", "de": "de", "pl": "pl", "ja": "ja"}  # os do num2words que o MOTOR MORPH narra
POR_CENTO = {"pt": "por cento", "es": "por ciento", "en": "percent", "fr": "pour cent", "it": "per cento", "de": "prozent",
             "pl": "procent", "ja": "パーセント"}
VIRGULA = {"pt": "vírgula", "es": "coma", "en": "point", "fr": "virgule", "it": "virgola", "de": "komma", "pl": "przecinek", "ja": "点"}
MOEDAS = {"$": {"pt": "dólares", "es": "dólares", "en": "dollars"}, "R$": {"pt": "reais", "es": "reales", "en": "reais"},
          "€": {"pt": "euros", "es": "euros", "en": "euros"}}
MOEDAS["US$"] = MOEDAS["$"]
_NUMERO = re.compile(r"^\W*?(US\$|R\$|\$|€)?(\d[\d.,]*)(%?)\W*$")
# formas do mesmo número que o roteiro e o num2words escrevem diferente (feminino, forma curta): valem como iguais
_CANON = {"es": [(re.compile(r"cientas$"), "cientos"), (re.compile(r"^quinientas$"), "quinientos"), (re.compile(r"^(veinti)?(una|un)$"), r"\1uno")],
          "pt": [(re.compile(r"entas$"), "entos"), (re.compile(r"^uma$"), "um"), (re.compile(r"^duas$"), "dois")],
          "de": [(re.compile(r"^(eins|eine|einen|einem|einer|eines)$"), "ein"), (re.compile(r"^millionen$"), "million"),
                 (re.compile(r"^milliarden$"), "milliarde")]}
# polonês (caso real, 17/11: 20% das palavras com tempo estimado): o número muda de caso ("trzech", "pięciu", "tysięcy") e
# o ano é ordinal ("w dwa tysiące dwudziestym czwartym" = "2024"); todas as formas viram a forma base (já sem acento)
_UNIDADE_PL = {"jeden": r"jeden|jedna|jedno|jednego|jednej|jednemu|jednym|jednych|pierwsz\w*", "dwa": r"dwa|dwie|dwoch|dwom|dwoma|dwu|drug\w*",
               "trzy": r"trzy|trzech|trzem|trzema|trzec\w*", "cztery": r"cztery|czterech|czterem|czterema|czwart\w*",
               "piec": r"piec|pieciu|piecioma|piat\w*", "szesc": r"szesc|szesciu|szesciom|szost\w*", "siedem": r"siedem|siedmiu|siedmioma|siodm\w*",
               "osiem": r"osiem|osmiu|osmioma|osm\w*", "dziewiec": r"dziewiec|dziewieciu|dziewiat\w*", "dziesiec": r"dziesiec|dziesieciu|dziesiat\w*"}
_BASE_SETKI = {"piec": "piec", "pieciu": "piec", "szesc": "szesc", "szesciu": "szesc", "siedem": "siedem", "siedmiu": "siedem",
               "osiem": "osiem", "osmiu": "osiem", "dziewiec": "dziewiec", "dziewieciu": "dziewiec"}
_CANON["pl"] = [(re.compile(rf"^(?:{v})$"), k) for k, v in _UNIDADE_PL.items()] + [
    (re.compile(r"^(jede|dwa|dwu|trzy|czter|piet|szes|siedem|osiem|dziewiet)na(scie|stu|st\w*)$"),
     lambda m: ("dwa" if m.group(1) == "dwu" else m.group(1)) + "nascie"),
    (re.compile(r"^(?:dwadziescia|dwudziest\w*)$"), "dwadziescia"), (re.compile(r"^(trzy|czter)dziest\w*$"), r"\1dziesci"),
    (re.compile(r"^(piec|szesc|siedem|osiem|dziewiec)dziesi(?:at|eciu|at\w*)$"), r"\1dziesiat"),
    (re.compile(r"^(?:sto|stu|setn\w*)$"), "sto"), (re.compile(r"^(?:dwiescie|dwustu|dwusetn\w*)$"), "dwiescie"),
    (re.compile(r"^(trzy|cztery)(?:sta|stu|setn\w*)$"), r"\1sta"),
    (re.compile(r"^(piec|pieciu|szesc|szesciu|siedem|siedmiu|osiem|osmiu|dziewiec|dziewieciu)set(?:n\w*)?$"),
     lambda m: _BASE_SETKI[m.group(1)] + "set"),
    (re.compile(r"^(?:tysi\w*|tys)$"), "tysiac"), (re.compile(r"^(?:milion(?:a|y|ow|ie|em|ach|ami)?|mln)$"), "milion"),
    (re.compile(r"^(?:miliard(?:a|y|ow|ie|em|ach|ami)?|mld)$"), "miliard"), (re.compile(r"^procent\w*$"), "procent"),
    (re.compile(r"^(?:zł|złot\w*|zlot\w*)$"), "zł"), (re.compile(r"^zot(?:y|ych|e|ego|ym|ymi)$"), "z"),  # "zł" sem o ł (tempos) vira "z"
    (re.compile(r"^nr$"), "numer")]


def expandir(token: str, idioma: str) -> list[str]:
    """As palavras de um token com algarismos: "7.715" -> siete mil setecientos quince; "9,8%" -> nueve coma ocho por
    ciento; "$35,000" -> treinta y cinco mil dólares. Token sem algarismo, misto ("14h30") ou de idioma sem dicionário
    volta como veio."""
    i = (idioma or "")[:2].lower()
    juntos = re.split(r"(?<=\d)[-–—/](?=\d)", token)  # "2023-2014": o Whisper às vezes liga dois números
    if len(juntos) > 1:
        return [x for parte in juntos for x in expandir(parte, idioma)]
    m = _NUMERO.match(token)
    if not m or i not in IDIOMAS:
        return [token]
    moeda, num, pct = m.group(1), m.group(2).rstrip(".,"), m.group(3)
    try:
        from num2words import num2words
        por = lambda n: num2words(int(n), lang=IDIOMAS[i])  # noqa: E731
        if re.fullmatch(r"\d{1,3}([.,]\d{3})+", num):        # 7.715 e 35,000: separador de milhar (o Whisper usa os dois)
            palavras = por(re.sub(r"[.,]", "", num))
        elif d := re.fullmatch(r"(\d+)[.,](\d{1,2})", num):  # 9,8 e 19.5: decimal
            meio = i == "pl" and d.group(2) == "5"  # "2,5" o roteiro polonês escreve "dwa i pół"
            palavras = f"{por(d.group(1))} i pół" if meio else f"{por(d.group(1))} {VIRGULA[i]} {por(d.group(2))}"
        elif num.isdigit():
            palavras = por(num)
        else:
            return [token]
    except Exception:  # sem o num2words ou número que ele não escreve: compara como veio
        return [token]
    resto = f"{POR_CENTO[i] if pct else ''} {MOEDAS[moeda].get(i, '') if moeda else ''}"
    return f"{palavras} {resto}".replace(",", " ").replace("-", " ").split()


def trocar_algarismos(texto: str, idioma: str) -> str:
    """Japonês (escrito sem espaço): o algarismo vem colado na palavra ("2023年に"), então troca dentro do texto. O roteiro
    escreve "七千七百十五" ou "7,715" e o Whisper devolve um ou outro: os dois lados viram o mesmo número em kanji."""
    return re.sub(r"\d+(?:[.,]\d+)*%?", lambda m: "".join(expandir(m.group(0), idioma)), texto)


def canonico(palavra: str, idioma: str) -> str:
    """A palavra (já em minúsculas e sem acento) na forma única de comparação: "setecientas" e "setecientos", "una" e
    "uno" são o mesmo número. Vale para os dois lados da comparação, então o que não é número não muda o resultado."""
    for padrao, troca in _CANON.get((idioma or "")[:2].lower(), ()):
        palavra = padrao.sub(troca, palavra)
    return palavra


# ---- Leitor de valores: o número que a fala diz (por extenso ou em algarismos) e o que a tela mostra, comparados pelo valor.
# Caso real (18/11): a tela mostrou "32" de "trzysta | trzydzieści dwie" (o número partido entre duas cenas) e, em outro
# vídeo, "2 000 000" de "prawie dwa miliony" (1,91 milhão na fonte).
# shortcut: alemão e italiano escrevem o número numa palavra só ("dreihundertzweiunddreißig"): ali só o algarismo é lido.
_LIGA_NUM = frozenset("e y and et".split())
_PLURAIS = {"millones": 10 ** 6, "milhoes": 10 ** 6, "millions": 10 ** 6, "bilhoes": 10 ** 9, "milliards": 10 ** 9, "cents": 100,
            "vingts": 20, "cento": 100, "ciento": 100, "hundred": 100, "thousand": 1000, "million": 10 ** 6, "millon": 10 ** 6,
            "milhao": 10 ** 6}
_DECIMAL = frozenset(("przecinek", "virgula", "coma", "point", "virgule"))
APROX = frozenset("prawie okolo niemal blisko ok quase cerca aproximadamente uns umas casi unos unas almost about nearly around "
                  "roughly presque environ".split())
_APROX_TELA = re.compile(r"[~≈]|\b(ok|około|prawie|ca|cerca|quase|casi|aprox)\b\.?|約|およそ|ほぼ|近く", re.I)
_VOCAB: dict[str, dict[str, int]] = {}
_CENTESIMOS = re.compile(r"\s*(?:grosz|centavo|c[ée]ntimo)", re.I)  # a parte decimal da moeda dita por extenso


def _norm(w: str) -> str:
    import unicodedata
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", w.lower()).encode("ascii", "ignore").decode())


def _vocab(i: str) -> dict[str, int]:
    """Palavra (canônica) -> valor, tirada do próprio num2words: 'trzysta' 300, 'trzydziesci' 30, 'tysiac' 1000."""
    if i not in _VOCAB:
        v = dict(_PLURAIS)
        base = [*range(0, 20), *range(20, 100, 10), *range(100, 1000, 100), 1000, 10 ** 6, 10 ** 9]
        for n in base:
            ws = [canonico(_norm(w), i) for w in expandir(str(n), i)]
            ws = [w for w in ws if w and w not in _LIGA_NUM]
            if len(ws) == 1 and not ws[0].isdigit():
                v.setdefault(ws[0], n)
            elif len(ws) == 2 and n in (100, 1000, 10 ** 6, 10 ** 9):  # "one hundred", "un millón": a 2ª palavra é o multiplicador
                v.setdefault(ws[1], n)
        _VOCAB[i] = v
    return _VOCAB[i]


def _digitos(t: str) -> float | None:
    t = t.strip()
    if re.fullmatch(r"\d{1,3}([\s.,]\d{3})+", t):  # 1 910 000, 7.715, 25,622: separador de milhar
        return float(re.sub(r"\D", "", t))
    if m := re.fullmatch(r"(\d{1,3}(?:[\s.]\d{3})+),(\d+)", t):  # 4 480,74: milhar e vírgula decimal (antes lia 0)
        return float(re.sub(r"\D", "", m[1]) + "." + m[2])
    try:
        return float(t.replace(",", "."))
    except ValueError:
        return None


def _valores_ja(texto: str) -> list[tuple[float, bool, int, int]]:
    out = []
    for m in re.finditer(r"\d[\d,]*(?:\.\d+)?(?:[万億]\d[\d,]*(?:\.\d+)?)*[万億]?", texto):
        total, num = 0.0, ""
        for ch in m.group() + " ":
            if ch.isdigit() or ch in ".,":
                num += ch
            else:
                n = _digitos(num) or 0.0
                total += n * {"億": 1e8, "万": 1e4}.get(ch, 1)
                num = ""
        antes = texto[max(0, m.start() - 3):m.start()]
        out.append((total, bool(re.search("約|およそ|ほぼ", antes)) or texto[m.end():m.end() + 2] in ("近く", "以上"), m.start(), m.end()))
    return out


def valores(texto: str, idioma: str) -> list[tuple[float, bool, int, int]]:
    """Os números de um texto, na ordem: (valor, aproximado?, início, fim no texto). Lê algarismo ("1 910 000", "8,8 mln",
    "88万1470") e número por extenso ("trzysta trzydzieści dwie", "dwa tysiące trzynastym"). `aproximado` = a fala diz
    "prawie", "quase", "cerca de", "約" logo antes."""
    i = (idioma or "")[:2].lower()
    if i in ("ja", "zh"):
        return _valores_ja(texto)
    voc = _vocab(i) if i in IDIOMAS else {}
    toks = [(m.group(), m.start(), m.end()) for m in
            re.finditer(r"\d{1,3}(?:[\s.]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?|[^\W\d_]+", texto)]
    pal = [canonico(_norm(t), i) if not t[:1].isdigit() else t for t, _, _ in toks]
    out, k = [], 0
    while k < len(toks):
        ini, w = k, pal[k]
        if w[:1].isdigit():
            v = _digitos(w) or 0.0
            k += 1
            if k < len(toks) and voc.get(pal[k], 0) >= 1000 or k < len(toks) and pal[k] in ("mln", "tys", "mld", "mil"):
                v *= {"mln": 1e6, "tys": 1e3, "mld": 1e9, "mil": 1e3}.get(pal[k]) or voc[pal[k]]
                k += 1
        elif w in voc and not (w in ("uno", "um", "un", "jeden", "one") and k + 1 < len(toks) and pal[k + 1] not in voc):
            total, cur, ultimo, mult = 0, 0, 10 ** 12, 10 ** 12
            while k < len(toks):
                w = pal[k]
                n = voc.get(w)
                if k > ini and re.search(r"[.,;:!?…]", texto[toks[k - 1][2]:toks[k][1]]):
                    break  # a pausa escrita separa dois números ("pięćset tysięcy. Czterdzieści trzy lata")
                if n is None:
                    if w in _LIGA_NUM and k > ini and k + 1 < len(toks) and pal[k + 1] in voc:
                        k += 1
                        continue
                    break
                if n >= 1000:
                    if n >= mult:
                        break  # "milion ... milion": outro número
                    total, cur, mult, ultimo = total + max(cur, 1) * n, 0, n, n
                elif n == 100 and 0 < cur < 10:
                    cur, ultimo = cur * 100, 100  # "three hundred", "trois cent"
                elif n < ultimo and not (10 <= ultimo < 20):
                    cur, ultimo = cur + n, n
                else:
                    break  # "osiemdziesiąt sześć | trzysta": o número acabou e começa outro
                k += 1
            v = float(total + cur)
            if k + 1 < len(toks) and pal[k] in _DECIMAL and pal[k + 1] in voc:  # "osiem przecinek osiem"
                d = voc[pal[k + 1]]
                v, k = v + d / (10 if d < 10 else 100), k + 2
            elif k + 1 < len(toks) and pal[k] == "i" and pal[k + 1] == "pol":  # "dwa i pół"
                v, k = v + 0.5, k + 2
        else:
            k += 1
            continue
        antes = pal[max(0, ini - 2):ini]
        x = (v, any(a in APROX for a in antes), toks[ini][1], toks[k - 1][2])
        # "cztery tysiące czterysta osiemdziesiąt złotych siedemdziesiąt cztery grosze" é um número só: 4480,74 (caso real)
        if (out and x[0] < 100 and x[0] == int(x[0]) and out[-1][0] == int(out[-1][0]) and _CENTESIMOS.match(texto, x[3])
                and re.fullmatch(r"\s*[^\W\d_]+\s+(?:(?:i|e|y|con|and)\s+)?", texto[out[-1][3]:x[2]])):
            v0, a0, i0, _ = out.pop()
            x = (v0 + x[0] / 100, a0, i0, x[3])
        out.append(x)
    return out


def aproximado_na_tela(texto: str) -> bool:
    return bool(_APROX_TELA.search(str(texto or "")))


# a unidade dita logo depois do número: "1995年" e "2000本", "204 osoby" e "200 lat" são números de coisas diferentes
_UNIDADES = {"%": "%", "procent": "%", "por": "%", "percent": "%", "pour": "%", "km": "km", "kilometr": "km", "kilometro": "km",
             "quilometro": "km", "m": "m", "metr": "m", "metro": "m", "zl": "zl", "zlot": "zl", "zot": "zl", "lat": "ano", "lata": "ano", "rok": "ano",
             "ano": "ano", "anos": "ano", "years": "ano", "year": "ano", "ans": "ano", "min": "min", "minut": "min", "ha": "ha",
             "hektar": "ha", "hectar": "ha", "t": "t", "ton": "t", "dolar": "$", "euro": "€", "h": "h", "godzin": "h", "hora": "h"}


def unidade(texto: str, fim: int, idioma: str) -> str:
    resto = texto[fim:fim + 24].lstrip()
    if (idioma or "")[:2] in ("ja", "zh"):
        return resto[:1] if resto[:1] and not re.match(r"[、。！？!?,.\s「」（）]", resto[:1]) else ""
    m = re.match(r"%|[^\W\d_]+", resto)
    w = _norm(m.group().replace("ł", "l").replace("Ł", "L")) if m else ""  # o "ł" não tem acento a tirar: "zł" virava "z"
    return next((u for k, u in _UNIDADES.items() if w == k or len(k) >= 3 and w.startswith(k)), "")


def estilo_ja(texto: str) -> str:
    """Um estilo só de número na tela em japonês (caso real, 18/11: "25,622人" ao lado de "88万1470人"): o de 万/億, sem
    vírgula de milhar ("25,622人" -> "2万5622人", "4,209人" -> "4209人"). Ano e número pequeno sem vírgula ficam como estão."""
    def um(m):
        v = int(m.group(1).replace(",", ""))
        if v < 10000:
            return str(v)
        oku, man, resto = v // 10 ** 8, v // 10 ** 4 % 10 ** 4, v % 10 ** 4
        return (f"{oku}億" if oku else "") + (f"{man}万" if man else "") + (str(resto) if resto else "")
    # só o inteiro: "1.5万" e "4.7%" (decimal) ficam; o número já seguido de 万/億 também
    return re.sub(r"(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d{5,})(?![\d.,万億])", um, str(texto or ""))


# ---- Número na TELA em algarismo (teste da Beta 2, 22/11: 39 de 176 legendas por extenso, nenhuma em algarismo). O
# roteiro continua por extenso para a VOZ; só a legenda e os textos de tela trocam: "dois mil e vinte e cinco" -> 2025,
# "cinquenta e um anos" -> 51 anos, "seis mil" -> 6 mil, "mil e setecentos pesos" -> 1.700 pesos.
# shortcut: só português; espanhol e os outros entram quando a legenda deles pedir (o leitor `valores` já lê todos).
_CONTAVEL = re.compile(r"\s+(pesos|reais|d[óo]lares|euros|libras|ienes|pessoas|habitantes|moradores|fam[íi]lias|casas|"
                       r"mortos|v[íi]timas|soldados|metros|quil[ôo]metros|km|toneladas|litros|hectares)\b", re.I)


def _na_tela(v: float, depois: str) -> str:
    if v != int(v):
        return f"{v:g}".replace(".", ",")
    v = int(v)
    for escala, um, varios in ((10 ** 9, "bilhão", "bilhões"), (10 ** 6, "milhão", "milhões")):
        if v >= escala and v % (escala // 10) == 0:
            n = v / escala
            return f"{n:g}".replace(".", ",") + f" {um if n < 2 else varios}"
    if 1000 <= v <= 2100 and not _CONTAVEL.match(depois):
        return str(v)  # ano: 1904, 2025
    if 1000 <= v < 10 ** 6 and v % 1000 == 0:
        return f"{v // 1000} mil"
    return f"{v:,}".replace(",", ".")


def _trocas(texto: str, idioma: str) -> list[tuple[int, int, str]]:
    """(início, fim, como fica na tela) de cada número por extenso do texto. De 0 a 9 (inteiro) fica por extenso ("dois irmãos")."""
    if (idioma or "pt")[:2].lower() != "pt":
        return []
    return [(a, b, _na_tela(v, texto[b:])) for v, _, a, b in valores(texto, "pt")
            if not texto[a:a + 1].isdigit() and (v >= 10 or v != int(v)) and _norm(texto[a:b]) != "cento"]


def algarismos(texto: str, idioma: str = "pt") -> str:
    """O texto de tela com os números em algarismo. A voz nunca recebe este texto."""
    for a, b, novo in reversed(_trocas(texto, idioma)):
        texto = texto[:a] + novo + texto[b:]
    return re.sub(r"(\d) por cento\b", r"\1%", texto)


def algarismos_palavras(pal: list[dict], idioma: str = "pt") -> list[dict]:
    """As palavras da legenda (com tempo) com os números em algarismo: as palavras do número viram uma só, do início da
    primeira ao fim da última ("dois mil e vinte e cinco," -> "2025,")."""
    import bisect
    pos, texto = [], ""
    for w in pal:
        pos.append(len(texto))
        texto += w["t"] + " "
    out, k = [], 0
    for a, b, novo in _trocas(texto, idioma):
        i, j = bisect.bisect_right(pos, a) - 1, bisect.bisect_right(pos, b - 1) - 1
        out += pal[k:i]
        out.append({**pal[i], "t": texto[pos[i]:a] + novo + texto[b:pos[j] + len(pal[j]["t"])], "fim": pal[j]["fim"]})
        k = j + 1
    out += pal[k:]
    for i in range(len(out) - 2, 0, -1):  # "3,5 por cento" -> "3,5%"
        if out[i]["t"].lower() == "por" and re.search(r"\d$", out[i - 1]["t"]) and (m := re.match(r"cento\b", out[i + 1]["t"], re.I)):
            out[i - 1:i + 2] = [{**out[i - 1], "t": out[i - 1]["t"] + "%" + out[i + 1]["t"][m.end():], "fim": out[i + 1]["fim"]}]
    return out
