# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Processos com vigia (auditoria 11/12): o FFmpeg com prazo e sinal de vida pelo -progress, o FFmpeg curto com prazo
e a saída da IA de linha de comando lida linha a linha (calada além do limite = encerrada). Os nomes continuam valendo
em util (util.run_ffmpeg, util.ffmpeg_curto...); os de util entram na hora da chamada, sem import circular."""
from __future__ import annotations

import re
import subprocess
import threading
import time
from pathlib import Path

FFMPEG_SILENCIO_S = 300  # FFmpeg que não conta progresso por 5 min está pendurado (driver da placa, arquivo estragado)
_PROGRESSO = re.compile(r"^[a-z_0-9]+=\S*$")  # as linhas do -progress (frame=, out_time=...): fora da mensagem de erro
AVISO_ESPERA_S = 300  # espera longa escreve uma linha no registro a cada 5 min: quem olha vê que não travou


def run_ffmpeg(args: list[str], *, entrada: bytes | None = None, prazo: float = 4 * 3600) -> None:
    """FFmpeg com vigia (auditoria 11/12): o -progress conta o andamento a cada meio segundo; calado por 5 min ou passou
    do `prazo`, a árvore é encerrada e sai um erro claro (antes a produção ficava parada sem fim e sem aviso)."""
    from .util import CODIFICADORES_CPU, ErroGPU, ffmpeg_exe, rodar_com_prazo
    from .pc_fraco import PROCESSADOR, ligado
    proibidos = [a for a in args if str(a) in CODIFICADORES_CPU]
    # regra do estúdio: vídeo só no codificador da placa (AMF ou NVENC); processador só com permissão da pessoa. A exceção é
    # o modo PC fraco sem chip de vídeo: o gravador do processador, limitado (o último da escada, 11/12)
    if proibidos and not (ligado() and all(a in (PROCESSADOR["h264"], PROCESSADOR["hevc"]) for a in proibidos)):
        raise ErroGPU(f"codificador de processador {proibidos} bloqueado: use o da placa (util.codificador) ou peça permissão ao dono")
    cmd = [ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-nostats", "-progress", "pipe:2", "-y", *args]
    try:
        p = rodar_com_prazo(cmd, input=entrada, timeout=prazo, silencio=FFMPEG_SILENCIO_S, rotulo="FFmpeg", sinal=andou_ffmpeg())
    except subprocess.TimeoutExpired as e:
        porque = f"parou de andar ({e.timeout / 60:.0f} min sem progresso)" if e.timeout < prazo else f"passou do prazo de {prazo / 3600:g} h"
        raise RuntimeError(f"FFmpeg {porque} e foi encerrado: tente de novo; se repetir, reinicie o PC (o driver da placa "
                           "de vídeo pode ter travado)") from None
    if p.returncode != 0:
        erro = "\n".join(x for x in p.stderr.decode("utf-8", "replace").splitlines() if not _PROGRESSO.match(x.strip()))
        raise RuntimeError(f"FFmpeg falhou ({p.returncode}): {erro[-1500:]}")


def andou_ffmpeg():
    """Sinal de vida do FFmpeg: o quadro, o tempo ou o tamanho da saída mudou. O FFmpeg 7 escreve o -progress a cada meio
    segundo mesmo parado (codificador pendurado): a linha repetida não conta (revisão da auditoria 11/12)."""
    visto = {}

    def andou(linha) -> bool:
        k, _, v = (linha.decode("utf-8", "replace") if isinstance(linha, bytes) else str(linha)).strip().partition("=")
        if not _PROGRESSO.match(f"{k}={v}"):  # linha de erro ou aviso: o FFmpeg está fazendo algo
            return True
        if k not in ("frame", "out_time_us", "total_size"):
            return False
        mudou, visto[k] = visto.get(k) != v, v
        return mudou
    return andou


def ffmpeg_curto(cmd: list, prazo: float = 120, check: bool = False) -> subprocess.CompletedProcess:
    """FFmpeg de um quadro ou de uma conferência (`cmd` completo, com o executável), com prazo: decodificador da placa
    pendurado ou arquivo estragado não prende a produção (auditoria 11/12). Estourou: encerrado, com uma linha no
    registro, e volta código -1 (ou o erro, com check)."""
    from .util import log
    try:
        p = subprocess.run(cmd, capture_output=True, timeout=prazo)
    except subprocess.TimeoutExpired:
        log(f"  FFmpeg não respondeu em {prazo:.0f} s ({Path(str(cmd[-1])).name}); encerrado")
        p = subprocess.CompletedProcess(cmd, -1, b"", f"FFmpeg não respondeu em {prazo:.0f} s".encode())
    if check and p.returncode != 0:
        raise subprocess.CalledProcessError(p.returncode, cmd, p.stdout, p.stderr)
    return p


def prazo_video(caminho: Path, vezes: float = 2.0, minimo: float = 120.0) -> float:
    """Prazo para o FFmpeg ler ou decodificar um vídeo inteiro: proporcional à duração (desconhecida: 30 min)."""
    from .util import duracao_midia
    d = duracao_midia(caminho)
    return max(minimo, vezes * d) if d else 1800.0


def vigiar_saida(p: subprocess.Popen, args, entrada, timeout, silencio: float, rotulo: str, sinal=None) -> subprocess.CompletedProcess:
    """O communicate() do rodar_com_prazo com vigia: cada linha (saída ou erro) é sinal de vida, ou só as que `sinal` aceita."""
    from .util import matar_arvore, log
    partes, ultimo = {"out": [], "err": []}, [time.monotonic()]

    def ler(fluxo, qual):
        for linha in fluxo:
            partes[qual].append(linha)
            if sinal is None or sinal(linha):
                ultimo[0] = time.monotonic()

    def escrever():
        try:
            if entrada is not None:
                p.stdin.write(entrada)
            p.stdin.close()
        except (OSError, ValueError):
            pass  # o processo já saiu: o código de saída conta a história
    fios = [threading.Thread(target=ler, args=(p.stdout, "out"), daemon=True),
            threading.Thread(target=ler, args=(p.stderr, "err"), daemon=True)]
    fios += [threading.Thread(target=escrever, daemon=True)] if p.stdin else []
    for f in fios:
        f.start()
    inicio = avisado = time.monotonic()
    try:
        while True:
            try:
                p.wait(timeout=2)
                break
            except subprocess.TimeoutExpired:
                agora = time.monotonic()
                if agora - ultimo[0] > silencio:
                    log(f"  {rotulo}: {silencio / 60:.0f} min sem dar sinal; encerrado")
                    raise subprocess.TimeoutExpired(args, silencio)
                if timeout is not None and agora - inicio > timeout:
                    raise subprocess.TimeoutExpired(args, timeout)
                if agora - avisado >= AVISO_ESPERA_S:
                    avisado = agora
                    log(f"  {rotulo}: aguardando a resposta há {(agora - inicio) / 60:.0f} min "
                        f"(último sinal há {(agora - ultimo[0]) / 60:.0f} min)")
    except BaseException:
        matar_arvore(p)
        raise
    finally:
        for f in fios:
            f.join(timeout=10)  # neto com a saída aberta: não espera para sempre
    vazio = "" if getattr(p, "text_mode", False) else b""
    return subprocess.CompletedProcess(args, p.returncode, vazio.join(partes["out"]), vazio.join(partes["err"]))
