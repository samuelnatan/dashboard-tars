# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Utilitários comuns: FFmpeg, áudio, JSON, hash e log."""
from __future__ import annotations

import contextlib
import functools
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")

from .caminhos import DADOS, PROGRAMA  # noqa: E402,F401
from . import ram_baixa  # noqa: E402  PC abaixo da RAM recomendada: o render grava com ressalva (11/12)
from .frase_ram import frase_ram_se_nova, maiores_programas, ram_folgada  # noqa: E402  moram lá (teto de linhas deste arquivo)
from .vigia import AVISO_ESPERA_S, andou_ffmpeg, vigiar_saida, ffmpeg_curto, prazo_video, run_ffmpeg  # noqa: E402,F401  idem
from .espera_ram import RESSALVA, RamCurta, esperar_memoria_do_render  # noqa: E402,F401  idem
from .espera_ram import (ESPERA_RAM_S, ESPERA_RENDER_MAX_S, ESPERA_RENDER_S, RAM_FOLGA_GB,  # noqa: E402,F401  idem
                         RAM_POR_SCRIPT, RAM_TRABALHADOR_GB, aliviar_ram, ram_a_liberar, ram_curta)

RAIZ = DADOS  # a pasta dos DADOS (projetos, cache, config.json, runtime...); o que vem com o programa usa PROGRAMA
# Scripts de fora (o som dos motores de blocos) chamam "ffmpeg" pelo nome e ele só estava no PATH quando o estúdio abria
# pelo atalho: o do MOTOR MORPH vai na frente do PATH de tudo o que o MOTOR MORPH abre, de qualquer entrada (terminal, MCP, tela).
if (RAIZ / "runtime" / "ffmpeg").is_dir() and str(RAIZ / "runtime" / "ffmpeg") not in os.environ.get("PATH", ""):
    os.environ["PATH"] = str(RAIZ / "runtime" / "ffmpeg") + os.pathsep + os.environ.get("PATH", "")
RUNTIME = RAIZ / "runtime"  # Python, ambientes ROCm, Node e modelos: tudo dentro do MOTOR MORPH (fora do git)
MODELOS_HUB = RUNTIME / "modelos" / "hub"
# sempre os modelos de dentro (17/11): o Windows tinha HF_HUB_CACHE apontando para a biblioteca do VozLab (E:) e o
# Whisper da revisão da voz carregava de lá; quem herda o ambiente (revisor, instalador, testes da placa) fica aqui
os.environ["HF_HUB_CACHE"] = str(MODELOS_HUB)
os.environ["HF_HOME"] = str(MODELOS_HUB.parent)
REFS = RAIZ / "referencias"  # guias e repositórios lidos na hora (fora do git)
REFS_FONTE = REFS / "fonte_studio"
REFS_REPOS = REFS / "repos_antigravity"
PASTA_GUIAS = PROGRAMA / "guias"  # guias próprios, escritos em sala limpa: vão no pacote da Beta (git)


def guia_pacote(rel: str, fora=None) -> Path:
    """Guia de guias/<rel> (vai no pacote); a cópia de fora (referencias/, só no PC de desenvolvimento) só se o do pacote faltar
    (achado 2.7 do teste da Beta 2: a direção rodava sem guia no PC de quem recebia)."""
    dentro = PASTA_GUIAS / rel
    return dentro if dentro.is_file() or fora is None or not Path(fora).is_file() else Path(fora)
SR = 48000  # taxa de amostragem da narração definitiva
FPS = 30
RESPIRO_S = 1.5  # o vídeo segura a última cena depois que a narração acaba (final não corta seco)
W, H = 1920, 1080
FORMATOS = {"16:9": (1920, 1080), "9:16": (1080, 1920)}  # vídeo longo e Shorts/TikTok/Reels (tela inicial)


def dimensoes(entrada: dict) -> tuple[int, int]:
    """Largura e altura do vídeo narrado deste projeto."""
    return FORMATOS.get(entrada.get("formato") or "16:9", (W, H))


_REGISTRO: list = [None]  # arquivo do projeto que também recebe o registro (produção disparada fora da interface)
_TRAVA_REGISTRO = threading.Lock()


def log(msg: str) -> None:
    linha = f"[{time.strftime('%H:%M:%S')}] {msg}"
    print(linha, flush=True)
    if _REGISTRO[0]:
        with _TRAVA_REGISTRO:
            if _REGISTRO[0]:
                _REGISTRO[0].write(linha + "\n")
                _REGISTRO[0].flush()


@contextlib.contextmanager
def registro_do_projeto(pasta: Path):
    """A produção deixa o registro em <projeto>/execucao.log venha de onde vier o comando. A interface já prende a saída
    do processo nesse arquivo; pelo terminal o registro ia só para a tela (13/11: a medição lê o arquivo e saiu zerada, e
    a tela do projeto ficava sem histórico). Bloco filho (já há um registro aberto) e saída que já é o arquivo: nada a
    fazer. O erro que derruba a produção também fica no arquivo."""
    arq = Path(pasta) / "execucao.log"
    ja = _REGISTRO[0] is not None
    if not ja:
        try:
            ja = arq.exists() and os.path.samestat(os.fstat(sys.stdout.fileno()), os.stat(arq))
        except (OSError, ValueError, AttributeError):
            ja = False  # saída sem arquivo por trás (console capturado, teste)
    if ja:
        yield
        return
    with open(arq, "a", encoding="utf-8") as f:
        f.write(f"\n[{time.strftime('%H:%M:%S')}] ===== início pelo terminal {' '.join(sys.argv[1:])} =====\n")
        _REGISTRO[0] = f
        try:
            yield
        except BaseException:
            import traceback
            with _TRAVA_REGISTRO:
                f.write(traceback.format_exc())
            raise
        finally:
            with _TRAVA_REGISTRO:
                _REGISTRO[0] = None


def ffmpeg_exe() -> str:
    import imageio_ffmpeg

    return imageio_ffmpeg.get_ffmpeg_exe()


CODIFICADORES_CPU = ("libx264", "libx265", "libvpx", "libvpx-vp9", "libaom-av1", "libsvtav1", "libopenh264")


def duracao_midia(caminho: Path) -> float:
    """Duração lida do cabeçalho via FFmpeg (não há ffprobe no pacote)."""
    try:
        p = subprocess.run([ffmpeg_exe(), "-hide_banner", "-i", str(caminho)], capture_output=True, timeout=60)
    except subprocess.TimeoutExpired:  # ler o cabeçalho leva milésimos: arquivo preso ou disco travado
        log(f"  FFmpeg não leu o cabeçalho de {Path(caminho).name} em 60 s; duração desconhecida")
        return 0.0
    m = re.search(rb"Duration: (\d+):(\d+):(\d+\.\d+)", p.stderr)
    if not m:
        return 0.0
    h, mi, s = m.groups()
    return int(h) * 3600 + int(mi) * 60 + float(s)


