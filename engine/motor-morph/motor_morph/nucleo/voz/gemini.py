# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Gemini pela chave grátis do Google AI Studio (aistudio.google.com/apikey), no modo PC fraco: a voz
(gemini-3.8-flash-tts) e os tempos da legenda (gemini-transcribe-1, com o tempo de cada palavra). No plano grátis o
Google usa o texto e o áudio enviados para melhorar os produtos dele: a tela avisa antes de a chave ser usada.

Documentação lida em 11/12/2026 (aistudio.google.com/docs/transcribe, /docs/speech-generation, /docs/rate-limits e a
referência da Interactions API): POST /v1beta/interactions com "model", "input" e "generation_config"; a resposta traz
steps[] → content[]. Transcrição: modo "verbatim" com timestamp_granularities ["word"] devolve anotações "word_info"
com start_offset/end_offset ("0.100s"); áudio em base64 até 100 MB; grátis: 30 pedidos por minuto e 300 por dia.
Voz: WAV de 24 kHz, mono, 16 bits, em base64; o Google não publica o limite de texto por pedido nem a cota grátis.
"""
from __future__ import annotations

import base64
import time
from pathlib import Path

URL = "https://generativelanguage.googleapis.com/v1beta/"
TRANSCRICAO = "gemini-transcribe-1"
FALA = "gemini-3.8-flash-tts"
LIMITE = 3000  # caracteres por pedido de voz, em parágrafos inteiros: o teto não é publicado e pedido menor falha sozinho
VOZES = ("Achernar", "Achird", "Algenib", "Algieba", "Alnilam", "Aoede", "Autonoe", "Callirrhoe", "Charon", "Despina",
         "Enceladus", "Erinome", "Fenrir", "Gacrux", "Iapetus", "Kore", "Laomedeia", "Leda", "Orus", "Puck",
         "Pulcherrima", "Rasalgethi", "Sadachbia", "Sadaltager", "Schedar", "Sulafat", "Umbriel", "Vindemiatrix",
         "Zephyr", "Zubenelgenubi")  # as 30 vozes prontas da página; falam os idiomas pelo texto


def chave() -> str:
    from ..config import cfg
    return str(cfg().get("gemini_chave") or "").strip()


def liberada() -> str | None:
    """None se o Gemini pode atender; senão o motivo, que vira pendência visível (nunca outra voz calada)."""
    if not chave():
        return ("GEMINI_SEM_CHAVE: a voz do Gemini usa a chave grátis do Google AI Studio (aistudio.google.com/apikey). "
                "Ponha a chave em Conexões ou escolha outra voz.")
    return None


def _erro(r) -> str:
    try:
        d = r.json()
    except ValueError:
        d = {}
    d = d[0] if isinstance(d, list) and d else d  # medido ao vivo em 11/12: o Google manda o erro dentro de uma lista
    e = (d.get("error") if isinstance(d, dict) else None) or {}
    msg = str(e.get("message") or r.text or "")[:200]
    motivos = {str(x.get("reason")) for x in e.get("details") or [] if isinstance(x, dict)}
    if "API_KEY_INVALID" in motivos or r.status_code == 401 or "API key not valid" in msg:
        return "GEMINI_CHAVE: o Google recusou a chave do Gemini. Confira a chave em Conexões."
    if r.status_code == 402:  # medido ao vivo em 11/12: chave aceita, de um projeto com faturamento pré-pago sem crédito
        return ("GEMINI_CREDITO: o Google aceitou a chave, mas diz que o crédito pré-pago do projeto dela acabou. Ponha "
                "crédito no projeto em ai.studio/projects ou crie a chave num projeto sem faturamento (plano grátis).")
    if r.status_code == 429 or "RESOURCE_EXHAUSTED" in str(e.get("status")):
        return (f"GEMINI_COTA: o limite grátis do Gemini acabou por agora; a cota do dia volta à meia-noite do horário do "
                f"Pacífico (5 h da manhã em Brasília) ({msg[:120]}).")
    return f"GEMINI_{r.status_code}: {msg or 'o Gemini não atendeu'}"


def _pedir(corpo: dict, prazo: float = 900) -> list[dict]:
    """Manda o pedido e devolve o conteúdo da resposta; se o Google responder "em andamento", pergunta de novo até ficar
    pronto (a referência não diz se o pedido simples espera o fim)."""
    import requests
    from ..util import sem_chaves
    cab, t0 = {"x-goog-api-key": chave()}, time.time()
    try:
        r = requests.post(URL + "interactions", json=corpo, headers=cab, timeout=prazo)
        while r.status_code == 200 and (r.json() or {}).get("status") == "in_progress" and time.time() - t0 < prazo:
            time.sleep(3)
            iid = str(r.json().get("id") or "")
            r = requests.get(URL + (iid if iid.startswith("interactions/") else f"interactions/{iid}"), headers=cab, timeout=60)
    except requests.RequestException as e:
        raise RuntimeError(sem_chaves(f"GEMINI_FORA: o Gemini não respondeu ({type(e).__name__}: {str(e)[:120]})")) from e
    if r.status_code != 200:
        raise RuntimeError(_erro(r))
    d = r.json() or {}
    if d.get("status") not in (None, "completed"):
        raise RuntimeError(f"GEMINI_{str(d.get('status')).upper()}: o Gemini não terminou ({str(d.get('errors'))[:160]}).")
    return [c for s in d.get("steps") or [] if s.get("type") == "model_output" for c in s.get("content") or []]


def _segundos(v) -> float:
    return float(str(v).rstrip("s"))  # "0.100s"


def _idioma(idioma: str) -> list[str]:
    """Código BCP-47 para a transcrição: português é o do Brasil; código curto de outro idioma fica com a detecção."""
    if not idioma or idioma == "auto":
        return []
    return ["pt-BR"] if idioma.lower() == "pt" else [idioma] if "-" in idioma else []


def transcrever(wav, destino, idioma: str = "pt") -> list[dict]:
    """[{"t", "ini", "fim"}] como o Whisper da placa; grava `destino` no mesmo formato. Falha = RuntimeError com o motivo."""
    from ..util import gravar_json, log, run_ffmpeg
    mp3 = Path(destino).with_suffix(".gemini.mp3")
    run_ffmpeg(["-i", str(wav), "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", str(mp3)])  # só áudio, leve: 10 min = 2,4 MB
    try:
        dados = base64.b64encode(mp3.read_bytes()).decode()
    finally:
        mp3.unlink(missing_ok=True)
    tc: dict = {"mode": {"type": "verbatim", "timestamp_granularities": ["word"]}}
    if codigos := _idioma(idioma):
        tc["language_codes"] = codigos
    t0 = time.time()
    conteudo = _pedir({"model": TRANSCRICAO, "input": [{"type": "audio", "data": dados, "mime_type": "audio/mp3"}],
                       "generation_config": {"transcription_config": tc}})
    palavras = []
    for a in (a for c in conteudo for a in c.get("annotations") or []):
        if a.get("type") == "word_info" and str(a.get("text") or "").strip() and a.get("start_offset") is not None:
            ini = _segundos(a["start_offset"])
            fim = _segundos(a.get("end_offset") or a["start_offset"])
            palavras.append({"t": str(a["text"]).strip(), "ini": round(ini, 3), "fim": round(max(fim, ini + 0.05), 3)})
    gravar_json(destino, {"palavras": palavras, "idioma": idioma, "gpu": f"Gemini ({TRANSCRICAO}, pela internet)",
                          "vram_pico_mb": 0})
    log(f"  Gemini: {len(palavras)} palavras em {time.time() - t0:.0f} s")
    return palavras


def falar(texto: str, destino, voz: str, idioma: str = "pt") -> dict:
    """Narra `texto` com uma das VOZES e grava `destino` em WAV de 16 bits. Falha = RuntimeError com o motivo."""
    from ..util import log, run_ffmpeg
    if motivo := liberada():
        raise RuntimeError(motivo)
    if voz not in VOZES:
        raise RuntimeError("GEMINI_SEM_VOZ: escolha uma voz do Gemini na etapa Voz do projeto.")
    item: dict = {"type": "text", "text": texto}
    if (idioma or "pt").lower().startswith("pt"):  # o modelo detecta o idioma; o sotaque do Brasil vai pedido
        item["annotations"] = [{"type": "speech_metadata", "style": "narração clara e natural, em português do Brasil"}]
    t0 = time.time()
    conteudo = _pedir({"model": FALA, "input": [{"type": "user_input", "content": [item]}],
                       "response_format": {"type": "audio"}, "generation_config": {"speech_config": [{"voice": voz}]}})
    audio = base64.b64decode(next((c.get("data") or "" for c in conteudo if c.get("type") == "audio"), ""))  # um WAV inteiro
    if not audio:
        raise RuntimeError("GEMINI_VAZIO: o Gemini respondeu sem áudio. Tente narrar de novo ou escolha outra voz.")
    bruto = Path(destino).with_suffix(".gemini.wav")
    bruto.write_bytes(audio)
    run_ffmpeg(["-i", str(bruto), "-c:a", "pcm_s16le", str(destino)])  # só garante WAV 16 bits
    seg = round(time.time() - t0, 1)
    log(f"  Gemini ({voz}): {len(texto)} caracteres em {seg} s")
    return {"provedor": "gemini_tts", "voz_id": voz, "voz_nome": voz, "geracao_s": seg}
