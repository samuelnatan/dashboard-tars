# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Desenha o mapa do Reinado e grava o PNG mais o JSON de caixas (o que a tela do programa lê).

Quem chama de fora é `motor_morph.nucleo.reinado.mapa`, em um subprocesso:
    python -c "from motor_morph.nucleo.reinado.motor import exporta; exporta.principal()" <entrada.json>
Entrada: {"ruas": [{"id", "nome", "indice"}], "saida": "<pasta>", "chave": "<12 hex>", "sem_moradoras": true}
Saída: mapa-<chave>.png e mapa-<chave>.json (o .json por último: existir = pronto). Erro: última linha do stderr, código 1.
Este arquivo não importa numpy nem PIL no topo: o filho primeiro se prende a até 2 núcleos, depois carrega o motor.
Todas as coordenadas do JSON são em pixels da imagem (origem no canto de cima à esquerda).
"""
import hashlib
import json
import os
import sys
from pathlib import Path

from .tabelas import MURO_O, PORTA, TH

VERSAO = 1
# quanto o ofício avança para a rua, além do fundo da casa (forja, palco, cavalete...), em unidades do mundo
FRENTE = {"escriba": 14, "barda": 22, "professora": 14, "pintora": 16, "copista": 18, "ferreiro": 28, "cozinha": 26,
          "cartazista": 16}
PLACA_NOME = (46, 30)  # ponto da placa com o nome da rua: faixa de calçada, ao lado do portão (deslocamento em Y)


def _prender_nucleos():
    """Primeira coisa do filho: até 2 núcleos (a regra da casa). Devolve o aviso, ou None se prendeu."""
    try:
        import psutil
        from ...nucleos_cpu import mascara_nucleos
        mascara = mascara_nucleos(2)
        if not mascara:
            return "ficou sem trava de núcleo"
        permitidos = set(psutil.Process().cpu_affinity())
        pedidos = [i for i in range(64) if mascara >> i & 1 and i in permitidos]
        # dentro do limite do servidor (Job) já há menos núcleos que a máscara: não soltar nem avisar à toa
        if pedidos and len(permitidos) > len(pedidos):
            psutil.Process().cpu_affinity(pedidos)
        return None
    except Exception:
        return "ficou sem trava de núcleo"


def chave_padrao(ruas):
    dados = sorted((str(r["id"]), int(r["indice"])) for r in ruas)
    return hashlib.sha1(repr(dados).encode("utf-8")).hexdigest()[:12]


# ---------------------------------------------------------------- projeção (a mesma conta do motor: iso.tela_de)
class Projeta:
    def __init__(self, x0t, y0t, largura, altura):
        self.x0t, self.y0t, self.largura, self.altura = x0t, y0t, largura, altura

    def px(self, X, Y, Z=0.0):
        return round(X - Y - self.x0t), round((X + Y) / 2.0 - Z - self.y0t)

    def ponto(self, X, Y, Z=0.0):
        x, y = self.px(X, Y, Z)
        return {"x": x, "y": y}

    def caixa(self, lo, hi):
        """Casco convexo dos 8 cantos da caixa do mundo (serve de área de clique: duas casas vizinhas se cruzam)."""
        cantos = [self.px(x, y, z) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]
        return self.de_pontos(cantos)

    def de_pontos(self, pontos):
        pontos = [(min(max(x, 0), self.largura - 1), min(max(y, 0), self.altura - 1)) for x, y in pontos]
        casco = _casco(pontos)
        if len(casco) < 4:  # caixa achatada demais: o retângulo que a contém
            xs, ys = [p[0] for p in pontos], [p[1] for p in pontos]
            casco = [(min(xs), min(ys)), (max(xs), min(ys)), (max(xs), max(ys)), (min(xs), max(ys))]
        xs, ys = [p[0] for p in casco], [p[1] for p in casco]
        return {"x": min(xs), "y": min(ys), "largura": max(xs) - min(xs), "altura": max(ys) - min(ys),
                "poligono": [list(p) for p in casco]}

    def chao(self, x0, y0, x1, y1):
        return self.de_pontos([self.px(x0, y0), self.px(x1, y0), self.px(x1, y1), self.px(x0, y1)])


def _casco(pontos):
    """Casco convexo (cadeia monótona), sem pontos repetidos nem alinhados."""
    pts = sorted(set(pontos))
    if len(pts) <= 2:
        return pts

    def lado(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    baixo, cima = [], []
    for p in pts:
        while len(baixo) >= 2 and lado(baixo[-2], baixo[-1], p) <= 0:
            baixo.pop()
        baixo.append(p)
    for p in reversed(pts):
        while len(cima) >= 2 and lado(cima[-2], cima[-1], p) <= 0:
            cima.pop()
        cima.append(p)
    return baixo[:-1] + cima[:-1]


# ---------------------------------------------------------------- do mundo para o JSON
def _moradora(P, fig, chave, na_sombra, espelho_de):
    nome, _, linha, X, Y, Z = fig[:6]
    return {**P.ponto(X, Y, Z), "folha": nome, "linha": linha, "espelho": espelho_de(nome or chave, X, Y),
            "na_sombra": bool(na_sombra)}


def _portao(P, yr, rua, espelho_de):
    """O portão da rua tem os mesmos campos de uma casa; a Guarda mora nele."""
    xa = MURO_O
    caixa = P.caixa((xa - 1, yr - 5, 0), (xa + 15, yr + 65, 80))
    if rua is None:  # portão da rua futura: sem guarda, sem casa
        return {"caixa": caixa}
    entrada, saida = rua["guarda_entrada"], rua["guarda_saida"]
    return {"caixa": caixa, "ponto_guarda_entrada": P.ponto(entrada[3], entrada[4]),
            "ponto_guarda_saida": P.ponto(saida[3], saida[4]), "chave": "guarda", "etapa": "Revisor",
            "porta": P.ponto(xa + 7, yr + 30), "placa": {**P.ponto(xa + 16, yr + 30, 72), "largura": 19, "altura": 15},
            "moradora": _moradora(P, entrada, "guarda", rua.get("na_guarda_entrada"), espelho_de), "chamine": None}


def _casa(P, c, espelho_de):
    xc = c["x0"] + c["ud"] + c["wd"] / 2
    topo = c["zr"] + TH + 2
    return {"chave": c["chave"], "etapa": c["etapa"],
            "caixa": P.caixa((c["x0"] - 4, c["yb"], 0), (c["x1"] + 2, c["yfu"] + FRENTE[c["chave"]], topo)),
            "porta": P.ponto(xc, c["yf"]),
            "placa": {**P.ponto(xc, c["yf"] + 1, PORTA + 4 + c["placa"][1] / 2), "largura": c["placa"][0],
                      "altura": c["placa"][1]},
            "moradora": _moradora(P, c["moradora"], c["chave"], c.get("na_sombra"), espelho_de),
            "chamine": P.ponto(*c["chamine"]) if c["chamine"] else None}


def montar_json(mundo, chave, ruas_pedidas=None):
    from .cidade import espelho_de
    P = Projeta(mundo["x0t"], mundo["y0t"], mundo["W"], mundo["H"])
    xw = mundo["xw"]
    ruas = []
    for r in mundo["ruas"]:
        yr = r["yr"]
        ruas.append({"id": r["id"], "indice": r["indice"], "cor": r["cor"],
                     "caixa": P.chao(MURO_O, yr - 90, xw, yr + 56),
                     "placa_nome": P.ponto(PLACA_NOME[0], yr + PLACA_NOME[1]),
                     "portao": _portao(P, yr, r, espelho_de),
                     "casas": [_casa(P, c, espelho_de) for c in r["casas"]]})
    lote = mundo["lote"]
    x, y, z = mundo["placa_lote"]
    return {"existe": True, "versao": VERSAO, "chave": chave,
            "imagem": f"/api/reinado/mapa/imagem?chave={chave}", "largura": mundo["W"], "altura": mundo["H"],
            "ruas": ruas,
            "lote": {"caixa": P.chao(lote[0], lote[1], lote[2], lote[3]), "placa": P.ponto(x, y, z),
                     "portao": _portao(P, mundo["ylote"], None, espelho_de)},
            "praca": {"caixa": P.chao(*mundo["plaza"]), "poco": P.ponto(mundo["poco"][0], mundo["poco"][1], 12)}}


def desenhar(ruas, saida, sem_moradoras=True, chave=None, folhas=None, aviso=None):
    """Desenha e grava `mapa-<chave>.png` e `mapa-<chave>.json` em `saida`. Devolve o JSON de caixas."""
    from .cidade import desenhar as desenha_cidade, validar
    ruas = validar(ruas)
    chave = chave or chave_padrao(ruas)
    pasta = Path(saida)
    pasta.mkdir(parents=True, exist_ok=True)
    img, mundo = desenha_cidade(ruas, sem_moradoras, folhas)
    dados = montar_json(mundo, chave)
    if aviso:
        dados["aviso"] = aviso
    png, arq = pasta / f"mapa-{chave}.png", pasta / f"mapa-{chave}.json"
    img.save(str(png) + ".tmp", format="PNG")
    arq_tmp = Path(str(arq) + ".tmp")
    arq_tmp.write_text(json.dumps(dados, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(str(png) + ".tmp", png)
    os.replace(arq_tmp, arq)  # por último: o .json existir = o PNG está inteiro
    return dados


def principal():
    aviso = _prender_nucleos()
    try:
        entrada = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
        for var in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
            os.environ.setdefault(var, "2" if aviso else "4")
        desenhar(entrada["ruas"], entrada["saida"], entrada.get("sem_moradoras", True), entrada.get("chave"),
                 entrada.get("folhas"), aviso)
    except ValueError as e:
        print(str(e), file=sys.stderr)
        sys.exit(1)
    except Exception as e:
        print(f"O desenho do mapa falhou: {type(e).__name__}", file=sys.stderr)
        sys.exit(1)