class ErroGPU(RuntimeError):
    pass


class ErroScriptGPU(ErroGPU):
    """O próprio script falhou no trabalhador (não o trabalhador): rodar avulso de novo dá o mesmo erro no dobro do tempo."""


_MEMORIA = ("memória", "memory", "MemoryError", "ERRO_VRAM")


_JOB = None  # o Windows desfaz a trava quando o último identificador fecha: guardar enquanto o MOTOR MORPH roda


from .nucleos_cpu import mascara_nucleos  # noqa: E402 (a conta mora lá; util.mascara_nucleos continua valendo)


def limitar_recursos(nome_job: str = "Local\\MOTOR_MORPH_limite") -> str:
    """Trava do Windows (Job Object) no próprio MOTOR MORPH: ele e tudo que ele abre (Chrome da captura, FFmpeg, Node,
    Python da GPU) dividem um teto do processador (`limite_cpu_pct`), podem ficar presos a `nucleos_cpu` núcleo(s)
    (padrão 0 = sem trava de núcleos; o trabalho pesado é da placa) e a X% da memória, para o computador não travar.
    nome_job: os testes usam um nome próprio, para nunca regravar o teto da produção (a produção divide o padrão)."""
    global _JOB
    from .config import cfg
    from .pc_fraco import preparar  # no modo PC fraco, 2 núcleos e os trabalhadores no processador
    cpu, ram = int(cfg().get("limite_cpu_pct", 80)), int(cfg().get("limite_ram_pct", 80))
    teto = 100 if 0 < ram < 100 and ram_baixa.pouca() else ram  # abaixo de 13 GB, 80% não cabe o render: vale a RAM inteira
    mascara = mascara_nucleos(preparar(int(cfg().get("nucleos_cpu", 0))))
    if os.name != "nt" or _JOB or not (0 < cpu < 100 or 0 < ram < 100 or mascara):
        return ""
    import ctypes
    from ctypes import wintypes as w
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    k.CreateJobObjectW.restype = w.HANDLE
    k.GetCurrentProcess.restype = w.HANDLE
    k.SetInformationJobObject.argtypes = [w.HANDLE, ctypes.c_int, ctypes.c_void_p, w.DWORD]
    k.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]

    class Cpu(ctypes.Structure):
        _fields_ = [("flags", w.DWORD), ("taxa", w.DWORD)]

    class Basico(ctypes.Structure):
        _fields_ = [("a", ctypes.c_int64), ("b", ctypes.c_int64), ("flags", w.DWORD), ("c", ctypes.c_size_t),
                    ("d", ctypes.c_size_t), ("e", w.DWORD), ("f", ctypes.c_size_t), ("g", w.DWORD), ("h", w.DWORD)]

    class Estendido(ctypes.Structure):
        _fields_ = [("basico", Basico), ("io", ctypes.c_uint64 * 6), ("proc_mem", ctypes.c_size_t),
                    ("job_mem", ctypes.c_size_t), ("pico1", ctypes.c_size_t), ("pico2", ctypes.c_size_t)]

    # trava com nome: os processos do MOTOR MORPH dividem o MESMO teto. O Windows só deixa entrar numa trava já ocupada quem nasceu
    # dentro dela; quem nasceu fora (a produção solta por abrir_solto, um segundo servidor) ganha uma própria, com os mesmos limites.
    for nome in (nome_job, None):
        job = k.CreateJobObjectW(None, nome)
        if not job:
            continue
        info = Estendido()  # prioridade abaixo do normal: o Windows atende primeiro quem está usando o PC
        # 0x20 = classe de prioridade; 0x200 = teto de memória; 0x800 = um filho pode nascer fora da trava (abrir_solto)
        info.basico.flags = 0x20 | 0x800 | (0x200 if 0 < ram < 100 else 0)
        info.basico.g = 0x4000  # BELOW_NORMAL_PRIORITY_CLASS
        if mascara:  # 0x10 = afinidade: ele e todos os filhos só rodam nesses núcleos
            info.basico.flags |= 0x10
            info.basico.f = mascara
        if 0 < ram < 100:
            import psutil
            info.job_mem = psutil.virtual_memory().total * teto // 100
        k.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info))
        if 0 < cpu < 100:  # 15 = JobObjectCpuRateControlInformation; 0x1|0x4 = ligado + teto rígido; taxa em centésimos de %
            k.SetInformationJobObject(job, 15, ctypes.byref(Cpu(0x1 | 0x4, cpu * 100)), ctypes.sizeof(Cpu))
        if k.AssignProcessToJobObject(job, k.GetCurrentProcess()):
            break
    else:
        return ""
    _JOB = job
    nucleo = f"{bin(mascara).count('1')} processador(es) lógico(s) (máscara {mascara:#x})" if mascara else f"{cpu}% do processador"
    return f"uso limitado a {nucleo} e {teto}% da memória, com prioridade abaixo do normal"


PLACAS = {  # o único lugar que sabe a diferença entre AMD e NVIDIA (codificador e nome do PyTorch da placa)
    "amd": {"nome": "AMD (ROCm + AMF)", "h264": "h264_amf", "hevc": "hevc_amf",
            # vbr_peak no modo quality: 229 fps medidos na RX 7600 e respeita a taxa (hqvbr fazia pré-análise lenta)
            "args": ["-quality", "quality", "-rc", "vbr_peak"]},
    "nvidia": {"nome": "NVIDIA (CUDA + NVENC)", "h264": "h264_nvenc", "hevc": "hevc_nvenc",
               # p5 + hq: equilíbrio velocidade/qualidade recomendado pela NVIDIA; vbr respeita -b:v/-maxrate
               "args": ["-preset", "p5", "-tune", "hq", "-rc", "vbr"]},
}


@functools.lru_cache(maxsize=1)
def _placas_windows() -> tuple[str, ...]:
    """Nomes das placas de vídeo que o Windows enxerga (só leitura do sistema, sem carregar nada na placa)."""
    if os.name != "nt":
        return ()
    try:
        p = subprocess.run(["powershell", "-NoProfile", "-Command", "(Get-CimInstance Win32_VideoController).Name"],
                           capture_output=True, text=True, timeout=20, creationflags=0x08000000)
        return tuple(l.strip() for l in p.stdout.splitlines() if l.strip())
    except (OSError, subprocess.TimeoutExpired):
        return ()


