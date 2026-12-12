# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Texturas, ícones e tabelas do Reinado isométrico (código próprio, sem arte de fora)."""
import numpy as np

from .iso import BAYER, ID, Tex, ruido

ICONES = {  # 15 x 11, desenhados em cor sobre a placa clara
    "pena": ["............kk.", "..........kkwwk", ".........kwwwk.", "........kwwwk..", ".......kwwwk...",
             "......kwwk.....", ".....kwk.......", "....kk.........", "..kkkkk........", "..kbbbk........",
             "..kkkkk........"],
    "nota": ["......nnnnnnnn.", "......nnnnnnnn.", "......n......n.", "......n......n.", "......n......n.",
             "......n......n.", "...nnnn...nnnn.", "..nnnnn..nnnnn.", "..nnnnn..nnnnn.", "...nnn....nnn..",
             "..............."],
    "sino": [".......k.......", "......kgk......", ".....kGggk.....", "....kGggggk....", "....kGggggk....",
             "....kGggggk....", "...kGggggggk...", "..kGggggggggk..", "..kkkkkkkkkkk..", "......kgk......",
             ".......k......."],
    "paleta": ["....kkkkkk.....", "..kkPPPPPPkk...", ".kPPrrPPbbPPk..", ".kPPrrPPbbPPPk.", "kPPPPPPPPPkkPk.",
               "kPvvPPPPPk..kk.", "kPvvPPPyyPk....", ".kPPPPPyyPPk...", "..kkPPPPPPPk...", "....kkkkkkk....",
               "..............."],
    "letras": ["..kkkkkkkkkkk..", ".kwwwwwwwwwwwk.", "kwwnnnnnnnnwwwk", "kwwwwwwwwwwwwwk", "kwwnnnnnnwwwwwk",
               "kwwwwwwwwwwwwwk", ".kwwwwwwwwwwwk.", "..kkkkwwkkkkk..", "......kwk......", ".....kk........",
               "..............."],
    "martelo": [".......kkkkkk..", ".......kLLLKk..", ".......kkkkkk..", ".........pk....", "........pk.....",
                ".......pk......", ".kkkkkkkkkkkk..", "kLLLLLLLLLKKk..", ".kkKKKKKKkkk...", "....kKKKk......",
                "..kkkkkkkkk...."],
    "panela": ["....s...s......", ".....s...s.....", "....s...s......", "...............", ".kkkkkkkkkkkk..",
               "kKLLLLKKKKKKKk.", ".kKLKKKKKKKKk..", ".kKKKKKKKKKKk..", "..kkkkkkkkkk...", "...o.oOo.o.....",
               "..ooOOOOOoo...."],
    "quadro": ["kkkkkkkkkkkkkkk", "kgggggggggggggk", "kgbbbbbbbbbyygk", "kgbbbbbbbbbyygk", "kgbbbbbbbbbbbgk",
               "kgbbbvbbbbbbbgk", "kgbbvvvbbbvbbgk", "kgbvvvvvvvvvbgk", "kgvvvvvvvvvvvgk", "kgggggggggggggk",
               "kkkkkkkkkkkkkkk"],
    "obra": ["......k........", ".....kKk.......", "....kKKKk......", "...kKKKKKk.....", "..kKKKKKKKk....",
             ".kkkkkkkkkkk...", "..kpppppppk..g.", "..kpppppppk.ggg", "..kppkkpppk..g.", "..kppkkpppk....",
             "..kkkkkkkkk...."],  # casa nova: a rua do próximo canal
    "escudo": ["kkkkkkkkk", "kcccgccck", "kcccgccck", "kcgggggck", "kcccgccck", ".kccgcck.", "..kcgck..", "...kkk..."],
}


def cores_icone(cor):
    return {"k": ("ferro", 1), "K": ("ferro", 3), "L": ("ferro", 5), "w": ("papel", 6), "n": ("madeira", 1),
            "g": ("ouro", 4), "G": ("ouro", 6), "y": ("ouro", 6), "r": ("vermelho", 4), "b": ("azul", 4),
            "v": ("verde", 4), "p": ("tabua", 4), "P": ("tabua", 5), "s": ("fumaca", 3), "o": ("brasa", 4),
            "O": ("brasa", 5), "c": (cor, 4)}


# ---------------------------------------------------------------- acaso determinístico
M32 = np.uint64(0xFFFFFFFF)


@np.errstate(over="ignore")
def hsh(*vs, s=0):
    x = np.uint64((s * 747796405 + 2891336453) & 0xFFFFFFFF)
    for v in vs:
        v = np.asarray(v).astype(np.int64).astype(np.uint64)
        x = (x * np.uint64(31) + v * np.uint64(374761393) + np.uint64(668265263)) & M32
        x = ((x ^ (x >> np.uint64(15))) * np.uint64(2246822519)) & M32
    x = x ^ (x >> np.uint64(13))
    return (x & np.uint64(0xFFFF)).astype(np.float64) / 65536.0


def vruido(X, Y, esc, s):
    x, y = X / esc, Y / esc
    xi, yi = np.floor(x), np.floor(y)
    fx, fy = x - xi, y - yi
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b, c, d = hsh(xi, yi, s=s), hsh(xi + 1, yi, s=s), hsh(xi, yi + 1, s=s), hsh(xi + 1, yi + 1, s=s)
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy


def bay(w, h):
    return BAYER[np.arange(w)[:, None] % 4, np.arange(h)[None, :] % 4]


# ---------------------------------------------------------------- texturas
def reboco(w, h, rng, base=4, mat="reboco"):
    T = Tex(w, h, mat, base)
    n = ruido(T.w, T.h, 6, rng) + bay(T.w, T.h) * 0.3
    T.l[n < 0.38] -= 1
    T.l[n > 1.08] += 1
    T.l[rng.random((T.w, T.h)) < 0.015] -= 1
    return T


def pedras(w, h, rng, base=4, alt=5, comp=(6, 13), mat="pedra"):
    T = Tex(w, h, mat, base)
    v = 0
    while v < T.h:
        a = alt + int(rng.integers(-1, 2))
        u = -int(rng.integers(0, comp[1]))
        while u < T.w:
            c = int(rng.integers(*comp))
            tom = base + int(rng.choice([-1, 0, 0, 1]))
            T.ret(u, v, u + c, v + a, lvl=tom)
            T.ret(u, v + a - 1, u + c, v + a, lvl=tom + 1)
            T.ret(u, v, u + 1, v + a, lvl=base - 2)
            u += c
        T.ret(0, v, T.w, v + 1, lvl=base - 2)
        v += a
    return T


def tabuas(w, h, rng, mat="tabua", base=3, larg=4):
    T = Tex(w, h, mat, base)
    for u in range(0, T.w, larg):
        T.ret(u, 0, u + larg, T.h, dl=int(rng.choice([-1, 0, 0, 1])))
        T.ret(u, 0, u + 1, T.h, lvl=base - 2)
    return T


def linha(T, u0, v0, u1, v1, mat, lvl, esp=2):
    n = int(max(abs(u1 - u0), abs(v1 - v0))) + 1
    for k in range(n):
        f = k / max(n - 1, 1)
        u, v = round(u0 + (u1 - u0) * f), round(v0 + (v1 - v0) * f)
        T.ret(u, v, u + esp, v + 1, mat, lvl)


