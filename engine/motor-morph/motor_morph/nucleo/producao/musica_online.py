# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Busca automática de música (A04): baixa UMA faixa nova do Incompetech (Kevin MacLeod, CC BY 4.0) para o clima pedido.

A faixa vai para <pasta de músicas>/<clima>/ e o crédito exigido pela licença para o creditos.json (lido por montagem.credito()).
Só rede e gravação de arquivo; nada de processamento pesado.
"""
from __future__ import annotations

import json
import random
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

from ..util import RAIZ, gravar_json, ler_json

SITE = "https://incompetech.com/music/royalty-free/"
LISTA_CACHE = RAIZ / "cache" / "incompetech_pieces.json"
LISTA_VALIDADE_S = 7 * 86400
DURACAO_S = (90, 360)
CREDITO = ('"{}" Kevin MacLeod (incompetech.com) — Licensed under Creative Commons: By Attribution 4.0 — '
           'https://creativecommons.org/licenses/by/4.0/')
# clima -> "feel" do Incompetech (mesmo mapeamento que montou a biblioteca)
FEEL = {"suspense": {"Suspenseful", "Unnerving"}, "terror": {"Eerie"}, "epica": {"Epic"}, "triste": {"Somber"},
        "misteriosa": {"Mysterious", "Mystical"}, "energia": {"Driving", "Action", "Aggressive"},
        "calma": {"Calming", "Relaxed"}, "alegre": {"Bouncy", "Humorous", "Bright"}, "corporativa": {"Uplifting"},
        "ambiente": {"Calming", "Relaxed", "Mystical"}}
ESCURAS = {"Dark", "Eerie", "Unnerving", "Somber"}  # nunca em clima leve
LEVES = {"alegre", "corporativa", "calma"}
# ambiente (14/11): fundo sem melodia marcante. Fora: o que tem ritmo ou tensão (Grooving pega as valsas e os jazz), bateria,
# andamento acima de 100 e melodia que todo mundo conhece
AMBIENTE_FORA = {"Grooving", "Driving", "Action", "Aggressive", "Epic", "Intense", "Suspenseful", "Unnerving", "Eerie", "Dark",
                 "Bouncy", "Humorous"}
AMBIENTE_BPM = 100
AMBIENTE_NOMES = re.compile(r"waltz|canon in d|amazing grace|angels we have|brady|8-bit", re.I)


def serve(x: dict, clima: str) -> bool:
    """A faixa do catálogo (pieces.json) serve para o clima?"""
    feel = {s.strip() for s in (x.get("feel") or "").split(",")}
    if not feel & FEEL[clima] or (clima in LEVES and feel & ESCURAS):
        return False
    if clima != "ambiente":
        return True
    try:
        bpm = int(x.get("bpm") or 0)
    except ValueError:
        bpm = 0
    texto = f"{x.get('title')} {x.get('description')}"
    return not (feel & AMBIENTE_FORA or re.search(r"drum", x.get("instruments") or "", re.I) or bpm > AMBIENTE_BPM or AMBIENTE_NOMES.search(texto))


def _baixar(url: str, timeout: int = 60) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 MOTOR MORPH"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def _lista() -> list[dict]:
    """pieces.json oficial, com cache de 7 dias em cache/."""
    if LISTA_CACHE.exists() and time.time() - LISTA_CACHE.stat().st_mtime < LISTA_VALIDADE_S:
        return ler_json(LISTA_CACHE, [])
    dados = json.loads(_baixar(SITE + "pieces.json"))
    gravar_json(LISTA_CACHE, dados)
    return dados


def _segundos(t: str) -> int:
    h, m, s = (int(x) for x in t.split(":"))
    return h * 3600 + m * 60 + s


def candidatas(clima: str, pasta_clima: Path) -> list[dict]:
    """Faixas do clima, entre 90 s e 6 min, que ainda não estão na pasta."""
    tem = {f.name for f in pasta_clima.glob("*")} if pasta_clima.is_dir() else set()
    out = []
    for x in _lista():
        nome = x.get("filename") or ""
        if not serve(x, clima) or nome in tem or Path(nome).name != nome:
            continue
        try:
            if DURACAO_S[0] <= _segundos(x["length"]) <= DURACAO_S[1]:
                out.append(x)
        except (KeyError, ValueError):
            pass
    return out


def baixar_faixa_nova(clima: str, pasta: Path) -> Path | None:
    """Baixa 1 faixa nova do clima para pasta/<clima>/ e grava o crédito. None se não há faixa nova; erro de rede sobe como exceção."""
    destino = pasta / clima
    cands = candidatas(clima, destino)
    random.SystemRandom().shuffle(cands)
    ultimo = None
    for x in cands[:3]:  # se uma falhar (arquivo removido do site), tenta a próxima
        time.sleep(1)  # pausa de cortesia com o servidor
        try:
            dados = _baixar(SITE + "mp3-royaltyfree/" + urllib.parse.quote(x["filename"]), timeout=120)
        except OSError as e:
            ultimo = e
            continue
        if len(dados) < 100_000:  # página de erro, não música
            ultimo = OSError(f"arquivo suspeito ({len(dados)} bytes) em {x['filename']}")
            continue
        destino.mkdir(parents=True, exist_ok=True)
        arq = destino / x["filename"]
        tmp = arq.with_name(arq.name + ".part")
        tmp.write_bytes(dados)
        tmp.replace(arq)
        # mesmo arquivo que credito() acha: o primeiro creditos.json acima da faixa; sem ele, cria um na pasta de músicas
        cred = next((pa / "creditos.json" for pa in arq.parents if (pa / "creditos.json").exists()), pasta / "creditos.json")
        c = ler_json(cred, {}) or {}
        c[arq.name] = CREDITO.format(x["title"])
        gravar_json(cred, c)
        return arq
    if ultimo:
        raise ultimo
    return None