def escolher_placa(nomes) -> str | None:
    """NVIDIA ganha da AMD (notebook com Ryzen tem uma 'AMD Radeon Graphics' fraca junto da RTX); Intel sozinha = None."""
    baixo = " ".join(nomes).lower()
    if "nvidia" in baixo:
        return "nvidia"
    return "amd" if ("amd" in baixo or "radeon" in baixo) else None


_PLACA: list = []


def placa() -> str | None:
    """'amd', 'nvidia' ou None (sem placa compatível: nada pesado roda). Ordem: MOTOR_MORPH_PLACA (testes) → 'placa' do
    config.json (o instalador grava) → nome da placa no Windows."""
    v = os.environ.get("MOTOR_MORPH_PLACA")
    if v is not None:
        return v if v in PLACAS else None
    if not _PLACA:
        from .config import cfg
        c = cfg().get("placa")
        _PLACA.append(c if c in PLACAS else escolher_placa(_placas_windows()))
    return _PLACA[0]


HSA_POR_MODELO = {"RX 7600": "11.0.0"}  # gfx1102 no ROCm do Windows. shortcut: só a RX 7600 foi testada; somar modelo quando um amigo AMD confirmar


def hsa_override() -> str | None:
    """HSA_OVERRIDE_GFX_VERSION da voz (OmniVoice): só na AMD; 'hsa_override' do config.json (o instalador grava pelo
    modelo detectado) ou, sem ele, pelo nome da placa no Windows. NVIDIA e AMD sem valor conhecido: nenhum."""
    if placa() != "amd":
        return None
    from .config import cfg
    return cfg().get("hsa_override") or next((v for m, v in HSA_POR_MODELO.items() for n in _placas_windows() if m in n), None)


def exigir_placa() -> str:
    from .requisitos import exigir_placa_ok
    exigir_placa_ok(so_placa=True)  # fora do mínimo ou PC fraco: falha na hora, sem tentar de novo
    p = placa()
    if not p:
        raise ErroGPU("SEM_PLACA: nenhuma placa de vídeo compatível encontrada (AMD Radeon RX 7000/9000 ou NVIDIA GeForce GTX 1050 Ti 4 GB ou superior). "
                      "O MOTOR MORPH não faz o trabalho pesado no processador; instale o driver da placa e abra de novo.")
    return p


def codificador(codec: str = "h264") -> list[str]:
    """FFmpeg do codificador da placa, sem a taxa (quem chama põe -b:v/-maxrate); o perfil_gpu medido vale só na mesma placa."""
    from . import pc_fraco
    if pc_fraco.ligado():  # 11/12: o chip de vídeo do PC (AMF, NVENC, QuickSync, Windows) ou, sem nenhum, o processador limitado
        return pc_fraco.codificador(codec)
    p = exigir_placa()
    from .config import cfg
    perfil = cfg().get("perfil_gpu") or {}
    return ["-c:v", PLACAS[p][codec], *(perfil.get("args") if perfil.get("placa") == p and perfil.get("args") else PLACAS[p]["args"])]


def python_gpu() -> str:
    from .config import cfg
    exe = cfg()["python_gpu"]
    if not exe or not Path(exe).is_file():
        raise ErroGPU(f"Python com o PyTorch da placa (ROCm na AMD, CUDA na NVIDIA) não encontrado em {exe} (config 'python_gpu'). "
                      "Sem ele nada roda: a regra é nunca usar o processador.")
    return exe


FALTA_MEMORIA = ("MemoryError", "ArrayMemoryError", "ERRO_VRAM", "out of memory", "Unable to allocate", "0xC0000005")  # 0xC0000005: driver disputado


TRAVA_GPU = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "gpu_compartilhada" / "trava"


@contextlib.contextmanager
def trava_arquivo(arq: Path):
    """Um por vez em `arq` (a trava é o arquivo `arq` + ".trava"), entre processos e entre threads.
    O Windows solta a trava sozinho se o processo morrer: não existe trava órfã."""
    try:
        import msvcrt
    except ImportError:  # shortcut: fora do Windows não há trava entre processos; o MOTOR MORPH é só Windows
        yield
        return
    arq.parent.mkdir(parents=True, exist_ok=True)
    with open(arq.with_name(arq.name + ".trava"), "a+b") as f:
        for n in range(200):  # até ~10 s; uma gravação leva milésimos
            try:
                f.seek(0)
                msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
                break
            except OSError:
                if n == 199:
                    raise
                time.sleep(0.05)
        try:
            yield
        finally:
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)


def dono_da_trava() -> dict:
    try:
        return json.loads((TRAVA_GPU / "dono.json").read_text(encoding="utf-8"))
    except Exception:
        return {}


def _tirar_orfa(dono: dict) -> None:
    """Apaga a trava órfã só se ela ainda for a MESMA que foi julgada órfã, e um por vez: dois que esperavam liam a
    mesma órfã e o segundo apagava a trava nova do primeiro (dois trabalhos na placa ao mesmo tempo)."""
    with trava_arquivo(TRAVA_GPU.parent / "limpeza"):
        try:
            if dono_da_trava() == dono and (dono or time.time() - TRAVA_GPU.stat().st_mtime > 60):
                shutil.rmtree(TRAVA_GPU, ignore_errors=True)
        except FileNotFoundError:
            pass


RENOVA_S = 60  # o dono regrava "atualizado" neste intervalo


def soltar_trava_orfa(encerrados: set | frozenset = frozenset()) -> bool:
    """Trava cujo dono morreu (ou está em `encerrados`: processos que acabamos de encerrar) sai na hora. Antes ela só saía
    quando outro programa tentava pegar a placa, e todo mundo via a placa ocupada à toa (achado T038, pausa na voz)."""
    import psutil
    dono = dono_da_trava()
    pid = dono.get("pid")
    if pid and (int(pid) in encerrados or not psutil.pid_exists(int(pid))):
        _tirar_orfa(dono)  # só apaga se a trava ainda for a julgada: outro chat pode ter pego a placa neste intervalo
        return dono_da_trava() != dono
    return False


