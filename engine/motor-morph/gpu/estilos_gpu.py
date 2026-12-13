# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Sugestão de estilos de motion na GPU: SigLIP 2 compara o tema/roteiro com as folhas reais de cada pacote.

Uso: python estilos_gpu.py <entrada.json> <saida.json> [modelo hf]
Entrada: {"textos": ["tipo e tema", "resumo"], "imagens": {"id": ["folha.jpg", "folha_edicao.jpg"]}, "cache": "arq.json"}
Saída: {"ids": [...], "rel": [semelhança média texto × estilo], "par": [[cos estilo × estilo]], "lum": [...], "sat": [...]}
A impressão digital (embedding) de cada folha fica no cache, chaveada por caminho + data + tamanho: só folha nova ou
alterada é recalculada. Brilho e saturação médios também saem da GPU. Sem GPU ROCm, aborta (não há caminho de CPU).
"""
import json
import os
import sys

import torch
import render_gpu as rg  # noqa: E402  (espera a GPU dormindo, sem girar um núcleo; _encerrar sem pendurar o ROCm)
from PIL import Image
from transformers import AutoModel, AutoProcessor

MODELO = "google/siglip2-base-patch16-224"
LOTE = 32


def _chave(arq):
    s = os.stat(arq)
    return f"{arq}|{int(s.st_mtime)}|{s.st_size}"


def main():
    entrada, saida = sys.argv[1], sys.argv[2]
    nome = sys.argv[3] if len(sys.argv) > 3 else MODELO
    if not torch.cuda.is_available():
        raise SystemExit("ERRO_GPU: torch sem GPU ROCm; a sugestão de estilos não roda no processador")
    e = json.load(open(entrada, encoding="utf-8"))
    cache = json.load(open(e["cache"], encoding="utf-8")) if os.path.exists(e["cache"]) else {}
    nome = rg.pasta_do_modelo(nome)
    proc = AutoProcessor.from_pretrained(nome)
    modelo = AutoModel.from_pretrained(nome, torch_dtype=torch.float16).to("cuda").eval()
    arqs = sorted({a for lista in e["imagens"].values() for a in lista})
    faltam = [a for a in arqs if _chave(a) not in cache]
    with torch.inference_mode():
        for i in range(0, len(faltam), LOTE):
            imgs = [Image.open(a).convert("RGB") for a in faltam[i:i + LOTE]]
            px = proc(images=imgs, return_tensors="pt").to("cuda")
            ei = torch.nn.functional.normalize(modelo.get_image_features(pixel_values=px["pixel_values"].half()), dim=-1)
            for a, img, emb in zip(faltam[i:i + LOTE], imgs, ei.float()):
                rgb = torch.tensor(list(img.resize((96, 54)).getdata()), dtype=torch.float32, device="cuda") / 255
                mx, mn = rgb.max(dim=1).values, rgb.min(dim=1).values
                cache[_chave(a)] = {"emb": [round(x, 5) for x in emb.cpu().tolist()],
                                    "lum": round(float((rgb @ torch.tensor([0.299, 0.587, 0.114], device="cuda")).mean()), 4),
                                    "sat": round(float(((mx - mn) / mx.clamp(min=1e-3)).mean()), 4)}
        t = proc(text=[s.lower() for s in e["textos"]], padding="max_length", max_length=64, truncation=True,
                 return_tensors="pt").to("cuda")
        et = torch.nn.functional.normalize(modelo.get_text_features(**t).float(), dim=-1)
        ids = list(e["imagens"])
        img = torch.stack([torch.nn.functional.normalize(torch.tensor(
            [cache[_chave(a)]["emb"] for a in e["imagens"][k]], device="cuda").mean(dim=0), dim=-1) for k in ids])
        rel = (img @ et.T).mean(dim=1)
        par = img @ img.T
    primeira = [cache[_chave(e["imagens"][k][0])] for k in ids]
    json.dump(cache, open(e["cache"], "w", encoding="utf-8"))
    json.dump({"ids": ids, "rel": [round(x, 5) for x in rel.cpu().tolist()],
               "par": [[round(x, 4) for x in linha] for linha in par.cpu().tolist()],
               "lum": [c["lum"] for c in primeira], "sat": [c["sat"] for c in primeira]}, open(saida, "w", encoding="utf-8"))


if __name__ == "__main__":
    try:
        main()
    except BaseException:  # inclusive sys.exit("ERRO_..."): fecha sem a finalização do ROCm, que pendura no Windows
        import traceback
        traceback.print_exc()
        rg._encerrar(1)
    rg._encerrar(0)
