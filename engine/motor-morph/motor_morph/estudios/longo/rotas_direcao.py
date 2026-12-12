# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Área DIREÇÃO VISUAL (etapa 3): rotas /api/direcao/... e campos novos.

- Guias de direção (D01/D02/D03/D06 e referências condicionais): lista o que existe e quando cada um entra no pedido.
- Storyboard (D04, tela 10): lê o plano oficial (direcao/cenas.json), divide um plano em dois e move o limite entre cenas
  vizinhas pela fala real; só as cenas mexidas mudam de assinatura (a mídia refaz só elas e as renumeradas).
"""
from __future__ import annotations

import time
from pathlib import Path

from ...nucleo.producao import direcao
from ...nucleo.motion import sugestao
from ...nucleo.projeto import Projeto
from ...nucleo.util import gravar_json, ler_json, sha


# ---------------- campos do projeto ----------------
def campos(d: dict, out: dict) -> None:
    if "direcao_ref" in d:
        r = dict(d["direcao_ref"] or {})
        ids = {x["id"] for x in direcao.diretores()}
        out["direcao_ref"] = {"diretor": r.get("diretor") if r.get("diretor") in ids else None,
                              "refs": [k for k in direcao.REFS_OPCIONAIS if k in (r.get("refs") or [])],
                              "guia_md": str(r.get("guia_md") or "")[:20000], "guia_md_nome": str(r.get("guia_md_nome") or "")[:80]}


# ---------------- storyboard ----------------
def _plano(pasta: Path) -> tuple[list[dict], list[dict]]:
    cenas = ler_json(pasta / "direcao" / "cenas.json")
    tempos = ler_json(pasta / "tempos" / "tempos.json")
    if not cenas or not tempos:
        raise ValueError("Ainda não há storyboard: planeje as cenas primeiro.")
    return cenas, tempos["palavras"]


def _refazer(c: dict, pal: list[dict]) -> None:
    c["fala"] = " ".join(pal[k]["t"] for k in range(c["i0"], c["i1"] + 1))
    c["dur"] = round(c["fim"] - c["ini"], 3)


def dividir(cenas: list[dict], pal: list[dict], n: int) -> list[dict]:
    """'Adicionar plano': divide a cena n em duas no fim de frase/vírgula mais perto do meio (sem cortar palavra)."""
    c = next((x for x in cenas if x["n"] == n), None)
    if not c or c["i1"] - c["i0"] < 3:
        raise ValueError("Cena curta demais para dividir em dois planos.")
    meio = (c["ini"] + c["fim"]) / 2
    k = min(range(c["i0"] + 1, c["i1"] - 1),
            key=lambda i: abs(pal[i]["fim"] - meio) - (1.0 if pal[i]["t"].endswith((".", "!", "?", ",", ";", ":")) else 0))
    novo = {**c, "i0": k + 1, "ini": round(pal[k + 1]["ini"], 3), "descricao": "", "estado": "pendente",
            "motion": {"modelo": "palavra_chave", "texto": " ".join(w["t"] for w in pal[k + 1:k + 6]), "evidencia": ""} if c.get("motion") else None}
    c.update(i1=k, fim=novo["ini"], estado="pendente")
    _refazer(c, pal)
    _refazer(novo, pal)
    out = sorted([*cenas, novo], key=lambda x: (x["ini"], x is novo))
    for i, x in enumerate(out):
        x["n"] = i
    return out


def mover_limite(cenas: list[dict], pal: list[dict], n: int, t: float) -> list[dict]:
    """Move o limite entre a cena n e a n+1 para o início da palavra mais perto de t (cada uma fica com ≥ 0,5 s)."""
    if not 0 <= n < len(cenas) - 1:
        raise ValueError("Não há cena seguinte para ajustar esse limite.")
    a, b = cenas[n], cenas[n + 1]
    if "preto" in (a["tipo"], b["tipo"]):
        raise ValueError("A tela preta de fim acompanha o fim da fala: não dá para mover esse limite.")
    cand = [k for k in range(a["i0"] + 1, b["i1"] + 1) if pal[k]["ini"] - a["ini"] >= 0.5 and b["fim"] - pal[k]["ini"] >= 0.5]
    if not cand:
        raise ValueError("Duração impossível: as cenas vizinhas ficariam sem fala.")
    k = min(cand, key=lambda i: abs(pal[i]["ini"] - t))
    a.update(i1=k - 1, fim=round(pal[k]["ini"], 3))
    b.update(i0=k, ini=round(pal[k]["ini"], 3))
    if n == 0:
        a["ini"] = 0.0
    for x in (a, b):
        x["estado"] = "pendente"
        _refazer(x, pal)
    return cenas


def _gravar(pasta: Path, cenas: list[dict], o_que: str) -> dict:
    gravar_json(pasta / "direcao" / "cenas.json", cenas)
    p = Projeto(pasta)
    if p.m["etapas"].get("direcao", {}).get("status") == "ok":
        sobre = ler_json(pasta / "direcao" / "sobreposicoes.json", []) or []
        p.m["etapas"]["direcao"]["hash_saida"] = sha(repr((cenas, sobre)))
    p.m.setdefault("historico", []).append({"quando": time.strftime("%Y-%m-%d %H:%M"), "o_que": o_que})
    p.salvar()
    return {"ok": True, "cenas": len(cenas)}


# ---------------- rotas ----------------
def GET(partes, dados, h):
    if len(partes) == 4 and partes[:3] == ["api", "direcao", "folha"]:  # miniatura de um estilo sugerido
        arq = sugestao.miniatura(partes[3])
        h._arquivo(arq.parent, arq.name)
        return True
    if partes == ["api", "direcao", "guias"]:
        return {"guias": [{"id": k, "funcao": f, "nome": n, "quando": q, "existe": a.exists()} for k, (f, n, a, q) in direcao.GUIAS.items()],
                "diretores": direcao.diretores(), "opcionais": list(direcao.REFS_OPCIONAIS)}
    if len(partes) == 4 and partes[:3] == ["api", "direcao", "storyboard"]:
        pasta = h._projeto(partes[3])
        cenas = ler_json(pasta / "direcao" / "cenas.json", []) or []
        return {"cenas": [{k: c.get(k) for k in ("n", "ini", "fim", "funcao", "estado", "tipo", "material")} for c in cenas],
                "sobre": [{k: o[k] for k in ("ini", "fim")} for o in ler_json(pasta / "direcao" / "sobreposicoes.json", []) or []],
                "guias": ler_json(pasta / "direcao" / "guias.json")}
    return None


def previa_montagem(pasta: Path, ritmo: dict | None) -> dict:
    """Painel de montagem (tela 10): a linha do tempo calculada sobre o áudio real, sem IA, e o custo das imagens geradas."""
    from ...nucleo.producao import ritmo as rt
    from ...nucleo.midia.geracao import custo_imagens
    e = Projeto(pasta).entrada
    if e.get("formato") == "9:16":
        raise ValueError("O painel de montagem é dos vídeos longos (16:9).")
    c, avisos = rt.validar(direcao.para_painel(dict(ritmo or e.get("ritmo") or {}), e))
    tempos = ler_json(pasta / "tempos" / "tempos.json")
    if not tempos:
        return {"ritmo": c, "avisos": avisos, "sem_audio": True}
    pl = rt.previa(tempos["palavras"], tempos["duracao"], c)
    gerar = sum(1 for tk in pl["takes"] if rt.TIPOS[tk["material"]][0] == "ia")
    texto = (ler_json(pasta / "roteiro.json") or {}).get("texto") or ""
    blocos = sugestao.por_bloco([{"n": i, **tk} for i, tk in enumerate(pl["takes"])], texto, (e.get("motion") or {}).get("estilos") or [])
    pl["estilos"] = [{"ini": tk["ini"], "fim": tk["fim"], "estilo": blocos[i]} for i, tk in enumerate(pl["takes"]) if i in blocos]
    return {"ritmo": c, "avisos": avisos + pl.pop("avisos"), "plano": pl, "custo": custo_imagens(gerar)}


def POST(partes, dados, h):
    if len(partes) == 4 and partes[:3] == ["api", "direcao", "montagem"]:
        return previa_montagem(h._projeto(partes[3]), dados.get("ritmo"))
    if len(partes) == 4 and partes[:3] == ["api", "direcao", "estilos"]:  # 10 estilos sugeridos (SigLIP na GPU, sem tokens)
        pasta = h._projeto(partes[3])
        return {"sugestoes": sugestao.sugerir(pasta, Projeto(pasta).entrada, bool(dados.get("forcar")), bool(dados.get("referencia")))}
    if len(partes) == 4 and partes[:2] == ["api", "direcao"] and partes[2] in ("dividir", "limite"):
        pasta = h._projeto(partes[3])
        cenas, pal = _plano(pasta)
        n = int(dados.get("n", -1))
        if partes[2] == "dividir":
            return _gravar(pasta, dividir(cenas, pal, n), f"plano adicionado: cena {n + 1} dividida em duas")
        t = float(dados.get("t"))
        if t != t:  # NaN
            raise ValueError("Tempo inválido.")
        return _gravar(pasta, mover_limite(cenas, pal, n, t), f"limite entre as cenas {n + 1} e {n + 2} movido para {t:.1f} s")
    return None
