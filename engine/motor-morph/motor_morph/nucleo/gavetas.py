# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Gavetas: o que se encaixa no MOTOR MORPH sem mexer no núcleo.

- Gaveta de ESTÚDIO: pasta motor_morph/estudios/<id>/ com o manifesto gaveta.json, a lógica dela e as rotas (rotas_*.py).
- Gaveta de ESTILO: pasta motion_pacotes/<id>/ com o manifesto (estilo.json; os estilos que já existem usam o pacote.json),
  os guias em .md e, se precisar, ganchos.py.

Regras (testes/test_gavetas.py): o núcleo nunca importa gaveta; gaveta só importa o núcleo; toda gaveta tem manifesto; todo
item do manifesto tem a linha dele em catalogo/funcoes.json. As gavetas da versão paga são opcionais: tudo funciona sem elas.
"""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path

from .caminhos import DADOS, PROGRAMA

ESTUDIOS = PROGRAMA / "motor_morph" / "estudios"
SERVIDOR = PROGRAMA / "motor_morph" / "nucleo" / "servidor"
ESTILOS = DADOS / "motion_pacotes"  # a mesma pasta de motor_morph/nucleo/motion/pacotes.py


def _manifesto(arq: Path) -> dict | None:
    try:
        m = json.loads(arq.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None  # manifesto ausente ou com defeito: a gaveta não entra (o teste acusa)
    return m if isinstance(m, dict) and m.get("id") else None


def estudios() -> list[dict]:
    """Manifesto de cada gaveta de estúdio presente, na ordem do campo "ordem"."""
    achados = []
    for pasta in sorted(ESTUDIOS.glob("*/")):
        m = _manifesto(pasta / "gaveta.json")
        if m:
            achados.append({**m, "pasta": pasta, "modulo": f"motor_morph.estudios.{pasta.name}"})
    return sorted(achados, key=lambda m: (m.get("ordem", 99), m["id"]))


def _rotas_em(pasta: Path) -> list[Path]:
    """rotas_*.py da pasta; a Beta leva só o .pyc (montar_beta tira o .py): sem ele nenhuma rota carregava e /chat dava 404
    (Beta 4, 27/11). A versão paga compila para .pyd (rotas_x.cp312-win_amd64.pyd). Com mais de um do mesmo nome vale
    .py, depois .pyd, depois .pyc."""
    achados = {}
    for ext in ("pyc", "pyd", "py"):  # o último a entrar vence
        achados.update({a.name.split(".")[0]: a for a in pasta.glob(f"rotas_*.{ext}")})
    return list(achados.values())


def rotas() -> list[tuple[str, Path]]:
    """(módulo, arquivo) de toda rota do servidor: as do núcleo e as de cada gaveta de estúdio, pela ordem do nome do
    arquivo (a mesma de quando moravam todas numa pasta só)."""
    achadas = [(f"motor_morph.nucleo.servidor.{a.name.split('.')[0]}", a) for a in _rotas_em(SERVIDOR)]
    for g in estudios():
        achadas += [(f"{g['modulo']}.{a.name.split('.')[0]}", a) for a in _rotas_em(g["pasta"])]
    return sorted(achadas, key=lambda r: r[1].name.split(".")[0])


def estilos(pasta: Path | None = None) -> list[dict]:
    """Manifesto de cada gaveta de estilo: estilo.json ou, nos estilos de antes das gavetas, pacote.json."""
    achados = []
    for d in sorted((pasta or ESTILOS).glob("*/")):
        if d.name.startswith("_"):
            continue
        m = _manifesto(d / "estilo.json") or _manifesto(d / "pacote.json")
        if m:
            achados.append({**m, "pasta": d, "guias": sorted(a.name for a in d.glob("*.md")),
                            "ganchos": d / "ganchos.py" if (d / "ganchos.py").is_file() else None})
    return achados


def ganchos(estilo: dict):
    """O módulo ganchos.py do estilo (funções opcionais que o estilo acrescenta), ou None."""
    if not estilo.get("ganchos"):
        return None
    spec = importlib.util.spec_from_file_location(f"estilo_{estilo['id'].replace('.', '_').replace('-', '_')}", estilo["ganchos"])
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod
