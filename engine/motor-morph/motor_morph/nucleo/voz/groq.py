# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Transcrição pelo Groq (api.groq.com; chave grátis em console.groq.com): o Whisper grande na internet, com o tempo de
cada palavra. Só no modo PC fraco (11/12/2026); sem a chave, ou se o Groq falhar,
o Whisper pequeno roda no processador limitado (voz/tempos.py).

Documentação lida em 11/12/2026 (console.groq.com/docs/speech-to-text): POST /openai/v1/audio/transcriptions, em
multipart; response_format=verbose_json com timestamp_granularities[]=word devolve "words": [{"word", "start", "end"}];
até 25 MB por arquivo no plano grátis.
"""
from __future__ import annotations

import time
from pathlib import Path

URL = "https://api.groq.com/openai/v1/audio/transcriptions"
MODELO = "whisper-large-v3-turbo"
LIMITE = 25 * 2**20  # 32 kbps: cerca de 100 minutos de narração cabem num pedido


def chave() -> str:
    from ..config import cfg
    return str(cfg().get("groq_chave") or "").strip()


def _erro(r) -> str:
    try:
        msg = str(((r.json() or {}).get("error") or {}).get("message") or "")[:200]
    except (ValueError, AttributeError):  # corpo que não é JSON, ou JSON fora do formato de erro
        msg = r.text[:200]
    if r.status_code == 401:
        return "GROQ_CHAVE: o Groq recusou a chave. Confira a chave do Groq em Conexões."
    if r.status_code == 429:
        return f"GROQ_LIMITE: o limite grátis do Groq acabou por agora ({msg})."
    return f"GROQ_{r.status_code}: {msg or 'o Groq não transcreveu'}"


def transcrever(wav, destino, idioma: str = "pt") -> list[dict]:
    """[{"t", "ini", "fim"}] como o Whisper da placa; grava `destino` no mesmo formato. Falha = RuntimeError com o motivo."""
    import requests
    from ..util import gravar_json, log, run_ffmpeg, sem_chaves
    mp3 = Path(destino).with_suffix(".groq.mp3")
    run_ffmpeg(["-i", str(wav), "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", str(mp3)])  # só áudio, leve: 10 min = 2,4 MB
    if mp3.stat().st_size > LIMITE:
        raise RuntimeError(f"GROQ_GRANDE: a narração comprimida tem {mp3.stat().st_size / 2**20:.0f} MB e o Groq aceita 25 MB.")
    dados = {"model": MODELO, "response_format": "verbose_json", "timestamp_granularities[]": "word", "temperature": "0"}
    if idioma and idioma != "auto":
        dados["language"] = idioma.split("-")[0].lower()
    t0 = time.time()
    try:
        with open(mp3, "rb") as f:
            r = requests.post(URL, headers={"Authorization": f"Bearer {chave()}"}, data=dados,
                              files={"file": (mp3.name, f, "audio/mpeg")}, timeout=600)
    except requests.RequestException as e:
        raise RuntimeError(sem_chaves(f"GROQ_FORA: o Groq não respondeu ({type(e).__name__}: {str(e)[:120]})")) from e
    finally:
        mp3.unlink(missing_ok=True)
    if r.status_code != 200:
        raise RuntimeError(_erro(r))
    resposta = r.json() or {}
    palavras = [{"t": str(w["word"]).strip(), "ini": round(float(w["start"]), 3),
                 "fim": round(max(float(w["end"]), float(w["start"]) + 0.05), 3)}
                for w in resposta.get("words") or [] if str(w.get("word") or "").strip()]
    gravar_json(destino, {"palavras": palavras, "idioma": resposta.get("language") or idioma,
                          "gpu": f"Groq ({MODELO}, pela internet)", "vram_pico_mb": 0})
    log(f"  Groq: {len(palavras)} palavras em {time.time() - t0:.0f} s")
    return palavras
