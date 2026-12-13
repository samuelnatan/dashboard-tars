# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Nada reciclado (11/11): memória da mídia que os últimos vídeos já usaram, ENTRE projetos.

Guarda, por vídeo, os links/arquivos de banco, os vídeos do YouTube e os prompts das imagens geradas, num arquivo local
(cache/midia_usada.json, fora do git), só dos últimos MAX_VIDEOS vídeos. A busca pula o que está na lista e a geração
troca a semente e a composição do prompt repetido. Dentro do mesmo vídeo vale a regra antiga (midia.ja_usados).
"""
from __future__ import annotations

from pathlib import Path

from ..util import RAIZ, gravar_json, ler_json

ARQUIVO = RAIZ / "cache" / "midia_usada.json"
MAX_VIDEOS = 30


def video_de(pasta: Path) -> str:
    """O bloco de um vídeo longo conta como o vídeo dele."""
    return pasta.parent.parent.name if pasta.parent.name == "blocos" else pasta.name


def do_estudio(pasta: Path) -> bool:
    """Só projeto dentro da instalação conta (os de teste, em pasta temporária, não entram na memória)."""
    return RAIZ in Path(pasta).resolve().parents


def norm(prompt: str) -> str:
    return " ".join(str(prompt or "").lower().split())


def recentes(fora: str) -> tuple[set, set]:
    """(mídia, prompts) dos últimos vídeos, menos o próprio: (provedor, id) de cada arquivo e ("youtube_link", id do vídeo)."""
    midia, prompts = set(), set()
    for v in ler_json(ARQUIVO, []) or []:
        if v.get("video") != fora:
            midia |= {tuple(m) for m in v.get("midia") or []}
            prompts |= set(v.get("prompts") or [])
    return midia, prompts


def reciclada(c: dict, midia: set) -> bool:
    """Candidata que um vídeo recente já mostrou (o mesmo arquivo, ou qualquer trecho do mesmo vídeo do YouTube)."""
    return (c.get("provedor"), c.get("id")) in midia or bool(c.get("video_id") and ("youtube_link", c["video_id"]) in midia)


def registrar(video: str, resultados: list[dict], cenas: list[dict]) -> None:
    """Soma ao registro do vídeo o que a etapa de mídia escolheu (os blocos do mesmo vídeo vão somando) e corta a lista
    nos últimos MAX_VIDEOS vídeos.
    shortcut: lê e grava sem trava; duas produções terminando a mídia no mesmo segundo podem perder um registro, trocar
    por trava de arquivo se isso aparecer."""
    todos = ler_json(ARQUIVO, []) or []
    atual = next((v for v in todos if v.get("video") == video), {"video": video, "midia": [], "prompts": []})
    midia, prompts = {tuple(m) for m in atual["midia"]}, set(atual["prompts"])
    por_n = {c["n"]: c for c in cenas}
    for r in resultados:
        f = r.get("fonte") or {}
        if r.get("tipo") == "ia":
            prompts.add(norm(por_n.get(r["n"], {}).get("prompt_ia") or por_n.get(r["n"], {}).get("descricao")))
        elif f.get("id"):
            midia.add((f.get("provedor"), f["id"]))
            if f.get("provedor") == "youtube":
                midia.add(("youtube_link", str(f["id"]).split("@")[0]))
    atual = {"video": video, "midia": sorted(list(m) for m in midia), "prompts": sorted(x for x in prompts if x)}
    todos = [v for v in todos if v.get("video") != video] + [atual]
    ARQUIVO.parent.mkdir(parents=True, exist_ok=True)
    gravar_json(ARQUIVO, todos[-MAX_VIDEOS:])
