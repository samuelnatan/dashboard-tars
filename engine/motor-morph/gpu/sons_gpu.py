# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Efeitos sonoros sintetizados na GPU (PyTorch ROCm): sem banco de sons, sem licença, sem arquivo.

Cada som é desenhado aqui com ruído filtrado (máscara de frequência sobre a STFT, que é a transformada de Fourier em
janelas curtas) e tons com envelope.
  som(nome) -> tensor (2, n) estéreo, pico 1, na GPU
"""
import math

import render_gpu  # o mesmo aparelho do render (o processador só no modo PC fraco)
import torch

DEV, SR = render_gpu.DEV, 48000


def _t(d):
    return torch.arange(int(d * SR), device=DEV, dtype=torch.float32) / SR


def _ruido(d, semente):
    g = torch.Generator(device=DEV).manual_seed(semente)
    return torch.randn(int(d * SR), generator=g, device=DEV)


def _banda(x, f0, f1, oitavas=1.0):
    """Mantém uma banda em volta de uma frequência que vai de f0 a f1 (Hz) ao longo do som."""
    n_fft, hop = 1024, 256
    jan = torch.hann_window(n_fft, device=DEV)
    S = torch.stft(x, n_fft, hop, window=jan, return_complex=True)
    fr = torch.linspace(0, SR / 2, S.shape[0], device=DEV)[:, None].clamp(min=20)
    centro = f0 * (f1 / f0) ** torch.linspace(0, 1, S.shape[1], device=DEV)[None]
    mascara = torch.exp(-0.5 * (torch.log2(fr / centro) / oitavas) ** 2)
    return torch.istft(S * mascara, n_fft, hop, window=jan, length=x.shape[0])


def _env(n, pico=0.5, subida=2.0, queda=3.0):
    """Sobe até `pico` (0–1 da duração) e desce; expoentes controlam a curva."""
    x = torch.linspace(0, 1, n, device=DEV)
    return torch.where(x < pico, (x / pico) ** subida, ((1 - x) / (1 - pico)) ** queda)


def _decai(n, tau_s, ataque_s=0.002):
    t = torch.arange(n, device=DEV) / SR
    return torch.exp(-t / tau_s) * (t / ataque_s).clamp(max=1)


def _tom(d, f0, f1=None, tau=0.2, parciais=((1, 1.0),)):
    t = _t(d)
    f1 = f1 or f0
    freq = f0 * (f1 / f0) ** (t / d)                       # glide exponencial
    fase = 2 * math.pi * torch.cumsum(freq, 0) / SR
    s = sum(a * torch.sin(fase * k) for k, a in parciais)
    return s * _decai(t.shape[0], tau)


def _estereo(x, pan0=0.0, pan1=None):
    """Pan de -1 (esquerda) a 1 (direita), podendo andar ao longo do som."""
    p = torch.linspace(pan0, pan0 if pan1 is None else pan1, x.shape[0], device=DEV)
    a = (p + 1) * math.pi / 4
    return torch.stack([x * torch.cos(a), x * torch.sin(a)])


def sopro(d=0.6):        # passagem de ar: entrada de gráfico
    x = _banda(_ruido(d, 1), 300, 2400, 0.9) * _env(int(d * SR), 0.55, 2, 2.5)
    return _estereo(x, -0.5, 0.5)


def passada(d=0.32):     # corte de foto, rápido e leve
    x = _banda(_ruido(d, 2), 2500, 900, 0.7) * _env(int(d * SR), 0.3, 1.5, 3)
    return _estereo(x, 0.4, -0.3)


def estalo():            # etiqueta, rótulo que aparece
    return _estereo(_tom(0.12, 950, 260, 0.03) + 0.3 * _banda(_ruido(0.12, 3), 3000, 3000, 1) * _decai(int(0.12 * SR), 0.01))


def tique():             # marcação, item de lista
    x = _tom(0.06, 2600, 2400, 0.012) + 0.5 * _banda(_ruido(0.06, 4), 5000, 5000, 0.8) * _decai(int(0.06 * SR), 0.006)
    return _estereo(x)


def baque():             # carimbo, número que pousa
    x = _tom(0.45, 95, 45, 0.12) + 0.6 * _banda(_ruido(0.45, 5), 400, 150, 1.2) * _decai(int(0.45 * SR), 0.04)
    return _estereo(x)


def impacto():           # título, golpe forte
    d = 1.4
    sub = _tom(d, 70, 32, 0.45)
    corpo = _banda(_ruido(d, 6), 1800, 200, 1.4) * _decai(int(d * SR), 0.18)
    return _estereo(sub + 0.7 * corpo)


def subida(d=1.8):       # tensão crescendo até um corte
    t = _t(d)
    ruido = _banda(_ruido(d, 7), 400, 6000, 0.6)
    tom = torch.sin(2 * math.pi * torch.cumsum(180 * (4 ** (t / d)), 0) / SR) * 0.25
    x = (ruido + tom) * (t / d) ** 2.2
    return _estereo(x * (1 - torch.exp(-(d - t) / 0.02)))   # corta seco no fim, como nos trailers


def sino():              # revelação, ding
    return _estereo(_tom(1.6, 1320, None, 0.5, ((1, 1.0), (2.76, 0.45), (5.4, 0.25))))


def papel(d=0.5):        # folha que vira, documento
    g = torch.Generator(device=DEV).manual_seed(8)
    grao = (torch.rand(int(d * SR) // 480 + 1, generator=g, device=DEV) ** 3).repeat_interleave(480)[: int(d * SR)]
    x = _banda(_ruido(d, 9), 3500, 2200, 1.0) * grao * _env(int(d * SR), 0.4, 1, 2)
    return _estereo(x, -0.2, 0.2)


def digitar(d=1.0):      # máquina de escrever: teclas em ritmo irregular
    n = int(d * SR)
    x = torch.zeros(n, device=DEV)
    g = torch.Generator(device=DEV).manual_seed(10)
    pos, tecla = 0, tique()[0]
    while pos + tecla.shape[0] < n:
        x[pos:pos + tecla.shape[0]] += tecla * (0.6 + 0.4 * float(torch.rand(1, generator=g, device=DEV)))
        pos += int(SR * (0.07 + 0.08 * float(torch.rand(1, generator=g, device=DEV))))
    return _estereo(x)


def estatica(d=1.2):     # interferência de rádio/TV
    g = torch.Generator(device=DEV).manual_seed(11)
    estalos = (torch.rand(int(d * SR), generator=g, device=DEV) > 0.9985).float() * 4
    x = (_banda(_ruido(d, 12), 2000, 2000, 2.0) * 0.5 + estalos) * _env(int(d * SR), 0.1, 1, 1.5)
    return _estereo(x)


def zumbido(d=0.5):      # varredura/scanner
    return _estereo(_tom(d, 220, 880, 1.0, ((1, 1.0), (3, 0.3))) * _env(int(d * SR), 0.5, 1, 1))


def estrondo():           # piada do estilo Blocos: batida grave com cauda longa (síntese nossa, nenhum som de meme)
    d = 2.6
    t = _t(d)
    sub = torch.sin(2 * math.pi * torch.cumsum(58 * (0.55 ** (t / d)), 0) / SR) * torch.exp(-t / 0.9)
    golpe = _banda(_ruido(d, 13), 900, 90, 1.3) * _decai(int(d * SR), 0.09)
    cauda = _banda(_ruido(d, 14), 160, 60, 1.0) * _env(int(d * SR), 0.12, 1.2, 1.6) * 0.5
    return _estereo(sub + 0.55 * golpe + cauda)


def pop(semente=15):     # aparecer, sumir, encolher: bolha curta que sobe de tom
    d = 0.16
    return _estereo(_tom(d, 420, 1500, 0.035) + 0.25 * _banda(_ruido(d, semente), 2500, 4000, 0.8) * _decai(int(d * SR), 0.012))


def whoosh(d=0.42):      # chicote de câmera, troca de lugar: ar que passa com pico no meio
    x = _banda(_ruido(d, 16), 500, 3200, 0.8) * _env(int(d * SR), 0.6, 2.5, 1.8)
    return _estereo(x, -0.7, 0.7)


def trovao():            # estrondo de voz que vira trovão: estalo seco + rolagem grave longa
    d = 3.2
    estalo_ = _banda(_ruido(d, 17), 3000, 400, 1.6) * _decai(int(d * SR), 0.05)
    g = torch.Generator(device=DEV).manual_seed(18)
    rola = (torch.rand(int(d * SR) // 2400 + 1, generator=g, device=DEV) ** 2).repeat_interleave(2400)[: int(d * SR)]
    grave = _banda(_ruido(d, 19), 220, 50, 1.2) * rola * _env(int(d * SR), 0.15, 1.0, 1.3)
    return _estereo(0.7 * estalo_ + grave + 0.6 * _tom(d, 48, 30, 0.8))


BANCO = {"sopro": sopro, "passada": passada, "estalo": estalo, "tique": tique, "baque": baque, "impacto": impacto,
         "subida": subida, "sino": sino, "papel": papel, "digitar": digitar, "estatica": estatica, "zumbido": zumbido,
         "estrondo": estrondo, "pop": pop, "pop2": lambda: pop(21), "whoosh": whoosh, "trovao": trovao}
NIVEL_DB = {"sopro": -17, "passada": -21, "estalo": -19, "tique": -22, "baque": -15, "impacto": -11, "subida": -16,
            "sino": -19, "papel": -20, "digitar": -22, "estatica": -24, "zumbido": -23,
            "estrondo": -6, "pop": -21, "pop2": -21, "whoosh": -21, "trovao": -9}   # sob uma voz em -14 LUFS


def som(nome):
    x = BANCO[nome]()
    return x / x.abs().max().clamp(min=1e-6)
