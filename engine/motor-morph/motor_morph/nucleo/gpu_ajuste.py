# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Confere a placa e ajusta o MOTOR MORPH para ela (guia: guias/otimizar-gpu.md).

- verificar(): placa, driver, PyTorch dos dois ambientes, codificador do FFmpeg, DirectML (cabeças), memória da placa.
  Só lê: nada é gravado.
- otimizar(): AMD = caminho já medido na RX 7600 (sem teste). NVIDIA = mede 3 presets do NVENC em 4 s de vídeo e fica
  com o de melhor qualidade que ainda codifica rápido. O resultado vai para "perfil_gpu" no config.json, que
  util.codificador() usa. Nunca troca a placa pelo processador.

Uso: python -m motor_morph gpu verificar | otimizar
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
from pathlib import Path

from .config import cfg
from .util import (PLACAS, RAIZ, RUNTIME, TravaGPU, _placas_windows, ffmpeg_exe, gravar_json, hsa_override,
                   ler_json, placa)

PRESETS_NVENC = ("p7", "p5", "p4")  # do melhor para o mais rápido (padrão da NVIDIA para qualidade: p5 + tune hq)
FPS_MINIMO = 120  # 4x o tempo real em 1080p30: abaixo disso o codificador vira o gargalo do render
PYS = {"placa": RUNTIME / "venv_gpu" / "Scripts" / "python.exe", "voz": RUNTIME / "venv_omnivoice" / "Scripts" / "python.exe"}
TESTE_TORCH = ("import torch,json;ok=torch.cuda.is_available();l,t=torch.cuda.mem_get_info() if ok else (0,0);"
               "print(json.dumps({'torch':torch.__version__,'cuda':torch.version.cuda,'hip':getattr(torch.version,'hip',None),"
               "'gpu':ok,'nome':torch.cuda.get_device_name(0) if ok else None,'livre_gb':round(l/2**30,1),'total_gb':round(t/2**30,1)}))")
# B11/B12 (Beta): a detecção de cabeças roda no ONNX Runtime com DirectML (runtime/ort_dml). O alvo OpenCL do OpenCV 5
# era ignorado (rodava no processador e só avisava no console); agora o diagnóstico diz uma vez se há caminho na placa.
TESTE_DML = ("import sys,json;sys.path.insert(0,sys.argv[1]);import onnxruntime as o;"
             "print(json.dumps({'dml':'DmlExecutionProvider' in o.get_available_providers(),'versao':o.__version__}))")


def _rodar(cmd: list[str], timeout: int = 120) -> tuple[int, str]:
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, creationflags=0x08000000 if os.name == "nt" else 0)
        return p.returncode, (p.stdout or "") + (p.stderr or "")
    except (OSError, subprocess.TimeoutExpired) as e:
        return -1, f"{type(e).__name__}: {e}"


def _json(saida: str) -> dict | None:
    for linha in reversed(saida.splitlines()):
        if linha.startswith("{"):
            try:
                return json.loads(linha)
            except ValueError:
                return None
    return None


def driver_nvidia() -> str | None:
    smi = shutil.which("nvidia-smi")
    if not smi:
        return None
    c, s = _rodar([smi, "--query-gpu=driver_version", "--format=csv,noheader"], 30)
    return s.strip().splitlines()[0].strip() if c == 0 and s.strip() else None


def verificar() -> dict:
    """Cada item: {ok, valor, aviso}. Pergunta ao driver uma vez por ambiente (rápido)."""
    from .pc_fraco import ligado
    p = placa()
    sem = "o modo PC fraco grava o vídeo sem ela, bem mais devagar" if not p and ligado() else "o MOTOR MORPH não roda o trabalho pesado"
    itens: dict = {"placa": {"ok": bool(p), "valor": PLACAS[p]["nome"] if p else None, "windows": list(_placas_windows()),
                             "aviso": None if p else f"nenhuma AMD Radeon ou NVIDIA compatível: {sem}"}}
    if p == "nvidia":
        d = driver_nvidia()
        velho = not d or float(".".join(d.split(".")[:2])) < 551.76
        itens["driver"] = {"ok": not velho, "valor": d, "aviso": "atualize o driver NVIDIA (551.76 ou mais novo)" if velho else None}
    for nome, py in PYS.items():
        if not py.exists():
            itens[f"pytorch_{nome}"] = {"ok": False, "valor": None, "aviso": f"falta {py}"}
            continue
        r = _json(_rodar([str(py), "-c", TESTE_TORCH])[1]) or {}
        itens[f"pytorch_{nome}"] = {"ok": bool(r.get("gpu")), "valor": r,
                                    "aviso": None if r.get("gpu") else "o PyTorch não enxerga a placa (driver ou instalação)"}
    if PYS["placa"].exists():
        r = _json(_rodar([str(PYS["placa"]), "-c", TESTE_DML, str(RUNTIME / "ort_dml")])[1]) or {}
        itens["cabecas"] = {"ok": bool(r.get("dml")), "valor": f"DirectML {r['versao']}" if r.get("dml") else None,
                            "aviso": None if r.get("dml") else
                            "sem DirectML (runtime/ort_dml): o vídeo sai sem a proteção das cabeças; rode o instalador de novo"}
    if p:
        enc = PLACAS[p]["h264"]
        _, s = _rodar([ffmpeg_exe(), "-hide_banner", "-encoders"], 30)
        itens["codificador"] = {"ok": enc in s, "valor": enc, "aviso": None if enc in s else f"o FFmpeg não tem {enc}"}
    pg = cfg().get("perfil_gpu") or {}
    t3 = pg.get("teste_3_quadros") if pg.get("placa") == p else None  # placa trocada: o teste velho não vale
    if t3:  # gravado por otimizar(); aqui só lê
        itens["teste_3_quadros"] = {"ok": bool(t3.get("ok")), "valor": t3.get("codificador"),
                                    "aviso": None if t3.get("ok") else f"o codificador falhou no teste de 3 quadros: {t3.get('erro')}"}
    pyt = itens.get("pytorch_placa", {}).get("valor") or {}
    if pyt.get("total_gb"):
        pouca = pyt["total_gb"] < 7.5
        itens["memoria"] = {"ok": not pouca, "valor": pyt["total_gb"],
                            "aviso": "placa com menos de 8 GB: use o Whisper small e vídeos curtos" if pouca else None}
    return {"ok": all(i["ok"] for i in itens.values()), "placa": p, "itens": itens, "perfil": cfg().get("perfil_gpu")}


