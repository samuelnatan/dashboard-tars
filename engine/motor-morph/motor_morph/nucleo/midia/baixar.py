# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Download da mídia escolhida com relógio total, teto de tamanho e mais 2 tentativas curtas na falha passageira
(auditoria 11/12). O nome continua valendo em etapa (etapa.baixar_arquivo)."""
from __future__ import annotations

import time

import requests

from . import bancos, julgamento

BAIXAR_PRAZO_S, BAIXAR_TETO = 600, 1 << 30  # foto ou vídeo escolhido: 10 min e 1 GB no máximo (auditoria 11/12)
ESPERAS_BAIXAR_S = (2, 6)


def baixar_arquivo(url: str, destino) -> None:
    tmp = destino.with_suffix(destino.suffix + ".parcial")
    try:
        if "wikimedia.org" in url:  # no ritmo do banco (2 por vez, Retry-After); a foto escolhida cabe na memória
            r = bancos.pedir_imagem(url, 120)
            r.raise_for_status()
            tmp.write_bytes(r.content)
        else:
            for espera in (*ESPERAS_BAIXAR_S, None):  # falha passageira (rede, 5xx, 429): mais 2 tentativas curtas (11/12)
                try:
                    with requests.get(url, headers=julgamento.UA, timeout=120, stream=True) as r:
                        r.raise_for_status()
                        with open(tmp, "wb") as f:
                            bancos.ler_com_prazo(r, BAIXAR_PRAZO_S, BAIXAR_TETO, f)
                    break
                except (requests.ConnectionError, requests.Timeout, requests.HTTPError, requests.exceptions.ChunkedEncodingError) as e:
                    resp = getattr(e, "response", None)
                    cod = getattr(resp, "status_code", None)
                    if espera is None or (isinstance(e, requests.HTTPError) and cod != 429 and (cod or 0) < 500):
                        raise  # 403, 404: repetir não adianta
                    ra = str((getattr(resp, "headers", None) or {}).get("Retry-After") or "")
                    tmp.unlink(missing_ok=True)
                    time.sleep(min(30, int(ra)) if cod == 429 and ra.isdigit() else espera)
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise
    tmp.replace(destino)
