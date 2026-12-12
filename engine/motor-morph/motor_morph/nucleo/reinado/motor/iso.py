# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Motor de desenho isométrico em pixel art, por código (teste do Reinado, 03/12/2026).

Cada pixel da tela é um raio na direção (1, 1, 1); tudo na cena é sólido convexo (planos), cilindro ou elipsoide.
Luz única de cima e da esquerda; sombra por mapa de luz; contorno seletivo (a borda escurece na própria cor).
Cada material é uma rampa de 7 tons, então a imagem final só usa cores da paleta.
Desenho leve: roda no processador em segundos, sem placa de vídeo.
"""
import numpy as np
from PIL import Image

# ---------------------------------------------------------------- paleta: 7 tons por material, do escuro ao claro
RAMPAS = {
    "grama":   "#121a16 #1b2a1e #283a24 #3a4d2a #526231 #6b793a #899246",
    "terra":   "#211817 #372823 #513b2e #6c5139 #886a49 #a2845c #bea275",
    "calcada": "#1c181c #2d2628 #433836 #5c4f48 #78695c #948470 #b2a189",
    "pedra":   "#1b1a22 #2c2a33 #433f48 #5f5960 #7f7778 #a19893 #c5bcb1",
    "reboco":  "#2a1f22 #493734 #6d5650 #977e6b #bca385 #d8c29f #ece0c0",
    "reboco_ocre":   "#2a2018 #4a3a26 #6e5835 #977a48 #bc9d5e #d6b977 #ead092",
    "reboco_rosa":   "#2a1c1e #4a302f #6e4943 #966356 #b98069 #d39d82 #e8bba0",
    "reboco_branco": "#24232a #403e45 #625f63 #8a8684 #b0aca5 #cfcbc2 #e9e6dc",
    "reboco_salvia": "#1d211c #333a30 #4d5747 #6a755f #889379 #a5ae94 #c3c9af",
    "arenito": "#1f1a17 #332b25 #4d4137 #6b5a4a #8b765f #a99377 #c6b394",
    "madeira": "#120b0e #201418 #33211e #4a2f27 #644031 #80553e #9d6d4d",
    "tabua":   "#1a0f0e #2d1b16 #46291e #613a27 #7d4d31 #98643e #b17e4f",
    "telha":   "#1c1115 #331a1c #4d2724 #69362d #844838 #9c5e48 #b27b60",
    "ardosia": "#13141c #1e2029 #2c2f39 #3d414b #52565f #6c6f76 #8b8d90",
    "palha":   "#21170f #392917 #553f1e #735827 #917233 #ac8d44 #c5a95d",
    "tabuinha": "#17120f #29201a #3d3026 #544233 #6c5541 #846a52 #9f8467",
    "telha_laranja": "#22120c #3d1e13 #5c2d1a #7c3f22 #9b542d #b46d3c #c98b55",
    "folha":   "#0d1511 #142219 #1c301f #284224 #385628 #4c6b2d #658337",
    "pinho":   "#0b1314 #10201e #172f25 #1f3f2b #2b5132 #3b653b #527a45",
    "vermelho": "#1d0c12 #34131a #511c22 #712829 #8e3931 #a85140 #c06f55",
    "azul":    "#0e1020 #161b33 #212848 #2d385e #3d4c76 #53648d #7085a5",
    "verde":   "#0e1712 #16251b #1f3623 #2a4a2b #385f34 #4b7640 #658f51",
    "ocre":    "#1e140c #352312 #523519 #704a20 #8e6129 #a97b37 #c3994e",
    "roxo":    "#150e1c #24172f #352145 #4a2d5c #603d73 #79528b #9670a3",
    "turquesa": "#0a1517 #10242a #17373d #205051 #2d6a66 #42867c #62a394",
    "laranja": "#221109 #3e1d0e #5f2c12 #823d17 #a3521e #be6d2c #d48e45",
    "ferro":   "#0e0e13 #18181f #25252e #363640 #4b4b55 #64646e #84848b",
    "ouro":    "#1f140a #3a2510 #5c3b14 #83551b #a77225 #c79438 #e2b956",
    "papel":   "#2a2322 #4a3d38 #6f6056 #968574 #bcac96 #d9ccb4 #f1e9d6",
    "vidro":   "#0b0b13 #121420 #1a1f2e #252d3f #334054 #475569 #637287",
    "lousa":   "#0b0f0e #111917 #172420 #1e2f29 #2a3d35 #3d5148 #5c7066",
    "brasa":   "#3d1410 #6e2316 #a8401d #d9692a #f2983d #fcc661 #fff0b0",
    "fumaca":  "#363a44 #4b505b #626873 #7b818b #959ba3 #b0b5bb #cbd0d4",
}
NOMES = list(RAMPAS)
ID = {n: i for i, n in enumerate(NOMES)}
TABELA = np.array([[[int(c[k:k + 2], 16) for k in (1, 3, 5)] for c in RAMPAS[n].split()] for n in NOMES], np.uint8)
EMISSIVO = np.zeros(len(NOMES), bool)
EMISSIVO[ID["brasa"]] = True

CAM = np.array([1.0, 1.0, 1.0])
LUZ = np.array([-0.6, 0.3, 0.75])  # sol baixo a oeste: a sombra corre ao longo da rua, não por cima dela
LUZ /= np.linalg.norm(LUZ)
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16.0


def tela_de(X, Y, Z=0.0):
    """Ponto do mundo -> ponto da tela (antes do deslocamento da tela)."""
    return X - Y, (X + Y) / 2.0 - Z


def ruido(w, h, esc, rng):
    """Ruído suave em [0, 1), forma (w, h)."""
    a, b = w // esc + 2, h // esc + 2
    g = Image.fromarray(rng.random((a, b)).astype(np.float32))
    return np.asarray(g.resize((b * esc, a * esc), Image.BILINEAR))[:w, :h]


# ---------------------------------------------------------------- textura: material e tom por texel (u para a direita, v para cima)
class Tex:
    def __init__(s, w, h, mat, lvl=3):
        s.m = np.full((int(w), int(h)), ID[mat], np.int16)
        s.l = np.full((int(w), int(h)), lvl, np.int16)

    @property
    def w(s):
        return s.m.shape[0]

    @property
    def h(s):
        return s.m.shape[1]

    def ret(s, u0, v0, u1, v1, mat=None, lvl=None, dl=0):
        u0, v0, u1, v1 = (int(round(x)) for x in (u0, v0, u1, v1))
        u0, v0, u1, v1 = max(u0, 0), max(v0, 0), min(u1, s.w), min(v1, s.h)
        if u0 >= u1 or v0 >= v1:
            return
        if mat is not None:
            s.m[u0:u1, v0:v1] = -1 if mat == "vazio" else ID[mat]
        if lvl is not None:
            s.l[u0:u1, v0:v1] = lvl
        s.l[u0:u1, v0:v1] += dl

    def px(s, u, v, mat=None, lvl=None, dl=0):
        s.ret(u, v, u + 1, v + 1, mat, lvl, dl)

    def mapa(s, u0, v0, linhas, cores):
        """Desenha um pequeno bitmap (linhas de cima para baixo); cores: letra -> (material, tom)."""
        for r, linha in enumerate(linhas):
            for c, ch in enumerate(linha):
                if ch in cores:
                    mat, lv = cores[ch]
                    s.px(u0 + c, v0 + len(linhas) - 1 - r, mat, lv)


# ---------------------------------------------------------------- formas
class Forma:
    tex = None
    mat = 0
    lvl = 3

    fn = None

    def pinta(s, P, nrm, face):
        if s.fn:
            return s.fn(P, nrm)
        m = np.full(len(P), s.mat, np.int16)
        l = np.full(len(P), s.lvl, np.int16)
        for f, (o, au, av, T, laco) in (s.tex or {}).items():
            sel = face == f
            if not sel.any():
                continue
            q = P[sel] - o
            u = np.floor(q @ au).astype(int)
            v = np.floor(q @ av).astype(int)
            if laco:
                u %= T.w
            u, v = np.clip(u, 0, T.w - 1), np.clip(v, 0, T.h - 1)
            m[sel], l[sel] = T.m[u, v], T.l[u, v]
        return m, l


class Solido(Forma):
    """Sólido convexo: n·P <= c para cada plano. Faces numeradas pela ordem dos planos."""

    def __init__(s, planos, lo, hi, mat, lvl=3, tex=None, fn=None):
        s.fn = fn
        n = np.array([p[0] for p in planos], float)
        c = np.array([p[1] for p in planos], float)
        k = np.linalg.norm(n, axis=1)
        s.n, s.c = n / k[:, None], c / k
        s.lo, s.hi = np.array(lo, float), np.array(hi, float)
        s.mat, s.lvl, s.tex = ID[mat], lvl, tex

    def cruza(s, B, d):
        nd = s.n @ d
        lim = s.c[None, :] - B @ s.n.T
        sobe, desce = nd > 1e-9, nd < -1e-9
        tu = lim[:, sobe] / nd[sobe]
        tmax = tu.min(1)
        face = np.flatnonzero(sobe)[tu.argmin(1)]
        ok = np.ones(len(B), bool)
        if desce.any():
            ok &= (lim[:, desce] / nd[desce]).max(1) <= tmax + 1e-9
        par = ~(sobe | desce)
        if par.any():
            ok &= (lim[:, par] >= -1e-9).all(1)
        return ok, tmax, s.n[face], face


class Cilindro(Forma):
    """Cilindro em pé. Face 0 = lado, 1 = tampa. Textura do lado: u = ângulo x raio (dá a volta), v = altura."""

    def __init__(s, cx, cy, r, z0, z1, mat, lvl=3, lado=None, tampa=None):
        s.cx, s.cy, s.r, s.z0, s.z1 = cx, cy, r, z0, z1
        s.lo, s.hi = np.array([cx - r, cy - r, z0]), np.array([cx + r, cy + r, z1])
        s.mat, s.lvl, s.lado, s.tampa = ID[mat], lvl, lado, tampa

    def cruza(s, B, d):
        ox, oy = B[:, 0] - s.cx, B[:, 1] - s.cy
        a = d[0] ** 2 + d[1] ** 2
        b = 2 * (ox * d[0] + oy * d[1])
        c = ox ** 2 + oy ** 2 - s.r ** 2
        disc = b * b - 4 * a * c
        sq = np.sqrt(np.maximum(disc, 0))
        t1, t2 = (-b - sq) / (2 * a), (-b + sq) / (2 * a)
        tz0, tz1 = (s.z0 - B[:, 2]) / d[2], (s.z1 - B[:, 2]) / d[2]
        lo, hi = np.maximum(t1, tz0), np.minimum(t2, tz1)
        ok = (disc >= 0) & (lo <= hi)
        topo = tz1 < t2
        P = B + hi[:, None] * d
        nrm = np.zeros_like(P)
        nrm[:, 0], nrm[:, 1] = (P[:, 0] - s.cx) / s.r, (P[:, 1] - s.cy) / s.r
        nrm[topo] = (0, 0, 1)
        return ok, hi, nrm, topo.astype(int)

    def pinta(s, P, nrm, face):
        m = np.full(len(P), s.mat, np.int16)
        l = np.full(len(P), s.lvl, np.int16)
        for f, T in ((0, s.lado), (1, s.tampa)):
            sel = face == f
            if T is None or not sel.any():
                continue
            dx, dy = P[sel, 0] - s.cx, P[sel, 1] - s.cy
            if f == 0:
                u = np.floor((np.arctan2(dy, dx) + np.pi) * s.r).astype(int) % T.w
                v = np.clip(np.floor(P[sel, 2] - s.z0).astype(int), 0, T.h - 1)
            else:
                u = np.clip(np.floor(dx + s.r).astype(int), 0, T.w - 1)
                v = np.clip(np.floor(dy + s.r).astype(int), 0, T.h - 1)
            m[sel], l[sel] = T.m[u, v], T.l[u, v]
        return m, l


class Elipsoide(Forma):
    """Elipsoide; `pinta_fn(P, nrm)` opcional para folhagem e afins."""

    def __init__(s, c, r, mat, lvl=3, pinta_fn=None):
        s.cc, s.r = np.array(c, float), np.array(r, float)
        s.lo, s.hi = s.cc - s.r, s.cc + s.r
        s.mat, s.lvl, s.fn = ID[mat], lvl, pinta_fn

    def cruza(s, B, d):
        q, dd = (B - s.cc) / s.r, d / s.r
        a = dd @ dd
        b = 2 * q @ dd
        c = (q * q).sum(1) - 1
        disc = b * b - 4 * a * c
        t = (-b + np.sqrt(np.maximum(disc, 0))) / (2 * a)
        P = B + t[:, None] * d
        nrm = (P - s.cc) / s.r ** 2
        nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9
        return disc >= 0, t, nrm, np.zeros(len(B), int)

    def pinta(s, P, nrm, face):
        if s.fn:
            return s.fn(P, nrm)
        return np.full(len(P), s.mat, np.int16), np.full(len(P), s.lvl, np.int16)


# ---------------------------------------------------------------- construtores de sólidos
def caixa(x0, y0, z0, x1, y1, z1, mat, lvl=3, frente=None, lado=None, topo=None, tras=None, esq=None):
    """Caixa. Faces: 0 -X, 1 +X (lado), 2 -Y, 3 +Y (frente), 4 baixo, 5 topo."""
    tex = {}
    if frente is not None:
        tex[3] = ((x0, y1, z0), (1, 0, 0), (0, 0, 1), frente, False)
    if lado is not None:
        tex[1] = ((x1, y0, z0), (0, 1, 0), (0, 0, 1), lado, False)
    if topo is not None:
        tex[5] = ((x0, y0, z1), (1, 0, 0), (0, 1, 0), topo, False)
    if tras is not None:
        tex[2] = ((x0, y0, z0), (1, 0, 0), (0, 0, 1), tras, False)
    if esq is not None:
        tex[0] = ((x0, y0, z0), (0, 1, 0), (0, 0, 1), esq, False)
    tex = {f: (np.array(o, float), np.array(a, float), np.array(b, float), T, w) for f, (o, a, b, T, w) in tex.items()}
    planos = [((-1, 0, 0), -x0), ((1, 0, 0), x1), ((0, -1, 0), -y0), ((0, 1, 0), y1), ((0, 0, -1), -z0), ((0, 0, 1), z1)]
    return Solido(planos, (x0, y0, z0), (x1, y1, z1), mat, lvl, tex)


def piramide(cx, cy, z0, raio, altura, lados, mat, lvl=3, giro=0.0, fn=None):
    """Pirâmide de `lados` faces (telhado de torre). Face i = lado i; última = base."""
    planos = []
    for i in range(lados):
        a = giro + 2 * np.pi * (i + 0.5) / lados
        n = np.array([np.cos(a) * altura, np.sin(a) * altura, raio])
        planos.append((n, n @ np.array([cx, cy, z0 + altura])))
    planos.append(((0, 0, -1), -z0))
    R = raio / np.cos(np.pi / lados)
    return Solido(planos, (cx - R, cy - R, z0), (cx + R, cy + R, z0 + altura), mat, lvl, fn=fn)


def solido_tex(planos, lo, hi, mat, lvl=3, tex=None):
    tex = {f: (np.array(o, float), np.array(a, float), np.array(b, float), T, w) for f, (o, a, b, T, w) in (tex or {}).items()}
    return Solido(planos, lo, hi, mat, lvl, tex)


def _cantos(lo, hi):
    return np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])


# ---------------------------------------------------------------- tela e mapa de luz
class Tela:
    """Pixel (i, j): sx = x0 + i + .5, sy = y0 + j + .5. O chão (z = 0) já vem desenhado com t = 0."""

    def __init__(s, x0, y0, w, h):
        s.x0, s.y0, s.W, s.H = x0, y0, w, h
        s.t = np.zeros((h, w), np.float32)
        s.m = np.zeros((h, w), np.int16)
        s.l = np.zeros((h, w), np.int16)
        s.ndl = np.full((h, w), LUZ[2], np.float32)
        s.pid = np.zeros((h, w), np.int32)
        s.P = s.base(0, w, 0, h).reshape(h, w, 3).astype(np.float32)

    def base(s, i0, i1, j0, j1):
        SX, SY = np.meshgrid(s.x0 + np.arange(i0, i1) + 0.5, s.y0 + np.arange(j0, j1) + 0.5)
        return np.stack([SY + SX / 2, SY - SX / 2, np.zeros_like(SX)], -1).reshape(-1, 3)

    def caixa_tela(s, lo, hi):
        c = _cantos(lo, hi)
        sx, sy = tela_de(c[:, 0], c[:, 1], c[:, 2])
        i0, i1 = int(np.floor(sx.min() - s.x0)) - 1, int(np.ceil(sx.max() - s.x0)) + 1
        j0, j1 = int(np.floor(sy.min() - s.y0)) - 1, int(np.ceil(sy.max() - s.y0)) + 1
        return max(i0, 0), min(i1, s.W), max(j0, 0), min(j1, s.H)

    def desenha(s, formas):
        for k, f in enumerate(formas, 1):
            i0, i1, j0, j1 = s.caixa_tela(f.lo, f.hi)
            if i0 >= i1 or j0 >= j1:
                continue
            B = s.base(i0, i1, j0, j1)
            ok, t, nrm, face = f.cruza(B, CAM)
            tb = s.t[j0:j1, i0:i1].reshape(-1)
            idx = np.flatnonzero(ok & (t > tb + 1e-4))
            if not len(idx):
                continue
            P = B[idx] + t[idx, None] * CAM
            m, l = f.pinta(P, nrm[idx], face[idx])
            v = m >= 0
            idx, P, m, l, n = idx[v], P[v], m[v], l[v], nrm[idx][v]
            r, c = j0 + idx // (i1 - i0), i0 + idx % (i1 - i0)
            s.t[r, c], s.m[r, c], s.l[r, c] = t[idx], m, l
            s.ndl[r, c], s.pid[r, c], s.P[r, c] = n @ LUZ, k, P

    def chao(s, fn):
        sel = s.pid == 0
        m, l = fn(s.P[sel][:, 0], s.P[sel][:, 1])
        s.m[sel], s.l[sel] = m, l


class MapaLuz:
    def __init__(s, formas, vies=1.6):
        s.e1 = np.cross(LUZ, (0, 0, 1.0))
        s.e1 /= np.linalg.norm(s.e1)
        s.e2 = np.cross(LUZ, s.e1)
        s.vies = vies
        uv = np.array([[c @ s.e1, c @ s.e2] for f in formas for c in _cantos(f.lo, f.hi)])
        s.u0, s.v0 = np.floor(uv.min(0)) - 2
        s.nu, s.nv = (np.ceil(uv.max(0)) + 2 - (s.u0, s.v0)).astype(int)
        s.t = np.full((s.nv, s.nu), -np.inf, np.float32)
        for f in formas:
            c = _cantos(f.lo, f.hi)
            u, v = c @ s.e1 - s.u0, c @ s.e2 - s.v0
            i0, i1, j0, j1 = int(u.min()) - 1, int(u.max()) + 2, int(v.min()) - 1, int(v.max()) + 2
            i0, j0, i1, j1 = max(i0, 0), max(j0, 0), min(i1, s.nu), min(j1, s.nv)
            U, V = np.meshgrid(s.u0 + np.arange(i0, i1) + 0.5, s.v0 + np.arange(j0, j1) + 0.5)
            B = U.reshape(-1, 1) * s.e1 + V.reshape(-1, 1) * s.e2
            ok, t, nrm, face = f.cruza(B, LUZ)
            idx = np.flatnonzero(ok)
            if not len(idx):
                continue
            m, _ = f.pinta(B[idx] + t[idx, None] * LUZ, nrm[idx], face[idx])
            idx = idx[m >= 0]
            r, cc = j0 + idx // (i1 - i0), i0 + idx % (i1 - i0)
            np.maximum.at(s.t, (r, cc), t[idx].astype(np.float32))

    def sombra(s, P):
        P = P.reshape(-1, 3)
        i = np.floor(P @ s.e1 - s.u0).astype(int)
        j = np.floor(P @ s.e2 - s.v0).astype(int)
        dentro = (i >= 0) & (i < s.nu) & (j >= 0) & (j < s.nv)
        out = np.zeros(len(P), bool)
        out[dentro] = s.t[j[dentro], i[dentro]] > P[dentro] @ LUZ + s.vies
        return out


# ---------------------------------------------------------------- acabamento: luz, sombra, contorno, cor
def acabamento(tela, luz):
    H, W = tela.H, tela.W
    sombra = luz.sombra(tela.P).reshape(H, W)
    ndl = tela.ndl
    lv = np.where(ndl > 0.65, 1, np.where(ndl > 0.15, 0, -1))
    lv = np.where(sombra, -1, lv)
    L = tela.l + lv
    # contorno seletivo: a borda de um objeto na frente de algo bem mais distante escurece um tom
    D = tela.P.sum(-1)
    borda = np.zeros((H, W), bool)
    for dj, di in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        Dn = np.full((H, W), -1e9, np.float32)
        pn = np.full((H, W), -1, np.int32)
        sj = slice(max(dj, 0), H + min(dj, 0))
        si = slice(max(di, 0), W + min(di, 0))
        tj = slice(max(-dj, 0), H + min(-dj, 0))
        ti = slice(max(-di, 0), W + min(-di, 0))
        Dn[tj, ti], pn[tj, ti] = D[sj, si], tela.pid[sj, si]
        borda |= (pn != tela.pid) & (Dn < D - 6)
    L -= (borda & (tela.pid > 0)).astype(np.int16)
    # contato: o chão colado na base de uma parede escurece (2 px)
    baixo = (tela.pid > 0) & (tela.P[..., 2] < 5)
    contato = np.zeros((H, W), bool)
    contato[1:] |= baixo[:-1]
    contato[2:] |= baixo[:-2]
    L -= (contato & (tela.pid == 0)).astype(np.int16)
    emis = EMISSIVO[tela.m]
    L = np.where(emis, tela.l, L)
    return TABELA[tela.m, np.clip(L, 0, 6)], sombra


def figura(rgb, tela, luz, folha, X, Y, Z=0.0, sombra_cor=0.72):
    """Cola um quadro (RGBA, pés no meio de baixo) em pé no ponto (X, Y, Z), respeitando o que está na frente."""
    h, w = folha.shape[:2]
    sx, sy = tela_de(X, Y, Z)
    fi, fj = int(round(sx - tela.x0)), int(round(sy - tela.y0))
    na_sombra = luz.sombra(np.array([[X, Y, Z + 20.0]]))[0]
    opaco = folha[:, :, 3] >= 128
    borda = opaco & ~(np.pad(opaco, 1)[:-2, 1:-1] & np.pad(opaco, 1)[2:, 1:-1]
                      & np.pad(opaco, 1)[1:-1, :-2] & np.pad(opaco, 1)[1:-1, 2:])
    escuro = folha[:, :, :3].astype(int).sum(axis=2) < 150
    for r in range(h):
        z = h - 1 - r
        j = fj - z
        if not 0 <= j < tela.H:
            continue
        for c in range(w):
            a = folha[r, c, 3]
            i = fi - w // 2 + c
            if a < 128 or not 0 <= i < tela.W or Z + z + 0.5 < tela.t[j, i]:
                continue
            cor = folha[r, c, :3].astype(float)
            if borda[r, c] and escuro[r, c]:  # contorno preto vira um tom escuro do que está atrás: menos "adesivo"
                cor = rgb[j, i].astype(float) * 0.45 + cor * 0.3
            if na_sombra:
                cor = cor * sombra_cor + np.array([4, 6, 16])
            rgb[j, i] = np.clip(cor, 0, 255)


def fumaca(rgb, tela, pontos):
    """Fumaça em bolhas translúcidas: clara do lado da luz (cima e esquerda), escura do outro, borda tracejada."""
    cores = TABELA[ID["fumaca"]].astype(float)
    for X, Y, Z, r, tom, alfa in pontos:
        sx, sy = tela_de(X, Y, Z)
        ci, cj = sx - tela.x0, sy - tela.y0
        for j in range(int(cj - r) - 1, int(cj + r) + 2):
            for i in range(int(ci - r) - 1, int(ci + r) + 2):
                if not (0 <= i < tela.W and 0 <= j < tela.H) or Z < tela.t[j, i]:
                    continue
                di, dj = i + 0.5 - ci, j + 0.5 - cj
                d2 = (di * di + dj * dj) / (r * r)
                if d2 > 1 or (d2 > 0.72 and BAYER[j % 4, i % 4] > 0.5):
                    continue
                k = tom + (1 if di + dj < -r * 0.35 else 0) - (1 if di + dj > r * 0.55 else 0)
                rgb[j, i] = (rgb[j, i] * (1 - alfa) + cores[min(6, max(0, k))] * alfa).astype(np.uint8)
