# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
""""Ouvir o link" da tela da referência (t05), no núcleo: a fala do começo do vídeo vira texto. As rotas ficam em
estudios/longo/rotas_referencia.py e só recebem e devolvem.

- POST /api/referencia/link {url}: primeiro a legenda que o vídeo já tem (a do dono ou a automática, no idioma do vídeo),
  pelo próprio yt-dlp, sem a placa de vídeo (11/12: funciona até em PC sem placa compatível). Sem legenda: baixa só o
  áudio (yt-dlp, rede) e o Whisper escreve na placa de vídeo (tempos.reconhecer → rodar_gpu, com a trava da placa).
  A resposta diz de onde veio o texto ("origem"). O mesmo link não é ouvido duas vezes (cache).
- GET /api/referencia/link: em que passo está o "Ouvir o link" em curso (a janela pergunta a cada 2 s).
No processador fica só a leitura da legenda e a conversão do áudio para o formato do Whisper (FFmpeg, leve)."""
from __future__ import annotations

import json
import os
import re
import subprocess
import threading
import time

# shortcut: só os primeiros 30 min do vídeo (a IA lê o começo da referência por padrão); subir se pedirem o vídeo inteiro
MAX_S = 1800
# o áudio vem inteiro pelo próprio yt-dlp e o corte dos 30 min é feito depois, no arquivo. Antes o corte ia no download
# (--download-sections, que baixa pelo FFmpeg): no YouTube de 11/12 ele quebrava ("ffmpeg exited with code ...") ou ia
# na velocidade do vídeo e estourava os 15 min, com o botão parado em "Ouvindo". Áudio leve (até 80 kbps) basta: a fala
# vira 16 kHz mono. Ao vivo fica de fora (não termina nunca) e o teto de tamanho segura vídeos de muitas horas.
# --no-playlist: um link de vídeo dentro de uma lista (&list=) baixava a lista inteira no mesmo arquivo.
FORMATO = "ba[protocol=https][abr<=80]/ba[protocol=https]/ba/b"
TETO = "400M"
ANDAMENTO = {"passo": "", "desde": 0.0}
_UM = threading.Lock()  # um link por vez: o andamento da janela é um só (o servidor atende em paralelo)
LEGENDA, PLACA = "legenda do YouTube", "transcrição na placa"  # de onde veio o texto (a tela mostra)
POUCA_FALA = 20  # menos palavras que isto não serve de referência (legenda quase vazia: a placa ouve o áudio)
PASSOS = {"legenda": "Procurando a legenda do vídeo (só a internet, sem a placa de vídeo)",
          "baixando": "Baixando o áudio do vídeo (só a internet; vídeo longo demora mais)",
          "preparando": "Preparando o áudio: separando os primeiros 30 min",
          "ouvindo": "Ouvindo na placa de vídeo: a fala vira texto (a 1ª vez carrega o modelo de fala)"}
OUVINDO_SEM_PLACA = ("Ouvindo sem a placa de vídeo (modo PC fraco): a fala vira texto pela internet (Gemini ou Groq) ou no "
                     "processador, o que leva uns minutos")
SEM_PLACA = "transcrição sem a placa (modo PC fraco)"  # de onde veio o texto quando a placa não ouve


def _passo(passo: str) -> None:
    ANDAMENTO.update(passo=passo, desde=time.time())


def andamento() -> dict:
    """O passo em curso. Na hora de ouvir, a placa pode estar com outra tarefa (uma produção): a trava diz quem."""
    from ..util import dono_da_trava
    passo = ANDAMENTO["passo"]
    if not passo:
        return {"passo": "", "segundos": 0}
    from .. import pc_fraco
    if passo == "ouvindo" and pc_fraco.ligado():  # não usa a trava da placa: nada a esperar dela
        return {"passo": OUVINDO_SEM_PLACA, "segundos": round(time.time() - ANDAMENTO["desde"])}
    texto = PASSOS.get(passo, passo)
    dono = dono_da_trava() if passo == "ouvindo" else {}
    if dono and (dono.get("pid") != os.getpid() or dono.get("tarefa") != "whisper_gpu.py"):
        texto = "Esperando a placa de vídeo: outra tarefa está usando (uma produção, por exemplo). Começa sozinho quando ela soltar"
    return {"passo": texto, "segundos": round(time.time() - ANDAMENTO["desde"])}


def _escolher(info: dict):
    """A legenda no idioma do vídeo: (chave, opção do yt-dlp), ou None. A do dono vem antes da automática; da automática
    só a original ("-orig"): as outras são tradução, e vídeo com dublagem automática tem uma original por áudio."""
    auto = [k for k in info.get("automatic_captions") or {} if k.endswith("-orig")]
    idioma = info.get("language") or (auto[0][:-5] if len(auto) == 1 else "")
    base = idioma.split("-")[0].lower()
    if not base or info.get("is_live"):
        return None
    for chaves, opcao in ((sorted(info.get("subtitles") or {}, key=lambda k: k != idioma), "--write-subs"),
                          (auto, "--write-auto-subs")):
        for k in chaves:
            if k.split("-")[0].lower() == base:
                return k, opcao
    return None


