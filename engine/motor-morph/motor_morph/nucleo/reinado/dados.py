# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Dados do Reinado em disco (DADOS/reinado_dados): ruas, preferências, chamados, vínculos e os mapas desenhados.

Gravar é só por `atualizar`: dentro da trava ele RELÊ o arquivo, aplica a mudança sobre o que está no disco e grava só
se mudou (a receita de Projeto.salvar). Assim dois pedidos ao mesmo tempo, ou dois servidores, nunca apagam a mudança
um do outro. Ler (`ler`) nunca grava, nunca espera e nunca devolve texto de erro com caminho de disco.
"""
from __future__ import annotations

import copy
import json
import shutil
import threading
import time
from pathlib import Path

from ..util import RAIZ, gravar_json, trava_arquivo

PASTA = RAIZ / "reinado_dados"
_TRAVA = threading.Lock()
_DEFEITOS: dict[str, str] = {}  # arquivo estragado -> frase para "pendencias_do_leitor"


def _arq(nome: str) -> Path:
    if not nome or Path(nome).name != nome or nome.startswith("."):
        raise ValueError("Nome de arquivo do Reinado inválido.")
    return PASTA / nome


def _abrir(arq: Path, padrao):
    """(dado, estragado). Arquivo ausente = padrão; bloqueio momentâneo do Windows: 3 tentativas de 50 ms e depois OSError
    (nunca confundido com arquivo estragado: quem grava não pode regravar por cima de um arquivo que só estava preso)."""
    for n in range(3):
        try:
            texto = arq.read_text(encoding="utf-8-sig")
            break
        except FileNotFoundError:
            return copy.deepcopy(padrao), False
        except OSError:
            if n == 2:
                raise
            time.sleep(0.05)
    try:
        return json.loads(texto), False
    except ValueError:
        return copy.deepcopy(padrao), True


def ler(nome: str, padrao):
    """Só leitura. Arquivo estragado: devolve o padrão e deixa uma pendência (ver `pendencias`)."""
    try:
        dado, estragado = _abrir(_arq(nome), padrao)
    except OSError:
        dado, estragado = copy.deepcopy(padrao), True
    if estragado:
        _DEFEITOS[nome] = f"O arquivo {nome} do Reinado está estragado e não pôde ser lido."
    else:
        _DEFEITOS.pop(nome, None)
    return dado


def pendencias() -> list[dict]:
    """Os arquivos do Reinado que não puderam ser lidos, no formato de `pendencias_do_leitor`."""
    return [{"onde": nome, "texto": texto} for nome, texto in sorted(_DEFEITOS.items())]


def atualizar(nome: str, padrao, funcao):
    """Relê `nome` dentro da trava, aplica `funcao(dado) -> dado novo` e grava só se mudou. Devolve o dado novo.
    Arquivo estragado: guarda uma cópia como `<nome>.<data-hora>.defeito` (cada estrago a sua; nenhuma é sobrescrita) antes de regravar. Falha de disco ou de trava vira ValueError."""
    arq = _arq(nome)
    try:
        with _TRAVA, trava_arquivo(arq):
            atual, estragado = _abrir(arq, padrao)
            novo = funcao(copy.deepcopy(atual))
            if estragado and arq.is_file():
                shutil.copyfile(arq, arq.with_name(f"{arq.name}.{time.strftime('%Y%m%d-%H%M%S')}.defeito"))
            if novo != atual or estragado:
                gravar_json(arq, novo)
            _DEFEITOS.pop(nome, None)
            return novo
    except OSError:
        raise ValueError("Não consegui gravar os dados do Reinado agora; tente de novo.") from None
