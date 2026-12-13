# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Trabalhador da GPU que fica aberto durante a produção: roda qc_gpu.py e juiz_gpu.py por dentro, sem abrir um
processo novo a cada chamada (10/11: o modelo carrega em 2-8 s, mas cada chamada custava 20-45 s de
partida do Python, do torch e do ROCm).

Protocolo (uma linha JSON por pedido no stdin): {"script": "qc_gpu.py", "args": [...]}. O script escreve o progresso
de sempre no stdout; no fim vem {"fim": 0} ou {"fim": 1, "erro": "..."}. stdin fechado = sai.
Quem abre e fecha é motor_morph/nucleo/util.py (Trabalhador): fecha ocioso, no fim da produção e quando outro programa pega a
trava da placa. Roda no Python com torch ROCm; sem GPU, os scripts abortam como sempre (não há caminho de CPU).
"""
import importlib
import json
import sys
import traceback

import render_gpu as rg  # noqa: F401  (_encerrar sem pendurar o ROCm no Windows)

SERVIDOS = {"qc_gpu.py": "qc_gpu", "juiz_gpu.py": "juiz_gpu", "nitidez_gpu.py": "nitidez_gpu"}


def main():
    for linha in sys.stdin:
        if not linha.strip():
            continue
        try:
            ped = json.loads(linha)
            mod = importlib.import_module(SERVIDOS[ped["script"]])
            sys.argv = [ped["script"], *map(str, ped.get("args") or [])]
            mod.main()
            print(json.dumps({"fim": 0}), flush=True)
        except BaseException as e:  # inclusive SystemExit("ERRO_GPU..."): responde e continua vivo para quem chama decidir
            traceback.print_exc()
            print(json.dumps({"fim": 1, "erro": f"{type(e).__name__}: {str(e)[:400]}"}), flush=True)


if __name__ == "__main__":
    try:
        main()
    except BaseException:
        traceback.print_exc()
        rg._encerrar(1)
    rg._encerrar(0)
