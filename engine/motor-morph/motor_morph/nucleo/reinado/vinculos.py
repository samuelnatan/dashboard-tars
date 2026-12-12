# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Liga um conteúdo da agenda do Oráculo a um vídeo da rua (spec §4.23, §3.9 e §3.10).

A ligação mora só numa tabela do Reinado (`vinculos.json`, sempre por `dados.atualizar`): o registro do Oráculo e o
`projeto.json` do vídeo nunca são tocados. Um conteúdo vale para um vídeo e um vídeo para um conteúdo. Se o Oráculo
recriar os ids dos conteúdos (ao importar um arquivo), a ligação ainda acha o conteúdo por data e título; se nem assim,
ela continua guardada e a ficha diz "conteúdo não encontrado" (nada se apaga sozinho).
"""
from __future__ import annotations

import time
from pathlib import Path

from . import dados, leitura, ruas

ARQ = "vinculos.json"
PADRAO = {"versao": 1, "ligacoes": {}}
LIMITE_TEXTO = "ligado por data e título (o conteúdo mudou de id)"
ROTULO_ESTADO = {"processando": "em produção", "concluido": "pronto", "erro": "erro", "esperando_voce": "esperando você",
                 "ocioso": "parado", "pendencia": "com pendência"}


def rotulo_do_estado(estado) -> str:
    return ROTULO_ESTADO.get(estado, "parado")


def ligacoes() -> dict:
    """{video: ligação}, só leitura (arquivo ausente ou estragado: tabela vazia)."""
    d = dados.ler(ARQ, PADRAO)
    lig = d.get("ligacoes") if isinstance(d, dict) else None
    return {str(v): l for v, l in (lig if isinstance(lig, dict) else {}).items() if isinstance(l, dict)}


def achar_post(lig: dict, canal: dict | None):
    """(conteúdo ou None, limite ou None): primeiro pelo id; se o id sumiu, por (data, título)."""
    posts = (canal or {}).get("posts") or []
    for p in posts:
        if p["id"] and p["id"] == lig.get("post_id"):
            return p, None
    for p in posts:
        if p["date"] == lig.get("post_data") and p["title"] == lig.get("post_titulo"):
            return p, LIMITE_TEXTO
    return None, None


def do_canal(todas: dict, canal: dict | None) -> list[tuple]:
    """As ligações deste canal: [(video, ligação, conteúdo ou None, limite ou None)]."""
    if not canal:
        return []
    saida = []
    for v, l in todas.items():
        if l.get("canal_id") == canal["id"]:
            p, limite = achar_post(l, canal)
            saida.append((v, l, p, limite))
    return saida


def _video_existe(video: str) -> bool:
    return bool(video) and Path(video).name == video and (leitura.PASTA_PROJETOS / video / "projeto.json").is_file()


def ligar(video, post_id) -> dict:
    video, post_id = str(video or ""), str(post_id or "")
    resumo = leitura.ler_projeto(leitura.PASTA_PROJETOS / video)[0] if _video_existe(video) else None
    if resumo is None:
        raise ValueError("Vídeo não encontrado.")
    L = ruas.listar()
    achado = next(((r, p) for r in L["todas"] if r.get("canal") for p in r["canal"]["posts"] if post_id and p["id"] == post_id), None)
    if achado is None:
        raise ValueError("Conteúdo não encontrado na agenda do Oráculo.")
    rua, post = achado
    if post["status"] == "published":
        raise ValueError("Esse conteúdo já foi publicado.")
    if ruas.rua_do_video((resumo["entrada"] or {}).get("canal"), L["todas"]) != rua["id"]:
        raise ValueError("Esse vídeo não é desta rua.")
    nova = {"canal_id": rua["id"], "post_id": post["id"], "post_titulo": post["title"], "post_data": post["date"],
            "ligado_em": time.strftime("%Y-%m-%d %H:%M:%S")}

    def f(d):
        lig = d.get("ligacoes") if isinstance(d, dict) and isinstance(d.get("ligacoes"), dict) else {}
        for v, l in lig.items():  # ligação de vídeo que não existe mais não segura o conteúdo
            if v != video and isinstance(l, dict) and l.get("canal_id") == rua["id"] and _video_existe(v) \
                    and (achar_post(l, rua["canal"])[0] or {}).get("id") == post["id"]:
                raise ValueError("Esse conteúdo já está ligado a outro vídeo. Solte-o antes.")
        lig[video] = nova
        return {"versao": 1, "ligacoes": lig}
    dados.atualizar(ARQ, PADRAO, f)
    return {"ok": True, "vinculo": {"video": video, **{k: nova[k] for k in ("canal_id", "post_id", "post_titulo", "post_data")}}}


def soltar(video) -> dict:
    video = str(video or "")

    def f(d):
        lig = d.get("ligacoes") if isinstance(d, dict) and isinstance(d.get("ligacoes"), dict) else {}
        lig.pop(video, None)
        return {"versao": 1, "ligacoes": lig}
    dados.atualizar(ARQ, PADRAO, f)
    return {"ok": True}


def executar(corpo: dict) -> dict:
    acao = (corpo or {}).get("acao")
    if acao == "ligar":
        return ligar(corpo.get("video"), corpo.get("post"))
    if acao == "soltar":
        return soltar(corpo.get("video"))
    raise ValueError("Ação desconhecida.")


def ficha_da_rua(rod: dict, id) -> dict:
    """GET /api/reinado/rua: os conteúdos não publicados da agenda, com o vídeo ligado, e os vídeos da rua."""
    r = next((x for x in rod["L"]["todas"] if x["id"] == str(id or "")), None)
    if r is None:
        raise ValueError("Rua não encontrada.")
    analises = {a["id"]: a for a in rod["por_rua"].get(r["id"], [])}
    canal, aviso = r.get("canal"), None
    if canal is None:
        aviso = ("Esta rua só existe nos vídeos: registre no Oráculo para ver a agenda." if r["sem_registro"]
                 else "O canal desta rua não está no Oráculo, então não há agenda para mostrar.")
    por_post: dict = {}
    perdidas = []
    for v, l, p, limite in do_canal(rod["ligacoes"], canal):
        if v not in analises:
            continue
        if p:
            por_post[p["id"]] = (v, limite)
        else:  # a ligação continua guardada; só não há mais conteúdo para ela
            perdidas.append({"video": v, "titulo": analises[v]["titulo"], "post_titulo": l.get("post_titulo"), "texto": "Conteúdo não encontrado na agenda."})
    posts = []
    for p in sorted((p for p in (canal or {}).get("posts") or [] if p["status"] != "published"), key=lambda p: (p["date"] or "9999", p["time"])):
        v, limite = por_post.get(p["id"], (None, None))
        a = analises.get(v) if v else None
        posts.append({"id": p["id"], "titulo": p["title"], "data": p["date"], "hora": p["time"], "status": p["status"],
                      "atrasado": bool(p["date"]) and p["date"] < rod["hoje"],
                      "video": {"id": v, "titulo": a["titulo"], "estado": a["estado"], "rotulo": rotulo_do_estado(a["estado"])} if a else None,
                      "limite": limite if a else None})
    videos = [{"id": a["id"], "titulo": a["titulo"], "estado": a["estado"], "rotulo": rotulo_do_estado(a["estado"])}
              for a in sorted(analises.values(), key=lambda a: a["atividade"], reverse=True)[:30]]
    return {"rua": {"id": r["id"], "nome": r["nome"], "origem": r["origem"], "sem_registro": r["sem_registro"], "bairro": r["bairro"],
                    "apelidos": r["apelidos"]}, "posts": posts, "videos": videos, "perdidas": perdidas, "aviso": aviso}
