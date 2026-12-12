# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Compositor de cenas na GPU (PyTorch ROCm) + codificação AMD AMF.

Uso: python render_gpu.py <trabalho.json>
Todo cálculo por quadro acontece em tensores na GPU: movimento de câmera
(grid_sample), tratamento de cor, vinheta, granulado, animações de motion e
legenda. A conversão RGB→NV12 também é feita na GPU e o FFmpeg só recebe
quadros prontos para o codificador de hardware (h264_amf). Decodificação de
vídeo usa d3d11va (GPU). A CPU apenas rasteriza cada texto/palavra UMA vez
(vira textura na GPU) e decodifica o JPEG de cada cena uma vez.
Sem GPU → aborta; só o modo PC fraco (motor_morph/nucleo/pc_fraco.py) manda calcular no processador, limitado.
"""
from __future__ import annotations

import json
import math
import os
import re
import subprocess
import sys

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image, ImageDraw, ImageFont
from enquadramento_gpu import conter_caixa, foco_saliente  # noqa: E402,F401  moram lá desde 11/12 (teto de linhas deste arquivo)


def _espera_sem_giro() -> None:
    """Esperar pela GPU dormindo, não girando: o padrão do HIP no Windows ocupa um núcleo inteiro do processador enquanto
    a GPU trabalha (medido no Mímico: 4,2 s de processador × 0,1 s). Vale para todo worker que importa este arquivo
    antes do 1º uso da GPU; depois disso o HIP recusa a troca, sem efeito.
    B14 (Beta): só na AMD (torch.version.hip); na NVIDIA nada disto existe. Inclui a busca curta do MIOpen: cada
    formato novo de recorte disparava a busca longa de kernel (05/11, QC: 251,8 s → 41,7 s, mesmos vereditos)."""
    import ctypes
    import glob
    if not torch.version.hip:
        return
    os.environ.setdefault("MIOPEN_FIND_MODE", "FAST")
    dll = glob.glob(os.path.join(os.path.dirname(os.path.dirname(torch.__file__)), "_rocm_sdk_core", "bin", "amdhip64*.dll"))
    if dll:
        ctypes.WinDLL(dll[0]).hipSetDeviceFlags(ctypes.c_uint(4))  # hipDeviceScheduleBlockingSync


_espera_sem_giro()
# modo PC fraco (11/12): o MOTOR MORPH manda calcular no processador (MOTOR_MORPH_DISPOSITIVO), preso a 2 núcleos e 4 threads
DEV = "cpu" if os.environ.get("MOTOR_MORPH_DISPOSITIVO") == "cpu" else "cuda" if torch.cuda.is_available() else ""
if not DEV:
    sys.exit("ERRO_GPU: torch não enxerga a GPU (ROCm/CUDA). Parado: este passo só roda na placa de vídeo.")
if DEV == "cpu":
    torch.set_num_threads(int(os.environ.get("MOTOR_MORPH_THREADS") or 4))
# B13 (Beta): o codificador vem pronto do MOTOR MORPH (util.codificador: AMF na AMD, NVENC na NVIDIA); sem ele, não adivinha
CODIFICADOR = json.loads(os.environ["MOTOR_MORPH_CODIFICADOR"]) if os.environ.get("MOTOR_MORPH_CODIFICADOR") else None
W, H, FPS = 1920, 1080, 30


def pasta_do_modelo(nome: str) -> str:
    """Pasta já baixada do modelo; sem ela, o nome (a biblioteca baixa). Pelo nome, o transformers 4.57 consulta o site
    até sem internet e o SigLIP caía (02/12: juiz visual e sugestão de estilos fora na gratuita offline)."""
    try:
        from huggingface_hub import snapshot_download
        return snapshot_download(nome, local_files_only=True)
    except Exception:  # noqa: BLE001  ainda não baixado: segue pelo nome
        return nome


# ======================= utilidades de cor e codificação =======================

def hex_rgb(c: str) -> torch.Tensor:
    c = c.lstrip("#")
    return torch.tensor([int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)], device=DEV).view(3, 1, 1)


_PINNED = None


def nv12_gpu(img: torch.Tensor) -> torch.Tensor:
    """RGB (3,H,W) 0..1 → NV12 BT.709 faixa limitada (uint8 na GPU)."""
    r, g, b = img.clamp(0, 1)
    y = 16 + 219 * (0.2126 * r + 0.7152 * g + 0.0722 * b)
    cb = 128 + 224 * (-0.1146 * r - 0.3854 * g + 0.5 * b)
    cr = 128 + 224 * (0.5 * r - 0.4542 * g - 0.0458 * b)
    uv = F.avg_pool2d(torch.stack([cb, cr])[None], 2)[0]           # (2,H/2,W/2)
    uv = uv.permute(1, 2, 0).reshape(H // 2, W)                    # intercalado U,V
    return torch.cat([y.flatten(), uv.flatten()]).round().clamp(0, 255).to(torch.uint8)


def nv12(img: torch.Tensor) -> bytes:
    global _PINNED
    q = nv12_gpu(img)
    if _PINNED is None:
        _PINNED = torch.empty(q.shape, dtype=torch.uint8, pin_memory=DEV == "cuda")
    _PINNED.copy_(q)
    return _PINNED.numpy().tobytes()


def nv12_para_rgb(buf: bytes, w: int, h: int) -> torch.Tensor:
    t = torch.frombuffer(bytearray(buf), dtype=torch.uint8).to(DEV).float()
    y = t[: w * h].view(h, w)
    uv = t[w * h:].view(h // 2, w // 2, 2).permute(2, 0, 1)[None]
    uv = F.interpolate(uv, size=(h, w), mode="bilinear", align_corners=False)[0]
    yy, u, v = (y - 16) / 219, (uv[0] - 128) / 224, (uv[1] - 128) / 224
    return torch.stack([yy + 1.5748 * v, yy - 0.1873 * u - 0.4681 * v, yy + 1.8556 * u]).clamp(0, 1)


class DiscoCheio(RuntimeError):
    """O FFmpeg não conseguiu gravar por falta de espaço: o lote inteiro para (as próximas cenas também não caberiam)."""


class Codificador:
    """Recebe quadros e os envia ao codificador da placa (AMF/NVENC) numa thread separada (cálculo e codificação em paralelo)."""

    def __init__(self, ffmpeg: str, destino: str, mbps: int):
        import queue
        import threading
        self.fila = queue.Queue(maxsize=8)
        self.erro = None
        self.destino = destino
        if not CODIFICADOR:
            raise SystemExit("ERRO_GPU: MOTOR_MORPH_CODIFICADOR ausente; rode o worker pelo MOTOR MORPH (util.rodar_gpu), que detecta a placa")
        self.p = subprocess.Popen(
            [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "nv12",
             "-s", f"{W}x{H}", "-r", str(FPS),
             # a cor vai marcada na ENTRADA: o NV12 já sai BT.709 faixa limitada da GPU (nv12_gpu). Marcada só na saída,
             # o FFmpeg punha uma conversão de cor no processador: 95 ms de processador por quadro, cores levemente
             # alteradas e etiqueta incompleta; na entrada: 6 ms, cópia fiel e etiqueta completa (medido em 05/11)
             "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
             "-i", "-", *CODIFICADOR,
             # ~16 Mbps: acima dos 8-12 recomendados pelo YouTube para 1080p30
             "-b:v", f"{mbps}M", "-maxrate", f"{int(mbps * 1.5)}M", "-bufsize", f"{mbps * 2}M",
             "-r", str(FPS), "-an", destino],
            stdin=subprocess.PIPE, stderr=subprocess.PIPE)
        self.t = threading.Thread(target=self._escrever, daemon=True)
        self.t.start()

    def _escrever(self):
        while True:
            b = self.fila.get()
            if b is None:
                return
            try:
                self.p.stdin.write(b)
            except Exception as e:
                self.erro = e

    def quadro(self, img: torch.Tensor):
        self.fila.put(nv12(img))

    def fechar(self):
        self.fila.put(None)
        self.t.join()
        try:
            self.p.stdin.close()
        except OSError as e:  # cano quebrado: o motivo de verdade está no que o FFmpeg escreveu
            self.erro = self.erro or e
        err = self.p.stderr.read().decode("utf-8", "replace")
        self.p.stderr.close()
        if self.p.wait() != 0 or self.erro:
            if "No space left" in err or getattr(self.erro, "errno", None) == 28 or getattr(self.erro, "winerror", None) == 112:
                raise DiscoCheio(f"disco cheio em {os.path.dirname(self.destino)}: libere espaço e tente de novo")
            raise RuntimeError(f"{CODIFICADOR[1]} falhou: " + (err[-600:] or repr(self.erro)))

    def matar(self):
        """A cena falhou no meio: o FFmpeg dela sai e o arquivo pela metade também."""
        for passo in (self.p.kill, lambda: self.fila.put(None, timeout=10), lambda: self.t.join(10), self.p.wait,
                      self.p.stdin.close, self.p.stderr.close, lambda: os.remove(self.destino)):
            try:
                passo()
            except Exception:
                pass


# ======================= texto: rasteriza uma vez, compõe na GPU =======================

class Texto:
    cache: dict = {}

    @classmethod
    def mascara(cls, txt: str, fonte: str, tam: int, contorno: int = 0):
        """(preenchimento, contorno) como tensores (1,h,w) na GPU, em cache."""
        chave = (txt, fonte, tam, contorno)
        if chave not in cls.cache:
            f = ImageFont.truetype(fonte, tam)
            l, _, r, _ = f.getbbox(txt or " ", stroke_width=contorno)
            asc, desc = f.getmetrics()
            # altura fixa pela métrica da fonte: todas as palavras ficam na mesma linha de base
            w, h = max(1, r - l + 4), asc + desc + 2 * contorno + 4
            t = -contorno - 2
            m1 = Image.new("L", (w, h), 0)
            ImageDraw.Draw(m1).text((2 - l, 2 - t), txt, font=f, fill=255)
            m2 = None
            if contorno:
                m2i = Image.new("L", (w, h), 0)
                ImageDraw.Draw(m2i).text((2 - l, 2 - t), txt, font=f, fill=255, stroke_width=contorno, stroke_fill=255)
                m2 = torch.from_numpy(np.asarray(m2i)).to(DEV).float()[None] / 255
            cls.cache[chave] = (torch.from_numpy(np.asarray(m1)).to(DEV).float()[None] / 255, m2)
        return cls.cache[chave]


def borrar(m: torch.Tensor, raio: int) -> torch.Tensor:
    k = torch.exp(-torch.arange(-raio * 2, raio * 2 + 1, device=DEV).float() ** 2 / (2 * raio ** 2))
    k = (k / k.sum()).view(1, 1, 1, -1)
    x = F.conv2d(F.pad(m[None], (raio * 2, raio * 2, 0, 0)), k)
    return F.conv2d(F.pad(x, (0, 0, raio * 2, raio * 2)), k.transpose(2, 3))[0]


_SOMBRAS: dict = {}  # id da máscara (permanente no cache de Texto) -> (máscara, sombra borrada)


def colar(fr: torch.Tensor, cor: torch.Tensor, m: torch.Tensor, cx: float, cy: float, alfa: float = 1.0,
          escala: float = 1.0, sombra: bool = False):
    """Compõe máscara colorida centralizada em (cx,cy) no quadro, com recorte nas bordas."""
    if alfa <= 0.003:
        return
    s = None
    if sombra:
        if id(m) not in _SOMBRAS:
            _SOMBRAS[id(m)] = (m, borrar(m, 8) * 0.75)
        s = _SOMBRAS[id(m)][1]
    if m.shape[2] * escala > W * 0.92:  # texto mais largo que a tela (9:16 é estreito): diminui para caber inteiro
        escala = W * 0.92 / m.shape[2]
    if escala != 1.0:
        m = F.interpolate(m[None], scale_factor=escala, mode="bilinear", align_corners=False)[0]
        if s is not None:
            s = F.interpolate(s[None], size=m.shape[1:], mode="bilinear", align_corners=False)[0]
    _, h, w = m.shape
    x0, y0 = int(round(cx - w / 2)), int(round(cy - h / 2))
    if s is not None:
        colar_em(fr, _PRETO, s, x0, y0 + 6, alfa)
    colar_em(fr, cor, m, x0, y0, alfa)


_PRETO = torch.zeros(3, 1, 1, device=DEV)


def colar_em(fr, cor, m, x0, y0, alfa):
    _, h, w = m.shape
    a0, b0 = max(0, -x0), max(0, -y0)
    a1, b1 = min(w, W - x0), min(h, H - y0)
    if a1 <= a0 or b1 <= b0:
        return
    reg = fr[:, y0 + b0:y0 + b1, x0 + a0:x0 + a1]
    a = m[:, b0:b1, a0:a1] * alfa
    reg.mul_(1 - a).add_(cor * a)


def ease(t: float) -> float:
    t = min(1.0, max(0.0, t))
    return 1 - (1 - t) ** 3


# ======================= tratamento de cor do estilo =======================

class Grade:
    def __init__(self, g: dict):
        self.g = g
        yy, xx = torch.meshgrid(torch.linspace(-1, 1, H, device=DEV), torch.linspace(-1, 1, W, device=DEV), indexing="ij")
        r2 = (xx ** 2 + (yy * 0.75) ** 2) / 1.5625
        self.vinheta = (1 - g.get("vinheta", 0.0) * r2.clamp(0, 1) ** 1.5)[None]
        self.balanco = torch.tensor(g.get("balanco", [0, 0, 0]), device=DEV).view(3, 1, 1)

    def __call__(self, x: torch.Tensor, grao_forca: float | None = None) -> torch.Tensor:
        g = self.g
        x = (x - 0.5) * g.get("contraste", 1.0) + 0.5 + g.get("brilho", 0.0)
        lum = (0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2])[None]
        x = lum + (x - lum) * g.get("saturacao", 1.0)
        if g.get("sepia"):
            s = torch.tensor([[.393, .769, .189], [.349, .686, .168], [.272, .534, .131]], device=DEV)
            x = torch.einsum("ij,jhw->ihw", s, x) * 0.85 + x * 0.15
        x = (x + self.balanco) * self.vinheta
        grao = g.get("grao", 0.0) if grao_forca is None else grao_forca
        if grao:
            x = x + torch.randn(1, H, W, device=DEV) * grao
        return x.clamp(0, 1)


# ======================= cenas de imagem e vídeo =======================

MOVS = ["zoom_in", "zoom_out", "pan_dir", "pan_esq", "zoom_cima"]


def _inicio(total: int, janela: int, b0: float, b1: float, m: float) -> int:
    """Início da janela num eixo para conter [b0, b1] com margem m; se não couber, prioriza o começo (o alto da cabeça)."""
    padrao = (total - janela) / 2
    lo, hi = b1 + m - janela, b0 - m
    ini = min(max(padrao, lo), hi) if lo <= hi else b0 - m
    return int(max(0, min(total - janela, ini)))


def corte(w: int, h: int, caixa=None) -> tuple:
    """Janela (x0, y0, largura, altura) na proporção do vídeo dentro da imagem w x h. Com as cabeças (caixa de 0 a 1),
    a janela as contém com margem em vez de cortar no meio: era o que tirava a cabeça do quadro em vídeo vertical e 4:3."""
    alvo = W / H
    cw, ch = (int(h * alvo), h) if w / h > alvo else (w, int(w / alvo))
    if not caixa:
        return (w - cw) // 2, (h - ch) // 2, cw, ch
    return (_inicio(w, cw, caixa[0] * w, caixa[2] * w, 0.04 * cw), _inicio(h, ch, caixa[1] * h, caixa[3] * h, 0.08 * ch), cw, ch)


def caixa_no_corte(caixa, w: int, h: int, jan: tuple):
    """A caixa das cabeças (0 a 1 na imagem original) nas coordenadas da janela cortada."""
    if not caixa:
        return None
    x0, y0, cw, ch = jan
    return [(caixa[0] * w - x0) / cw, (caixa[1] * h - y0) / ch, (caixa[2] * w - x0) / cw, (caixa[3] * h - y0) / ch]


def carregar_foto(caminho: str, caixa=None) -> torch.Tensor:
    img = Image.open(caminho).convert("RGB")  # decodificação do JPEG (uma vez por cena)
    t = torch.from_numpy(np.asarray(img)).to(DEV).permute(2, 0, 1).float() / 255
    _, h, w = t.shape
    x0, y0, cw, ch = corte(w, h, caixa)  # corta na proporção do vídeo na GPU, sem tirar cabeça do quadro
    t = t[:, y0:y0 + ch, x0:x0 + cw]
    if t.shape[2] < W * 1.25:  # amplia antes do movimento para não serrilhar
        t = F.interpolate(t[None], size=(int(H * 1.25), int(W * 1.25)), mode="bicubic", align_corners=False)[0].clamp(0, 1)
    return t


PAREDE = 0.035  # a parede escura em volta do quadro (análise de imagem)


def inteira(t: torch.Tensor, fundo: float = PAREDE) -> torch.Tensor:
    """O quadro inteiro na proporção do vídeo, com parede dos lados ou em cima e embaixo (= motor_morph/camera_obra._corte)."""
    _, h, w = t.shape
    cw, ch = (int(round(h * W / H)), h) if w / h < W / H else (w, int(round(w * H / W)))
    tela = torch.full((t.shape[0], ch, cw), fundo, device=t.device, dtype=t.dtype)
    x0, y0 = (cw - w) // 2, (ch - h) // 2
    tela[:, y0:y0 + h, x0:x0 + w] = t
    if cw < W * 1.25:  # amplia antes do movimento para não serrilhar (como carregar_foto)
        tela = F.interpolate(tela[None], size=(int(H * 1.25), int(W * 1.25)), mode="bicubic", align_corners=False)[0].clamp(0, 1)
    return tela


def carregar_obra(caminho: str) -> torch.Tensor:
    img = Image.open(caminho).convert("RGB")
    return inteira(torch.from_numpy(np.asarray(img).copy()).to(DEV).permute(2, 0, 1).float() / 255)


def quadro_foto(src: torch.Tensor, mov: str, k: float) -> torch.Tensor:
    z = {"zoom_in": 1 + 0.10 * k, "zoom_out": 1.10 - 0.10 * k, "zoom_cima": 1 + 0.10 * k}.get(mov, 1.12)
    sx = {"pan_dir": -1 + 2 * k, "pan_esq": 1 - 2 * k}.get(mov, 0.0) * (1 - 1 / z)
    sy = -(1 - 1 / z) * 0.6 * k if mov == "zoom_cima" else 0.0
    theta = torch.tensor([[1 / z, 0, sx], [0, 1 / z, sy]], device=DEV, dtype=torch.float32)[None]
    grade = F.affine_grid(theta, (1, 3, H, W), align_corners=False)
    return F.grid_sample(src[None], grade, mode="bilinear", padding_mode="border", align_corners=False)[0]


def conter(rgb: torch.Tensor) -> torch.Tensor:
    """Encaixa o quadro inteiro na tela (sem cortar texto de cena HTML 16:9 num vídeo 9:16), com a própria imagem
    ampliada, desfocada e escurecida no fundo."""
    _, h, w = rgb.shape
    esc = min(W / w, H / h)
    nw, nh = max(2, round(w * esc)), max(2, round(h * esc))
    frente = F.interpolate(rgb[None], size=(nh, nw), mode="bilinear", align_corners=False)[0]
    e2 = max(W / w, H / h)
    cw, ch = math.ceil(w * e2), math.ceil(h * e2)
    fundo = F.interpolate(F.avg_pool2d(rgb[None], 16), size=(ch, cw), mode="bilinear", align_corners=False)[0]
    fundo = fundo[:, (ch - H) // 2:(ch - H) // 2 + H, (cw - W) // 2:(cw - W) // 2 + W] * 0.45
    y0, x0 = (H - nh) // 2, (W - nw) // 2
    fundo[:, y0:y0 + nh, x0:x0 + nw] = frente
    return fundo


def quadros_video(ffmpeg: str, caminho: str, n: int, inicio: float = 0.3, inteiro: bool = False, caixa=None):
    """Decodifica na GPU (d3d11va) e entrega NV12 cru; conversão e escala na GPU."""
    info = subprocess.run([ffmpeg, "-hide_banner", "-i", caminho], capture_output=True).stderr.decode("utf-8", "replace")
    m = re.search(r"Video: .*?(\d{3,5})x(\d{3,5})", info)
    w, h = (int(m.group(1)), int(m.group(2))) if m else (W, H)
    w, h = w - w % 2, h - h % 2
    p = subprocess.Popen([ffmpeg, "-hide_banner", "-loglevel", "error", "-hwaccel", "d3d11va", "-stream_loop", "-1",
                          "-ss", f"{inicio:.3f}", "-i", caminho, "-vf", f"crop={w}:{h}:0:0", "-r", str(FPS), "-frames:v", str(n),
                          "-pix_fmt", "nv12", "-f", "rawvideo", "-"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    tam = w * h * 3 // 2
    ultimo = None
    for _ in range(n):
        buf = p.stdout.read(tam)
        if len(buf) == tam:
            rgb = nv12_para_rgb(buf, w, h)
            if inteiro and abs(w / h - W / H) > 0.05:
                ultimo = conter(rgb)
                yield ultimo
                continue
            esc = max(W / w, H / h)
            nw, nh = math.ceil(w * esc), math.ceil(h * esc)
            rgb = F.interpolate(rgb[None], size=(nh, nw), mode="bilinear", align_corners=False)[0]
            x0, y0, _, _ = corte(nw, nh, caixa) if caixa else ((nw - W) // 2, (nh - H) // 2, W, H)
            x0, y0 = min(x0, nw - W), min(y0, nh - H)
            ultimo = rgb[:, y0:y0 + H, x0:x0 + W]
        if ultimo is None:
            raise RuntimeError("vídeo sem quadros decodificáveis")
        yield ultimo
    p.stdout.close()
    p.wait()


def caixa_saida_video(ffmpeg: str, caminho: str, caixa) -> list | None:
    """A caixa das cabeças (0 a 1 no vídeo original) no quadro de saída, com o mesmo corte de quadros_video."""
    info = subprocess.run([ffmpeg, "-hide_banner", "-i", caminho], capture_output=True).stderr.decode("utf-8", "replace")
    m = re.search(r"Video: .*?(\d{3,5})x(\d{3,5})", info)
    if not m:
        return None
    w, h = int(m.group(1)) - int(m.group(1)) % 2, int(m.group(2)) - int(m.group(2)) % 2
    esc = max(W / w, H / h)
    nw, nh = math.ceil(w * esc), math.ceil(h * esc)
    x0, y0, _, _ = corte(nw, nh, caixa)
    return caixa_no_corte(caixa, nw, nh, (min(x0, nw - W), min(y0, nh - H), W, H))


def quadros_segmento(ffmpeg: str, caminho: str, ini: float, n: int):
    """Trecho de um vídeo a partir de `ini` (avatar), decodificado na GPU, no tamanho original; repete o último quadro se acabar."""
    info = subprocess.run([ffmpeg, "-hide_banner", "-i", caminho], capture_output=True).stderr.decode("utf-8", "replace")
    m = re.search(r"Video: .*?(\d{3,5})x(\d{3,5})", info)
    w, h = (int(m.group(1)) - int(m.group(1)) % 2, int(m.group(2)) - int(m.group(2)) % 2)
    p = subprocess.Popen([ffmpeg, "-hide_banner", "-loglevel", "error", "-hwaccel", "d3d11va", "-ss", f"{ini:.3f}", "-i", caminho,
                          "-vf", f"crop={w}:{h}:0:0", "-r", str(FPS), "-frames:v", str(n), "-pix_fmt", "nv12", "-f", "rawvideo", "-"],
                         stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    ultimo = None
    for _ in range(n):
        buf = p.stdout.read(w * h * 3 // 2)
        if len(buf) == w * h * 3 // 2:
            ultimo = nv12_para_rgb(buf, w, h)
        yield ultimo
    p.stdout.close()
    p.wait()


class Avatar:
    """Vídeo de avatar no canto (F09), sincronizado pela linha do tempo da narração."""

    def __init__(self, cfg: dict, f0: int, n: int, ffmpeg: str):
        self.cfg, self.gen = cfg, quadros_segmento(ffmpeg, cfg["arquivo"], f0 / FPS, n)
        self.larg = int(W * float(cfg.get("tamanho", 0.26)))
        self.cor = hex_rgb(cfg.get("borda", "#FFFFFF"))

    def aplicar(self, fr: torch.Tensor) -> torch.Tensor:
        q = next(self.gen, None)
        if q is None:
            return fr
        _, h, w = q.shape
        nh = int(h * self.larg / w)
        a = F.interpolate(q[None], size=(nh, self.larg), mode="bilinear", align_corners=False)[0]
        pos, m = self.cfg.get("posicao", "inf_dir"), 40
        x0 = W - self.larg - m if pos.endswith("dir") else m
        y0 = H - nh - m - 140 if pos.startswith("inf") else m  # acima da área da legenda
        fr[:, y0 - 3:y0 + nh + 3, x0 - 3:x0 + self.larg + 3] = self.cor
        fr[:, y0:y0 + nh, x0:x0 + self.larg] = a
        return fr


# ======================= motion graphics na GPU =======================

class Visual:
    """Fundo e painel de um estilo da Biblioteca de Motion, desenhados em tensores (sem arte pronta)."""

    def __init__(self, vis: dict, xx: torch.Tensor, yy: torch.Tensor, dist: torch.Tensor):
        self.tipo, self.painel = vis["fundo"], vis["painel"]
        c = [hex_rgb(x) for x in vis["cores"]]
        self.c = c
        self.xx, self.yy = xx, yy  # 0..1
        base = c[1] * (1 - dist) + c[0] * dist
        if self.tipo == "papel":  # fibra do papel: ruído fixo em baixa resolução, ampliado
            ruido = F.interpolate(torch.rand(1, 1, H // 6, W // 6, device=DEV), size=(H, W), mode="bilinear")[0]
            base = base * (0.94 + 0.08 * ruido)
        elif self.tipo == "liso":
            base = c[0].expand(3, H, W).clone()
        elif self.tipo == "circulos":
            for (cx, cy, r, k) in ((0.18, 0.25, 0.22, 4), (0.85, 0.75, 0.3, 5), (0.78, 0.18, 0.1, 2)):
                d = ((xx - cx) ** 2 + ((yy - cy) * H / W) ** 2).sqrt()
                a = (d < r).float()[None] * 0.22
                base = base * (1 - a) + c[k] * a
        self.base = base
        # painel atrás do texto: retângulo de cantos arredondados (distância com sinal)
        px, py = (xx - 0.5).abs() * W - W * 0.36, (yy - 0.5).abs() * H - H * 0.30
        sdf = (px.clamp(min=0) ** 2 + py.clamp(min=0) ** 2).sqrt() + torch.maximum(px, py).clamp(max=0) - 28
        self.dentro = (sdf < 0).float()[None]
        self.borda = ((sdf.abs() < 1.6).float()[None])
        self.brilho = torch.exp(-(sdf.clamp(min=0) / 18) ** 2)[None] * (1 - self.dentro)

    def fundo(self, t: float) -> torch.Tensor:
        fr = self.base.clone()
        if self.tipo == "aurora":  # três luzes difusas em movimento lento
            for i, k in enumerate((2, 4, 5)):
                cx, cy = 0.5 + 0.32 * math.sin(t * 0.21 + i * 2.1), 0.5 + 0.28 * math.cos(t * 0.17 + i * 1.7)
                g = torch.exp(-(((self.xx - cx) ** 2 + ((self.yy - cy) * H / W) ** 2) / 0.045))[None] * 0.55
                fr = fr + self.c[k] * g
        elif self.tipo == "grade":  # grade técnica rolando devagar
            passo = 72
            gx = (((self.xx * W + t * 12) % passo) < 1.5).float()
            gy = (((self.yy * H + t * 18) % passo) < 1.5).float()
            fr = fr + self.c[2] * ((gx + gy).clamp(0, 1) * 0.10)[None]
        return fr.clamp(0, 1)

    def aplicar_painel(self, fr: torch.Tensor, k: float) -> torch.Tensor:
        if self.painel == "nenhum" or k <= 0:
            return fr
        if self.painel == "vidro":  # desfoca o que está atrás e clareia um pouco, com borda fina
            borrado = F.interpolate(F.avg_pool2d(fr[None], 12), size=(H, W), mode="bilinear")[0]
            vidro = borrado * 0.5 + self.c[0] * 0.3  # vidro escurecido: texto claro lê bem até sobre foto clara
            a = self.dentro * k
            fr = fr * (1 - a) + vidro * a
            return fr + self.borda * 0.35 * k
        if self.painel == "bloco":
            a = self.dentro * 0.92 * k
            return fr * (1 - a) + self.c[1] * a
        # contorno com brilho (neon)
        return (fr + self.c[2] * (self.borda * 0.9 + self.brilho * 0.35) * k).clamp(0, 1)


class Motion:
    def __init__(self, dados: dict, pal: dict, fontes: dict, n: int, vis: dict | None = None):
        self.d, self.n, self.f = dados, n, fontes
        self.modelo = dados.get("modelo", "palavra_chave")
        self.c1, self.c2 = hex_rgb(pal["fundo2"]), hex_rgb(pal["fundo1"])
        self.acento, self.texto = hex_rgb(pal["acento"]), hex_rgb(pal["texto"])
        yy, xx = torch.meshgrid(torch.linspace(0, 1, H, device=DEV), torch.linspace(0, 1, W, device=DEV), indexing="ij")
        dist = (((xx - 0.5) ** 2 + ((yy - 0.45) * H / W) ** 2).sqrt() / 0.7).clamp(0, 1)[None]
        self.fundo = self.c1 * (1 - dist) + self.c2 * dist
        self.escuro = 0.35 + 0.25 * dist  # sobre filmagem: escurece o centro para o texto ler bem
        self.vis = Visual(vis, xx, yy, dist[0]) if vis else None
        if self.vis:
            c = self.vis.c
            lum = lambda x: float((x.flatten() * torch.tensor([0.2126, 0.7152, 0.0722], device=DEV)).sum())
            # acento legível: se a cor de destaque some no fundo (ex.: marca-texto em papel claro), usa a da paleta que mais contrasta
            self.acento = c[2] if abs(lum(c[2]) - lum(c[0])) > 0.3 else max((c[2], c[4], c[5]), key=lambda x: abs(lum(x) - lum(c[0])))
            self.texto = c[3]
        self.xx, self.yy = xx * W, yy * H

    _linhas: dict = {}

    def linhas(self, txt: str, fonte: str, larg: int, max_l: int, tam: int, minimo=40):
        chave = (txt, fonte, larg, max_l, tam)
        if chave not in Motion._linhas:
            Motion._linhas[chave] = self._quebrar(txt, fonte, larg, max_l, tam, minimo)
        return Motion._linhas[chave]

    def _quebrar(self, txt, fonte, larg, max_l, tam, minimo):
        while True:
            f = ImageFont.truetype(fonte, tam)
            out, atual = [], ""
            for w in _palavras_quebraveis(txt, f, larg):
                t = (atual + " " + w).strip() if not _cjk(w) else atual + w
                if f.getlength(t) <= larg or not atual:
                    atual = t
                else:
                    out.append(atual)
                    atual = w
            if atual:
                out.append(atual)
            if len(out) <= max_l or tam <= minimo:
                return out[:max_l], tam
            tam -= 6

    def quadro(self, q: int, base: torch.Tensor | None = None) -> torch.Tensor:
        t, seg, d, f = q / FPS, self.n / FPS, self.d, self.f
        if self.vis:
            fr = self.vis.fundo(t) if base is None else base * (0.55 + 0.45 * (self.vis.painel != "nenhum"))
            fr = self.vis.aplicar_painel(fr, ease(t / 0.5) * (ease((seg - t) / 0.35) if seg > 1.2 else 1.0))
        else:
            fr = self.fundo.clone() if base is None else base * self.escuro
        lx = int(W * 0.08 + 40 * math.sin(t * 0.6))
        fr[:, int(H * 0.18):int(H * 0.18) + 6, lx:lx + int(260 * ease(t / 0.8))] = self.acento
        sai = ease((seg - t) / 0.35) if seg > 1.2 else 1.0
        m = self.modelo

        if m == "palavra_chave":
            ls, tam = self.linhas((d.get("texto") or "").upper(), f["titulo"], 1500, 3, 150)
            alt = tam * 1.1
            y0 = H / 2 - alt * (len(ls) - 1) / 2
            for i, l in enumerate(ls):
                k = ease((t - 0.12 * i) / 0.45)
                colar(fr, self.texto, Texto.mascara(l, f["titulo"], tam)[0], W / 2, y0 + i * alt + 40 * (1 - k),
                      k * sai, 0.92 + 0.08 * k, sombra=True)
        elif m in ("numero", "data"):
            if m == "data":
                txt = d.get("valor") or d.get("texto") or ""
            else:
                pre, num, suf, dec = partes_numero(d.get("valor") or "")
                txt = pre + fmt(num * ease(t / min(1.6, seg * 0.6)), dec) + suf
            tam = 230  # valores longos ("século III a.C.") encolhem até caber no painel
            while tam > 90 and f["forte"] and ImageFont.truetype(f["forte"], tam).getlength(txt.strip()) > W * 0.66:
                tam -= 20
            colar(fr, self.acento, Texto.mascara(txt.strip(), f["forte"], tam)[0], W / 2, H * 0.45,
                  ease(t / 0.4) * sai, sombra=True)
            if d.get("rotulo"):
                ls, tam = self.linhas(d["rotulo"], f["texto"], 1400, 2, 64)
                kr = ease((t - 0.5) / 0.5)
                for i, l in enumerate(ls):
                    colar(fr, self.texto, Texto.mascara(l, f["texto"], tam)[0], W / 2, H * 0.68 + i * tam * 1.2 + 30 * (1 - kr), kr * sai)
        elif m == "citacao":
            ls, tam = self.linhas("“" + (d.get("texto") or "").strip("\"“”") + "”", f["serifa"], 1400, 5, 84)
            y = H * 0.30
            for i, l in enumerate(ls):
                k = ease((t - 0.25 * i) / 0.5)
                colar(fr, self.texto, Texto.mascara(l, f["serifa"], tam)[0], W / 2, y + 20 * (1 - k), k * sai)
                y += tam * 1.25
            if d.get("autor"):
                colar(fr, self.acento, Texto.mascara("— " + d["autor"], f["texto"], 52)[0], W / 2, y + 50,
                      ease((t - 0.25 * len(ls) - 0.2) / 0.5) * sai)
        elif m == "lista":
            y = H * 0.24
            titulo = d.get("texto") or d.get("rotulo") or ""
            if titulo:
                colar(fr, self.acento, Texto.mascara(titulo, f["titulo"], 96)[0], W / 2, y, ease(t / 0.4) * sai)
                y += 130
            itens = (d.get("itens") or [])[:4]
            passo = max(0.35, min(1.2, (seg - 1.0) / max(1, len(itens))))
            for i, it in enumerate(itens):
                k = ease((t - 0.3 - passo * i) / 0.4)
                mk = Texto.mascara("•  " + it, f["texto"], 64)[0]
                colar(fr, self.texto, mk, W * 0.16 + mk.shape[2] / 2 - 60 * (1 - k), y + 40, k * sai)
                y += 100
        elif m == "comparacao":
            va, vb = partes_numero(d.get("valor") or "0"), partes_numero(d.get("valor_b") or "0")
            mx = max(abs(va[1]), abs(vb[1]), 1e-9)
            k = ease((t - 0.3) / min(1.4, seg * 0.6))
            for j, (rot, v, cor) in enumerate([(d.get("rotulo") or "A", va, self.acento), (d.get("rotulo_b") or "B", vb, self.texto)]):
                y = int(H * (0.38 + 0.22 * j))
                mr = Texto.mascara(rot, f["texto"], 56)[0]
                colar(fr, self.texto, mr, W * 0.12 + mr.shape[2] / 2, y - 70, ease(t / 0.4) * sai)
                larg = max(8, int(1300 * abs(v[1]) / mx * k))
                x0 = int(W * 0.12)
                fr[:, y - 30:y + 30, x0:x0 + larg] = fr[:, y - 30:y + 30, x0:x0 + larg] * (1 - sai) + cor * sai
                mv = Texto.mascara(fmt(v[1] * k, v[3]) + v[2], f["forte"], 72)[0]
                colar(fr, self.texto, mv, x0 + larg + 40 + mv.shape[2] / 2, y, sai)
        elif m == "local":
            k = ease(t / 0.6)
            cx, cy = W / 2, H * 0.33
            dist = ((self.xx - cx) ** 2 + (self.yy - cy) ** 2).sqrt()
            r = 30 + 60 * ((t * 0.8) % 1)
            anel = ((dist - 14).abs() < 3).float() + ((dist - r).abs() < 2).float() * (1 - (t * 0.8) % 1)
            a = anel.clamp(0, 1)[None] * sai
            fr.mul_(1 - a).add_(self.acento * a)
            ls, tam = self.linhas((d.get("texto") or d.get("valor") or "").upper(), f["titulo"], 1500, 2, 140)
            for i, l in enumerate(ls):
                colar(fr, self.texto, Texto.mascara(l, f["titulo"], tam)[0], W / 2, H * 0.52 + i * tam * 1.1 + 30 * (1 - k), k * sai, sombra=True)
            if d.get("rotulo"):
                colar(fr, self.acento, Texto.mascara(d["rotulo"], f["texto"], 56)[0], W / 2, y_rotulo_local(H, len(ls), tam),
                      ease((t - 0.4) / 0.5) * sai)
        return fr


def y_rotulo_local(altura: int, n_linhas: int, tam: int) -> float:
    """Centro do rótulo do cartão de lugar: abaixo da última linha do nome. Fixo em 70% da tela, ficava por cima da
    2ª linha (caso real, 18/11: o rótulo sobre o nome em duas linhas)."""
    ultima = altura * 0.52 + (max(1, n_linhas) - 1) * tam * 1.1  # centro da última linha, como o desenho do nome
    return max(altura * 0.70, ultima + tam * 0.55 + 50)  # meia letra do nome + meia do rótulo (56 px) + folga


def partes_numero(valor: str):
    m = re.search(r"-?\d[\d.,]*", valor)
    if not m:
        return valor, 0.0, "", 0
    bruto = m.group(0)
    if IDIOMA in ("en", "ja", "zh", "ko"):  # 1,234.5: vírgula separa milhar, ponto é decimal (prova em japonês, 15/11)
        dec = len(bruto.split(".")[1]) if "." in bruto else 0
        return valor[: m.start()], float(bruto.replace(",", "")), valor[m.end():], dec
    dec = len(bruto.split(",")[1]) if "," in bruto else 0
    return valor[: m.start()], float(bruto.replace(".", "").replace(",", ".")), valor[m.end():], dec


IDIOMA = "pt"  # o idioma do áudio (job["idioma"]): números no jeito dele


def fmt(n: float, dec: int) -> str:
    s = f"{n:,.{dec}f}"
    if IDIOMA in ("en", "ja", "zh", "ko"):
        return s  # 1,234.5
    if IDIOMA == "pl":
        return s.replace(",", " ").replace(".", ",")  # 1 234,5
    return s.replace(",", "X").replace(".", ",").replace("X", ".")  # 1.234,5


def _cjk(t: str) -> bool:
    return any(ord(c) >= 0x2E80 for c in t)


def _palavras_quebraveis(txt: str, f, larg: float) -> list[str]:
    """Japonês e chinês não separam palavras por espaço: o pedaço que não cabe na linha quebra por caractere."""
    out = []
    for w in txt.split():
        if _cjk(w) and f.getlength(w) > larg:
            out += list(w)
        else:
            out.append(w)
    return out


# ======================= legenda palavra por palavra na GPU =======================

class Legenda:
    """Legenda palavra por palavra (ou por frase) em 6 estilos (tela 25): classica, faixa, grande,
    karaoke, serifa e unica. Tamanho, posição, margem e cores vêm da configuração do projeto."""

    def __init__(self, cfg: dict | None, fonte: str, fontes: dict | None = None):
        self.cfg = cfg
        if not cfg:
            return
        self.pal = cfg["palavras"]
        self.grupos = cfg["grupos"]
        self.modo = cfg["modo"]
        self.vao = 0.04 if cfg.get("sem_espaco") else 0.32  # japonês e chinês: sem espaço entre os trechos
        self.cor, self.dest = hex_rgb(cfg["cor"]), hex_rgb(cfg["destaque"])
        antigos = {"documentario": "classica", "marca_texto": "faixa", "impacto": "grande", "capsula": "karaoke",
                   "dossie": "serifa", "foco": "unica"}  # nomes de antes de 05/11 (projeto/pacote antigo continua abrindo)
        self.estilo = antigos.get(cfg.get("estilo"), cfg.get("estilo")) or "classica"
        self.esc = {"menor": 0.82, "medio": 1.0, "maior": 1.25}.get(cfg.get("tamanho"), 1.0)
        self.posicao, self.margem = cfg.get("posicao") or "inferior", float(cfg.get("margem", 0.5))
        fontes = fontes or {}
        self.fonte = fontes.get("serifa", fonte) if self.estilo == "serifa" and not cfg.get("fonte_pacote") else fonte
        self.preto = torch.zeros(3, 1, 1, device=DEV)
        self.caixa = hex_rgb(cfg["caixa"]) if cfg.get("caixa") else None  # cor da caixa vinda do pacote de motion
        self.escuro = hex_rgb("#141414")
        self.papel = self.caixa if self.caixa is not None else hex_rgb("#efe6d2")
        lum = float((self.dest.flatten() * torch.tensor([0.2126, 0.7152, 0.0722], device=DEV)).sum())
        self.dest_papel = self.dest if lum < 0.45 else hex_rgb("#B3261E")  # destaque claro some no papel: vira tinta vermelha

    def _y(self, tam: int) -> float:
        m = 40 + self.margem * 160 + (H * 0.18 if H > W else 0)  # margem segura; no 9:16 fica acima dos botões do Shorts/TikTok
        return {"superior": m + tam / 2, "centro": H / 2}.get(self.posicao, H - m - tam / 2)

    def _caixa(self, fr, x0, y0, x1, y1, cor, alfa):
        x0, y0, x1, y1 = max(0, int(x0)), max(0, int(y0)), min(W, int(x1)), min(H, int(y1))
        if x1 > x0 and y1 > y0:
            fr[:, y0:y1, x0:x1] = fr[:, y0:y1, x0:x1] * (1 - alfa) + cor * alfa

    def aplicar(self, fr: torch.Tensor, t: float):
        if not self.cfg or self.modo == "nenhuma":
            return
        g = None
        for gi in self.grupos:  # grupos ordenados; busca simples
            if self.pal[gi[0]]["ini"] <= t < self.pal[gi[-1]]["fim"] + 0.05:
                g = gi
                break
        if g is None:
            return
        atual = None
        if self.modo == "palavra" or self.estilo == "unica":
            for i in g:
                if self.pal[i]["ini"] <= t:
                    atual = i
        est = self.estilo
        if est == "unica":  # uma palavra grande por vez (o marcador de tempo "00:16" saiu: sem sentido no Short, 06/11)
            if atual is None:
                return
            tam = int(110 * self.esc)
            y = self._y(tam)
            mf, mc = Texto.mascara(self.pal[atual]["t"].upper(), self.fonte, tam, contorno=6)
            colar(fr, self.preto, mc, W / 2, y, 0.95)
            colar(fr, self.cor, mf, W / 2, y)
            return
        tam = int(64 * self.esc * (1.35 if est == "grande" else 1))
        textos = [self.pal[i]["t"].upper() if est == "grande" else self.pal[i]["t"] for i in g]
        contorno = 5 if est in ("classica", "grande", "faixa") else 0  # marca-texto sem caixa precisa de contorno
        masc = [Texto.mascara(tx, self.fonte, tam, contorno=contorno) for tx in textos]
        espaco = tam * self.vao
        lim = W * (0.84 if H > W else 0.9)  # 9:16: margem lateral de 8% de cada lado
        largura = lambda js: sum(masc[j][0].shape[2] for j in js) + espaco * (len(js) - 1)
        linhas = [list(range(len(g)))]
        if largura(linhas[0]) > lim and len(g) > 1:  # quebra em 2 linhas equilibradas antes de encolher a letra
            k = min(range(1, len(g)), key=lambda k: max(largura(range(k)), largura(range(k, len(g)))))
            linhas = [list(range(k)), list(range(k, len(g)))]
        maior = max(largura(l) for l in linhas)
        if maior > lim:  # ainda não coube: diminui a fonte
            tam = int(tam * lim / maior)
            masc = [Texto.mascara(tx, self.fonte, tam, contorno=contorno) for tx in textos]
            espaco = tam * self.vao
        alt = max(m[0].shape[1] for m in masc)
        passo, y0 = alt * 1.18, self._y(tam)
        ancora = {"superior": 0, "centro": (len(linhas) - 1) / 2}.get(self.posicao, len(linhas) - 1)
        for n_l, js in enumerate(linhas):
            larg = largura(js)
            x, y = W / 2 - larg / 2, y0 + passo * (n_l - ancora)
            if est == "karaoke" or (self.caixa is not None and est in ("classica", "grande")):
                self._caixa(fr, x - 34, y - alt / 2 - 18, x + larg + 34, y + alt / 2 + 18,
                            self.escuro if self.caixa is None else self.caixa, 0.78 if self.caixa is None else 0.95)
            elif est == "serifa":
                self._caixa(fr, x - 28, y - alt / 2 - 14, x + larg + 28, y + alt / 2 + 14, self.papel, 0.94)
            self._palavras(fr, est, [g[j] for j in js], [masc[j] for j in js], x, y, espaco, atual, t)

    def _palavras(self, fr, est, g, masc, x, y, espaco, atual, t):
        for i, (mf, mc) in zip(g, masc):
            w = mf.shape[2]
            if est == "faixa" and i == atual:  # faixa de marca-texto atrás da palavra falada
                self._caixa(fr, x - 8, y - mf.shape[1] / 2 - 4, x + w + 8, y + mf.shape[1] / 2 + 4, self.dest, 0.95)
                colar(fr, self.escuro, mf, x + w / 2, y)
            elif est == "serifa":  # entrada de digitação: cada palavra aparece quando é falada
                if self.pal[i]["ini"] <= t + 0.02:
                    colar(fr, self.dest_papel if i == atual else self.escuro, mf, x + w / 2, y)
            elif est == "karaoke":
                colar(fr, self.dest if i == atual else self.cor, mf, x + w / 2, y)
            elif est == "faixa":
                colar(fr, self.preto, mc, x + w / 2, y, 0.95)
                colar(fr, self.cor, mf, x + w / 2, y)
            else:
                esc = 1.08 if i == atual else 1.0
                colar(fr, self.preto, mc, x + w / 2, y, 0.95, esc)
                colar(fr, self.dest if i == atual else self.cor, mf, x + w / 2, y, 1.0, esc)
            x += w + espaco


def _nitidez(fr: torch.Tensor) -> torch.Tensor:
    """Onde a imagem está em foco (o assunto): laplaciano da luminância, em grade 48×27."""
    y = F.avg_pool2d((0.299 * fr[0] + 0.587 * fr[1] + 0.114 * fr[2])[None, None], 4)
    lap = torch.tensor([[0, 1, 0], [1, -4, 1], [0, 1, 0]], device=fr.device, dtype=y.dtype)[None, None]
    return F.adaptive_avg_pool2d(F.conv2d(y, lap, padding=1).abs(), (27, 48))[0, 0]


def lugar_livre(fr: torch.Tensor, a: torch.Tensor, evitar=None) -> tuple[int, int]:
    """Deslocamento (dy, dx) que tira a caixa do motion de cima do assunto em foco, sem descer na legenda.
    (0, 0) quando a caixa é de tela inteira ou mudar não compensa (ganho < 30%)."""
    H, W = a.shape
    ys, xs = torch.nonzero(a > 0.05, as_tuple=True)
    if ys.numel() == 0:
        return 0, 0
    y0, y1, x0, x1 = ys.min().item(), ys.max().item() + 1, xs.min().item(), xs.max().item() + 1
    bh, bw = y1 - y0, x1 - x0
    if bh > 0.6 * H or bw > 0.6 * W:
        return 0, 0
    mapa = _nitidez(fr)
    gh, gw = mapa.shape

    def custo(ty, tx):
        r0, c0 = int(ty / H * gh), int(tx / W * gw)
        v = mapa[r0:max(r0 + 1, int((ty + bh) / H * gh)), c0:max(c0 + 1, int((tx + bw) / W * gw))].mean().item()
        if evitar:  # caixa por cima de cabeça (pessoa ou animal) custa muito: nunca duas caras uma sobre a outra
            ix = max(0.0, min(tx + bw, evitar[2] * W) - max(tx, evitar[0] * W))
            iy = max(0.0, min(ty + bh, evitar[3] * H) - max(ty, evitar[1] * H))
            v += 1e3 * ix * iy / max(1.0, (evitar[2] - evitar[0]) * W * (evitar[3] - evitar[1]) * H)
        return v
    mx, topo, base = int(0.05 * W), int(0.06 * H), int(0.78 * H)  # margens; a legenda mora abaixo de 78%
    cols = [mx, (W - bw) // 2, W - mx - bw]
    lins = [topo, max(topo, min(y0, base - bh)), max(topo, base - bh)]
    atual = custo(y0, x0)
    c, ty, tx = min((custo(ty, tx), ty, tx) for ty in lins for tx in cols)
    return (ty - y0, tx - x0) if c < 0.7 * atual else (0, 0)


def deslocar(img: torch.Tensor, dy: int, dx: int) -> torch.Tensor:
    if not (dy or dx):
        return img
    out = torch.zeros_like(img)
    H, W = img.shape[1:]
    out[:, max(0, dy):H + min(0, dy), max(0, dx):W + min(0, dx)] = img[:, max(0, -dy):H - max(0, dy), max(0, -dx):W - max(0, dx)]
    return out


FFMPEG = "ffmpeg"  # o main troca pelo do trabalho
_EMPILHADOS: dict = {}  # rgba.mp4 aberto por pasta: (quadros, índice do último lido, último quadro)


def _quadros_empilhados(arq: str):
    """rgba.mp4 do motor HTML (cor já multiplicada pelo alfa, sobre preto, em cima; alfa em cinza embaixo), decodificado
    na GPU (d3d11va) → quadros RGBA comuns (3+1, 0..1), os mesmos que o PNG daria."""
    import os
    info = subprocess.run([FFMPEG, "-hide_banner", "-i", arq], capture_output=True).stderr.decode("utf-8", "replace")
    w, h2 = (int(x) for x in re.search(r"Video: .*?(\d{3,5})x(\d{3,5})", info).groups())
    p = subprocess.Popen([FFMPEG, "-hide_banner", "-loglevel", "error", "-hwaccel", "d3d11va", "-i", arq,
                          "-pix_fmt", "nv12", "-f", "rawvideo", "-"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    tam, h = w * h2 * 3 // 2, h2 // 2
    try:
        while len(buf := p.stdout.read(tam)) == tam:
            rgb = nv12_para_rgb(buf, w, h2)
            a = rgb[:, h:].mean(0, keepdim=True)
            yield torch.cat([(rgb[:, :h] / a.clamp(min=1 / 255)).clamp(0, 1), a])
    finally:
        p.kill()
        p.wait()


def _quadro_empilhado(pasta: str, k: int) -> torch.Tensor:
    """Quadro k da gravação empilhada, lida em ordem (pedido para trás reabre; depois do fim repete o último)."""
    import os
    g, i, ultimo = _EMPILHADOS.get(pasta, (None, -1, None))
    if g is None or k < i:
        g, i, ultimo = _quadros_empilhados(os.path.join(pasta, "rgba.mp4")), -1, None
    while i < k:
        try:
            ultimo, i = next(g), i + 1
        except StopIteration:
            break
    _EMPILHADOS[pasta] = (g, i, ultimo)
    return ultimo


def colar_png(fr: torch.Tensor, pasta: str, k: int, desl: tuple[int, int] = (0, 0)) -> torch.Tensor:
    """Quadro k (PNG com alfa, ou rgba.mp4 da gravação rápida) da cena HTML por cima do quadro; a mistura é feita na GPU."""
    import os
    if os.path.exists(os.path.join(pasta, "rgba.mp4")):
        img = _quadro_empilhado(pasta, k)
        if img is None:
            return fr
    else:
        arqs = sorted(x for x in os.listdir(pasta) if x.endswith(".png"))
        if not arqs:
            return fr
        img = torch.from_numpy(np.asarray(Image.open(os.path.join(pasta, arqs[min(k, len(arqs) - 1)])).convert("RGBA"))).to(DEV)
        img = img.permute(2, 0, 1).float() / 255
    if img.shape[1:] != fr.shape[1:]:  # cena 16:9 sobre vídeo 9:16: encaixa inteira, centralizada, sem esticar
        h, w = img.shape[1:]
        esc = min(fr.shape[2] / w, fr.shape[1] / h)
        img = F.interpolate(img[None], size=(max(2, round(h * esc)), max(2, round(w * esc))), mode="bilinear", align_corners=False)[0]
        y0, x0 = (fr.shape[1] - img.shape[1]) // 2, (fr.shape[2] - img.shape[2]) // 2
        tela = torch.zeros((4, *fr.shape[1:]), device=fr.device)
        tela[:, y0:y0 + img.shape[1], x0:x0 + img.shape[2]] = img
        img = tela
    img = deslocar(img, *desl)
    a = img[3:4]
    return fr * (1 - a) + img[:3] * a


def desl_png(fr: torch.Tensor, pasta: str, evitar=None) -> tuple[int, int]:
    """Lugar livre para a entrada inteira: junta o alfa de 5 quadros (a caixa anima) e mede no primeiro quadro da filmagem."""
    import os
    a = None
    if os.path.exists(os.path.join(pasta, "rgba.mp4")):  # gravação rápida: o motor já guardou a união do alfa dos mesmos 5 quadros
        a = torch.from_numpy(np.asarray(Image.open(os.path.join(pasta, "alfa.png")).convert("L")).copy()).to(DEV).float() / 255
    else:
        arqs = sorted(x for x in os.listdir(pasta) if x.endswith(".png"))
        for i in range(5 if arqs else 0):
            q = torch.from_numpy(np.asarray(Image.open(os.path.join(pasta, arqs[(len(arqs) - 1) * i // 4])).convert("RGBA"))[..., 3].copy()).to(DEV).float() / 255
            a = q if a is None else torch.maximum(a, q)
    if a is None:
        return 0, 0
    return lugar_livre(fr, a, evitar) if a.shape == fr.shape[1:] else (0, 0)


def sobrepor(fr: torch.Tensor, sob: list, q: int, cache: dict, paleta: dict, fontes: dict, vis: dict | None = None, evitar=None) -> torch.Tensor:
    """Motion por cima da filmagem (tela 20, modo 'sobre a filmagem'), com entrada e saída de 0,25 s."""
    for i, o in enumerate(sob):
        if o["q0"] <= q < o["q1"]:
            n, k = o["q1"] - o["q0"], q - o["q0"]
            if o.get("png_dir"):  # cena real da biblioteca, renderizada no motor HTML com transparência
                if ("desl", i) not in cache:  # decide uma vez por entrada: a caixa não pula no meio
                    cache[("desl", i)] = desl_png(fr, o["png_dir"], evitar)
                return colar_png(fr, o["png_dir"], k, cache[("desl", i)])
            if i not in cache:
                cache[i] = Motion(o["motion"], paleta, fontes, n, vis)
            ent = o.get("entrada") if n > len((o.get("entrada") or {}).get("quadros") or []) + 8 else None
            if ent and k < len(ent["quadros"]):  # animação de entrada do NetWorking: só a camada do motion se mexe, a filmagem fica
                e = ent["quadros"][k]
                est, um = (e[0], e[1], e[2], e[3], e[4], e[5], 0.0, 1.0), torch.ones_like(fr)
                texto = cache[i].quadro(k, base=um * 0)        # a camada do motion sozinha (texto, traços)
                passa = cache[i].quadro(k, base=um) - texto    # quanto da filmagem aparece por baixo dela (1 = toda)
                passa = 1 + pousar(passa - 1, _PRETO, est, ent.get("mascara"))
                return fr * passa + pousar(texto, _PRETO, est, ent.get("mascara"))
            a = ease((n - k) / (0.25 * FPS)) if ent else min(ease(k / (0.25 * FPS)), ease((n - k) / (0.25 * FPS)))
            return fr * (1 - a) + cache[i].quadro(k, base=fr) * a
    return fr


# ======================= identidade de edição do pacote (docs/MOTION-PACOTES.md, "edicao") =======================

def ler_pngs(pasta: str) -> list:
    """Quadros RGBA (uint8, na RAM) de uma gravação do motor HTML; sobem para a GPU um por vez."""
    import os
    return [np.asarray(Image.open(os.path.join(pasta, a)).convert("RGBA")) for a in sorted(os.listdir(pasta)) if a.endswith(".png")]


def rgba_gpu(a: np.ndarray) -> torch.Tensor:
    t = torch.from_numpy(a).to(DEV).permute(2, 0, 1).float() / 255
    if t.shape[1:] != (H, W):
        t = F.interpolate(t[None], size=(H, W), mode="bilinear", align_corners=False)[0]
    return t


def por_cima(fr: torch.Tensor, rgba: torch.Tensor) -> torch.Tensor:
    a = rgba[3:4]
    return fr * (1 - a) + rgba[:3] * a


def vista(src: torch.Tensor, z: float, cx: float, cy: float, rot: float = 0.0, borda: str = "border") -> torch.Tensor:
    """Recorte W×H da imagem: zoom z, centro (cx, cy) em -1..1 e giro em radianos, sem mostrar a borda."""
    z = max(z, 1.0 + abs(rot) * 1.2)
    lim = 1 - 1 / z
    cx, cy = max(-lim, min(lim, cx)), max(-lim, min(lim, cy))
    c, s = math.cos(rot), math.sin(rot)
    theta = torch.tensor([[c / z, -s * (H / W) / z, cx], [s * (W / H) / z, c / z, cy]], device=DEV, dtype=torch.float32)[None]
    grade = F.affine_grid(theta, (1, 3, H, W), align_corners=False)
    return F.grid_sample(src[None], grade, mode="bilinear", padding_mode=borda, align_corners=False)[0]


DERIVA_CARTAO = 0.012   # aproximação por segundo do cartão (foto como objeto), além da câmera dentro dele (prova 10/11)
DERIVA_POS_FOCO = 0.015  # zoom por segundo depois do 'foco' (1,5%/s: perto de um Ken Burns calmo, sem estourar a resolução)


def suave(k: float) -> float:
    k = min(1.0, max(0.0, k))
    return 0.5 - 0.5 * math.cos(math.pi * k)


def mola(t: float, f: float = 11.0, a: float = 5.0) -> float:
    """0 → 1 passando do ponto e voltando, como uma mola."""
    return 1 - math.exp(-a * max(0.0, t)) * math.cos(f * max(0.0, t))


def pousar(src: torch.Tensor, fundo: torch.Tensor, est: tuple, mascara: str | None = None, papel=None, u=None) -> torch.Tensor:
    """Põe `src` sobre `fundo` no estado pedido: (escala, x, y, giro em graus, opacidade, máscara 0–1, moldura 0–1, zoom
    dentro). É o desenho das coreografias de foto e da entrada dos motions por cima (motor_morph/nucleo/motion/coreografia.py)."""
    s, x, y, giro, opac, masc, mold, zoom = est
    s = max(s, 0.02)
    r = math.radians(giro)
    c, sn = math.cos(r), math.sin(r)
    a, b, d2, e = c / s, -sn * (H / W) / s, sn * (W / H) / s, c / s
    ox, oy = 2 * x, 2 * y
    theta = torch.tensor([[a, b, -(a * ox + b * oy)], [d2, e, -(d2 * ox + e * oy)]], device=DEV, dtype=torch.float32)[None]
    g = F.affine_grid(theta, (1, 3, H, W), align_corners=False)  # coordenadas dentro da foto (-1 a 1)
    gx, gy = g[0, ..., 0], g[0, ..., 1]
    img = F.grid_sample(src[None], g / zoom, mode="bilinear", padding_mode="border", align_corners=False)[0]
    px, py = s * W / 2, s * H / 2  # meia largura e meia altura da foto, em pixels
    bx, by = (1 - gx.abs()) * px, (1 - gy.abs()) * py  # distância até a borda da foto (negativa fora dela)
    alfa = (bx + 0.5).clamp(0, 1) * (by + 0.5).clamp(0, 1) * opac
    if masc < 0.999:
        m = mascara
        if m == "circulo":
            rev = ((masc * 1.5 - (gx ** 2 + gy ** 2).sqrt() / 1.4142) / 0.04).clamp(0, 1)
        elif m == "faixas":
            faixa = ((gx + 1) / 2 * 5).floor().clamp(0, 4)
            rev = (((masc * 1.8 - faixa * 0.2).clamp(0, 1) * 1.02 - (gy + 1) / 2) / 0.02).clamp(0, 1)
        elif m == "meia":  # tela dividida: vale a posição na TELA, não na foto
            rev = ((masc - u) * W + 0.5).clamp(0, 1)
        elif m == "cortina_y":
            rev = ((masc * 1.04 - (gy + 1) / 2) / 0.04).clamp(0, 1)
        else:  # cortina
            rev = ((masc * 1.04 - (gx + 1) / 2) / 0.04).clamp(0, 1)
        alfa = alfa * rev
    fr = fundo
    if mold > 0.003:  # sombra e papel da moldura; somem quando a foto cresce para a tela cheia
        borda = max(6.0, 0.012 * H)
        sombra = ((bx + 60) / 120).clamp(0, 1) * (((1 - (gy - 0.03).abs()) * py + 60) / 120).clamp(0, 1)
        fr = fr * (1 - 0.55 * sombra * mold * opac)
        papel = (bx + borda + 0.5).clamp(0, 1) * (by + borda + 0.5).clamp(0, 1) * mold * opac
        fr = fr + (papel - fr) * papel
    fr = fr + (img - fr) * alfa
    return fr


def _espacado(d, xy, txt: str, f, fill, track: float) -> None:
    """Texto com espaço entre as letras (o PIL não tem letter-spacing)."""
    x, y = xy
    for ch in txt:
        d.text((x, y), ch, font=f, fill=fill)
        x += f.getlength(ch) + track


class Figura:
    """Figura em foco (análise de imagem; motor_morph/nucleo/producao/mapa_obra.py decide, aqui só se desenha): o resto do quadro escurece
    de leve, a figura fica acesa pela máscara exata (a mesma câmera aplicada à obra e à máscara) e um cartão pequeno com
    o comentário entra no lugar livre mais longe da figura (gpu/lugar_cartao.py; 0% sobre a máscara, conferido).
    Modelos (campo figura_texto): balao, maquina, galeria, cinematico, impasto, cinejornal, cada um com as letras e as
    cores do estilo da biblioteca de onde veio (mapa_obra.MODELOS). Nada de círculo, seta ou cartão grande."""
    VIDRO, OURO, CLARO = (9, 12, 11), (202, 175, 120), (218, 212, 198)
    PAPEL, TINTA, OCRE, FIO = (216, 209, 190), (42, 34, 24), (102, 89, 68), (138, 118, 72)
    LETRAS_S = 26  # máquina de escrever: letras por segundo

    def __init__(self, fig: dict, src: torch.Tensor, n_cena: int = 0):
        self.masc = self._mascara(fig["mascara"], src)
        # destaque contínuo: vindo de outra região, a luz passa da máscara anterior para esta durante a viagem da câmera
        self.masc_de = self._mascara(fig["mascara_de"], src) if fig.get("mascara_de") else None
        self.troca = fig.get("troca") or [1.0]
        self.luz, self.escuro, self.q_seg = fig["luz"], float(fig.get("escuro", 0.58)), int(fig.get("q_seg", 0))
        self.b, self.n_cena, self.reserva = fig.get("balao"), n_cena, float(fig.get("reserva_base") or 0)
        self.cache: dict = {}

    @staticmethod
    def _mascara(arq, src: torch.Tensor) -> torch.Tensor:
        if isinstance(arq, list):  # cartão de texto sem figura acesa (data, citação): fica longe de todas as regiões do mapa
            return torch.stack([Figura._mascara(a, src) for a in arq]).amax(0) if arq else torch.zeros_like(src[:1])
        m = Image.open(arq).convert("L")
        t = inteira(torch.from_numpy(np.asarray(m).copy()).to(DEV).float()[None] / 255, 0.0)  # a mesma tela da obra
        t = F.interpolate(t[None], size=src.shape[1:], mode="bilinear", align_corners=False)[0].clamp(0, 1)
        return borrar(t, max(2, round(src.shape[2] / 500))).clamp(0, 1)  # borda macia: o recorte não fica serrilhado

    def acender(self, fr: torch.Tensor, q: int, cam_q) -> torch.Tensor:
        l = float(self.luz[min(q, len(self.luz) - 1)])
        if l <= 0.001:
            return fr
        mv = vista(self.masc, *cam_q)
        t = float(self.troca[min(q, len(self.troca) - 1)])
        if self.masc_de is not None and t < 1:
            mv = vista(self.masc_de, *cam_q) * (1 - t) + mv * t
        cinza = fr.mean(0, keepdim=True).expand_as(fr)
        fundo = (fr + (cinza - fr) * 0.35 * l) * (1 - self.escuro * l)
        return fundo * (1 - mv) + fr * mv  # a figura fica com a cor EXATA da obra (caso real: o reforço de brilho a deixava azulada)

    # ------------------------------------------------ cartão ------------------------------------------------
    def _fundo_impasto(self, tam: tuple, sb: int, tw: int, th: int, u: float) -> Image.Image:
        """Faixa de tinta grossa (cobalto → violeta) com riscos de espátula e um toque de ouro (identidade do lemo.impasto)."""
        from PIL import ImageFilter
        lw, lh = tam
        g = np.zeros((lh, lw, 4), np.float32)
        xs = np.linspace(0, 1, lw)[None, :, None]
        g[..., :3] = np.array([47, 79, 154]) * (1 - xs) + np.array([90, 74, 122]) * xs
        rng = np.random.default_rng(7)
        riscos = np.repeat(rng.normal(0, 1, (lh, 1)), lw, 1) + np.cumsum(rng.normal(0, 0.12, (lh, lw)), 1) * 0.15
        g[..., :3] *= (1 + 0.10 * np.tanh(riscos))[..., None]
        forma = Image.new("L", tam, 0)
        ImageDraw.Draw(forma).polygon([(sb, sb + 6 * u), (sb + tw - 20 * u, sb), (sb + tw, sb + th * 0.45),
                                       (sb + tw - 34 * u, sb + th), (sb + 4 * u, sb + th - 4 * u)], fill=255)
        g[..., 3] = np.asarray(forma.filter(ImageFilter.GaussianBlur(1.2 * u)), np.float32) * 0.96
        img = Image.fromarray(g.clip(0, 255).astype(np.uint8), "RGBA")
        ImageDraw.Draw(img).ellipse([sb + 8 * u, sb + th / 2 - 16 * u, sb + 40 * u, sb + th / 2 + 16 * u], fill=(246, 200, 106, 235))
        return img

    def _rasterizar(self, texto: str, titulo: str) -> dict:
        """Uma vez por comentário: o fundo do cartão e o texto em camadas separadas (a máquina de escrever e a varredura
        revelam o texto sem desenhar de novo a cada quadro)."""
        from PIL import ImageFilter
        b, mod = self.b, self.b["estilo"]
        u = min(W, H) / 1080
        from lugar_cartao import medidas  # o nome e o comentário encolhem até caber (conferido em testes/test_mapa_obra.py)
        md = medidas(mod, titulo, texto, b["fontes"], u, int((0.80 if H > W else 0.28) * W))
        fk, ft, track, tit, linhas, pad, extra, tw = (md[k] for k in ("fk", "ft", "track", "tit", "linhas", "pad", "esq", "tw"))
        lh = int(ft.size * 1.38)
        cab = int(fk.size * 1.5) + (int(14 * u) if mod in ("cinematico", "galeria") else 0)
        th = pad + cab + len(linhas) * lh + pad - int(6 * u)
        sb = int(26 * u)
        tam = (tw + 2 * sb, th + 2 * sb)
        if mod == "cinematico":  # sem caixa: sombra de cinema bem suave atrás do texto
            caixa = Image.new("RGBA", tam, (0, 0, 0, 0))
            som = Image.new("L", tam, 0)
            ImageDraw.Draw(som).ellipse([sb - pad, sb - pad // 2, sb + tw + pad, sb + th + pad // 2], fill=165)
            caixa.putalpha(som.filter(ImageFilter.GaussianBlur(sb)))
        elif mod == "impasto":
            caixa = self._fundo_impasto(tam, sb, tw, th, u)
        else:
            caixa = Image.new("RGBA", tam, (0, 0, 0, 0))
            som = Image.new("L", tam, 0)
            ImageDraw.Draw(som).rounded_rectangle([sb, sb + int(6 * u), sb + tw, sb + th + int(6 * u)], int(12 * u), fill=130)
            caixa.putalpha(som.filter(ImageFilter.GaussianBlur(sb / 2)))
            d = ImageDraw.Draw(caixa)
            fundo, borda, raio = {"balao": (self.VIDRO + (210,), self.OURO + (230,), 14), "maquina": (self.PAPEL + (245,), self.OCRE + (255,), 6),
                                  "galeria": (self.PAPEL + (246,), self.OCRE + (255,), 2), "cinejornal": ((12, 11, 10, 209), None, 0)}[mod]
            d.rounded_rectangle([sb, sb, sb + tw, sb + th], int(raio * u), fill=fundo, outline=borda, width=max(1, int(1.5 * u)))
            if mod == "cinejornal":  # filete creme por dentro, como o cartão de lugar do cinejornal
                e = int(6 * u)
                d.rectangle([sb + e, sb + e, sb + tw - e, sb + th - e], outline=(216, 208, 191, 255), width=max(1, int(2 * u)))
        cor_k, cor_t = {"balao": (self.OURO, self.CLARO), "maquina": (self.OCRE, self.TINTA), "galeria": (self.OCRE, self.TINTA),
                        "cinematico": ((238, 230, 214), (190, 186, 178)), "impasto": ((255, 242, 214), (246, 214, 144)),
                        "cinejornal": ((243, 238, 228), (214, 207, 192))}[mod]
        x0 = sb + pad + extra
        txt = Image.new("RGBA", tam, (0, 0, 0, 0))
        dt = ImageDraw.Draw(txt)
        _espacado(dt, (x0, sb + pad), tit, fk, cor_k + (255,), track)
        if mod in ("cinematico", "galeria"):  # o fio de ouro embaixo do nome
            yl = sb + pad + int(fk.size * 1.35)
            dt.line([x0, yl, x0 + int(min(tw - 2 * pad, 150 * u)), yl], fill=((212, 168, 83) if mod == "cinematico" else self.FIO) + (255,),
                    width=max(1, int(1.5 * u)))
        y, cortes = sb + pad + cab, []
        for li in linhas:
            dt.text((x0, y), li, font=ft, fill=cor_t + (255,))
            cortes.append((y - int(4 * u), y + lh, x0, [ft.getlength(li[:k]) for k in range(len(li) + 1)]))
            y += lh
        gpu = lambda im: torch.from_numpy(np.asarray(im).copy()).to(DEV).permute(2, 0, 1).float() / 255  # noqa: E731
        r = {"caixa": gpu(caixa), "texto": gpu(txt), "linhas": cortes, "u": u}
        r["col"] = torch.arange(r["caixa"].shape[2], device=DEV, dtype=torch.float32)[None, None, :]
        return r

    def _lugar(self, r: dict, it: list) -> None:
        """Lugar livre mais longe da figura (gpu/lugar_cartao.py), com a câmera do começo e do fim do comentário."""
        from lugar_cartao import lugar
        f = 4
        oc = None
        for cam in it[3:5]:
            m = F.max_pool2d(vista(self.masc, *cam)[None], f)[0, 0] > 0.03
            oc = m if oc is None else (oc | m)
        th, tw = r["caixa"].shape[1:]
        u = r["u"]
        if self.reserva:  # faixa de baixo guardada para uma legenda: o cartão nunca vai para lá
            oc = oc[: int(oc.shape[0] * (1 - self.reserva))]
        x, y, pct = lugar(oc.cpu().numpy(), math.ceil(tw / f), math.ceil(th / f), int(36 * u / f), int(24 * u / f))
        r["pos"] = (x * f, y * f)
        print(json.dumps({"cartao": {"cena": self.n_cena, "texto": it[2][:40], "sobre_figura_pct": pct}}, ensure_ascii=False), flush=True)

    def balao(self, fr: torch.Tensor, q: int) -> torch.Tensor:
        if not self.b:
            return fr
        qs = self.q_seg + q
        k = next((i for i, it in enumerate(self.b["itens"]) if it[0] <= qs < it[1]), None)
        if k is None:
            return fr
        it = self.b["itens"][k]
        q0, q1 = it[0], it[1]
        if k not in self.cache:
            self.cache[k] = self._rasterizar(it[2], it[5] if len(it) > 5 else self.b["titulo"])  # cada comentário com o nome dele
            self._lugar(self.cache[k], it)
        r, mod = self.cache[k], self.b["estilo"]
        th, tw = r["caixa"].shape[1:]
        xf, y = r["pos"]
        t_in, t_out = (qs - q0) / FPS, (q1 - qs) / FPS
        sai = ease(t_out / 0.35)
        x, a, corte_cx, corte_tx, holo = xf, 1.0, None, None, None
        if mod in ("balao", "cinejornal"):  # desliza da borda mais perto até o lugar; sai pelo mesmo lado
            dur = 0.45 if mod == "balao" else 0.6
            fora = -tw if xf + tw / 2 < W / 2 else W
            a = min(ease(t_in / dur), sai)
            x = int(fora + (xf - fora) * a)
            if mod == "cinejornal" and 0.7 < t_in < 1.5:  # o holofote passa uma vez pela caixa
                holo = (t_in - 0.7) / 0.8
        elif mod == "cinematico":  # a sombra acende, o texto é revelado por uma varredura da esquerda
            a = min(ease(t_in / 0.8), sai)
            corte_tx = tw * ease(max(0.0, t_in - 0.15) / 1.0)
        elif mod == "impasto":  # a espátula assenta a faixa da esquerda para a direita; o texto vem depois
            a = sai
            corte_cx = tw * ease(t_in / 0.6)
            corte_tx = tw * ease(max(0.0, t_in - 0.4) / 0.5)
        else:  # galeria e máquina: aparecem no lugar (a galeria sobe um pouco)
            a = min(ease(t_in / 0.4), sai)
            y += int((1 - ease(t_in / 0.5)) * 14 * r["u"]) if mod == "galeria" else 0
        if a <= 0.003:
            return fr
        caixa_a, texto_a = r["caixa"][3:4], r["texto"][3:4]
        mole = 18 * r["u"]
        if corte_cx is not None:
            caixa_a = caixa_a * ((corte_cx - r["col"]) / mole + 0.5).clamp(0, 1)
        if corte_tx is not None:
            texto_a = texto_a * ((corte_tx - r["col"]) / mole + 0.5).clamp(0, 1)
        if mod == "maquina":  # letra por letra: só as colunas das letras já batidas aparecem
            n = int(t_in * self.LETRAS_S)
            m = torch.zeros_like(texto_a)
            m[:, :max(0, r["linhas"][0][0]), :] = 1  # o nome da figura, em cima, aparece inteiro
            for y0, y1, x0, offs in r["linhas"]:
                if n <= 0:
                    break
                m[:, max(0, y0):y1, :x0 + int(math.ceil(offs[min(n, len(offs) - 1)]))] = 1
                n -= len(offs) - 1
            texto_a = texto_a * m
        x0, x1, y0, y1 = max(0, x), min(W, x + tw), max(0, y), min(H, y + th)
        if x1 <= x0 or y1 <= y0:
            return fr
        sl = (slice(None), slice(y0 - y, y1 - y), slice(x0 - x, x1 - x))
        fr = fr.clone()
        reg = fr[:, y0:y1, x0:x1]
        ac = caixa_a[sl] * a
        cor_caixa = r["caixa"][:3][sl]
        if holo is not None:  # faixa de luz que atravessa a caixa
            faixa = (1 - ((r["col"][..., sl[2]] - (-0.3 + 1.6 * holo) * tw).abs() / (0.12 * tw))).clamp(0, 1) * 0.18
            cor_caixa = (cor_caixa + faixa).clamp(0, 1)
        reg = reg * (1 - ac) + cor_caixa * ac
        at = texto_a[sl] * a
        fr[:, y0:y1, x0:x1] = reg * (1 - at) + r["texto"][:3][sl] * at
        return fr


class Coreografia:
    """A foto como objeto na tela (motor_morph/nucleo/motion/coreografia.py decide; aqui só se desenha, na placa): entra, pousa numa
    moldura, ganha texto e cresce até a tela cheia. O estado de cada quadro vem pronto no trabalho:
    [escala, x, y, giro, opacidade, máscara, moldura, texto, zoom dentro da foto, deslocamento do fundo]."""
    def __init__(self, co: dict, src: torch.Tensor, pal: dict, fontes: dict, anterior: torch.Tensor | None = None):
        self.co, self.src = co, src
        pequeno = F.interpolate(vista(src, 1.0, 0.0, 0.0)[None], size=(max(2, H // 32), max(2, W // 32)), mode="area")
        self.fundo = F.interpolate(pequeno, size=(H, W), mode="bilinear", align_corners=False)[0] * 0.42  # a própria foto, borrada e escura
        self.anterior = anterior if co.get("fundo") == "anterior" and anterior is not None and anterior.shape == (3, H, W) else None
        self.papel, self.cor_texto, self.acento = hex_rgb("#f4f1ea"), hex_rgb(pal["texto"]), hex_rgb(pal["acento"])
        self.u = torch.linspace(0, 1, W, device=DEV).view(1, W)
        t = co.get("texto") or {}
        self.tam = int(H * (0.085 if W >= H else 0.05))
        self.linhas = [Texto.mascara(l, fontes["titulo"], self.tam)[0] for l in t.get("linhas") or []]
        self.tx, self.ty = W * (0.5 + float(t.get("x", 0))), H * (0.5 + float(t.get("y", 0)))
        cabe = W * (0.36 if W >= H else 0.84)
        self.escala_txt = min(1.0, cabe / max([m.shape[2] for m in self.linhas] or [1]))

    def quadro(self, q: int) -> torch.Tensor:
        s, x, y, giro, opac, masc, mold, txt, zoom, fx = self.co["quadros"][min(q, len(self.co["quadros"]) - 1)]
        if s >= 0.999 and abs(x) < 1e-4 and abs(y) < 1e-4 and abs(giro) < 1e-3 and masc >= 0.999 and opac >= 0.999:
            return vista(self.src, zoom, 0.0, 0.0)  # já na tela cheia: só a câmera chegando devagar
        fundo = self.fundo
        if self.anterior is not None:  # a cena anterior sai empurrada para a esquerda
            d = min(W, max(0, int(round(-fx * W))))
            fundo = self.fundo.clone()
            if d < W:
                fundo[:, :, :W - d] = self.anterior[:, :, d:]
        fr = pousar(self.src, fundo, (s, x, y, giro, opac, masc, mold, zoom), self.co.get("mascara"), self.papel, self.u)
        if txt > 0.003 and self.linhas:
            alt = self.tam * 1.15 * self.escala_txt
            y0 = self.ty - alt * (len(self.linhas) - 1) / 2
            for i, mk in enumerate(self.linhas):
                colar(fr, self.acento if i == 0 else self.cor_texto, mk, self.tx + (1 - txt) * 30, y0 + i * alt, txt, self.escala_txt, sombra=True)
        return fr


class Edicao:
    """Como o estilo edita a filmagem: câmera na foto, enquadramento, cor, moldura e transições (vem do pacote)."""

    def __init__(self, ed: dict, movimento: bool = True):
        self.ed = ed
        m = ed.get("movimento") or {}
        self.tipos = m.get("tipos") or ["deriva"]
        self.i = float(m.get("intensidade", 0.12)) if movimento else 0.0
        self.mao, self.tremor = (float(m.get("mao", 0)), float(m.get("tremor", 0))) if movimento else (0.0, 0.0)
        self.passo = max(1, round(FPS / float(m.get("quadros_por_s") or FPS)))
        self.giro = math.radians(float(m.get("giro", 0)))
        self.ancora = m.get("ancora")  # [x, y] de 0 a 1: ponto fixo do zoom 'foco' em vez do ponto de interesse
        self.foco_s = float(m.get("foco_s") or 0)
        self.cartao = ed.get("cartao")
        self.cor = ed.get("cor") or {}
        self.grade = Grade(self.cor) if ed.get("cor") else None
        self.moldura = ler_pngs(ed["moldura_png"]) if ed.get("moldura_png") else []
        t = ed.get("transicao") or {}
        self.trans_q = max(2, round(float(t.get("dur_s", 0.4)) * FPS) // 2 * 2)
        self.trans_cor = hex_rgb(t.get("cor", "#000000"))
        self.trans_png = ler_pngs(ed["transicao_png"]) if ed.get("transicao_png") else []
        self.luz_cor = hex_rgb(t.get("luz_cor", "#ff5a3c"))  # cor do clarão da transição "luz"
        yy, xx = torch.meshgrid(torch.arange(H, device=DEV, dtype=torch.float32), torch.arange(W, device=DEV, dtype=torch.float32), indexing="ij")
        self.xx, self.yy = xx, yy

    # ---- câmera na foto ----
    def camera(self, n_cena: int, q: int, n: int, foco: tuple, foto: bool = True) -> tuple:
        q = q - q % self.passo  # stop-motion: segura o quadro
        t, k = q / FPS, q / max(1, n - 1)
        I, sn = self.i, (1 if n_cena % 2 == 0 else -1)
        fx, fy = foco[0] * 2 - 1, foco[1] * 2 - 1
        z, cx, cy, rot, vel = 1.0, 0.0, 0.0, self.giro * sn, 0.0
        tipo = self.tipos[n_cena % len(self.tipos)] if foto and I else "parado"
        if tipo == "deriva":  # aproxima ou afasta devagar, deslizando um pouco
            z = 1 + I * (k if sn > 0 else 1 - k)
            cx = sn * (2 * k - 1) * (1 - 1 / (1 + I)) * 0.6
        elif tipo == "foco":  # vai até o ponto de interesse (ou até a âncora do estilo, em foco_s segundos, e segura)
            if self.ancora:
                fx, fy = self.ancora[0] * 2 - 1, self.ancora[1] * 2 - 1
            e = suave(t / self.foco_s) if self.foco_s else suave(k)
            z, cx, cy = 1 + 2.5 * I * e, fx * e, fy * e
            if self.foco_s and t > self.foco_s:  # depois de chegar, segue entrando até o fim: foto nunca fica parada (prova 10/11)
                z += DERIVA_POS_FOCO * (t - self.foco_s)
        elif tipo == "lateral":  # atravessa a imagem de um lado ao outro
            z = 1 + 1.5 * I
            cx = sn * (2 * suave(k) - 1) * (1 - 1 / z)
        elif tipo == "soco":  # aproximações secas em degraus, rumo ao ponto de interesse
            passos = 3 if n / FPS >= 3.5 else 2
            seg = (n / FPS) / passos
            j = min(passos - 1, int(t // seg))
            p = (j - 1 + ease((t - j * seg) / 0.12)) if j else 0.0
            p /= passos - 1
            z, cx, cy = 1 + 2.2 * I * p, fx * p, fy * p
        elif tipo == "mola":  # entra grande e assenta com sobra de mola, depois respira
            s = mola(t / 0.9 * 1.0)
            z = 1 + I * (0.5 + 1.8 * (1 - s) + 0.4 * k)
            rot += (1 - s) * 0.07 * sn
            cx, cy = fx * 0.3, fy * 0.3
        elif tipo == "chicote":  # chega num chicote borrado e segue devagar
            a = ease(t / 0.3)
            z = 1 + 1.3 * I
            cx = sn * (1 - a) * 1.0 + fx * 0.25 * a + sn * 0.1 * k * (1 - 1 / z)
            vel = sn * (ease((t + 1 / FPS) / 0.3) - a) * -1.0 if a < 0.99 else 0.0
        elif tipo == "giro":
            z = 1 + 1.3 * I
            rot += sn * I * 0.6 * (k - 0.5)
        else:  # parado: filmagem e movimento desligado ficam quietos; a foto leva a deriva calma (foto nunca fica parada)
            z = 1 + I * 0.25 + (DERIVA_POS_FOCO * t if foto and I else 0.0)
        if self.mao:  # câmera na mão
            z += self.mao * 0.03
            cx += self.mao * 0.012 * (math.sin(1.7 * t + n_cena) + 0.6 * math.sin(3.1 * t + 2 * n_cena))
            cy += self.mao * 0.012 * (math.sin(1.3 * t + 3 * n_cena) + 0.5 * math.sin(2.3 * t))
            rot += self.mao * 0.004 * math.sin(0.9 * t + n_cena)
        if self.tremor:  # traço que "ferve" a cada 3 quadros (desenho, papel, massinha)
            r = np.random.default_rng(n_cena * 100003 + q // 3).uniform(-1, 1, 3)
            z += self.tremor * 0.012
            cx, cy, rot = cx + self.tremor * 0.004 * r[0], cy + self.tremor * 0.004 * r[1], rot + self.tremor * 0.003 * r[2]
        return z, cx, cy, rot, vel

    def quadro(self, src: torch.Tensor, n_cena: int, q: int, n: int, foco: tuple, foto: bool = True, cartao: bool = True,
               caixa=None) -> torch.Tensor:
        z, cx, cy, rot, vel = self.camera(n_cena, q, n, foco, foto)
        if caixa:
            z, cx, cy = conter_caixa(z, cx, cy, caixa)
        if abs(vel) > 0.01:  # borrão de movimento: média de 6 posições ao longo do caminho
            fr = sum(vista(src, z, cx + vel * (j / 5 - 0.5), cy, rot) for j in range(6)) / 6
        else:
            fr = vista(src, z, cx, cy, rot)
        return self.no_cartao(fr, src, n_cena, q) if self.cartao and cartao else fr

    # ---- foto como objeto: cartão, polaroide, recorte ----
    def no_cartao(self, fr: torch.Tensor, src: torch.Tensor, n_cena: int, q: int) -> torch.Tensor:
        c, sn, t = self.cartao, (1 if n_cena % 2 == 0 else -1), q / FPS
        e, bw = float(c.get("escala", 0.8)), int(W * float(c.get("borda", 0.02)))
        cw, ch = int(W * e) // 2 * 2, int(H * e) // 2 * 2
        img = F.interpolate(fr[None], size=(ch, cw), mode="bilinear", align_corners=False)[0]
        tela = torch.zeros(4, H, W, device=DEV)
        y0, x0 = (H - ch) // 2 - bw, (W - cw) // 2 - bw
        tela[:3, y0:y0 + ch + 2 * bw, x0:x0 + cw + 2 * bw] = hex_rgb(c.get("cor_borda", "#f4efe6"))
        tela[3, y0:y0 + ch + 2 * bw, x0:x0 + cw + 2 * bw] = 1
        tela[:3, y0 + bw:y0 + bw + ch, x0 + bw:x0 + bw + cw] = img
        raio = float(c.get("raio", 0)) * H / 1080  # cantos arredondados, em px a 1080p
        if raio:
            x1, y1 = x0 + cw + 2 * bw, y0 + ch + 2 * bw
            dx = (torch.clamp(x0 + raio - self.xx, min=0) + torch.clamp(self.xx - (x1 - 1 - raio), min=0))
            dy = (torch.clamp(y0 + raio - self.yy, min=0) + torch.clamp(self.yy - (y1 - 1 - raio), min=0))
            tela[3] *= (raio + 0.5 - (dx ** 2 + dy ** 2).sqrt()).clamp(0, 1)
        entrada = c.get("entrada", "mola")
        s = mola(t / 0.8) if entrada in ("mola", "queda") else ease(t / 0.5) if entrada == "deslize" else 1.0
        dx = {"deslize": sn * (1 - s) * 1.6}.get(entrada, 0.0)
        dy = {"mola": (1 - s) * 1.2, "queda": -(1 - s) * 2.0}.get(entrada, 0.0)
        r = math.radians(float(c.get("giro", 2.5))) * sn + (1 - min(1.0, s)) * 0.12 * sn
        co, si = math.cos(r), math.sin(r)
        k = 1 + DERIVA_CARTAO * max(0.0, t - 0.8)  # depois de entrar, o cartão inteiro se aproxima: a foto nunca fica parada na tela
        theta = torch.tensor([[co, si * H / W, -(co * dx + si * H / W * dy)], [-si * W / H, co, -(-si * W / H * dx + co * dy)]],
                             device=DEV, dtype=torch.float32)[None] / k
        tela = F.grid_sample(tela[None], F.affine_grid(theta, (1, 4, H, W), align_corners=False), mode="bilinear",
                             padding_mode="zeros", align_corners=False)[0]
        fundo = c.get("fundo", "desfocado")
        if fundo == "desfocado":
            base = F.interpolate(F.avg_pool2d(src[None], 24), size=(H, W), mode="bilinear", align_corners=False)[0] * 0.45
        else:
            base = hex_rgb(fundo).expand(3, H, W).clone()
        sombra = float(c.get("sombra", 0.5))
        if sombra:
            a = F.avg_pool2d(tela[3:4][None], 41, 1, 20, count_include_pad=False)[0]
            a = torch.roll(a, shifts=(int(H * 0.018), int(W * 0.008)), dims=(1, 2))
            base = base * (1 - a * sombra)
        return base * (1 - tela[3:4]) + tela[:3] * tela[3:4]

    # ---- cor e textura do estilo ----
    def estilizar(self, x: torch.Tensor, grade_canal, forca: float = 1.0) -> torch.Tensor:
        """forca < 1 (intensidade leve): só a cor do estilo misturada com a imagem, sem os efeitos que mudam a cara dela."""
        c = self.cor
        if forca < 1.0:
            return (x * (1 - forca) + (self.grade(x) if self.grade else grade_canal(x)) * forca).clamp(0, 1)
        x = self.grade(x) if self.grade else grade_canal(x)
        if c.get("contorno"):  # traço de gravura/nanquim nas bordas
            lum = (0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2])[None, None]
            kx = torch.tensor([[[[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]]]], device=DEV, dtype=torch.float32)
            g = (F.conv2d(lum, kx, padding=1) ** 2 + F.conv2d(lum, kx.transpose(2, 3), padding=1) ** 2).sqrt()[0]
            x = x * (1 - float(c["contorno"]) * (g * 4).clamp(0, 1))
        if c.get("pixelar"):  # pixel art: média por bloco e ampliação sem suavizar
            s = max(2, round(float(c["pixelar"]) * H / 1080))
            x = F.interpolate(F.avg_pool2d(x[None], s, s, ceil_mode=True), scale_factor=s, mode="nearest")[0][:, :H, :W]
        lum = (0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2])[None]
        if c.get("pb"):
            x = lum.expand(3, -1, -1).clone()
        if c.get("posterizar"):
            n = float(c["posterizar"])
            x = (x * n).round() / n
            lum = (0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2])[None]
        duo = [hex_rgb(h) for h in c["duotom"]] if c.get("duotom") else None
        if c.get("pontilhado"):  # retícula de jornal/risografia: pontos maiores onde é escuro
            s = max(3, round(float(c["pontilhado"]) * H / 1080))
            cel = F.interpolate(F.avg_pool2d(lum[None], s, s, ceil_mode=True), scale_factor=s, mode="nearest")[0][:, :H, :W]
            d = ((self.xx % s - s / 2) ** 2 + (self.yy % s - s / 2) ** 2).sqrt()[None]
            tinta = (s * 0.72 * (1 - cel).clamp(0, 1).sqrt() - d + 0.5).clamp(0, 1)
            papel = duo[1] if duo else x * 0.25 + 0.75
            x = papel * (1 - tinta) + (duo[0] if duo else x * 0.35) * tinta
        elif duo:
            x = duo[0] * (1 - lum) + duo[1] * lum
        if c.get("linhas"):  # linhas de varredura de monitor CRT
            p = max(2.0, H / 360)
            x = x * (1 - float(c["linhas"]) * (0.5 + 0.5 * torch.cos(2 * math.pi * self.yy / p)))[None]
        if c.get("aberracao"):
            px = max(1, round(float(c["aberracao"]) * W / 1920))
            x = torch.stack([torch.roll(x[0], px, 1), x[1], torch.roll(x[2], -px, 1)])
        return x.clamp(0, 1)

    # ---- textura de filme e de fita ----
    def vhs(self, x: torch.Tensor, g: int) -> torch.Tensor:
        """cor.vhs (0–1), só na filmagem: metade do detalhe, cor vazando para o lado, pretos levantados, tom quente,
        imagem balançando de leve e ruído de fita. Fotos e gráficos ficam limpos."""
        f = float(self.cor.get("vhs") or 0)
        if not f:
            return x
        x = F.interpolate(F.avg_pool2d(x[None], (1, 2)), size=(H, W), mode="bilinear", align_corners=False)[0]
        y = 0.299 * x[0] + 0.587 * x[1] + 0.114 * x[2]
        cb, cr = x[2] - y, x[0] - y
        k = max(3, round(15 * W / 1920)) // 2 * 2 + 1
        sangra = lambda c: torch.roll(F.avg_pool2d(F.pad(c[None, None], (k // 2, k // 2, 0, 0), mode="replicate"), (1, k), 1)[0, 0],
                                      max(1, round(4 * W / 1920)), 1)  # noqa: E731
        cb, cr = sangra(cb) * (1 - 0.25 * f), sangra(cr) * (1 - 0.25 * f)
        y = y * (1 - 0.12 * f) + 0.06 * f                                  # pretos levantados, brancos mais moles
        x = torch.stack([y + cr, y - 0.194 * cb - 0.509 * cr, y + cb]) + torch.tensor([0.025, 0.005, -0.03], device=DEV).view(3, 1, 1) * f
        r = torch.Generator(device=DEV).manual_seed(int(g))
        onda = torch.sin(self.yy[:, 0] / H * 9 + g * 0.21) * 0.6 + torch.randn(H, generator=r, device=DEV) * 0.4
        desloca = (onda * f * 1.5 * W / 1920).round().long()
        idx = (torch.arange(W, device=DEV)[None] - desloca[:, None]) % W
        x = torch.gather(x, 2, idx[None].expand(3, -1, -1))
        return (x + torch.randn(1, H, W, generator=r, device=DEV) * 0.025 * f).clamp(0, 1)

    def poeira(self, fr: torch.Tensor, g: int) -> torch.Tensor:
        """cor.poeira (0–1): pontos e fios de película que mudam a cada quadro e uma leve cintilação."""
        f = float(self.cor.get("poeira") or 0)
        if not f:
            return fr
        r = torch.Generator(device=DEV).manual_seed(int(g) * 7919 + 1)
        n = int(4 + 24 * f)
        marca = torch.zeros(1, 1, H, W, device=DEV)
        ys = (torch.rand(n, generator=r, device=DEV) * (H - 1)).long()
        xs = (torch.rand(n, generator=r, device=DEV) * (W - 1)).long()
        marca[0, 0, ys, xs] = torch.where(torch.rand(n, generator=r, device=DEV) < 0.7, 1.0, -1.0)  # escuro ou claro
        if float(torch.rand(1, generator=r, device=DEV)) < 0.25 * f:   # um fio de cabelo de vez em quando
            t = torch.linspace(0, 1, 400, device=DEV)
            x0, y0 = (torch.rand(2, generator=r, device=DEV) * torch.tensor([W, H], device=DEV)).tolist()
            fy = (y0 + t * H * 0.12).clamp(0, H - 1).long()
            fx = (x0 + torch.sin(t * 6 + x0) * W * 0.02).clamp(0, W - 1).long()
            marca[0, 0, fy, fx] = 1.0
        tam = max(3, round(5 * H / 1080)) // 2 * 2 + 1
        escuro = F.max_pool2d(marca.clamp(min=0), tam, 1, tam // 2)[0]
        claro = F.max_pool2d((-marca).clamp(min=0), tam, 1, tam // 2)[0]
        cint = 1 + 0.025 * f * float(torch.randn(1, generator=r, device=DEV))
        return (fr * cint * (1 - 0.65 * escuro) + 0.55 * claro).clamp(0, 1)

    def envelhecer(self, x: torch.Tensor) -> torch.Tensor:
        """Cena de lembrança/passado (marcada na direção): menos cor, mais quente, um pouco mais escura, sépia leve."""
        f = float(self.cor.get("envelhecido", 1.0))
        lum = (0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2])[None]
        v = lum + (x - lum) * (1 - 0.5 * f)
        v = (v - 0.5) * (1 - 0.08 * f) + 0.5 - 0.04 * f
        sep = torch.cat([lum * 1.08, lum * 0.94, lum * 0.74]) * 0.35 * f
        return (v * (1 - 0.35 * f) + sep).clamp(0, 1)

    def com_moldura(self, fr: torch.Tensor, g: int) -> torch.Tensor:
        return por_cima(fr, rgba_gpu(self.moldura[g % len(self.moldura)])) if self.moldura else fr

    # ---- transições: metade no fim da cena que sai, metade no começo da que entra ----
    def transicao(self, fr: torch.Tensor, q: int, n: int, g: int, entra: str | None, sai: str | None, anterior) -> torch.Tensor:
        h = min(self.trans_q // 2, max(1, n // 3))
        if entra == "fusao" and anterior is not None and q < 2 * h:
            v = 1 - (q + 1) / (2 * h + 1)
            return anterior * v + fr * (1 - v)
        if entra == "deslize" and anterior is not None and q < 2 * h:  # empurrão: a nova entra empurrando a anterior, sem tela vazia
            corte = int(round((1 - ease((q + 1) / (2 * h + 1))) * W))
            out = torch.empty_like(fr)
            out[:, :, :corte] = anterior[:, :, W - corte:]
            out[:, :, corte:] = fr[:, :, :W - corte]
            return out
        if sai == "deslize" and q >= n - h:  # metade de saída fica para o empurrão da próxima cena
            sai = None
        if entra and entra != "fusao" and q < h:
            tipo, v, lado = entra, 1 - q / h, 1
        elif sai and sai != "fusao" and q >= n - h:
            tipo, v, lado = sai, (q - (n - h) + 1) / h, -1
        else:
            return fr
        sn = 1 if g // max(1, n) % 2 else -1
        if tipo == "preto":
            e = ease(v)
            return fr * (1 - e) + self.trans_cor * e
        if tipo == "flash":
            return fr + (1 - fr) * v ** 1.5
        if tipo in ("chicote", "deslize"):
            d = (v ** 2) * 1.9 * sn * (1 if lado < 0 else -1)
            if tipo == "deslize":
                tela = F.grid_sample(torch.cat([fr, torch.ones(1, H, W, device=DEV)])[None],
                                     F.affine_grid(torch.tensor([[[1, 0, -d], [0, 1, 0]]], device=DEV, dtype=torch.float32), (1, 4, H, W), align_corners=False),
                                     mode="bilinear", padding_mode="zeros", align_corners=False)[0]
                return tela[:3] + self.trans_cor * (1 - tela[3:4])
            # chicote: borrão horizontal que cresce até o corte, com o quadro escorregando para o lado
            k = max(1, int(v ** 1.5 * W * 0.35)) // 2 * 2 + 1
            borrado = F.avg_pool2d(F.pad(fr[None], (k // 2, k // 2, 0, 0), mode="replicate"), (1, k), 1)[0]
            return vista(borrado, 1.0 + 0.2 * v, -d * 0.1, 0.0) * (1 - v ** 4) + borrado.mean((1, 2), keepdim=True) * v ** 4
        if tipo == "zoom":
            return vista(fr, 1 + 0.7 * v ** 2, 0.0, 0.0) * (1 - v ** 3) + v ** 3
        if tipo == "glitch":
            r = np.random.default_rng(g)
            out = fr.clone()
            for _ in range(int(4 + 14 * v)):
                y0 = int(r.integers(0, H - 8))
                y1 = min(H, y0 + int(r.integers(4, max(6, int(H * 0.08)))))
                out[:, y0:y1] = torch.roll(fr[:, y0:y1], int(r.integers(-1, 2) * v * W * 0.08), 1)
            px = max(1, int(v * 24 * W / 1920))
            return torch.stack([torch.roll(out[0], px, 1), out[1], torch.roll(out[2], -px, 1)])
        if tipo == "luz":  # clarão de película: faixa inclinada na cor do estilo, núcleo branco, mais forte no corte
            s = 0.5 * v if lado < 0 else 1 - 0.5 * v          # 0→1 ao longo da transição inteira
            pos = self.xx / W + 0.18 * (self.yy / H - 0.5) * sn
            c = -0.35 + 1.7 * s
            faixa = (torch.exp(-0.5 * ((pos - c) / 0.26) ** 2) * self.luz_cor
                     + 0.75 * torch.exp(-0.5 * ((pos - c - 0.04) / 0.07) ** 2))   # núcleo largo e suave, não um traço
            a = 0.9 * math.sin(math.pi * s)
            return 1 - (1 - fr) * (1 - (a * faixa).clamp(0, 1))   # mistura "tela": só clareia
        if tipo == "separacao_cor":  # fita: o vermelho e o azul se separam e a imagem treme no corte
            px = max(1, int(v ** 2 * 28 * W / 1920))
            tremor = int(sn * v * 10 * W / 1920)
            return torch.stack([torch.roll(fr[0], px + tremor, 1), torch.roll(fr[1], tremor, 1), torch.roll(fr[2], tremor - px, 1)])
        if tipo == "html" and self.trans_png:  # transição desenhada pelo próprio pacote (cobre a tela no meio)
            m = len(self.trans_png)
            idx = (q - (n - h)) * (m // 2) // h if lado < 0 else m // 2 + q * (m - m // 2) // h
            return por_cima(fr, rgba_gpu(self.trans_png[max(0, min(m - 1, idx))]))
        return fr


# ======================= principal =======================

def main():
    global W, H, FFMPEG, IDIOMA
    job = json.load(open(sys.argv[1], encoding="utf-8"))
    FFMPEG = job["ffmpeg"]
    IDIOMA = job.get("idioma") or "pt"
    W, H = int(job.get("largura") or W), int(job.get("altura") or H)  # vídeo longo 16:9 ou Shorts 9:16
    livre, total = torch.cuda.mem_get_info() if DEV == "cuda" else (2**40, 2**40)  # no processador vale o teto de RAM
    if livre < 1.5 * 2**30:
        sys.exit(f"ERRO_VRAM: só {livre // 2**20} MB livres na GPU (VozLab/OmniVoice usando?). Abortado.")
    torch.manual_seed(0)
    grade = Grade(job["grade"])
    fontes = job["fontes"]
    leg0 = Legenda(job.get("legenda"), fontes["legenda"], fontes)
    legs = {s: Legenda(v["legenda"], v["fonte"], fontes) for s, v in (job.get("legendas") or {}).items()}  # uma por bloco
    acab = job.get("acabamento") or {}
    total = job.get("total_quadros") or 0
    ff = int(float(acab.get("fade_s", 0.8)) * FPS) if acab.get("fade") else 0

    def fade(fr: torch.Tensor, g: int) -> torch.Tensor:  # F11: entra do preto no começo e sai para o preto no fim do vídeo
        # fade_entrada/fade_saida: nos blocos ao vivo só o 1º bloco entra do preto e só o último sai para o preto
        k = min(1.0, (g + 1) / ff if acab.get("fade_entrada", True) else 1.0,
                (total - g) / ff if acab.get("fade_saida", True) else 1.0) if ff and total else 1.0
        return fr * max(0.0, k) if k < 1.0 else fr

    ed0 = Edicao(job["edicao"], acab.get("movimento", True)) if job.get("edicao") else None  # edição do pacote de motion
    eds = {s: Edicao(e, acab.get("movimento", True)) for s, e in (job.get("edicoes") or {}).items() if e}  # vários estilos: um por bloco

    for c in job["cenas"]:
        enc = base = None
        try:
            n, f0 = c["quadros"], c["f0"]
            ed = eds.get(c.get("estilo")) or ed0
            leg = legs.get(c.get("estilo")) or leg0
            enc = Codificador(job["ffmpeg"], c["destino"], job.get("mbps", 16))
            av = Avatar(job["avatar"], f0, n, job["ffmpeg"]) if c.get("avatar") and job.get("avatar") else None
            if c["meio"] == "acabamento":  # só a camada leve mudou: base pronta + legenda + avatar + fade
                with torch.inference_mode():
                    for q, fr in enumerate(quadros_video(job["ffmpeg"], c["limpa"], n, 0.0)):
                        leg.aplicar(fr, (f0 + q) / FPS)
                        enc.quadro(fade(av.aplicar(fr) if av else fr, f0 + q))
                enc.fechar()
                print(json.dumps({"ok": c["n"], "quadros": n, "acabamento": True}), flush=True)
                continue
            base = Codificador(job["ffmpeg"], c["limpa"], 24) if c.get("limpa") else None  # camada base, guardada para refazer só o acabamento
            anterior = None
            if ed and c.get("trans_in") in ("fusao", "deslize") and c.get("anterior_fim"):
                import os
                if os.path.exists(c["anterior_fim"]):
                    anterior = torch.from_numpy(np.load(c["anterior_fim"])).to(DEV).float() / 255

            def fechar(fr: torch.Tensor, q: int) -> None:
                """Transição, legenda, avatar e fade; guarda o último quadro limpo para a fusão da próxima cena."""
                if ed:
                    fr = ed.poeira(ed.transicao(fr, q, n, f0 + q, c.get("trans_in"), c.get("trans_out"), anterior), f0 + q)
                if (ed or c.get("guardar_fim")) and q == n - 1:  # a próxima cena funde com este quadro, ou o empurra para fora
                    np.save(c["destino"] + ".fim.npy", (fr.clamp(0, 1) * 255).byte().cpu().numpy())
                if base:
                    base.quadro(fr)  # antes da legenda: quadro() já converte para NV12 na hora
                leg.aplicar(fr, (f0 + q) / FPS)
                enc.quadro(fade(av.aplicar(fr) if av else fr, f0 + q))

            with torch.inference_mode():
                if c["meio"] == "motion":
                    mo = Motion(c["motion"], job["paleta"], fontes, n, job.get("motion_visual"))
                    for q in range(n):
                        fechar(grade(mo.quadro(q), grao_forca=job["grade"].get("grao", 0.03) * 0.6), q)
                elif c["meio"] == "video":
                    sob, cache = c.get("sobre") or [], {}
                    cx_v = c.get("caixa") if not c.get("html") else None
                    cx_q = None  # a caixa no quadro de saída (calculada no primeiro quadro)
                    for q, rgb in enumerate(quadros_video(job["ffmpeg"], c["arquivo"], n, c.get("inicio", 0.3), bool(c.get("html")), cx_v)):
                        if cx_v and cx_q is None:
                            cx_q = caixa_saida_video(job["ffmpeg"], c["arquivo"], cx_v)
                        if c.get("html"):  # cena de motion inteira: já vem no estilo
                            fr = rgb
                        elif ed:  # filmagem: câmera, enquadramento, cor e moldura do estilo
                            cf = float(c.get("cor_forca", 1.0))
                            foco_v = ((cx_q[0] + cx_q[2]) / 2, (cx_q[1] + cx_q[3]) / 2) if cx_q else (0.5, 0.5)
                            fr = ed.estilizar(ed.quadro(rgb, c["n"], q, n, foco_v, foto=False, cartao=c.get("no_cartao", True), caixa=cx_q), grade, cf)
                            fr = ed.vhs(fr, f0 + q) if cf >= 1.0 else fr
                            fr = ed.envelhecer(fr) if c.get("passado") else fr
                            fr = ed.com_moldura(fr, f0 + q) if c.get("no_cartao", True) else fr
                        else:
                            fr = grade(rgb)
                        fechar(sobrepor(fr, sob, q, cache, job["paleta"], fontes, job.get("motion_visual"), cx_q), q)
                else:
                    cam = c.get("camera")  # câmera ao detalhe citado: quadro a quadro, decidida em motor_morph/nucleo/producao/camera_obra.py
                    src = carregar_obra(c["arquivo"]) if cam else carregar_foto(c["arquivo"], c.get("caixa"))
                    cx_q = None
                    if c.get("caixa") and not cam:
                        with Image.open(c["arquivo"]) as _im:
                            cx_q = caixa_no_corte(c["caixa"], _im.width, _im.height, corte(_im.width, _im.height, c["caixa"]))
                    mov = MOVS[c["n"] % len(MOVS)]
                    foco = (((cx_q[0] + cx_q[2]) / 2, (cx_q[1] + cx_q[3]) / 2) if cx_q else foco_saliente(src)) if ed else None
                    sob, cache = c.get("sobre") or [], {}
                    coreo = None
                    if c.get("coreografia") and not cam and not (ed and ed.cartao and c.get("no_cartao", True)):  # estilo que já faz a foto de cartão fica como é
                        import os
                        ant = c.get("anterior_fim") if c["coreografia"].get("fundo") == "anterior" else None
                        ant = torch.from_numpy(np.load(ant)).to(DEV).float() / 255 if ant and os.path.exists(ant) else None
                        coreo = Coreografia(c["coreografia"], src, job["paleta"], fontes, ant)
                    fig = Figura(c["figura"], src, c["n"]) if cam and c.get("figura") else None
                    for q in range(n):
                        if cam:
                            cq = cam[min(q, len(cam) - 1)]
                            fr = vista(src, *cq)
                            fr = fig.acender(fr, q, cq) if fig else fr
                            fr = ed.estilizar(fr, grade, float(c.get("cor_forca", 1.0))) if ed else grade(fr)
                            fr = fig.balao(fr, q) if fig else fr
                        elif coreo:
                            fr = coreo.quadro(q)
                            fr = ed.estilizar(fr, grade, float(c.get("cor_forca", 1.0))) if ed else grade(fr)
                            fr = ed.envelhecer(fr) if ed and c.get("passado") else fr
                        elif ed:
                            fr = ed.estilizar(ed.quadro(src, c["n"], q, n, foco, cartao=c.get("no_cartao", True), caixa=cx_q), grade, float(c.get("cor_forca", 1.0)))
                            fr = ed.envelhecer(fr) if c.get("passado") else fr
                            fr = ed.com_moldura(fr, f0 + q) if c.get("no_cartao", True) else fr
                        else:
                            k = q / max(1, n - 1) if acab.get("movimento", True) else 0.5  # F11: movimento nas imagens desligado = foto parada
                            fr = grade(quadro_foto(src, mov, k))
                        fechar(sobrepor(fr, sob, q, cache, job["paleta"], fontes, job.get("motion_visual"), cx_q), q)
            enc.fechar()
            if base:
                base.fechar()
            print(json.dumps({"ok": c["n"], "quadros": n}), flush=True)
        except Exception as e:  # auditoria 11/12: a cena com defeito sai limpa (FFmpeg e arquivo pela metade) e o lote segue
            for cod in (enc, base):
                if cod:
                    cod.matar()
            # o driver da placa (HIP) avisa a memória cheia num RuntimeError comum: ali só a frase diz (test_render_cena_ruim trava)
            fatal = isinstance(e, (DiscoCheio, MemoryError, torch.cuda.OutOfMemoryError)) or "out of memory" in str(e).lower()
            if not job.get("seguir") or fatal:  # sem "seguir" (os outros usos do render) o lote para como sempre
                raise
            import traceback
            traceback.print_exc()
            print(json.dumps({"falhou": c["n"], "erro": f"{type(e).__name__}: {str(e)[:300]}"}), flush=True)
    print(json.dumps({"vram_pico_mb": int(torch.cuda.max_memory_allocated() / 2**20) if DEV == "cuda" else 0,
                      "gpu": torch.cuda.get_device_name(0) if DEV == "cuda" else "processador"}), flush=True)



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
