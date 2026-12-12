# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Para onde a câmera olha: o ponto de interesse da foto (na placa) e a caixa das cabeças inteira no quadro. Mudou de
render_gpu.py em 11/12 (teto de linhas); render_gpu.foco_saliente e render_gpu.conter_caixa continuam valendo."""
from __future__ import annotations

import torch
import torch.nn.functional as F


def foco_saliente(src: torch.Tensor) -> tuple[float, float]:
    """Ponto de interesse da imagem (resíduo espectral, na GPU), de 0 a 1: para onde vão o zoom 'foco' e o 'soco'."""
    g = F.interpolate(src[None].mean(1, keepdim=True), size=(64, 64), mode="area")[0, 0]
    f = torch.fft.fft2(g)
    amp = torch.log(f.abs() + 1e-6)
    res = amp - F.avg_pool2d(amp[None, None], 3, 1, 1, count_include_pad=False)[0, 0]
    s = torch.fft.ifft2(torch.exp(torch.complex(res, torch.angle(f)))).abs() ** 2
    s = F.avg_pool2d(s[None, None], 9, 1, 4, count_include_pad=False)[0, 0]
    s[:4], s[-4:], s[:, :4], s[:, -4:] = 0, 0, 0, 0  # a borda da FFT engana
    s = s * (s >= s.flatten().kthvalue(int(s.numel() * 0.97)).values)
    lin = torch.linspace(0, 1, 64, device=src.device)
    tot = float(s.sum()) or 1.0
    x, y = float((s.sum(0) * lin).sum()) / tot, float((s.sum(1) * lin).sum()) / tot
    return min(0.8, max(0.2, x)), min(0.8, max(0.2, y))


def conter_caixa(z: float, cx: float, cy: float, caixa) -> tuple:
    """Zoom e centro da câmera (vista) ajustados para a caixa das cabeças (0 a 1 no quadro) ficar inteira, com margem."""
    mx, my = 0.03, 0.05
    bw, bh = min(1.0, caixa[2] - caixa[0] + 2 * mx), min(1.0, caixa[3] - caixa[1] + 2 * my)
    z = max(1.0, min(z, 1 / max(bw, bh, 1e-3)))
    meia = 0.5 / z

    def eixo(c, b0, b1, m):
        u = (c + 1) / 2
        u = min(max(u, b1 + m - meia), b0 - m + meia) if (b1 - b0 + 2 * m) <= 2 * meia else (b0 + b1) / 2
        return u * 2 - 1
    return z, eixo(cx, caixa[0], caixa[2], mx), eixo(cy, caixa[1], caixa[3], my)
