# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Rotas do botão "IA guia": estado da conexão, modo "IA guia escreve" e instalação do plugue MCP.

- GET  /api/ia-guia                 quem está conectado, tarefas pendentes, modo atual e onde o plugue está instalado
- POST /api/ia-guia/modo            {escreve: true|false}: as áreas de texto passam a ser resolvidas pela IA guia
- POST /api/ia-guia/instalar        {alvo: antigravity|codex|claude}: grava o plugue na configuração da IA (com cópia)
"""
from __future__ import annotations

import json
import shutil
import subprocess
import time
from pathlib import Path

from .. import ia_guia
from ..config import cfg
from ..util import PROGRAMA, RAIZ

AREAS = ("modelo_roteiro", "modelo_direcao", "modelo_avaliacao")
LANCADOR = PROGRAMA / "motor_morph_mcp.py"
CASA = Path.home()


def comando() -> tuple[str, list[str]]:
    return str(RAIZ / ".venv" / "Scripts" / "python.exe"), [str(LANCADOR)]


def _arquivos(casa: Path = CASA) -> dict:
    return {"antigravity": casa / ".gemini" / "config" / "mcp_config.json", "codex": casa / ".codex" / "config.toml"}


def instalado(casa: Path = CASA) -> dict:
    arq = _arquivos(casa)
    out = {}
    for alvo, f in arq.items():
        try:
            out[alvo] = f.exists() and ("motor_morph_mcp.py" in f.read_text(encoding="utf-8"))
        except OSError:
            out[alvo] = False
    return out


def _copia(f: Path) -> None:
    if f.exists() and f.stat().st_size:
        shutil.copy2(f, f.with_name(f"{f.name}.antes-motor_morph-{time.strftime('%Y%m%d-%H%M%S')}.backup"))


def instalar(alvo: str, casa: Path = CASA) -> dict:
    """Acrescenta o servidor 'motor_morph' sem mexer no resto da configuração (cópia de segurança antes)."""
    exe, args = comando()
    if alvo == "antigravity":
        f = _arquivos(casa)["antigravity"]
        f.parent.mkdir(parents=True, exist_ok=True)
        texto = f.read_text(encoding="utf-8").strip() if f.exists() else ""
        dados = json.loads(texto) if texto else {}
        if not isinstance(dados, dict):
            raise ValueError("A configuração MCP do Antigravity não é um objeto JSON; não mexi nela.")
        _copia(f)
        dados.setdefault("mcpServers", {})["motor_morph"] = {"command": exe, "args": args}
        f.write_text(json.dumps(dados, ensure_ascii=False, indent=2), encoding="utf-8")
        return {"ok": True, "arquivo": str(f), "aviso": "Reinicie o Antigravity (ou recarregue os MCPs) para ele ver o MOTOR MORPH."}
    if alvo == "codex":
        f = _arquivos(casa)["codex"]
        f.parent.mkdir(parents=True, exist_ok=True)
        texto = f.read_text(encoding="utf-8") if f.exists() else ""
        if "[mcp_servers.motor_morph]" in texto:
            return {"ok": True, "arquivo": str(f), "aviso": "O MOTOR MORPH já estava na configuração do Codex."}
        _copia(f)
        lista = ", ".join(f"'{a}'" for a in args)  # string literal TOML: barras do Windows sem escape
        f.write_text(texto.rstrip() + f"\n\n[mcp_servers.motor_morph]\ncommand = '{exe}'\nargs = [ {lista} ]\n", encoding="utf-8")
        return {"ok": True, "arquivo": str(f), "aviso": "Reinicie o Codex para ele ver o MOTOR MORPH."}
    if alvo == "claude":
        from ..llm import _exe
        p = subprocess.run([_exe(), "mcp", "add", "motor_morph", "-s", "user", "--", exe, *args], capture_output=True,
                           text=True, encoding="utf-8", errors="replace", timeout=60)
        if p.returncode != 0 and "already exists" not in (p.stderr + p.stdout):
            raise ValueError(f"O Claude Code recusou: {(p.stderr or p.stdout)[-300:]}")
        return {"ok": True, "aviso": "Abra uma conversa nova no Claude Code para ele ver o MOTOR MORPH."}
    raise ValueError("Escolha antigravity, codex ou claude.")


def modo_atual() -> bool:
    return any(cfg().get(a) == "agente" for a in AREAS)


def GET(partes, dados, h):
    if partes != ["api", "ia-guia"]:
        return None
    exe, args = comando()
    return {**ia_guia.estado(), "tarefas": ia_guia.pendentes(), "escreve": modo_atual(), "instalado": instalado(),
            "comando": exe, "args": args, "instrucoes": str(PROGRAMA / "AGENTS.md")}


def POST(partes, dados, h):
    if partes == ["api", "ia-guia", "modo"]:
        from .web import _salvar_config
        valor = "agente" if dados.get("escreve") else ""
        _salvar_config({a: valor for a in AREAS})
        cfg.cache_clear()
        return {"ok": True, "escreve": modo_atual()}
    if partes == ["api", "ia-guia", "instalar"]:
        return instalar(str(dados.get("alvo") or ""))
    return None
