# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Peças do Reinado: casas, ofícios, muralha, portão, árvores (tudo desenhado por código)."""
import zlib

import numpy as np

from .iso import Cilindro, Elipsoide, ID, Tex, caixa, piramide, ruido, solido_tex
from .tabelas import ALTO, BEIRAL, CORES_PORTA, FLORES, MORADORA, MURO_O, OITAO, PORTA, POSE, POSES, REBOCOS, TH
from .texturas import (ICONES, cores_icone, empena, enxaimel, hsh, janela, linha, parede, pedras, placa, porta, reboco,
                       tabuas, telhado)


# ---------------------------------------------------------------- peças de construção
def laje(x0, x1, y0, y1, zr, gx, gy, th, mat, lvl=2, topo=None):
    """Laje inclinada: o fundo passa por z = zr no canto (x0, y0) e sobe gx por unidade em X, gy em Y."""
    planos = [((-gx, -gy, 1), zr + th - gx * x0 - gy * y0), ((gx, gy, -1), -zr + gx * x0 + gy * y0),
              ((-1, 0, 0), -x0), ((1, 0, 0), x1), ((0, -1, 0), -y0), ((0, 1, 0), y1)]
    zs = [zr + gx * (x - x0) + gy * (y - y0) for x in (x0, x1) for y in (y0, y1)]
    tex = {}
    if topo is not None:
        if gy < 0:
            tex[0] = ((x0, y1, 0), (1, 0, 0), (0, -1, 0), topo, False)
        elif gy > 0:
            tex[0] = ((x0, y0, 0), (1, 0, 0), (0, 1, 0), topo, False)
        elif gx < 0:
            tex[0] = ((x1, y0, 0), (0, 1, 0), (-1, 0, 0), topo, False)
        else:
            tex[0] = ((x0, y0, 0), (0, 1, 0), (1, 0, 0), topo, False)
    return solido_tex(planos, (x0, y0, min(zs)), (x1, y1, max(zs) + th), mat, lvl, tex)


def telhado_duas_aguas(prims, x0, x1, y0, y1, zt, cume, s, mat, rng, tex_empena):
    """Paredes de x0..x1, y0..y1 com o topo em zt; devolve a altura da cumeeira."""
    if cume == "x":
        yc, meio = (y0 + y1) / 2, (y1 - y0) / 2
        zr = zt + s * meio
        tx = telhado(x1 - x0 + 2 * OITAO, meio + BEIRAL + 1, mat, rng)
        prims.append(laje(x0 - OITAO, x1 + OITAO, yc, y1 + BEIRAL, zr, 0, -s, TH, "madeira", 2, tx))
        prims.append(laje(x0 - OITAO, x1 + OITAO, y0 - BEIRAL, yc, zr - s * (meio + BEIRAL), 0, s, TH, "madeira", 2,
                          telhado(x1 - x0 + 2 * OITAO, meio + BEIRAL + 1, mat, rng)))
        planos = [((0, s, 1), zr + s * yc), ((0, -s, 1), zr - s * yc), ((0, 0, -1), -zt), ((-1, 0, 0), -x0),
                  ((1, 0, 0), x1)]
        tex = {4: ((x1, y0, zt), (0, 1, 0), (0, 0, 1), tex_empena(y1 - y0, zr - zt + 1), False)}
        prims.append(solido_tex(planos, (x0, y0, zt), (x1, y1, zr), "reboco", 4, tex))
        prims.append(caixa(x0 - OITAO, yc - 2, zr + TH - 1, x1 + OITAO, yc + 2, zr + TH + 2, mat, 2))
    else:
        xc, meio = (x0 + x1) / 2, (x1 - x0) / 2
        zr = zt + s * meio
        prims.append(laje(xc, x1 + BEIRAL, y0 - OITAO, y1 + OITAO, zr, -s, 0, TH, "madeira", 2,
                          telhado(y1 - y0 + 2 * OITAO, meio + BEIRAL + 1, mat, rng)))
        prims.append(laje(x0 - BEIRAL, xc, y0 - OITAO, y1 + OITAO, zr - s * (meio + BEIRAL), s, 0, TH, "madeira", 2,
                          telhado(y1 - y0 + 2 * OITAO, meio + BEIRAL + 1, mat, rng)))
        planos = [((s, 0, 1), zr + s * xc), ((-s, 0, 1), zr - s * xc), ((0, 0, -1), -zt), ((0, -1, 0), -y0),
                  ((0, 1, 0), y1)]
        tex = {4: ((x0, y1, zt), (1, 0, 0), (0, 0, 1), tex_empena(x1 - x0, zr - zt + 1), False)}
        prims.append(solido_tex(planos, (x0, y0, zt), (x1, y1, zr), "reboco", 4, tex))
        prims.append(caixa(xc - 2, y0 - OITAO, zr + TH - 1, xc + 2, y1 + OITAO, zr + TH + 2, mat, 2))
    return zr


