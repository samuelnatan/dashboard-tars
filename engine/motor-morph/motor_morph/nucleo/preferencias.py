# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Preferências que o MOTOR MORPH aprende sozinho com o retorno do dono (pedido de 18/11).

O dono comenta em texto livre ("ficou com zoom demais", "nunca cite a Wikipédia"); `aprender` faz UMA pergunta à IA
(guia guias/producao/preferencias.md) e, se o comentário for um gosto para os próximos vídeos, grava uma regra de uma
linha em biblioteca/preferencias/<etapa>.md (fora do git: é desta instalação). `bloco` devolve as regras que valem para
o projeto em curso e `guias_etapa.no_pedido` cola esse bloco depois do guia da etapa, em todo pedido a uma IA.

Cada linha do MD: `- data | alcance | regra | o que o dono disse`. Alcance: `todos`, `canal:<nome>` ou `estilo:<nome>`.
Regra trocada por outra (contradição ou fusão) não some: fica riscada (`- ~~...~~ trocada por <id>`) e volta se a nova
for desfeita. Linha escrita à mão sem as barras vale como regra para todos.
"""
from __future__ import annotations

import hashlib
import os
import re
import threading
import time

from .util import RAIZ, ler_json

PASTA = RAIZ / "biblioteca" / "preferencias"
ETAPAS = ("roteiro", "direcao", "midia", "voz", "miniatura", "entrega", "geral")
NOMES = {"roteiro": "roteiro", "direcao": "direção", "midia": "mídia", "voz": "voz", "miniatura": "miniatura",
         "entrega": "entrega", "geral": "todas as etapas"}
SEM_IA = ("voz",)  # etapa que hoje não pede nada a uma IA: a regra fica guardada e visível, mas ninguém a lê ainda
# prefixo do nome da etapa de IA → arquivo de preferências (o prefixo mais longo vale); as de "geral" vão em todas
DONO = {"roteiro": "roteiro", "roteiro.figuras": "direcao", "mapa_obra": "direcao", "direcao": "direcao", "capricho": "direcao",
        "efeitos_sonoros": "direcao", "midia": "midia", "revisor_visual": "midia", "conferencia_midia": "midia", "miniatura": "miniatura", "entrega": "entrega"}
ETAPA_IA = "diretor.preferencias"  # a IA da função Diretor (a mesma da conversa); este pedido não recebe o bloco
REGRA_MAX = 160  # caracteres de uma regra
# Teto por etapa, somando o texto das regras vivas. Medido em 18/11: as 3 regras daquele dia têm 93 a 100 caracteres e
# as que a IA escreveu na demonstração, 41 a 76: cabem de 12 a 20 por etapa. Custo por pedido = 118 de cabeçalho +
# (regra + 3) por regra: 1 regra ≈ +180; pior caso ("geral" cheio + a etapa cheia) ≈ +2 600, metade do teto dos guias
# (1 600 + 3 800). Passou: as regras são fundidas por uma IA; se a fusão falhar, todas continuam indo.
TETO = 1200
CABECA = ("PREFERÊNCIAS DO DONO (aprendidas com o retorno dele; valem acima do guia; entre duas em conflito, vale a de baixo):\n")
_TRAVA = threading.Lock()

ESQUEMA = {"type": "object", "required": ["vira"],
           "properties": {"vira": {"type": "boolean"}, "etapa": {"enum": list(ETAPAS)}, "alcance": {"enum": ["todos", "canal", "estilo"]},
                          "regra": {"type": "string"}, "substitui": {"type": "array", "items": {"type": "integer"}},
                          "motivo": {"type": "string"}}}
ESQUEMA_FUSAO = {"type": "object", "required": ["regras"],
                 "properties": {"regras": {"type": "array", "items": {"type": "object", "required": ["alcance", "regra"],
                                                                      "properties": {"alcance": {"type": "string"}, "regra": {"type": "string"}}}}}}


def _limpo(t) -> str:
    """Uma linha só e sem os sinais que separam os campos no MD."""
    return re.sub(r"\s+", " ", str(t or "").replace("|", "/").replace("~~", "~")).strip()


def _id(etapa: str, r: dict) -> str:
    return hashlib.sha1(f"{etapa}|{r['alcance']}|{r['regra']}".encode("utf-8")).hexdigest()[:8]


def _ler(etapa: str) -> list[dict]:
    arq, out = PASTA / f"{etapa}.md", []
    for l in arq.read_text(encoding="utf-8").splitlines() if arq.exists() else []:
        l = l.strip()
        if not l.startswith("- "):
            continue
        morta = l.startswith("- ~~")
        corpo, _, por = l[4 if morta else 2:].partition("~~ trocada por ")
        c = [x.strip() for x in corpo.split(" | ")]
        if len(c) < 4:  # escrita à mão, sem as barras: vale para todos
            c = ["", "todos", corpo.strip(), ""]
        r = {"etapa": etapa, "quando": c[0], "alcance": c[1], "regra": c[2], "frase": " | ".join(c[3:]),
             "ativa": not morta, "trocada_por": por.strip() or None}
        out.append({**r, "id": _id(etapa, r)})
    return out


def _gravar(etapa: str, regras: list[dict]) -> None:
    PASTA.mkdir(parents=True, exist_ok=True)
    linhas = [f"# Preferências do dono: {NOMES[etapa]}", "",
              "Uma regra por linha: data | alcance | regra | o que o dono disse. Riscada = trocada por outra.", ""]
    for r in regras:
        corpo = f"{r['quando']} | {r['alcance']} | {r['regra']} | {r['frase']}"
        linhas.append(f"- {corpo}" if r["ativa"] else f"- ~~{corpo}~~ trocada por {r['trocada_por'] or '?'}")
    arq = PASTA / f"{etapa}.md"
    tmp = arq.with_name(f"{arq.name}.{os.getpid()}.tmp")  # troca atômica: nunca um MD pela metade
    tmp.write_text("\n".join(linhas) + "\n", encoding="utf-8")
    os.replace(tmp, arq)


def _entrada(projeto) -> dict:
    e = getattr(projeto, "entrada", None)
    return e if isinstance(e, dict) else {}


def _vale(r: dict, e: dict) -> bool:
    from .memoria_canal import _slug
    tipo, _, nome = r["alcance"].partition(":")
    return tipo == "todos" or (tipo in ("canal", "estilo") and bool(_slug(nome)) and _slug(nome) == _slug(e.get(tipo)))


def bloco(etapa: str, projeto=None) -> str:
    """O que vai no pedido depois do guia da etapa: as regras de "geral" e as da etapa que valem para este projeto
    (todas: passar do teto nunca corta regra). Vazio sem regra. As de todos primeiro, as do canal/estilo por último."""
    if (etapa or "").startswith(ETAPA_IA):
        return ""
    chaves = [k for k in DONO if (etapa or "").startswith(k)]
    arqs = ["geral"] + ([DONO[max(chaves, key=len)]] if chaves else [])
    e = _entrada(projeto)
    regras = [r for a in arqs for r in _ler(a) if r["ativa"] and _vale(r, e)]
    regras.sort(key=lambda r: r["alcance"] != "todos")  # estável: a mais específica fica embaixo
    return CABECA + "\n".join(f"- {r['regra']}" for r in regras) if regras else ""


def listar() -> dict:
    """As regras vivas de todas as etapas (a tela mostra e apaga por `id`)."""
    regras = [{k: r[k] for k in ("id", "etapa", "quando", "alcance", "regra", "frase")} | ({"aviso": _AVISO_SEM_IA} if a in SEM_IA else {})
              for a in ETAPAS for r in _ler(a) if r["ativa"]]
    return {"regras": regras, "teto": TETO, "uso": {a: _uso(_ler(a)) for a in ETAPAS}}


_AVISO_SEM_IA = "Guardada, mas a etapa de voz ainda não consulta uma IA: esta regra não muda nada sozinha."


def _uso(regras: list[dict]) -> int:
    return sum(len(r["regra"]) for r in regras if r["ativa"])


def _contexto(projeto, cena) -> str:
    e, out = _entrada(projeto), ""
    if e:
        out += (f"PROJETO ABERTO\ntítulo: {_limpo(e.get('titulo')) or '(sem título)'}"
                + "".join(f" | {k}: {_limpo(e[k])}" for k in ("canal", "estilo") if e.get(k)) + "\n\n")
    pasta = getattr(projeto, "pasta", None)
    if cena is not None and pasta is not None:
        c = next((x for x in ler_json(pasta / "direcao" / "cenas.json", []) or [] if x.get("n") == int(cena)), None)
        if c:
            out += (f"CENA COMENTADA (cena {c['n']})\nfala: {_limpo(c.get('fala'))[:300]}\n"
                    f"o que aparece: {_limpo(c.get('descricao'))[:300]} | tipo: {c.get('tipo')}\n\n")
    return out


def aprender(comentario: str, projeto=None, cena=None, so_alcance: str | None = None) -> dict:
    """O comentário livre do dono vira (ou não) uma regra gravada. Devolve {"gravou": True, id, etapa, alcance, regra,
    substituiu, aviso} ou {"gravou": False, "motivo"}. `projeto`: qualquer coisa com `.entrada` (e `.pasta`, para a cena)."""
    from . import llm
    comentario = _limpo(comentario)[:600]
    if not comentario:
        raise ValueError("Escreva o comentário.")
    e = _entrada(projeto)
    alcances = {"todos": "todos", **{k: f"{k}:{_limpo(e[k])}" for k in ("canal", "estilo") if _limpo(e.get(k))}}
    if so_alcance:  # lição da produção: só o canal do vídeo, diga a IA o que disser (um canal não ensina o outro)
        alcances = {k: v for k, v in alcances.items() if k == so_alcance}
        if not alcances:
            return {"gravou": False, "motivo": f"o projeto não tem {so_alcance}"}
    antigas = [r for a in ETAPAS for r in _ler(a) if r["ativa"]]
    prompt = (f"COMENTÁRIO DO DONO\n{comentario}\n\n{_contexto(projeto, cena)}"
              f"ALCANCES QUE VOCÊ PODE USAR\n{', '.join(alcances)}\n\nREGRAS QUE JÁ EXISTEM\n"
              + ("\n".join(f"{i}. [{r['etapa']}, {r['alcance']}] {r['regra']}" for i, r in enumerate(antigas, 1)) or "(nenhuma)"))
    # projeto=None: o custo não entra no projeto.json, que a produção pode estar gravando noutro processo
    r = llm.perguntar(prompt, ESQUEMA, etapa="diretor.preferencias", tentativas=1, timeout=240)
    if not r.get("vira"):
        return {"gravou": False, "motivo": _limpo(r.get("motivo")) or "o comentário não diz uma regra para os próximos vídeos"}
    alc = next(iter(alcances.values())) if so_alcance else alcances.get(r.get("alcance") or "todos")
    etapa, regra = r.get("etapa"), _limpo(r.get("regra"))
    if etapa not in ETAPAS or not alc or not regra or len(regra) > REGRA_MAX:  # nunca alarga o alcance nem corta a regra
        return {"gravou": False, "motivo": "a IA respondeu fora do molde (etapa, alcance ou tamanho da regra); nada foi "
                                           "gravado. Escreva o comentário de outro jeito."}
    nova = {"quando": time.strftime("%Y-%m-%d"), "alcance": alc, "regra": regra, "frase": comentario, "ativa": True, "trocada_por": None}
    nid = _id(etapa, nova)
    # só troca regra do mesmo alcance (ou qualquer uma, se a nova vale para todos): a exceção de um canal não apaga a regra geral
    trocadas = [antigas[i - 1] for i in r.get("substitui") or [] if isinstance(i, int) and 0 < i <= len(antigas)
                and (alc == "todos" or antigas[i - 1]["alcance"] == alc)]
    with _TRAVA:
        if any(x["ativa"] and x["id"] == nid for x in _ler(etapa)):
            return {"gravou": False, "motivo": "essa regra já existe"}
        ids = {x["id"] for x in trocadas}
        for a in {etapa, *(x["etapa"] for x in trocadas)}:
            regras = _ler(a)
            for x in regras:
                if x["ativa"] and x["id"] in ids:
                    x["ativa"], x["trocada_por"] = False, nid
            _gravar(a, regras + ([nova] if a == etapa else []))
        aviso = _fundir(etapa) if _uso(_ler(etapa)) > TETO else ""
    if etapa in SEM_IA:
        aviso = (aviso + " " + _AVISO_SEM_IA).strip()
    return {"gravou": True, "id": nid, "etapa": etapa, "alcance": alc, "regra": regra,
            "substituiu": [x["regra"] for x in trocadas], "aviso": aviso}


def _fundir(etapa: str) -> str:
    """Passou do teto: uma IA reescreve as regras em menos linhas, sem perder nenhuma. As originais ficam riscadas
    (apagar a fundida traz todas de volta). Devolve o aviso para o dono; se não deu, nada muda e todas continuam indo."""
    from . import llm
    regras = _ler(etapa)
    vivas = [x for x in regras if x["ativa"]]
    try:
        r = llm.perguntar(f"FUNDIR\nTETO: {TETO} caracteres somando todas as regras\n\nREGRAS\n"
                          + "\n".join(f"- [{x['alcance']}] {x['regra']}" for x in vivas),
                          ESQUEMA_FUSAO, etapa="diretor.preferencias_fundir", tentativas=1, timeout=240)
        hoje = time.strftime("%Y-%m-%d")
        novas = [{"quando": hoje, "alcance": _limpo(x.get("alcance")), "regra": _limpo(x.get("regra")), "ativa": True, "trocada_por": None,
                  "frase": f"fusão de {len(vivas)} regras (as originais estão riscadas neste arquivo)"} for x in r.get("regras") or []]
        if (not novas or any(not x["regra"] or len(x["regra"]) > REGRA_MAX for x in novas) or _uso(novas) > TETO
                or {x["alcance"] for x in novas} != {x["alcance"] for x in vivas}):
            raise ValueError("a fusão voltou fora do molde, acima do teto ou sem algum alcance")
    except Exception as e:  # noqa: BLE001  fusão que falha não corta nada: vira aviso visível
        return (f"As preferências de {NOMES[etapa]} passaram do teto ({_uso(regras)} de {TETO} caracteres) e não consegui "
                f"fundir ({str(e)[:120]}). Todas continuam valendo; o pedido à IA fica mais longo.")
    primeiro = {}
    for x in novas:
        primeiro.setdefault(x["alcance"], _id(etapa, x))
    for x in vivas:
        x["ativa"], x["trocada_por"] = False, primeiro[x["alcance"]]
    _gravar(etapa, regras + novas)
    return (f"As preferências de {NOMES[etapa]} passaram do teto: fundi {len(vivas)} regras em {len(novas)}, sem tirar nenhuma. "
            "A regra nova entrou na fusão; para desfazer, apague a regra fundida na lista.")


def remover(rid: str) -> dict:
    """Desfazer: apaga a regra viva e traz de volta as que ela tinha trocado (em qualquer etapa)."""
    with _TRAVA:
        todas = {a: _ler(a) for a in ETAPAS}
        alvo = next((x for regras in todas.values() for x in regras if x["id"] == rid), None)
        if not alvo:
            raise ValueError("Regra não encontrada (já foi desfeita?).")
        if not alvo["ativa"]:
            raise ValueError("Essa regra foi trocada ou fundida com outras: apague a regra que ficou no lugar dela.")
        voltaram = []
        for a, regras in todas.items():
            mudou = False
            for x in regras:
                if not x["ativa"] and x["trocada_por"] == rid:
                    x["ativa"], x["trocada_por"], mudou = True, None, True
                    voltaram.append(x["regra"])
            if mudou or a == alvo["etapa"]:
                _gravar(a, [x for x in regras if x is not alvo])
    return {"ok": True, "removida": alvo["regra"], "voltaram": voltaram}


def frase(a: dict) -> str:
    """O resultado de `aprender` em uma mensagem para o dono (a conversa mostra; nada entra calado)."""
    if not a.get("gravou"):
        return f"Não guardei como preferência: {a.get('motivo')}."
    tipo, _, nome = a["alcance"].partition(":")
    onde = "todos os vídeos" if tipo == "todos" else f"{'o canal' if tipo == 'canal' else 'o estilo'} {nome}"
    return (f"Aprendi e já vale ({NOMES[a['etapa']]}; {onde}): {a['regra']}"
            + "".join(f"\nTroquei a regra antiga: {x}" for x in a.get("substituiu") or [])
            + (f"\n{a['aviso']}" if a.get("aviso") else ""))
