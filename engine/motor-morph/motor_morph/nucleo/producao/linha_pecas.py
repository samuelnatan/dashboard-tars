# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Peças da linha do tempo por bloco: os blocos do diretor (tamanho variável: ele divide o roteiro sem quebrar a
narração), as mídias de cada cena e os motions por cima. Regerar ou trocar uma peça muda só aquela cena; a produção
retomada refaz só o que mudou (mídia → render da cena → junta com o FFmpeg) e a linha do tempo recebe o resultado.
Usa as funções que já existem (recusados da mídia, semente da imagem, cenas por bloco via blocos.alvo)."""
from __future__ import annotations

import random
import time

from ..projeto import Projeto
from ..util import FPS, gravar_json, ler_json, sha


def _q(s) -> int:
    return int(round(float(s or 0) * FPS))


def pecas(p) -> dict:
    """O que a tela mostra por bloco: blocos (de, ate em quadros), mídia de cada cena e motions por cima."""
    from . import blocos  # noqa: F811
    from .direcao import MODELOS_MOTION
    cenas = ler_json(p.caminho("direcao", "cenas.json"), []) or []
    midia = {m["n"]: m for m in ler_json(p.caminho("midia", "midia.json"), []) or []}
    sobre = ler_json(p.caminho("direcao", "sobreposicoes.json"), []) or []
    try:
        bs = blocos.ler(p) if blocos.ligado(p) else []
    except Exception:
        bs = []
    out_b, t = [], 0.0
    for k, b in enumerate(bs):  # blocos por ideia: tamanho variável, rótulo = a ideia (quando a direção marca)
        d = b.get("duracao") or (b.get("caracteres") or 0) / 900 * 60
        t = b["inicio_s"] if b.get("inicio_s") is not None else t
        out_b.append({"k": k + 1, "id": b.get("texto_sha") or k + 1, "ideia": (b.get("ideia") or "")[:60], "de": _q(t), "ate": _q(b["fim_s"]) if b.get("fim_s") is not None else _q(t + d),
                      "estado": b.get("estado"), "decisao": b.get("decisao"), "estimado": not b.get("duracao")})
        t += d
    midias = {}
    for c in cenas:
        m = midia.get(c["n"], {})
        f = m.get("fonte") or {}
        tipo = m.get("tipo") or c.get("tipo")
        midias[c["n"]] = {"tipo": tipo, "meio": m.get("meio"), "provedor": f.get("provedor"), "minis": miniaturas(p, c["n"], m),
                          "classe": "motion" if tipo == "motion" or m.get("meio") == "motion" else "ia" if tipo == "ia"
                          else "video" if m.get("meio") == "video" or (c.get("preferir_video") and not m) else "foto",
                          "descricao": (c.get("descricao") or "")[:160], "pode_regerar": tipo in ("estoque", "ia")}
    motions = [{"i": i, "cena": o.get("cena"), "de": _q(o.get("ini")), "ate": _q(o.get("fim")), "modelo": (o.get("motion") or {}).get("modelo"),
                "texto": _texto(o.get("motion") or {})} for i, o in enumerate(sobre)]
    from ..config import cfg
    c = cfg()  # bancos de imagem com chave neste PC (sem chave a busca volta vazia: a tela avisa em vez de "nada achado")
    bancos = [{"id": "pixabay", "nome": "Pixabay", "chave": bool(c.get("pixabay_chave"))}, {"id": "pexels", "nome": "Pexels", "chave": bool(c.get("pexels_chave"))},
              {"id": "unsplash", "nome": "Unsplash", "chave": bool(c.get("unsplash_chave"))},
              {"id": "europeana", "nome": "Europeana", "chave": bool(c.get("europeana_chave"))},
              {"id": "wikimedia", "nome": "Wikimedia", "chave": True}]
    bancos.sort(key=lambda b: not b["chave"])
    return {"blocos": out_b, "midias": midias, "motions": motions, "bancos": bancos, "so_voz": "so_voz" in getattr(blocos, "DESDE", ()),
            "modelos": [{"id": k, "nome": v, "cabe": [m["i"] for m in motions if _cabe(k, sobre[m["i"]].get("motion") or {})]}
                        for k, v in MODELOS_MOTION.items()]}


FIGURAS = (".jpg", ".jpeg", ".png", ".webp")


def miniaturas(p, n: int, m: dict | None = None) -> list[str]:
    """Imagens que a mídia da cena já tem (nada é gerado): os quadros do vídeo escolhido (conferência de nitidez), a
    imagem escolhida ou gerada, ou a folha de quadros. Caminhos dentro do projeto."""
    from .blocos import alvo
    m = m or {}
    try:
        pasta, nb = alvo(p.pasta, n)
    except Exception:
        pasta, nb = p.pasta, n
    arq = str(m.get("arquivo") or "").replace("\\", "/")
    for base, d in ((pasta, f"midia/{nb:03d}"), (p.pasta, f"midia/{n:03d}")):
        qs = sorted((base / d).glob("quadro_*.jpg"), key=lambda f: int(f.stem.split("_")[-1]) if f.stem.split("_")[-1].isdigit() else 0)
        if qs and m.get("meio") != "foto":
            try:
                return [f.relative_to(p.pasta).as_posix() for f in qs]
            except ValueError:
                pass
    nomes = ("escolhido.jpg", "midia.jpg", "folha.jpg")
    candidatos = ([(pasta, arq)] if arq.lower().endswith(FIGURAS) and ":" not in arq else []) +         [(pasta, f"midia/{nb:03d}/{x}") for x in nomes] + [(p.pasta, f"midia/{n:03d}/{x}") for x in nomes]
    for base, rel in candidatos:
        f = base / rel
        if f.is_file():
            try:
                return [f.relative_to(p.pasta).as_posix()]
            except ValueError:  # fora da pasta do projeto: a tela não serve
                continue
    return []


def _texto(m: dict) -> str:
    return " · ".join(str(m[k]) for k in ("texto", "valor", "rotulo", "autor") if m.get(k))[:80]


# o que cada modelo precisa para não aparecer vazio na tela
_PRECISA = {"palavra_chave": ("texto",), "numero": ("valor",), "data": ("valor",), "citacao": ("texto",), "lista": ("itens",),
            "comparacao": ("valor", "valor_b"), "local": ("texto",)}


def _convertido(modelo: str, m: dict) -> dict:
    """Leva os textos que já existem para os campos do modelo novo (nada inventado: só reaproveita)."""
    n = {**m, "modelo": modelo}
    if not n.get("texto"):
        n["texto"] = m.get("rotulo") or m.get("valor") or ""
    return n


def _cabe(modelo: str, m: dict) -> bool:
    n = _convertido(modelo, m)
    return all(n.get(k) for k in _PRECISA.get(modelo, ()))


def _gravar_direcao(pasta, cenas=None, sobre=None, o_que=""):
    if cenas is not None:
        gravar_json(pasta / "direcao" / "cenas.json", cenas)
    if sobre is not None:
        gravar_json(pasta / "direcao" / "sobreposicoes.json", sobre)
    cenas = ler_json(pasta / "direcao" / "cenas.json", []) or []
    sobre = ler_json(pasta / "direcao" / "sobreposicoes.json", []) or []
    pr = Projeto(pasta)
    if pr.m["etapas"].get("direcao", {}).get("status") == "ok":
        pr.m["etapas"]["direcao"]["hash_saida"] = sha(repr((cenas, sobre)))  # mesma fórmula de edicao.salvar_cena
    pr.m.setdefault("historico", []).append({"quando": time.strftime("%Y-%m-%d %H:%M"), "o_que": f"linha do tempo: {o_que}"})
    pr.salvar()


def regerar_midia(pasta, n: int) -> str:
    """A IA troca sozinha a mídia da cena n: banco = recusa o material atual e busca outro; imagem gerada = outra semente."""
    from .blocos import alvo
    from .qualidade import recusado
    pasta_b, nb = alvo(pasta, n)
    cenas = ler_json(pasta_b / "direcao" / "cenas.json", []) or []
    c = next((x for x in cenas if x["n"] == nb), None)
    if not c:
        raise ValueError("Cena não encontrada.")
    m = next((x for x in ler_json(pasta_b / "midia" / "midia.json", []) or [] if x["n"] == nb), {}) or {}
    tipo = m.get("tipo") or c.get("tipo")
    if tipo == "estoque":
        f = m.get("fonte") or {}
        if not f.get("id"):
            raise ValueError("Esta cena não tem material de banco para trocar: use Trocar e escolha você.")
        c["recusados"] = [*c.get("recusados", []), recusado(f.get("provedor", ""), f["id"])]
        feito = f"cena {n + 1}: material recusado, a mídia busca outro"
    elif tipo == "ia":
        c["revisor_tentativas"] = int(c.get("revisor_tentativas") or 0) + 1  # a semente da imagem muda com ele
        feito = f"cena {n + 1}: imagem gerada de novo (outra semente)"
    else:
        raise ValueError("Esta cena é de motion inteiro: troque o motion dela.")
    _gravar_direcao(pasta_b, cenas, o_que=feito)
    return feito


def _sobre_alvo(pasta, i: int):
    """Motion i do vídeo juntado → (pasta do bloco, lista do bloco, índice lá dentro)."""
    from .blocos import alvo
    sobre = ler_json(pasta / "direcao" / "sobreposicoes.json", []) or []
    if not 0 <= i < len(sobre):
        raise ValueError("Esse motion não existe mais: atualize a tela.")
    o = sobre[i]
    pasta_b, nb = alvo(pasta, o.get("cena"))
    if pasta_b == pasta:
        return pasta, sobre, i
    lista = ler_json(pasta_b / "direcao" / "sobreposicoes.json", []) or []
    j = next((j for j, x in enumerate(lista) if x.get("cena") == nb and x.get("motion") == o.get("motion")), None)
    if j is None:
        raise ValueError("Não achei esse motion no bloco dele: refaça o bloco.")
    return pasta_b, lista, j


def trocar_motion(pasta, i: int, modelo: str | None = None, sortear: bool = False, remover: bool = False) -> str:
    """Troca o modelo do motion i (escolhido, ou sorteado entre os que cabem com os textos que ele já tem) ou tira ele."""
    from .direcao import MODELOS_MOTION
    pasta_b, lista, j = _sobre_alvo(pasta, int(i))
    m = lista[j].get("motion") or {}
    if remover:
        lista.pop(j)
        feito = f"motion {i + 1} tirado"
    else:
        if sortear:
            opcoes = [k for k in MODELOS_MOTION if k != m.get("modelo") and _cabe(k, m)]
            if not opcoes:
                raise ValueError("Nenhum outro modelo cabe com os textos deste motion.")
            modelo = random.choice(opcoes)
        if modelo not in MODELOS_MOTION:
            raise ValueError(f"Modelo de motion desconhecido. Use um destes: {', '.join(MODELOS_MOTION)}.")
        if not _cabe(modelo, m):
            raise ValueError(f"O modelo {modelo} precisa de dados que este motion não tem.")
        lista[j] = {**lista[j], "motion": _convertido(modelo, m)}
        feito = f"motion {i + 1} virou {modelo}"
    _gravar_direcao(pasta_b, sobre=lista, o_que=feito)
    return feito
