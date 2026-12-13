# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Memória do canal.

Cada roteiro terminado deixa o seu ESQUELETO num arquivo por canal (memoria_canal/<canal>.json, fora do git):
tipo de abertura, a frase de abertura, a estrutura (objetivo de cada bloco), os ganchos e as viradas (do plano que o
roteiro já faz, sem pergunta nova à IA) e, depois da direção, os lugares principais (o tema e os itens da lista).
O próximo roteiro do mesmo canal recebe "evite repetir" com os últimos MEMORIA_N, e o CÓDIGO confere o texto pronto:
abertura parecida com uma recente ou do mesmo tipo das 2 últimas, e lugar principal de vídeo recente citado de novo.
Sem canal no projeto (campo "canal"), nada disto roda. Os canais são as notas "Canal <nome>.md" do cofre de notas (pasta Canais).
"""
from __future__ import annotations

import difflib
import re
import time
import unicodedata

from .util import RAIZ, gravar_json, ler_json

PASTA = RAIZ / "memoria_canal"
NOTAS_CANAIS = next(iter(sorted(RAIZ.glob("Obsidian*/Canais"))), RAIZ / "Obsidian" / "Canais")  # o cofre de notas, se houver
MEMORIA_N = 15          # esqueletos que o próximo roteiro recebe (10 a 20, pedido da call)
GUARDA_N = 40           # quantos ficam no arquivo
PARECIDA = 0.6          # abertura com semelhança acima disto a uma das recentes = repetida
LUGAR_CENAS_MIN = 3     # lugar com pelo menos tantas cenas é "principal" naquele vídeo
LUGAR_RECENTES = 10     # lugar principal dos últimos N vídeos não volta como assunto
LUGAR_VEZES = 2         # citado tantas vezes no texto novo = voltou como assunto (uma menção de passagem pode)
LUGAR_JANELA = 1000     # ... se as citações estão perto (até tantos caracteres); soltas pelo texto são de passagem (_voltou)

_VOCE = re.compile(r"\b(você|voce|vocês|tú|tu|usted|ustedes|you|ty|wy)\b|あなた|君|你", re.I)


def canais() -> list[str]:
    """Os canais do cofre ("Canal <nome>.md" → "<nome>") e as ruas do Reinado, se a versão o traz; sem cofre, só as ruas (a Beta)."""
    do_cofre = sorted(f.stem[6:] for f in NOTAS_CANAIS.glob("Canal *.md")) if NOTAS_CANAIS.is_dir() else []
    try:  # a ideia do vídeo nunca quebra por causa do Reinado
        from . import opcionais
        ruas = opcionais.modulo("reinado.ruas")
        extra = ruas.nomes_ativos() if ruas else []
    except Exception:
        extra = []
    vistos = {_slug(n) for n in do_cofre}
    return sorted(set(do_cofre) | {n for n in extra if _slug(n) and _slug(n) not in vistos})


def _slug(canal: str) -> str:
    s = unicodedata.normalize("NFKD", str(canal or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def _arquivo(e: dict):
    s = _slug((e or {}).get("canal"))
    return PASTA / f"{s}.json" if s else None


def esqueletos(e: dict) -> list[dict]:
    arq = _arquivo(e)
    return (ler_json(arq, []) or []) if arq else []


def primeira_frase(texto: str) -> str:
    m = re.search(r"^.+?(?:[.!?…](?=\s|$)|[。！？])", str(texto or "").strip(), re.S)  # japonês: sem espaço depois do 。
    return (m.group() if m else str(texto or "").strip()[:200]).strip()[:300]


def tipo_abertura(frase: str) -> str:
    """Por código: pergunta, número, fala direto com você, ou afirmação."""
    if frase.rstrip().endswith(("?", "？")):
        return "pergunta"
    if re.search(r"\d", frase[:80]):
        return "numero"
    if _VOCE.search(frase):
        return "voce"
    return "afirmacao"


_DE_BLOCO = re.compile(r"\d{2}-[0-9a-f]{8}")  # nome da pasta de um bloco ("06-8f05e106")


def _bloco(p) -> bool:
    """Bloco da produção ao vivo (projeto filho em <vídeo>/blocos/): um pedaço do vídeo, não um vídeo do canal. Até 03/12
    cada bloco entrava na memória como vídeo: 37 dos 40 itens de um canal eram blocos, e a conferência acusava "terceira
    abertura seguida" e lugar repetido contra pedaços do próprio vídeo anterior."""
    return getattr(getattr(getattr(p, "pasta", None), "parent", None), "name", "") == "blocos"


def _videos(p) -> list[dict]:
    """Os outros vídeos do canal. Item de bloco gravado antes de 03/12 continua no arquivo (dado do dono), só não conta."""
    return [x for x in esqueletos(p.entrada) if x.get("projeto") != _nome(p) and not _DE_BLOCO.fullmatch(str(x.get("projeto") or ""))]


