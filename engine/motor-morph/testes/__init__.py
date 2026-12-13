# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Os testes rodam dentro de uma trava de memória do Windows (Job Object, a mesma de limitar_recursos), com teto de 15%
da RAM: sobra espaço para uma produção rodando ao lado (que tem o teto dela, de 80%). Sem o teto, um teste descontrolado
pode tomar a memória inteira e travar o PC; com ele, o teste cai sozinho e o PC segue."""
import os
from pathlib import Path
from unittest import mock

# sem MOTOR_MORPH_DADOS, os testes usam a pasta do programa como dados: teste nenhum toca nos dados de verdade
# (os da placa precisam do runtime: rodar com MOTOR_MORPH_DADOS na pasta de dados)
os.environ.setdefault("MOTOR_MORPH_DADOS", str(Path(__file__).resolve().parents[1]))

from ferramentas import temporarios  # noqa: E402,F401  os temporários dos testes vão para o disco do projeto, não o do Windows
from motor_morph.nucleo import config  # noqa: E402
from motor_morph.nucleo.servidor import navegador_galeria, navegador_historico  # noqa: E402
from motor_morph.nucleo.util import limitar_recursos  # noqa: E402

# teste nenhum grava no histórico de verdade da geração no navegador (login, pausa e entrega fingidos apareceriam na tela)
_tmp = Path(__import__("tempfile").mkdtemp(prefix="motor_morph_teste_"))
navegador_historico.ARQ = _tmp / "navegador_historico.jsonl"
navegador_galeria.PASTA, navegador_galeria.INDICE, navegador_galeria.OPCOES = _tmp / "geracao_ia", _tmp / "geracao_ia" / "produzidos.jsonl", _tmp / "geracao_ia" / "opcoes.json"

_cfg = config.cfg
with mock.patch.object(config, "cfg", lambda: {**_cfg(), "limite_ram_pct": 15}):
    limitar_recursos("Local\\MOTOR_MORPH_limite_teste")  # nome próprio: não regrava o teto da produção
