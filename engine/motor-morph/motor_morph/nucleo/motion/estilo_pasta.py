# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""O que a própria pasta do estilo diz sobre ele (bloco opcional "tela" do pacote.json).

Uma pasta nova em motion_pacotes/<id>/ aparece no programa e na tela Estilos só com o pacote.json: nome, resumo, família,
cores, fundo, painel e limite saem de lá, sem editar código. Tudo é opcional; o que não estiver certo é ignorado e vale o
que o programa já fazia. Aqui não se importa motion_estilos (ele é quem chama).
"""
from __future__ import annotations

import re

FUNDOS = ("aurora", "grade", "circulos", "papel", "liso", "gradiente")
PAINEIS = ("vidro", "bloco", "contorno", "nenhum")
MARCA = ".trazido"  # escrito só pelo importador (importar_estilo.py): o estilo veio pela tela, não com o programa


def _texto(v, n: int) -> str:
    return " ".join(v.split())[:n] if isinstance(v, str) else ""


def aplicar(x: dict, p: dict | None) -> None:
    """Põe em `x` (um item de catalogo()) o que a pasta declara em p["tela"]. Declarado vence o que vinha do estilos_pt.json."""
    t = (p or {}).get("tela")
    if not isinstance(t, dict):
        return
    if nome := _texto(t.get("nome"), 60):
        x["nome"] = nome
    if resumo := _texto(t.get("resumo"), 160):
        x["resumo"] = resumo
    if fam := _texto(t.get("familia"), 60):
        x["familia_nome"] = fam
    if t.get("fundo") in FUNDOS:
        x["fundo"] = t["fundo"]
    if t.get("painel") in PAINEIS:
        x["painel"] = t["painel"]
    cores = t.get("cores")
    if isinstance(cores, list) and len(cores) == 6 and all(isinstance(c, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", c) for c in cores):
        x["cores"] = [c.lower() for c in cores]
    if limite := _texto(t.get("limite"), 160):
        x["limite"] = limite
