# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Pegar leve neste PC: o perfil da máquina (perfil_maquina.py) chega à tela Ajustes.

GET  /api/perfil-maquina          → {"medida", "recomendado", "aplicado_em", "a_ajustar"}
POST /api/perfil-maquina/aplicar  → o mesmo, mais "mudou" e "nao_editavel" (o que aplicar() gravou e o que não pôde)
Nada é gravado sem a pessoa apertar o botão.
"""
from __future__ import annotations

from .. import pc_fraco, perfil_maquina


def _situacao():
    from ..config import cfg
    from ..config_tela import CONFIG_EDITAVEL
    medida = perfil_maquina.medir()
    rec = perfil_maquina.recomendar(medida)
    atual = cfg()
    # o mesmo filtro de aplicar(): só conta o que a tela grava e ainda não está igual, para o botão saber se há o que fazer
    falta = {k: [atual.get(k), v] for k, v in rec["valores"].items()
             if v is not None and atual.get(k) != v and k in CONFIG_EDITAVEL}
    return {"medida": medida, "recomendado": rec, "aplicado_em": atual.get(perfil_maquina.CHAVE_DATA) or None, "a_ajustar": falta,
            "onedrive": _no_onedrive(),
            "pc_fraco": pc_fraco.gravador()["nome"] if pc_fraco.ligado() else None}  # 11/12: a tela mostra o modo e onde grava


def _no_onedrive():
    # pasta sincronizada trava arquivo durante a produção; só avisa, não move nada
    from ..caminhos import DADOS, PROGRAMA
    return "onedrive" in f"{PROGRAMA}{DADOS}".lower()


def GET(partes, dados, h):
    if partes == ["api", "perfil-maquina"]:
        return _situacao()
    return None


def POST(partes, dados, h):
    if partes != ["api", "perfil-maquina", "aplicar"]:
        return None
    feito = perfil_maquina.pegar_leve()  # a regra mora no núcleo; a rota só recebe e devolve
    return {**_situacao(), **feito}
