# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Linha do tempo interativa do projeto (sala limpa: só a especificação do MOTOR MORPH, escrita com palavras próprias).

Um documento por projeto (<projeto>/linha_do_tempo.json): trilhas e clipes em quadros inteiros. Nasce da montagem
(cenas renderizadas, voz por bloco, efeitos sonoros, música) e, depois de editado, comanda o "Montar de novo".
A tela (rotas_linha.py) e a IA (mcp.py) chamam as MESMAS operações daqui; quem decide as regras é este arquivo:
  1. dois clipes da mesma trilha nunca se sobrepõem depois de uma edição;
  2. nada começa antes do quadro 0;
  3. clipe de mídia não estica além da fonte (imagem, título, motion e cor podem);
  4. trilha trancada recusa mover, aparar, apagar e soltar coisa nela;
  5. o arquivo lido é não confiável: validar e consertar/descartar em vez de travar.
Desfazer por fotografia do documento inteiro (memória do servidor); versões e proposta da IA ficam em disco.
"""
from __future__ import annotations

import copy
import json
import threading
import time
from pathlib import Path

from ..util import FPS, RESPIRO_S, gravar_json, ler_json, sha

FORMATO = 1
ARQ, ARQ_PROPOSTA, PASTA_VERSOES = "linha_do_tempo.json", "linha_proposta.json", "linha_versoes"
HIST_MAX = 120          # passos de desfazer guardados por projeto
PROJ_MAX = 6            # projetos com desfazer na memória (o parado há mais tempo sai)
AUTO_MIN_S = 5 * 60     # versão automática no máximo a cada 5 min
AUTO_MAX = 20           # versões automáticas guardadas (as manuais nunca saem)
FOLGA_MS = 60           # respiro: o corte pela fala pega um pouco do silêncio de cada lado
PAUSA_MIN_MS = 150      # intervalo entre palavras que conta como pausa
TIPOS_TRILHA = ("video", "audio", "legenda")
TIPO_DA_TRILHA = {"video": "video", "imagem": "video", "titulo": "video", "motion": "video", "cor": "video",
                  "audio": "audio", "som": "audio"}
ELASTICOS = {"imagem", "titulo", "motion", "cor", "som"}  # sem fim de fonte (som sintetizado: o motor decide o tamanho)
CAMPOS_CLIPE = ("id", "trilha", "inicio", "dur", "nome", "tipo", "midia", "entrada", "volume", "velocidade",
                "fade_in", "fade_out", "origem", "estado", "fonte_q")
CAMPOS_TRILHA = ("id", "tipo", "nome", "escondida", "muda", "trancada", "recolhida", "papel", "abaixa_db")


class ErroLinha(ValueError):
    """Edição recusada pelas regras: não muda nada e não entra no desfazer."""


_travas: dict[str, threading.Lock] = {}
_HIST: dict[str, dict] = {}  # pasta -> {"desfazer": [docs], "refazer": [docs]} (só na memória, como pede a espec)


def _trava(pasta) -> threading.Lock:
    return _travas.setdefault(str(pasta), threading.Lock())


def q(s: float) -> int:
    return int(round(float(s) * FPS))


# ---------------------------------------------------------------- intervalos [a, b) em quadros
def _unir(xs):
    out = []
    for a, b in sorted(x for x in xs if x[1] > x[0]):
        if out and a <= out[-1][1]:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return out


def _tirar(xs, ys):
    out = []
    for a, b in _unir(xs):
        for c, d in _unir(ys):
            if d <= a or c >= b:
                continue
            if c > a:
                out.append([a, c])
            a = max(a, d)
            if a >= b:
                break
        if a < b:
            out.append([a, b])
    return out


# ---------------------------------------------------------------- gerar a partir da produção
def _trilha(id_, tipo, nome, **extra):
    t = {"id": id_, "tipo": tipo, "nome": nome, "escondida": False, "muda": False, "trancada": False, "recolhida": False,
         "papel": None, "abaixa_db": 0}
    t.update(extra)
    return t


def _clipe(id_, trilha, inicio, dur, tipo, midia, nome="", entrada=0, **extra):
    c = {"id": id_, "trilha": trilha, "inicio": int(inicio), "dur": int(dur), "nome": nome, "tipo": tipo, "midia": midia,
         "entrada": int(entrada), "volume": 1.0, "velocidade": 1.0, "fade_in": 0, "fade_out": 0, "origem": {}, "estado": "pronto"}
    c.update(extra)
    return c


def assinatura(p) -> str:
    """O que a produção entregou por último (cenas renderizadas + voz): muda quando um bloco/plano/cena é refeito."""
    render = ler_json(p.caminho("render", "render.json"), []) or []
    voz = ler_json(p.caminho("audio", "voz.json"), {}) or {}
    return sha(repr(([(r.get("n"), r.get("quadros"), r.get("assinatura")) for r in render], voz.get("sha"), voz.get("duracao"))))


def gerar(p, render=None, eventos=None, musica=None) -> dict:
    """Documento novo, igual ao que a montagem de hoje faz: cenas em V1, voz (um clipe por bloco) em A1, efeitos em A2 e
    música em A3. Sem render ainda (produzindo), as cenas da direção entram como clipes 'na fila' sem mídia."""
    from ..util import dimensoes
    render = ler_json(p.caminho("render", "render.json"), []) if render is None else render
    cenas = {c.get("n"): c for c in (ler_json(p.caminho("direcao", "cenas.json"), []) or [])}
    voz = ler_json(p.caminho("audio", "voz.json"), {}) or {}
    tempos = ler_json(p.caminho("tempos", "tempos.json"), {}) or {}
    if eventos is None:
        eventos = ler_json(p.caminho("montagem", "efeitos.json"), []) or []
    W, H = dimensoes(p.entrada)
    acervo, clipes = {}, []
    trilhas = [_trilha("t_v1", "video", "Mídias"), _trilha("t_a1", "audio", "Voz", papel="fala"),
               _trilha("t_a2", "audio", "Efeitos"), _trilha("t_a3", "audio", "Música", papel="fundo", abaixa_db=-12)]
    try:
        from . import blocos as _b
        bs = _b.ler(p) if _b.ligado(p) else []
    except Exception:
        bs = []
    ini_bloco, t = [], 0.0
    for b in bs:  # blocos por ideia (a direção divide): o início vem do bloco quando ele já sabe (inicio_s)
        ini_bloco.append(b["inicio_s"] if b.get("inicio_s") is not None else t)
        t = ini_bloco[-1] + (b.get("duracao") or 0)
    da_juncao = {n: k + 1 for k, b in enumerate(bs) for n in b.get("cenas") or []}  # a junção diz as cenas de cada bloco
    bloco_de = lambda s: max([k + 1 for k, a in enumerate(ini_bloco) if a <= s + 1e-6] or [None])  # noqa: E731
    if render:
        for r in render:
            c = cenas.get(r.get("n"), {})
            mid = f"m_cena{int(r['n']):03d}"
            acervo[mid] = {"tipo": "video", "caminho": str(r["arquivo"]).replace("\\", "/"), "quadros": int(r["quadros"]),
                           "largura": W, "altura": H, "impressao": r.get("assinatura")}
            motion = bool(c.get("motion")) or "motion" in f"{c.get('tipo')} {c.get('meio') or ''}".lower()
            clipes.append(_clipe(f"c_cena{int(r['n']):03d}", "t_v1", int(r.get("f0", 0)), int(r["quadros"]), "video",  # motion já gravado na cena
                                 mid, (c.get("fala") or f"Cena {r['n'] + 1}")[:80],
                                 origem={"cena": r["n"], "bloco": da_juncao.get(r["n"]) or c.get("bloco") or bloco_de(c.get("ini", r.get("f0", 0) / FPS)), "motion": motion}))
    else:  # produzindo: a direção já sabe onde cada cena cai; a mídia chega depois
        for c in cenas.values():
            if c.get("fim") is None:
                continue
            a, b = q(c.get("ini") or 0), q(c["fim"])
            if b > a:
                clipes.append(_clipe(f"c_cena{int(c['n']):03d}", "t_v1", a, b - a, "video", None, (c.get("fala") or "")[:80],
                                     origem={"cena": c["n"], "bloco": da_juncao.get(c["n"]) or c.get("bloco") or bloco_de(c.get("ini") or 0)}, estado="gerando"))
    if voz.get("duracao"):
        acervo["m_voz"] = {"tipo": "audio", "caminho": "audio/narracao.wav", "quadros": q(voz["duracao"]), "impressao": voz.get("sha"),
                           "palavras": [{"t": w.get("t", ""), "ini_ms": int(round(w["ini"] * 1000)), "fim_ms": int(round(w["fim"] * 1000))}
                                        for w in tempos.get("palavras") or [] if w.get("fim") is not None],
                           "transcricao_velha": False}
        partes = [(q(a), q(a + (b.get("duracao") or 0)), k + 1) for k, (a, b) in enumerate(zip(ini_bloco, bs)) if b.get("duracao")]
        if not partes or partes[-1][1] < q(voz["duracao"]) - 1:
            partes = [(0, q(voz["duracao"]), None)]
        else:
            partes[-1] = (partes[-1][0], q(voz["duracao"]), partes[-1][2])  # o arredondamento não deixa sobra no fim
        for a, b, k in partes:
            clipes.append(_clipe(f"c_voz{k or 0}", "t_a1", a, b - a, "audio", "m_voz", f"Voz · bloco {k}" if k else "Narração", a,
                                 origem={"bloco": k} if k else {}))
    elif bs:  # voz chegando em blocos: cada bloco aparece com o estado dele
        for k, (a, b) in enumerate(zip(ini_bloco, bs)):
            d = b.get("duracao") or (b.get("caracteres") or 0) / 900 * 60
            if d > 0:
                clipes.append(_clipe(f"c_voz{k + 1}", "t_a1", q(a), max(1, q(d)), "audio", None, f"Voz · bloco {k + 1}",
                                     origem={"bloco": k + 1}, estado={"produzindo": "gerando", "falhou": "falhou"}.get(b.get("estado"), "fila")))
    for i, e in enumerate(eventos):
        som = e.get("som")
        mid = f"m_som_{som}" if som else f"m_ef{i:03d}"
        acervo.setdefault(mid, {"tipo": "som", "som": som} if som else {"tipo": "audio", "caminho": str(e.get("arquivo", "")).replace("\\", "/")})
        clipes.append(_clipe(f"c_ef{i:03d}", "t_a2", q(e.get("t", 0)), FPS // 2, "som" if som else "audio", mid, som or Path(str(e.get("arquivo", ""))).stem,
                             volume=round(10 ** ((e["ganho_db"]) / 20), 4) if e.get("ganho_db") is not None else 1.0))
    total = max([c["inicio"] + c["dur"] for c in clipes] or [0])
    if musica:
        acervo["m_musica"] = {"tipo": "audio", "caminho": str(musica).replace("\\", "/"), "quadros": None}
        clipes.append(_clipe("c_musica", "t_a3", 0, max(1, total), "som", "m_musica", Path(str(musica)).stem))  # o mixador repete/abaixa
    _resolver_sobrepostos(clipes)
    leg = (p.entrada.get("legenda") or "palavra")
    seq = {"id": "s1", "nome": "Principal", "trilhas": trilhas, "clipes": clipes, "transicoes": [], "marcadores": [],
           "legenda": {"ligada": leg != "nenhuma", "estilo": leg}}
    return {"formato": FORMATO, "qps": FPS, "largura": W, "altura": H, "encaixe": "faixas", "versao": 0, "editado": False,
            "sincronia": True, "gerado_de": assinatura(p), "gerado_em": time.strftime("%Y-%m-%d %H:%M:%S"),
            "editavel": bool(render), "acervo": acervo, "sequencias": [seq], "aberta": "s1"}


def _resolver_sobrepostos(clipes):
    """Efeitos muito próximos da produção (meio segundo de largura na tela) não podem se sobrepor: encurta o anterior."""
    por = {}
    for c in sorted(clipes, key=lambda c: (c["trilha"], c["inicio"])):
        ant = por.get(c["trilha"])
        if ant and ant["inicio"] + ant["dur"] > c["inicio"] and ant["tipo"] == "som" and c["tipo"] == "som":
            ant["dur"] = max(1, c["inicio"] - ant["inicio"])
        por[c["trilha"]] = c


# ---------------------------------------------------------------- ler (não confiável), gravar
def validar(doc) -> tuple[dict | None, list[str]]:
    """Conserta ou descarta o que não presta; nunca levanta. Formato mais novo que este MOTOR MORPH: só leitura."""
    av = []
    if not isinstance(doc, dict) or not isinstance(doc.get("sequencias"), list) or not doc["sequencias"]:
        return None, ["linha do tempo ilegível: refeita a partir da produção"]
    if int(doc.get("formato") or 0) > FORMATO:
        doc["somente_leitura"] = True
        return doc, [f"linha do tempo gravada por um MOTOR MORPH mais novo (formato {doc.get('formato')}): aberta só para ver"]
    doc.setdefault("qps", FPS)
    doc["acervo"] = doc.get("acervo") if isinstance(doc.get("acervo"), dict) else {}
    for k in ("versao",):
        doc[k] = int(doc.get(k) or 0)
    doc.setdefault("sincronia", True)
    doc.setdefault("editavel", True)
    seqs = []
    for s in doc["sequencias"]:
        if not isinstance(s, dict):
            av.append("sequência inválida ignorada")
            continue
        trs, ids = [], set()
        for t in s.get("trilhas") or []:
            if not isinstance(t, dict) or t.get("tipo") not in TIPOS_TRILHA or not t.get("id") or t["id"] in ids:
                av.append("trilha inválida ignorada")
                continue
            ids.add(t["id"])
            trs.append({**_trilha(t["id"], t["tipo"], str(t.get("nome") or "Trilha")[:40]), **{k: t[k] for k in CAMPOS_TRILHA if k in t}})
        if not any(t["tipo"] == "video" for t in trs):
            trs.insert(0, _trilha("t_v1", "video", "Cenas") if "t_v1" not in ids else _trilha(f"t_v{len(trs) + 1}", "video", "Vídeo"))
        tipo_tr = {t["id"]: t["tipo"] for t in trs}
        cls, cids = [], set()
        for c in s.get("clipes") or []:
            try:
                if not isinstance(c, dict) or c.get("trilha") not in tipo_tr:
                    raise ValueError("clipe sem trilha")
                c = {k: c[k] for k in CAMPOS_CLIPE if k in c}
                c["inicio"], c["dur"] = int(c.get("inicio", 0)), int(c.get("dur", 0))
                if c["inicio"] < 0:
                    av.append(f"clipe {c.get('id')} começava antes do zero: foi para o zero")
                    c["inicio"] = 0
                if c["dur"] < 1:
                    raise ValueError("clipe sem duração")
                if not c.get("id") or c["id"] in cids:
                    c["id"] = f"c_{sha(repr((c, len(cls))))[:8]}"
                cids.add(c["id"])
                base = _clipe(c["id"], c["trilha"], c["inicio"], c["dur"], c.get("tipo") or tipo_tr[c["trilha"]], c.get("midia"))
                base.update(c)
                base["entrada"] = max(0, int(base.get("entrada") or 0))
                base["volume"] = min(4.0, max(0.0, float(base.get("volume", 1))))
                base["velocidade"] = min(4.0, max(0.25, float(base.get("velocidade") or 1)))
                base["fade_in"] = max(0, min(base["dur"], int(base.get("fade_in") or 0)))
                base["fade_out"] = max(0, min(base["dur"], int(base.get("fade_out") or 0)))
                base["origem"] = base.get("origem") if isinstance(base.get("origem"), dict) else {}
                if base.get("midia") is not None and base["midia"] not in doc["acervo"]:
                    av.append(f"clipe {base['id']}: mídia sumiu do acervo")
                    base["estado"] = "falhou"
                cls.append(base)
            except (TypeError, ValueError) as e:
                av.append(f"clipe ignorado ({e})")
        seqs.append({"id": str(s.get("id") or f"s{len(seqs) + 1}"), "nome": str(s.get("nome") or "Sequência")[:40], "trilhas": trs,
                     "clipes": cls, "transicoes": s.get("transicoes") if isinstance(s.get("transicoes"), list) else [],
                     "marcadores": s.get("marcadores") if isinstance(s.get("marcadores"), list) else [],
                     "legenda": s.get("legenda") if isinstance(s.get("legenda"), dict) else {"ligada": True, "estilo": "palavra"}})
    if not seqs:
        return None, av + ["nenhuma sequência válida: refeita a partir da produção"]
    doc["sequencias"] = seqs
    if doc.get("aberta") not in [s["id"] for s in seqs]:
        doc["aberta"] = seqs[0]["id"]
    return doc, av


def _ler_ou_nada(arq):
    """Arquivo ausente ou com defeito (cortado por queda, disco cheio): None. Um arquivo estragado ao lado da linha do
    tempo (versão, proposta) não pode derrubar a tela nem a montagem."""
    try:
        return ler_json(arq, None)
    except ValueError:
        return None


def ler(p, gerar_se_faltar: bool = True) -> tuple[dict, list[str]]:
    """Documento do projeto (validado) e avisos. Sem arquivo: gera da produção (não grava até a primeira edição)."""
    try:
        bruto = ler_json(p.pasta / ARQ, None)
    except ValueError:  # JSON quebrado (editado à mão, disco cheio): refaz da produção e avisa
        bruto = "ilegível"
    doc, av = validar(bruto) if bruto is not None else (None, [])
    if doc is None:
        if not gerar_se_faltar:
            raise ErroLinha("Este projeto ainda não tem linha do tempo.")
        doc = gerar(p)
    elif not doc.get("editado") and doc.get("gerado_de") != assinatura(p):  # sem edição: acompanha a produção refeita
        novo = gerar(p)
        novo["versao"] = doc["versao"]
        doc = novo
    elif doc.get("editado") and doc.get("gerado_de") != assinatura(p):
        av.append("a produção refez cenas ou voz depois da sua edição: confira os clipes (ou Recomeçar da produção)")
        _reconciliar(p, doc)
    return doc, av


def _reconciliar(p, doc):
    """Produção refeita por cima de uma edição: atualiza o tamanho das fontes, apara o que passou do fim e marca a
    transcrição velha se a voz mudou. A edição do usuário fica."""
    novo = gerar(p)
    for mid, item in novo["acervo"].items():
        velho = doc["acervo"].get(mid)
        if velho and velho.get("impressao") != item.get("impressao"):
            if mid == "m_voz":
                item["transcricao_velha"] = True
                item["apagadas"], item["pausas"] = velho.get("apagadas", []), velho.get("pausas", {})
            doc["acervo"][mid] = item
        elif not velho:
            doc["acervo"][mid] = item
    for s in doc["sequencias"]:
        for c in s["clipes"]:
            fonte = (doc["acervo"].get(c.get("midia")) or {}).get("quadros")
            if fonte and c["tipo"] not in ELASTICOS and c["entrada"] + c["dur"] * c["velocidade"] > fonte:
                c["dur"] = max(1, int((fonte - c["entrada"]) / c["velocidade"]))
    doc["gerado_de"] = assinatura(p)


def gravar(p, doc) -> None:
    if doc.get("somente_leitura"):
        raise ErroLinha("Linha do tempo de um MOTOR MORPH mais novo: não dá para gravar por cima.")
    gravar_json(p.pasta / ARQ, doc)


def seq_aberta(doc) -> dict:
    return next(s for s in doc["sequencias"] if s["id"] == doc["aberta"])


# ---------------------------------------------------------------- consultas
def apelidos(seq) -> dict:
    """V1, V2, A1…: calculados da ordem (de baixo para cima no vídeo, de cima para baixo no áudio), nunca guardados."""
    out, n = {}, {"video": 0, "audio": 0, "legenda": 0}
    vids = [t for t in seq["trilhas"] if t["tipo"] == "video"]
    for t in reversed(vids):
        n["video"] += 1
        out[t["id"]] = f"V{n['video']}"
    for t in seq["trilhas"]:
        if t["tipo"] != "video":
            n[t["tipo"]] += 1
            out[t["id"]] = ("A" if t["tipo"] == "audio" else "L") + str(n[t["tipo"]])
    return out


def _tr(seq, tid):
    t = next((t for t in seq["trilhas"] if t["id"] == tid), None)
    if not t:
        raise ErroLinha(f"Trilha {tid} não existe.")
    return t


def _cl(seq, cid):
    c = next((c for c in seq["clipes"] if c["id"] == cid), None)
    if not c:
        raise ErroLinha(f"Clipe {cid} não existe.")
    return c


def _fim(c):
    return c["inicio"] + c["dur"]


def duracao(doc) -> int:
    s = seq_aberta(doc)
    return max([_fim(c) for c in s["clipes"]] or [0])


def _livre(seq, c, ignorar=()):
    t = _tr(seq, c["trilha"])
    for o in seq["clipes"]:
        if o is not c and o["id"] not in ignorar and o["trilha"] == c["trilha"] and o["inicio"] < _fim(c) and c["inicio"] < _fim(o):
            return o
    return None


def _pode(doc):
    if doc.get("somente_leitura"):
        raise ErroLinha("Linha do tempo aberta só para ver.")
    if not doc.get("editavel", True):
        raise ErroLinha("A linha do tempo edita depois da primeira montagem (as cenas ainda estão sendo feitas).")


def _editavel(doc, seq, c=None, trilha=None):
    if doc.get("somente_leitura"):
        raise ErroLinha("Linha do tempo aberta só para ver.")
    if not doc.get("editavel", True):
        raise ErroLinha("A linha do tempo edita depois da primeira montagem (as cenas ainda estão sendo feitas).")
    if c is not None and c.get("estado") not in (None, "pronto"):
        raise ErroLinha(f"O clipe “{c.get('nome') or c['id']}” ainda está {c.get('estado')}: edita quando ficar pronto.")
    t = _tr(seq, trilha or c["trilha"])
    if t["trancada"]:
        raise ErroLinha(f"A trilha {t['nome']} está trancada.")
    return t


def _fonte(doc, c):
    item = doc["acervo"].get(c.get("midia")) or {}
    return None if c["tipo"] in ELASTICOS else item.get("quadros")


def _novo_id(seq, base):
    ids, n = {c["id"] for c in seq["clipes"]}, 2
    while f"{base}_{n}" in ids:
        n += 1
    return f"{base}_{n}"


# ---------------------------------------------------------------- operações (mutam a sequência aberta; ErroLinha = recusa)
def op_mover(doc, clipes, delta=None, inicio=None, trilha=None):
    """Move um clipe ou a seleção pelo mesmo deslocamento; caindo em cima de outro clipe, encosta no vizinho. Mudar de
    trilha: só para trilha do mesmo tipo e destrancada (com seleção de uma trilha só)."""
    seq = seq_aberta(doc)
    cs = [_cl(seq, i) for i in ([clipes] if isinstance(clipes, str) else clipes)]
    if not cs:
        raise ErroLinha("Nada selecionado para mover.")
    for c in cs:
        _editavel(doc, seq, c)
    if trilha:
        destino = _editavel(doc, seq, trilha=trilha)
        if len({c["trilha"] for c in cs}) > 1:
            raise ErroLinha("Para trocar de trilha, selecione clipes de uma trilha só.")
        if any(TIPO_DA_TRILHA.get(c["tipo"], c["tipo"]) != destino["tipo"] for c in cs):
            raise ErroLinha(f"Clipe de {cs[0]['tipo']} não entra numa trilha de {destino['tipo']}.")
    d = int(delta) if delta is not None else int(inicio) - min(c["inicio"] for c in cs) if inicio is not None else 0
    tr = trilha or None
    ids = {c["id"] for c in cs}
    outros = [o for o in seq["clipes"] if o["id"] not in ids]

    def conflitos(dd):
        out = []
        for c in cs:
            a, b, t = c["inicio"] + dd, _fim(c) + dd, tr or c["trilha"]
            if a < 0:
                out.append((c, None))
            out += [(c, o) for o in outros if o["trilha"] == t and o["inicio"] < b and a < _fim(o)]
        return out

    if conflitos(d):  # encosta: tenta os deslocamentos que deixam cada clipe colado antes/depois do que ele tocou
        cand = {-min(c["inicio"] for c in cs)}
        for c, o in conflitos(d):
            if o is not None:
                cand |= {o["inicio"] - _fim(c), _fim(o) - c["inicio"]}
        cand = sorted((x for x in cand if not conflitos(x)), key=lambda x: abs(x - d))
        if not cand:
            raise ErroLinha("Não cabe ali: o lugar está ocupado.")
        d = cand[0]
    for c in cs:
        c["inicio"] += d
        if tr:
            c["trilha"] = tr
    return {"delta": d}


def op_aparar(doc, clipe, lado, quadro):
    """Puxa a borda: a esquerda mexe no início e no ponto de entrada juntos; a direita só na duração. Para no vizinho, no
    zero e no fim da fonte (o resultado devolvido é exatamente o que fica)."""
    seq = seq_aberta(doc)
    c = _cl(seq, clipe)
    _editavel(doc, seq, c)
    quadro, v, fonte = int(quadro), c["velocidade"], _fonte(doc, c)
    viz = [o for o in seq["clipes"] if o is not c and o["trilha"] == c["trilha"]]
    if lado == "esq":
        limite = max([_fim(o) for o in viz if _fim(o) <= c["inicio"]] + [0])
        limite = max(limite, c["inicio"] - int(c["entrada"] / v)) if fonte is not None or c["entrada"] else limite
        novo = min(max(quadro, limite), _fim(c) - 1)
        c["entrada"] = max(0, c["entrada"] + int(round((novo - c["inicio"]) * v)))
        c["dur"] -= novo - c["inicio"]
        c["inicio"] = novo
    elif lado == "dir":
        limite = min([o["inicio"] for o in viz if o["inicio"] >= _fim(c)] + [10 ** 9])
        if fonte is not None:
            limite = min(limite, c["inicio"] + int((fonte - c["entrada"]) / v))
        novo = max(min(quadro, limite), c["inicio"] + 1)
        c["dur"] = novo - c["inicio"]
    else:
        raise ErroLinha("Lado deve ser 'esq' ou 'dir'.")
    c["fade_in"], c["fade_out"] = min(c["fade_in"], c["dur"]), min(c["fade_out"], c["dur"])
    return {"inicio": c["inicio"], "dur": c["dur"], "entrada": c["entrada"]}


def op_dividir(doc, clipe, quadro, novo_id=None):
    """Corta o clipe no quadro; o segundo pedaço continua a mídia de onde o primeiro parou (motion continua)."""
    seq = seq_aberta(doc)
    c = _cl(seq, clipe)
    _editavel(doc, seq, c)
    quadro = int(quadro)
    if not c["inicio"] < quadro < _fim(c):
        raise ErroLinha("O corte tem que cair dentro do clipe.")
    b = copy.deepcopy(c)
    b["id"] = novo_id or _novo_id(seq, c["id"])
    b["inicio"], b["dur"] = quadro, _fim(c) - quadro
    b["entrada"] = c["entrada"] + int(round((quadro - c["inicio"]) * c["velocidade"]))
    c["dur"] = quadro - c["inicio"]
    c["fade_out"], b["fade_in"] = 0, 0
    b["fade_out"], c["fade_in"] = min(b["fade_out"], b["dur"]), min(c["fade_in"], c["dur"])
    seq["clipes"].insert(seq["clipes"].index(c) + 1, b)
    return {"novo": b["id"]}


def _deslocar(seq, trilhas, desde, d):
    for o in seq["clipes"]:
        if o["trilha"] in trilhas and o["inicio"] >= desde:
            o["inicio"] += d


def op_cortar_trecho(doc, a, b):
    """Tira o trecho [a, b) do programa em todas as trilhas destrancadas e puxa o resto para trás (apagar texto = apagar
    vídeo; apagar e fechar com sincronia)."""
    seq = seq_aberta(doc)
    _pode(doc)
    a, b = int(a), int(b)
    if b <= a or a < 0:
        raise ErroLinha("Trecho vazio.")
    livres = {t["id"] for t in seq["trilhas"] if not t["trancada"]}
    for c in list(seq["clipes"]):
        if c["trilha"] not in livres or _fim(c) <= a or c["inicio"] >= b:
            continue
        if c.get("estado") not in (None, "pronto"):
            raise ErroLinha(f"O clipe “{c.get('nome') or c['id']}” ainda está {c.get('estado')}: o corte espera ele ficar pronto.")
        if c["inicio"] < a and _fim(c) > b:  # o trecho cai no meio: vira dois pedaços colados
            op_dividir(doc, c["id"], b)
            c["dur"] = a - c["inicio"]
        elif c["inicio"] < a:
            c["dur"] = a - c["inicio"]
        elif _fim(c) > b:
            corte = b - c["inicio"]
            c["entrada"] += int(round(corte * c["velocidade"]))
            c["inicio"], c["dur"] = b, c["dur"] - corte
        else:
            seq["clipes"].remove(c)
    _deslocar(seq, livres, b, a - b)
    return {"tirou": b - a}


def op_inserir_trecho(doc, t, n, voz=None):
    """Devolve n quadros no ponto t do programa em todas as trilhas destrancadas: quem estava depois anda para frente e o
    clipe que terminava em t continua a mídia dele (desfaz um corte). voz={midia, entrada}: o pedaço da fala devolvido."""
    seq = seq_aberta(doc)
    t, n = int(t), int(n)
    if n <= 0:
        return {"devolveu": 0}
    if voz and voz.get("midia") not in doc["acervo"]:
        raise ErroLinha("Essa mídia não existe no acervo.")
    livres = {x["id"] for x in seq["trilhas"] if not x["trancada"]}
    for c in list(seq["clipes"]):
        if c["trilha"] in livres and c["inicio"] < t < _fim(c):
            op_dividir(doc, c["id"], t)
    _deslocar(seq, livres, t, n)
    for c in list(seq["clipes"]):
        if c["trilha"] not in livres or _fim(c) != t:
            continue
        if voz and c.get("midia") == voz["midia"]:
            continue
        prox = next((o for o in seq["clipes"] if o["trilha"] == c["trilha"] and o["inicio"] == t + n), None)
        fonte = _fonte(doc, c)
        folga = n if prox is None or prox.get("midia") != c.get("midia") else (prox["entrada"] - c["entrada"]) / c["velocidade"] - c["dur"]
        if fonte is not None:
            folga = min(folga, (fonte - c["entrada"]) / c["velocidade"] - c["dur"])
        if folga >= n:
            c["dur"] += n
    if voz:
        trilha = next((c["trilha"] for c in seq["clipes"] if c.get("midia") == voz["midia"]), None) or _papel_fala(seq)
        seq["clipes"].append(_clipe(_novo_id(seq, "c_voz"), trilha, t, n, "audio", voz["midia"], "Voz", voz["entrada"]))
    _juntar(seq)
    return {"devolveu": n}


def _juntar(seq):
    """Pedaços colados da mesma mídia que continuam a fonte viram um clipe só (dividir + desfazer = igual)."""
    seq["clipes"].sort(key=lambda c: (c["trilha"], c["inicio"]))
    out = []
    for c in seq["clipes"]:
        a = out[-1] if out else None
        if (a and a["trilha"] == c["trilha"] and _fim(a) == c["inicio"] and a.get("midia") and a.get("midia") == c.get("midia")
                and a["velocidade"] == c["velocidade"] == 1.0 and a["entrada"] + a["dur"] == c["entrada"]
                and a["volume"] == c["volume"] and not a["fade_out"] and not c["fade_in"] and a.get("estado") == c.get("estado")
                and a.get("origem") == c.get("origem")):
            a["dur"] += c["dur"]
            a["fade_out"] = c["fade_out"]
        else:
            out.append(c)
    seq["clipes"][:] = out


def _papel_fala(seq):
    return next((t["id"] for t in seq["trilhas"] if t["tipo"] == "audio" and t.get("papel") == "fala"), None) or \
        next((t["id"] for t in seq["trilhas"] if t["tipo"] == "audio"), None)


def op_apagar(doc, clipes, fechar=False):
    """Apaga (deixa buraco) ou apaga e fecha o buraco. Com a sincronia ligada (padrão), fechar tira o mesmo trecho de
    todas as trilhas, para a voz não descolar da imagem."""
    seq = seq_aberta(doc)
    cs = [_cl(seq, i) for i in ([clipes] if isinstance(clipes, str) else clipes)]
    for c in cs:
        _editavel(doc, seq, c)
    if not fechar:
        for c in cs:
            seq["clipes"].remove(c)
        return {"apagou": len(cs)}
    if doc.get("sincronia", True):
        for a, b in reversed(_unir([[c["inicio"], _fim(c)] for c in cs])):
            op_cortar_trecho(doc, a, b)
        return {"apagou": len(cs), "fechou": True}
    for c in sorted(cs, key=lambda c: -c["inicio"]):
        seq["clipes"].remove(c)
        _deslocar(seq, {c["trilha"]}, _fim(c), -c["dur"])
    return {"apagou": len(cs), "fechou": True, "aviso": "sincronia desligada: só esta trilha andou (a voz pode ter descolado)"}


def op_duplicar(doc, clipe, inicio=None):
    seq = seq_aberta(doc)
    c = _cl(seq, clipe)
    _editavel(doc, seq, c)
    n = copy.deepcopy(c)
    n["id"] = _novo_id(seq, c["id"])
    n["inicio"] = int(inicio) if inicio is not None else max(_fim(o) for o in seq["clipes"] if o["trilha"] == c["trilha"])
    if n["inicio"] < 0 or _livre(seq, n):
        raise ErroLinha("Não cabe ali: o lugar está ocupado.")
    seq["clipes"].append(n)
    return {"novo": n["id"]}


def op_editar(doc, clipe, **campos):
    """Volume, velocidade, entrada/saída suave, nome, ponto de entrada e troca da mídia (mantém tempo e efeitos)."""
    seq = seq_aberta(doc)
    cs = [_cl(seq, i) for i in ([clipe] if isinstance(clipe, str) else clipe)]
    avisos = []
    for c in cs:
        _editavel(doc, seq, c)
        fim_antes = _fim(c)
        if "nome" in campos:
            c["nome"] = str(campos["nome"])[:80]
        if "volume" in campos:
            c["volume"] = min(4.0, max(0.0, float(campos["volume"])))
        for k in ("fade_in", "fade_out"):
            if k in campos:
                c[k] = max(0, min(c["dur"], int(campos[k])))
        if "midia" in campos:
            item = doc["acervo"].get(campos["midia"])
            if not item or TIPO_DA_TRILHA.get(item["tipo"], item["tipo"]) != TIPO_DA_TRILHA.get(c["tipo"], c["tipo"]):
                raise ErroLinha("Essa mídia não existe no acervo ou não combina com a trilha.")
            c["midia"] = campos["midia"]
        if "entrada" in campos:
            c["entrada"] = max(0, int(campos["entrada"]))
        if "velocidade" in campos:
            v = min(4.0, max(0.25, float(campos["velocidade"])))
            span = c["dur"] * c["velocidade"]  # quanto da fonte o clipe mostra; guardado para ida e volta não acumular arredondamento
            if c.get("fonte_q") and abs(c["fonte_q"] - span) <= c["velocidade"] + 0.01:
                span = c["fonte_q"]
            alvo, f = span / v, _fonte(doc, c)
            dur = max(1, int(round(alvo)))
            if f is not None:
                dur = min(dur, max(1, int((f - c["entrada"]) / v + 1e-9)))  # nunca pede mais fonte do que existe
            c["fonte_q"] = span
            prox = min((o["inicio"] for o in seq["clipes"] if o is not c and o["trilha"] == c["trilha"] and o["inicio"] >= fim_antes), default=None)
            if prox is not None and abs(c["inicio"] + alvo - prox) <= 1.0 and (f is None or c["entrada"] + (prox - c["inicio"]) * v <= f + 0.5):
                dur = prox - c["inicio"]  # ida e volta da velocidade não perde quadro por arredondamento nem abre vão de 1 quadro
            c["velocidade"], c["dur"] = v, dur
            o = _livre(seq, c)
            if o:
                raise ErroLinha(f"Mais lento assim, o clipe passaria por cima de “{o.get('nome') or o['id']}”.")
        fonte = _fonte(doc, c)
        if fonte is not None and c["entrada"] + c["dur"] * c["velocidade"] > fonte + 0.5:
            raise ErroLinha("A fonte não tem tudo isso: o clipe passaria do fim da mídia.")
        if _fim(c) < fim_antes and any(o["trilha"] == c["trilha"] and o["inicio"] >= fim_antes for o in seq["clipes"]):
            avisos.append(f"mais rápido, “{c.get('nome') or c['id']}” ficou {(fim_antes - _fim(c)) / FPS:.1f} s mais curto: "
                          f"vai ficar sem imagem em {_seg(_fim(c))} (a mídia não tem mais imagem para esticar)")
    return {"editou": len(cs), **({"aviso": "; ".join(avisos)} if avisos else {})}


def _trilha_renomear(seq, t, acao, nome, posicao, valor):
    t["nome"] = str(nome or valor or t["nome"]).strip()[:40] or t["nome"]


def _trilha_ordem(seq, t, acao, nome, posicao, valor):
    seq["trilhas"].remove(t)
    seq["trilhas"].insert(max(0, min(len(seq["trilhas"]), int(posicao if posicao is not None else valor))), t)


_CAMPOS_BOOL_TRILHA = ("escondida", "muda", "trancada", "recolhida")


def _alternar(seq, t, acao, nome, posicao, valor):
    t[acao] = (not t[acao]) if valor is None else bool(valor)


def _trilha_papel(seq, t, acao, nome, posicao, valor):
    t["papel"] = valor if valor in ("fala", "fundo", None) else t["papel"]


def _trilha_abaixa_db(seq, t, acao, nome, posicao, valor):
    t["abaixa_db"] = max(-40, min(0, float(valor)))


def _trilha_apagar(seq, t, acao, nome, posicao, valor):
    if t["trancada"]:
        raise ErroLinha(f"A trilha {t['nome']} está trancada.")
    if t["tipo"] == "video" and sum(x["tipo"] == "video" for x in seq["trilhas"]) == 1:
        raise ErroLinha("Sempre fica ao menos uma trilha de vídeo.")
    seq["trilhas"].remove(t)
    seq["clipes"][:] = [c for c in seq["clipes"] if c["trilha"] != t["id"]]


_ACOES_TRILHA = {"renomear": _trilha_renomear, "ordem": _trilha_ordem, "papel": _trilha_papel, "abaixa_db": _trilha_abaixa_db,
                 "apagar": _trilha_apagar, **dict.fromkeys(_CAMPOS_BOOL_TRILHA, _alternar)}


def op_trilha(doc, acao, trilha=None, tipo=None, nome=None, posicao=None, valor=None):
    """criar · renomear · ordem · escondida · muda · trancada · recolhida · papel · abaixa_db · apagar."""
    seq = seq_aberta(doc)
    if doc.get("somente_leitura"):
        raise ErroLinha("Linha do tempo aberta só para ver.")
    if acao == "criar":
        if tipo not in TIPOS_TRILHA:
            raise ErroLinha("Tipo de trilha: video, audio ou legenda.")
        ids, n = {t["id"] for t in seq["trilhas"]}, len(seq["trilhas"]) + 1
        while f"t_{tipo[0]}{n}" in ids:
            n += 1
        t = _trilha(f"t_{tipo[0]}{n}", tipo, (nome or {"video": "Vídeo", "audio": "Áudio", "legenda": "Legenda"}[tipo])[:40])
        pos = len(seq["trilhas"]) if posicao is None else max(0, min(len(seq["trilhas"]), int(posicao)))
        if posicao is None and tipo == "video":
            pos = 0  # vídeo novo entra em cima (fica por cima na imagem)
        seq["trilhas"].insert(pos, t)
        return {"trilha": t["id"]}
    t = _tr(seq, trilha)
    fn = _ACOES_TRILHA.get(acao) if isinstance(acao, str) else None  # lista ou objeto vindo do pedido: "desconhecida", não TypeError
    if fn is None:
        raise ErroLinha(f"Ação de trilha desconhecida: {acao}.")
    fn(seq, t, acao, nome, posicao, valor)
    return {"trilha": t["id"]}


# ---------------------------------------------------------------- edição pela fala (palavras da voz em milissegundos da fonte)
def _voz(doc):
    mid = next((m for m, it in doc["acervo"].items() if it.get("palavras")), None)
    return mid, (doc["acervo"].get(mid) or {})


def _manter(item):
    """O que deve ficar da fonte (quadros) segundo as palavras riscadas e as pausas encurtadas."""
    ws, apag = item.get("palavras") or [], set(item.get("apagadas") or [])
    fora, f = [], FOLGA_MS
    for i in apag:
        if 0 <= i < len(ws):
            antes = ws[i]["ini_ms"] - (ws[i - 1]["fim_ms"] if i else 0)
            depois = (ws[i + 1]["ini_ms"] if i + 1 < len(ws) else ws[i]["fim_ms"] + f) - ws[i]["fim_ms"]
            fora.append([ws[i]["ini_ms"] - min(f, max(0, antes) // 2), ws[i]["fim_ms"] + min(f, max(0, depois) // 2)])
    for k, alvo in (item.get("pausas") or {}).items():
        i = int(k)
        if 0 <= i < len(ws) - 1:
            a, b = ws[i]["fim_ms"], ws[i + 1]["ini_ms"]
            alvo = max(0, min(int(alvo), b - a))  # nunca aumenta além do silêncio que existe na gravação
            sobra = (b - a) - alvo
            if sobra > 0:
                m = a + (b - a) // 2
                fora.append([m - sobra // 2, m - sobra // 2 + sobra])
    total = item.get("quadros") or 0
    fq = [[int(round(a * FPS / 1000)), int(round(b * FPS / 1000))] for a, b in fora]
    return _tirar([[0, total]], fq)


def _cobertura(seq, mid):
    return sorted(((c["entrada"], c["entrada"] + c["dur"], c) for c in seq["clipes"] if c.get("midia") == mid and c["velocidade"] == 1.0),
                  key=lambda x: x[0])


def _no_programa(seq, mid, s):
    """Quadro do programa onde está o quadro s da fonte (None se foi cortado)."""
    return _mapa(seq, mid)(s)


def _mapa(seq, mid):
    """Função fonte → programa com busca binária (projeto de 20 min com centenas de cortes abre rápido)."""
    import bisect
    cob = _cobertura(seq, mid)
    inis = [a for a, _, _ in cob]

    def f(s):
        k = bisect.bisect_right(inis, s) - 1
        return cob[k][2]["inicio"] + s - cob[k][0] if k >= 0 and s < cob[k][1] else None
    return f


def _mudar_fala(doc, novo_item):
    mid, item = _voz(doc)
    if item.get("transcricao_velha"):
        raise ErroLinha("A voz foi refeita: a transcrição está velha e não comanda corte até ser refeita (etapa Tempos).")
    seq = seq_aberta(doc)
    _editavel(doc, seq, trilha=_cobertura(seq, mid)[0][2]["trilha"] if _cobertura(seq, mid) else _papel_fala(seq))
    antes, depois = _manter(item), _manter(novo_item)
    cortar, devolver = _tirar(antes, depois), _tirar(depois, antes)
    for a, b in sorted(devolver):  # devolve primeiro (do começo para o fim), cada pedaço depois do que ficou antes dele
        cob = [x for x in _cobertura(seq, mid) if x[1] <= a]
        t = (cob[-1][2]["inicio"] + cob[-1][2]["dur"]) if cob else next((x[2]["inicio"] for x in _cobertura(seq, mid)), 0)
        op_inserir_trecho(doc, t, b - a, voz={"midia": mid, "entrada": a})
    for a, b in sorted(cortar, reverse=True):  # corta do fim para o começo (os quadros de antes não andam)
        for x, y, c in reversed(_cobertura(seq, mid)):
            i, j = max(a, x), min(b, y)
            if i < j:
                op_cortar_trecho(doc, c["inicio"] + i - x, c["inicio"] + j - x)
    item.update({"apagadas": sorted(set(novo_item.get("apagadas") or [])), "pausas": dict(novo_item.get("pausas") or {})})
    return {"cortou": sum(b - a for a, b in cortar), "devolveu": sum(b - a for a, b in devolver)}


def op_palavras(doc, apagar=(), devolver=(), tudo=False):
    """Risca (apaga o pedaço do áudio, e o vídeo acompanha) ou devolve palavras pelo índice."""
    mid, item = _voz(doc)
    if not mid:
        raise ErroLinha("A voz deste projeto não tem os tempos das palavras.")
    ap = set(item.get("apagadas") or [])
    ap = set() if tudo else (ap | {int(i) for i in apagar}) - {int(i) for i in devolver}
    return _mudar_fala(doc, {**item, "apagadas": sorted(ap)})


def op_pausas(doc, depois_de=None, ate_ms=None, maior_que_ms=None, devolver=False):
    """Uma pausa (depois da palavra N) ou regra geral (toda pausa maior que X vira X); devolver = volta a original."""
    mid, item = _voz(doc)
    if not mid:
        raise ErroLinha("A voz deste projeto não tem os tempos das palavras.")
    ps, ws = dict(item.get("pausas") or {}), item.get("palavras") or []
    if depois_de is not None:
        if devolver:
            ps.pop(str(int(depois_de)), None)
        else:
            ps[str(int(depois_de))] = max(0, int(ate_ms or 0))
    elif devolver:
        ps = {}
    else:
        x = int(maior_que_ms if maior_que_ms is not None else ate_ms)
        alvo = int(ate_ms if ate_ms is not None else x)
        for i in range(len(ws) - 1):
            if ws[i + 1]["ini_ms"] - ws[i]["fim_ms"] > x:
                ps[str(i)] = alvo
    return _mudar_fala(doc, {**item, "pausas": ps})


VICIOS = ("é", "éé", "ã", "ãã", "hã", "hum", "hmm", "tipo", "né")  # lista nossa; a tela mostra quantos achou antes de aplicar


def vicios(doc, lista=VICIOS) -> list[int]:
    _, item = _voz(doc)
    limpa = lambda t: "".join(ch for ch in t.lower() if ch.isalnum() or ch in "ãéê")  # noqa: E731
    return [i for i, w in enumerate(item.get("palavras") or []) if limpa(w["t"]) in set(lista)]


def transcricao(doc) -> dict:
    """Palavras e pausas da voz com o lugar no programa (quadros) e se foram riscadas; base da aba Texto e da legenda."""
    mid, item = _voz(doc)
    if not mid:
        return {"palavras": [], "pausas": [], "velha": False}
    seq, ws, ap = seq_aberta(doc), item.get("palavras") or [], set(item.get("apagadas") or [])
    em = _mapa(seq, mid)
    out = []
    for i, w in enumerate(ws):
        a, b = int(round(w["ini_ms"] * FPS / 1000)), max(int(round(w["ini_ms"] * FPS / 1000)) + 1, int(round(w["fim_ms"] * FPS / 1000)))
        t, ini = em((a + b) // 2), em(a)
        out.append({"i": i, "t": w["t"], "ini": ini if ini is not None else t, "fim": None if t is None else (ini if ini is not None else t) + b - a,
                    "riscada": i in ap or t is None})
    pausas = []
    for i in range(len(ws) - 1):
        g = ws[i + 1]["ini_ms"] - ws[i]["fim_ms"]
        if g >= PAUSA_MIN_MS:
            fim_q, ini_q = out[i]["fim"], out[i + 1]["ini"]
            agora = None if fim_q is None or ini_q is None else max(0, (ini_q - fim_q) * 1000 // FPS)
            pausas.append({"depois_de": i, "original_ms": g, "agora_ms": agora, "alvo_ms": (item.get("pausas") or {}).get(str(i))})
    return {"midia": mid, "palavras": out, "pausas": pausas, "velha": bool(item.get("transcricao_velha"))}


def achar_frase(doc, texto: str) -> list[dict]:
    """Onde uma frase é falada (quadros do programa), respeitando o que já foi cortado."""
    alvo = [w for w in texto.lower().split() if w]
    ws = [w for w in transcricao(doc)["palavras"] if not w["riscada"]]
    norm = lambda t: "".join(ch for ch in t.lower() if ch.isalnum())  # noqa: E731
    alvo = [norm(w) for w in alvo]
    achados = []
    for k in range(len(ws) - len(alvo) + 1):
        if alvo and all(norm(ws[k + j]["t"]) == alvo[j] for j in range(len(alvo))):
            achados.append({"de": ws[k]["ini"], "ate": ws[k + len(alvo) - 1]["fim"], "palavras": [w["i"] for w in ws[k:k + len(alvo)]]})
    return achados


def legenda_sem_cortes(p, leg):
    """A legenda que o render grava dentro das cenas, sem as palavras cortadas pela fala na linha do tempo (a frase fica
    sem elas), e os trechos (s) das frases que mudaram: só as cenas desses trechos refazem o acabamento."""
    try:
        doc = ler_json(p.pasta / ARQ, None)
    except ValueError:  # documento ilegível: a legenda fica a da produção
        doc = None
    item = _voz(doc)[1] if isinstance(doc, dict) and doc.get("editado") and isinstance(doc.get("acervo"), dict) else {}
    ws = item.get("palavras") or []
    # voz refeita depois da edição: os índices riscados são da voz velha, não valem para a legenda nova
    fora = set() if item.get("transcricao_velha") else {ws[i]["ini_ms"] for i in item.get("apagadas") or [] if 0 <= i < len(ws)}
    pal = (leg or {}).get("palavras") or []
    tira = {i for i, w in enumerate(pal) if int(round(w["ini"] * 1000)) in fora}
    if not tira:
        return leg, []
    novo = {i: k for k, i in enumerate(j for j in range(len(pal)) if j not in tira)}
    gs = leg.get("grupos") or []
    trechos = [(pal[g[0]]["ini"], pal[g[-1]]["fim"]) for g in gs if g and tira & set(g)] + [(pal[i]["ini"], pal[i]["fim"]) for i in sorted(tira)]
    return ({**leg, "palavras": [w for i, w in enumerate(pal) if i not in tira],
             "grupos": [x for x in ([novo[i] for i in g if i in novo] for g in gs) if x]}, trechos)


def legenda(doc, por: str = "frase", tr=None) -> list[dict]:
    """Blocos da legenda recalculados das palavras que sobraram (nunca têm tempo próprio)."""
    vivas = [w for w in (tr or transcricao(doc))["palavras"] if not w["riscada"] and w["ini"] is not None]
    if por == "palavra":
        return [{"de": w["ini"], "ate": w["fim"], "texto": w["t"]} for w in vivas]
    out, atual = [], []
    for w in vivas:
        if atual and (w["ini"] - atual[-1]["fim"] > FPS // 2 or len(atual) >= 7):
            out.append(atual)
            atual = []
        atual.append(w)
        if w["t"][-1:] in ".!?;:":
            out.append(atual)
            atual = []
    if atual:
        out.append(atual)
    return [{"de": g[0]["ini"], "ate": g[-1]["fim"], "texto": " ".join(w["t"] for w in g)} for g in out]


def roteiro_montado(doc) -> str:
    """A linha do tempo como texto numerado, na ordem de reprodução: a IA lê e escreve texto, nunca número de quadro."""
    seq, ap = seq_aberta(doc), apelidos(seq_aberta(doc))
    linhas = []
    for c in sorted(seq["clipes"], key=lambda c: (c["inicio"], c["trilha"])):
        if c.get("midia") and doc["acervo"].get(c["midia"], {}).get("palavras"):
            continue
        linhas.append(f"[{c['id']}] {ap.get(c['trilha'], '?')} {_seg(c['inicio'])}–{_seg(_fim(c))} {c['tipo']}: {c.get('nome') or ''}".rstrip())
    fr = legenda(doc, "frase")
    ws = {w["i"]: w for w in transcricao(doc)["palavras"]}
    falas = []
    for k, f in enumerate(fr, 1):
        idx = [w["i"] for w in ws.values() if w["ini"] is not None and not w["riscada"] and f["de"] <= w["ini"] < f["ate"] + 1]
        falas.append(f"F{k} ({_seg(f['de'])}) " + " ".join(f"{ws[i]['t']}#{i}" for i in idx))
    return ("CLIPES (id, trilha, tempo, tipo, nome):\n" + "\n".join(linhas) + "\n\nFALA (palavra#índice; para apagar uma palavra, "
            "risque com ~~palavra#índice~~ ou tire o #índice da linha):\n" + "\n".join(falas))


def aplicar_roteiro(doc, texto: str) -> dict:
    """Recebe o roteiro montado editado: id de clipe que sumiu = tirar o clipe (com buraco fechado); palavra#i que sumiu
    ou riscada = apagar a palavra. Tudo ou nada: índice ou id desconhecido recusa o texto inteiro."""
    import re
    seq = seq_aberta(doc)
    ids_doc = {c["id"] for c in seq["clipes"]}
    ws = transcricao(doc)["palavras"]
    vivas_antes = {w["i"] for w in ws if not w["riscada"]}
    partes = texto.split("FALA", 1)
    ids_txt = set(re.findall(r"^\s*\[([^\]]+)\]", texto, re.M))
    desconhecidos = ids_txt - ids_doc
    if desconhecidos:
        raise ErroLinha(f"Linha inválida: clipe {sorted(desconhecidos)[0]} não existe. Nada foi aplicado.")
    fala = partes[1] if len(partes) > 1 else ""
    riscadas = {int(i) for i in re.findall(r"~~[^~#]*#(\d+)~~", fala)}
    vistas = {int(i) for i in re.findall(r"#(\d+)", re.sub(r"~~[^~]*~~", "", fala))}
    if any(i not in {w["i"] for w in ws} for i in riscadas | vistas):
        raise ErroLinha("Linha inválida: palavra com índice que não existe. Nada foi aplicado.")
    tirar_palavras = sorted((vivas_antes - vistas) | (riscadas & vivas_antes)) if len(partes) > 1 else []
    tirar_clipes = sorted((ids_doc - ids_txt) - {c["id"] for c in seq["clipes"] if doc["acervo"].get(c.get("midia"), {}).get("palavras")}) \
        if ids_txt else []
    return {"tirar_clipes": tirar_clipes, "tirar_palavras": tirar_palavras}


def op_roteiro(doc, texto, so_conferir=False):
    d = aplicar_roteiro(doc, texto)
    if so_conferir:
        return {**d, "so_conferir": True}
    if d["tirar_clipes"]:  # primeiro os clipes (os índices das palavras são da fonte e não mudam com o corte)
        op_apagar(doc, d["tirar_clipes"], fechar=True)
    if d["tirar_palavras"]:
        op_palavras(doc, apagar=d["tirar_palavras"])
    return d


def recomecar(p) -> dict:
    """Joga a edição fora e refaz a linha do tempo da produção (é um passo de desfazer, como qualquer edição)."""
    with _trava(p.pasta):
        doc, _ = ler(p)
        novo = gerar(p)
        novo["versao"] = doc["versao"]
        _passo(p, doc, novo)
        novo["editado"] = False
        gravar(p, novo)
    return {"ok": True, "versao": novo["versao"]}


def _seg(qd):
    s = int(qd) // FPS
    return f"{s // 60}:{s % 60:02d}"


OPS = {"mover": op_mover, "aparar": op_aparar, "dividir": op_dividir, "apagar": op_apagar, "duplicar": op_duplicar,
       "editar": op_editar, "trilha": op_trilha, "cortar_trecho": op_cortar_trecho, "inserir_trecho": op_inserir_trecho,
       "palavras": op_palavras, "pausas": op_pausas, "roteiro": op_roteiro}
MUDA_SO_TELA = {"selecao"}


def descrever(doc, op, args) -> str:
    """Frase legível do que a edição faz (lista da proposta)."""
    seq = seq_aberta(doc)
    nome = lambda i: next((f"“{c.get('nome') or c['id']}”"[:50] for c in seq["clipes"] if c["id"] == i), i)  # noqa: E731
    ids = args.get("clipes") or args.get("clipe")
    alvo = ", ".join(nome(i) for i in ([ids] if isinstance(ids, str) else ids or []))
    return {"mover": lambda: f"moveu {alvo}", "aparar": lambda: f"aparou {alvo} ({'começo' if args.get('lado') == 'esq' else 'fim'} em {_seg(args.get('quadro', 0))})",
            "dividir": lambda: f"dividiu {alvo} em {_seg(args.get('quadro', 0))}", "apagar": lambda: f"apagou {alvo}{' e fechou o buraco' if args.get('fechar') else ''}",
            "duplicar": lambda: f"duplicou {alvo}", "editar": lambda: f"mudou {alvo}: {', '.join(k for k in args if k != 'clipe')}",
            "trilha": lambda: f"trilha: {args.get('acao')}", "cortar_trecho": lambda: f"cortou de {_seg(args.get('a', 0))} a {_seg(args.get('b', 0))}",
            "palavras": lambda: f"{'devolveu' if args.get('devolver') else 'apagou'} {len(args.get('apagar') or args.get('devolver') or [])} palavra(s)",
            "pausas": lambda: "pausas: " + (f"depois da palavra {args['depois_de']}" if args.get("depois_de") is not None else "regra geral"),
            "roteiro": lambda: "aplicou o roteiro montado editado"}.get(op, lambda: op)()


# ---------------------------------------------------------------- aplicar, desfazer, versões, proposta
def _hist(p):
    k = str(p.pasta)
    h = _HIST.pop(k, None) or {"desfazer": [], "refazer": []}
    _HIST[k] = h  # vai para o fim: o projeto em uso nunca é o descartado
    while len(_HIST) > PROJ_MAX:
        _HIST.pop(next(iter(_HIST)), None)
    return h


def aplicar(p, op, args: dict, origem: str = "mao", forcar_direto: bool = False) -> dict:
    """A porta única das edições (tela e IA). IA no Passo a passo: vira item da proposta; senão aplica, grava e entra no
    desfazer como um passo só. Edição recusada não muda nada."""
    if op not in OPS:
        raise ErroLinha(f"Operação desconhecida: {op}.")
    from ..projeto import automatico
    with _trava(p.pasta):
        doc, av = ler(p)
        so_ver = op == "roteiro" and args.get("so_conferir")
        if origem == "ia" and not forcar_direto and not so_ver and not automatico(p):
            return _propor(p, doc, op, args)
        antes = copy.deepcopy(doc)
        try:
            r = OPS[op](doc, **args)
        except (TypeError, KeyError) as e:
            raise ErroLinha(f"Pedido incompleto para '{op}': {e}")
        if op == "roteiro" and args.get("so_conferir"):
            return {"ok": True, "resultado": r}
        _confere(doc)
        _passo(p, antes, doc)
        return {"ok": True, "resultado": r, "versao": doc["versao"], "avisos": av}


def _confere(doc):
    """Rede de segurança das regras 1 e 2 (nunca deve disparar; se disparar, a edição é recusada inteira)."""
    for s in doc["sequencias"]:
        por = {}
        for c in sorted(s["clipes"], key=lambda c: (c["trilha"], c["inicio"])):
            if c["inicio"] < 0:
                raise ErroLinha("Edição recusada: um clipe ficaria antes do zero.")
            a = por.get(c["trilha"])
            if a and _fim(a) > c["inicio"]:
                raise ErroLinha(f"Edição recusada: “{c.get('nome') or c['id']}” passaria por cima de “{a.get('nome') or a['id']}”.")
            por[c["trilha"]] = c


def _passo(p, antes, doc):
    h = _hist(p)
    h["desfazer"] = (h["desfazer"] + [antes])[-HIST_MAX:]
    h["refazer"] = []
    doc["versao"] = int(antes.get("versao", 0)) + 1
    doc["editado"] = True
    gravar(p, doc)
    versao_auto(p, doc)


def desfazer(p, refazer: bool = False) -> dict:
    with _trava(p.pasta):
        h = _hist(p)
        de, para = ("refazer", "desfazer") if refazer else ("desfazer", "refazer")
        if not h[de]:
            raise ErroLinha("Nada para " + ("refazer." if refazer else "desfazer."))
        doc, _ = ler(p)
        alvo = h[de].pop()
        h[para].append(doc)
        alvo["versao"] = doc["versao"] + 1  # desfazer também é uma mudança: proposta feita antes fica vencida
        gravar(p, alvo)
        return {"ok": True, "versao": alvo["versao"], "pode_desfazer": bool(h["desfazer"]), "pode_refazer": bool(h["refazer"])}


def _sem_versao(doc):
    return sha(json.dumps({k: v for k, v in doc.items() if k not in ("versao", "gerado_em")}, sort_keys=True, ensure_ascii=False))


def versoes(p) -> list[dict]:
    out = []
    for f in sorted((p.pasta / PASTA_VERSOES).glob("*.json")):
        d = _ler_ou_nada(f)
        if not isinstance(d, dict):
            out.append({"id": f.stem, "nome": "(ilegível)", "manual": True, "legivel": False})
            continue
        out.append({"id": f.stem, "nome": d.get("nome"), "quando": d.get("quando"), "manual": bool(d.get("manual")),
                    "legivel": int((d.get("doc") or {}).get("formato") or 0) <= FORMATO, "sha": d.get("sha")})
    return out


def salvar_versao(p, nome: str = "", manual: bool = True, doc=None) -> dict | None:
    doc = doc or ler(p)[0]
    s = _sem_versao(doc)
    vs = versoes(p)
    if not manual and vs and any(v.get("sha") == s for v in vs):
        return None  # a automática não repete fotografia igual
    vid = time.strftime("%Y%m%d-%H%M%S") + f"-{len(vs):03d}-{'manual' if manual else 'auto'}"
    gravar_json(p.pasta / PASTA_VERSOES / f"{vid}.json", {"nome": (nome or ("Versão" if manual else "Automática")).strip()[:60],
                                                         "quando": time.strftime("%Y-%m-%d %H:%M:%S"), "manual": manual, "sha": s, "doc": doc})
    autos = [v for v in versoes(p) if not v["manual"] and v["legivel"]]
    for v in autos[:-AUTO_MAX]:  # limpeza: só automáticas legíveis; manual e de MOTOR MORPH mais novo nunca saem
        (p.pasta / PASTA_VERSOES / f"{v['id']}.json").unlink(missing_ok=True)
    return {"id": vid}


def versao_auto(p, doc) -> None:
    autos = [v for v in versoes(p) if not v["manual"]]
    ultima = (p.pasta / PASTA_VERSOES / f"{autos[-1]['id']}.json").stat().st_mtime if autos else 0
    if time.time() - ultima >= AUTO_MIN_S:
        salvar_versao(p, manual=False, doc=doc)


def restaurar_versao(p, vid: str) -> dict:
    import re
    if not re.fullmatch(r"[\w\-]+", vid or ""):
        raise ErroLinha("Versão inválida.")
    d = _ler_ou_nada(p.pasta / PASTA_VERSOES / f"{vid}.json")
    novo, _ = validar(copy.deepcopy((d or {}).get("doc")))
    if not novo or novo.get("somente_leitura"):
        raise ErroLinha("Essa versão não dá para abrir neste MOTOR MORPH.")
    with _trava(p.pasta):
        doc, _ = ler(p)
        novo["versao"] = doc["versao"]
        _passo(p, doc, novo)
    return {"ok": True, "versao": novo["versao"]}


def apagar_versao(p, vid: str) -> dict:
    import re
    if not re.fullmatch(r"[\w\-]+", vid or ""):
        raise ErroLinha("Versão inválida.")
    (p.pasta / PASTA_VERSOES / f"{vid}.json").unlink(missing_ok=True)
    return {"ok": True}


def _propor(p, doc, op, args):
    prop = proposta(p)
    if not prop or prop.get("vencida"):
        prop = {"base": doc["versao"], "criada": time.strftime("%Y-%m-%d %H:%M:%S"), "itens": []}
    rascunho = _rascunho(doc, prop["itens"])
    texto = descrever(rascunho, op, args)
    OPS[op](rascunho, **args)  # valida no rascunho: item que não cabe é recusado já aqui
    _confere(rascunho)
    prop["itens"].append({"op": op, "args": args, "texto": texto})
    gravar_json(p.pasta / ARQ_PROPOSTA, {k: v for k, v in prop.items() if k != "vencida"})
    return {"ok": True, "proposta": True, "itens": [i["texto"] for i in prop["itens"]],
            "o_que_fazer": "a edição virou proposta: você aprova ou recusa na linha do tempo"}


def _rascunho(doc, itens):
    r = copy.deepcopy(doc)
    for it in itens:
        OPS[it["op"]](r, **it["args"])
    return r


def proposta(p) -> dict | None:
    prop = _ler_ou_nada(p.pasta / ARQ_PROPOSTA)
    if not isinstance(prop, dict) or not isinstance(prop.get("itens"), list):
        return None
    doc = _ler_ou_nada(p.pasta / ARQ)
    prop["vencida"] = int(prop.get("base", -1)) != int(doc.get("versao", 0) if isinstance(doc, dict) else 0)
    return prop


def decidir_proposta(p, aprovar: bool, itens: list[int] | None = None) -> dict:
    prop = proposta(p)
    if not prop:
        raise ErroLinha("Não há proposta da IA pendente.")
    if aprovar and prop["vencida"]:
        raise ErroLinha("A proposta venceu: a linha do tempo mudou depois dela. Peça para a IA refazer.")
    if not aprovar:
        (p.pasta / ARQ_PROPOSTA).unlink(missing_ok=True)
        return {"ok": True, "recusada": True}
    escolhidos = [it for k, it in enumerate(prop["itens"]) if itens is None or k in set(itens)]
    with _trava(p.pasta):
        doc, _ = ler(p)
        antes = copy.deepcopy(doc)
        try:
            for it in escolhidos:
                OPS[it["op"]](doc, **it["args"])
        except (TypeError, KeyError) as e:
            raise ErroLinha(f"Item da proposta incompleto: {e}")
        _confere(doc)
        _passo(p, antes, doc)  # aprovar = um passo só de desfazer
        # só some depois de aplicada e gravada: se um item não cabe (ex.: aprovar só o 2º, que depende do 1º), ela fica
        (p.pasta / ARQ_PROPOSTA).unlink(missing_ok=True)
    return {"ok": True, "aplicados": len(escolhidos), "versao": doc["versao"]}


def onda(p) -> dict:
    """Forma de onda da narração para a tela: calculada na placa uma vez por narração e guardada em audio/onda.json.
    Com a placa ocupada ou jogo aberto a tela segue sem a onda (picos None + motivo) e pede de novo depois."""
    from ..util import TRAVA_GPU, rodar_gpu
    wav = p.pasta / "audio" / "narracao.wav"
    if not wav.is_file():
        return {"picos": None, "motivo": "sem narração"}
    voz = ler_json(p.caminho("audio", "voz.json"), {}) or {}
    chave = voz.get("sha") or f"{wav.stat().st_size}|{wav.stat().st_mtime}"
    arq = p.caminho("audio", "onda.json")
    velho = ler_json(arq, {}) or {}
    if velho.get("chave") == chave:
        return velho
    if TRAVA_GPU.exists():
        return {"picos": None, "motivo": "placa ocupada"}
    rodar_gpu("audio_gpu.py", "picos", str(wav), str(arq))
    d = {**ler_json(arq), "chave": chave}
    gravar_json(arq, d)
    return d


def estado(p) -> dict:
    """Tudo que a tela precisa de uma vez: documento, apelidos, transcrição, legenda, desfazer, proposta, versões."""
    doc, av = ler(p)
    seq, h = seq_aberta(doc), _hist(p)
    prop = proposta(p)
    leg = seq.get("legenda") or {}
    if prop and not prop["vencida"]:
        try:
            prop["rascunho"] = seq_aberta(_rascunho(doc, prop["itens"]))["clipes"]
        except ErroLinha as e:
            prop["vencida"], prop["motivo"] = True, str(e)
    tr = transcricao(doc)
    return {"documento": doc, "avisos": av, "apelidos": apelidos(seq), "duracao": duracao(doc), "transcricao": tr,
            "legenda": legenda(doc, "palavra" if leg.get("estilo") == "palavra" else "frase", tr) if leg.get("ligada", True) else [],
            "pode_desfazer": bool(h["desfazer"]), "pode_refazer": bool(h["refazer"]), "proposta": prop, "versoes": versoes(p),
            "vicios": vicios(doc), "folga_ms": FOLGA_MS, "buracos": buracos(doc)}


# ---------------------------------------------------------------- montagem a partir da linha do tempo
def editada(p) -> dict | None:
    """O documento editado que comanda a montagem; None = sem edição (a montagem de sempre, igual a hoje)."""
    if not (p.pasta / ARQ).exists():
        return None
    doc, _ = ler(p)
    return doc if doc.get("editado") else None


def guardar_da_montagem(p, render, eventos, musica) -> None:
    """Montagem sem edição: a linha do tempo passa a ser exatamente o que foi montado (ida e volta)."""
    with _trava(p.pasta):
        bruto = _ler_ou_nada(p.pasta / ARQ)
        if isinstance(bruto, dict) and bruto.get("editado"):
            return
        doc = gerar(p, render, eventos, musica)
        if isinstance(bruto, dict):
            doc["versao"] = int(bruto.get("versao") or 0)
        gravar(p, doc)


def programa_video(doc) -> list[tuple[int, int, dict | None]]:
    """Corte seco do programa: em cada quadro vale o clipe da trilha de vídeo visível mais de cima; buraco = preto."""
    seq = seq_aberta(doc)
    ordem = [t["id"] for t in seq["trilhas"] if t["tipo"] == "video" and not t["escondida"]]
    cs = [c for c in seq["clipes"] if c["trilha"] in ordem and c.get("midia")]
    fim = duracao_programa(doc)
    marcos = sorted({0, fim} | {c["inicio"] for c in cs} | {_fim(c) for c in cs})
    out = []
    for a, b in zip(marcos, marcos[1:]):
        if a >= fim:
            break
        topo = min((c for c in cs if c["inicio"] <= a < _fim(c)), key=lambda c: ordem.index(c["trilha"]), default=None)
        if out and out[-1][2] is topo:
            out[-1] = (out[-1][0], b, topo)
        else:
            out.append((a, b, topo))
    return out


def _dur_txt(n: int) -> str:
    return f"{n} quadro{'s' if n > 1 else ''}" if n < FPS // 10 else f"{n / FPS:.1f} s"


def buracos(doc) -> list[tuple[int, int]]:
    """Trechos do programa sem nenhuma imagem (sairiam pretos no vídeo gravado)."""
    return [(a, b) for a, b, c in programa_video(doc) if c is None]


def duracao_programa(doc) -> int:
    """Fim do vídeo: o último clipe visível/audível; o respiro final segura a última cena depois da fala."""
    seq = seq_aberta(doc)
    vivas = {t["id"] for t in seq["trilhas"] if not t["escondida"] and not t["muda"] and t.get("papel") != "fundo"}
    fins = [_fim(c) for c in seq["clipes"] if c["trilha"] in vivas and c["tipo"] != "som"]
    return max(fins or [0])


def audio_programa(doc) -> tuple[list[dict], list[dict], bool]:
    """(trechos de áudio de arquivo para colar na GPU, eventos de som sintetizado, tem música)."""
    seq = seq_aberta(doc)
    trs = {t["id"]: t for t in seq["trilhas"]}
    trechos, eventos, musica = [], [], False
    for c in seq["clipes"]:
        t = trs[c["trilha"]]
        if t["tipo"] != "audio" or t["muda"] or not c.get("midia"):
            continue
        item = doc["acervo"].get(c["midia"]) or {}
        if t.get("papel") == "fundo" and c["midia"] == "m_musica":
            musica = True
        elif item.get("tipo") == "som":
            eventos.append({"t": round(c["inicio"] / FPS, 3), "som": item["som"], **({"ganho_db": _db(c["volume"])} if c["volume"] != 1 else {})})
        elif item.get("caminho"):
            trechos.append({"arquivo": item["caminho"], "de": c["entrada"] / FPS, "dur": c["dur"] * c["velocidade"] / FPS,
                            "em": c["inicio"] / FPS, "ganho": c["volume"], "fade_in": c["fade_in"] / FPS, "fade_out": c["fade_out"] / FPS,
                            "efeito": t.get("papel") != "fala"})
    return trechos, eventos, musica


def _db(v):
    import math
    return round(20 * math.log10(max(v, 1e-4)), 2)


def materializar(p, doc) -> tuple[list[dict], dict]:
    """Pedaços de vídeo para o concat (clipe inteiro = o arquivo da cena; pedaço = recodificado na placa, AMF) e o plano
    do áudio. Nunca no processador: o recorte usa o decodificador e o codificador da placa."""
    from ..util import TravaGPU, codificador, run_ffmpeg
    vaos = buracos(doc)
    if vaos:  # a conferência do arquivo final não deixa passar tela preta sem avisar
        p.aviso("LINHA_SEM_IMAGEM", f"{len(vaos)} trecho(s) sem imagem no vídeo gravado pela linha do tempo: "
                + ", ".join(f"{_seg(a)} ({_dur_txt(b - a)})" for a, b in vaos[:5]) + ". Preencha na linha do tempo.")
    pasta = p.caminho("montagem", "linha")
    fazer = []  # comandos da placa: rodam juntos, dentro da trava compartilhada da GPU
    pasta.mkdir(parents=True, exist_ok=True)
    W, H = doc.get("largura"), doc.get("altura")
    lista = []
    for a, b, c in programa_video(doc):
        n = b - a
        if c is None:
            arq = pasta / f"preto_{n}.mp4"
            if not arq.exists() and arq not in [f[0] for f in fazer]:  # preto: o gerador só preenche a imagem; quem codifica é a placa
                fazer.append([arq, "-y", "-f", "lavfi", "-i", f"color=c=black:s={W}x{H}:r={FPS}", "-frames:v", str(n), "-pix_fmt", "yuv420p",
                            *codificador(), "-b:v", "16M", "-an", str(arq)])
            lista.append({"arquivo": arq.relative_to(p.pasta).as_posix(), "quadros": n})
            continue
        item = doc["acervo"][c["midia"]]
        ent = c["entrada"] + int(round((a - c["inicio"]) * c["velocidade"]))
        if ent == 0 and n == item.get("quadros") and c["velocidade"] == 1 and not c["fade_in"] and not c["fade_out"]:
            lista.append({"arquivo": item["caminho"], "quadros": n})
            continue
        chave = sha(repr((item["caminho"], item.get("impressao"), ent, n, c["velocidade"], c["fade_in"], c["fade_out"], c["volume"])))
        arq = pasta / f"trecho_{chave}.mp4"
        if not arq.exists():
            vf = [f"setpts={1 / c['velocidade']:.6f}*PTS" if c["velocidade"] != 1 else None,
                  f"fade=t=in:d={c['fade_in'] / FPS:.3f}" if c["fade_in"] and a == c["inicio"] else None,
                  f"fade=t=out:st={(n - c['fade_out']) / FPS:.3f}:d={c['fade_out'] / FPS:.3f}" if c["fade_out"] and b == _fim(c) else None]
            vf = [x for x in vf if x]
            fazer.append([arq, "-y", "-hwaccel", "d3d11va", "-ss", f"{ent / FPS:.4f}", "-i", str(p.pasta / item["caminho"]), "-an",
                        *(["-vf", ",".join(vf)] if vf else []), "-r", str(FPS), "-frames:v", str(n), "-pix_fmt", "yuv420p",
                        *codificador(), "-b:v", "16M", str(arq)])
        lista.append({"arquivo": arq.relative_to(p.pasta).as_posix(), "quadros": n})
    if fazer:
        with TravaGPU(f"montagem pela linha do tempo: {len(fazer)} recorte(s)"):
            for arq, *args in fazer:
                run_ffmpeg(args)
    trechos, eventos, musica = audio_programa(doc)
    return lista, {"trechos": trechos, "eventos": eventos, "musica": musica, "duracao_s": duracao_programa(doc) / FPS,
                   "respiro_s": RESPIRO_S}


PREVIA_S = 10  # prévia fiel: segundos em volta da agulha


def janela_previa(fim: int, quadro: int) -> tuple[int, int]:
    """Os quadros [a, b) da prévia: PREVIA_S em volta da agulha, sem sair do programa."""
    n = min(fim, PREVIA_S * FPS)
    a = max(0, min(fim - n, int(quadro) - n // 2))
    return a, a + n


def audio_da_janela(trechos: list[dict], t0: float, t1: float) -> list[dict]:
    """Os trechos de áudio do programa (audio_programa) que caem em [t0, t1), cortados e com o tempo contado do t0."""
    out = []
    for t in trechos:
        a, b = max(t["em"], t0), min(t["em"] + t["dur"], t1)
        if b - a <= 0.001:
            continue
        out.append({**t, "de": round(t["de"] + (a - t["em"]), 4), "dur": round(b - a, 4), "em": round(a - t0, 4),
                    "fade_in": t["fade_in"] if a == t["em"] else 0, "fade_out": t["fade_out"] if b == t["em"] + t["dur"] else 0})
    return out


def previa_trecho(p, quadro: int = 0) -> dict:
    """Prévia fiel de PREVIA_S segundos em volta da agulha, gravada pelo motor com as edições: a imagem é recortada das
    cenas pelo decodificador e codificador da placa (640 de largura) e o áudio é a fala e os sons de arquivo já cortados
    (GPU). Música e efeitos sintetizados só entram na gravação inteira. Placa ocupada ou jogo aberto = pendência."""
    from ..util import TRAVA_GPU, TravaGPU, codificador, rodar_gpu, run_ffmpeg
    doc, _ = ler(p)
    fim = duracao_programa(doc)
    if not fim:
        raise ErroLinha("A linha do tempo está vazia.")
    if TRAVA_GPU.exists():
        return {"pendencia": "PREVIA_PENDENTE: a placa de vídeo está ocupada; peça de novo depois."}
    a0, a1 = janela_previa(fim, quadro)
    pasta = p.caminho("montagem", "linha", "previa")
    pasta.mkdir(parents=True, exist_ok=True)
    for velho in pasta.glob("p*.mp4"):
        velho.unlink()
    W = 640
    H = max(2, int(W * (doc.get("altura") or 1080) / (doc.get("largura") or 1920)) // 2 * 2)
    pedacos = []
    with TravaGPU(f"linha do tempo: prévia de {PREVIA_S} s"):
        for k, (a, b, c) in enumerate(programa_video(doc)):
            a, b = max(a, a0), min(b, a1)
            if b <= a:
                continue
            arq, n = pasta / f"p{k:03d}.mp4", b - a
            if c is None:  # buraco: sai preto, como na gravação
                run_ffmpeg(["-f", "lavfi", "-i", f"color=c=black:s={W}x{H}:r={FPS}", "-frames:v", str(n), "-pix_fmt", "yuv420p",
                            *codificador(), "-b:v", "2M", "-an", str(arq)])
            else:
                item = doc["acervo"][c["midia"]]
                ent = c["entrada"] + int(round((a - c["inicio"]) * c["velocidade"]))
                vf = ([f"setpts={1 / c['velocidade']:.6f}*PTS"] if c["velocidade"] != 1 else []) + [f"scale={W}:{H}"]
                run_ffmpeg(["-hwaccel", "d3d11va", "-ss", f"{ent / FPS:.4f}", "-i", str(p.pasta / item["caminho"]), "-an", "-vf", ",".join(vf),
                            "-r", str(FPS), "-frames:v", str(n), "-pix_fmt", "yuv420p", *codificador(), "-b:v", "2M", str(arq)])
            pedacos.append(arq)
    lista = pasta / "lista.txt"
    lista.write_text("".join(f"file '{x.name}'\n" for x in pedacos), encoding="utf-8")
    mudo, final = pasta / "mudo.mp4", pasta / "previa.mp4"
    run_ffmpeg(["-f", "concat", "-safe", "0", "-i", str(lista), "-c", "copy", str(mudo)])
    trechos = audio_da_janela(audio_programa(doc)[0], a0 / FPS, a1 / FPS)
    if trechos:
        plano, wav = pasta / "audio.json", pasta / "audio.wav"
        gravar_json(plano, {"duracao_s": (a1 - a0) / FPS, "trechos": [{**t, "arquivo": str(p.pasta / t["arquivo"])} for t in trechos]})
        rodar_gpu("audio_gpu.py", "trechos", str(plano), str(wav))
        run_ffmpeg(["-i", str(mudo), "-i", str(wav), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
                    "-shortest", "-movflags", "+faststart", str(final)])
    else:
        run_ffmpeg(["-i", str(mudo), "-c", "copy", "-movflags", "+faststart", str(final)])
    return {"video": final.relative_to(p.pasta).as_posix(), "de_s": round(a0 / FPS, 2), "ate_s": round(a1 / FPS, 2), "com_audio": bool(trechos)}


def ver_quadros(p, tempos_s=None) -> dict:
    """Até 8 quadros parados do programa (com as edições) numa folha com o tempo escrito, para a IA e quem usa
    conferirem. Quadros tirados pelo decodificador da placa; placa ocupada ou jogo aberto = pendência, nunca simulado."""
    from PIL import Image, ImageDraw
    from ..util import TRAVA_GPU, TravaGPU, ffmpeg_curto, ffmpeg_exe
    doc, _ = ler(p)
    fim = duracao_programa(doc)
    if not fim:
        raise ErroLinha("A linha do tempo está vazia.")
    ts = [max(0, min(fim - 1, q(t))) for t in (tempos_s or [])][:8] or [int(fim * (k + 0.5) / 8) for k in range(8)]
    if TRAVA_GPU.exists():
        return {"pendencia": "VER_QUADROS_PENDENTE: a placa de vídeo está ocupada; peça de novo depois."}
    prog, pasta = programa_video(doc), p.caminho("montagem", "linha", "quadros")
    pasta.mkdir(parents=True, exist_ok=True)
    W = 480
    H = max(2, int(W * (doc.get("altura") or 1080) / (doc.get("largura") or 1920)) // 2 * 2)
    folha = Image.new("RGB", (W * 4, (H + 22) * ((len(ts) + 3) // 4)), (18, 18, 22))
    with TravaGPU("linha do tempo: ver quadros"):
        for k, t in enumerate(ts):
            c = next((c for a, b, c in prog if a <= t < b), None)
            img = Image.new("RGB", (W, H))
            if c is not None:
                item, out = doc["acervo"][c["midia"]], pasta / f"q{k}.jpg"
                src = (c["entrada"] + (t - c["inicio"]) * c["velocidade"]) / FPS
                ffmpeg_curto([ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-hwaccel", "d3d11va", "-ss", f"{src:.3f}",
                              "-i", str(p.pasta / item["caminho"]), "-frames:v", "1", "-vf", f"scale={W}:{H}", str(out)], check=True)
                img = Image.open(out).convert("RGB")
            x, y = (k % 4) * W, (k // 4) * (H + 22)
            folha.paste(img, (x, y))
            ImageDraw.Draw(folha).text((x + 6, y + H + 4), f"{_seg(t)} ({t / FPS:.1f} s)" + ("" if c else " · preto"), fill=(230, 230, 230))
    folha.save(pasta / "folha.jpg", quality=85)
    return {"folha": "montagem/linha/quadros/folha.jpg", "tempos_s": [round(t / FPS, 2) for t in ts]}
