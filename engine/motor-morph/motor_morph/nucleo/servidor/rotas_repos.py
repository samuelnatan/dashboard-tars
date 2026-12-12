# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Repositórios dos estilos: confere na internet se a cópia local está em dia.

- GET /api/repos/conferir: para cada repositório clonado em cache/repos e referencias, compara o último commit local
  com o do endereço de origem (git ls-remote: só rede, nada baixado). Só avisa; atualizar um estilo é decisão de quem
  usa, porque o pacote do MOTOR MORPH foi feito em cima da versão local."""
from __future__ import annotations

import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


def repos() -> list[Path]:
    from ..util import RAIZ
    return [d for base in (RAIZ / "cache" / "repos", RAIZ / "referencias")
            for d in sorted([*base.glob("*"), *base.glob("*/*")]) if (d / ".git").exists()]


def _git(d: Path, *args) -> str | None:
    try:
        r = subprocess.run(["git", "-C", str(d), *args], capture_output=True, text=True, timeout=30)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return r.stdout.strip() if r.returncode == 0 else None


def conferir_um(d: Path) -> dict:
    url, local = _git(d, "remote", "get-url", "origin"), _git(d, "rev-parse", "HEAD")
    remoto = (_git(d, "ls-remote", url, "HEAD") or "").split()[:1] if url else []
    situacao = "sem_resposta" if not (local and remoto) else "em_dia" if remoto[0] == local else "novidade"
    return {"nome": d.name, "url": (url or "").removesuffix(".git"), "local": (local or "")[:7],
            "data_local": _git(d, "log", "-1", "--format=%cs"), "situacao": situacao}


def conferir() -> dict:
    ds = repos()
    with ThreadPoolExecutor(max_workers=8) as ex:  # só rede
        lista = list(ex.map(conferir_um, ds))
    return {"repos": lista, "novidades": sum(r["situacao"] == "novidade" for r in lista)}


def GET(partes, dados, h):
    if partes == ["api", "repos", "conferir"]:
        return conferir()
    return None