def chamine(prims, x, y, z0, z1, rng, larg=10, mat="pedra"):
    T = pedras(larg, z1 - z0, rng, alt=4, comp=(4, 8), mat=mat)
    prims.append(caixa(x, y, z0, x + larg, y + larg, z1, mat, 4, frente=T, lado=T))
    topo = Tex(larg + 2, larg + 2, mat, 5)
    topo.ret(3, 3, larg - 1, larg - 1, "ferro", 0)
    prims.append(caixa(x - 1, y - 1, z1, x + larg + 1, y + larg + 1, z1 + 3, mat, 4, topo=topo))
    return (x + larg / 2, y + larg / 2, z1 + 3)


def barril(prims, x, y, rng, r=5, h=13):
    T = Tex(int(2 * np.pi * r) + 1, h, "tabua", 3)
    for u in range(0, T.w, 4):
        T.ret(u, 0, u + 1, h, lvl=2)
    for v in (2, h - 4):
        T.ret(0, v, T.w, v + 2, "ferro", 3)
    tampa = Tex(2 * r + 1, 2 * r + 1, "tabua", 3)
    tampa.ret(0, r, 2 * r + 1, r + 1, lvl=2)
    prims.append(Cilindro(x, y, r, 0, h, "tabua", 3, lado=T, tampa=tampa))


def caixote(prims, x, y, z=0, a=10, rng=None):
    T = tabuas(a, a, rng, base=4, larg=5)
    T.ret(0, 0, a, 2, "madeira", 3)
    T.ret(0, a - 2, a, a, "madeira", 3)
    linha(T, 1, 1, a - 2, a - 2, "madeira", 3, 1)
    prims.append(caixa(x, y, z, x + a, y + a, z + a - 1, "tabua", 4, frente=T, lado=T, topo=tabuas(a, a, rng, base=4)))


def saco(prims, x, y, z=0):
    prims.append(Elipsoide((x, y, z + 4), (5, 4, 5), "palha", 4))


def poste_lampiao(prims, x, y):
    prims.append(caixa(x - 1.5, y - 1.5, 0, x + 1.5, y + 1.5, 62, "madeira", 3))
    prims.append(caixa(x - 1, y - 1.5, 60, x + 7, y + 1.5, 62, "madeira", 3))
    L = Tex(6, 8, "ferro", 2)
    L.ret(1, 1, 5, 7, "brasa", 4)
    L.ret(2, 2, 4, 5, "brasa", 5)
    prims.append(caixa(x + 3, y - 3, 50, x + 9, y + 3, 58, "ferro", 2, frente=L, lado=L))
    prims.append(piramide(x + 6, y, 58, 4, 3, 4, "ferro", 2, giro=-np.pi / 4))


# ---------------------------------------------------------------- casa
TROCA = {"ardosia": "telha", "telha": "ardosia", "palha": "tabuinha", "tabuinha": "ardosia", "telha_laranja": "ardosia"}


def sorteia(rng, pares):
    nomes, pesos = zip(*pares)
    return nomes[int(rng.choice(len(nomes), p=np.array(pesos) / sum(pesos)))]