class TravaGPU:
    """Trava da GPU compartilhada entre projetos (clone, outros estúdios locais...): uma pasta criada atomicamente.

    Quem cria a pasta usa a placa; os outros esperam. O dono renova "atualizado" a cada 60 s; a trava é
    órfã se o pid não existir ou se "atualizado" passar de 10 min (protocolo combinado entre os projetos).
    Dono vivo com "atualizado" velho (o PC dormiu no meio do trabalho) ganha mais um intervalo de renovação antes
    de perder a trava.
    """

    def __init__(self, tarefa: str):
        self.tarefa = tarefa

    def __enter__(self):
        import psutil

        suspeita = None  # desde quando vejo um dono vivo sem renovar
        pedido = time.time()  # a espera (fila da trava) fica em self.espera, separada do trabalho
        TRAVA_GPU.parent.mkdir(parents=True, exist_ok=True)
        avisado = 0.0  # quando avisei da espera pela última vez
        while True:
            try:
                TRAVA_GPU.mkdir()
                self.inicio = time.time()
                self.espera = self.inicio - pedido
                self._gravar()
                import threading
                self._parar = threading.Event()
                self._renovador = threading.Thread(target=self._renovar, daemon=True)
                self._renovador.start()
                return self
            except FileExistsError:
                dono = dono_da_trava()
                if not dono:  # pasta recém-criada por outro: dono.json ainda não gravado (órfã após 60 s)
                    try:
                        criada = TRAVA_GPU.stat().st_mtime
                    except FileNotFoundError:
                        continue
                    if time.time() - criada > 60:
                        _tirar_orfa(dono)
                        continue
                    time.sleep(1)
                    continue
                visto = float(dono.get("atualizado") or dono.get("inicio") or time.time())
                morto = bool(dono.get("pid")) and not psutil.pid_exists(int(dono["pid"]))
                parado = time.time() - visto > 600
                if parado and not morto and dono.get("pid"):
                    suspeita = suspeita or time.time()
                    parado = time.time() - suspeita > RENOVA_S + 10
                else:
                    suspeita = None
                if morto or parado:
                    _tirar_orfa(dono)
                    continue
                if time.time() - avisado >= AVISO_ESPERA_S:  # repete a cada 5 min: a espera longa fica visível no log
                    desde = time.time() - float(dono.get("inicio") or time.time())
                    log(f"  GPU em uso por '{dono.get('projeto', '?')}' ({dono.get('tarefa', '?')}) há {int(desde // 60)} min;"
                        f" aguardando a vez há {int((time.time() - pedido) // 60)} min")
                    avisado = time.time()
                time.sleep(5)

    def _gravar(self):
        import json as _json
        tmp = TRAVA_GPU / "dono.json.tmp"
        tmp.write_text(_json.dumps({"projeto": "motor_morph", "pid": os.getpid(), "tarefa": self.tarefa,
                                    "inicio": self.inicio, "atualizado": time.time()}), encoding="utf-8")
        os.replace(tmp, TRAVA_GPU / "dono.json")

    def _renovar(self):
        while not self._parar.wait(RENOVA_S):
            for n in range(1, 4):  # falha na renovação deixa outro processo julgar a trava parada: tenta de novo
                try:
                    self._gravar()
                    break
                except Exception as e:
                    log(f"  trava da GPU: renovação falhou ({n}/3): {str(e)[:120]}")
                    if n == 3:
                        log("  trava da GPU: desisti de renovar; outro processo pode julgá-la parada")
                    elif self._parar.wait(min(5, RENOVA_S / 4)):
                        return

    def __exit__(self, *exc):
        import json as _json
        self._parar.set()
        try:  # só apaga se a trava ainda for do clone, com este pid
            dono = _json.loads((TRAVA_GPU / "dono.json").read_text(encoding="utf-8"))
            if dono.get("projeto") == "motor_morph" and int(dono.get("pid", -1)) == os.getpid():
                shutil.rmtree(TRAVA_GPU, ignore_errors=True)
        except Exception:
            pass


SEM_PROGRESSO_S = 15 * 60  # worker da GPU calado por mais que isto está travado (05/11: uma folha segurou a trava 75 min)


_ESPERA = threading.local()


def espera_gpu() -> float:
    """Segundos que o último rodar_gpu desta thread passou esperando a placa (fila da trava)."""
    return getattr(_ESPERA, "s", 0.0)


def rodar_gpu(script: str, *args: str, timeout: int = 6 * 3600, tentativas: int = 6,
              sem_progresso: float = SEM_PROGRESSO_S) -> str:
    from .pc_fraco import barrar
    barrar(script)  # no modo PC fraco, o que só roda na placa falha na hora, com a frase clara
    if script in SERVIDOS_GPU and _cabe_junto():
        try:
            _ESPERA.s = 0.0
            return TRABALHADOR.rodar(script, args, timeout, sem_progresso)
        except Exception as e:  # condição (d) do diretor: falhou, volta na hora ao jeito de sempre (espera a placa)
            TRABALHADOR.fechar()
            log(f"  {script} junto da outra tarefa do projeto falhou ({str(e)[:120]}); esperando a placa como sempre")
    espera_ram = 0.0  # segundos esperando memória (as voltas somam no teto; a fila da placa entre elas não conta)
    RESSALVA.ok = False  # a ressalva de uma chamada que não chegou ao render não vale para esta
    while True:
        try:
            with TravaGPU(script) as trava:
                _ESPERA.s = trava.espera
                if script in SERVIDOS_GPU:
                    try:
                        return TRABALHADOR.rodar(script, args, timeout, sem_progresso)
                    except Exception as e:  # o caminho de sempre (um processo por chamada) continua valendo
                        if isinstance(e, ErroScriptGPU) and not any(m in str(e) for m in _MEMORIA):
                            raise  # erro do próprio script, já com a placa só para ele: avulso repetiria tudo para falhar igual
                        TRABALHADOR.fechar()
                        log(f"  trabalhador da GPU falhou em {script} ({str(e)[:160]}); rodando avulso")
                return _rodar_gpu(script, *args, timeout=timeout, tentativas=tentativas, sem_progresso=sem_progresso)
        except RamCurta:  # auditoria 11/12: esperar a memória com a placa na mão travava a produção que ia soltá-la
            t0 = time.time()
            esperar_memoria_do_render(t0 - espera_ram)
            espera_ram += time.time() - t0


SERVIDOS_GPU = ("qc_gpu.py", "juiz_gpu.py", "nitidez_gpu.py")  # rodam no trabalhador aberto (gpu/servidor_gpu.py)
LEVE_MB = 1300   # QC + juiz + nitidez no trabalhador (modelos ~0,85 GB + contexto), medido em 10/11
FOLGA_MB = 700  # sobra além do que a tarefa leve pede (diretor, 11/11: com 1,5 GB nunca cabia junto da voz, porque
# os outros programas abertos já usam ~3,5 GB dos 8 GB)
JUNTO_DESLIGADO = threading.Event()  # a voz acusou falta de memória: tarefa leve não entra mais junto nesta produção


def acusar_memoria_voz(msg: str) -> None:
    """Falha da voz (OmniVoice ou revisor) por memória desliga o 'junto' até o fim desta produção: nunca estragar a voz."""
    if not JUNTO_DESLIGADO.is_set() and any(k in msg for k in ("memória", "memory", "MemoryError", "ERRO_VRAM")):
        JUNTO_DESLIGADO.set()
        log("  a voz acusou falta de memória na placa: tarefas leves voltam a esperar a placa até o fim desta produção")
