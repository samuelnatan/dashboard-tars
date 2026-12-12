# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Capas e demonstrações da Biblioteca de Motion.

Cada modelo mostra a SUA capa de verdade: o pôster dele ou, sem pôster, um quadro da própria demonstração (tirado uma
vez só e guardado em cache/capas_motion). O cartão toca a demonstração ao passar o mouse, se ela já está gravada.

GET /api/capas        → {id: {"capa": tem capa real?, "demo": endereço do vídeo de demonstração ou null}}
GET /api/capas/<id>   → a imagem da capa (404 se o modelo ainda não tem pôster nem demonstração gravada)
"""
from __future__ import annotations

import subprocess
from pathlib import Path

from ..motion import motion_estilos
from ..util import RAIZ, duracao_midia, ffmpeg_exe

PASTA = RAIZ / "cache" / "capas_motion"


def demo(e: dict) -> Path | None:
    """A demonstração do modelo, só se já está gravada (nada é gerado aqui)."""
    try:
        return motion_estilos.previa({"estilo": e["id"], "paleta": (e.get("paletas") or [None])[0]}, so_pronta=True)
    except Exception:
        return None


def capa(e: dict) -> Path | None:
    """O pôster do modelo ou um quadro da demonstração dele (a 60% do clipe, com os elementos já na tela)."""
    if e.get("poster") and Path(e["poster"]).exists():
        return Path(e["poster"])
    d = demo(e)
    if not d:
        return None
    arq = PASTA / f"{d.stem}.jpg"
    if not arq.exists():
        PASTA.mkdir(parents=True, exist_ok=True)
        t = max(0.0, (duracao_midia(d) or 3.0) * 0.6)
        # um quadro só, decodificado na placa de vídeo (d3d11va); feito uma vez por modelo
        subprocess.run([ffmpeg_exe(), "-v", "error", "-y", "-hwaccel", "d3d11va", "-ss", f"{t:.2f}", "-i", str(d), "-frames:v", "1",
                        "-vf", "scale=640:-2", "-q:v", "3", str(arq)], capture_output=True, timeout=60)
    return arq if arq.exists() else None


def estado() -> dict:
    out = {}
    for e in motion_estilos.catalogo():
        d = demo(e)
        out[e["id"]] = {"capa": bool(d or (e.get("poster") and Path(e["poster"]).exists())), "demo": f"/previa/{d.name}" if d else None}
    return out


def GET(partes, dados, h):
    if partes == ["api", "capas"]:
        return estado()
    if len(partes) == 3 and partes[:2] == ["api", "capas"]:
        e = next((x for x in motion_estilos.catalogo() if x["id"] == partes[2]), None)
        arq = capa(e) if e else None
        if not arq:
            h._erro("não encontrado", 404)
        else:
            h._arquivo(arq.parent, arq.name)
        return True
    return None
