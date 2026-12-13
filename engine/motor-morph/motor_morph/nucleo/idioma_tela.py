# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Texto de tela no idioma do vídeo (161 rótulos em português num vídeo em outro idioma e
350 em outro, corrigidos à mão).

- `codigo(entrada)`: o idioma do projeto em código curto (pt, es, en, pl, ja; "xx" para os outros).
- `fixo(chave, cod, ...)`: os poucos textos que o próprio código escreve na tela ("Número 7" do cartão de lista).
- `conferir(p, cenas, sobre)`: a trava antes do render. Acha português nos campos que vão para a tela num projeto que
  não é em português, pede à IA só a tradução desses textos (um lote) e confere de novo; o que sobrar vira aviso visível.
"""
from __future__ import annotations

import re
import unicodedata
from pathlib import Path

from .util import log

NOMES = {"pt": "português do Brasil", "es": "espanhol", "en": "inglês", "pl": "polonês", "ja": "japonês", "zh": "chinês",
         "ko": "coreano", "fr": "francês"}
# campos do motion que aparecem na tela; descricao e funcao ficam em português (não vão para a tela)
CAMPOS_TELA = ("texto", "rotulo", "rotulo_b", "valor", "valor_b", "autor", "titulo", "itens")

FIXOS = {  # textos que o código escreve na tela; outro idioma usa o inglês
    "Número {}": {"pt": "Número {}", "es": "Número {}", "en": "Number {}", "pl": "Numer {}", "ja": "No.{}", "fr": "Numéro {}"},
    # vídeos lado a lado do Mímico e do recorte (comparação com o original)
    "ORIGINAL": {"pt": "ORIGINAL", "es": "ORIGINAL", "en": "ORIGINAL", "pl": "ORYGINAŁ", "ja": "オリジナル", "fr": "ORIGINAL"},
    "MOTOR MORPH · MÍMICA": {"pt": "MOTOR MORPH · MÍMICA", "es": "MOTOR MORPH · MÍMICA", "en": "MOTOR MORPH · MIMIC", "pl": "MOTOR MORPH · MIMIKA",
                         "ja": "MOTOR MORPH · ミミック", "fr": "MOTOR MORPH · MIMIQUE"},
    "COPIADO NO MOTOR MORPH": {"pt": "COPIADO NO MOTOR MORPH", "es": "COPIADO EN MOTOR MORPH", "en": "COPIED IN MOTOR MORPH",
                           "pl": "SKOPIOWANE W PANDORZE", "ja": "MOTOR_MORPHで再現", "fr": "COPIÉ DANS MOTOR MORPH"},
    "EDITADO NO MOTOR MORPH": {"pt": "EDITADO NO MOTOR MORPH", "es": "EDITADO EN MOTOR MORPH", "en": "EDITED IN MOTOR MORPH",
                           "pl": "EDYTOWANE W PANDORZE", "ja": "MOTOR_MORPHで編集", "fr": "MONTÉ DANS MOTOR MORPH"},
}


_COMECOS = (("pt", ("pt", "port")), ("es", ("es", "esp")), ("en", ("en", "ing")), ("pl", ("pl", "pol")),
            ("ja", ("ja", "jap")), ("zh", ("zh", "chin")), ("ko", ("ko", "core", "kor")),
            ("fr", ("fr", "fra", "franc")))
_ESCRITA = (("ja", ("日本",)), ("zh", ("中文", "汉语", "漢語", "普通话", "國語")), ("ko", ("한국",)))


IDIOMA_PADRAO = "Português (Brasil)"  # o que o projeto novo traz quando ninguém escolhe (web._novo)


def foi_escolhido(entrada: dict | None) -> bool:
    """O idioma do projeto foi escolhido pelo usuário (decisão de 15/11: o escolhido vence; o padrão perde para o áudio).
    Projeto antigo sem a marca: escolhido se não é o padrão."""
    e = entrada or {}
    if "idioma_escolhido" in e:
        return bool(e["idioma_escolhido"])
    return str(e.get("idioma") or "").strip().lower() not in ("", IDIOMA_PADRAO.lower())


def _como(bruto) -> str | None:
    b = str(bruto or "").strip()
    cod = next((c for c, escritas in _ESCRITA if b.startswith(escritas)), None)
    if cod:
        return cod
    t = unicodedata.normalize("NFKD", b).encode("ascii", "ignore").decode().strip().lower()
    if not t or t == "auto":
        return None
    return next((c for c, comecos in _COMECOS if t.startswith(comecos)), "xx")


def codigo(entrada: dict | None, pasta=None) -> str:
    """A fonte única do idioma da tela (regra: todo texto do vídeo sai no idioma falado no áudio).
    Ordem: o idioma ESCOLHIDO no projeto ('Polski (język polski)' → 'pl'), o da voz (voz_cfg.idioma), o que o Whisper
    ouviu no áudio (tempos/ ou fonte/whisper.json, campo 'idioma') e só então o idioma padrão do projeto. Sem nada:
    português. Outro idioma: 'xx'."""
    e = entrada or {}
    ouvido = None
    if pasta:
        from .util import ler_json
        ouvido = next((x for sub in ("tempos", "fonte") if (x := (ler_json(Path(pasta) / sub / "whisper.json", {}) or {}).get("idioma"))), None)
    escolhido = e.get("idioma") if foi_escolhido(e) else None
    for bruto in (escolhido, (e.get("voz_cfg") or {}).get("idioma"), ouvido, e.get("idioma")):
        cod = _como(bruto)
        if cod:
            return cod
    return "pt"


def do_projeto(p) -> str:
    """codigo() para um Projeto (ou qualquer coisa com .entrada e .pasta)."""
    e, pasta = getattr(p, "entrada", None), getattr(p, "pasta", None)
    return codigo(e if isinstance(e, dict) else None, pasta if isinstance(pasta, (str, Path)) else None)


def do_caminho(caminho) -> str:
    """codigo() do projeto dono de um arquivo ou pasta de trabalho (<projeto>/render/html/..., <projeto>/midia/007/...)."""
    from .util import ler_json
    for pasta in [Path(caminho).resolve(), *list(Path(caminho).resolve().parents)[:5]]:
        if (pasta / "projeto.json").exists():
            return codigo((ler_json(pasta / "projeto.json", {}) or {}).get("entrada"), pasta)
    return "pt"


def fonte(cod: str) -> str | None:
    """A letra que tem os caracteres do idioma: japonês, chinês e coreano precisam de uma fonte CJK (Noto Sans SC, OFL,
    em cache/fontes_reserva/cjk.ttf, a mesma da reserva do motor HTML). None: o idioma serve com a letra do estilo."""
    if cod not in ("ja", "zh", "ko"):
        return None
    from .util import RAIZ
    for f in (RAIZ / "cache" / "fontes_reserva" / "cjk.ttf", Path("C:/Windows/Fonts/YuGothB.ttc")):
        if f.is_file():
            return str(f)
    return None


def fonte_capa(cod: str) -> str | None:
    """Letra da miniatura: a capa pede letra PESADA (15/11: a Noto fina sumia no contorno); CJK usa Yu Gothic Bold."""
    if cod not in ("ja", "zh", "ko"):
        return None
    pesada = Path("C:/Windows/Fonts/YuGothB.ttc")
    return str(pesada) if pesada.is_file() else fonte(cod)


def nome(entrada: dict | None) -> str:
    cod = codigo(entrada)
    return NOMES.get(cod) or str((entrada or {}).get("idioma") or "o idioma do roteiro")


def fixo(chave: str, cod: str, *args) -> str:
    t = FIXOS[chave]
    return (t.get(cod) or t["en"]).format(*args)


# Português que não é de outra língua do MOTOR MORPH: til e cedilha, e palavras curtas muito comuns que não existem em
# espanhol, inglês ou polonês (nada de "do", "da", "de": aparecem em polonês e espanhol, "do domu").
_LETRAS = re.compile(r"[ãõçÃÕÇ]")
_TIL = re.compile(r"[ãõÃÕ]")
_PALAVRAS = frozenset("""não você vocês são também então até está estão isso isto pelo pela pelos pelas uma umas muito muitos
muita muitas milhões milhão anos hoje ontem agora depois ainda já só foi ficou cidade cidades preço preços média número edição
fonte mês meus minha onde quando porque mais""".split())


_TAMBEM_ES = frozenset("mais onde quando porque fonte está número".split())  # existem (ou quase) no espanhol


def parece_portugues(texto: str, cod: str) -> bool:
    """Para projeto que não é em português: o texto tem cara de português? O espanhol divide palavras ('mas', 'cuando'...
    não estão na lista); no espanhol só conta palavra que o espanhol não tem."""
    if cod == "pt" or not str(texto or "").strip():
        return False
    palavras = set(re.findall(r"[^\W\d_]+", str(texto).lower()))
    fortes = _PALAVRAS - (_TAMBEM_ES if cod in ("es", "xx") else set())
    letras = _TIL if cod == "fr" else _LETRAS  # o francês também tem cedilha (garçon, façade)
    return bool(letras.search(str(texto))) or bool(palavras & fortes)


def _textos(cenas: list[dict], sobre: list[dict], todos: bool = False):
    """(motion, campo, índice do item ou None, texto) de tudo o que vai para a tela."""
    for x in [*cenas, *sobre]:
        if isinstance(x.get("frase_chave"), str):  # a coreografia escreve a frase-chave na tela
            yield x, "frase_chave", None, x["frase_chave"]
        m = x.get("motion")
        if not isinstance(m, dict):
            continue
        for campo in (list(m) if todos else CAMPOS_TELA):  # todos: campos dos pacotes HTML (nomes livres)
            v = m.get(campo)
            if isinstance(v, str):
                yield m, campo, None, v
            elif isinstance(v, list):
                for i, item in enumerate(v):
                    if isinstance(item, str):
                        yield m, campo, i, item


S_TRADUCAO = {"type": "object", "properties": {"textos": {"type": "array", "items": {"type": "string"}}}, "required": ["textos"]}


def conferir(p, cenas: list[dict], sobre: list[dict], todos: bool = False) -> int:
    """A trava antes do render (fim da direção). Devolve quantos textos ficaram em português depois da tradução."""
    cod = do_projeto(p)
    if cod == "pt":
        return 0
    def falta(_=None) -> list[str]:  # conferência por código: o que ainda parece português
        return list(dict.fromkeys(v for *_, v in _textos(cenas, sobre, todos) if parece_portugues(v, cod)))

    def traduzir(_motivos) -> bool:  # só os textos reprovados, numa pergunta
        achados = [t for t in _textos(cenas, sobre, todos) if parece_portugues(t[3], cod)]
        log(f"  texto de tela: {len(achados)} em português num vídeo em {nome(p.entrada)}; traduzindo só esses")
        unicos = list(dict.fromkeys(t[3] for t in achados))
        from .llm import perguntar
        r = perguntar(f"Traduza para {nome(p.entrada)} estes textos que aparecem na tela de um vídeo (rótulos, títulos, itens "
                      "de lista). Curtos como o original, sem explicar; números, datas e nomes próprios ficam como estão. "
                      f"Devolva 'textos' com EXATAMENTE {len(unicos)} itens, na mesma ordem.\n\n"
                      + "\n".join(f"{i + 1}. {t}" for i, t in enumerate(unicos)),
                      S_TRADUCAO, projeto=p, etapa="direcao.idioma_da_tela", timeout=300)
        trad = dict(zip(unicos, r["textos"])) if len(r.get("textos") or []) == len(unicos) else {}
        for m, campo, i, v in achados:
            novo = str(trad.get(v) or "").strip()
            if not novo:
                continue
            if i is None:
                m[campo] = novo
            else:
                m[campo][i] = novo
        return True

    if not falta():
        return 0
    # micro-skill (item 8): sem IA agora, o aviso abaixo mostra o que ficou, nunca finge que traduziu
    from . import micro
    micro.rodar(p, micro.Micro("direcao.idioma_da_tela", traduzir, falta), True)
    sobrou = [v for *_, v in _textos(cenas, sobre, todos) if parece_portugues(v, cod)]
    if sobrou:
        p.aviso("TEXTO_TELA_IDIOMA", f"{len(sobrou)} texto(s) de tela ainda parecem português num vídeo em {nome(p.entrada)}: "
                + "; ".join(dict.fromkeys(sobrou))[:300] + ". Corrija na Direção visual antes do render.")
    return len(sobrou)