_VRAM_TOTAL: list = []


def vram_livre_mb() -> float | None:
    """VRAM livre da placa inteira (todos os programas), pelo contador do Windows; None se não der para medir."""
    def ps(cmd):
        return float(subprocess.run(["powershell", "-NoProfile", "-Command", cmd], capture_output=True, text=True,
                                    timeout=30, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout.strip())
    try:
        if not _VRAM_TOTAL:  # o Win32_VideoController corta em 4 GB; o registro do driver tem o total certo
            _VRAM_TOTAL.append(ps(r"(Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*'"
                                  r" -ErrorAction SilentlyContinue).'HardwareInformation.qwMemorySize' | Measure-Object -Maximum"
                                  r" | ForEach-Object { $_.Maximum }") / 2**20)
        usado = ps(r"(Get-Counter '\GPU Adapter Memory(*)\Dedicated Usage').CounterSamples | Measure-Object CookedValue"
                   r" -Maximum | ForEach-Object { $_.Maximum }") / 2**20
        return _VRAM_TOTAL[0] - usado
    except Exception:
        return None


def _cabe_junto() -> bool:
    """Tarefa leve entra junto, sem esperar a trava, só se (decisão do diretor, 10/11): quem segura a trava é ESTE
    processo (mesmo projeto; a trava com outros chats e o VozLab não muda) e sobra VRAM com folga. Senão espera como sempre."""
    dono = ler_json(TRAVA_GPU / "dono.json", {}) or {}
    if dono.get("pid") != os.getpid() or JUNTO_DESLIGADO.is_set():
        return False
    livre = vram_livre_mb()
    precisa = (400 if TRABALHADOR.p is not None else LEVE_MB) + FOLGA_MB  # aberto: só a memória de trabalho
    if livre is None or livre < precisa:  # diagnóstico: por que a tarefa leve esperou a placa (T042)
        log(f"  tarefa leve espera a placa: VRAM livre {'?' if livre is None else round(livre)} MB, precisa {precisa} MB")
        return False
    return True
OCIOSO_S = 120  # parado por mais que isto, o trabalhador fecha e solta a VRAM


class Trabalhador:
    """Um processo da GPU aberto por produção para o QC e o juiz (gpu/servidor_gpu.py): a partida do Python, do torch e
    do ROCm (20-45 s por chamada num teste) é paga uma vez e os modelos (~0,85 GB) ficam carregados.
    Fecha e solta a VRAM: parado há OCIOSO_S, quando outro programa (outro chat, VozLab) pega a trava da placa e
    no fim do processo. Nunca segura a placa: cada pedido entra pela TravaGPU como qualquer worker."""

    def __init__(self):
        self.p, self.usado, self._uso = None, 0.0, threading.Lock()
        self._vigia = None

    def _abrir(self):
        import collections
        import queue
        self.p = subprocess.Popen([python_gpu(), str(PROGRAMA / "gpu" / "servidor_gpu.py")], stdin=subprocess.PIPE,
                                  stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8",
                                  errors="replace", env=_env_gpu())
        self.fila, self.erros = queue.Queue(), collections.deque(maxlen=8)

        def ler(fluxo, fila, erros):
            for linha in fluxo:
                (fila.put(linha) if fila is not None else erros.append(linha.strip()))
            if fila is not None:
                fila.put(None)
        threading.Thread(target=ler, args=(self.p.stdout, self.fila, None), daemon=True).start()
        threading.Thread(target=ler, args=(self.p.stderr, None, self.erros), daemon=True).start()
        if self._vigia is None:
            import atexit
            atexit.register(self.fechar)
            self._vigia = threading.Thread(target=self._vigiar, daemon=True, name="vigia_trabalhador_gpu")
            self._vigia.start()

    def rodar(self, script: str, args, timeout: float, sem_progresso: float) -> str:
        import queue
        with self._uso:
            if self.p is None or self.p.poll() is not None:
                self._abrir()
            self.p.stdin.write(json.dumps({"script": script, "args": [str(a) for a in args]}) + "\n")
            self.p.stdin.flush()
            saida, prazo = [], time.monotonic() + timeout
            while True:
                try:
                    linha = self.fila.get(timeout=max(1.0, min(sem_progresso, prazo - time.monotonic())))
                except queue.Empty:
                    raise ErroGPU(f"GPU_SEM_PROGRESSO: {script} calado no trabalhador da GPU")
                if linha is None:
                    raise ErroGPU(f"o trabalhador da GPU fechou durante {script}: {' | '.join(self.erros)[-400:]}")
                if linha.startswith('{"fim": '):
                    r = json.loads(linha)
                    self.usado = time.monotonic()
                    if r["fim"]:
                        raise ErroScriptGPU(f"{script} no trabalhador: {r.get('erro')}")
                    return "".join(saida)
                saida.append(linha)

    def fechar(self):
        # sob a trava de uso, para não matar o processo no meio de um pedido; sem esperar para sempre (atexit)
        pego = self._uso.acquire(timeout=10)
        try:
            self._fechar()
        finally:
            if pego:
                self._uso.release()

    def _fechar(self):  # sem a trava de uso: para quem já a segura (_vigiar, a liberação de RAM)
        p, self.p = self.p, None
        if p is not None and p.poll() is None:
            matar_arvore(p)

    def _vigiar(self):
        while True:
            time.sleep(2)
            if self.p is None or not self._uso.acquire(blocking=False):  # pedido em andamento: nada a fazer
                continue
            try:
                if self.p is None:
                    continue
                dono = ler_json(TRAVA_GPU / "dono.json", {}) or {}
                outro = dono.get("pid") not in (None, os.getpid())  # outro chat ou o VozLab vai usar a placa
                if outro or time.monotonic() - self.usado > OCIOSO_S:
                    self._fechar()
            except Exception as e:
                log(f"  vigia do trabalhador da GPU: erro ao checar/fechar ({str(e)[:120]})")
            finally:
                self._uso.release()


TRABALHADOR = Trabalhador()


def exe_valido(caminho) -> bool:
    """Confere o programa ANTES de rodar. Um .exe sem o cabeçalho de programa do Windows (o reserva que o npm deixa
    quando a instalação não terminou) o Windows trata como programa de 16 bits e abre um aviso na tela (beta F02)."""
    s = str(caminho or "")
    p = Path(s if os.path.dirname(s) else shutil.which(s) or s)  # nome solto ("claude" no config): acha como o terminal
    if not p.is_file():
        return False
    if p.suffix.lower() in (".cmd", ".bat"):  # atalho do npm: confere o .exe que ele chama, se chamar um
        try:
            txt = p.read_text(encoding="utf-8", errors="replace")
        except OSError:
            return False
        alvos = re.findall(r'%~?dp0%?\\([^"%\r\n]+?\.exe)', txt, re.I)
        # atalho do npm: usa o node.exe ao lado, se houver, senão o node do PATH; sem nenhum dos dois ele não abre
        node_fora = (re.search(r'IF EXIST "%~?dp0%?\\node\.exe"', txt, re.I) and not (p.parent / "node.exe").exists()
                     and shutil.which("node"))
        return all(exe_valido(p.parent / a) for a in alvos if not (node_fora and a.lower() == "node.exe"))
    if p.suffix.lower() not in (".exe", ".com"):
        return True  # programas sem extensão: o próprio sistema resolve
    try:
        with open(p, "rb") as f:
            cab = f.read(64)
            if len(cab) < 64 or cab[:2] != b"MZ":
                return False
            f.seek(int.from_bytes(cab[60:64], "little"))
            return f.read(4) == b"PE\0\0"
    except OSError:
        return False


def abrir_solto(args, **kw) -> subprocess.Popen:
    """Abre um processo que continua vivo quando quem abriu sai: reiniciar ou fechar o Estúdio não mata a produção.
    No Windows o filho nasce dentro das travas do pai (a de recursos e a do atalho do Python), e o Windows encerra tudo
    que está nelas quando o pai sai; aqui o filho nasce fora e entra na própria trava (limitar_recursos)."""
    flags = kw.pop("creationflags", 0) | getattr(subprocess, "CREATE_NO_WINDOW", 0)
    try:
        return subprocess.Popen(args, creationflags=flags | getattr(subprocess, "CREATE_BREAKAWAY_FROM_JOB", 0), **kw)
    except PermissionError:  # a trava de quem abriu o MOTOR MORPH não deixa sair: abre preso ao pai, como antes
        return subprocess.Popen(args, creationflags=flags, **kw)


def matar_arvore(p: subprocess.Popen) -> None:
    import psutil
    try:
        raiz = psutil.Process(p.pid)
        for q in raiz.children(recursive=True) + [raiz]:
            try:
                q.kill()
            except psutil.Error:
                pass
    except psutil.Error:
        pass
    p.wait()


def rodar_com_prazo(args, *, input=None, timeout=None, capture_output=True, silencio: float | None = None, rotulo: str = "",
                    sinal=None, **kw) -> subprocess.CompletedProcess:
    """subprocess.run(capture_output=True) com o tempo esgotado garantido. No Windows o run() mata só o processo
    direto e depois espera a saída fechar: com um processo-neto vivo (a CLI da IA abre os dela), um limite de 3 s só
    voltava quando o neto terminasse. Aqui a árvore inteira é encerrada.
    `silencio`: segundos sem nenhuma linha na saída (nem no erro) que valem como travado: encerra a árvore e levanta
    TimeoutExpired, como o prazo; enquanto espera, escreve no registro de 5 em 5 min (auditoria 11/12: IA muda por 2h26).
    `sinal(linha)`: diz se a linha conta como andamento (padrão: toda linha conta)."""
    kw.setdefault("stdin", subprocess.PIPE if input is not None else None)
    kw["creationflags"] = kw.get("creationflags", 0) | getattr(subprocess, "CREATE_NO_WINDOW", 0)  # nenhuma janela preta na tela
    p = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, **kw)
    if silencio:
        return vigiar_saida(p, args, input, timeout, silencio, rotulo or Path(str(args[0])).stem, sinal)
    try:
        saida, erro = p.communicate(input, timeout=timeout)
    except subprocess.TimeoutExpired:
        matar_arvore(p)
        try:
            p.communicate(timeout=5)  # fecha as pontas da saída
        except Exception:
            pass
        raise
    except BaseException:
        matar_arvore(p)
        raise
    return subprocess.CompletedProcess(args, p.returncode, saida, erro)


