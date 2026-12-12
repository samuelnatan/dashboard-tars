# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Onde estão as cabeças (rosto de pessoa ou animal) em cada imagem, com 2 modelos leves do opencv_zoo na placa:
YuNet (rostos, 230 KB) e NanoDet-Plus (animais e pessoas inteiras, 3,8 MB). Ficam em runtime/modelos/opencv_zoo.
Rodam no ONNX Runtime com DirectML (runtime/ort_dml, licença MIT), que serve AMD e NVIDIA pelo DirectX 12.
B11 (Beta): o alvo OpenCL do OpenCV 5 era ignorado e a rede rodava no processador. Agora, sem DirectML, o worker
para com erro (o render mostra CABECAS_INDISPONIVEL); nunca cai no processador.

Uso: python cabecas_gpu.py entrada.json saida.json
entrada: [{"id", "imagem"}]  ·  saída: {"itens": {id: [[x0, y0, x1, y1, nota, tipo], ...]}, "modelo"} com caixas de 0 a 1.
O enquadramento usa isso para nunca cortar uma cabeça e para o motion e o avatar não ficarem por cima delas.
O OWLv2 (600 MB) foi testado antes e é pesado demais nesta placa no Windows (04/11).
"""
import json
import math
import os
import sys
from pathlib import Path

import cv2
import numpy as np

RAIZ = Path(os.environ.get("MOTOR_MORPH_DADOS") or Path(__file__).resolve().parents[1])  # runtime/ fica na pasta de dados
sys.path.insert(0, str(RAIZ / "runtime" / "ort_dml"))  # pasta própria: não briga com outro ONNX Runtime do ambiente
import onnxruntime as ort  # noqa: E402

PASTA = RAIZ / "runtime" / "modelos" / "opencv_zoo"
YUNET, NANODET = PASTA / "face_detection_yunet_2023mar.onnx", PASTA / "object_detection_nanodet_2022nov.onnx"
ANIMAIS = {0: "pessoa", 14: "ave", 15: "gato", 16: "cachorro", 17: "cavalo", 18: "ovelha", 19: "vaca", 20: "elefante",
           21: "urso", 22: "zebra", 23: "girafa"}  # classes do COCO que têm cabeça para proteger
LADO, PASSOS, REG = 416, (8, 16, 32), 7  # NanoDet: saídas 3 de classes (já com sigmoide) e 3 de caixas, por escala
LADO_ROSTO = 640  # o YuNet 2023mar tem entrada fixa 640x640


def sessao(modelo: Path):
    if "DmlExecutionProvider" not in ort.get_available_providers():
        raise SystemExit("sem DirectML (runtime/ort_dml): a detecção de cabeças não tem caminho na placa")
    ort.disable_telemetry_events()  # o pacote oficial do Windows vem com a telemetria ligada
    o = ort.SessionOptions()
    o.enable_mem_pattern = False  # exigência do DirectML
    o.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    o.add_session_config_entry("session.disable_cpu_ep_fallback", "1")  # nó sem DirectML = erro, nunca o processador
    return ort.InferenceSession(modelo.read_bytes(), o, providers=["DmlExecutionProvider"])  # bytes: "Área" não atrapalha


def _ancoras() -> list:
    out = []
    for s in PASSOS:
        n = math.ceil(LADO / s)
        xv, yv = np.meshgrid(np.arange(n) * s, np.arange(n) * s)
        out.append((np.column_stack((xv.ravel() + 0.5 * (s - 1), yv.ravel() + 0.5 * (s - 1))), s))
    return out


def _tela(img: np.ndarray, lado: int) -> tuple[np.ndarray, float]:
    """A imagem reduzida no canto de cima à esquerda de um quadrado preto (sem distorcer), já em 1x3xLxL."""
    h, w = img.shape[:2]
    esc = lado / max(h, w)
    tela = np.zeros((lado, lado, 3), np.float32)
    tela[:int(h * esc), :int(w * esc)] = cv2.resize(img, (int(w * esc), int(h * esc))).astype(np.float32)
    return tela, esc


def _nms(caixas: list, notas: list, limiar: float, sobrepor: float) -> list:
    return list(np.array(cv2.dnn.NMSBoxes(caixas, notas, limiar, sobrepor)).ravel()) if caixas else []


def animais(net, img: np.ndarray, ancoras: list) -> list:
    h, w = img.shape[:2]
    tela, esc = _tela(img, LADO)
    tela = (tela - np.array([103.53, 116.28, 123.675], np.float32)) / np.array([57.375, 57.12, 58.395], np.float32)
    saidas = net.run(None, {net.get_inputs()[0].name: np.ascontiguousarray(tela.transpose(2, 0, 1)[None])})
    caixas, notas, tipos = [], [], []
    proj = np.arange(REG + 1, dtype=np.float32)
    for i, (anc, s) in enumerate(ancoras):
        cls, reg = saidas[i][0], saidas[i + len(ancoras)][0].reshape(-1, REG + 1)
        reg = np.exp(reg - reg.max(1, keepdims=True))
        dist = ((reg / reg.sum(1, keepdims=True)) @ proj).reshape(-1, 4) * s
        for k in np.where(cls.max(1) > 0.35)[0]:
            t = int(cls[k].argmax())
            if t in ANIMAIS:
                cx, cy = anc[k]
                caixas.append([cx - dist[k, 0], cy - dist[k, 1], dist[k, 0] + dist[k, 2], dist[k, 1] + dist[k, 3]])
                notas.append(float(cls[k, t]))
                tipos.append(ANIMAIS[t])
    out = []
    for k in _nms(caixas, notas, 0.35, 0.5):
        x, y, bw, bh = (v / esc for v in caixas[k])
        if tipos[k] != "pessoa":  # bicho: a cabeça fica na metade de cima do corpo (deitado ou de lado, o corpo todo protege)
            bh = bh * 0.6 if bh > bw * 0.8 else bh
        out.append([max(0, x / w), max(0, y / h), min(1, (x + bw) / w), min(1, (y + bh) / h), round(notas[k], 3), tipos[k]])
    return out


def rostos(det, img: np.ndarray) -> list:
    """YuNet: nota = raiz(classe x objeto); centro = (célula + desvio) x passo; lado = exp(valor) x passo."""
    h, w = img.shape[:2]
    tela, esc = _tela(img, LADO_ROSTO)  # BGR de 0 a 255, como o modelo espera
    s = dict(zip([o.name for o in det.get_outputs()],
                 det.run(None, {det.get_inputs()[0].name: np.ascontiguousarray(tela.transpose(2, 0, 1)[None])})))
    caixas, notas = [], []
    for passo in PASSOS:
        n = LADO_ROSTO // passo
        nota = np.sqrt(np.clip(s[f"cls_{passo}"][0, :, 0], 0, 1) * np.clip(s[f"obj_{passo}"][0, :, 0], 0, 1))
        b = s[f"bbox_{passo}"][0]
        for k in np.where(nota > 0.7)[0]:
            cx, cy = (k % n + b[k, 0]) * passo, (k // n + b[k, 1]) * passo
            fw, fh = math.exp(b[k, 2]) * passo, math.exp(b[k, 3]) * passo
            caixas.append([cx - fw / 2, cy - fh / 2, fw, fh])
            notas.append(float(nota[k]))
    out = []
    for k in _nms(caixas, notas, 0.7, 0.3)[:50]:
        x, y, fw, fh = (v / esc for v in caixas[k])
        x0, y0 = x - fw * 0.25, y - fh * 0.45  # do rosto para a cabeça inteira (testa e cabelo)
        out.append([max(0, x0 / w), max(0, y0 / h), min(1, (x0 + fw * 1.5) / w), min(1, (y + fh * 1.1) / h), round(notas[k], 3), "rosto"])
    return out


def main() -> None:
    itens = json.load(open(sys.argv[1], encoding="utf-8"))
    det, net = sessao(YUNET), sessao(NANODET)
    ancoras = _ancoras()
    out = {}
    for it in itens:
        img = cv2.imdecode(np.fromfile(it["imagem"], np.uint8), cv2.IMREAD_COLOR) if Path(it["imagem"]).exists() else None
        if img is None:
            out[str(it["id"])] = []
            continue
        achados = rostos(det, img) + [a for a in animais(net, img, ancoras) if a[5] != "pessoa"]
        out[str(it["id"])] = sorted(achados, key=lambda c: -c[4])[:6]
    json.dump({"itens": out, "modelo": "opencv_zoo YuNet 2023mar + NanoDet-Plus 2022nov (DirectML)"},
              open(sys.argv[2], "w", encoding="utf-8"))


if __name__ == "__main__":
    main()
