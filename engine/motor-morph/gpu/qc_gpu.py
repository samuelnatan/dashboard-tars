# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Controle de qualidade visual na GPU: barras pretas, texto queimado (legenda/marca d'água) e rostos em cada miniatura.

Uso: python qc_gpu.py <entrada.json> <saida.json>
Entrada: a mesma do juiz_gpu: [{"id": "12", "imagens": ["...cand0.jpg", ...]}, ...]; "rostos": false pula a contagem de rostos.
Saída: {"modelo": "...", "itens": {"12": [{"barras": bool, "texto": "legenda|marca|texto"|None, "rostos": n} por imagem]}}
Barras: torch (luminância por linha/coluna). Texto: EasyOCR (CRAFT + reconhecedor, PyTorch). Rostos: MTCNN do facenet-pytorch.
Modo "ocr" (validador de pacotes de motion): python qc_gpu.py ocr <entrada.json> <saida.json>, entrada {"quadros": [{"id", "arq"}]},
saída {"quadros": {id: {"w", "h", "palavras": [[x0, y0, x1, y1, texto, conf]]}}}, na resolução original e só com o EasyOCR.
Roda no Python com torch ROCm; aborta se a GPU não estiver disponível (não há caminho de CPU de propósito).
Pesos em runtime/modelos/ (easyocr/ e mtcnn/); nada no perfil do usuário.
"""
import functools
import json
import os
import shutil
import sys
import time
from pathlib import Path

# a busca curta do MIOpen (só na AMD, B14) liga no render_gpu. Medida em 05/11 (58 imagens de formatos novos,
# 3 rodadas): 251,8 s → 41,7 s, 4,23 → 0,61 s por imagem, mesmos vereditos (58/58)

import numpy as np  # noqa: E402
import torch  # noqa: E402
import render_gpu as rg  # noqa: E402  (espera a GPU dormindo, sem girar um núcleo; _encerrar sem pendurar o ROCm)
from PIL import Image

MODELOS = Path(os.environ.get("MOTOR_MORPH_DADOS") or Path(__file__).resolve().parents[1]) / "runtime" / "modelos"
LADO = 640            # maior lado em que a imagem é analisada
CONF_TEXTO = 0.4      # confiança mínima do OCR para contar a palavra
CONF_ROSTO = 0.9      # confiança mínima do MTCNN para contar o rosto
FAIXA_MIN = 0.03      # a barra preta precisa ter ao menos 3% da altura (ou largura) em cada lado
TEXTO_AREA = 0.02     # texto "grande": palavras somam 2% da imagem ou mais
MARCA_AREA = 0.03     # logo de canto: palavra pequena (até 3% da imagem) perto de um canto
CANTO = (0.30, 0.25)  # o canto que é lido ampliado: 30% da largura por 25% da altura da imagem
CELULA = (480, 256)   # cada canto ampliado até caber aqui; os 4 numa tela só de 960x512 (um formato: o MIOpen não reotimiza)
CANTO_MIN = 480       # imagem menor que isso (o quadro de 320 px do YouTube) não ganha a leitura dos cantos: ampliar 5 vezes não lê


def _nms_gpu(boxes, scores, idxs, limiar):
    """batched_nms em torch puro: o torchvision desta venv é build de CPU e não carrega os operadores."""
    if boxes.numel() == 0:
        return torch.empty(0, dtype=torch.long, device=boxes.device)
    desloc = boxes + (idxs.to(boxes.dtype) * (boxes.max() + 1)).unsqueeze(1)  # caixas de imagens diferentes não se cruzam
    ordem = scores.argsort(descending=True)
    area = (desloc[:, 2] - desloc[:, 0]) * (desloc[:, 3] - desloc[:, 1])
    mantidas = []
    while ordem.numel():
        i = ordem[0]
        mantidas.append(i)
        if ordem.numel() == 1:
            break
        r = ordem[1:]
        w = (torch.minimum(desloc[i, 2], desloc[r, 2]) - torch.maximum(desloc[i, 0], desloc[r, 0])).clamp(min=0)
        h = (torch.minimum(desloc[i, 3], desloc[r, 3]) - torch.maximum(desloc[i, 1], desloc[r, 1])).clamp(min=0)
        inter = w * h
        ordem = r[inter / (area[i] + area[r] - inter) <= limiar]
    return torch.stack(mantidas)


def barras(cinza: torch.Tensor) -> bool:
    """Faixas quase pretas e uniformes dos dois lados (cima+baixo = letterbox, esquerda+direita = pillarbox)."""
    def faixa(eixo):  # quantas linhas seguidas, a partir da borda, são pretas e uniformes
        m, d = cinza.mean(eixo), cinza.std(eixo)
        preta = ((m < 18) & (d < 10)).to(torch.int32)
        ini = int(preta.cumprod(0).sum())
        fim = int(preta.flip(0).cumprod(0).sum())
        return ini, fim, len(preta)
    for eixo in (1, 0):
        ini, fim, n = faixa(eixo)
        if ini >= n:  # quadro todo preto
            return True
        if min(ini, fim) >= max(2, FAIXA_MIN * n):
            return True
    return False


def classificar_texto(palavras, w: int, h: int) -> str | None:
    """palavras: [(x0, y0, x1, y1, texto, conf)]. Legenda (terço de baixo) > texto grande > marca (logo pequeno de canto)."""
    ok = [p for p in palavras if p[5] >= CONF_TEXTO and sum(c.isalnum() for c in p[4]) >= 2]
    if not ok:
        return None
    for x0, y0, x1, y1, *_ in ok:
        if (y0 + y1) / 2 > h * 2 / 3 and (x1 - x0) >= w * 0.12 and (y1 - y0) <= h * 0.2:
            return "legenda"
    if sum((p[2] - p[0]) * (p[3] - p[1]) for p in ok) >= TEXTO_AREA * w * h:
        return "texto"
    for x0, y0, x1, y1, *_ in ok:
        cx, cy = (x0 + x1) / 2 / w, (y0 + y1) / 2 / h
        if (x1 - x0) * (y1 - y0) <= MARCA_AREA * w * h and (cx < .25 or cx > .75) and (cy < .2 or cy > .8):
            return "marca"
    return None


def cantos(img: Image.Image) -> Image.Image:
    """Os 4 cantos da imagem ORIGINAL numa tela só, cada um ampliado até CELULA: uma leitura a mais do OCR por imagem.
    Na imagem inteira reduzida a 640 px a data da câmera de carro, a assinatura do fotógrafo e o logo do site ficam
    com 5 a 8 px de altura e o OCR não lê. Prova de 17/11 (320 escolhidas): a leitura normal não achou nenhuma das 6
    fotos trocadas à mão por marca; com os cantos ampliados saem 5 delas e mais 4 que ninguém tinha visto (3 datas de
    câmera de carro, 1 assinatura), e nenhuma foto limpa."""
    w, h = img.size
    rw, rh = max(1, int(w * CANTO[0])), max(1, int(h * CANTO[1]))
    cw, ch = CELULA
    tela = Image.new("RGB", (2 * cw, 2 * ch), (128, 128, 128))
    for k, (x0, y0) in enumerate(((0, 0), (w - rw, 0), (0, h - rh), (w - rw, h - rh))):
        rec = img.crop((x0, y0, x0 + rw, y0 + rh))
        esc = min(cw / rec.width, ch / rec.height)
        tela.paste(rec.resize((max(1, round(rec.width * esc)), max(1, round(rec.height * esc))), Image.LANCZOS), ((k % 2) * cw, (k // 2) * ch))
    return tela


def marca_no_canto(lidas) -> bool:
    """lidas: [(texto, conf)] da leitura dos cantos ampliados. Uma palavra legível de 3 letras ou mais num canto é
    marca; com 2 entrava o número de uma placa ("11"). No conjunto do vídeo de 15/11 (173 imagens): sai a marca "500px"
    e mais 5 das 35 ruins, e 3 das 90 boas (uma data de câmera de carro, uma placa de trilha e uma placa de rua)."""
    return any(conf >= CONF_TEXTO and sum(c.isalnum() for c in texto) >= 3 for texto, conf in lidas)


def carregar_ocr():
    import easyocr
    return easyocr.Reader(["pt", "en"], gpu=True, model_storage_directory=str(MODELOS / "easyocr"),
                          user_network_directory=str(MODELOS / "easyocr" / "usuario"), verbose=False)


@functools.lru_cache(maxsize=1)  # trabalhador aberto (servidor_gpu.py): carrega uma vez só
def carregar_modelos():
    from facenet_pytorch.models import mtcnn
    from facenet_pytorch.models.utils import detect_face as df

    df.batched_nms = _nms_gpu
    ocr = carregar_ocr()
    pesos = MODELOS / "mtcnn"
    pesos.mkdir(parents=True, exist_ok=True)
    redes = []
    for nome, cls in (("pnet", mtcnn.PNet), ("rnet", mtcnn.RNet), ("onet", mtcnn.ONet)):
        arq = pesos / f"{nome}.pt"
        if not arq.exists():  # os pesos vêm no pacote; ficam copiados em runtime/modelos/mtcnn
            shutil.copy(Path(mtcnn.__file__).parent / "../data" / f"{nome}.pt", arq)
        rede = cls(pretrained=False)
        rede.load_state_dict(torch.load(arq, map_location="cpu", weights_only=True))
        redes.append(rede.to("cuda").eval())
    return ocr, redes, df


def analisar(arq, ocr, redes, df, rostos: bool = True) -> dict:
    orig = Image.open(arq).convert("RGB")
    esc = LADO / max(orig.size)  # tamanho único: miniaturas pequenas ganham leitura melhor e arquivo grande não estoura o OCR
    img = orig.resize((max(1, round(orig.width * esc)), max(1, round(orig.height * esc))), Image.LANCZOS)
    w, h = img.size
    cinza = torch.from_numpy(np.asarray(img).copy()).to("cuda").float().mean(2)
    # altura/largura em múltiplos de 64: poucos formatos distintos, senão o MIOpen reotimiza a convolução a cada imagem nova
    tela = Image.new("RGB", (-(-w // 64) * 64, -(-h // 64) * 64), (128, 128, 128))
    tela.paste(img)
    arr = np.asarray(tela)
    palavras = []
    for caixa, texto, conf in ocr.readtext(arr):
        xs, ys = [q[0] for q in caixa], [q[1] for q in caixa]
        palavras.append((min(xs), min(ys), max(xs), max(ys), texto, float(conf)))
    classe = classificar_texto(palavras, w, h)
    if classe is None and max(orig.size) >= CANTO_MIN and marca_no_canto([(t, float(c)) for _, t, c in ocr.readtext(np.asarray(cantos(orig)))]):
        classe = "marca"
    if not rostos:  # quem pede não usa a contagem de rostos (só o projeto "sem pessoas" usa): o detector fica de fora
        return {"barras": barras(cinza), "texto": classe, "rostos": None}
    cx, _ = df.detect_face(torch.from_numpy(arr.copy()).to("cuda"), 24, *redes, [0.6, 0.7, 0.7], 0.709, "cuda")
    rostos = sum(1 for b in cx[0] if b[4] >= CONF_ROSTO) if cx[0] is not None else 0
    return {"barras": barras(cinza), "texto": classe, "rostos": rostos}


def ler_quadros(entrada, saida):
    """Validador de pacotes: lê o texto de cada quadro na resolução original (a altura das letras é o que se mede)."""
    torch.set_grad_enabled(False)
    ocr = carregar_ocr()
    res = {}
    for q in json.load(open(entrada, encoding="utf-8"))["quadros"]:
        img = Image.open(q["arq"]).convert("RGB")
        w, h = img.size
        tela = Image.new("RGB", (-(-w // 64) * 64, -(-h // 64) * 64), (128, 128, 128))  # poucos formatos: o MIOpen não reotimiza
        tela.paste(img)
        pal = []
        for caixa, texto, conf in ocr.readtext(np.asarray(tela)):
            xs, ys = [c[0] for c in caixa], [c[1] for c in caixa]
            pal.append([float(min(xs)), float(min(ys)), float(max(xs)), float(max(ys)), texto, float(conf)])
        res[q["id"]] = {"w": w, "h": h, "palavras": pal}
        print(json.dumps({"progresso": len(res)}), flush=True)  # sinal de vida para o vigia da trava
    json.dump({"quadros": res}, open(saida, "w", encoding="utf-8"))


def main():
    if not torch.cuda.is_available():
        raise SystemExit("ERRO_GPU: torch sem GPU ROCm; o controle de qualidade não roda no processador")
    if sys.argv[1] == "ocr":
        return ler_quadros(sys.argv[2], sys.argv[3])
    entrada, saida = sys.argv[1], sys.argv[2]
    itens = json.load(open(entrada, encoding="utf-8"))
    torch.set_grad_enabled(False)
    ocr, redes, df = carregar_modelos()
    res, t0, n = {}, time.time(), 0
    for it in itens:
        linhas = []
        for arq in it["imagens"]:
            try:
                linhas.append(analisar(arq, ocr, redes, df, it.get("rostos", True)))
            except Exception as e:  # imagem ilegível: sem marcação (o juiz já filtrou as que não abrem)
                linhas.append({"barras": False, "texto": None, "rostos": 0, "erro": str(e)[:120]})
        res[str(it["id"])] = linhas
        n += len(linhas)
        print(json.dumps({"progresso": f"{len(res)}/{len(itens)}", "imagens": n}), flush=True)  # sinal de vida para o vigia
    json.dump({"modelo": "easyocr+mtcnn", "segundos_por_imagem": round((time.time() - t0) / max(n, 1), 3), "itens": res}, open(saida, "w", encoding="utf-8"))


if __name__ == "__main__":
    try:
        main()
    except BaseException:  # inclusive sys.exit("ERRO_..."): fecha sem a finalização do ROCm, que pendura no Windows
        import traceback
        traceback.print_exc()
        rg._encerrar(1)
    rg._encerrar(0)