FIM_WORKER = '{"fim_worker": '  # linha que o worker escreve ao terminar (render_gpu._encerrar), com o código de saída
FECHAR_S = 5  # terminou e não fechou em 5 s: a saída do ROCm no Windows pendurou (05/11: até TerminateProcess de dentro)


def _executar_vigiado(cmd: list[str], env: dict, timeout: float, sem_progresso: float, script: str):
    """subprocess.run com vigia: cada linha que o worker escreve (saída ou erro) conta como sinal de vida. Calado por
    `sem_progresso` segundos ou passou de `timeout`: encerra a árvore inteira (a trava sai logo depois). Avisou que
    terminou e não fechou em FECHAR_S: encerrado de fora, vale o código que ele avisou. Devolve (código, saída, erro)."""
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8",
                         errors="replace", env=env)
    partes = {"out": [], "err": []}
    # a última linha de CADA fluxo: as duas threads corriam para gravar numa só e o erro do worker sumia do aviso
    ultimo, ultima, fim = [time.monotonic()], {"out": "(nada)", "err": ""}, {}

    def ler(fluxo, qual):
        destino = partes[qual]
        for linha in fluxo:
            destino.append(linha)
            ultimo[0] = time.monotonic()
            if linha.strip():
                ultima[qual] = linha.strip()
            if linha.startswith(FIM_WORKER):
                fim["codigo"], fim["quando"] = int(json.loads(linha)["fim_worker"]), time.monotonic()
    leitores = [threading.Thread(target=ler, args=(p.stdout, "out"), daemon=True),
                threading.Thread(target=ler, args=(p.stderr, "err"), daemon=True)]
    for t in leitores:
        t.start()
    inicio, codigo = time.monotonic(), None
    try:
        while True:
            try:
                codigo = p.wait(timeout=2)
                break
            except subprocess.TimeoutExpired:
                agora = time.monotonic()
                if fim and agora - fim["quando"] > FECHAR_S:
                    matar_arvore(p)
                    codigo = fim["codigo"]
                    break
                if agora - ultimo[0] > sem_progresso:
                    matar_arvore(p)
                    raise ErroGPU(f"GPU_SEM_PROGRESSO: {script} ficou {(agora - ultimo[0]) / 60:.1f} min sem dar sinal; "
                                  f"o processo foi encerrado e a trava da GPU liberada. Última linha: {ultima['out'][-300:]}"
                                  + (f". Último erro: {ultima['err'][-300:]}" if ultima["err"] else ""))
                if agora - inicio > timeout:
                    matar_arvore(p)
                    # ErroGPU, como a falta de sinal: quem chama já trata (aviso e reserva). Antes saía um erro de prazo
                    # do sistema, que ninguém tratava: a etapa de mídia caía inteira e a retomada repetia o mesmo
                    raise ErroGPU(f"GPU_TEMPO_ESGOTADO: {script} passou do prazo de {timeout / 60:.0f} min; o processo foi "
                                  f"encerrado e a trava da GPU liberada. Última linha: {ultima['out'][-300:]}")
    finally:
        for t in leitores:
            t.join(timeout=10)
        p.stdout.close()
        p.stderr.close()
    return codigo, "".join(partes["out"]), "".join(partes["err"])


