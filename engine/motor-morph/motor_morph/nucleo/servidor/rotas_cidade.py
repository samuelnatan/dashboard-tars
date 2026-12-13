# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Rotas do Reinado Motor MORPH (/api/reinado/...): só traduzem pedido em chamada; a regra mora em motor_morph/nucleo/reinado.

Este arquivo é recarregado pelo servidor quando muda (web._extensoes): não guarda estado nenhum (nem cache, nem trava).
- GET  /api/reinado/estado               a cidade inteira (painel.montar_estado)
- GET  /api/reinado/casa?rua=&casa=      a ficha de uma casa
- GET  /api/reinado/diario[?dia=]        o resumo do dia
- GET  /api/reinado/rua?id=              a ficha da rua (agenda do Oráculo e vídeos para ligar)
- GET  /api/reinado/mapa[?chave=]        o JSON de caixas do mapa desenhado
- GET  /api/reinado/mapa/imagem?chave=   o PNG do mapa
- POST /api/reinado/mapa/desenhar        pede o desenho do mapa em segundo plano ({"mesmo_assim": true} libera com produção rodando)
- POST /api/reinado/rua                  criar, renomear, guardar, trazer, registrar, bairro, ordem (ruas.executar)
- POST /api/reinado/preferencias         a chave "um canal por vez" (só avisa; não muda a produção)
- POST /api/reinado/vinculo              ligar ou soltar um conteúdo da agenda e um vídeo
"""
from __future__ import annotations

import re

_CHAVE = re.compile(r"[0-9a-f]{6,40}")


def _chave(dados: dict, obrigatoria: bool) -> str | None:
    c = str(dados.get("chave") or "")
    if not c and not obrigatoria:
        return None
    if not _CHAVE.fullmatch(c):
        raise FileNotFoundError("mapa")  # 404: nunca monta caminho com texto do pedido sem validar
    return c


def GET(partes: list[str], dados: dict, h):
    if partes[:2] != ["api", "reinado"]:
        return None
    from ..reinado import dados as arquivos, diario, mapa, painel, placas, vinculos
    resto = partes[2:]
    if resto == ["estado"]:
        return painel.montar_estado()
    if resto == ["casa"]:
        return placas.ficha_da_casa(painel.rodada(), dados.get("rua"), dados.get("casa"))
    if resto == ["diario"]:
        return diario.montar(dados.get("dia"))
    if resto == ["rua"]:
        return vinculos.ficha_da_rua(painel.rodada(), dados.get("id"))
    if resto == ["mapa"]:
        return mapa.ler_json(_chave(dados, False))
    if resto == ["mapa", "imagem"]:
        png = arquivos.PASTA / "mapas" / f"mapa-{_chave(dados, True)}.png"
        if not png.is_file():
            raise FileNotFoundError("mapa")
        from .rotas_chat import _enviar
        _enviar(h, png.read_bytes(), "image/png")
        return True
    return None


def POST(partes: list[str], dados: dict, h):
    if partes[:2] != ["api", "reinado"]:
        return None
    resto = partes[2:]
    dados = {} if dados is None else dados
    if not isinstance(dados, dict):
        raise ValueError("Pedido inválido.")
    if resto == ["rua"]:
        from ..reinado import painel, ruas
        try:
            return ruas.executar(dados)
        finally:
            painel.limpar_cache()  # a próxima leitura já mostra a mudança
    if resto == ["preferencias"]:
        from ..reinado import painel
        return painel.gravar_preferencias(dados)
    if resto == ["vinculo"]:
        from ..reinado import painel, vinculos
        try:
            return vinculos.executar(dados)
        finally:
            painel.limpar_cache()
    if resto == ["mapa", "desenhar"]:
        from ..reinado import mapa, painel, ruas
        try:
            return mapa.desenhar([{"id": r["id"], "nome": r["nome"], "indice": r["indice"]} for r in ruas.listar()["ruas"]],
                                 dados.get("mesmo_assim") is True)
        finally:
            painel.limpar_cache()  # a faixa já mostra "desenhando"
    return None