def registrar_roteiro(p, texto: str, plano: dict | None) -> None:
    """Fim do roteiro: grava (ou troca, se o projeto já estava lá) o esqueleto deste vídeo no arquivo do canal."""
    arq = _arquivo(p.entrada)
    if not arq or _bloco(p):
        return
    plano, abre = plano or {}, primeira_frase(texto)
    item = {"projeto": _nome(p), "titulo": plano.get("titulo") or p.entrada.get("titulo") or "", "quando": time.strftime("%Y-%m-%d"),
            "abertura": abre, "tipo_abertura": tipo_abertura(abre), "angulo": plano.get("angulo") or "",
            "estrutura": [x.get("objetivo") or "" for x in plano.get("partes") or []],
            "ganchos": [x for x in [plano.get("gancho"), *[y.get("prende") for y in plano.get("partes") or []]] if x],
            "fechamento": plano.get("fechamento") or "", "lugares": []}
    todos = [x for x in esqueletos(p.entrada) if x.get("projeto") != item["projeto"]] + [item]
    # as GUARDA_N vagas são dos vídeos: item antigo de bloco fica no arquivo sem ocupar vaga (senão expulsava vídeo de verdade)
    sai = {id(x) for x in [v for v in todos if not _DE_BLOCO.fullmatch(str(v.get("projeto") or ""))][:-GUARDA_N]}
    PASTA.mkdir(parents=True, exist_ok=True)
    gravar_json(arq, [x for x in todos if id(x) not in sai])


def _sem_acento(s: str) -> str:
    # tira só o acento latino: antes tirava tudo que não era ASCII e o nome japonês virava "", que "estava" em todo título
    s = re.sub("[̀-ͯ]", "", unicodedata.normalize("NFKD", str(s or "")))
    return unicodedata.normalize("NFC", s).lower()


def tema_do_canal(ant: list[dict], titulo: str) -> set[str]:
    """Os lugares do título de TODOS os vídeos guardados (2 ou mais) e do novo: o tema do canal, não
    lugar repetido (ex.: "volta a <província>" num canal que é inteiro sobre ela)."""
    titulos = [_sem_acento(x.get("titulo")) for x in ant] + [_sem_acento(titulo)]
    if len(ant) < 2:
        return set()
    tema = {l for x in ant for l in x.get("lugares") or [] if _sem_acento(l) and all(_sem_acento(l) in t for t in titulos)}
    # a cidade com o nome do estado do canal (a capital, no canal da província) é ponto de comparação do tema (caso real)
    # shortcut: só o sufixo japonês/chinês (県府都道市町村区); outro idioma, se aparecer o caso, entra aqui
    raiz = lambda l: re.sub("[県府都道市町村区省]$", "", l)  # noqa: E731
    raizes = {raiz(t) for t in tema if raiz(t) != t}
    return tema | {l for x in ant for l in x.get("lugares") or [] if raiz(l) != l and raiz(l) in raizes}


def _vezes(texto: str, lugar: str) -> int:
    return len(_posicoes(texto, lugar))


def _voltou(texto: str, lugar: str) -> bool:
    """Voltou como assunto: LUGAR_VEZES citações perto uma da outra (LUGAR_JANELA caracteres) ou LUGAR_VEZES + 1 no texto.
    Duas citações soltas em partes diferentes são de passagem: "aluguel em <lugar A>" no item do lugar B e "o trem vai até
    <lugar C>" no do D não são voltar a esses lugares (caso real, 18/11)."""
    pos = _posicoes(texto, lugar)
    perto = any(b - a <= LUGAR_JANELA for a, b in zip(pos, pos[LUGAR_VEZES - 1:]))
    return len(pos) > LUGAR_VEZES or (len(pos) >= LUGAR_VEZES and perto)


def _posicoes(texto: str, lugar: str) -> list[int]:
    """Onde o lugar aparece como lugar. No meio da frase, depois de palavra com maiúscula, é nome de outra
    coisa e não conta: "Radio <lugar>" é a fonte, não a volta ao lugar (caso real, 18/11)."""
    n = []
    for m in re.finditer(re.escape(lugar), texto, re.I):
        # palavra que continua com 3 letras ou mais é outra palavra: "condado de <lugar>" (adjetivo) é o condado, não a cidade
        # <lugar>; a declinação curta (terminação de 1 ou 2 letras) conta (caso real, 18/11). Japonês/chinês não separam palavras.
        if not re.search(r"[⺀-￯]", lugar) and re.match(r"[^\W\d_]{3}", texto[m.end():]):
            continue
        w = re.search(r"([^\W\d_]+)\s+$", texto[max(0, m.start() - 40):m.start()])
        antes = texto[:max(0, m.start() - len(w.group(0)))].rstrip() if w else ""
        if not (w and w.group(1)[:1].isupper() and antes and not antes.endswith((".", "!", "?", "…", ":"))):
            n.append(m.start())
    return n


