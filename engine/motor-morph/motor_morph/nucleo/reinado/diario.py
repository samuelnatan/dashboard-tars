# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""O "Diário do dia" (spec §3.6): um resumo do dia montado só por leitura e por modelos de frase, sem IA.

Criados e concluídos vêm das pastas dos vídeos, chamados novos e fechados vêm do `chamados.json`, a agenda vem do Oráculo.
A seção `semana` é o "Cronista": os últimos 7 dias contra a agenda, também só por regra.
"""
from __future__ import annotations

import re
import time

from . import chamados as chamados_, dados, leitura, painel

_DIA = re.compile(r"\d{4}-\d{2}-\d{2}")
F_DATA = "Data inválida."


def _plural(n: int, um: str, varios: str) -> str:
    return f"{n} {um if n == 1 else varios}"


def _dia_de(ts: float) -> str:
    return time.strftime("%Y-%m-%d", time.localtime(ts))


def _concluido_em(video_id: str) -> str | None:
    """O dia em que `saida/video_final.mp4` foi gravado, ou None."""
    m = leitura.mtime(leitura.PASTA_PROJETOS / video_id / "saida", "video_final.mp4")
    return _dia_de(m) if m else None


def _rua_do_video(rod: dict, video: str) -> str:
    for rid, lista in rod["por_rua"].items():
        if any(a["id"] == video for a in lista):
            return next((r["nome"] for r in rod["L"]["todas"] if r["id"] == rid), "Avulsos")
    return "Avulsos"


def _rua_do_chamado(rod: dict, i: str, e: dict):
    """A rua do chamado pela mesma chave da lista de Chamados (a rua dona do vídeo agora); só sem ela, o que ficou gravado."""
    aberto = next((c for c in rod["chamados"] + rod["esquecidos"] if c["id"] == i), None)
    if aberto:
        return aberto["rua_nome"]
    nomes = {r["id"]: r["nome"] for r in rod["L"]["todas"]}
    if e.get("rua_id") in nomes:
        return nomes[e["rua_id"]]
    return _rua_do_video(rod, e["video"]) if e.get("video") else e.get("rua")


def _posts(rod: dict):
    """(rua, conteúdo) de cada conteúdo da agenda das ruas ativas."""
    return [(r, p) for r in rod["L"]["ruas"] if r.get("canal") for p in r["canal"]["posts"]]


def montar(dia=None) -> dict:
    hoje = _dia_de(time.time())
    dia = str(dia or hoje)
    if not _DIA.fullmatch(dia) or not 2000 <= int(dia[:4]) <= 2100:  # perto de 1970 o Windows dá erro de sistema; depois de 2100 não há vídeo
        raise ValueError(F_DATA)
    try:
        inicio = time.mktime(time.strptime(dia, "%Y-%m-%d"))
        _dia_de(inicio - 7 * 86400)
    except (ValueError, OverflowError, OSError):
        raise ValueError(F_DATA) from None
    rod = painel.rodada()
    nomes = {a["id"]: a for a in rod["analises"] if not a["arquivado"]}
    criados = [{"video": v, "titulo": a["titulo"], "rua": _rua_do_video(rod, v)} for v, a in sorted(nomes.items()) if v.startswith(dia.replace("-", ""))]
    prontos = {v: _concluido_em(v) for v in nomes}
    concluidos = [{"video": v, "titulo": nomes[v]["titulo"], "rua": _rua_do_video(rod, v)} for v, d in sorted(prontos.items()) if d == dia]
    hist = dados.ler(chamados_.ARQ, chamados_.PADRAO)
    ids = hist.get("ids") if isinstance(hist, dict) and isinstance(hist.get("ids"), dict) else {}
    novos = [{"id": i, "tipo": e.get("tipo"), "texto": e.get("texto"), "rua": _rua_do_chamado(rod, i, e)} for i, e in sorted(ids.items())
             if isinstance(e, dict) and not e.get("baseline") and str(e.get("primeiro_visto") or "").startswith(dia)]
    fechados = [{"id": i, "tipo": e.get("tipo"), "texto": e.get("texto"), "rua": _rua_do_chamado(rod, i, e), "fechado_em": e["fechado_em"]} for i, e in sorted(ids.items())
                if isinstance(e, dict) and str(e.get("fechado_em") or "").startswith(dia)]
    agenda = sorted(({"rua": r["nome"], "titulo": p["title"], "hora": p["time"], "status": p["status"]} for r, p in _posts(rod) if p["date"] == dia),
                    key=lambda x: x["hora"])
    quando = "Hoje" if dia == hoje else f"Em {dia[8:]}/{dia[5:7]}/{dia[:4]}"
    frases = [f"{quando} {'foram criados' if len(criados) != 1 else 'foi criado'} {_plural(len(criados), 'vídeo', 'vídeos')} "
              f"e {len(concluidos)} {'terminou' if len(concluidos) == 1 else 'terminaram'}."]
    if dia == hoje:
        s = rod["estado"]["sinal"]
        frases.append("Tudo em ordem." if s["texto"] == "Tudo em ordem" else f"Há {s['texto']}.")
    else:
        frases.append(f"Foram abertos {_plural(len(novos), 'chamado', 'chamados')} e fechados {len(fechados)}.")
    if agenda:
        frases.append(f"Na agenda do Oráculo há {_plural(len(agenda), 'conteúdo marcado', 'conteúdos marcados')} para {'hoje' if dia == hoje else 'esse dia'}.")
    return {"dia": dia, "resumo": " ".join(frases), "criados": criados, "concluidos": concluidos, "chamados_novos": novos,
            "chamados_fechados": fechados, "agenda": agenda, "semana": _semana(rod, dia, inicio, prontos)}


def _semana(rod: dict, dia: str, inicio: float, prontos: dict) -> dict:
    """O Cronista, só por regra: os 7 dias que terminam em `dia`, entregas contra a agenda, atrasados e chamados abertos."""
    dias = {_dia_de(inicio - n * 86400) for n in range(7)}
    entregues = sum(d in dias for d in prontos.values())
    na_agenda = [p for _, p in _posts(rod) if p["date"] in dias]
    publicados = sum(p["status"] == "published" for p in na_agenda)
    atrasados = sum(p["status"] != "published" and bool(p["date"]) and p["date"] < dia for _, p in _posts(rod))
    abertos = len(rod["chamados"]) if dia == rod["hoje"] else None
    texto = (f"Nos 7 dias até {dia[8:]}/{dia[5:7]}: {_plural(entregues, 'vídeo pronto', 'vídeos prontos')}; "
             f"{_plural(len(na_agenda), 'conteúdo', 'conteúdos')} na agenda ({publicados} publicados); "
             f"{_plural(atrasados, 'atrasado', 'atrasados')} no Oráculo" + (f"; {_plural(abertos, 'chamado aberto', 'chamados abertos')}." if abertos is not None else "."))
    return {"texto": texto, "entregues": entregues, "na_agenda": len(na_agenda), "publicados": publicados, "atrasados": atrasados, "chamados_abertos": abertos}

