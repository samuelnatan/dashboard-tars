# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""CRIAR_VIDEO.bat: criar um vídeo pelo terminal, com as perguntas feitas aqui (auditoria do amigo, adiado até 17/11).

Antes, o .bat lia o título pelo próprio cmd (aspas e "&" no título quebravam o comando), pedia minutos e anunciava o
vídeo pronto sem conferir. Agora: título, estilo e tamanho em CARACTERES conferidos aqui; a produção recebe os valores
como argumentos (sem passar pelo cmd); no fim, a etapa realmente atingida e se o vídeo existe.
"""
from __future__ import annotations

import subprocess
import sys

from ...nucleo.estilos import ESTILOS
from ...nucleo.util import PROGRAMA, RAIZ, ler_json

CARACTERES_PADRAO = 5000


def perguntar_dados(ler=input) -> dict:
    titulo = ""
    while not titulo:
        titulo = ler("Título do vídeo: ").strip()[:160]
    print("Estilos: " + ", ".join(ESTILOS))
    estilo = ""
    while estilo not in ESTILOS:
        estilo = ler("Estilo [documentario]: ").strip() or "documentario"
        if estilo not in ESTILOS:
            print("  Estilo desconhecido: escolha um da lista.")
    caracteres = 0
    while not 300 <= caracteres <= 200_000:
        txt = ler(f"Tamanho do roteiro em caracteres com espaços [{CARACTERES_PADRAO}]: ").strip().replace(".", "")
        caracteres = int(txt) if txt.isdigit() else CARACTERES_PADRAO if not txt else 0
        if not 300 <= caracteres <= 200_000:
            print("  Use um número entre 300 e 200000 (ex.: 5000 ≈ 5 min de narração).")
    return {"titulo": titulo, "estilo": estilo, "caracteres": caracteres}


def resultado(titulo: str) -> str:
    """A situação real do projeto mais novo com esse título: a última etapa feita, a que falhou e se há vídeo."""
    projs = [f for f in (RAIZ / "projetos").glob("*/projeto.json")
             if ((ler_json(f, {}) or {}).get("entrada") or {}).get("titulo") == titulo]
    if not projs:
        return "Nenhum projeto com esse título foi criado (veja a mensagem de erro acima)."
    f = max(projs, key=lambda x: x.stat().st_mtime)
    etapas = (ler_json(f, {}) or {}).get("etapas") or {}
    feitas = [k for k, v in etapas.items() if (v or {}).get("status") == "ok"]
    falhou = next((f"{k}: {str(v.get('erro') or '')[:200]}" for k, v in etapas.items() if (v or {}).get("status") == "falhou"), "")
    videos = sorted((f.parent / "saida").glob("*.mp4")) if (f.parent / "saida").is_dir() else []
    linhas = [f"Projeto: {f.parent.name}", f"Última etapa feita: {feitas[-1] if feitas else 'nenhuma'}"]
    if falhou:
        linhas.append(f"Parou com erro em {falhou}")
    linhas.append(f"Vídeo: {videos[-1]}" if videos else "Vídeo: ainda não existe (a produção não chegou à montagem).")
    return "\n".join(linhas)


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    print("\n===== MOTOR MORPH · novo vídeo =====\n")
    d = perguntar_dados()
    cod = subprocess.run([sys.executable, "-m", "motor_morph", "novo", "--titulo", d["titulo"], "--estilo", d["estilo"],
                          "--caracteres", str(d["caracteres"])], cwd=PROGRAMA).returncode
    print("\n" + resultado(d["titulo"]))
    return cod


if __name__ == "__main__":
    sys.exit(main())
