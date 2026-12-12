# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Juiz de mídia na GPU: SigLIP 2 (imagem × texto, multilíngue) dá nota a cada candidata de cada cena.

Uso: python juiz_gpu.py <entrada.json> <saida.json> [modelo hf]
Entrada: [{"id": "12", "imagens": ["...cand0.jpg", ...], "textos": ["busca 1", "descrição", ...]}, ...]
  Opcional por item: "assunto": ["a photo of a X", "a photo of a different kind of Y"] (o assunto do vídeo contra outro da mesma categoria).
  Opcional por item: "negativos": ["a video game screenshot", ...] (o que NÃO pode aparecer); extras ganham "neg" = maior p entre eles.
  Opcional por item: "videos": [id do vídeo de origem ou null, por imagem]; os quadros de um mesmo vídeo com marca parada
  num canto ganham "logo": true nos extras (logo_parado).
Saída: {"modelo": "...", "itens": {"12": [[p_texto0, p_texto1, ...] por imagem]}, "extras": {"12": [{"tipo": ..., "p_tipo": ..., "assunto": [logit_a, logit_b]} por imagem]}}
  com p = sigmoid(logit) do SigLIP; tipo = real | desenho | tela | grafico (zero-shot, softmax entre os rótulos abaixo).
Roda no Python com torch ROCm; aborta se a GPU não estiver disponível (não há caminho de CPU de propósito).
"""
import functools
import json
import sys

import numpy as np
import torch
import render_gpu as rg  # noqa: E402  (espera a GPU dormindo, sem girar um núcleo; _encerrar sem pendurar o ROCm)
from PIL import Image
from transformers import AutoModel, AutoProcessor

MODELO = "google/siglip2-base-patch16-224"
LOTE = 32
TIPOS = {  # rótulos em inglês (o SigLIP entende melhor); cada tipo soma a probabilidade dos seus rótulos
    "real": ["a real photograph", "a frame from a live-action video", "an old black and white photograph"],
    "desenho": ["a cartoon", "an animated illustration", "a hand drawn illustration", "a drawing"],
    "tela": ["a screenshot of a website", "a screenshot of a computer interface", "a web page with text and menus"],
    "grafico": ["an infographic", "a chart or graph"],
}
_ROTULOS = [(t, r) for t, rs in TIPOS.items() for r in rs]


# Logo parado no canto do vídeo (estudo dos bancos de imagem: logos de canal vieram de filmagens do YouTube). Os quadros
# de um vídeo cobrem o vídeo inteiro (storyboard, 12% a 88% da duração, cenas diferentes): o pixel que fica mais claro
# (ou mais escuro) que os vizinhos em TODOS os quadros é uma marca por cima da imagem. Textura natural não fica.
LOGO_LADO = (160, 90)     # tamanho em que os quadros são comparados (o storyboard do YouTube costuma vir assim)
LOGO_CANTO = (0.25, 0.2)  # largura e altura de cada canto, em fração do quadro
LOGO_CONTRASTE = 8.0      # quanto (0–255) o pixel fica acima (ou abaixo) da média dos vizinhos, no quadro de menor diferença
LOGO_CENTRO_MIN = 20.0    # o centro precisa mudar ao menos isso, senão o vídeo é um plano parado e não dá para dizer
LOGO_FRAC = 0.02          # fração do canto com marca para contar como logo (o de um vídeo de drone: ~10×3 de 40×18 pixels)


def cantos_parados(arqs: list[str]) -> tuple[float, list[float]]:
    """(quanto o centro muda, [fração com marca em cada canto]) dos quadros de um vídeo, na placa."""
    x = torch.stack([torch.from_numpy(np.asarray(Image.open(a).convert("L").resize(LOGO_LADO), dtype=np.float32))
                     for a in arqs]).to("cuda")
    hp = x - torch.nn.functional.avg_pool2d(x[:, None], 5, 1, 2, count_include_pad=False)[:, 0]  # diferença para os vizinhos
    alvo = (hp.min(0).values > LOGO_CONTRASTE) | (hp.max(0).values < -LOGO_CONTRASTE)
    h, w = alvo.shape
    ch, cw = int(h * LOGO_CANTO[1]), int(w * LOGO_CANTO[0])
    fr = [alvo[y:y + ch, x0:x0 + cw].float().mean().item() for y in (0, h - ch) for x0 in (0, w - cw)]
    return x.std(0)[h // 4:h - h // 4, w // 4:w - w // 4].mean().item(), fr


def logo_parado(arqs: list[str]) -> bool:
    """De um a três cantos com marca (os quatro = moldura ou tela parada, não logo)."""
    if len(arqs) < 4:
        return False
    centro, fr = cantos_parados(arqs)
    return centro >= LOGO_CENTRO_MIN and 1 <= sum(f >= LOGO_FRAC for f in fr) <= 3


@functools.lru_cache(maxsize=2)  # trabalhador aberto (servidor_gpu.py): carrega uma vez só
def _carregar(nome: str):
    nome = rg.pasta_do_modelo(nome)
    return AutoProcessor.from_pretrained(nome), AutoModel.from_pretrained(nome, torch_dtype=torch.float16).to("cuda").eval()


def main():
    entrada, saida = sys.argv[1], sys.argv[2]
    nome = sys.argv[3] if len(sys.argv) > 3 else MODELO
    if not torch.cuda.is_available():
        raise SystemExit("ERRO_GPU: torch sem GPU ROCm; o juiz não roda no processador")
    itens = json.load(open(entrada, encoding="utf-8"))
    proc, modelo = _carregar(nome)
    res, extras = {}, {}
    # A mesma imagem em várias cenas (o acervo de um lugar vai a todas as cenas dele) é aberta e medida uma vez só: em
    # 13/11, 4.088 candidatas de 42 cenas eram 230 imagens diferentes e a nota levou 148 s
    medidas: dict[str, torch.Tensor] = {}
    logos: dict[str, bool] = {}  # vídeo de origem -> tem logo parado (o acervo de um lugar vai a várias cenas: conta uma vez)
    ee = torch.nn.functional.normalize(modelo.get_text_features(**proc(text=[r for _, r in _ROTULOS], padding="max_length",
                                       max_length=64, truncation=True, return_tensors="pt").to("cuda")), dim=-1)
    with torch.inference_mode():
        for it in itens:
            t = proc(text=[s.lower() for s in it["textos"]], padding="max_length", max_length=64, truncation=True,
                     return_tensors="pt").to("cuda")
            et = torch.nn.functional.normalize(modelo.get_text_features(**t), dim=-1)
            ea = en = None
            if it.get("negativos"):
                en = torch.nn.functional.normalize(modelo.get_text_features(**proc(
                    text=[x.lower() for x in it["negativos"]], padding="max_length", max_length=64, truncation=True,
                    return_tensors="pt").to("cuda")), dim=-1)
            if it.get("assunto"):
                ea = torch.nn.functional.normalize(modelo.get_text_features(**proc(
                    text=[x.lower() for x in it["assunto"]], padding="max_length", max_length=64, truncation=True,
                    return_tensors="pt").to("cuda")), dim=-1)
            notas, ext = [], []
            for i in range(0, len(it["imagens"]), LOTE):
                lote = it["imagens"][i:i + LOTE]
                novas, imgs = [a for a in dict.fromkeys(lote) if a not in medidas], []
                for arq in novas:
                    try:
                        imgs.append(Image.open(arq).convert("RGB"))
                    except Exception:
                        imgs.append(Image.new("RGB", (224, 224)))  # ilegível: nota baixa, quem chama já filtrou
                if novas:
                    px = proc(images=imgs, return_tensors="pt").to("cuda")
                    medidas.update(zip(novas, torch.nn.functional.normalize(
                        modelo.get_image_features(pixel_values=px["pixel_values"].half()), dim=-1)))
                ei = torch.stack([medidas[a] for a in lote])
                logit = ei @ et.T * modelo.logit_scale.exp() + modelo.logit_bias
                notas += torch.sigmoid(logit.float()).cpu().tolist()
                pt = (ei @ ee.T * modelo.logit_scale.exp()).float().softmax(-1).cpu().tolist()
                pa = (ei @ ea.T * modelo.logit_scale.exp() + modelo.logit_bias).float().cpu().tolist() if ea is not None else [None] * len(pt)
                pn = (torch.sigmoid((ei @ en.T * modelo.logit_scale.exp() + modelo.logit_bias).float()).max(-1).values.cpu().tolist()
                      if en is not None else [None] * len(pt))
                for linha, a, ng in zip(pt, pa, pn):
                    soma = {t: sum(x for (tt, _), x in zip(_ROTULOS, linha) if tt == t) for t in TIPOS}
                    tipo = max(soma, key=soma.get)
                    ext.append({"tipo": tipo, "p_tipo": round(soma[tipo], 3), "assunto": a and [round(x, 2) for x in a],
                                "neg": None if ng is None else round(ng, 4)})
            for vid in {v for v in it.get("videos") or [] if v}:
                arqs = list(dict.fromkeys(a for a, v in zip(it["imagens"], it["videos"]) if v == vid))[:8]
                if vid not in logos and len(arqs) >= 4:  # com menos quadros não dá para dizer: outra cena pode ter todos
                    logos[vid] = logo_parado(arqs)
                if logos.get(vid):
                    for e, v in zip(ext, it["videos"]):
                        if v == vid:
                            e["logo"] = True
            res[str(it["id"])] = [[round(x, 4) for x in linha] for linha in notas]
            extras[str(it["id"])] = ext
            print(json.dumps({"progresso": f"{len(res)}/{len(itens)}"}), flush=True)  # sinal de vida para o vigia da trava
    json.dump({"modelo": nome, "itens": res, "extras": extras}, open(saida, "w", encoding="utf-8"))


if __name__ == "__main__":
    try:
        main()
    except BaseException:  # inclusive sys.exit("ERRO_..."): fecha sem a finalização do ROCm, que pendura no Windows
        import traceback
        traceback.print_exc()
        rg._encerrar(1)
    rg._encerrar(0)
