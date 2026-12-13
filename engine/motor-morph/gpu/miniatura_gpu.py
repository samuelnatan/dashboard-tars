# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Compõe a miniatura (1280x720) na GPU no modelo que funciona no nicho (concorrente estudado em 15/11): cena clara e
saturada, texto ENORME no topo, centralizado, com contorno preto grosso e sombra; palavra-chave em vermelho ou numa faixa
vermelha; preço/número em amarelo grande, com seta vermelha opcional apontando para o assunto.

Uso: python miniatura_gpu.py <base.jpg> <saida.jpg> <texto> <cor_acento_hex> <fonte.ttf> [regiões JSON a não cobrir]
     [alvo JSON: caixa [x0, y0, x1, y1] de 0 a 1 do herói na base, conferido pela ficha; a seta aponta para ele]

Marcação do texto (sem marcação: a última linha sai amarela):
  linhas separadas por "|"        ex.: "LINHA DE CIMA|!LINHA NA FAIXA"
  "+" no começo da linha = amarela; "*" = vermelha; "!" = faixa vermelha com letra branca
  "*" no começo de UMA palavra = só ela vermelha (ex.: "UMA *PALAVRA"); em japonês/chinês, sem espaço, vale do
  "*" até o próximo espaço (ex.: "<A>*<B>")
  "$" no começo da linha = preço/número grande amarelo embaixo, do lado oposto ao herói e nunca no canto de baixo à
  direita (lá o YouTube põe a duração); "$>" = com seta vermelha para o herói (sem alvo conferido, sem seta)
