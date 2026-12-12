# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Baixa os pesos dos modelos das fontes oficiais para runtime/modelos (roda no Python da placa, sem usar a placa).
Já baixado = pula (pode rodar de novo para continuar um download que caiu). Com --leve (modo PC fraco): só os detectores
de cabeça (4 MB), que rodam no DirectML do chip de vídeo do PC; o resto é da placa.
B20 (Beta): cada modelo do Hugging Face vem numa revisão fixa (a que roda no MOTOR MORPH de referência) e cada arquivo
avulso confere o SHA256 (EasyOCR: o MD5 que o próprio pacote traz). Arquivo diferente é apagado e o download para.

Uso: runtime\\venv_gpu\\Scripts\\python.exe instalador\\baixar_modelos.py
"""
from __future__ import annotations

import hashlib
import shutil
import os
import sys
import urllib.request
import zipfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
MODELOS = RAIZ / "runtime" / "modelos"
os.environ["HF_HUB_CACHE"] = str(MODELOS / "hub")
os.environ["HF_HOME"] = str(MODELOS)  # o cache de download (xet) cai aqui, não no perfil do Windows; o instalador apaga no fim
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

PESOS = ["*.json", "*.safetensors", "*.txt", "*.model", "*.jinja", "*.tiktoken"]  # sem cópias .bin/.msgpack/.h5 repetidas
HF = [("openai/whisper-large-v3-turbo", "41f01f3fe87f28c78e2fbf8b568835947dd65ed9", PESOS),    # tempos das palavras
      ("openai/whisper-small", "973afd24965f72e36ca33b3055d56a652f456b4d", PESOS),             # revisão da narração
      ("k2-fsa/OmniVoice", "c5fdb5ccb189668d56333f77ba2629f4cd7535f4", PESOS),                 # voz
      ("google/siglip2-base-patch16-224", "75de2d55ec2d0b4efc50b3e9ad70dba96a7b2fa2", PESOS)]  # juiz visual e estilos
ARQUIVOS = [
    ("rvm/rvm_mobilenetv3_fp32.torchscript",  # GPL-3.0: arquitetura e pesos vêm juntos neste arquivo oficial
     "https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_mobilenetv3_fp32.torchscript",
     "f01e0c9338b9a6a31b881ea6d4360d70c1e549701b3792e14c9ed88d6196c5a1"),
    ("opencv_zoo/face_detection_yunet_2023mar.onnx",
     "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx",
     "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"),
    ("opencv_zoo/object_detection_nanodet_2022nov.onnx",
     "https://github.com/opencv/opencv_zoo/raw/main/models/object_detection_nanodet/object_detection_nanodet_2022nov.onnx",
     "4b82da9944b88577175ee23a459dce2e26e6e4be573def65b1055dc2d9720186"),
]
# o RVM recorta a pessoa do vídeo, função que nem toda versão traz: sem o arquivo dela, o modelo não é baixado
if not (RAIZ / "motor_morph" / "nucleo" / "shorts" / "shorts_recorte.py").is_file():
    ARQUIVOS = [a for a in ARQUIVOS if not a[0].startswith("rvm/")]


def resumo(arq: Path, algoritmo: str = "sha256") -> str:
    h = hashlib.new(algoritmo)
    with open(arq, "rb") as f:
        while bloco := f.read(1 << 20):
            h.update(bloco)
    return h.hexdigest()


def conferir(arq: Path, esperado: str, algoritmo: str = "sha256") -> None:
    if resumo(arq, algoritmo) != esperado:
        arq.unlink()
        raise SystemExit(f"{arq.name}: o arquivo baixado não é o original (resumo {algoritmo} diferente); apagado")


def ja_tem(arq: Path, esperado: str | None, algoritmo: str = "sha256") -> bool:
    """Arquivo já baixado só vale se o resumo bate (auditoria 14/11): o que veio corrompido ou trocado é baixado de novo."""
    if not arq.exists() or arq.stat().st_size == 0:
        return False
    if esperado and resumo(arq, algoritmo) != esperado:
        print(f"  {arq.name}: resumo diferente do original; baixando de novo", flush=True)
        arq.unlink()
        return False
    return True


def baixar(url: str, destino: Path, sha256: str | None = None) -> None:
    if ja_tem(destino, sha256):
        return
    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_suffix(destino.suffix + ".parcial")
    print(f"  baixando {destino.name}…", flush=True)
    with urllib.request.urlopen(url, timeout=120) as r, open(tmp, "wb") as f:
        while bloco := r.read(1 << 20):
            f.write(bloco)
    if sha256:
        conferir(tmp, sha256)
    os.replace(tmp, destino)


def easyocr_pesos() -> None:
    """Os endereços e o MD5 vêm do próprio pacote easyocr instalado (sem copiar URL à mão)."""
    from easyocr.config import detection_models, recognition_models
    pasta = MODELOS / "easyocr"
    for m in (detection_models["craft"], recognition_models["gen2"]["latin_g2"]):
        alvo = pasta / m["filename"]
        if ja_tem(alvo, m["md5sum"], "md5"):
            continue
        z = pasta / (m["filename"] + ".zip")
        baixar(m["url"], z)
        with zipfile.ZipFile(z) as arq:  # só o peso esperado, com teto: nada de caminho ou arquivo a mais vindo do zip
            info = next((i for i in arq.infolist() if i.filename.rsplit("/", 1)[-1] == m["filename"]), None)
            if not info or info.file_size > 500 << 20:
                z.unlink()
                raise SystemExit(f"{m['filename']}: o zip baixado não tem o peso esperado; apagado")
            with arq.open(info) as orig, open(alvo, "wb") as dest:
                shutil.copyfileobj(orig, dest)
        z.unlink()
        conferir(alvo, m["md5sum"], "md5")


def hf(repo: str, revisao: str, padroes: list[str]) -> None:
    from huggingface_hub import snapshot_download
    from huggingface_hub.file_download import are_symlinks_supported
    print(f"  modelo {repo}…", flush=True)
    pasta = MODELOS / "hub" / ("models--" + repo.replace("/", "--"))
    # Windows sem permissão de symlink: o teste da biblioteca corre junto com os downloads em paralelo e um deles
    # tenta o symlink antes do teste acabar (WinError 1314). Testar antes, numa thread só, evita a corrida.
    are_symlinks_supported(pasta)
    snapshot_download(repo, revision=revisao, allow_patterns=padroes)
    # quem carrega pede "main" (sem internet, HF_HUB_OFFLINE): aponta o main para a revisão fixa
    (pasta / "refs").mkdir(parents=True, exist_ok=True)
    (pasta / "refs" / "main").write_text(revisao, encoding="ascii")


def main() -> int:
    leve = "--leve" in sys.argv
    for repo, revisao, padroes in ([] if leve else HF):
        hf(repo, revisao, padroes)
    arquivos = [a for a in ARQUIVOS if not leve or a[0].startswith("opencv_zoo/")]
    for nome, url, sha in arquivos:
        baixar(url, MODELOS / nome, sha)
    if not leve:
        easyocr_pesos()
    falta = [n for n, _, _ in arquivos if not (MODELOS / n).exists()]
    print("modelos prontos" if not falta else f"FALTOU: {falta}", flush=True)
    return 1 if falta else 0


if __name__ == "__main__":
    sys.exit(main())
