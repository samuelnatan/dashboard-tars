# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Nitidez de quadros na GPU (variância do laplaciano): escolhe os quadros mais nítidos de um trecho de vídeo baixado
para virarem imagem parada em outra cena (motor_morph/midia.py, quadros reaproveitados).

Uso: python nitidez_gpu.py <entrada.json> <saida.json>
Entrada: [{"id": "3", "quadros": ["...q0.jpg", ...]}]   Saída: {"itens": {"3": [nitidez por quadro]}}
Roda no Python com torch ROCm; aborta sem GPU (não há caminho de CPU de propósito). Também roda no trabalhador aberto
(servidor_gpu.py).
"""
import json
import sys

import numpy as np
import torch
import render_gpu as rg  # noqa: E402  (_encerrar sem pendurar o ROCm no Windows)
from PIL import Image

LAPLACE = torch.tensor([[0.0, 1.0, 0.0], [1.0, -4.0, 1.0], [0.0, 1.0, 0.0]])


def nitidez(arq: str) -> float:
    img = Image.open(arq).convert("L")
    img = img.resize((640, max(1, round(img.height * 640 / img.width))))  # mesma escala: notas comparáveis entre vídeos
    x = torch.from_numpy(np.asarray(img).copy()).to("cuda").float()[None, None] / 255.0
    return float(torch.nn.functional.conv2d(x, LAPLACE.to("cuda")[None, None]).var())


def main():
    if not torch.cuda.is_available():
        raise SystemExit("ERRO_GPU: torch sem GPU ROCm; a nitidez não roda no processador")
    itens = json.load(open(sys.argv[1], encoding="utf-8"))
    res = {}
    with torch.inference_mode():
        for it in itens:
            notas = []
            for arq in it["quadros"]:
                try:
                    notas.append(round(nitidez(arq), 6))
                except Exception:  # quadro que não abre: nota zero, fica de fora
                    notas.append(0.0)
            res[str(it["id"])] = notas
            print(json.dumps({"progresso": len(res)}), flush=True)
    json.dump({"itens": res}, open(sys.argv[2], "w", encoding="utf-8"))


if __name__ == "__main__":
    try:
        main()
    except BaseException:
        import traceback
        traceback.print_exc()
        rg._encerrar(1)
    rg._encerrar(0)
