# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Tela Inteligência (/chat): confirmação visual de cada cérebro.

- POST /api/inteligencia/confirmar  {funcao, modelo?}: teste real e curtíssimo da IA principal (ou da indicada)
                                    → {ok, msg: "✓ Antigravity confirmado como Roteirista! (respondeu em 4,2 s)" | "✗ ...", abrir}
- POST /api/inteligencia/abrir      {programa: claude|codex|antigravity|opencode}: abre o login do programa numa janela própria
- POST /api/inteligencia/login      {programa}: "Verificar login" → {estado: conectado|vencido|nao_instalado|erro, msg}
"""
from __future__ import annotations

import subprocess

from .. import llm


LOGIN = {"claude": "claude", "codex": "codex", "antigravity": "antigravity", "opencode": "opencode"}  # programa → modelo do teste


def comando_login(programa: str, exe: str) -> list[str] | str:
    """A janela de login de cada IA. A senha é digitada só nela; o MOTOR MORPH nunca vê."""
    if programa == "codex":
        return [exe, "login"]
    if programa == "opencode":
        return [exe, "auth", "login"]
    if programa == "claude":  # o Claude Code entra pelo comando /login dentro dele: a janela já diz o que digitar
        # texto pronto, não lista: na lista o Python escapa as aspas com \" e o cmd não entende
        return f'cmd /k "echo Para entrar de novo: digite /login e aperte Enter. Depois feche esta janela. & "{exe}""'
    return [exe]


def abrir(programa: str) -> dict:
    if programa not in LOGIN:
        raise ValueError("Programa desconhecido.")
    exe = {"claude": llm._exe, "codex": llm._codex_exe, "antigravity": llm._antigravity_exe, "opencode": llm._opencode_exe}[programa]()
    subprocess.Popen(comando_login(programa, exe), creationflags=getattr(subprocess, "CREATE_NEW_CONSOLE", 0))
    nome = llm.ABRIR.get(programa, programa.capitalize())
    return {"ok": True, "msg": f"Abri o login do {nome}: entre com a sua conta na janela dele. O MOTOR MORPH confere sozinho em seguida."}


def verificar_login(programa: str) -> dict:
    """Teste curtíssimo com o login que está no PC (o mesmo de "Validar"), traduzido em estado."""
    if programa not in LOGIN:
        raise ValueError("Programa desconhecido.")
    r = llm.confirmar("escrita", LOGIN[programa])
    nome = llm.ABRIR.get(programa, programa.capitalize())
    if r["ok"]:
        return {"estado": "conectado", "msg": f"{nome} conectado (respondeu em {str(r['segundos']).replace('.', ',')} s)"}
    if r.get("motivo") == "sem login":
        return {"estado": "vencido", "msg": f"O login do {nome} venceu ou não foi feito"}
    if r.get("motivo") == "não instalado":
        return {"estado": "nao_instalado", "msg": f"{nome} não instalado neste PC"}
    return {"estado": "erro", "msg": r["msg"].lstrip("✗ ")}


def POST(partes, dados, h):
    if partes == ["api", "inteligencia", "confirmar"]:
        funcao = str(dados.get("funcao") or "")
        if funcao not in llm.PAPEIS:
            raise ValueError("Função desconhecida.")
        return llm.confirmar(funcao, str(dados.get("modelo") or "") or None)
    if partes == ["api", "inteligencia", "abrir"]:
        return abrir(str(dados.get("programa") or ""))
    if partes == ["api", "inteligencia", "login"]:
        return verificar_login(str(dados.get("programa") or ""))
    return None