def _env_gpu() -> dict:
    # barra de download ligada: no 1º uso de um modelo (Whisper, voz...) o download conta como sinal de vida para o vigia
    return dict(os.environ, PYTHONIOENCODING="utf-8", HF_HUB_DISABLE_SYMLINKS_WARNING="1", HF_HUB_CACHE=str(MODELOS_HUB),
                TRANSFORMERS_VERBOSITY="error", PYTHONWARNINGS="ignore", HF_HUB_DISABLE_PROGRESS_BARS="0",
                MOTOR_MORPH_CODIFICADOR=json.dumps(codificador()))  # o worker não detecta a placa: recebe o codificador pronto


def _esperar_vram(script: str, prazo_s: float = 600) -> None:
    """Falta de memória com a trava da placa em nossas mãos: quem ocupa a VRAM é um modelo PARADO de outro programa (a
    voz de outro chat fica carregada até 10 min; 11/11: 4 tentativas de 30 a 120 s, ~6 min). Com a trava nossa,
    nenhuma voz está gerando: solta o OmniVoice parado e espera a VRAM voltar (1 GB a mais, ou 4 GB livres)."""
    antes = vram_livre_mb()
    try:
        from .voz.omnivoice import motor
        if motor.status().get("model_loaded"):
            motor.controle("unload")
            log(f"  memória da placa ocupada ({script}): soltei o modelo de voz que estava parado")
    except Exception:
        pass  # motor desligado ou fora do ar: só espera
    log(f"  memória da placa ocupada por outro programa ({script}); esperando a VRAM liberar")
    fim = time.time() + prazo_s
    while time.time() < fim:
        livre = vram_livre_mb()
        if livre is None or antes is None or livre >= min(antes + 1000, 4000):
            return
        time.sleep(5)


def esperar_ram(script: str, max_s: float = 120) -> None:
    """Antes de abrir um trabalhador pesado com a RAM curta: solta o motor de voz parado (~3 GB com o modelo carregado;
    em 11/11 voz carregada + Whisper levaram o PC a 25,4 GB) e espera a RAM baixar. Não mata nada nem para a produção:
    passado o prazo, segue e avisa no registro.
    Só espera se o MOTOR MORPH soltou algo (a memória dele volta em segundos). Se quem ocupa a memória são outros programas,
    esperar não adianta: segue na hora. Antes ficava 2 min parado a cada tarefa da placa (12/11: 240 dos 350 s de render
    e montagem de um bloco de teste; 18 min num vídeo de 30 min; meta: 30 min de vídeo em 1 hora)."""
    precisa = RAM_POR_SCRIPT.get(script, RAM_TRABALHADOR_GB)
    if not ram_curta(precisa):
        ram_folgada()
        return
    soltou = False
    try:
        from .voz.omnivoice import motor
        est = motor.gpu_estado().get("omnivoice") or {}
        if est.get("modelo_carregado") and not est.get("gerando"):
            motor.controle("unload")
            soltou = True
            log(f"  RAM curta: modelo de voz parado solto antes de abrir {script}")
    except Exception as e:  # motor desligado ou sem resposta: nada a soltar
        log(f"  RAM curta e o motor de voz não respondeu ({str(e)[:80]})")
    if ram_curta(precisa) and TRABALHADOR.p is not None and TRABALHADOR._uso.acquire(blocking=False):
        try:  # o trabalhador leve parado (QC e juiz, ~2 GB) também sai; ele reabre sozinho no próximo pedido
            TRABALHADOR._fechar()
            soltou = True
            log(f"  RAM curta: trabalhador leve da placa fechado antes de abrir {script}")
        finally:
            TRABALHADOR._uso.release()
    t0, prazo = time.time(), (min(max_s, ESPERA_RAM_S) if soltou else 0)
    while ram_curta(precisa) and time.time() - t0 < prazo:
        time.sleep(1)
    if ram_curta(precisa) and script == "render_gpu.py":
        # quem ocupa a memória são programas de fora: antes de esperar (e de falhar), solta a memória parada deles
        log(f"  RAM no limite: {aliviar_ram()} GB de memória parada de outros programas soltos antes do render")
    if ram_curta(precisa) and script == "render_gpu.py":
        if getattr(RESSALVA, "ok", False):  # PC abaixo do recomendado: já esperou o que valia, grava com a ressalva
            RESSALVA.ok = False
            return
        raise RamCurta()  # o render nunca abre com a RAM curta (tela preta de 18/11): espera fora da trava da placa
    if not ram_curta(precisa):
        ram_folgada()  # a espera ou o que foi solto resolveu: o próximo aperto avisa de novo
    elif frase := frase_ram_se_nova(script):  # uma vez por aperto, não a cada trabalhador
        log(frase)


def _rodar_gpu(script: str, *args: str, timeout: int = 6 * 3600, tentativas: int = 6,
               sem_progresso: float = SEM_PROGRESSO_S) -> str:
    """Executa um worker de gpu/ no Python da placa (ROCm ou CUDA). Falha alta e clara se não houver GPU.
    A placa é dividida com outros programas: se falta memória, espera e tenta de novo (nunca cai no processador)."""
    env = _env_gpu()
    esperar_ram(script)
    esperou_vram = False
    for n in range(1, tentativas + 1):
        codigo, saida, erro = _executar_vigiado([python_gpu(), str(PROGRAMA / "gpu" / script), *map(str, args)], env,
                                                timeout, sem_progresso, script)
        if codigo == 0:
            return saida
        msg = (erro or saida)
        linhas = [l for l in msg.splitlines() if l.strip() and not l.startswith("0x0000")]
        resumo = " | ".join(linhas[-6:])[-1200:]
        # B16 (Beta): na NVIDIA o 0xC0000005 é queda do driver, não falta de memória: falha na hora com o diagnóstico
        oom = any(k in msg for k in FALTA_MEMORIA if k != "0xC0000005") or ("0xC0000005" in msg and placa() == "amd")
        if oom and n < tentativas:
            if TRABALHADOR.p is not None:  # a memória era do trabalhador aberto: solta e tenta de novo na hora
                TRABALHADOR.fechar()
                log(f"  memória da placa ocupada pelo trabalhador da GPU ({script}); soltando e tentando de novo")
                continue
            if not esperou_vram:  # 1ª vez: solta o que está parado e espera a VRAM uma vez só, em vez de 4 tentativas
                esperou_vram = True
                _esperar_vram(script)
                continue
            espera = 30 * n
            log(f"  memória do sistema/GPU ocupada por outro programa ({script}); tentando de novo em {espera}s "
                f"({n}/{tentativas - 1})")
            time.sleep(espera)
            continue
        raise ErroGPU(f"worker GPU {script} falhou ({codigo}): " + resumo)
    raise ErroGPU(f"worker GPU {script}: memória continuou ocupada após {tentativas} tentativas")


