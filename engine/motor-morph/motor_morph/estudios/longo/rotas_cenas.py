# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Área CENAS (etapa 4): rotas e campos próprios (telas 04, 13, 19, 20, 21).

C01 busca nas fontes ligadas · C02 juiz visual (Claude Code, olha as imagens) · C03 trecho e origem/licença ·
C04 plano único (ritmo.py) · M02/M03 guias que orientam o plano · M07 geração externa opcional (sem adaptador: pendência).
"""
from __future__ import annotations

import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from ...nucleo.util import ler_json

FONTES = ("pexels", "pixabay", "unsplash", "europeana", "nasa", "youtube", "wikimedia", "archive")
PROPORCOES = ("16:9", "4:3", "1:1", "3:4", "9:16")


def campos(d: dict, out: dict) -> None:
    if "busca_fontes" in d:
        b = dict(d["busca_fontes"] or {})
        f = dict(b.get("fontes") or {})
        out["busca_fontes"] = {"fontes": {k: bool(f.get(k, True)) for k in FONTES},
                               "priorizar_gratis": bool(b.get("priorizar_gratis", True)), "exigir_licenca": bool(b.get("exigir_licenca", True))}
    if "busca_perfil" in d:  # perfil de busca do projeto (troca o do estilo): o que procurar, o que evitar
        b = dict(d["busca_perfil"] or {})
        out["busca_perfil"] = {k: str(b.get(k) or "").strip()[:400] for k in ("procurar", "evitar")}
    if "geracao_externa" in d:  # M07: guardado no projeto; não muda nenhuma etapa enquanto não houver adaptador
        g = dict(d["geracao_externa"] or {})
        out["geracao_externa"] = {"saida": g.get("saida") if g.get("saida") in ("imagem", "video", "misto") else "imagem",
                                  "proporcao": g.get("proporcao") if g.get("proporcao") in PROPORCOES else "16:9",
                                  "saidas": max(1, min(4, int(g.get("saidas") or 1))), "simultaneos": max(1, min(4, int(g.get("simultaneos") or 1))),
                                  "intervalo_s": max(0, min(60, int(g.get("intervalo_s") or 2))),
                                  "cenas": sorted({int(n) for n in (g.get("cenas") or []) if 0 <= int(n) < 10000})[:500]}


# ---------------- C01: buscar material para uma cena ----------------

def _youtube(q: str) -> list[dict]:
    from ...nucleo.midia import youtube
    from ...nucleo.config import cfg
    if not cfg().get("youtube"):
        raise ValueError("YouTube desligado em Configurar APIs.")

    def um(vid):
        info = youtube.metadados(vid)
        if not info:
            return None
        ok, lic = youtube.licenca_ok(info)
        return {"provedor": "youtube", "meio": "video", "id": vid, "video_id": vid, "miniatura": info.get("thumbnail"),
                "pagina": f"https://www.youtube.com/watch?v={vid}", "autor": info.get("channel") or info.get("uploader"),
                "titulo": info.get("title"), "licenca": lic, "reuso": ok, "duracao": info.get("duration")}
    with ThreadPoolExecutor(3) as ex:  # rede/yt-dlp: só orquestração, nada pesado
        return [c for c in ex.map(um, youtube.buscar(q, 6)[:6]) if c and c.get("miniatura")]


def buscar(provedor: str, q: str, video: bool, orient: str = "landscape") -> list[dict]:
    from ...nucleo import midia
    from ...nucleo.config import cfg
    q = q.strip()[:120]
    if not q:
        raise ValueError("Escreva o que procurar.")
    if provedor in ("pexels", "pixabay", "unsplash", "europeana") and not cfg().get(f"{provedor}_chave"):
        raise ValueError(f"Sem chave do {provedor.capitalize()}: configure em Configurar APIs.")
    orient = "portrait" if orient == "portrait" else "landscape"  # vertical só onde o banco filtra (Pexels; Pixabay em fotos)
    fontes = {"pixabay": lambda: midia.bancos._pixabay(q, video, 12, orient), "pexels": lambda: midia.bancos._pexels(q, video, 12, orient),
              "wikimedia": lambda: midia.bancos._wikimedia(q, 12), "nasa": lambda: midia.bancos._nasa(q, video, 12), "youtube": lambda: _youtube(q),
              "archive": lambda: midia.bancos._archive(q, video, 6), "unsplash": lambda: midia.bancos._unsplash(q, 12, orient),
              "europeana": lambda: midia.bancos._europeana(q, 12)}
    if provedor not in fontes:
        raise ValueError("Fonte desconhecida.")
    return [c for c in fontes[provedor]() if c.get("miniatura")]


# ---------------- painel da etapa: cenas com material, revisão e cérebro ----------------

def _revisao(c: dict, m: dict | None) -> dict:
    if (m or {}).get("meio") == "motion" or (not m and c["tipo"] == "motion"):
        return {"fala": "na", "licenca": "na", "enquadramento": "na"}
    if not m or not m.get("arquivo"):
        return {"fala": "pendente", "licenca": "pendente", "enquadramento": "pendente"}
    j, f = m.get("juiz") or {}, m.get("fonte") or {}
    fala = {"certo": "ok", "generico": "atencao", "errado": "erro", "escolha manual": "manual"}.get(j.get("encaixe"), "pendente")
    lic = str(f.get("licenca") or "")
    licenca = "pendente" if not lic else "conferir" if ("fair use" in lic.lower() or f.get("provedor") in ("youtube", "geracao_externa", "usuario")) else "ok"
    graves = [x for x in j.get("problemas") or [] if any(g in x.lower() for g in ("marca", "texto", "captura", "baixa"))]
    enq = "pendente" if not j or j.get("encaixe") == "escolha manual" else "atencao" if graves or j.get("qualidade") == "fraca" else "ok"
    return {"fala": fala, "licenca": licenca, "enquadramento": enq}


def painel(pasta: Path) -> dict:
    from ...nucleo.motion import pacotes
    from ...nucleo.producao import ritmo
    from ...nucleo.projeto import Projeto
    p = Projeto(pasta)
    cenas = ler_json(pasta / "direcao" / "cenas.json") or []
    mm = {x["n"]: x for x in ler_json(pasta / "midia" / "midia.json", []) or []}
    render_ok = p.m["etapas"].get("render_cenas", {}).get("status") == "ok"
    out = []
    for c in cenas:
        m = mm.get(c["n"])
        rev = _revisao(c, m)
        meio = (m or {}).get("meio") or ("motion" if c["tipo"] == "motion" else None)
        if meio == "motion":
            st = "pronta" if render_ok else "a_preparar"
        elif not m or not m.get("arquivo"):
            st = "sem_material"
        else:
            st = "pronta" if rev["fala"] in ("ok", "manual") and rev["licenca"] == "ok" else "a_validar"
        f = (m or {}).get("fonte") or {}
        out.append({"n": c["n"], "ini": c["ini"], "fim": c["fim"], "fala": c["fala"], "descricao": c.get("descricao", ""),
                    "tipo": (m or {}).get("tipo") or c["tipo"], "tipo_planejado": c["tipo"], "meio": meio, "busca": c.get("busca") or [],
                    "arquivo": ((m or {}).get("arquivo") or "").replace("\\", "/") or None, "motion": (m or {}).get("motion") or c.get("motion"),
                    "fonte": {k: f.get(k) for k in ("provedor", "pagina", "autor", "licenca", "titulo", "trecho")} if f else None,
                    "juiz": (m or {}).get("juiz"), "motivo_reserva": (m or {}).get("motivo_reserva"), "status": st, "revisao": rev,
                    "clipe": f"render/cena{c['n']:03d}.mp4" if (pasta / "render" / f"cena{c['n']:03d}.mp4").exists() else None})
    e = p.entrada
    estilo = (e.get("motion") or {}).get("estilo") or ""
    return {"cenas": out,
            "cerebro": {"plano": ritmo.guias_plano(e.get("ritmo") or {}, e),
                        "plano_usados": ler_json(pasta / "direcao" / "guias_usados.json"),
                        "juiz": ler_json(pasta / "midia" / "guias_usados.json")},
            "motor_html": {"disponivel": bool(pacotes.listar()), "estilo_html": pacotes.existe(estilo)}}


# ---------------- C02: juiz visual sob demanda ----------------

PUBLICOS = ("provedor", "meio", "id", "miniatura", "arquivo_url", "pagina", "autor", "licenca", "titulo", "duracao", "duracao_video", "video_id", "reuso")

def julgar(pasta: Path, n: int, d: dict) -> list[dict]:
    from ...nucleo import midia
    from ...nucleo.projeto import Projeto
    cena = next((c for c in ler_json(pasta / "direcao" / "cenas.json") or [] if c["n"] == n), None)
    if not cena:
        raise ValueError("Cena não encontrada.")
    # só os campos públicos do candidato: mini_ok/mini/local/nota forjados apontariam para um arquivo do PC na folha do juiz
    cands = [{k: c[k] for k in PUBLICOS if k in c} for c in list(d.get("candidatos") or [])[:6]
             if isinstance(c, dict) and midia.bancos.url_do_banco(c.get("miniatura"), str(c.get("provedor") or ""))]
    if not cands:
        raise ValueError("Nada para avaliar.")
    for c in cands:
        c["meio"] = "video" if c.get("meio") == "video" else "foto"
    p = Projeto(pasta)
    trab = p.caminho("midia", f"{n:03d}", "verificar", "x").parent
    avaliados = midia.julgamento.julgar({**cena, "titulo": p.entrada.get("titulo", "")}, cands, trab, p)
    if not avaliados:
        raise ValueError("O juiz não respondeu (veja os avisos do projeto). Para olhar imagens é preciso o Claude Code em Avaliação de materiais.")
    return [{"i": cands.index(c), **c["juiz"]} for c in avaliados]


# ---------------- C03: trecho do YouTube com licença conferida no servidor ----------------

def usar_youtube(pasta: Path, n: int, d: dict) -> dict:
    from ...nucleo.midia import youtube
    from ...nucleo.producao.edicao import atualizar_midia
    vid = str(d.get("video_id") or "")
    if not re.fullmatch(r"[\w\-]{11}", vid):
        raise ValueError("Vídeo inválido.")
    if not d.get("confirmado"):
        raise ValueError("Confirme que conferiu a origem e os termos.")
    cena = next((c for c in ler_json(pasta / "direcao" / "cenas.json") or [] if c["n"] == n), None)
    if not cena:
        raise ValueError("Cena não encontrada.")
    info = youtube.metadados(vid)
    if not info:
        raise ValueError("Não consegui ler esse vídeo do YouTube.")
    ok, lic = youtube.licenca_ok(info)
    if not ok:
        raise ValueError(f"Sem reuso permitido: {lic}.")
    teto = cena["fim"] - cena["ini"] + 1.5
    if youtube.modo_fair_use() and not youtube.livre_ncr(info):
        teto = min(teto, youtube.TRECHO_MAX_S)
    ini = max(0.0, float(d.get("ini") or 0))
    fim = min(float(info.get("duration") or 1e9), float(d.get("fim") or ini + teto), ini + teto)
    if fim - ini < 1:
        raise ValueError("Trecho curto demais (mínimo 1 s).")
    arq = pasta / "midia" / f"{n:03d}" / "escolhido.mp4"
    arq.parent.mkdir(parents=True, exist_ok=True)
    youtube.baixar_trecho(vid, ini, fim, arq)
    from ...nucleo.producao.edicao import pelo_conteudo
    arq = pelo_conteudo(arq)
    atualizar_midia(pasta, n, {"tipo": "estoque", "meio": "video", "arquivo": str(arq.relative_to(pasta)), "motion": None,
                               "juiz": {"encaixe": "escolha manual", "observado": str(d.get("motivo") or "")[:300]},
                               "fonte": {"provedor": "youtube", "id": vid, "pagina": f"https://www.youtube.com/watch?v={vid}&t={int(ini)}s",
                                         "autor": info.get("channel") or info.get("uploader"), "titulo": info.get("title"),
                                         "licenca": lic, "trecho": [round(ini, 1), round(fim, 1)]}})
    return {"ok": True, "trecho": [round(ini, 1), round(fim, 1)]}


# ---------------- rotas ----------------

def _livre(pasta: Path) -> Path:
    from ...nucleo.servidor.web import _pid_vivo
    if _pid_vivo(pasta):
        raise ValueError("Espere a etapa atual terminar.")
    return pasta


def GET(partes, dados, h):
    if partes == ["api", "cenas", "material"]:
        return buscar(str(dados.get("provedor") or ""), str(dados.get("q") or ""), dados.get("video") == "1", str(dados.get("orient") or ""))
    if len(partes) == 4 and partes[:2] == ["api", "cenas"] and partes[3] == "painel":
        return painel(h._projeto(partes[2]))
    return None


def POST(partes, dados, h):
    if len(partes) == 5 and partes[:2] == ["api", "cenas"] and partes[3] in ("julgar", "usar-youtube"):
        pasta = _livre(h._projeto(partes[2]))
        n = int(partes[4])
        return julgar(pasta, n, dados) if partes[3] == "julgar" else usar_youtube(pasta, n, dados)
    return None
