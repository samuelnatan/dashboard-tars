# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Geração de IA (tela própria): o que a extensão entregou de cada site, com a imagem, o prompt e a
pasta de destino, e as opções de cada site guardadas no MOTOR MORPH (a extensão as lê junto com os pedidos).
Índice em cache/geracao_ia/produzidos.jsonl, cópias das imagens ao lado. Registrar nunca pode derrubar uma entrega."""
from __future__ import annotations

import json
import os
import re
import threading
import time
from pathlib import Path

from ..util import PROGRAMA, RAIZ

PASTA = RAIZ / "cache" / "geracao_ia"
INDICE = PASTA / "produzidos.jsonl"
OPCOES = PASTA / "opcoes.json"
SITES_JSON = PROGRAMA / "extensao" / "sites.json"  # gerado de extensao/adapters.js por ferramentas/sites_extensao.mjs
_MANTER, _MAX_COPIA = 150, 8 * 2**20  # imagem maior fica sem cópia (a tela mostra o caminho)
_VIDEO = (".mp4", ".webm")
_TRAVA = threading.Lock()


def _gravar_atomico(destino: Path, texto: str) -> None:
    tmp = destino.with_name(destino.name + ".tmp")
    tmp.write_text(texto, encoding="utf-8")
    os.replace(tmp, destino)


def _linhas() -> list[dict]:
    try:
        texto = INDICE.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []
    out = []
    for l in texto.splitlines():
        try:
            d = json.loads(l)
        except ValueError:
            continue  # linha estragada
        if isinstance(d, dict) and re.fullmatch(r"[0-9a-f]{16}", str(d.get("id"))):
            out.append(d)
    return out


def registrar(*, site: str, prompt: str, destino: str, caminho: str, corpo: bytes, ext: str, projeto: str = "", faltou: str = "") -> None:
    try:
        from ..util import sha
        agora = time.time()
        pid = sha(f"{site}|{prompt}|{caminho}|{agora}|{len(corpo)}")[:16]
        video = ext in _VIDEO
        copia = "" if video or len(corpo) > _MAX_COPIA else pid + ext
        linha = {"id": pid, "quando": agora, "site": str(site)[:20], "prompt": str(prompt)[:4000], "destino": str(destino)[:300],
                 "caminho": str(caminho or "")[:500], "projeto": str(projeto)[:120], "tipo": "video" if video else "imagem",
                 "copia": copia, "faltou": str(faltou)[:120]}
        with _TRAVA:
            PASTA.mkdir(parents=True, exist_ok=True)
            if copia:
                (PASTA / copia).write_bytes(corpo)
            with open(INDICE, "a", encoding="utf-8") as f:
                f.write(json.dumps(linha, ensure_ascii=False) + "\n")
            todas = _linhas()
            if len(todas) > _MANTER:
                for velha in todas[:-_MANTER]:
                    if velha.get("copia"):
                        (PASTA / Path(str(velha["copia"])).name).unlink(missing_ok=True)
                _gravar_atomico(INDICE, "".join(json.dumps(d, ensure_ascii=False) + "\n" for d in todas[-_MANTER:]))
    except (OSError, ValueError, TypeError):
        pass


def ler(limite: int = 200) -> dict:
    todas = _linhas()
    itens = [d | {"tem_copia": bool(d.get("copia")) and (PASTA / Path(str(d["copia"])).name).is_file(),
                  "existe": bool(d.get("caminho")) and Path(str(d["caminho"])).exists()} for d in todas[::-1][:limite]]
    return {"itens": itens, "desde": todas[0]["quando"] if todas else None}


def _achar(id_: str) -> dict:
    if not re.fullmatch(r"[0-9a-f]{16}", str(id_)):
        raise FileNotFoundError(id_)
    for d in _linhas():
        if d["id"] == id_:
            return d
    raise FileNotFoundError(id_)


def _copia_ou_caminho(d: dict, caminho_primeiro: bool = False) -> Path:
    copia = PASTA / Path(str(d.get("copia") or "x")).name
    final = Path(str(d["caminho"])) if d.get("caminho") else None
    for p in ((final, copia) if caminho_primeiro else (copia, final)):
        if p and p.is_file():
            return p
    raise FileNotFoundError(d["id"])


def arquivo(id_: str) -> Path:
    return _copia_ou_caminho(_achar(id_))


def mostrar(id_: str) -> dict:
    """Explorador com o arquivo selecionado: o final se ainda existe, senão a cópia."""
    from . import navegador_pc
    try:
        d = _achar(id_)
        if d.get("caminho") and not Path(str(d["caminho"])).is_file():  # nunca abrir a pasta interna da cópia
            raise FileNotFoundError(id_)
        p = _copia_ou_caminho(d, caminho_primeiro=True)
    except FileNotFoundError:
        raise ValueError("O arquivo não está mais na pasta de destino.") from None
    navegador_pc.mostrar_pasta(p)
    return {"ok": True, "caminho": str(p)}


def sites() -> list[dict]:
    try:
        lista = json.loads(SITES_JSON.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [s for s in lista if isinstance(s, dict) and s.get("id")] if isinstance(lista, list) else []


def opcoes() -> dict:
    try:
        d = json.loads(OPCOES.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        d = {}
    d = d if isinstance(d, dict) else {}
    return {"opcoes": d.get("opcoes") if isinstance(d.get("opcoes"), dict) else {}, "site_pedidos": str(d.get("site_pedidos") or "")}


def gravar_opcoes(dados: dict) -> dict:
    with _TRAVA:  # ler e gravar juntos: dois POSTs seguidos não perdem mudança
        return _gravar_opcoes(dados)


def _gravar_opcoes(dados: dict) -> dict:
    atual, todos = opcoes(), {s["id"]: s for s in sites()}
    if dados.get("site") or dados.get("opcoes"):
        site = todos.get(str(dados.get("site") or ""))
        novas = dados.get("opcoes")
        if not site or not isinstance(novas, dict):
            raise ValueError("Site desconhecido.")
        controles = {c["key"]: {str(o["valor"]): o["valor"] for o in c.get("opcoes") or []} for c in site.get("controles") or []}
        guardar = dict(atual["opcoes"].get(site["id"]) or {})
        rotulos = {c["key"]: c.get("label") or c["key"] for c in site.get("controles") or []}
        for chave, valor in novas.items():
            if chave not in controles:
                raise ValueError(f"O site {site['nome']} não tem essa opção.")
            if valor != "" and str(valor) not in controles[chave]:
                raise ValueError(f"O valor escolhido para \"{rotulos[chave]}\" não existe neste site.")
            guardar[chave] = "" if valor == "" else controles[chave][str(valor)]
        atual["opcoes"][site["id"]] = guardar
    if "site_pedidos" in dados:
        sp = str(dados.get("site_pedidos") or "")
        if sp and (todos.get(sp) or {}).get("modo") != "media":
            raise ValueError("Escolha um site de imagem ou vídeo.")
        atual["site_pedidos"] = sp
    PASTA.mkdir(parents=True, exist_ok=True)
    _gravar_atomico(OPCOES, json.dumps(atual, ensure_ascii=False))
    return atual


def tela() -> dict:
    return {"sites": sites(), **opcoes(), "produzidos": (p := ler())["itens"], "desde": p["desde"]}
