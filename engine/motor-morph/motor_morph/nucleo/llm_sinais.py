# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""O que o erro e a saída das IAs dizem (auditoria 11/12): falta de cota lida no começo e no fim do erro, fora do texto
da resposta; o motivo em português para a tela; o limite de silêncio da IA de linha de comando. Os nomes continuam
valendo em llm (llm.trecho_de_cota, llm.motivo...)."""
from __future__ import annotations

import re
import subprocess

# mensagens de limite do Claude Code, do Codex e das APIs (todas em inglês); saldo e RESOURCE_EXHAUSTED também são cota
PADRAO_COTA = re.compile(r"\b429\b|rate.?limit|(usage|session|weekly) limit|limit reached|hit your ([\w\-]+ )?limit|quota|too many requests|"
                   r"limit resets|retryAfterMs|credit balance|resource_exhausted|insufficient[_ ](quota|credits?|balance)", re.I)


def trecho_de_cota(t) -> str:
    """O trecho do erro que diz "sem cota" ("" = não é cota). Olha o começo e o fim: o limite de uso pode vir no começo de
    um JSON longo e escapar do corte nos últimos 600 caracteres."""
    t = str(t or "")
    t = t if len(t) <= 8000 else t[:4000] + "\n" + t[-4000:]
    m = PADRAO_COTA.search(t)
    return t[max(0, m.start() - 150):m.end() + 150].strip() if m else ""


def motivo(e) -> str:
    """O erro da IA em português para a tela (as mensagens dos programas vêm em inglês)."""
    from .llm import ErroCota
    t = str(e)
    if isinstance(e, ErroCota) or PADRAO_COTA.search(t):  # o ErroCota leva só o fim da mensagem: a palavra da cota pode ter ficado de fora
        volta = re.search(r"resets? (?:at |in )?(\d+h(?:\d+m)?|[0-9:]+\s*[ap]m|[0-9]{1,2}:[0-9]{2})", t, re.I)  # "in 30h25m47s": Antigravity
        return "a cota de uso da IA acabou" + (f" (volta {'em' if 'h' in volta.group(1) else 'às'} {volta.group(1)})" if volta else "")
    return "a IA não respondeu"


def motivo_do_prazo(e: subprocess.TimeoutExpired, timeout) -> str:
    """O motivo certo do encerramento: o prazo da etapa ou o vigia de silêncio (11/12: dizia "1200s" quando a IA ficou
    10 min calada)."""
    return f"tempo esgotado ({timeout}s)" if timeout and e.timeout >= timeout else f"{e.timeout / 60:.0f} min sem resposta"


_FALA = re.compile(r'^\{\s*"type"\s*:\s*"(assistant|user|stream_event)"')


def sem_linhas_da_resposta(saida: str) -> str:
    """A saída do Claude (stream-json) sem as linhas da resposta: o roteiro que fala em "quota" ou "429" não vira falta de
    cota (auditoria 11/12)."""
    return "\n".join(x for x in str(saida or "").splitlines() if not _FALA.match(x))[-4000:]


def silencio_maximo_s() -> int:
    """Segundos sem nenhuma linha da IA de linha de comando que contam como travada (config ia_silencio_s; 10 min, para
    não matar raciocínio longo). O prazo da etapa continua valendo como teto."""
    from .config import cfg
    return int(cfg().get("ia_silencio_s") or 600)
