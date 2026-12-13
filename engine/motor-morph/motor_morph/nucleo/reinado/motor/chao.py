# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Chão do Reinado: grama, ruas, calçada, roças, sombra de contato."""
import numpy as np

from .iso import BAYER, ID
from .tabelas import X_CASAS
from .texturas import hsh, vruido

# ---------------------------------------------------------------- chão
def roca_uv(X, Y, xw):
    """Coordenadas das parcelas de roça, entortadas por ruído para as divisas não ficarem em tabuleiro."""
    return ((X - xw + 40 * vruido(X, Y, 60, 31)) / 95, (Y + 60 + 30 * vruido(X, Y, 50, 33)) / 75)


def roca_tipo(X, Y, xw):
    """Parcela de roça do lado de fora da muralha: 0 trigo, 1 horta, 2 terra arada, 3 pasto."""
    u, v = roca_uv(X, Y, xw)
    return np.minimum((hsh(np.floor(u), np.floor(v), s=37) * 4).astype(int), 3)


def faz_chao(ruas, xw, pegadas, marcas, portas, plaza, lote, ysul):
    def fn(X, Y):
        Xi, Yi = np.floor(X).astype(np.int64), np.floor(Y).astype(np.int64)
        sx, sy = Xi - Yi, (Xi + Yi) // 2
        b = BAYER[sy % 4, sx % 4]
        m = np.full(X.shape, ID["grama"], np.int16)
        n = vruido(X, Y, 26, 1) + b * 0.25
        l = (2 + (n > 0.72) - (n < 0.36)).astype(np.int16)
        t = hsh(Xi, Yi, s=2)
        l[t < 0.05] += 1
        # flores em tufos de poucos pixels, raras
        tufo = hsh(Xi // 3, Yi // 3, s=5)
        flor = (tufo > 0.9985) & (t > 0.35)
        m[flor] = np.where(hsh(Xi[flor] // 3, Yi[flor] // 3, s=6) < 0.5, ID["papel"], ID["ouro"])
        l[flor] = 5
        n2 = vruido(X, Y, 7, 3)

        def dentro(x0, y0, x1, y1):
            return np.minimum(np.minimum(X - x0, x1 - X), np.minimum(Y - y0, y1 - Y))

        def terra(dd, larg, base=2):
            sel = dd > -larg * (0.5 + n2)
            m[sel] = ID["terra"]
            l[sel] = base + (n2[sel] + b[sel] * 0.3 > 0.85) - (n2[sel] < 0.2)
            return sel

        def calcamento(sel, eixo, L=7, A=4, s=11):
            a, c = (X[sel], Y[sel]) if eixo == "x" else (Y[sel], X[sel])
            fila = np.floor(c / A)
            off = np.floor(hsh(fila, s=s) * L)
            pd = np.floor((a + off) / L)
            r = hsh(fila, pd, s=s)
            lv = 2 + (r > 0.6).astype(np.int16) - (r < 0.12).astype(np.int16)
            ci, ai = np.floor(c).astype(np.int64), np.floor(a + off).astype(np.int64)
            lv[ci % A == A - 1] += 1
            junta = (ci % A == 0) | (ai % L == 0)
            lv[junta] = 1
            m[sel], l[sel] = ID["calcada"], lv

        # roças do lado de fora da muralha leste
        sel = (X > xw + 40) & (X < xw + 330) & (Y > -60) & (Y < ysul)
        tipo = roca_tipo(X[sel], Y[sel], xw)
        u, v = roca_uv(X[sel], Y[sel], xw)
        xs, ys = Xi[sel], Yi[sel]
        mm = np.full(xs.shape, ID["terra"], np.int16)
        ll = (2 + (n2[sel] > 0.6)).astype(np.int16)
        trigo, horta, arado = tipo == 0, tipo == 1, tipo == 2
        mm[trigo] = ID["palha"]
        ll[trigo] = 3 + (hsh(xs[trigo] // 2, s=41) > 0.6) - ((ys[trigo] % 6) == 0)
        bola = horta & ((xs % 6) < 3) & ((ys % 5) < 2)
        mm[bola], ll[bola] = ID["verde"], 3 + ((xs[bola] % 6) == 0)
        ll[arado & ((ys % 4) == 0)] = 1
        mm[tipo == 3], ll[tipo == 3] = ID["grama"], l[sel][tipo == 3]
        trilha = (((u % 1) < 0.045) | ((v % 1) < 0.055)) & (tipo != 3)
        mm[trilha], ll[trilha] = ID["terra"], 3
        m[sel], l[sel] = mm, ll
        # quintais da frente, ruas, avenida, praça, lote
        for _, _, yr, _ in ruas:
            terra(dentro(X_CASAS - 10, yr - 30, xw, yr + 8), 4, 2)
            terra(dentro(-60, yr + 8, xw, yr + 52), 6, 2)
        terra(dentro(-120, -200, -40, 1100), 6, 2)
        terra(dentro(*plaza), 6, 2)
        terra(dentro(-60, lote[3] + 12, lote[2], lote[3] + 56), 5, 2)
        terra(dentro(*lote), 3, 2)
        for x0, y0, x1, y1 in portas:
            terra(dentro(x0, y0, x1, y1), 3, 2)
        for _, _, yr, _ in ruas:
            calcamento(dentro(-60, yr + 8, xw, yr + 52) > 1 + 3 * n2, "x")
        calcamento(dentro(-120, -200, -40, 1100) > 1 + 3 * n2, "y", L=8, A=5, s=13)
        calcamento(dentro(*plaza) > 1 + 3 * n2, "x", L=12, A=8, s=17)
        for tipo_m, x0, y0, x1, y1 in marcas:
            dd = dentro(x0, y0, x1, y1)
            if tipo_m == "brilho":  # luz da forja no chão: laranja pontilhado que some para fora
                sel = (dd > -2) & (b < 0.25 + 0.06 * np.clip(dd, 0, 8))
                m[sel], l[sel] = ID["ocre"], 4 + (dd[sel] > 4)
            else:
                sel = dd > 2 * n2
                m[sel], l[sel] = ID["terra"], 1 + (n2[sel] > 0.6)
        # sombra de contato em volta das construções
        for x0, y0, x1, y1 in pegadas:
            dd = dentro(x0, y0, x1, y1)
            l[(dd < 0) & (dd > -2.5)] -= 1
        return m, l
    return fn