def hera(T, rng, lado, mats):
    """Hera subindo pela quina da parede: só sobre a parede, nunca sobre porta, vidro ou placa."""
    larg, alt = int(rng.integers(10, 18)), int(rng.integers(T.h // 2, T.h - 4))
    u0 = 0 if lado == "esq" else T.w - larg
    n = ruido(larg, alt, 3, rng)
    U, V = np.meshgrid(np.arange(larg), np.arange(alt), indexing="ij")
    borda = (U if lado == "esq" else larg - 1 - U) / larg + V / alt * 0.8
    sel = (n > borda * 0.9 + 0.15) & np.isin(T.m[u0:u0 + larg, :alt], [ID[m] for m in mats])
    T.m[u0:u0 + larg, :alt][sel] = ID["folha"]
    T.l[u0:u0 + larg, :alt][sel] = 3 + (n[sel] > 0.75).astype(np.int16) - (n[sel] < 0.35).astype(np.int16)


def jardineira(prims, x, yf, z, larg, rng):
    """Floreira embaixo da janela: caixa de tábua com flores de uma ou duas cores."""
    T = Tex(larg, 7, "tabua", 3)
    T.ret(0, 0, larg, 1, lvl=2)
    T.ret(0, 3, larg, 7, "verde", 3)
    cores = [FLORES[int(k)] for k in rng.choice(len(FLORES), 2, replace=False)]
    for u in range(larg):
        for v in (4, 5, 6):
            if rng.random() < 0.45:
                m, l = cores[int(rng.random() < 0.35)]
                T.px(u, v, m, l)
            elif rng.random() < 0.4:
                T.px(u, v, "verde", 4)
    prims.append(caixa(x, yf, z, x + larg, yf + 3, z + 7, "tabua", 3, frente=T))


def casa(prims, pegadas, fumacas, extras, f, x0, yrua, cor, tel_rua, rng, evitar, registro=None, apagar=False):
    """Uma casa com o ofício na frente. Cada casa sorteia a cor do reboco, a pedra, o tom da madeira, a porta, o
    telhado (a maioria com o telhado da rua) e alguns detalhes, para nenhuma ficar igual à outra.
    `registro` (lista) recebe os números da casa para o mapa; `apagar` apaga as janelas, sem mudar nenhum sorteio."""
    chave, etapa, w, d, g, andares, cume, tel, terreo, recuo, icone, fporta, fjanelas = f
    w = int(w + rng.integers(-6, 7))
    d = int(d + rng.integers(-4, 5))
    if rng.random() < 0.8:  # o telhado da rua é o que diz, de longe, qual canal é
        tel = tel_rua
    if tel == evitar and tel != tel_rua and rng.random() < 0.6:
        tel = TROCA[tel]
    if chave != "cozinha" and rng.random() < 0.25 and chave != "ferreiro":  # a chaminé da forja é de casa térrea
        andares = 3 - andares
    reb = sorteia(rng, REBOCOS)
    ped = "arenito" if rng.random() < 0.35 else "pedra"
    mad = int(rng.choice((2, 3)))
    postigo = cor if rng.random() < 0.7 else "tabua"
    yf = yrua - recuo
    x1, yb = x0 + w, yf - d
    s = float(rng.uniform(0.72, 0.86))
    paredes = (reb, ped, "madeira", "tabua") if terreo == "tabua" else (reb, ped, "madeira")
    # térreo
    Tf = parede(terreo, w, g, rng, reb, ped)
    wd = 22 if chave == "cozinha" else 18
    ud = int(fporta * w)
    cor_porta = CORES_PORTA[int(rng.integers(0, len(CORES_PORTA)))]
    if reb in ("reboco_rosa", "reboco_salvia") and cor_porta not in ("tabua", cor):
        cor_porta = "tabua" if rng.random() < 0.6 else cor
    porta(Tf, ud, wd, PORTA, cor_porta, ped)
    acesa = chave in ("cozinha", "escriba", "copista")
    viva = acesa and not apagar

    def acende(p):  # o sorteio acontece sempre (a casa não muda de cara); só o modo "estado vivo" apaga a luz
        return acesa and rng.random() < p and not apagar
    for fj in fjanelas:
        janela(Tf, int(fj * w) - 6, 28, 12, 18, postigo, acende(0.6))
    if chave == "pintora":
        janela(Tf, int(0.42 * w), 22, 30, 30, None)
    if rng.random() < 0.3:
        hera(Tf, rng, "dir" if fporta < 0.5 else "esq", paredes)
    Ts = parede(terreo, d, g, rng, reb, ped)
    janela(Ts, d // 2 - 6, 28, 12, 18, postigo)
    if rng.random() < 0.25:
        hera(Ts, rng, "dir", paredes)
    prims.append(caixa(x0, yb, 0, x1, yf, g, reb, 4, frente=Tf, lado=Ts))
    prims.append(caixa(x0 + ud - 3, yf, 0, x0 + ud + wd + 3, yf + 5, 3, ped, 4))
    if chave != "escriba" and rng.random() < 0.45:  # na escriba a floreira caía na mão da moradora
        for fj in fjanelas:
            jardineira(prims, x0 + int(fj * w) - 7, yf, 19, 14, rng)
    pl = placa(icone, cor)
    px0 = x0 + ud + wd / 2 - pl.w / 2
    zp = PORTA + 4
    prims.append(caixa(px0, yf, zp, px0 + pl.w, yf + 2, zp + pl.h, "madeira", 2, frente=pl))
    zt, yfu = g, yf
    if andares == 2:
        j = 5
        yfu = yf + j
        n = max(1, round((w - 3) / 22))
        jan = {0, n - 1} if n > 2 else {n - 1}
        Tu = enxaimel(w, ALTO, rng, jan, {n - 1} if viva else (), postigo, reb=reb, mad=mad)
        Tus = enxaimel(d + j, ALTO, rng, {0}, (), postigo, reb=reb, mad=mad)
        prims.append(caixa(x0, yb, g, x1, yfu, g + ALTO, reb, 4, frente=Tu, lado=Tus))
        zt = g + ALTO
    zr = telhado_duas_aguas(prims, x0, x1, yb, yfu, zt, cume, s, tel, rng,
                            lambda a, b: empena(a, b, rng, viva and andares == 1, reb, mad))
    pegadas.append((x0, yb, x1, yfu))
    # água-furtada: janelinha saindo da água da frente, com telhadinho de uma água só (lê melhor que duas águas
    # nesse tamanho: a de duas águas virava um buraco escuro no telhado)
    if cume == "x" and chave not in ("professora", "ferreiro") and rng.random() < 0.35:
        yc = (yb + yfu) / 2
        yd = yfu - 4
        zd = zr + TH - s * (yd - yc)  # altura do telhado na frente da janelinha
        xm = x0 + w * float(rng.uniform(0.25, 0.4))
        sem_reboco = terreo != "reboco" and andares == 1  # casa que não mostra reboco: janelinha de tábua
        Td = tabuas(12, 17, rng, base=3) if sem_reboco else reboco(12, 17, rng, mat=reb)
        Td.ret(0, 0, 12, 2, "madeira", mad)
        janela(Td, 3, 6, 6, 8, None, acende(0.5))
        lado_d = (tabuas(int(yd - yc) + 1, 17, rng, base=2) if sem_reboco
                  else reboco(int(yd - yc) + 1, 17, rng, base=2, mat=reb))  # lateral escura: não vira cunha colorida
        prims.append(caixa(xm - 6, yc, zd - 3, xm + 6, yd, zd + 14, reb, 4, frente=Td, lado=lado_d))
        fundo = int(yd + 3 - yc) + 1
        prims.append(laje(xm - 8, xm + 8, yc, yd + 3, zd + 14 + 0.3 * (yd + 3 - yc), 0, -0.3, 2, "madeira", 2,
                          telhado(16, fundo, tel, rng)))
    topo = None
    if chave in ("cozinha", "escriba", "copista", "barda") or rng.random() < 0.3:
        larg = 14 if chave == "cozinha" else 10
        if cume == "x":
            cx, cy = x0 + w * rng.uniform(0.62, 0.8), (yb + yfu) / 2 - larg / 2
        else:
            cx, cy = (x0 + x1) / 2 + 6, yb + 8
        topo = chamine(prims, cx, cy, zt - 6, zr + int(rng.integers(10, 22)), rng, larg,
                       "arenito" if rng.random() < 0.4 else "pedra")
        if chave == "cozinha":
            fumacas.append(topo)
    # lenha empilhada na parede do lado, debaixo de um telhadinho
    if chave not in ("ferreiro", "cartazista") and rng.random() < 0.3:
        y0l, y1l = yb + 8, yb + 8 + int(rng.integers(16, 26))
        L = Tex(y1l - y0l, 15, "tabua", 2)
        for u in range(1, L.w - 2, 4):
            for v in range(1, 14, 4):
                L.ret(u + (v // 4) % 2, v, u + 3 + (v // 4) % 2, v + 3, "tabua", 4)
                L.px(u + 1 + (v // 4) % 2, v + 1, "madeira", 2)
        prims.append(caixa(x1, y0l, 0, x1 + 7, y1l, 15, "tabua", 3, lado=L))
        prims.append(laje(x1, x1 + 10, y0l - 2, y1l + 2, 18, -0.5, 0, 2, "madeira", 2,
                          telhado(y1l - y0l + 4, 11, "tabuinha", rng)))
        pegadas.append((x1, y0l, x1 + 7, y1l))
    # vaso com planta ao lado da porta
    if chave in ("escriba", "barda", "professora", "cartazista") and rng.random() < 0.5:
        vx, vy = (x0 + ud - 7 if chave == "professora" else x0 + ud + wd + 7), yf + 5
        prims.append(Cilindro(vx, vy, 3, 0, 6, "telha_laranja", 3))
        prims.append(Elipsoide((vx, vy, 10), (4.5, 4.5, 5), "folha", 4, folhagem("folha", int(vx * 3 + vy))))
    achado = extras(chave, x0, x1, yf, yb, w, g, zr, cor) or {}
    if registro is not None:
        registro.append(dict(chave=chave, etapa=etapa, x0=x0, x1=x1, yb=yb, yf=yf, yfu=yfu, zr=zr, ud=ud, wd=wd,
                             placa=(pl.w, pl.h), chamine=achado.get("chamine", topo), moradora=achado.get("moradora")))
    return x1, tel


def oficio(prims, pegadas, figs, fumacas, chao_marcas, rng, semente=""):
    achado = {}

    def mora(chave, X, Y, Z=0):
        # gerador próprio (semente da rua + casa): a moradora não gasta o rng da rua, então o resto da rua não muda quando o elenco muda
        rm = np.random.default_rng(zlib.crc32(f"mora {semente} {chave}".encode("utf-8")))
        fig = (MORADORA[chave], int(rm.choice(POSES.get(chave, POSE))), 0, X + rm.uniform(-4, 4), Y, Z)
        figs.append(fig)
        achado["moradora"] = fig

    def chamine_da_forja(topo):
        fumacas.append(topo)
        achado["chamine"] = topo

    def fn(chave, x0, x1, yf, yb, w, g, zr, cor):
        achado.clear()
        if chave == "escriba":
            prims.append(caixa(x1 - 30, yf + 4, 0, x1 - 14, yf + 12, 12, "tabua", 4,
                               frente=tabuas(16, 12, rng, base=3), topo=tabuas(16, 8, rng, base=4)))
            for k, c in enumerate(("vermelho", "azul", "ocre")):
                prims.append(caixa(x1 - 28 + k * 4, yf + 6, 12, x1 - 25 + k * 4, yf + 10, 17 - k, c, 3))
            prims.append(caixa(x1 - 17, yf + 5, 12, x1 - 15, yf + 11, 13, "papel", 5))
            mora(chave, x1 - 38, yf + 10)
        elif chave == "barda":
            sx0 = x0 + int(0.44 * w)
            prims.append(caixa(sx0, yf + 2, 0, sx0 + 44, yf + 20, 6, "tabua", 3, frente=tabuas(44, 6, rng, base=2),
                               lado=tabuas(18, 6, rng, base=2), topo=tabuas(44, 18, rng, base=4, larg=5)))
            T = Tex(36, 16, cor, 4)
            for u in range(0, 36, 6):
                T.ret(u, 0, u + 3, 16, "papel", 5)
            T.ret(0, 0, 36, 2, lvl=3)
            uj = sx0 + 22
            prims.append(laje(uj - 18, uj + 18, yf, yf + 12, 66, 0, -0.55, 2, cor, 3, T))
            mora(chave, sx0 + 22, yf + 11, 6)
        elif chave == "professora":
            lou = Tex(24, 18, "lousa", 3)
            for u0, v0, u1, v1 in ((0, 0, 24, 2), (0, 16, 24, 18), (0, 0, 2, 18), (22, 0, 24, 18)):
                lou.ret(u0, v0, u1, v1, "tabua", 3)
            for v, (a, b) in zip((12, 9, 6), ((4, 18), (4, 14), (4, 16))):
                lou.ret(a, v, b, v + 1, "papel", 5)
            bx = x0 + 6
            prims.append(caixa(bx, yf + 6, 10, bx + 24, yf + 8, 28, "lousa", 3, frente=lou))
            for xx in (bx + 2, bx + 20):
                prims.append(caixa(xx, yf + 8, 0, xx + 2, yf + 10, 26, "tabua", 3))
            for k in range(2):
                by = yf + 8 + k * 10
                prims.append(caixa(x1 - 30, by, 7, x1 - 6, by + 5, 9, "tabua", 4))
                for xx in (x1 - 29, x1 - 9):
                    prims.append(caixa(xx, by + 1, 0, xx + 2, by + 4, 7, "madeira", 2))
            # campanário aberto, com o sino à vista
            xm, yc = (x0 + x1) / 2, (yb + yf) / 2
            prims.append(caixa(xm - 7, yc - 7, zr - 4, xm + 7, yc + 7, zr + 2, "pedra", 4,
                               frente=pedras(14, 6, rng, alt=3), lado=pedras(14, 6, rng, alt=3)))
            for dx, dy in ((-7, -7), (5, -7), (-7, 5), (5, 5)):
                prims.append(caixa(xm + dx, yc + dy, zr + 2, xm + dx + 2, yc + dy + 2, zr + 17, "madeira", 3))
            prims.append(caixa(xm - 7, yc - 7, zr + 16, xm + 7, yc + 7, zr + 18, "madeira", 2))
            prims.append(piramide(xm, yc, zr + 18, 9, 12, 4, "ardosia", 3, giro=-np.pi / 4))
            prims.append(caixa(xm - 0.5, yc - 0.5, zr + 12, xm + 0.5, yc + 0.5, zr + 16, "ferro", 2))
            prims.append(Elipsoide((xm, yc, zr + 9), (3.5, 3.5, 4.5), "ouro", 2))
            mora(chave, bx + 34, yf + 12)
        elif chave == "pintora":
            tela_p = Tex(18, 16, "azul", 5)
            tela_p.ret(0, 0, 18, 6, "verde", 4)
            tela_p.ret(3, 6, 10, 9, "verde", 3)
            tela_p.ret(12, 10, 15, 13, "ouro", 6)
            tela_p.ret(0, 0, 18, 1, "madeira", 2)
            tela_p.ret(0, 15, 18, 16, "madeira", 2)
            ex = x1 - 34
            prims.append(caixa(ex, yf + 8, 12, ex + 18, yf + 9, 28, "papel", 5, frente=tela_p))
            for xx in (ex + 2, ex + 14):
                prims.append(caixa(xx, yf + 9, 0, xx + 2, yf + 11, 30, "tabua", 3))
            prims.append(caixa(ex, yf + 9, 11, ex + 18, yf + 11, 12, "tabua", 3))
            for k, c in enumerate(("vermelho", "azul", "ouro")):
                prims.append(Cilindro(ex + 24 + k * 6, yf + 6, 2.5, 0, 5, c, 4))
            for k in range(int(rng.integers(2, 4))):
                q = Tex(14, 18, ("ocre", "vermelho", "azul")[k], 4)
                q.ret(0, 0, 14, 1, "madeira", 2)
                q.ret(2, 3, 12, 10, ("verde", "ocre", "papel")[k], 4)
                prims.append(caixa(x0 + 24 + k * 16, yf, 0, x0 + 38 + k * 16, yf + 2, 18 - k * 2, "papel", 4,
                                   frente=q))
            mora(chave, ex - 8, yf + 12)
        elif chave == "copista":
            # varal na altura da cabeça, com a corda caindo no meio e folhas escritas
            pa, pb = x0 + int(0.42 * w), x1 - 4

            def zc(xx):
                return 64 - 4 * np.sin(np.pi * (xx - pa) / (pb - pa))
            for xx in (pa, pb):
                prims.append(caixa(xx, yf + 8, 0, xx + 2, yf + 10, 66, "tabua", 3))
            for k in range(6):
                a, b = pa + (pb - pa) * k / 6, pa + (pb - pa) * (k + 1) / 6
                z = zc((a + b) / 2)
                prims.append(caixa(a, yf + 8.5, z, b, yf + 9.5, z + 1, "madeira", 2))
            for xx in np.arange(pa + 5, pb - 6, 8):
                z = zc(xx + 3) - int(rng.integers(0, 2))
                folha = Tex(6, 10, "papel", 5)
                for v in (2, 4, 6, 8):
                    folha.ret(1, v, int(rng.integers(3, 6)), v + 1, "madeira", 2)
                prims.append(caixa(xx, yf + 8, z - 11, xx + 6, yf + 9, z - 1, "papel", 5, frente=folha))
            lx = x0 + 6  # estante de leitura com o livro aberto
            prims.append(caixa(lx + 5, yf + 10, 0, lx + 8, yf + 13, 22, "madeira", 3))
            livro = Tex(14, 9, "papel", 6)
            livro.ret(6, 0, 8, 9, "madeira", 2)
            for v in (2, 4, 6):
                livro.ret(1, v, 5, v + 1, "madeira", 1)
                livro.ret(9, v, 13, v + 1, "madeira", 1)
            prims.append(laje(lx, lx + 14, yf + 8, yf + 17, 22, 0, -0.6, 2, "vermelho", 2, livro))
            caixote(prims, pb - 16, yf + 12, rng=rng)
            mora("copista", (pa + pb) / 2, yf + 16)
        elif chave == "ferreiro":
            # forja aberta na frente da casa, virada para a rua
            xa, xb = x1 - 50, x1 + 2
            prims.append(laje(xa, xb, yf, yf + 20, 60, 0, -0.45, 3, "madeira", 2, telhado(xb - xa, 21, "ardosia", rng)))
            for xx in (xa + 1, xb - 4):
                prims.append(caixa(xx, yf + 15, 0, xx + 3, yf + 18, 52, "madeira", 3))
            forno = pedras(22, 26, rng, alt=4)
            forno.ret(5, 3, 17, 16, "ferro", 0)
            forno.ret(6, 3, 16, 14, "brasa", 3)
            forno.ret(7, 3, 15, 10, "brasa", 5)
            forno.ret(8, 3, 14, 6, "brasa", 6)
            prims.append(caixa(x1 - 40, yf, 0, x1 - 18, yf + 12, 26, "pedra", 4, frente=forno,
                               lado=pedras(12, 26, rng, alt=4)))
            chamine_da_forja(chamine(prims, x1 - 34, yf + 1, 26, g + 34, rng))
            mora("ferreiro", x1 - 34, yf + 24)
            ax, ay = xa - 10, yf + 24
            prims.append(Cilindro(ax, ay, 6, 0, 10, "tabua", 3))
            prims.append(caixa(ax - 5, ay - 3, 10, ax + 5, ay + 3, 14, "ferro", 3))
            prims.append(caixa(ax - 9, ay - 4, 14, ax + 9, ay + 4, 19, "ferro", 4))
            prims.append(caixa(ax - 15, ay - 2, 16, ax - 9, ay + 2, 19, "ferro", 4))
            prims.append(caixa(ax - 2, ay - 4.5, 19, ax + 4, ay + 0, 20, "brasa", 5))
            barril(prims, x1 - 8, yf + 23, rng)
            prims.append(caixa(x1 - 16, yf + 13, 0, x1 - 13, yf + 15, 22, "madeira", 3))
            pegadas.append((x1 - 40, yf, x1 - 18, yf + 12))
            chao_marcas.append(("fuligem", xa, yf, xb, yf + 20))
            chao_marcas.append(("brilho", x1 - 42, yf + 12, x1 - 16, yf + 26))
        elif chave == "cozinha":
            cx, cy = x1 - 16, yf + 12
            prims.append(Elipsoide((cx, cy, 1), (11, 11, 3.5), "brasa", 4))
            caldo = Tex(17, 17, "ferro", 3)
            caldo.ret(3, 3, 14, 14, "verde", 4)
            caldo.ret(5, 6, 8, 8, "verde", 5)
            prims.append(Cilindro(cx, cy, 8, 3, 12, "ferro", 3, tampa=caldo))
            for xx in (cx - 10, cx + 9):
                prims.append(caixa(xx, cy - 1, 0, xx + 2, cy + 1, 22, "madeira", 2))
            prims.append(caixa(cx - 10, cy - 1, 20, cx + 11, cy + 1, 22, "madeira", 2))
            fumacas.append((cx, cy, 14))
            for k in range(int(rng.integers(2, 5))):
                barril(prims, x0 + 34 + k * 11, yf + 5, rng)
            saco(prims, x0 + 74, yf + 6)
            if rng.random() < 0.6:
                saco(prims, x0 + 80, yf + 10)
            mora(chave, cx - 18, cy + 4)
        elif chave == "cartazista":
            q = tabuas(40, 22, rng, base=3, larg=5)
            cartazes = [("azul", "ouro"), ("vermelho", "papel"), ("verde", "ocre"), ("roxo", "papel"),
                        ("ocre", "vermelho"), ("azul", "verde")]
            rng.shuffle(cartazes)
            for k, (c1, c2) in enumerate(cartazes):
                u, v = 3 + (k % 3) * 12, 3 + (k // 3) * 9
                q.ret(u, v, u + 10, v + 7, "papel", 6)
                q.ret(u + 1, v + 1, u + 9, v + 6, c1, 4)
                q.ret(u + 2, v + 1, u + 6, v + 3, c2, 5)
            bx = x0 - 4
            prims.append(caixa(bx, yf + 6, 14, bx + 40, yf + 9, 36, "tabua", 3, frente=q))
            for xx in (bx + 2, bx + 36):
                prims.append(caixa(xx, yf + 9, 0, xx + 3, yf + 12, 37, "madeira", 3))
            prims.append(laje(bx - 2, bx + 42, yf + 3, yf + 13, 38, 0, -0.4, 2, "madeira", 2,
                              telhado(44, 11, "ardosia", rng)))
            mora("cartazista", x0 + 30, yf + 16)
        if chave in ("copista", "ferreiro", "cartazista") and rng.random() < 0.5:
            caixote(prims, x0 - 12, yf - 14, rng=rng)
        return dict(achado)
    return fn


# ---------------------------------------------------------------- muralha, portões e a guarda
def telha_cone(cx, cy, z0, s):
    """Telha de cone de torre: fileiras pela altura, peças pelo ângulo."""
    def fn(P, nrm):
        f = np.floor((P[:, 2] - z0) / 3)
        a = np.floor((np.arctan2(P[:, 1] - cy, P[:, 0] - cx) + np.pi) * 7 + (f % 2) * 0.5)
        r = hsh(f, a, s=s)
        lv = 3 + (r > 0.8).astype(np.int16) - (r < 0.15).astype(np.int16)
        zf = (P[:, 2] - z0) % 3
        lv += (zf < 1).astype(np.int16) - (zf > 2).astype(np.int16)
        return np.full(len(P), ID["ardosia"], np.int16), lv
    return fn


def torre(prims, pegadas, x, y, r, h, rng, cor=None):
    rng = np.random.default_rng(zlib.crc32(f"torre {x:.0f},{y:.0f}".encode()))  # a pedra não muda quando a cidade cresce
    T = pedras(int(2 * np.pi * r) + 1, h, rng, alt=5, comp=(5, 10))
    for v in (int(h * 0.45), int(h * 0.75)):
        for u in (int(np.pi * r * 0.35), int(np.pi * r * 1.25)):
            T.ret(u, v, u + 2, v + 9, "ferro", 0)
    prims.append(Cilindro(x, y, r, 0, h, "pedra", 4, lado=T))
    prims.append(Cilindro(x, y, r + 2, h - 4, h + 4, "pedra", 4, lado=pedras(int(2 * np.pi * (r + 2)) + 1, 8, rng, alt=4)))
    alt = r * 1.9
    prims.append(piramide(x, y, h + 4, r + 3, alt, 8, "ardosia", 3, fn=telha_cone(x, y, h + 4, int(x + y))))
    if cor:
        prims.append(caixa(x - 0.5, y - 0.5, h + 4 + alt - 2, x + 0.5, y + 0.5, h + alt + 18, "madeira", 2))
        prims.append(caixa(x + 0.5, y - 0.5, h + alt + 10, x + 11, y + 0.5, h + alt + 17, cor, 4))
    pegadas.append((x - r, y - r, x + r, y + r))


def muro(prims, pegadas, x0, y0, x1, y1, rng, ameias, h=46):
    rng = np.random.default_rng(zlib.crc32(f"muro {x0:.0f},{y0:.0f},{x1:.0f},{y1:.0f}".encode()))
    w, d = int(x1 - x0), int(y1 - y0)
    prims.append(caixa(x0, y0, 0, x1, y1, h, "pedra", 4, frente=pedras(w, h, rng), lado=pedras(d, h, rng),
                       topo=Tex(w, d, "calcada", 4)))
    if ameias in ("x-", "x+"):
        xa = x0 if ameias == "x-" else x1 - 5
        for y in np.arange(y0 + 2, y1 - 6, 11):
            prims.append(caixa(xa, y, h, xa + 5, y + 6, h + 8, "pedra", 4))
    else:
        ya = y0 if ameias == "y-" else y1 - 5
        for x in np.arange(x0 + 2, x1 - 6, 11):
            prims.append(caixa(x, ya, h, x + 6, ya + 5, h + 8, "pedra", 4))
    pegadas.append((x0, y0, x1, y1))


def portao(prims, figs, pegadas, yrua, cor, rng, guarda=True, semente=""):
    """Portão da rua no muro oeste, torre da guarda com a bandeira do canal e a mesa onde ela confere o que entra.
    Devolve o quadro da guarda da entrada (ou None, no portão da rua futura)."""
    xa = MURO_O
    for y0 in (yrua - 4, yrua + 52):
        T = pedras(12, 80, rng, alt=5, comp=(5, 9))
        prims.append(caixa(xa, y0, 0, xa + 14, y0 + 12, 80, "pedra", 4, frente=T, lado=pedras(12, 80, rng)))
        pegadas.append((xa, y0, xa + 14, y0 + 12))
    viga = pedras(68, 14, rng, alt=4)
    prims.append(caixa(xa - 1, yrua - 5, 66, xa + 15, yrua + 65, 80, "pedra", 4, lado=viga, frente=pedras(16, 14, rng)))
    telhado_duas_aguas(prims, xa - 1, xa + 15, yrua - 5, yrua + 65, 80, "y", 0.9, "ardosia", rng,
                       lambda a, b: pedras(a, b, rng))
    band = Tex(14, 40, cor, 4)
    band.ret(0, 0, 14, 2, cor, 3)
    band.ret(0, 38, 14, 40, "ouro", 4)
    band.mapa(2, 16, ICONES["escudo"], cores_icone(cor))
    for v in range(5):
        band.ret(7 - (4 - v), v, 7 + (4 - v), v + 1, "vazio")
    prims.append(caixa(xa, yrua + 64, 24, xa + 14, yrua + 65, 64, cor, 4, frente=band))
    prims.append(caixa(xa + 15, yrua + 22, 40, xa + 16, yrua + 38, 66, cor, 3, lado=Tex(16, 26, cor, 3)))
    torre(prims, pegadas, xa + 7, yrua - 24, 15, 92, rng, cor)
    if guarda:  # mesa de conferência ao lado da guarda: pergaminhos e o carimbo
        prims.append(caixa(80, yrua + 8, 0, 96, yrua + 15, 14, "tabua", 4, frente=tabuas(16, 14, rng, base=3),
                           topo=tabuas(16, 7, rng, base=4), lado=tabuas(7, 14, rng, base=3)))
        prims.append(caixa(82, yrua + 9, 14, 89, yrua + 14, 15, "papel", 5))
        prims.append(caixa(91, yrua + 10, 14, 93, yrua + 12, 17, "vermelho", 3))
        rg = np.random.default_rng(zlib.crc32(f"mora {semente} guarda".encode("utf-8")))  # como mora(): não gasta o rng da rua
        fig = ("guarda", int(rg.choice(POSES["guarda"])), 0, 70, yrua + 14, 0)
        figs.append(fig)
        return fig


def bandeira(prims, x, y, cor):
    """Mastro com a bandeira do canal, na beira da rua."""
    prims.append(caixa(x - 1, y - 1, 0, x + 1, y + 1, 76, "madeira", 3))
    prims.append(caixa(x - 1.5, y - 1.5, 76, x + 1.5, y + 1.5, 79, "ouro", 4))
    prims.append(caixa(x + 1, y - 0.5, 72, x + 15, y + 0.5, 74, "madeira", 2))
    B = Tex(14, 32, cor, 4)
    B.ret(0, 30, 14, 32, "ouro", 4)
    B.mapa(2, 13, ICONES["escudo"], cores_icone(cor))
    for v in range(5):
        B.ret(7 - (4 - v), v, 7 + (4 - v), v + 1, "vazio")
    prims.append(caixa(x + 1, y - 0.5, 40, x + 15, y + 0.5, 72, cor, 4, frente=B))


def poco(prims, pegadas, x, y, rng):
    rng = np.random.default_rng(zlib.crc32(f"poco {x:.0f},{y:.0f}".encode()))
    T = pedras(int(2 * np.pi * 11) + 1, 12, rng, alt=4, comp=(4, 8))
    agua = Tex(23, 23, "pedra", 5)
    agua.ret(4, 4, 19, 19, "vidro", 3)
    prims.append(Cilindro(x, y, 11, 0, 12, "pedra", 4, lado=T, tampa=agua))
    for yy in (y - 10, y + 8):
        prims.append(caixa(x - 1, yy, 12, x + 1, yy + 2, 36, "madeira", 3))
    prims.append(laje(x - 9, x, y - 13, y + 13, 30, 0.7, 0, 2, "madeira", 2, telhado(26, 10, "telha", rng)))
    prims.append(laje(x, x + 9, y - 13, y + 13, 36.3, -0.7, 0, 2, "madeira", 2, telhado(26, 10, "telha", rng)))
    prims.append(Cilindro(x, y, 3, 18, 23, "tabua", 3))
    pegadas.append((x - 11, y - 11, x + 11, y + 11))


def folhagem(mat, s):
    def fn(P, nrm):
        q = np.floor(P / 3)
        r = hsh(q[:, 0], q[:, 1], q[:, 2], s=s)
        l = 3 + (r > 0.78).astype(np.int16) - (r < 0.2).astype(np.int16)
        return np.full(len(P), ID[mat], np.int16), l.astype(np.int16)
    return fn


def arvore(prims, x, y, rng, escala=1.0):
    if rng.random() < 0.3:
        h0 = 10 * escala
        prims.append(Cilindro(x, y, 2.5 * escala, 0, h0 + 6, "madeira", 3))
        s = int(rng.integers(1, 10 ** 6))
        for k, (rr, hh) in enumerate(((16, 24), (13, 22), (10, 20), (6, 16))):
            prims.append(piramide(x, y, h0 + k * 13 * escala, rr * escala, hh * escala, 9, "pinho", 3,
                                  giro=rng.random(), fn=folhagem("pinho", s + k)))
        return
    tronco = (16 + 8 * rng.random()) * escala
    prims.append(Cilindro(x, y, 3 * escala, 0, tronco + 8, "madeira", 3))
    s = int(rng.integers(1, 10 ** 6))
    for k in range(int(rng.integers(3, 6))):
        r = (11 + 8 * rng.random()) * escala
        cx = x + rng.uniform(-9, 9) * escala
        cy = y + rng.uniform(-9, 9) * escala
        cz = tronco + r * 0.7 + rng.uniform(0, 12) * escala
        prims.append(Elipsoide((cx, cy, cz), (r, r, r * 0.85), "folha", 3, folhagem("folha", s + k)))
