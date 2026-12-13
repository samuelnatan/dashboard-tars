# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""A resposta de /api/reinado/estado (spec §3.1) e a "rodada" que as outras rotas de leitura reaproveitam.

Uma rodada lê tudo uma vez (ruas, vídeos, processos, placa de vídeo, chamados) e fica guardada por 4 segundos: várias abas
abertas não multiplicam o custo. O cache e a trava moram AQUI, não em `rotas_cidade.py` (o servidor recarrega aquele arquivo).
A cidade só LÊ a produção: a única gravação de uma leitura é a do `chamados.json` (pelo `dados.atualizar`).
"""
from __future__ import annotations

import threading
import time

from . import chamados as chamados_, dados, estado, leitura, mapa, placas, ruas as ruas_, vinculos

CACHE_S = 4  # a tela pede a cada 5 s: um pedido só recalcula quando o anterior já tem mais de 4 s
MAX_VIDEOS_RUA = 30
MAX_AVULSOS = 20
_TRAVA = threading.Lock()
_CACHE: dict = {"em": -1e9, "valor": None}


def limpar_cache() -> None:
    """As ações (criar rua, ligar vídeo...) chamam isto para a próxima leitura já mostrar a mudança."""
    with _TRAVA:
        _CACHE.update(em=-1e9, valor=None)


def _precisa_de_processos(pastas, dono) -> bool:
    """Só vale pedir a lista de processos quando há algo a provar (psutil pesa): placa ocupada, pid gravado ou algo rodando."""
    if dono:
        return True
    for p in pastas:
        if leitura.ler_pid(p)[0] is not None:
            return True
        r = leitura.ler_projeto(p)[0]
        if r and r["rodando"]:
            return True
        blocos = leitura.ler_blocos(p)[0]
        if blocos and any(b["estado"] == "produzindo" for b in blocos):
            return True
    return False


def _analisar(pastas, agora, procs, dono, lote):
    analises, pend = [], []
    for p in pastas:
        try:
            analises.append(estado.analisar_video(p, agora, procs, dono=dono, lote=lote))
        except Exception:  # noqa: BLE001  um vídeo de forma estranha nunca derruba a cidade: vira pendência visível
            pend.append({"onde": p.name, "texto": "Não consegui analisar este vídeo."})
    return analises, pend


def _linha_video(a: dict, chamados: list[dict]) -> dict:
    linha = estado.resumo_do_video(a)
    linha["chamados"] = sum(c["video"] == a["id"] and not c["antigo"] for c in chamados)
    return linha


def _calcular(agora: float) -> dict:
    L = ruas_.listar()
    pastas = leitura.listar_projetos()
    lote = leitura.minutos_de_lote([leitura.mtime(p, "projeto.json") for p in pastas])
    dono = leitura.dono_da_placa()
    procs = leitura.processos() if _precisa_de_processos(pastas, dono) else {}
    analises, pend = _analisar(pastas, agora, procs, dono, lote)
    guardadas = {r["id"] for r in L["guardadas"]}
    nomes = {r["id"]: r["nome"] for r in L["todas"]}
    donos, por_rua = {}, {}
    for a in analises:
        rid = ruas_.rua_do_video(a["canal_texto"], L["todas"]) or ruas_.AVULSOS
        donos[a["id"]] = (rid, nomes.get(rid, "Avulsos"), rid in guardadas)
        por_rua.setdefault(rid, []).append(a)
    chamados, esquecidos = chamados_.montar(analises, donos, agora)
    hoje = time.strftime("%Y-%m-%d", time.localtime(agora))
    ligacoes = vinculos.ligacoes()
    prefs = dados.ler("preferencias.json", {})
    um_por_vez = bool(prefs.get("um_canal_por_vez")) if isinstance(prefs, dict) else False
    rod = {"agora": agora, "hoje": hoje, "L": L, "analises": analises, "por_rua": por_rua, "ligacoes": ligacoes, "chamados": chamados,
           "esquecidos": esquecidos, "procs": procs, "dono": dono}

    ruas = []
    for r in L["ruas"]:
        vis = [a for a in por_rua.get(r["id"], []) if not a["arquivado"]]
        recentes = sorted(vis, key=lambda a: a["atividade"], reverse=True)
        ruas.append({"id": r["id"], "nome": r["nome"], "origem": r["origem"], "sem_registro": r["sem_registro"], "orfa": r["orfa"], "indice": r["indice"],
                     "bairro": r["bairro"], "apelidos": r["apelidos"], "fase": r["fase"],
                     "placa": placas.placa(r, vis, chamados, ligacoes, hoje, agora), "placar": placas.placar(vis, agora),
                     "casas": estado.casas_da_rua(vis, agora), "praca": [a["praca"] for a in recentes if a["praca"]],
                     "videos": [_linha_video(a, chamados) for a in recentes[:MAX_VIDEOS_RUA]]})
    soltos = sorted((a for a in por_rua.get(ruas_.AVULSOS, []) if not a["arquivado"]), key=lambda a: a["atividade"], reverse=True)
    avulsos = {"id": ruas_.AVULSOS, "nome": "Avulsos", "total": len(soltos), "mostrados": min(len(soltos), MAX_AVULSOS),
               "videos": [{k: a[k] for k in ("id", "titulo", "estado", "marca", "subestado")} for a in soltos[:MAX_AVULSOS]]}

    produzindo = [r for r in ruas if any(a["vivo"] for a in por_rua.get(r["id"], []))]
    m = dict(mapa.estado())
    m["chave_atual"] = mapa.chave_atual([{"id": r["id"], "indice": r["indice"]} for r in ruas])
    m["desatualizado"] = m["chave_desenhada"] != m["chave_atual"]
    m["erro"] = mapa._ler_erro(m["chave_atual"])
    avisos = list(L["pendencias"]) + dados.pendencias() + pend + [p for a in analises for p in a["pendencias"]]
    if procs is None:
        avisos.append({"onde": "processos", "texto": "Não consegui ver os programas em andamento; por isso nenhuma produção é dada como parada."})
    vistos, pendencias = set(), []
    for p in avisos:
        if (p["onde"], p["texto"]) not in vistos:
            vistos.add((p["onde"], p["texto"]))
            pendencias.append(p)
    rod["estado"] = {
        "versao": 1, "gerado_em": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(agora)), "pendencias_do_leitor": pendencias, "oraculo": L["oraculo"],
        "preferencias": {"um_canal_por_vez": um_por_vez}, "sinal": chamados_.sinal(chamados, esquecidos),
        "forja": placas.forja(dono, procs, analises, agora),
        "producao": {"videos_vivos": sum(a["vivo"] for a in analises), "ruas_produzindo": [r["id"] for r in produzindo],
                     "aviso_canal_por_vez": placas.aviso_canal_por_vez([r["nome"] for r in produzindo], um_por_vez)},
        "mapa": m, "ruas": ruas, "avulsos": avulsos,
        "guardadas": [{"id": r["id"], "nome": r["nome"], "arquivado_em": r["arquivado_em"]} for r in L["guardadas"]],
        "chamados": chamados, "esquecidos": esquecidos}
    return rod


def rodada() -> dict:
    """A leitura inteira (cache de 4 s). `rod["estado"]` é a resposta de /estado; as outras rotas leem o resto."""
    with _TRAVA:
        if _CACHE["valor"] is None or time.monotonic() - _CACHE["em"] >= CACHE_S:
            _CACHE.update(valor=_calcular(time.time()), em=time.monotonic())
        return _CACHE["valor"]


def montar_estado() -> dict:
    return rodada()["estado"]


def gravar_preferencias(corpo: dict) -> dict:
    """POST /preferencias: só a chave `um_canal_por_vez`, só em `preferencias.json`. Não muda nada na produção (§0.14)."""
    valor = (corpo or {}).get("um_canal_por_vez")
    if not isinstance(valor, bool):
        raise ValueError("Diga se quer um canal por vez: sim ou não.")

    def f(d):
        return {**(d if isinstance(d, dict) else {}), "um_canal_por_vez": valor}
    novo = dados.atualizar("preferencias.json", {}, f)
    limpar_cache()
    return {"ok": True, "preferencias": {"um_canal_por_vez": bool(novo.get("um_canal_por_vez"))}}

