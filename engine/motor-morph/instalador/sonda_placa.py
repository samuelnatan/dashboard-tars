# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Sonda do instalador (passo 8): o PyTorch roda um kernel de verdade na placa? Imprime a linha que o instalador mostra.
Sai 0 quando a placa responde e 3 quando não (sem placa, ou o kernel falhou: placa sem suporte na biblioteca)."""
import sys

import torch

try:
    if not torch.cuda.is_available():
        raise RuntimeError("o PyTorch não enxerga a placa")
    nome = torch.cuda.get_device_name(0)
    if (torch.ones(8, device="cuda") * 2).sum().item() != 16:  # kernel real: placa sem suporte na biblioteca falha aqui
        raise RuntimeError("a conta de teste deu outro resultado")
    torch.cuda.synchronize()
except Exception as e:  # noqa: BLE001  qualquer falha vira a frase "SEM PLACA" (o diagnóstico procura este texto)
    print("  PyTorch", torch.__version__, "· SEM PLACA (" + (str(e).strip().splitlines() or [type(e).__name__])[0][:120] + ")")
    sys.exit(3)
print("  PyTorch", torch.__version__, "·", nome)
