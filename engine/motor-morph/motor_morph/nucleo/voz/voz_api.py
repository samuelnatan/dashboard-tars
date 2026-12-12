# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Tela Vozes, "Voz por API": narra o texto colado no Gemini ou no Google, sem a placa de vídeo. O pedido volta na hora
com um id; a narração roda numa thread e a tela pergunta a situação. Os áudios ficam em vozes/por_api/<id>/narracao.wav.
Núcleo: a rota (estudios/voz/rotas_voz.py) só recebe e devolve."""
from __future__ import annotations

import secrets
import threading
import time
from pathlib import Path

NARRACOES: dict[str, dict] = {}  # narrações por API desde que o servidor abriu (a tela pergunta a situação)


def pasta(tid: str) -> Path:
    from ..util import RAIZ
    return RAIZ / "vozes" / "por_api" / tid


def situacao(tid: str) -> dict | None:
    return NARRACOES.get(tid)


def _narrar(tid: str, provedor: str, voz: dict, texto: str, idioma: str) -> None:
    from ..util import duracao_midia, sem_chaves
    from . import gemini, narracao
    t, t0, destino = NARRACOES[tid], time.time(), pasta(tid) / "narracao.wav"
    destino.parent.mkdir(parents=True, exist_ok=True)
    gerar, limite = (((lambda x, d: gemini.falar(x, d, voz["id"], idioma)), gemini.LIMITE) if provedor == "gemini_tts"
                     else ((lambda x, d: narracao.google_gerar(x, d, voz)), narracao.GOOGLE_LIMITE))
    try:
        narracao.narrar_em_partes(texto, destino, gerar, limite, voz=repr((provedor, voz["id"])))
        t.update(situacao="pronto", duracao_s=round(duracao_midia(destino) or 0, 1), segundos=round(time.time() - t0))
    except Exception as e:  # noqa: BLE001  chave, cota, rede: a tela mostra o motivo
        t.update(situacao="falhou", erro=sem_chaves(str(e).split(": ", 1)[-1])[:300])


def pedir(d: dict) -> dict:
    """Confere o pedido (provedor, voz da lista, texto, chave) e começa a narrar sem esperar: devolve {"id"}."""
    from . import gemini, narracao
    provedor, voz, texto = d.get("provedor"), dict(d.get("voz") or {}), str(d.get("texto") or "").strip()
    if provedor not in ("gemini_tts", "google_tts"):
        raise ValueError("Escolha o Gemini ou o Google.")
    if not (voz.get("id") in gemini.VOZES if provedor == "gemini_tts" else narracao.GOOGLE_VOZ.fullmatch(str(voz.get("id") or ""))):
        raise ValueError("Escolha uma voz da lista.")
    if not texto or len(texto) > 50_000:
        raise ValueError("Cole o texto que a voz vai falar (até 50.000 caracteres).")
    if motivo := (gemini.liberada() if provedor == "gemini_tts" else narracao.google_liberada()):
        raise ValueError(motivo.split(": ", 1)[-1])
    tid = time.strftime("%Y%m%d-%H%M%S-") + secrets.token_hex(3)
    NARRACOES[tid] = {"situacao": "gerando", "provedor": provedor, "voz": str(voz.get("nome") or voz["id"])[:80], "caracteres": len(texto)}
    threading.Thread(target=_narrar, args=(tid, provedor, {"id": voz["id"], "nome": str(voz.get("nome") or "")[:80]}, texto,
                                           str(d.get("idioma") or "pt")[:8]), daemon=True).start()
    return {"id": tid}
