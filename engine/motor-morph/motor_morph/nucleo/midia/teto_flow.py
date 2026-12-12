# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Teto de banco vira Flow (decisão de 01/12): a cena que passaria do teto dos bancos grátis, ou ficou com imagem pequena
demais, vai à fila do Flow, SÓ quando a extensão está conectada. Ritmo e pausa por verificação continuam sendo os da fila.
Ainda não conferido no Flow de verdade: a regra está testada só com a fila fingida."""
from __future__ import annotations

import threading

from ..config import cfg
from . import geracao

LIMITE_PADRAO = 5  # imagens extras por bloco (mídia); o Flow já acusou atividade incomum com 63 seguidas
_TRAVA = threading.Lock()
_USO: dict = {"reservadas": set(), "negadas": 0, "trocadas": 0, "falhas": 0, "parou": False}


def zerar() -> None:
    with _TRAVA:
        _USO.update(reservadas=set(), negadas=0, trocadas=0, falhas=0, parou=False)


def limite() -> int:
    """cfg 'flow_teto_por_video' (0 desliga); valor que não é número inteiro volta ao padrão."""
    v = cfg().get("flow_teto_por_video")
    return v if isinstance(v, int) and not isinstance(v, bool) and v >= 0 else LIMITE_PADRAO


def pronto() -> bool:
    c = cfg()
    return bool(limite() > 0 and (c.get("imagem_ia") or "auto") == "auto" and c.get("navegador_aceite") and not c.get("navegador_pausado")
                and not _USO["parou"] and not geracao.FLOW_PAROU[0] and geracao.extensao_viva())


def reservar(n: int) -> bool:
    """A cena n usa uma das vagas do Flow desta mídia? A mesma cena não gasta vaga duas vezes."""
    if not pronto():
        return False
    with _TRAVA:
        if n in _USO["reservadas"]:
            return True
        if len(_USO["reservadas"]) >= limite():
            _USO["negadas"] += 1
            return False
        _USO["reservadas"].add(n)
        return True


def conferir(n: int, info: dict) -> None:
    """Pediu ao Flow e a imagem veio de outro gerador: o Flow não atendeu, o resto da mídia segue como hoje."""
    if n in _USO["reservadas"] and info.get("provedor") != "externo":
        _USO["parou"] = True


def _com_pessoa(r: dict) -> bool:
    pr = " ".join(map(str, (r.get("juiz") or {}).get("problemas") or [])).lower()
    return bool((r.get("qc") or {}).get("rostos") or "rosto" in pr or "pessoa" in pr)


def trocar_pequenas(cenas: list[dict], resultados: dict, trocar: list[int], p, estilo: str, gerar, pode) -> int:
    """Foto de banco pequena demais (só estoque, sem lugar, pessoa nem rosto) vira imagem do Flow. `gerar(cena, pasta)` faz
    a imagem (só Flow, uma tentativa); `pode(cena)` diz se o canal e a fatia de imagem gerada deixam. Devolve quantas trocou."""
    por_n = {c["n"]: c for c in cenas}
    for n in trocar:
        r, c = resultados.get(n) or {}, por_n.get(n) or {}
        if r.get("tipo") != "estoque" or c.get("lugar") or c.get("pessoa") or _com_pessoa(r):
            continue
        if not pode(c) or not reservar(n):  # só gasta vaga quem de fato vai ao Flow
            continue
        pasta = (p.pasta / r["arquivo"]).parent
        try:
            info, juiz = gerar({**c, "teto_flow": True, "reserva": True, "so_flow": True,
                                "prompt_ia": c.get("prompt_ia") or c["descricao"]}, pasta)
        except Exception as e:
            with _TRAVA:
                _USO["falhas"] += 1
            r["trocar"] = f"{r.get('trocar', '')} (o Flow não trocou: {str(e)[:100]})"
            continue
        r.update(antes_do_flow=r.get("fonte"), tipo="ia", meio="foto", arquivo=str((pasta / "midia.jpg").relative_to(p.pasta)),
                 fonte=info, juiz=juiz, estilo_ia=estilo)
        r.pop("trocar", None), r.pop("dhash", None), r.pop("origem", None)  # eram da foto de banco que saiu
        with _TRAVA:
            _USO["trocadas"] += 1
    return _USO["trocadas"]


def avisar(p) -> None:
    u = _USO
    if not u["reservadas"] and not u["negadas"]:
        return
    p.aviso("TETO_VIRA_FLOW", f"{len(u['reservadas'])} cena(s) acima do teto dos bancos grátis foram pedidas ao Flow (limite de "
            f"{limite()} por bloco; {u['negadas']} ficaram na reserva de sempre; {u['trocadas']} imagem(ns) pequena(s) trocada(s)). "
            "Ainda não conferido no Flow de verdade.")
