# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Montagem do Reinado: uma rua por canal, oito casas em cada uma e a guarda no portão.

`desenhar(ruas)` devolve a imagem e os números do mundo (para o `exporta.py` projetar). Desenho leve, no processador,
sem placa de vídeo. O modo padrão ("estado vivo") sai SEM moradoras, SEM fumaça e com as janelas apagadas: a tela
do programa desenha isso por cima, com o estado real da produção. Os sorteios são os mesmos nos dois modos.
"""
import time
import zlib
from pathlib import Path

import numpy as np
from PIL import Image

from .chao import faz_chao, roca_tipo
from .iso import Elipsoide, MapaLuz, Tela, acabamento, caixa, figura, fumaca, piramide, tela_de
from .pecas import (arvore, bandeira, barril, casa, caixote, folhagem, muro, oficio, poco, poste_lampiao, portao,
                    torre)
from .tabelas import CORES_CANAL, ENTRE_RUAS, FUNCOES, MURO_O, POSES, TELHADO_CANAL, X_CASAS
from .texturas import placa, vruido

MAX_RUAS = 16
PLAZA = (-230, -150, -50, -20)
POCO = (-140, -85)


def validar(ruas):
    """Devolve as ruas em ordem (por índice) ou levanta ValueError com texto simples."""
    if len(ruas) > MAX_RUAS:
        raise ValueError("O mapa aguenta até 16 ruas; guarde alguma rua para desenhar.")
    for r in ruas:
        if not str(r.get("id") or "").strip() or not isinstance(r.get("indice"), int) or r["indice"] < 0:
            raise ValueError("Cada rua precisa de um identificador e de um índice inteiro.")
    if len({r["id"] for r in ruas}) != len(ruas):
        raise ValueError("Há duas ruas com o mesmo identificador.")
    return sorted(ruas, key=lambda r: (r["indice"], r["id"]))


def espelho_de(nome, X, Y):
    """O lado para onde a figura olha sai dela mesma (quem é e onde está): canal novo não vira ninguém de lado."""
    return bool(zlib.crc32(f"{nome}{X:.1f}{Y:.1f}".encode()) & 1)


def arquivo_quadro(folhas, nome):
    for padrao in (f"{nome}-55x62.png", f"{nome}_55x62.png"):
        if (Path(folhas) / padrao).is_file():
            return Path(folhas) / padrao
    return None


def quadro(folhas, nome, col, lin):
    arq = arquivo_quadro(folhas, nome)
    if arq is None:
        raise ValueError(f"Falta a folha da moradora {nome}.")
    a = np.asarray(Image.open(arq).convert("RGBA"))
    return a[lin * 62:(lin + 1) * 62, col * 55:(col + 1) * 55]


def palicada(prims, x0, x1, y, rng):
    for x in np.arange(x0, x1, 4):
        h = 16 + int(rng.integers(0, 4))
        prims.append(caixa(x, y, 0, x + 3, y + 3, h, "madeira", 3))
        prims.append(piramide(x + 1.5, y + 1.5, h, 1.6, 3, 4, "madeira", 3))
    for z in (5, 12):
        prims.append(caixa(x0, y + 3, z, x1, y + 4, z + 2, "tabua", 3))


def lote_futuro(prims, ylote, rng0):
    """Rua futura: portão sem guarda, lote marcado com estacas e a placa de obra. Devolve (lote, centro da placa)."""
    lote = (X_CASAS, ylote - 66, 700, ylote - 4)
    for x in np.arange(lote[0], lote[2] + 1, 30):
        for y in (lote[1], lote[3]):
            prims.append(caixa(x - 1, y - 1, 0, x + 1, y + 1, 10, "madeira", 3))
    for y in np.arange(lote[1], lote[3] + 1, 31):
        for x in (lote[0], lote[2]):
            prims.append(caixa(x - 1, y - 1, 0, x + 1, y + 1, 10, "madeira", 3))
    for y in (lote[1], lote[3]):
        prims.append(caixa(lote[0], y - 0.5, 8, lote[2], y + 0.5, 9, "ocre", 4))
    for x in (lote[0], lote[2]):
        prims.append(caixa(x - 0.5, lote[1], 8, x + 0.5, lote[3], 9, "ocre", 4))
    obra = placa("obra", "papel")
    prims.append(caixa(102, ylote + 2, 0, 104, ylote + 4, 36, "madeira", 3))
    prims.append(caixa(94, ylote + 4, 20, 94 + obra.w, ylote + 5, 20 + obra.h, "papel", 5, frente=obra))
    for k in range(3):
        caixote(prims, 130 + k * 12, ylote - 30 + (k % 2) * 6, rng=rng0)
    return lote, (94 + obra.w / 2, ylote + 5, 20 + obra.h / 2)


def muralha(prims, pegadas, rng0, ruas_y, ylote, xw):
    """Muralha fechando a cidade: oeste com os portões, norte atrás, leste na frente das roças, paliçada ao sul."""
    ynorte, ysul = -110, ylote + 100
    y = ynorte
    for yp in ruas_y + [ylote]:
        muro(prims, pegadas, MURO_O, y, MURO_O + 14, yp - 4, rng0, "x-")
        y = yp + 64
    muro(prims, pegadas, MURO_O, y, MURO_O + 14, ysul, rng0, "x-")
    muro(prims, pegadas, MURO_O + 7, ynorte - 7, xw + 7, ynorte + 7, rng0, "y-")
    marcos = [ynorte] + [yr + 112 for yr in ruas_y] + [ysul]  # muro leste em trechos de torre a torre
    for ya, yb in zip(marcos[:-1], marcos[1:]):
        muro(prims, pegadas, xw, ya, xw + 14, yb, rng0, "x+")
    palicada(prims, MURO_O + 20, xw - 6, ysul - 2, rng0)
    for tx, ty in ((MURO_O + 7, ynorte), (xw + 7, ynorte), (MURO_O + 7, ysul), (xw + 7, ysul)):
        torre(prims, pegadas, tx, ty, 18, 76, rng0)
    return ynorte, ysul


def mata_e_feno(prims, x0t, y0t, W, H, xw, ynorte, ysul):
    """Mata em volta, com clareiras (nada dentro da muralha, na avenida, na praça ou nas roças) e montes de feno."""
    j0, i0 = (y0t - 60) // 30 * 30, (x0t - 40) // 54 * 54
    for j in np.arange(j0, y0t + H + 120, 30):
        for i in np.arange(i0, x0t + W + 40, 54):
            rng = np.random.default_rng(zlib.crc32(f"mata {int(i)},{int(j)}".encode()))
            si, sj = i + rng.uniform(-20, 20) + (27 if int(j / 30) % 2 else 0), j + rng.uniform(-10, 10)
            X, Y = sj + si / 2, sj - si / 2
            na_cidade = MURO_O - 20 < X < xw + 40 and ynorte - 40 < Y < ysul + 30
            campo = xw + 30 < X < xw + 340 and -70 < Y < ysul + 10
            estrada = -135 < X < 0
            praca = PLAZA[0] - 15 < X < PLAZA[2] + 10 and PLAZA[1] - 15 < Y < PLAZA[3] + 15
            clareira = vruido(np.array(X), np.array(Y), 170, 21) < 0.36
            if na_cidade or campo or estrada or praca or clareira:
                continue
            arvore(prims, X, Y, rng, rng.uniform(0.9, 1.25))


def feno(prims, xw, ysul):
    """Montes de feno: só no trigo, de um a três por parcela, em lugar sorteado."""
    for px in range(4):
        for py in range(int((ysul + 60) / 75) + 1):
            X, Y = xw + 95 * (px + 0.5), -60 + 75 * (py + 0.5)
            if not (X < xw + 320 and Y < ysul - 20 and roca_tipo(np.array(X), np.array(Y), xw) == 0):
                continue
            rf = np.random.default_rng(zlib.crc32(f"feno {px},{py}".encode()))
            for _ in range(int(rf.integers(1, 4))):
                hx, hy = X + rf.uniform(-28, 28), Y + rf.uniform(-20, 20)
                if roca_tipo(np.array(hx), np.array(hy), xw) == 0:
                    r = rf.uniform(7, 10)
                    prims.append(Elipsoide((hx, hy, r * 0.45), (r, r * 0.9, r), "palha", 4,
                                           folhagem("palha", int(hx * 7 + hy))))


def pontos_de_fumaca(fumacas):
    pontos, rngf = [], np.random.default_rng(17)
    for (x, y, z) in fumacas:
        vapor = z < 30  # o caldeirão solta pouco vapor; as chaminés, fumaça
        n = 2 if vapor else int(rngf.integers(3, 5))
        dx = dy = 0.0
        for k in range(n):
            dx += rngf.uniform(0.5, 3.5)
            dy -= rngf.uniform(0.5, 2.5)
            r = (2.2 if vapor else 3.2) + k * rngf.uniform(1.0, 1.8)
            alfa = (0.3 if vapor else 0.55) - k * 0.09
            pontos.append((x + dx, y + dy, z + 3 + k * rngf.uniform(6, 9), r, 4 + (k > 0), alfa))
    return pontos


def desenhar(ruas, sem_moradoras=True, folhas=None, com_cavaleiro=False):
    """ruas = [{"id", "nome", "indice"}] (0 a 16). Devolve (imagem PIL, mundo). A semente de cada rua é o id."""
    ruas = validar(ruas)
    if not sem_moradoras and folhas is None:
        raise ValueError("Para desenhar com moradoras é preciso dizer onde estão as folhas.")
    apagar = sem_moradoras
    prims, pegadas, figs, fumacas, marcas, portas = [], [], [], [], [], []
    rng0 = np.random.default_rng(3)
    xfim = 0
    infos = []
    for k, r in enumerate(ruas):
        yr, cor = 130 + ENTRE_RUAS * k, CORES_CANAL[r["indice"] % len(CORES_CANAL)]
        tel_rua = TELHADO_CANAL[r["indice"] % len(TELHADO_CANAL)]
        rng = np.random.default_rng(zlib.crc32(r["id"].encode("utf-8")))  # a rua de um canal não muda quando entra outro
        guarda_entrada = portao(prims, figs, pegadas, yr, cor, rng, semente=r["id"])
        extras = oficio(prims, pegadas, figs, fumacas, marcas, rng, r["id"])
        info = dict(id=r["id"], indice=r["indice"], cor=cor, yr=yr, casas=[], guarda_entrada=guarda_entrada)
        x, tel = X_CASAS, None
        for f in FUNCOES:
            x1, tel = casa(prims, pegadas, fumacas, extras, f, x, yr, cor, tel_rua, rng, tel, info["casas"], apagar)
            ud = x + int(f[11] * (x1 - x))
            portas.append((ud - 4, yr - f[9], ud + 26, yr + 8))
            x = x1 + int(rng.integers(16, 27))
            if rng.random() < 0.35:
                barril(prims, x - 8, yr - 8 - rng.integers(0, 10), rng)
        xfim = max(xfim, x)
        infos.append(info)
    xw = xfim + 20
    for k, info in enumerate(infos):
        yr, cor = info["yr"], info["cor"]
        for xl in (330, 650):
            poste_lampiao(prims, xl + 20 * k, yr + 55)
        for xb in (170, 400, 620, 860):
            bandeira(prims, xb + 12 * k, yr + 56, cor)
        rs = np.random.default_rng(zlib.crc32(f"mora {info['id']} guarda_saida".encode("utf-8")))  # como mora(): não gasta o rng0 (muralha, lote, portão futuro)
        info["guarda_saida"] = ("guarda", int(rs.choice(POSES["guarda"])), 0, xw - 56, yr + 18, 0)  # confere o que sai
        figs.append(info["guarda_saida"])

    ylote = 130 + ENTRE_RUAS * len(ruas)  # rua futura: o botão "Nova rua"
    portao(prims, figs, pegadas, ylote, "papel", rng0, guarda=False)
    lote, placa_lote = lote_futuro(prims, ylote, rng0)
    ynorte, ysul = muralha(prims, pegadas, rng0, [i["yr"] for i in infos], ylote, xw)
    for i in infos:
        torre(prims, pegadas, xw + 7, i["yr"] + 112, 15, 70, rng0, i["cor"])
    poco(prims, pegadas, POCO[0], POCO[1], rng0)
    if com_cavaleiro:  # fora até o dono decidir: o Cavaleiro não aparece nem se a folha existir
        figs.append(("cavaleiro", 1, 2, -80, 380, 0, False))
    feno(prims, xw, ysul)

    zona = (-170, -190, xw + 60, ysul + 30)  # a tela: o retângulo que cobre a cidade
    cx = [zona[0] - zona[3], zona[2] - zona[1]]
    cy = [(zona[0] + zona[1]) / 2 - 150, (zona[2] + zona[3]) / 2 + 10]
    x0t, y0t = int(cx[0]), int(cy[0])
    W, H = int(cx[1] - cx[0]), int(cy[1] - cy[0])
    mata_e_feno(prims, x0t, y0t, W, H, xw, ynorte, ysul)

    tela = Tela(x0t, y0t, W, H)
    tela.desenha(prims)
    tela.chao(faz_chao([(0, 0, i["yr"], 0) for i in infos], xw, pegadas, marcas, portas, PLAZA, lote, ysul))
    if not sem_moradoras:  # sombra de contato no chão, embaixo de cada figura
        for nome, col, lin, X, Y, Z, *_ in figs:
            sx, sy = tela_de(X, Y)
            ci, cj = sx - tela.x0, sy - tela.y0
            for j in range(int(cj - 5), int(cj + 5)):
                for i in range(int(ci - 11), int(ci + 12)):
                    if 0 <= i < W and 0 <= j < H and ((i - ci) / 11) ** 2 + ((j - cj) / 4.5) ** 2 <= 1:
                        if Z == 0 and tela.pid[j, i] == 0:
                            tela.l[j, i] -= 1
    luz = MapaLuz(prims)
    rgb, _ = acabamento(tela, luz)
    rgb = rgb.copy()
    if not sem_moradoras:
        figs = [f for f in figs if f[0] != "cavaleiro" or arquivo_quadro(folhas, "cavaleiro")]
        figs = [f if len(f) == 7 else f + (espelho_de(f[0], f[3], f[4]),) for f in figs]
        for nome, col, lin, X, Y, Z, espelho in sorted(figs, key=lambda f: f[3] + f[4]):
            q = quadro(folhas, nome, col, lin)
            figura(rgb, tela, luz, q[:, ::-1] if espelho else q, X, Y, Z)
        fumaca(rgb, tela, pontos_de_fumaca(fumacas))

    def sombra(fig):  # o mesmo teste que a figura do motor faz
        return bool(luz.sombra(np.array([[fig[3], fig[4], fig[5] + 20.0]]))[0])

    for i in infos:
        for c in i["casas"]:
            if c["moradora"]:
                c["na_sombra"] = sombra(c["moradora"])
        for chave in ("guarda_entrada", "guarda_saida"):
            i["na_" + chave] = sombra(i[chave]) if i.get(chave) else False
    mundo = dict(x0t=x0t, y0t=y0t, W=W, H=H, xw=xw, ylote=ylote, lote=lote, placa_lote=placa_lote, plaza=PLAZA,
                 poco=POCO, ruas=infos)
    return Image.fromarray(rgb), mundo


def desenhar_medindo(ruas, sem_moradoras=True, folhas=None):
    """Igual a `desenhar`, mas devolve também os segundos gastos (para a conferência)."""
    t0 = time.time()
    img, mundo = desenhar(ruas, sem_moradoras, folhas)
    return img, mundo, time.time() - t0