def info_video(caminho: Path) -> dict:
    """Decodifica o arquivo inteiro NA GPU (d3d11va) e devolve duração, quadros, resolução e áudio.
    Prazo proporcional à duração (auditoria 11/12): o decodificador da placa pendurado no driver segurava a produção sem
    fim. Estourou: confere só o arquivo (-c copy, sem decodificar), com o motivo em "erros"."""
    duracao = duracao_midia(caminho)
    prazo = max(120.0, 2 * duracao) if duracao else 1800.0
    from .pc_fraco import ligado  # modo PC fraco: sem o formato preso à placa, o FFmpeg decodifica sem ela se faltar
    try:
        p = subprocess.run([ffmpeg_exe(), "-hide_banner", "-hwaccel", "d3d11va", *([] if ligado() else ["-hwaccel_output_format", "d3d11"]),
                            "-i", str(caminho), "-map", "0:v:0", "-f", "null", "-"], capture_output=True, timeout=prazo)
        aviso = ""
    except subprocess.TimeoutExpired:
        aviso = f"o decodificador da placa não respondeu em {prazo:.0f} s; conferido só o arquivo, sem decodificar. "
        log(f"  {Path(caminho).name}: {aviso}")
        p = ffmpeg_curto([ffmpeg_exe(), "-hide_banner", "-i", str(caminho), "-map", "0:v:0", "-c", "copy", "-f", "null", "-"])
    err = p.stderr.decode("utf-8", "replace")
    quadros = [int(x) for x in re.findall(r"frame=\s*(\d+)", err)]
    res = re.search(r"Video: .*?(\d{3,5})x(\d{3,5})", err)
    fps = re.search(r"(\d+(?:\.\d+)?) fps", err)
    return {
        "ok": p.returncode == 0,
        "duracao": duracao,
        "quadros": quadros[-1] if quadros else 0,
        "largura": int(res.group(1)) if res else 0,
        "altura": int(res.group(2)) if res else 0,
        "fps": float(fps.group(1)) if fps else 0.0,
        "tem_audio": "Audio:" in err,
        "sem_decodificar": bool(aviso),  # conferido só o arquivo: quem mostra a conferência avisa (nunca "decodifica" calado)
        "erros": (aviso + err[-800:]) if p.returncode or aviso else "",
    }


# B19 (Beta): UTF-8 lido como outra codificação ("voc" + U+01E6, "Ã" + "©", U+FFFD...); português correto nunca tem isso
_QUEBRADO = re.compile("[\u01e6\u01dc\ufffd]|\u00c3[\u0080-\u00bf]|\u00c2[\u0080-\u00bf]")


def texto_quebrado(s: str) -> str | None:
    """O trecho com texto quebrado (para a mensagem), ou None se está limpo."""
    m = _QUEBRADO.search(s or "")
    return s[max(0, m.start() - 20):m.end() + 10] if m else None


def ler_json(caminho: Path, padrao=None):
    """Arquivo que não existe: `padrao`. Arquivo com defeito: erro que diz QUAL arquivo e onde (nunca o padrão calado:
    quem gravasse por cima apagaria o que ainda dá para recuperar). utf-8-sig: aceita o arquivo salvo com BOM
    (PowerShell, Bloco de Notas antigo), comum no config.json editado à mão."""
    for n in range(21):  # no Windows a leitura falha enquanto outro processo troca o arquivo
        try:
            if not caminho.exists():
                return padrao
            return json.loads(caminho.read_text(encoding="utf-8-sig"))
        except PermissionError:
            if n == 20:
                raise
            time.sleep(0.1)
        except json.JSONDecodeError as e:
            dica = ' (em caminho de pasta use "/" no lugar de "\\")' if "escape" in e.msg else ""
            raise json.JSONDecodeError(f"Arquivo com defeito: {caminho}{dica}. Detalhe: {e.msg}", e.doc, e.pos) from None


_TRAVA_JSON = threading.Lock()


def gravar_json(caminho: Path, dados) -> None:
    """Gravação atômica e física (sobrevive a queda de luz): nunca deixa um JSON pela metade."""
    caminho.parent.mkdir(parents=True, exist_ok=True)
    texto = json.dumps(dados, ensure_ascii=False, indent=2)
    tmp = caminho.with_name(f"{caminho.name}.{os.getpid()}.{threading.get_ident()}.tmp")  # um por processo e thread
    try:
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(texto)
            f.flush()
            os.fsync(f.fileno())
    except OSError:
        tmp.unlink(missing_ok=True)  # disco cheio: não deixa o .tmp pela metade
        raise
    with _TRAVA_JSON:
        for n in range(40):  # servidor/MCP lendo o arquivo no mesmo instante: espera e tenta de novo (até ~4 s)
            try:
                os.replace(tmp, caminho)
                return
            except PermissionError:
                time.sleep(0.1)
        os.replace(tmp, caminho)


_RE_CHAVE = re.compile(r"((?:key|api_key|token|access_token)=)[^&\s'\"]+|(Bearer\s+)[\w\-.]+", re.I)


def sem_chaves(texto: str) -> str:
    """Apaga chaves de URL e cabeçalhos de mensagens que vão para avisos, tela e IA guia."""
    return _RE_CHAVE.sub(lambda m: (m.group(1) or m.group(2)) + "***", str(texto))


def sha(texto_ou_bytes) -> str:
    if isinstance(texto_ou_bytes, str):
        texto_ou_bytes = texto_ou_bytes.encode("utf-8")
    return hashlib.sha256(texto_ou_bytes).hexdigest()[:16]


def sha_arquivo(caminho: Path) -> str:
    h = hashlib.sha256()
    with open(caminho, "rb") as f:
        for bloco in iter(lambda: f.read(1 << 20), b""):
            h.update(bloco)
    return h.hexdigest()[:16]


def slug(texto: str, n: int = 40) -> str:
    import unicodedata

    t = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    t = re.sub(r"[^a-zA-Z0-9]+", "-", t).strip("-").lower()
    return t[:n] or "projeto"


def fonte(nomes: list[str]) -> str:
    """Primeira fonte existente do Windows na lista."""
    pasta = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
    for n in nomes:
        if (pasta / n).exists():
            return str(pasta / n)
    return str(pasta / "arial.ttf")


if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass
