# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Área MAPA DA OBRA (análise de pintura): o campo `obra` da entrada e a conferência humana do mapa (botão "Conferir mapa",
página /web/mapa.html). Pular a conferência é normal: o mapa automático já serve; aqui só se corrige.

GET  /api/projetos/<p>/mapa                     → mapa.json (vazio = ainda não mapeado)
POST /api/projetos/<p>/figuras {"i": 0, "titulo": "...", "curiosidades": ["..."]}   (corrige o cartão depois do roteiro)
                               {"refazer": true}   (o mapa mudou depois do roteiro: refaz só as figuras, sem texto nem voz)
POST /api/projetos/<p>/mapa {"acao": "rotulo", "regiao": "R2", "rotulo": "..."}
                            {"acao": "apagar", "regiao": "R2"}
                            {"acao": "caixa", "caixa": [x0, y0, x1, y1], "rotulo": "..."}   (0 a 1; o SAM recorta na placa)
"""
from __future__ import annotations

import re

CAMPOS_OBRA = ("titulo", "pintor", "ano", "museu", "url", "arquivo", "licenca")


def campos(d: dict, out: dict) -> None:
    if "obra" in d:  # a obra escolhida liga a etapa do mapa (projeto.ORDEM_OBRA); vazio desliga
        o = d["obra"] if isinstance(d["obra"], dict) else {}
        o = {k: str(o[k]).strip()[:500] for k in CAMPOS_OBRA if o.get(k) not in (None, "")}
        if o.get("url") and not re.match(r"https://", o["url"]):
            raise ValueError("o endereço da obra precisa começar com https://")
        out["obra"] = o if (o.get("url") or o.get("arquivo")) else None
    if "figura_texto" in d:  # o modelo do cartão da figura em foco (mapa_obra.MODELOS; padrão: balão)
        from ...nucleo.producao.mapa_obra import modelo_valido
        out["figura_texto"] = modelo_valido(d["figura_texto"])


def _proj(h, nome: str):
    from ...nucleo.projeto import Projeto
    return Projeto(h._projeto(nome))


def GET(partes, dados, h):
    if len(partes) == 4 and partes[:2] == ["api", "projetos"] and partes[3] == "mapa":
        from ...nucleo.producao import mapa_obra
        return mapa_obra.ler(_proj(h, partes[2])) or {"regioes": []}
    if partes == ["api", "mapa", "figuras"]:  # os cartões cujas letras vieram nesta versão: a gratuita não traz todos (11/12)
        from ...nucleo.producao.mapa_obra import MODELOS, modelo_valido
        return {"figuras": [k for k in MODELOS if modelo_valido(k) == k]}
    return None


def POST(partes, dados, h):
    if len(partes) == 4 and partes[:2] == ["api", "projetos"] and partes[3] == "figuras":
        from ...nucleo.producao import mapa_obra
        if dados.get("refazer"):  # o mapa mudou depois do roteiro: as figuras de novo, sem refazer texto nem voz
            return mapa_obra.refazer_figuras(_proj(h, partes[2]))
        return mapa_obra.corrigir_figura(_proj(h, partes[2]), dados.get("i"), dados.get("titulo"), dados.get("curiosidades"))
    if not (len(partes) == 4 and partes[:2] == ["api", "projetos"] and partes[3] == "mapa"):
        return None
    from ...nucleo.producao import mapa_obra
    p = _proj(h, partes[2])
    acao, rid = dados.get("acao"), str(dados.get("regiao") or "")
    if acao in ("rotulo", "apagar") and not re.fullmatch(r"R\d{1,3}", rid):
        raise ValueError("região inválida")
    if acao == "rotulo":
        return mapa_obra.editar(p, rid, rotulo=str(dados.get("rotulo") or ""))
    if acao == "apagar":
        return mapa_obra.editar(p, rid, apagar=True)
    if acao == "caixa":
        cx = dados.get("caixa")
        if not (isinstance(cx, list) and len(cx) == 4):
            raise ValueError("caixa inválida")
        return mapa_obra.adicionar_caixa(p, cx, str(dados.get("rotulo") or ""))
    raise ValueError("ação inválida")