def _medir_preset(preset: str, segundos: int = 4) -> float | None:
    """fps de codificação do NVENC num quadro de teste 1080p30 (o quadro sai do FFmpeg; a codificação é na placa)."""
    cmd = [ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", f"testsrc2=size=1920x1080:rate=30:duration={segundos}",
           "-c:v", "h264_nvenc", "-preset", preset, "-tune", "hq", "-rc", "vbr", "-b:v", "16M", "-maxrate", "24M", "-f", "null", "-"]
    t0 = time.monotonic()
    c, _ = _rodar(cmd, 120)
    return round(segundos * 30 / (time.monotonic() - t0), 1) if c == 0 else None


def _testar_3_quadros(p: str) -> dict:
    """Codifica 3 quadros no codificador da placa (sem trocar de codificador nem cair no processador)."""
    cmd = [ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1920x1080:rate=30",
           "-frames:v", "3", "-c:v", PLACAS[p]["h264"], *PLACAS[p]["args"], "-f", "null", "-"]
    c, s = _rodar(cmd, 60)
    return {"ok": c == 0, "codificador": PLACAS[p]["h264"], "erro": None if c == 0 else s.strip()[-400:]}


def escolher_preset(medidas: dict[str, float | None]) -> str:
    """O melhor (mais qualidade) que passa de FPS_MINIMO; nenhum passa: o mais rápido que funcionou; nenhum: p5."""
    for p in PRESETS_NVENC:
        if (medidas.get(p) or 0) >= FPS_MINIMO:
            return p
    ok = [p for p in reversed(PRESETS_NVENC) if medidas.get(p)]
    return ok[0] if ok else "p5"


def otimizar() -> dict:
    v = verificar()
    p = v["placa"]
    if not p:
        raise SystemExit(v["itens"]["placa"]["aviso"])
    if p == "amd":  # caminho conhecido (medido na RX 7600): sem teste
        perfil = {"placa": "amd", "args": PLACAS["amd"]["args"], "hsa_override": hsa_override(), "medido": "RX 7600 (06/11)"}
        with TravaGPU("ajuste da placa: testar o AMF"):
            perfil["teste_3_quadros"] = _testar_3_quadros("amd")
    else:
        with TravaGPU("ajuste da placa: medir o NVENC"):
            medidas = {pr: _medir_preset(pr) for pr in PRESETS_NVENC}
        if not any(medidas.values()):
            raise SystemExit("o NVENC não funcionou em nenhum preset: atualize o driver NVIDIA e rode de novo")
        escolhido = escolher_preset(medidas)
        perfil = {"placa": "nvidia", "args": ["-preset", escolhido, "-tune", "hq", "-rc", "vbr"], "fps": medidas}
    perfil["quando"] = time.strftime("%Y-%m-%d %H:%M")
    arq = RAIZ / "config.json"
    c = ler_json(arq, {}) or {}
    c["perfil_gpu"] = perfil
    if p == "amd" and perfil.get("hsa_override"):
        c.setdefault("hsa_override", perfil["hsa_override"])
    gravar_json(arq, c)
    cfg.cache_clear()
    gravar_json(RUNTIME / "ajuste_gpu.json", {"verificacao": v, "perfil": perfil})  # vai no Exportar diagnóstico
    return {"verificacao": v, "perfil": perfil}


FATAIS = ("placa", "pytorch_placa", "pytorch_voz", "codificador")


def main(acao: str) -> int:
    r = verificar() if acao == "verificar" else otimizar()
    v = r if acao == "verificar" else r["verificacao"]
    for nome, i in v["itens"].items():
        print(f"  {'✓' if i['ok'] else '✗'} {nome}: {i['valor'] if not isinstance(i['valor'], dict) else i['valor'].get('nome') or i['valor']}"
              + (f"  → {i['aviso']}" if i["aviso"] else ""))
    if acao == "otimizar":
        print(f"  perfil gravado: {json.dumps(r['perfil'], ensure_ascii=False)}")
    # B10 (Beta): só placa, PyTorch e codificador param o instalador; DirectML (cabeças) e memória são avisos
    return 0 if all(v["itens"][k]["ok"] for k in FATAIS if k in v["itens"]) else 1
