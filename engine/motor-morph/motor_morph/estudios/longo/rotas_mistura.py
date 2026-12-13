# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Rotas da mistura do material (real × IA × motion) e da estimativa de créditos.

- GET  /api/mistura/<projeto>           meta, último medido e estimativa de créditos/tokens
- POST /api/mistura/<projeto>/regra     volta ao padrão do estúdio (40% real, resto IA, 20% de motion por cima)
- POST /api/creditos/medicao            {recurso, quantidade, custo, unidade, obs}: uma medição para a regra de três
"""
from __future__ import annotations

from . import creditos
from ...nucleo.producao import mistura
from ...nucleo.projeto import Projeto
from ...nucleo.util import ler_json


def GET(partes, dados, h):
    if len(partes) == 3 and partes[:2] == ["api", "mistura"]:
        p = Projeto(h._projeto(partes[2]))
        return {"meta": mistura.meta(p.entrada), "medido": ler_json(p.caminho("midia", "mistura.json"), None),
                "regra": mistura.REGRA_CANAL, "estimativa": creditos.estimativa(p), "medicoes": creditos.medicoes()[-20:]}
    return None


def POST(partes, dados, h):
    if len(partes) == 4 and partes[:2] == ["api", "mistura"] and partes[3] == "regra":
        from ...nucleo.servidor.web import _configurar
        pasta = h._projeto(partes[2])
        e = Projeto(pasta).entrada
        r = mistura.REGRA_CANAL
        _configurar(pasta, {"busca": {**(e.get("busca") or {}), "origem": "combinacao", "proporcao": "manual", "real_pct": r["real_pct"]},
                            "ritmo": mistura.ritmo_da_regra(e)})
        return {"ok": True}
    if partes == ["api", "creditos", "medicao"]:
        return creditos.registrar(str(dados.get("recurso") or ""), dados.get("quantidade") or 0, dados.get("custo") or 0,
                                  str(dados.get("unidade") or "créditos"), str(dados.get("obs") or ""))
    return None
