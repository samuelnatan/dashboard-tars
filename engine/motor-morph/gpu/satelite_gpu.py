# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Mergulho do espaço até um lugar: zoom contínuo sobre imagens de satélite da NASA, na GPU.

Uso: python satelite_gpu.py <trabalho.json>
  trabalho: {"ffmpeg", "destino", "largura", "altura", "quadros", "lat", "lon", "nome", "fonte",
             "z0", "z1", "pouso": 0–1, "niveis": {"<nível>": {"x0", "y0", "arquivos": [[...linha de tiles...]]}}}
Os pedaços de 256 px já vêm baixados (motor_morph/nucleo/midia/satelite.py). Aqui: mosaico por nível na GPU, câmera descendo com
curva suave, troca de nível com fusão (sem salto), alfinete e nome do lugar no pouso, codificação AMF.
"""
import json
import math
import sys

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

import render_gpu as R

DEV = R.DEV


def mosaico(nivel: dict) -> torch.Tensor:
    linhas = []
    for linha in nivel["arquivos"]:
        lado = []
        for arq in linha:
            if arq:
                im = torch.from_numpy(np.asarray(Image.open(arq).convert("RGB"))).to(DEV).permute(2, 0, 1).float() / 255
            else:
                im = torch.zeros(3, 256, 256, device=DEV)          # fora do mapa: espaço
            lado.append(im)
        linhas.append(torch.cat(lado, 2))
    return torch.cat(linhas, 1)


def vista(img: torch.Tensor, px0: float, py0: float, cx: float, cy: float, esc: float) -> torch.Tensor:
    """Tela W×H centrada em (cx,cy) (pixels do nível), esc = pixels do nível por pixel da tela."""
    _, h, w = img.shape
    xs = (cx - px0 + (torch.arange(R.W, device=DEV) - R.W / 2) * esc) / w * 2 - 1
    ys = (cy - py0 + (torch.arange(R.H, device=DEV) - R.H / 2) * esc) / h * 2 - 1
    gy, gx = torch.meshgrid(ys, xs, indexing="ij")
    return F.grid_sample(img[None], torch.stack([gx, gy], -1)[None], mode="bilinear", padding_mode="zeros",
                         align_corners=False)[0]


def main():
    job = json.load(open(sys.argv[1], encoding="utf-8"))
    R.W, R.H = int(job["largura"]), int(job["altura"])
    niveis = {int(k): v for k, v in job["niveis"].items()}
    mos = {L: mosaico(v) for L, v in niveis.items()}
    Ls = sorted(mos)
    lat, lon = math.radians(job["lat"]), job["lon"]
    mx = (lon + 180) / 360                                                  # Mercator 0..1
    my = (1 - math.log(math.tan(lat) + 1 / math.cos(lat)) / math.pi) / 2
    n, z0, z1 = job["quadros"], job["z0"], job["z1"]
    q_pouso = max(1, int(n * job.get("pouso", 0.8)))
    enc = R.Codificador(job["ffmpeg"], job["destino"], 16)
    lado = min(R.W, R.H)
    alfinete = R.Texto.mascara("●", job["fonte"], int(lado * 0.09))
    nome = R.Texto.mascara(job["nome"].upper(), job["fonte"], int(lado * 0.055))
    amarelo, vermelho, branco = R.hex_rgb("#ffd21f"), R.hex_rgb("#e0342a"), R.hex_rgb("#ffffff")
    with torch.inference_mode():
        for q in range(n):
            k = min(1.0, q / q_pouso)
            e = k * k * k * (k * (k * 6 - 15) + 10)                       # desce devagar, acelera, pousa macio
            z = z0 + (z1 - z0) * e + 0.18 * max(0.0, (q - q_pouso) / max(1, n - q_pouso))   # segue chegando de leve
            a = max(Ls[0], min(Ls[-1], math.floor(z)))
            b = min(Ls[-1], a + 1)
            pb = min(1.0, max(0.0, (z - a - 0.4) / 0.2)) if b != a else 0.0   # troca de nível com fusão, sem salto
            fr = 0
            for L, peso in ((a, 1 - pb), (b, pb)):
                if peso > 0:
                    fr = fr + peso * vista(mos[L], niveis[L]["x0"] * 256, niveis[L]["y0"] * 256,
                                           mx * 256 * 2 ** L, my * 256 * 2 ** L, 2 ** (L - z))
            fr = fr.clamp(0, 1)
            if b > 8 and 8 in mos:  # o Landsat não tem o mar (fica preto): ali entra o Blue Marble do nível 8
                v8 = vista(mos[8], niveis[8]["x0"] * 256, niveis[8]["y0"] * 256, mx * 256 * 2 ** 8, my * 256 * 2 ** 8, 2 ** (8 - z))
                vazio = R.borrar((fr.amax(0, keepdim=True) < 0.03).float(), 3).clamp(0, 1)
                fr = fr * (1 - vazio) + v8 * vazio
            # brilho de atmosfera no começo (ainda "no espaço"), sumindo na descida
            fr = fr * (0.85 + 0.15 * e) + 0.06 * (1 - e) * R.hex_rgb("#5aa0ff")
            if q >= q_pouso - 2:
                t = (q - q_pouso + 2) / R.FPS
                pop = min(1.0, t / 0.18)
                R.colar(fr, branco, alfinete[0], R.W / 2, R.H / 2, pop, escala=1.35 * (1.6 - 0.6 * pop))
                R.colar(fr, vermelho, alfinete[0], R.W / 2, R.H / 2, pop, escala=1.0 * (1.6 - 0.6 * pop))
                if t > 0.15:
                    a = min(1.0, (t - 0.15) / 0.3)
                    m = nome[0]
                    larg, alt = m.shape[2] + int(lado * 0.04), m.shape[1] + int(lado * 0.016)
                    x0 = int(R.W / 2 + lado * 0.06) if R.W > R.H else int(R.W / 2 - larg / 2)
                    y0 = int(R.H / 2 - alt / 2) if R.W > R.H else int(R.H / 2 + lado * 0.07)
                    caixa = torch.ones(1, alt, int(larg * a) or 1, device=DEV)
                    R.colar_em(fr, amarelo, caixa, x0, y0, 1.0)
                    R.colar_em(fr, torch.zeros(3, 1, 1, device=DEV), m[:, :, : int(m.shape[2] * a) or 1],
                               x0 + int(lado * 0.02), y0 + int(lado * 0.008), 1.0)
            enc.quadro(fr)
    enc.fechar()
    print(json.dumps({"ok": True, "quadros": n}), flush=True)


if __name__ == "__main__":
    try:
        main()
    except BaseException:
        import traceback
        traceback.print_exc()
        R._encerrar(1)
    R._encerrar(0)
