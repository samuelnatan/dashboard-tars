# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Abre o MOTOR MORPH como aplicativo (sem console): liga o servidor escondido, se preciso, e abre a janela própria.

O atalho "MOTOR MORPH 2.0" da área de trabalho chama este arquivo com o pythonw. O registro do servidor fica em
cache/logs/servidor.log. Fechar a janela não para a produção: o servidor continua até o computador desligar.
"""
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
sys.path.insert(0, str(RAIZ))


def ligado() -> bool:
    with socket.socket() as s:
        s.settimeout(0.3)
        return s.connect_ex(("127.0.0.1", 4330)) == 0


from motor_morph.nucleo.servidor.web import _desligar_servidor, _servidor_antigo, abrir_janela  # noqa: E402

if ligado() and _servidor_antigo():  # código atualizado depois que o servidor ligou: troca o servidor antigo
    _desligar_servidor()

def e_o_motor_morph() -> bool:
    """Porta aberta não basta (outro programa pode usar a 4330, ou o servidor caiu ao ligar): pergunta quem é."""
    import json
    import urllib.request
    from motor_morph.nucleo.credencial import cabecalho  # desde 17/11 a /api pede a credencial local; sem ela, 401 = "outro programa"
    try:
        return "inicio" in json.load(urllib.request.urlopen(
            urllib.request.Request("http://127.0.0.1:4330/api/versao", headers=cabecalho()), timeout=3))
    except Exception:
        return False


def avisar(texto: str) -> None:
    import ctypes
    ctypes.windll.user32.MessageBoxW(None, texto, "MOTOR MORPH", 0x10)
    sys.exit(1)


from motor_morph.nucleo.caminhos import DADOS  # noqa: E402  (projetos, cache e o ambiente .venv moram na pasta dos dados)

PYTHON = DADOS / ".venv" / "Scripts" / "python.exe"
if not ligado() and not PYTHON.exists():
    avisar("O MOTOR MORPH ainda não foi instalado nesta pasta (falta o ambiente Python .venv).\n"
           "Rode INSTALAR_MOTOR_MORPH.bat primeiro: ele continua de onde parou.")

if not ligado():
    (DADOS / "cache" / "logs").mkdir(parents=True, exist_ok=True)
    registro = open(DADOS / "cache" / "logs" / "servidor.log", "ab")
    subprocess.Popen([str(PYTHON), "-m", "motor_morph", "web", "--sem-navegador"], cwd=str(RAIZ),
                     env=dict(os.environ, PYTHONIOENCODING="utf-8"), stdin=subprocess.DEVNULL, stdout=registro, stderr=registro,
                     creationflags=0x00000008 | 0x08000000)  # processo separado e sem janela de console
    for _ in range(60):
        time.sleep(0.5)
        if ligado():
            break


if not e_o_motor_morph():
    avisar("O estúdio não ligou" + (" (a porta 4330 está com outro programa)" if ligado() else "") +
           ".\nVeja o motivo em cache\\logs\\servidor.log.")
URL = "http://127.0.0.1:4330/"  # a raiz leva à interface nova (/nova), como o ABRIR_ESTUDIO.bat; a /chat era a de antes
from motor_morph.nucleo.servidor import janela_propria  # noqa: E402

# janela própria, sem a barra do navegador; sem o pacote ou o WebView2 (ou com MOTOR_MORPH_JANELA_ANTIGA=1) abre a de antes
if os.environ.get("MOTOR_MORPH_JANELA_ANTIGA") or not janela_propria.abrir(URL):
    abrir_janela(URL)