def principais(conta: dict[str, int], plano: dict | None, titulo: str) -> list[str]:
    """Os lugares PRINCIPAIS do vídeo: o tema (no título) e os itens da lista (o nome no cabeçalho de cada parte do plano,
    antes dos dois-pontos: "Nº10 <lugar>: ..."). Lugar só citado (a capital como base de comparação) não entra, por mais
    cenas que tenha: a capital teve 15 cenas num vídeo e o seguinte levou CANAL_REPETIDO falso (17/11). Sem plano (texto
    próprio) ou sem lugar nos cabeçalhos além do tema ("Números 10 e 9": em 03/12 só o tema entrou e um lugar com
    12 cenas ficou fora da memória), entram também os lugares com LUGAR_CENAS_MIN cenas."""
    cabecas = _sem_acento(" | ".join(str(x.get("objetivo") or "").split(":")[0] for x in (plano or {}).get("partes") or []))
    tema = _sem_acento(titulo)
    achados = [l for l in conta if _sem_acento(l) in tema or _sem_acento(l) in cabecas]
    # o plano não nomeia os itens. Basta UM item nomeado para valer o plano: com dois, a capital (só citada, 15 cenas)
    # voltava a entrar quando as cenas pegavam um item só da lista (prova em dois vídeos)
    if not any(_sem_acento(l) in cabecas and _sem_acento(l) not in tema for l in conta):
        achados += [l for l, n in conta.items() if n >= LUGAR_CENAS_MIN and l not in achados]
    return sorted(achados)


def registrar_lugares(p, cenas: list[dict]) -> None:
    """Fim da direção (ou da junção dos blocos): os lugares principais (com cenas de verdade) entram no esqueleto deste vídeo."""
    arq = _arquivo(p.entrada)
    if not arq or _bloco(p):
        return
    conta: dict[str, int] = {}
    for c in cenas:
        if c.get("lugar"):
            conta[c["lugar"]] = conta.get(c["lugar"], 0) + 1
    pasta = getattr(p, "pasta", None)
    plano = ler_json(pasta / "roteiro" / "plano.json", None) if pasta else None
    todos = esqueletos(p.entrada)
    for x in todos:
        if x.get("projeto") == _nome(p):
            x["lugares"] = principais(conta, plano, x.get("titulo") or p.entrada.get("titulo") or "")
            gravar_json(arq, todos)
            return


def _nome(p) -> str:
    return str(getattr(getattr(p, "pasta", None), "name", "") or "")


def evitar(p) -> str:
    """O bloco "evite repetir" do pedido do plano (vazio sem canal ou sem histórico)."""
    ant = _videos(p)[-MEMORIA_N:]
    if not ant:
        return ""
    linhas = [f"- {x['titulo']}: abertura ({x['tipo_abertura']}) “{x['abertura'][:140]}”; estrutura: {' › '.join(x['estrutura'])[:260]}"
              + (f"; lugares: {', '.join(x['lugares'])}" if x.get("lugares") else "") for x in ant]
    tema = tema_do_canal(ant, p.entrada.get("titulo") or "")
    lugares = sorted({l for x in ant[-LUGAR_RECENTES:] for l in x.get("lugares") or []} - tema)
    return ("\n\nMEMÓRIA DO CANAL (os últimos vídeos deste canal). EVITE REPETIR: abra de um jeito diferente (outro tipo de "
            "abertura e outra frase), varie a estrutura e não volte aos lugares principais destes vídeos como assunto"
            + (f" ({', '.join(lugares)})" if lugares else "") + ":\n" + "\n".join(linhas))


def conferir(p, texto: str) -> list[str]:
    """Conferência por CÓDIGO do roteiro pronto. Devolve os motivos de reprovação (vazio = passou)."""
    ant = _videos(p)
    if not ant:
        return []
    motivos, abre = [], primeira_frase(texto)
    norm = lambda s: re.sub(r"\W+", " ", s.lower()).strip()
    for x in ant[-MEMORIA_N:]:
        if difflib.SequenceMatcher(None, norm(abre), norm(x["abertura"])).ratio() > PARECIDA:
            motivos.append(f"abertura parecida com a de “{x['titulo']}”: “{x['abertura'][:100]}”")
            break
    tipo = tipo_abertura(abre)
    if len(ant) >= 2 and all(x["tipo_abertura"] == tipo for x in ant[-2:]):
        motivos.append(f"terceira abertura seguida do tipo “{tipo}” no canal")
    tema = tema_do_canal(ant, p.entrada.get("titulo") or "")
    for x in ant[-LUGAR_RECENTES:]:
        voltou = [l for l in x.get("lugares") or [] if _voltou(texto, l) and l not in tema]
        if voltou:
            motivos.append(f"volta a {', '.join(voltou)}, assunto de “{x['titulo']}”")
    return motivos
