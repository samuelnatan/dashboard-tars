# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Estimativa de créditos e tokens por regra de três.

Medições do usuário (biblioteca/creditos.json): "gerei 5 s de vídeo no Flow e gastou 20 créditos" → 4 créditos por
segundo. Medição automática: o custo de texto da IA (roteiro, direção, juiz) de cada projeto já feito, por minuto de
vídeo. A estimativa multiplica cada taxa pelo que o projeto vai precisar, a partir da mistura escolhida.
"""
from __future__ import annotations

import glob
import json
import time
from pathlib import Path

from ...nucleo.util import RAIZ, gravar_json, ler_json

ARQ = RAIZ / "biblioteca" / "creditos.json"
RECURSOS = {  # id: (nome, unidade da quantidade)
    "flow_video": ("Vídeo no Google Flow", "segundos"),
    "flow_imagem": ("Imagem no Google Flow", "imagens"),
    "gpt_imagem": ("Imagem no ChatGPT", "imagens"),
    "openai_imagem": ("Imagem pela API da OpenAI", "imagens"),
    "motion": ("Motion gerado no MOTOR MORPH", "segundos"),
    "texto_ia": ("Texto da IA (roteiro, direção, juiz)", "minutos de vídeo"),
}


def medicoes() -> list[dict]:
    return ler_json(ARQ, []) or []


def registrar(recurso: str, quantidade: float, custo: float, unidade: str, obs: str = "") -> dict:
    if recurso not in RECURSOS:
        raise ValueError("Recurso desconhecido.")
    quantidade, custo = float(quantidade), float(custo)
    if quantidade <= 0 or custo < 0:
        raise ValueError("Use uma quantidade maior que zero e um custo positivo.")
    lista = medicoes()
    lista.append({"recurso": recurso, "quantidade": quantidade, "custo": custo, "unidade": str(unidade or "créditos")[:30],
                  "obs": str(obs or "")[:200], "quando": time.strftime("%Y-%m-%d %H:%M")})
    gravar_json(ARQ, lista[-200:])
    return {"ok": True, "taxas": taxas()}


def _texto_ia_automatico() -> dict | None:
    """Custo de referência (US$) e tokens de texto da IA por minuto de vídeo, dos projetos já narrados."""
    usd = tok = minutos = 0.0
    quebrados = []  # auditoria do amigo (15/11): um projeto.json velho estragado derrubava a estimativa inteira
    for f in glob.glob(str(RAIZ / "projetos" / "*" / "projeto.json")):
        try:
            m = json.loads(Path(f).read_text(encoding="utf-8"))
            voz = ler_json(Path(f).parent / "audio" / "voz.json", {}) or {}
            custos = [c for c in (m.get("custos") or []) if isinstance(c, dict)]
            dur = float(voz.get("duracao") or 0)
        except (OSError, ValueError, TypeError, AttributeError):
            quebrados.append(Path(f).parent.name)
            continue
        if not dur or not custos:
            continue
        minutos += dur / 60
        for c in custos:
            usd += c.get("custo_referencia_usd") or 0
            t = c.get("tokens") or 0
            tok += t.get("total_tokens") or 0 if isinstance(t, dict) else t  # API: dict de uso; Claude: número
    if minutos <= 0:
        return None
    return {"usd_por_min": round(usd / minutos, 3), "tokens_por_min": round(tok / minutos) if tok else None,
            "base_minutos": round(minutos, 1), **({"projetos_ignorados": quebrados} if quebrados else {})}


def taxas() -> dict:
    """Custo por unidade de cada recurso (média ponderada das medições), separado por unidade de custo."""
    out: dict = {}
    for m in medicoes():
        r = out.setdefault(m["recurso"], {}).setdefault(m["unidade"], {"custo": 0.0, "quantidade": 0.0, "medicoes": 0})
        r["custo"] += m["custo"]
        r["quantidade"] += m["quantidade"]
        r["medicoes"] += 1
    for por_unidade in out.values():
        for r in por_unidade.values():
            r["por_unidade"] = round(r["custo"] / r["quantidade"], 4)
    return out


def plano(p) -> dict:
    """Quanto o projeto vai precisar de cada recurso: medido (se já dirigido) ou previsto pela meta da mistura."""
    from ...nucleo.producao.mistura import meta
    from ...nucleo.producao.roteiro import chars_por_minuto
    e = p.entrada
    voz = ler_json(p.caminho("audio", "voz.json"), {}) or {}
    duracao = voz.get("duracao") or (e.get("chars_alvo") or 10000) / chars_por_minuto(e) * 60
    mx = ler_json(p.caminho("midia", "mistura.json"), {}) or {}
    m = meta(e)
    if mx.get("segundos"):
        ia_s, motion_s = mx["segundos"]["ia"], mx["segundos"]["motion"]
        if m["motion_modo"] == "sobre":
            motion_s = duracao * (mx["efetivo"].get("motion") or 0) / 100
        cenas_ia = sum(1 for r in ler_json(p.caminho("midia", "midia.json"), []) or [] if r.get("tipo") == "ia")
        fonte = "medido no projeto"
    else:
        ia_pct = m["ia"] if m["ia"] is not None else 50
        motion_s = duracao * (m["motion"] or 0) / 100
        ia_s = duracao * ia_pct / 100
        rc = e.get("ritmo") or {}
        media_cena = ((rc.get("min_s") or 3) + (rc.get("max_s") or 8)) / 2
        cenas_ia = max(0, round(ia_s / media_cena))
        fonte = "previsto pela meta"
    return {"duracao_s": round(duracao), "ia_segundos": round(ia_s), "ia_imagens": cenas_ia, "motion_segundos": round(motion_s),
            "fonte": fonte}


def estimativa(p) -> dict:
    pl, tx = plano(p), taxas()
    precisa = {"flow_video": pl["ia_segundos"], "flow_imagem": pl["ia_imagens"], "gpt_imagem": pl["ia_imagens"],
               "openai_imagem": pl["ia_imagens"], "motion": pl["motion_segundos"], "texto_ia": round(pl["duracao_s"] / 60, 1)}
    linhas = []
    for rid, (nome, unid) in RECURSOS.items():
        for unidade_custo, t in (tx.get(rid) or {}).items():
            linhas.append({"recurso": rid, "nome": nome, "precisa": precisa[rid], "unidade": unid, "taxa": t["por_unidade"],
                           "unidade_custo": unidade_custo, "total": round(precisa[rid] * t["por_unidade"], 1), "medicoes": t["medicoes"]})
    auto = _texto_ia_automatico()
    if auto:
        linhas.append({"recurso": "texto_ia", "nome": "Texto da IA (medido nos seus projetos)", "precisa": precisa["texto_ia"],
                       "unidade": "minutos de vídeo", "taxa": auto["usd_por_min"], "unidade_custo": "US$ de referência",
                       "total": round(precisa["texto_ia"] * auto["usd_por_min"], 2), "medicoes": f"{auto['base_minutos']} min" + (f" · {len(auto['projetos_ignorados'])} projeto(s) com projeto.json estragado ficaram de fora" if auto.get('projetos_ignorados') else ""),
                       "tokens": round(precisa["texto_ia"] * auto["tokens_por_min"]) if auto.get("tokens_por_min") else None})
    return {"plano": pl, "linhas": linhas, "recursos": {k: {"nome": v[0], "unidade": v[1]} for k, v in RECURSOS.items()},
            "obs": "Motion e voz rodam na sua placa: não gastam créditos de serviço. Imagens/vídeos de IA: escolha uma "
                   "das linhas (Flow, ChatGPT ou API), não some todas."}