"""
import json
import re
import sys

import numpy as np
import torch
from PIL import Image, ImageDraw, ImageFont

from render_gpu import DEV, Texto, borrar

MW, MH = 1280, 720
DURACAO = (300, 150)  # largura e altura do canto de baixo à direita reservado para a duração do vídeo no YouTube
BRANCO, AMARELO, VERMELHO, PRETO = (1, 1, 1), (1, .86, .05), (.9, .07, .07), (0, 0, 0)
LARG = 1200  # largura máxima de uma linha de texto


def cor(c):
    return torch.tensor(c, device=DEV).view(3, 1, 1)


def colar(img, m, c, x0, y0):
    """Pinta a máscara m (1,h,w) com a cor c em (x0,y0), recortando o que sair da tela."""
    h, w = m.shape[1:]
    x1, y1 = max(0, -x0), max(0, -y0)
    w, h = min(w, MW - x0) - x1, min(h, MH - y0) - y1
    if w <= 0 or h <= 0:
        return
    reg = img[:, y0 + y1:y0 + y1 + h, x0 + x1:x0 + x1 + w]
    a = m[:, y1:y1 + h, x1:x1 + w]
    reg.mul_(1 - a).add_(c * a)


def ler(texto):
    """Linhas marcadas → [(tipo, [(palavra, cor)])]. tipo: texto | faixa | preco | preco_seta."""
    brutas = [x.strip() for x in texto.split("|") if x.strip()] if "|" in texto else None
    if brutas is None:  # sem marcação: até 2 linhas, a última amarela
        w = texto.split()
        meio = (len(w) + 1) // 2 if len(w) > 2 else len(w)
        brutas = [" ".join(w[:meio])] + (["+" + " ".join(w[meio:])] if w[meio:] else [])
    linhas = []
    for b in brutas:
        tipo, base = "texto", BRANCO
        if b.startswith("$>"):
            tipo, base, b = "preco_seta", AMARELO, b[2:]
        elif b[0] in "$+*!":
            tipo = {"$": "preco", "+": "texto", "*": "texto", "!": "faixa"}[b[0]]
            base = {"$": AMARELO, "+": AMARELO, "*": VERMELHO, "!": BRANCO}[b[0]]
            b = b[1:]
        palavras = []
        for w in b.upper().split():
            # japonês e chinês não separam palavras por espaço: cada caractere pode quebrar a linha (prova de 15/11)
            # números e letras latinas no meio ficam juntos ("59%" não vira "5 9 %", 15/11)
            # o "*" no meio vale sem espaço em volta (CJK não usa espaço): "<A>*<B>" deixa <B> vermelho (18/11)
            partes = re.findall(r"\*|[⺀-￯]|[^⺀-￯*]+", w) if any(ord(c) >= 0x2E80 for c in w) else [w]
            vermelha = False
            for p in partes:
                vermelha = vermelha or p.startswith("*")
                if p.lstrip("*"):
                    palavras.append((p.lstrip("*"), VERMELHO if vermelha else base))
        linhas.append((tipo, palavras))
    return linhas


def cjk(p):
    return any(ord(c) >= 0x2E80 for c in p)


def medir(palavras, f):
    """Largura da linha e a posição x de cada palavra (CJK cola sem espaço)."""
    xs, x, esp = [], 0, f.getlength(" ")
    for i, (p, _) in enumerate(palavras):
        if i and not (cjk(p) or cjk(palavras[i - 1][0])):
            x += esp
        xs.append(x)
        x += f.getlength(p)
    return x, xs


def seta_para(foco, a, y_texto, x_preco, y_preco, larg_preco=MW):
    """Ponta da seta no herói (ponto de 0 a 1), ou None quando ele está sob o texto de cima, embaixo do preço ou colado
    nele: aí a capa sai sem seta (seta apontando para o nada é pior que nenhuma)."""
    b = (foco[0] * MW, foco[1] * MH)
    if (b[1] < y_texto + 40 or (x_preco - 40 < b[0] < x_preco + larg_preco + 40 and b[1] > y_preco - 40)
            or np.hypot(b[0] - a[0], b[1] - a[1]) < 220):
        return None
    return b


def argumentos(argv):
    """(base, saída, texto, fonte, regiões, alvo). A chamada antiga (5 argumentos, ou 6 com as regiões) continua valendo;
    o alvo da seta vem no 7.º. Sem alvo: a região mais pesada do quadro analisado, ou nenhum (26/11: a seta pelo ponto de
    destaque da foto caía numa estátua, num posto e na areia)."""
    base, saida, texto, _acento, fonte = argv[1:6]
    regioes = json.loads(argv[6]) if len(argv) > 6 and argv[6] else []  # [x0, y0, x1, y1, peso] de 0 a 1 na imagem de base
    alvo = json.loads(argv[7]) if len(argv) > 7 and argv[7] else None
    if not alvo and regioes:
        alvo = max(regioes, key=lambda r: r[4])[:4]
    return base, saida, texto, fonte, regioes, alvo


def ponto_do_alvo(alvo, w0, h0, s, x, y):
    """O centro do herói (caixa de 0 a 1 na base de w0 x h0, escalada por s e cortada em x, y) no quadro, de 0 a 1;
    fora do quadro ou sem alvo: None."""
    if not alvo or len(alvo) < 4:
        return None
    cx, cy = (alvo[0] + alvo[2]) / 2 * w0 * s - x, (alvo[1] + alvo[3]) / 2 * h0 * s - y
    return (cx / MW, cy / MH) if 0 <= cx <= MW and 0 <= cy <= MH else None


def enquadrar(regioes, w, h, alt_texto):
    """(corte vertical y, texto embaixo?) que menos cobre as regiões do quadro (vídeo de análise de uma imagem): o corte de
    1280x720 pode subir ou descer na imagem, e o texto ir no topo ou embaixo. Custo = fração de cada região coberta pela
    faixa do texto × peso (a região que o roteiro analisa pesa mais). Caso real (18/11): o texto cobria o sol."""
    folga = max(0, h - MH)
    melhor = None
    for y in sorted({folga // 2, 0, folga}):
        for embaixo in (False, True):
            t0 = (MH - 22 - alt_texto if embaixo else 22) + y  # a faixa do texto, em pixels da imagem inteira
            t1 = t0 + alt_texto
            custo = 0.0
            for x0, y0, x1, y1, peso in regioes:
                a = max(1e-6, (y1 - y0) * h)
                custo += peso * max(0.0, min(t1, y1 * h) - max(t0, y0 * h)) / a * (x1 > (w - LARG) / w / 2 and x0 < 1 - (w - LARG) / w / 2)
            chave = (round(custo, 3), embaixo, y != folga // 2)  # empate: o jeito de sempre (topo, corte no meio)
            melhor = min(melhor or (chave, y, embaixo), (chave, y, embaixo))
    return melhor[1], melhor[2]


def main():
    base, saida, texto, fonte, regioes, alvo = argumentos(sys.argv)
    img = torch.from_numpy(np.asarray(Image.open(base).convert("RGB"))).to(DEV).permute(2, 0, 1).float() / 255
    # cobre 1280x720 sem distorcer (corta o que sobra, centralizado)
    h0, w0 = img.shape[1:]
    s = max(MW / w0, MH / h0)
    img = torch.nn.functional.interpolate(img[None], size=(round(h0 * s), round(w0 * s)), mode="bicubic", align_corners=False)[0]
    linhas = ler(texto)
    topo = [l for l in linhas if l[0] in ("texto", "faixa")]
    precos = [l for l in linhas if l[0].startswith("preco")]
    tam_base = {1: 150, 2: 128, 3: 104}.get(len(topo), 88)
    alt_texto = sum(int(tam_base * (0.62 if t == "faixa" else 1)) * 1.05 for t, _ in topo)  # altura do bloco (aprox.)
    y, x = (img.shape[1] - MH) // 2, (img.shape[2] - MW) // 2
    y, embaixo = enquadrar(regioes, img.shape[2], img.shape[1], alt_texto) if regioes else (y, False)
    img = img[:, y:y + MH, x:x + MW].clamp(0, 1)
    cinza = img.mean(0, keepdim=True)
    img = ((cinza + (img - cinza) * 1.3 - 0.5) * 1.1 + 0.5).clamp(0, 1)  # mais cor e contraste: cena clara e viva
    foco = ponto_do_alvo(alvo, w0, h0, s, x, y)  # o herói conferido pela ficha; sem ele, sem seta

    y = int(MH - 22 - alt_texto) if embaixo else 22
    for tipo, palavras in topo:
        tam = int(tam_base * (0.62 if tipo == "faixa" else 1))
        f = ImageFont.truetype(fonte, tam)
        larg, _ = medir(palavras, f)
        if larg > LARG - (60 if tipo == "faixa" else 0):
            tam = int(tam * (LARG - (60 if tipo == "faixa" else 0)) / larg)
            f = ImageFont.truetype(fonte, tam)
        larg, xs = medir(palavras, f)
        cont = max(6, tam // 11)
        x0 = int((MW - larg) / 2)
        alt = Texto.mascara(palavras[0][0], fonte, tam, contorno=cont)[1].shape[1]
        if tipo == "faixa":  # caixa vermelha com borda preta, letra branca com contorno fino
            pad, ct = tam // 4, max(3, cont // 2)
            _, cima, _, baixo = f.getbbox("H")  # caixa pela altura da maiúscula: o texto fica centrado nela
            yc = y + ct + 4 + cima - pad // 2
            caixa = torch.ones(1, baixo - cima + pad, int(larg) + 2 * pad, device=DEV)
            colar(img, torch.ones(1, caixa.shape[1] + 10, caixa.shape[2] + 10, device=DEV), cor(PRETO), x0 - pad - 5, yc - 5)
            colar(img, caixa, cor(VERMELHO), x0 - pad, yc)
        for (p, c), dx in zip(palavras, xs):
            mf, mc = Texto.mascara(p, fonte, tam, contorno=cont if tipo != "faixa" else max(3, cont // 2))
            px = x0 + int(dx) - (mc.shape[2] - mf.shape[2]) // 2
            if tipo != "faixa":  # sombra suave embaixo à direita: destaca o texto mesmo em céu claro
                colar(img, borrar(mc, 6) * 0.7, cor(PRETO), px + 8, y + 10)
            colar(img, mc, cor(PRETO), px, y)
            colar(img, mf, cor(c), px, y)
        y += alt - cont + (14 if tipo == "faixa" else 0)

    for tipo, palavras in precos[:1]:
        f = ImageFont.truetype(fonte, 150)
        larg, xs = medir(palavras, f)
        tam = 150 if larg <= 620 else int(150 * 620 / larg)
        f = ImageFont.truetype(fonte, tam)
        larg, xs = medir(palavras, f)
        cont = max(7, tam // 10)
        alt_preco = Texto.mascara(palavras[0][0], fonte, tam, contorno=cont)[1].shape[1]
        # do lado oposto ao herói (sem herói: à esquerda); nunca no canto da duração do YouTube
        x0 = int(MW - 50 - larg) if foco and foco[0] < 0.5 else 50
        y0 = 40 if embaixo else MH - 60 - alt_preco  # com o texto embaixo, o número vai para o alto
        if not embaixo and x0 + larg > MW - DURACAO[0]:
            y0 = min(y0, MH - DURACAO[1] - alt_preco)
        for (p, c), dx in zip(palavras, xs):
            mf, mc = Texto.mascara(p, fonte, tam, contorno=cont)
            colar(img, borrar(mc, 6) * 0.7, cor(PRETO), x0 + int(dx) + 8, y0 + 10)
            colar(img, mc, cor(PRETO), x0 + int(dx), y0)
            colar(img, mf, cor(c), x0 + int(dx), y0)
        a = (x0 + larg * 0.3, y0 - 5)
        b = seta_para(foco, a, y, x0, y0, larg) if tipo == "preco_seta" and foco else None
        if b:  # seta curva do preço para o herói (antes ia para um ponto fixo e caía no campo: caso real, 17/11)
            m = Image.new("L", (MW, MH), 0)
            d = ImageDraw.Draw(m)
            # arco por cima, ponta no objeto; o topo do arco fica abaixo do texto de cima (não cobre a faixa)
            ctrl = ((a[0] + b[0]) / 2, max(y + 60, min(a[1], b[1]) - 160))
            pts = [tuple((1 - t) ** 2 * np.array(a) + 2 * (1 - t) * t * np.array(ctrl) + t ** 2 * np.array(b)) for t in np.linspace(0, 1, 40)]
            v = np.array(b) - np.array(pts[-4])
            v = v / np.linalg.norm(v)
            n = np.array([-v[1], v[0]])
            ponta = [tuple(np.array(b) + v * 30), tuple(np.array(b) - v * 30 + n * 38), tuple(np.array(b) - v * 30 - n * 38)]
            for larg_linha, val in ((34, 1), (20, 2)):
                d.line(pts[:-2], fill=val, width=larg_linha, joint="curve")
                d.polygon(ponta, fill=val, outline=val, width=7 if val == 1 else 0)
            mm = torch.from_numpy(np.asarray(m)).to(DEV).float()[None]
            colar(img, (mm >= 1).float(), cor(PRETO), 0, 0)
            colar(img, (mm == 2).float(), cor(VERMELHO), 0, 0)

    out = (img.clamp(0, 1) * 255).round().to(torch.uint8).permute(1, 2, 0).cpu().numpy()
    Image.fromarray(out).save(saida, quality=95)


def _encerrar(codigo: int = 0):
    """Fecha o processo sem passar pela finalização do driver ROCm (que às vezes pendura no Windows)."""
    import ctypes
    import os
    import sys
    print('{"fim_worker": %d}' % codigo, flush=True)  # o rodar_gpu encerra de fora se a saída do ROCm pendurar
    sys.stdout.flush()
    sys.stderr.flush()
    if os.name == "nt":
        k = ctypes.windll.kernel32
        k.TerminateProcess(k.GetCurrentProcess(), codigo)
    os._exit(codigo)


if __name__ == "__main__":
    try:
        main()
    except BaseException:  # inclusive sys.exit("ERRO_VRAM"): fecha sem a finalização do ROCm, que pendura
        import traceback
        traceback.print_exc()
        _encerrar(1)
    _encerrar(0)
