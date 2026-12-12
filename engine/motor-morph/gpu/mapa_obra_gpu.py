# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Mapa da obra na GPU (estilo "Análise de pintura"): o quadro vira regiões numeradas R1, R2… com máscara, caixa e rótulo.

Uso: python mapa_obra_gpu.py <trabalho.json>
Trabalho: {"imagem": "...obra.jpg", "pasta": "...projeto/obra", "caixas": [{"caixa": [x0, y0, x1, y1], "rotulo": "..."}]}
- sem "caixas": o detector de figuras e objetos (Grounding DINO base, Apache-2.0) acha as regiões pela lista VOCAB e o
  SAM 2.1 large (Apache-2.0) recorta cada uma pela caixa;
- com "caixas" (a caixa desenhada à mão na conferência, 0 a 1 na imagem): só o SAM recorta essas.
Saída (uma linha JSON no fim): {"regioes": [{"caixa", "area", "classe", "rotulo", "pontuacao", "mascara"}]}; as máscaras
ficam em <pasta>/mascaras/tmp_<k>.png (o motor_morph/nucleo/producao/mapa_obra.py numera e grava o mapa.json). 0 token: nenhuma IA de texto.
Roda no Python com torch ROCm; aborta sem GPU (não há caminho de CPU de propósito).
"""
import json
import os
import sys
from pathlib import Path

import numpy as np
import torch
import render_gpu as rg  # noqa: E402  (_encerrar sem pendurar o ROCm no Windows)
from PIL import Image

os.environ.setdefault("HF_HUB_OFFLINE", "1")
DINO = "IDEA-Research/grounding-dino-base"
SAM = "facebook/sam2.1-hiera-large"
# o que uma pintura figurativa costuma ter; inglês porque o detector lê inglês. O rótulo em português sai de ROTULO
VOCAB = ["woman", "man", "boy", "child", "baby", "old man", "soldier", "corpse", "flag", "rifle", "pistol", "sword",
         "spear", "hat", "horse", "dog", "cat", "bird", "boat", "ship", "building", "tower", "church", "bridge", "tree",
         "mountain", "smoke", "cloud", "moon", "sun", "skull", "book", "table", "chair", "fruit", "flower", "vase",
         "candle", "cross", "crown", "angel", "musical instrument", "cannon", "cup", "chains", "staircase", "bed", "scroll",
         "lamp", "column"]
# pessoa = "figura" (neutro): o detector erra o gênero em pintura (18/11: "mulher" para um homem de túnica); o lugar distingue
ROTULO = {"woman": "figura", "man": "figura", "boy": "figura jovem", "child": "criança", "baby": "bebê", "old man": "figura idosa",
          "soldier": "soldado", "corpse": "corpo caído", "flag": "bandeira", "rifle": "fuzil", "pistol": "pistola",
          "sword": "espada", "spear": "lança", "hat": "chapéu", "horse": "cavalo", "dog": "cão", "cat": "gato",
          "bird": "pássaro", "boat": "barco", "ship": "navio", "building": "prédio", "tower": "torre", "church": "igreja",
          "bridge": "ponte", "tree": "árvore", "mountain": "montanha", "smoke": "fumaça", "cloud": "nuvem", "moon": "lua",
          "sun": "sol", "skull": "caveira", "book": "livro", "table": "mesa", "chair": "cadeira", "fruit": "fruta",
          "flower": "flor", "vase": "vaso", "candle": "vela", "cross": "cruz", "crown": "coroa", "angel": "anjo",
          "musical instrument": "instrumento musical", "cannon": "canhão", "cup": "taça", "chains": "correntes",
          "staircase": "escada", "bed": "leito", "scroll": "pergaminho", "lamp": "lamparina", "column": "coluna"}
LIMIAR = 0.30        # confiança mínima do detector (caixa e texto)
AREA_MIN, AREA_MAX = 0.003, 0.65  # fração da imagem: menor é detalhe que o zoom não mostra; maior é o quadro inteiro
MAX_REGIOES = 18
LIMIAR_IDEIA = 0.22  # o objeto que a ideia do vídeo cita (o crânio do título): limiar menor, lote só dele, sem disputar
AREA_MIN_IDEIA = 0.0005  # e pode ser pequeno (um crânio no chão de um quadro de 6 m)
LADO_DET = 1333      # o detector lê a imagem com este lado maior (o padrão dele)


def iou(a, b) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    ua = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / ua if ua > 0 else 0.0


def filtrar(dets: list[dict]) -> list[dict]:
    """Tamanho dentro do limite e, entre caixas quase iguais (IoU > 0,6), fica a de maior confiança (o objeto da ideia na frente)."""
    area = lambda d: (d["caixa"][2] - d["caixa"][0]) * (d["caixa"][3] - d["caixa"][1])  # noqa: E731
    dets = sorted((d for d in dets if (AREA_MIN_IDEIA if d.get("ideia") else AREA_MIN) <= area(d) <= AREA_MAX),
                  key=lambda d: (not d.get("ideia"), -d["pontuacao"]))
    ficam = []
    for d in dets:
        if all(iou(d["caixa"], f["caixa"]) <= 0.6 for f in ficam):
            ficam.append(d)
    return ficam[:MAX_REGIOES]


def detectar(img: Image.Image, ideia: list | None = None) -> list[dict]:
    """`ideia`: [[palavra em inglês, rótulo], ...] dos objetos que o texto do projeto cita (motor_morph/mapa_obra.vocab_da_ideia)."""
    from transformers import AutoProcessor, GroundingDinoForObjectDetection
    proc = AutoProcessor.from_pretrained(DINO)
    mod = GroundingDinoForObjectDetection.from_pretrained(DINO).to("cuda").eval()
    w, h = img.size
    dets = []
    rot = {**ROTULO, **{en: r for en, r in ideia or []}}
    lotes = [(VOCAB[i:i + 12], LIMIAR) for i in range(0, len(VOCAB), 12)]  # o texto do detector tem limite: vai em lotes
    lotes += [([en for en, _ in (ideia or [])][i:i + 3], LIMIAR_IDEIA) for i in range(0, len(ideia or []), 3)]
    for k, (lote, limiar) in enumerate(lotes):
        ent = proc(images=img, text=". ".join(lote) + ".", return_tensors="pt").to("cuda")
        with torch.inference_mode():
            out = mod(**ent)
        r = proc.post_process_grounded_object_detection(out, ent.input_ids, threshold=limiar, text_threshold=limiar,
                                                        target_sizes=[(h, w)])[0]
        for cx, sc, lb in zip(r["boxes"].tolist(), r["scores"].tolist(), r.get("text_labels") or r["labels"]):
            classe = next((v for v in lote if v == lb), None) or next((v for v in lote if v in str(lb)), None) or                 next((v for v in lote if str(lb).strip() and str(lb).strip() in v), None)  # "reflection" de "reflection on water"
            if classe:
                dets.append({"caixa": [cx[0] / w, cx[1] / h, cx[2] / w, cx[3] / h], "classe": classe,
                             "rotulo": rot.get(classe, classe), "pontuacao": round(float(sc), 3),
                             **({"ideia": True} if limiar == LIMIAR_IDEIA else {})})
        print(json.dumps({"progresso": f"detector {k + 1}/{len(lotes)}"}), flush=True)
    del mod
    torch.cuda.empty_cache()
    return filtrar(dets)


def recortar(img: Image.Image, regioes: list[dict], pasta: Path) -> None:
    from transformers import Sam2Model, Sam2Processor
    proc = Sam2Processor.from_pretrained(SAM)
    mod = Sam2Model.from_pretrained(SAM).to("cuda").eval()
    w, h = img.size
    caixas = [[[r["caixa"][0] * w, r["caixa"][1] * h, r["caixa"][2] * w, r["caixa"][3] * h] for r in regioes]]
    ent = proc(images=img, input_boxes=caixas, return_tensors="pt").to("cuda")
    with torch.inference_mode():
        out = mod(**ent, multimask_output=False)
    masc = proc.post_process_masks(out.pred_masks.cpu(), ent["original_sizes"].cpu())[0]  # (n, 1, h, w) booleano
    (pasta / "mascaras").mkdir(parents=True, exist_ok=True)
    for k, r in enumerate(regioes):
        m = masc[k, 0].numpy().astype(bool)
        x0, y0, x1, y1 = (int(r["caixa"][0] * w), int(r["caixa"][1] * h), int(np.ceil(r["caixa"][2] * w)), int(np.ceil(r["caixa"][3] * h)))
        fora = np.ones_like(m)
        fora[max(0, y0):y1, max(0, x0):x1] = False
        m[fora] = False  # a máscara não passa da caixa: o SAM às vezes pega o fundo inteiro junto
        r["area"] = round(float(m.mean()), 5)
        arq = pasta / "mascaras" / f"tmp_{k}.png"
        Image.fromarray((m * 255).astype(np.uint8)).save(arq)
        r["mascara"] = str(arq)


def main():
    if not torch.cuda.is_available():
        raise SystemExit("ERRO_GPU: torch sem GPU ROCm; o mapa da obra não roda no processador")
    livre, _ = torch.cuda.mem_get_info()
    if livre < 2.5 * 2**30:
        raise SystemExit(f"ERRO_VRAM: só {livre // 2**20} MB livres na GPU (VozLab/OmniVoice usando?). Abortado.")
    job = json.load(open(sys.argv[1], encoding="utf-8"))
    pasta = Path(job["pasta"])
    img = Image.open(job["imagem"]).convert("RGB")
    if job.get("caixas"):
        regioes = [{"caixa": [round(float(v), 4) for v in c["caixa"]], "classe": "manual",
                    "rotulo": c.get("rotulo") or "região marcada", "pontuacao": 1.0} for c in job["caixas"]]
    else:
        det = img.copy()
        det.thumbnail((LADO_DET, LADO_DET))
        regioes = detectar(det, job.get("ideia"))
    if regioes:
        recortar(img, regioes, pasta)
        regioes = [r for r in regioes if r["area"] > 0]
    print(json.dumps({"regioes": regioes, "vram_pico_mb": int(torch.cuda.max_memory_allocated() / 2**20)}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    try:
        main()
    except BaseException:
        import traceback
        traceback.print_exc()
        rg._encerrar(1)
    rg._encerrar(0)