def janela(T, u, v, w=12, h=15, postigo=None, acesa=False, lp=5):
    if postigo:
        for uu in (u - 1 - lp, u + w + 1):
            T.ret(uu, v - 1, uu + lp, v + h + 1, postigo, 3)
            T.ret(uu + lp // 2, v - 1, uu + lp // 2 + 1, v + h + 1, lvl=2)
            T.ret(uu, v + h, uu + lp, v + h + 1, lvl=4)
            T.ret(uu, v - 1, uu + lp, v, lvl=2)
    T.ret(u - 1, v - 1, u + w + 1, v + h + 1, "madeira", 2)
    if acesa:
        T.ret(u, v, u + w, v + h, "brasa", 3)
        T.ret(u + 1, v, u + w - 1, v + h // 2, lvl=4)
    else:
        T.ret(u, v, u + w, v + h, "vidro", 2)
        T.ret(u, v + h - 4, u + w, v + h, lvl=3)
        T.px(u + 1, v + h - 2, lvl=5)
        T.px(u + 2, v + h - 3, lvl=4)
    T.ret(u + w // 2, v, u + w // 2 + 1, v + h, "madeira", 2)
    T.ret(u, v + h // 2, u + w, v + h // 2 + 1, "madeira", 2)
    T.ret(u - 1, v - 5, u + w + 1, v - 3, dl=-1)
    T.ret(u - 2, v - 3, u + w + 2, v - 1, "pedra", 5)
    T.ret(u - 2, v - 3, u + w + 2, v - 2, lvl=4)


def porta(T, u, w=18, h=40, mat="tabua", moldura="pedra"):
    T.ret(u - 2, 0, u + w + 2, h + 2, moldura, 4)
    T.ret(u - 2, h + 1, u + w + 2, h + 2, lvl=5)
    T.ret(u, 0, u + w, h, mat, 3)
    for x in range(u + 4, u + w, 4):
        T.ret(x, 0, x + 1, h, lvl=2)
    T.ret(u, h - 3, u + w, h, lvl=2)
    for k, dd in enumerate((4, 2, 1)):
        T.ret(u, h - 1 - k, u + dd, h - k, moldura, 4)
        T.ret(u + w - dd, h - 1 - k, u + w, h - k, moldura, 4)
    T.ret(u + 1, 8, u + w - 4, 9, "ferro", 2)
    T.ret(u + 1, h - 11, u + w - 4, h - 10, "ferro", 2)
    T.px(u + w - 4, h // 2, "ouro", 5)
    T.ret(u - 3, 0, u + w + 3, 1, "pedra", 3)


def placa(icone, cor):
    """Placa clara com o ícone do ofício, para pendurar na frente da porta."""
    lin = ICONES[icone]
    w, h = len(lin[0]) + 4, len(lin) + 4
    T = Tex(w, h, "madeira", 2)
    T.ret(1, 1, w - 1, h - 1, "papel", 5)
    T.ret(1, h - 2, w - 1, h - 1, lvl=6)
    T.ret(1, 1, w - 1, 2, lvl=4)
    T.mapa(2, 2, lin, cores_icone(cor))
    return T


def telhado(w, h, mat, rng):
    T = Tex(w, h, mat, 3)
    U, V = np.meshgrid(np.arange(T.w), np.arange(T.h), indexing="ij")
    if mat == "palha":
        col = np.repeat(rng.random(T.w // 2 + 1), 2)[:T.w, None]
        T.l += np.round((col - 0.5) * 2.2).astype(np.int16)
        fila = np.repeat(rng.integers(0, 3, T.w // 3 + 1), 3)[:T.w, None]  # fileiras tortas, não xadrez
        T.l[((V + fila) % 7) == 6] -= 1
        T.l[V < 2] = 2
        T.l[V == 2] = 4
        musgo = ruido(T.w, T.h, 5, rng) > 0.9
        T.m[musgo], T.l[musgo] = ID["folha"], 4
    else:
        fila, larg = {"telha": (3, 5), "telha_laranja": (3, 5), "tabuinha": (4, 4)}.get(mat, (3, 7))
        f = V // fila
        off = (f % 2) * (larg // 2)
        peca = (U + off) // larg
        r = hsh(f, peca, s=7)
        T.l += (r > 0.8).astype(np.int16) - (r < 0.15).astype(np.int16)
        T.l[V % fila == 0] += 1
        T.l[V % fila == fila - 1] -= 1
        T.l[((U + off) % larg == 0) & (V % fila != 0)] -= 1
        T.l[V < 1] = 2
    return T


def parede(tipo, w, h, rng, reb="reboco", ped="pedra"):
    if tipo == "pedra":
        return pedras(w, h, rng, mat=ped)
    T = tabuas(w, h, rng) if tipo == "tabua" else reboco(w, h, rng, mat=reb)
    P = pedras(w, 8, rng, mat=ped)
    T.m[:, :8], T.l[:, :8] = P.m, P.l
    T.ret(0, 8, T.w, 10, "madeira", 3)
    T.ret(0, 0, 2, T.h, "madeira", 3)
    T.ret(T.w - 2, 0, T.w, T.h, "madeira", 3)
    return T


def enxaimel(w, h, rng, janelas=(), acesas=(), postigo=None, vao=22, reb="reboco", mad=3):
    T = reboco(w, h, rng, mat=reb)
    n = max(1, round((T.w - 3) / vao))
    xs = [round(i * (T.w - 3) / n) for i in range(n + 1)]
    for k, (a, b) in enumerate(zip(xs[:-1], xs[1:])):
        if k in janelas:
            c = (a + b + 3) // 2
            janela(T, c - 5, 13, 10, 14, postigo, k in acesas, lp=3)
        elif rng.random() < 0.75:
            if rng.random() < 0.5:
                linha(T, a + 3, 3, b - 2, T.h - 4, "madeira", mad)
            else:
                linha(T, b - 2, 3, a + 3, T.h - 4, "madeira", mad)
    for u in xs:
        T.ret(u, 0, u + 3, T.h, "madeira", mad)
        T.ret(u, 0, u + 1, T.h, lvl=mad + 1)
        T.ret(u + 2, 0, u + 3, T.h, lvl=mad - 1)
    T.ret(0, 0, T.w, 4, "madeira", mad)
    T.ret(0, 3, T.w, 4, lvl=mad + 1)
    T.ret(0, T.h - 3, T.w, T.h, "madeira", mad)
    T.ret(0, T.h - 1, T.w, T.h, lvl=mad + 1)
    return T


def empena(w, h, rng, acesa=False, reb="reboco", mad=3):
    T = reboco(w, h, rng, mat=reb)
    c = T.w // 2
    T.ret(0, 0, T.w, 3, "madeira", mad)
    T.ret(0, h // 3, T.w, h // 3 + 3, "madeira", mad)
    T.ret(c - 1, 0, c + 2, T.h, "madeira", mad)
    T.ret(c - 1, 0, c, T.h, lvl=mad + 1)
    if h > 34:
        janela(T, c - 4, h // 3 + 7, 8, 9, None, acesa)
    linha(T, 2, 3, c - 2, h // 3, "madeira", mad)
    linha(T, T.w - 4, 3, c + 2, h // 3, "madeira", mad)
    return T