def _legenda(url: str, pasta, base: str) -> list[dict]:
    """As palavras da legenda do vídeo nos primeiros 30 min, ou [] (sem legenda no idioma dele, ou o site não deu)."""
    from .youtube import ytdlp
    try:
        r = ytdlp("-J", "--skip-download", "--no-playlist", url, timeout=120)
        escolha = _escolher(json.loads(r.stdout)) if r.returncode == 0 else None
        if not escolha:
            return []
        ytdlp("-q", "--no-playlist", "--skip-download", escolha[1], "--sub-langs", escolha[0], "--sub-format", "json3",
               "--force-overwrites", "-o", str(pasta / f"{base}.%(ext)s"), url, timeout=120)
        arq = next(pasta.glob(f"{base}.*.json3"), None)  # outro formato (o site não tem json3) não é lido: a placa ouve
        eventos = (json.loads(arq.read_text(encoding="utf-8")).get("events") or []) if arq else []
    except (subprocess.TimeoutExpired, OSError, ValueError):
        return []
    palavras = []
    for ev in eventos:  # json3: cada evento tem o começo, a duração e os pedaços de texto
        ini = ev.get("tStartMs", 0) / 1000
        if ini < MAX_S:
            fim = min(MAX_S, ini + ev.get("dDurationMs", 0) / 1000)
            texto = "".join(s.get("utf8", "") for s in ev.get("segs") or [])
            palavras += [{"t": w, "ini": ini, "fim": fim} for w in texto.split()]
    return palavras


def _baixar(url: str, pasta, base: str):
    from .youtube import ytdlp
    from ..util import ffmpeg_exe
    try:
        r = ytdlp("-q", "--no-playlist", "-f", FORMATO, "--match-filter", "!is_live", "--max-filesize", TETO, "--ffmpeg-location", ffmpeg_exe(),
                   "--force-overwrites", "-o", str(pasta / f"{base}.%(ext)s"), url, timeout=900)
    except subprocess.TimeoutExpired:
        raise RuntimeError("O download do áudio passou de 15 min e foi parado: a internet está lenta ou o site segurou o "
                           "download. Tente de novo mais tarde, ou cole o texto do roteiro.") from None
    fontes = sorted(f for f in pasta.glob(f"{base}.*") if f.suffix != ".part")
    if r.returncode != 0 or not fontes:
        disse = (r.stderr or r.stdout or "").strip()[-300:]  # ao vivo e acima do teto saem caladas (código 0, sem arquivo)
        raise RuntimeError("Não deu para baixar o áudio deste link (vídeo ao vivo, privado, com mais de 400 MB, ou o site "
                           "recusou)." + (f" O que o site disse: {disse}" if disse else ""))
    return fontes


def transcrever_link(d: dict) -> dict:
    from .. import pc_fraco
    from ..voz.tempos import reconhecer
    from ..util import RAIZ, gravar_json, ler_json, run_ffmpeg, sha
    url = str(d.get("url") or "").strip()
    if not re.match(r"https?://\S+$", url):
        raise ValueError("Cole o link do vídeo (começa com http).")
    pasta = RAIZ / "cache" / "referencias_link"
    pasta.mkdir(parents=True, exist_ok=True)
    arq = pasta / f"{sha(url)}.json"
    if not arq.exists():
        if not _UM.acquire(blocking=False):
            raise ValueError("Já tem um link sendo ouvido agora: espere ele terminar para ouvir outro.")
        base = f"{arq.stem}.fonte"
        wav = pasta / f"{arq.stem}.wav"
        try:
            _passo("legenda")
            legenda = _legenda(url, pasta, f"{arq.stem}.legenda")
            if len(legenda) >= POUCA_FALA:
                gravar_json(arq, {"palavras": legenda, "origem": LEGENDA})
            else:
                _passo("baixando")
                fontes = _baixar(url, pasta, base)
                _passo("preparando")
                run_ffmpeg(["-t", str(MAX_S), "-i", str(fontes[0]), "-vn", "-ac", "1", "-ar", "16000", str(wav)])
                _passo("ouvindo")
                reconhecer(wav, arq, "auto")
                if pc_fraco.ligado():  # o arquivo do Gemini/Groq/Whisper no processador não diz a origem: a tela diria "placa"
                    gravar_json(arq, {**ler_json(arq), "origem": SEM_PLACA})
        finally:
            _passo("")
            for f in (*pasta.glob(f"{base}.*"), *pasta.glob(f"{arq.stem}.legenda.*"), wav):
                f.unlink(missing_ok=True)
            _UM.release()
    dados = ler_json(arq)
    palavras = dados.get("palavras") or []
    if len(palavras) < POUCA_FALA:
        raise ValueError("Este vídeo quase não tem fala: não há texto para usar como referência.")
    return {"texto": " ".join(p["t"] for p in palavras).strip(), "palavras": len(palavras),
            "minutos": round(palavras[-1]["fim"] / 60, 1), "limite_min": MAX_S // 60, "origem": dados.get("origem", PLACA)}
