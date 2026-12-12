# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Oráculo (organizador de canais) dentro do MOTOR MORPH.

Os dados moram em disco (motor_morph/nucleo/oraculo_dados.py) e a tela é a da interface nova (interface/src/telas/oraculo):
- GET  /api/oraculo/canais                 todos os canais (com conteúdos, notas, briefing e logins de cada um)
- POST /api/oraculo/gravar                 {area: "channels"|"credentials", registro}: grava se a revisão bate
- POST /api/oraculo/canais/adicionar       {canais}: Importar canais (recusa quem já existe)
- POST /api/oraculo/canais/<id>/apagar     o canal, os anexos e o cofre antigo dele vão para a Lixeira
- GET  /api/oraculo/anexos/<canal>         a lista dos anexos (prints, arquivos do vault)
- GET  /api/oraculo/anexo/<canal>/<id>     o arquivo do anexo
- POST /api/oraculo/anexo                  {id, channelId, path, name, mime, createdAt, dados (base64)}, até 15 MB
- GET  /api/oraculo/cofre/<canal>          o cofre antigo (cifrado) do canal, se veio do navegador: só para "Tirar a trava"
- POST /api/oraculo/trazer                 {canais, cofres}: o que estava no navegador (Oráculo antigo); nunca sobrescreve

O programa antigo (pasta oraculo/, tela própria na porta 4173) continua existindo só para trazer os dados que ficaram no
navegador: a página oraculo/web/levar.html os entrega à tela nova.
- POST /api/oraculo/abrir   liga o servidor do Oráculo antigo com o Node do MOTOR MORPH e devolve o endereço dele
"""
from __future__ import annotations

import base64
import binascii
import socket
import subprocess
import time

from .. import oraculo_dados as dados_oraculo
from ..caminhos import PROGRAMA

PORTA = 4173  # a mesma do oraculo/ABRIR_ORACULO.bat: os dados antigos ficam no navegador, presos a este endereço
PASTA = PROGRAMA / "oraculo"


def _ligado() -> bool:
    with socket.socket() as s:
        s.settimeout(0.3)
        return s.connect_ex(("127.0.0.1", PORTA)) == 0


def abrir(porta_do_motor_morph: int = 4330) -> dict:
    if not (PASTA / "server.mjs").is_file():
        raise ValueError("O Oráculo não está nesta instalação (falta a pasta oraculo).")
    if not _ligado():
        from ..motion.motor_html import node
        subprocess.Popen([node(), "server.mjs", str(PORTA), str(porta_do_motor_morph)], cwd=PASTA, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        for _ in range(40):  # o servidor dele sobe em menos de 1 s; 4 s cobrem o PC lento
            if _ligado():
                break
            time.sleep(0.1)
        else:
            raise RuntimeError("O Oráculo não ligou. Feche o que estiver usando a porta 4173 e tente de novo.")
    return {"ok": True, "url": f"http://127.0.0.1:{PORTA}/"}


def _anexo(d: dict) -> dict:
    try:
        conteudo = base64.b64decode(str(d.get("dados") or ""), validate=True)
    except (binascii.Error, ValueError):
        raise ValueError("Arquivo do anexo ilegível.") from None
    return {"anexo": dados_oraculo.gravar_anexo(d, conteudo)}


def GET(partes, dados, h):
    if partes[:2] != ["api", "oraculo"]:
        return None
    resto = partes[2:]
    if resto == ["canais"]:
        return {"canais": dados_oraculo.canais()}
    if len(resto) == 2 and resto[0] == "anexos":
        return {"anexos": dados_oraculo.anexos(resto[1])}
    if len(resto) == 2 and resto[0] == "cofre":
        return {"registro": dados_oraculo.registro("credentials", resto[1])}
    if len(resto) == 3 and resto[0] == "anexo":
        achado = dados_oraculo.arquivo_anexo(resto[1], resto[2])
        if achado:
            h._arquivo(*achado)
        else:
            h._erro("não encontrado", 404)
        return True
    return None


def POST(partes, dados, h):
    if partes[:2] != ["api", "oraculo"]:
        return None
    resto = partes[2:]
    if resto == ["abrir"]:
        # o Oráculo antigo só entrega os dados à porta deste MOTOR MORPH (oraculo/web/levar.js)
        return abrir(getattr(getattr(h, "server", None), "server_address", ("", 4330))[1])
    if resto == ["gravar"]:
        return {"registro": dados_oraculo.gravar(str(dados.get("area") or ""), dados.get("registro"))}
    if resto == ["canais", "adicionar"]:
        return {"canais": dados_oraculo.adicionar(dados.get("canais"))}
    if len(resto) == 3 and resto[0] == "canais" and resto[2] == "apagar":
        return dados_oraculo.apagar_canal(resto[1])
    if resto == ["anexo"]:
        return _anexo(dados)
    if resto == ["trazer"]:
        return dados_oraculo.trazer(dados.get("canais"), dados.get("cofres"))
    return None
