# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Modelo de capa POR CANAL: o guia da miniatura é o método geral; o que vale para um canal sai
das capas do(s) canal(is) de referência dele.

`modelar` lista os vídeos longos de cada referência (título, visualizações, capa), separa os que foram bem e mal em
relação à mediana do próprio canal de referência, mostra as capas a uma IA que olha imagens e grava o modelo do canal:
regras curtas em Markdown (vão no pedido da etapa) + os limites que o código confere + as capas usadas.
Fica em biblioteca/preferencias/miniatura_canais/<canal>.json (+ .md para ler), fora do git e do pacote como as
preferências: é estratégia do dono desta instalação. As URLs de referência ficam no próprio modelo; a próxima
modelagem reaproveita.
"""
from __future__ import annotations

import re
import statistics
import time
import urllib.request

from ..llm import perguntar
from ..memoria_canal import _slug
from ..util import RAIZ, gravar_json, ler_json, log

PASTA = RAIZ / "biblioteca" / "preferencias" / "miniatura_canais"
CACHE = RAIZ / "cache" / "miniaturas_ref"
BEM, MAL = 2.0, 0.5      # vezes a mediana do canal de referência: 2x ou mais = foi bem; metade ou menos = foi mal
AMOSTRA_MIN = 15         # menos vídeos que isso: o modelo diz que a amostra é pequena
POR_GRUPO = 6            # capas de cada grupo (bem, mal) que a IA olha: 12 imagens numa volta só
LONGO_S = 60             # Shorts ficam de fora: a capa deles não aparece na lista do canal do mesmo jeito
# sem modelo: o comportamento de antes (2 linhas, 6 palavras, 1 número, seta no herói, base pela regra do vídeo)
PADRAO = {"linhas": 2, "palavras": 6, "preco": True, "seta": True, "rosto": False, "base": "", "evitar": []}

S_MODELO = {"type": "object", "properties": {
    "mapa": {"type": "string", "description": "a comparação, item por item: herói e quanto ocupa; rosto; linhas, palavras, "
             "caixa, cores e posição do texto; número (tem? onde? igual ao título?); seta ou círculo e para onde aponta; fundo "
             "real ou gerado; texto da capa × título (repete, completa, contradiz); o que as boas têm e as ruins não; o que muda "
             "por estrutura de título quando der para ver"},
    "modelo": {"type": "string", "description": "o modelo de capa do canal em Markdown curto (até 1500 caracteres): REGRAS "
               "para uma IA fraca seguir (faça / nunca), não descrição; sem copiar o texto de nenhuma capa"},
    "limites": {"type": "object", "properties": {
        "linhas": {"type": "integer", "description": "máximo de linhas de texto (sem a do número)"},
        "palavras": {"type": "integer", "description": "máximo de palavras (sem o número)"},
        "preco": {"type": "boolean", "description": "as boas usam número/preço na capa"},
        "seta": {"type": "boolean", "description": "as boas usam seta ou círculo"},
        "rosto": {"type": "boolean", "description": "as boas têm rosto de pessoa"},
        "base": {"type": "string", "enum": ["gerada", "foto"], "description": "fundo gerado/idealizado ou foto real"},
        "evitar": {"type": "array", "items": {"type": "string"}, "description": "o que aparece nas ruins e nunca nas boas"}},
        "required": ["linhas", "palavras", "preco", "seta", "rosto", "base", "evitar"]}},
    "required": ["mapa", "modelo", "limites"]}


def _arquivo(canal: str):
    s = _slug(canal)
    return PASTA / f"{s}.json" if s else None


def do_canal(canal) -> dict | None:
    """O modelo gravado do canal (None: canal vazio ou ainda sem modelo)."""
    arq = _arquivo(canal or "")
    return ler_json(arq, None) if arq and arq.is_file() else None


def limites(modelo: dict | None) -> dict:
    """Os limites que o código confere: os do modelo do canal por cima dos padrões, dentro de faixas sãs."""
    lim = {**PADRAO, **((modelo or {}).get("limites") or {})}
    lim["linhas"] = min(max(int(lim["linhas"] or 1), 1), 4)
    lim["palavras"] = min(max(int(lim["palavras"] or 1), 1), 12)
    lim["base"] = lim["base"] if lim["base"] in ("gerada", "foto") else ""
    lim["evitar"] = [str(x)[:80] for x in lim["evitar"] or []][:12]
    return lim


def _nome_ref(url: str) -> str:
    """Pasta do cache: o pedaço do link que nomeia o canal (@nome, channel/UC...)."""
    resto = re.sub(r"^https?://(www\.|m\.)?youtube\.com/", "", url.strip()).strip("/")
    return _slug(resto.replace("channel/", "").split("/")[0].lstrip("@")) or "referencia"


def listar_capas(url: str, n: int = 40) -> list[dict]:
    """Título, visualizações, id e capa (JPG pequeno em cache/miniaturas_ref/<canal>/) dos vídeos longos do canal de
    referência: UMA listagem leve do yt-dlp (sem abrir nem baixar vídeo). Vídeo sem número de visualizações fica de fora."""
    from ..midia.youtube import ytdlp
    u = url.strip().rstrip("/")
    if "youtube.com/" in u and not re.search(r"/(videos|streams|shorts)$|watch\?|list=", u):
        u += "/videos"  # a aba de vídeos longos
    r = ytdlp("--flat-playlist", "--print", "%(id)s\t%(view_count)s\t%(duration)s\t%(title)s", "--playlist-end", str(n), u, timeout=180)
    if r.returncode != 0 and not r.stdout.strip():
        raise RuntimeError(f"o yt-dlp não listou {url}: {(r.stderr or '').strip()[-200:]}")
    pasta = CACHE / _nome_ref(url)
    pasta.mkdir(parents=True, exist_ok=True)
    capas = []
    for linha in r.stdout.splitlines():
        vid, views, dur, titulo = (linha.split("\t", 3) + ["", "", ""])[:4]
        try:
            v = int(float(views))
        except ValueError:
            continue
        try:
            if float(dur) < LONGO_S:
                continue
        except ValueError:
            pass  # duração desconhecida: fica
        arq = pasta / f"{vid}.jpg"
        if not arq.is_file():
            try:
                urllib.request.urlretrieve(f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg", arq)
            except OSError as e:  # capa que não baixou: o vídeo fica na lista, sem imagem
                log(f"  capa de {vid} não baixou: {e}")
        capas.append({"id": vid, "titulo": titulo, "views": v, "capa": arq if arq.is_file() else None, "referencia": url})
    return capas


def separar(capas: list[dict]) -> dict:
    """As capas que foram bem (BEM x a mediana ou mais) e mal (MAL x ou menos) no próprio canal de referência. Canal sem
    contraste (todas perto da mediana): as 3 de cima e as 3 de baixo, marcado."""
    if not capas:
        return {"mediana": 0, "bem": [], "mal": [], "amostra_pequena": True, "sem_contraste": True}
    med = statistics.median(c["views"] for c in capas) or 1
    ordem = sorted(capas, key=lambda c: -c["views"])
    bem = [c for c in ordem if c["views"] >= BEM * med]
    mal = [c for c in ordem if c["views"] <= MAL * med]
    sem_contraste = not bem or not mal
    if sem_contraste:
        bem, mal = ordem[:3], ordem[3:][-3:]
    return {"mediana": med, "bem": bem, "mal": mal, "amostra_pequena": len(capas) < AMOSTRA_MIN, "sem_contraste": sem_contraste}


def gravar(canal: str, dado: dict) -> dict:
    arq = _arquivo(canal)
    if not arq:
        raise ValueError("canal sem nome")
    PASTA.mkdir(parents=True, exist_ok=True)
    gravar_json(arq, dado)
    arq.with_suffix(".md").write_text(f"# Modelo de capa: {canal}\n\n{dado.get('modelo', '')}\n", encoding="utf-8")
    return {**dado, "arquivo": str(arq)}


def modelar(canal: str, referencias: list[str] | None = None, n: int = 40) -> dict:
    """Mapeia as capas das referências e grava o modelo do canal. Sem referências: as guardadas no modelo anterior."""
    refs = list(dict.fromkeys(referencias or (do_canal(canal) or {}).get("referencias") or []))
    if not refs:
        raise ValueError(f"o canal '{canal}' não tem canal de referência guardado: rode com --referencia <link do canal>")
    grupos = {u: separar(listar_capas(u, n)) for u in refs}
    med = {u: g["mediana"] or 1 for u, g in grupos.items()}
    vezes = lambda c: c["views"] / med[c["referencia"]]  # noqa: E731  cada capa contra a mediana do SEU canal
    bem = sorted((c for g in grupos.values() for c in g["bem"] if c["capa"]), key=vezes, reverse=True)[:POR_GRUPO]
    mal = sorted((c for g in grupos.values() for c in g["mal"] if c["capa"]), key=vezes)[:POR_GRUPO]
    if not bem or not mal:
        raise RuntimeError("as referências não deram capas para comparar (nenhuma capa baixou ou o canal está vazio)")
    imagens = [c["capa"] for c in bem + mal]
    linhas = [f"i={k}: {'FOI BEM' if k < len(bem) else 'FOI MAL'}: {c['titulo']} ({c['views']} visualizações, "
              f"{vezes(c):.1f}x a mediana do canal)" for k, c in enumerate(bem + mal)]
    pequena = any(g["amostra_pequena"] for g in grupos.values())
    r = perguntar("Monte o MODELO DE CAPA de um canal a partir das capas do(s) canal(is) de referência dele. As imagens vão "
                  "na ordem abaixo; olhe cada uma, MAPEIE e COMPARE as que foram bem com as que foram mal:\n" + "\n".join(linhas)
                  + ("\nA amostra é pequena: diga isso no modelo e seja prudente." if pequena else ""),
                  S_MODELO, imagens=imagens, etapa="miniatura.modelo", timeout=600)
    dado = {"canal": canal, "origem": "modelagem pelo MOTOR MORPH", "quando": time.strftime("%Y-%m-%d"), "referencias": refs,
            "amostra_pequena": pequena, "mapa": r.get("mapa", ""), "modelo": r.get("modelo", ""),
            "limites": limites({"limites": r.get("limites")}),
            "capas": [{"id": c["id"], "titulo": c["titulo"], "views": c["views"], "referencia": c["referencia"],
                       "grupo": "bem" if k < len(bem) else "mal"} for k, c in enumerate(bem + mal)]}
    return gravar(canal, dado)
