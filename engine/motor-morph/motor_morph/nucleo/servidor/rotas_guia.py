# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Guia do usuário: um capítulo por painel em guias/usuario/*.md, lido pela tela "Guia do usuário"
e pela faixa "O que esta tela faz" de cada painel. Corrigir o texto é editar o .md, sem mexer no código.

GET /api/guia-usuario  → {"capitulos": [{id, titulo, ordem, faixa, rotas, texto}]}

Cada .md começa com um cabeçalho simples entre linhas "---" (id, titulo, ordem, faixa, rotas separadas por vírgula);
o resto é o texto do capítulo (## títulos, listas com "- " ou "1. " e **negrito**)."""
from __future__ import annotations

from pathlib import Path

from ..caminhos import PROGRAMA

PASTA = PROGRAMA / "guias" / "usuario"  # os capítulos vêm com o programa
CAMPOS = ("id", "titulo", "ordem", "faixa", "rotas")


def ler(arq: Path) -> dict:
    t = arq.read_text(encoding="utf-8").replace("\r\n", "\n")
    if not t.startswith("---\n") or "\n---\n" not in t[4:]:
        raise ValueError(f"{arq.name}: falta o cabeçalho entre linhas ---")
    cab, texto = t[4:].split("\n---\n", 1)
    c = {}
    for linha in cab.splitlines():
        k, _, v = linha.partition(":")
        if k.strip() in CAMPOS:
            c[k.strip()] = v.strip()
    falta = [k for k in CAMPOS if not c.get(k)]
    if falta:
        raise ValueError(f"{arq.name}: falta {', '.join(falta)} no cabeçalho")
    return {"id": c["id"], "titulo": c["titulo"], "ordem": int(c["ordem"]), "faixa": c["faixa"],
            "rotas": [r.strip() for r in c["rotas"].split(",") if r.strip()], "texto": texto.strip()}


def capitulos(pasta: Path = PASTA) -> list[dict]:
    return sorted((ler(a) for a in pasta.glob("*.md")), key=lambda x: (x["ordem"], x["id"]))


def GET(partes, dados, h):
    if partes == ["api", "guia-usuario"]:
        return {"capitulos": capitulos()}
    return None
