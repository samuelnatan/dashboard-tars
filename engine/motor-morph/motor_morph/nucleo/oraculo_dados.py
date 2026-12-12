# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Dados do Oráculo em disco: canais, anexos e o cofre antigo saem do navegador e moram em
DADOS/oraculo_dados, fora do git e dos pacotes. Cada registro é guardado como a tela mandou (o formato é o do Oráculo:
oraculo/web/model.js). O servidor só cuida de três coisas: nome de arquivo seguro, revisão (duas telas abertas não se
atropelam) e nunca sobrescrever ao trazer os dados do navegador.

Os logins vão dentro do registro do canal, em texto aberto: é uma anotação organizada, sem trava.
"""
from __future__ import annotations

import os
import re
import threading
from pathlib import Path

from .util import RAIZ, gravar_json, ler_json

PASTA = RAIZ / "oraculo_dados"  # "oraculo" já é a pasta do programa antigo: os dados têm nome próprio
AREAS = {"channels": "canais", "credentials": "cofre"}  # os nomes das áreas são os do Oráculo (oraculo/web/storage.js)
CONFLITO = "Outra aba alterou esses dados. Recarregue a página antes de repetir a ação."
IMAGENS = {"png", "jpg", "jpeg", "gif", "webp", "bmp", "avif"}
TETO_ANEXO = 15 * 2**20
_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}")
_TRAVA = threading.Lock()


def _id(valor) -> str:
    v = str(valor or "")
    if not _ID.fullmatch(v):  # o id vira nome de arquivo: nada de barra, ponto ou vazio
        raise ValueError("Identificador inválido.")
    return v


def _arq(area: str, ident) -> Path:
    if area not in AREAS:
        raise ValueError("Área de dados inválida.")
    return PASTA / AREAS[area] / f"{_id(ident)}.json"


def _ordem(c: dict):  # a mesma ordem da carteira do Oráculo: mais antigo primeiro, com notas antes, depois o nome
    return (c.get("createdAt") or 0, 0 if c.get("notes") else 1, str(c.get("name") or "").casefold())


def canais() -> list[dict]:
    pasta = PASTA / "canais"
    lidos = [ler_json(a) for a in sorted(pasta.glob("*.json"))] if pasta.is_dir() else []
    return sorted((c for c in lidos if isinstance(c, dict) and c.get("id")), key=_ordem)


def registro(area: str, ident) -> dict | None:
    d = ler_json(_arq(area, ident))
    return d if isinstance(d, dict) else None


def gravar(area: str, reg) -> dict:
    """Só grava quem leu a versão mais nova (campo revision); o que volta já tem a revisão seguinte."""
    if not isinstance(reg, dict):
        raise ValueError("Registro inválido.")
    arq = _arq(area, reg.get("id"))
    with _TRAVA:
        atual = registro(area, reg["id"])
        if (atual or {}).get("revision") != reg.get("revision"):
            raise ValueError(CONFLITO)
        novo = {**reg, "revision": (reg.get("revision") or 0) + 1}
        gravar_json(arq, novo)
    return novo


def adicionar(lista) -> list[dict]:
    """Soma canais novos (Importar canais). Recusa quem já existe, para nunca sobrescrever."""
    novos = [{**c, "revision": 1} for c in (lista or []) if isinstance(c, dict)]
    with _TRAVA:
        vistos = set()
        for c in novos:
            if _arq("channels", c.get("id")).exists():
                raise ValueError(f'O canal "{c.get("name")}" já está no Oráculo.')
            if c["id"] in vistos:  # dois canais com o mesmo id no arquivo: o segundo gravaria por cima do primeiro
                raise ValueError(f'O canal "{c.get("name")}" aparece duas vezes no arquivo.')
            vistos.add(c["id"])
        for c in novos:
            gravar_json(_arq("channels", c["id"]), c)
    return novos


def apagar_canal(ident) -> dict:
    """O canal, os anexos e o cofre antigo dele vão para a Lixeira do Windows: dá para recuperar."""
    from .servidor.rotas_pastas import lixeira
    cid = _id(ident)
    with _TRAVA:
        if not (PASTA / "canais" / f"{cid}.json").is_file():
            raise ValueError("Canal não encontrado.")
        # o canal vai por último: se a Lixeira recusar um anexo aberto, o canal continua na tela e dá para repetir
        for alvo in (PASTA / "anexos" / cid, PASTA / "cofre" / f"{cid}.json", PASTA / "canais" / f"{cid}.json"):
            if alvo.exists():
                lixeira(alvo)
    return {"ok": True}


def anexos(canal) -> list[dict]:
    return ler_json(PASTA / "anexos" / _id(canal) / "indice.json", []) or []


def gravar_anexo(meta, conteudo: bytes) -> dict:
    if not isinstance(meta, dict):
        raise ValueError("Anexo inválido.")
    canal, aid = _id(meta.get("channelId")), _id(meta.get("id"))
    if not 0 < len(conteudo) <= TETO_ANEXO:
        raise ValueError("Arquivo vazio ou maior que 15 MB.")
    nome = str(meta.get("name") or "arquivo")[:200]
    ext = nome.rsplit(".", 1)[-1].lower() if "." in nome else ""
    # só imagem comum é entregue como imagem; o resto vira .bin, que o navegador baixa em vez de abrir
    # (um HTML ou SVG importado de um vault não pode rodar dentro da página do MOTOR MORPH)
    arquivo = f"{aid}.{ext if ext in IMAGENS else 'bin'}"
    item = {"id": aid, "channelId": canal, "path": str(meta.get("path") or nome)[:500], "name": nome,
            "mime": str(meta.get("mime") or "")[:100], "bytes": len(conteudo), "createdAt": meta.get("createdAt"), "arquivo": arquivo}
    with _TRAVA:
        if not (PASTA / "canais" / f"{canal}.json").is_file():  # envio atrasado não recria a pasta de um canal apagado
            raise ValueError("Canal não encontrado.")
        pasta = PASTA / "anexos" / canal
        pasta.mkdir(parents=True, exist_ok=True)
        provisorio = pasta / f"{arquivo}.tmp"  # grava ao lado e troca: PC que cai no meio não deixa print pela metade
        provisorio.write_bytes(conteudo)
        os.replace(provisorio, pasta / arquivo)
        gravar_json(pasta / "indice.json", [a for a in anexos(canal) if a.get("id") != aid] + [item])
    return item


def arquivo_anexo(canal, aid) -> tuple[Path, str] | None:
    """(pasta, nome do arquivo) de um anexo conhecido; None se o índice não o tem."""
    aid = _id(aid)
    item = next((a for a in anexos(canal) if a.get("id") == aid), None)
    return (PASTA / "anexos" / _id(canal), item["arquivo"]) if item else None


def trazer(lista_canais, cofres) -> dict:
    """Traz o que estava no navegador (Oráculo antigo). Nunca sobrescreve: o que já está aqui fica como está."""
    trazidos, ja = [], []
    with _TRAVA:
        for c in lista_canais or []:
            if not isinstance(c, dict):
                continue
            arq = _arq("channels", c.get("id"))
            nome = str(c.get("name") or c["id"])
            if arq.exists():
                ja.append(nome)
                continue
            gravar_json(arq, {**c, "revision": c.get("revision") or 1})
            trazidos.append(nome)
        for k in cofres or []:
            if isinstance(k, dict) and not _arq("credentials", k.get("id")).exists():
                gravar_json(_arq("credentials", k["id"]), {**k, "revision": k.get("revision") or 1})
    return {"trazidos": trazidos, "ja_tinha": ja}
