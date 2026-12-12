# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Galeria artística de imagens e vídeos gerados (tela 17, contrato F04). Catálogo próprio do MOTOR MORPH.

Independente dos 26 estilos de motion. Cada variante tem dois textos: um para imagem e outro para vídeo gerado.
Cópias editadas pelo usuário ficam em biblioteca/estilos_arte.json com ID próprio; o original não muda.
"""
from __future__ import annotations

from .util import RAIZ, gravar_json, ler_json, sha

# (família, variante, id, texto de imagem, texto de vídeo, cores da miniatura)
CATALOGO = [
    ("Fotografia", "Cinematográfica", "foto.cinema", "cinematic photograph, 35mm lens, shallow depth of field, natural film grain, dramatic but realistic lighting",
     "cinematic live-action shot, slow dolly movement, shallow depth of field, natural motion blur", ["#1d2433", "#c8a25a"]),
    ("Fotografia", "Noturna", "foto.noturna", "night photograph, practical lights, deep shadows, cold highlights, high contrast, realistic",
     "night scene, handheld camera, flickering practical lights, slow push-in", ["#0b1020", "#5b8cff"]),
    ("Fotografia", "De época (sépia)", "foto.epoca", "19th century photograph, sepia tone, soft focus edges, paper texture, long exposure look",
     "archival film look, sepia, gentle frame jitter, slow pan across the scene", ["#3b2a1a", "#d8b98a"]),
    ("Fotografia", "Documental", "foto.documental", "documentary photograph, available light, candid composition, true-to-life colors",
     "documentary footage, steady handheld, observational framing", ["#2b2f33", "#9fb3c8"]),
    ("Pintura", "Óleo clássico", "pintura.oleo", "classical oil painting, visible brush strokes, chiaroscuro lighting, museum quality",
     "living oil painting, subtle brush-stroke motion, slow parallax", ["#2a1b12", "#d79b4a"]),
    ("Pintura", "Aquarela", "pintura.aquarela", "watercolor painting, soft washes, paper texture, delicate edges, light palette",
     "animated watercolor, pigments slowly blooming, gentle camera drift", ["#e9e4d8", "#6fa3c7"]),
    ("Pintura", "Arte conceitual sombria", "pintura.conceito", "dark concept art, atmospheric perspective, volumetric light, epic scale, painterly",
     "dark concept art come to life, drifting fog, slow crane up", ["#0e0e14", "#7a5cff"]),
    ("Gravura", "Xilogravura", "gravura.xilo", "woodcut engraving, bold black lines, crosshatching, single ink color on cream paper",
     "animated woodcut, lines drawing themselves, paper texture", ["#efe6d2", "#1b1b1b"]),
    ("Gravura", "Gravura em metal", "gravura.metal", "copperplate etching, fine hatching, antique book illustration, monochrome",
     "antique etching gently animated, slow zoom, paper grain", ["#e8dcc4", "#3a2f25"]),
    ("Ilustração", "Editorial", "ilustra.editorial", "editorial illustration, flat shapes with subtle texture, limited palette, clear focal point",
     "editorial illustration with simple shape animation, smooth transitions", ["#f3e9d8", "#e4572e"]),
    ("Ilustração", "Quadrinho noir", "ilustra.noir", "noir comic book panel, heavy ink shadows, halftone dots, dramatic angles",
     "motion comic, panel parallax, ink shadows, slow push", ["#111111", "#d7d7d7"]),
    ("Ilustração", "Anime", "ilustra.anime", "anime cel illustration, clean line art, cel shading, vivid sky, detailed background",
     "anime style shot, cel shading, gentle wind, slow pan", ["#1e3a8a", "#f59e0b"]),
    ("Desenho", "Carvão", "desenho.carvao", "charcoal drawing, smudged shading, rough paper, expressive strokes, monochrome",
     "charcoal drawing being sketched, smudges appearing, paper texture", ["#d9d4c7", "#2b2b2b"]),
    ("3D", "Estilizado", "3d.estilizado", "stylized 3D render, soft global illumination, clay-like materials, clean composition",
     "stylized 3D animation, soft lighting, smooth camera orbit", ["#22223b", "#f2a65a"]),
    ("Retrô", "Pixel art", "retro.pixel", "pixel art scene, limited 32-color palette, crisp pixels, retro game look",
     "pixel art animation, looping elements, side scroll", ["#1b1b3a", "#ffcc00"]),
    ("Retrô", "VHS anos 80", "retro.vhs", "1980s VHS still, chromatic aberration, scanlines, warm faded colors",
     "VHS footage, tracking noise, scanlines, slight wobble", ["#2d0a4e", "#ff3cac"]),
    ("Papel", "Colagem", "papel.colagem", "paper collage, cut-out photographs, layered textures, torn edges, editorial composition",
     "stop-motion paper collage, pieces sliding in, layered parallax", ["#efe6d2", "#457b9d"]),
]


def _cores(id_: str) -> list[str]:
    h = sha(id_)
    return ["#" + "".join(f"{int(h[i:i + 2], 16) // 3:02x}" for i in (0, 2, 4)),
            "#" + "".join(f"{80 + int(h[i:i + 2], 16) * 2 // 3:02x}" for i in (6, 8, 10))]


def catalogo() -> list[dict]:
    base = [{"id": i, "familia": f, "variante": v, "imagem": im, "video": vi, "cores": c, "origem": "MOTOR MORPH", "proprio": False,
             "grupo": "motor_morph"} for f, v, i, im, vi, c in CATALOGO]
    return base + (ler_json(RAIZ / "biblioteca" / "estilos_arte.json", []) or [])


def salvar_copia(d: dict) -> dict:
    """Cópia própria com ID novo: guarda os dois textos editados, sem alterar o original."""
    base = next((x for x in catalogo() if x["id"] == d.get("base")), None)
    if not base:
        raise ValueError("Estilo de origem não encontrado.")
    nome = str(d.get("variante") or base["variante"] + " (minha)").strip()[:60]
    nova = {**base, "id": "u." + sha(nome + str(d.get("imagem")))[:8], "variante": nome, "proprio": True, "base": base["id"],
            "grupo": "meus", "imagem": str(d.get("imagem") or base["imagem"])[:2000], "video": str(d.get("video") or base["video"])[:2000]}
    lista = [x for x in (ler_json(RAIZ / "biblioteca" / "estilos_arte.json", []) or []) if x["id"] != nova["id"]] + [nova]
    (RAIZ / "biblioteca").mkdir(exist_ok=True)
    gravar_json(RAIZ / "biblioteca" / "estilos_arte.json", lista)
    return nova


def texto_imagem(e: dict, p=None) -> str | None:
    """Texto de imagem do estilo artístico escolhido no projeto (None = sufixo do estilo editorial do canal).
    Id que não existe mais (galeria antiga, v2.*): cai no estilo do canal e avisa no projeto."""
    ea = e.get("estilo_arte") or {}
    if not ea.get("id"):
        return None
    x = next((s for s in catalogo() if s["id"] == ea["id"]), None)
    if not x and p:
        p.aviso("ARTE_ESTILO_REMOVIDO", f"O estilo de imagem '{ea['id']}' não existe mais no MOTOR MORPH; as imagens usam o estilo do canal. Escolha outro na tela Estilos de imagens e vídeos.")
    return x["imagem"] if x else None
