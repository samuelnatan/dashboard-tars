# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Onde mora o PROGRAMA e onde moram os DADOS.

PROGRAMA: a pasta deste código (o que vem do git: motor_morph/, gpu/, guias/, motor_html/, instalador/...).
DADOS: o que é de quem usa (projetos/, cache/, config.json, runtime/, vozes/, biblioteca/, motion_pacotes/, pessoal/...).

Por padrão são a mesma pasta. Ficam separadas quando a variável de ambiente MOTOR_MORPH_DADOS, ou a chave "pasta_dados" do
config.json que está na pasta do PROGRAMA, aponta outra pasta. Nada aqui cria, move ou apaga pasta.
"""
import json
import os
from pathlib import Path

PROGRAMA = Path(__file__).resolve().parents[2]


def _dados() -> Path:
    pedida = os.environ.get("MOTOR_MORPH_DADOS")
    if not pedida:
        try:
            pedida = json.loads((PROGRAMA / "config.json").read_text(encoding="utf-8")).get("pasta_dados")
        except (OSError, ValueError, AttributeError):
            pedida = None
    pasta = Path(pedida) if pedida else PROGRAMA
    if not pasta.is_dir():  # pasta de dados errada nunca vira "instalação vazia": para e avisa
        raise SystemExit(f"Pasta de dados do MOTOR MORPH não encontrada: {pasta}\n"
                         f"Confira MOTOR_MORPH_DADOS ou \"pasta_dados\" em {PROGRAMA / 'config.json'}.")
    return pasta


DADOS = _dados()
os.environ["MOTOR_MORPH_DADOS"] = str(DADOS)  # os processos filhos (placa, motor HTML) acham runtime/ e cache/ por aqui
