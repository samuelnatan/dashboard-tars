# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Avaliador 1, o placar: os números do vídeo pronto, sem IA e sem placa de vídeo.

Soma o que a produção já gravou (cenas, mídia, motion por cima, vereditos do revisor de cada bloco) e deixa
conferencia/avaliador.json e conferencia/avaliador.md, só com números: é a régua que compara um vídeo com o outro e
que o melhoramento automático lê. Não mede o arquivo do vídeo quadro a quadro (Avaliador 3) nem olha a tela
(Avaliador 2). Falha aqui vira aviso: o vídeo já está pronto.

Ver um vídeo pronto sem gravar nada: python -m motor_morph.nucleo.producao.avaliador <pasta do projeto>
"""
from __future__ import annotations

import statistics
import sys
from collections import Counter
from pathlib import Path

from ..util import gravar_json, ler_json, log

AVISO = "AVALIADOR"
PASTA = "conferencia"
PIOR = ("errado", "generico", "certo")  # do pior para o melhor
NOMES = {"foto": "foto", "video": "filmagem", "motion": "motion (cena inteira)", "sem_midia": "sem mídia"}


def _gravidade(veredito: str) -> int:
    return PIOR.index(veredito) if veredito in PIOR else len(PIOR)


def _revisor(pasta: Path) -> dict:
    """O veredito de cada cena na última revisão do bloco (o `n` do revisor é o do bloco, não o do vídeo)."""
    blocos = (ler_json(pasta / "blocos" / "blocos.json") or {}).get("blocos", [])
    vereditos, pendencias, sem, lidos = Counter(), Counter(), 0, 0
    for b in blocos:
        rev = ler_json(pasta / "saida" / "revisao" / f"bloco{b['k'] + 1:02d}.json")
        if not rev:
            continue
        lidos += 1
        cenas = ler_json(pasta / b["pasta"] / "direcao" / "cenas.json") or []
        pretas = {c["n"] for c in cenas if c.get("tipo") == "preto"}
        julgadas: dict = {}
        for v in rev.get("vereditos", []):  # cena com dois planos julgados conta uma vez, pelo pior deles
            if v["n"] not in pretas:
                julgadas[v["n"]] = min(julgadas.get(v["n"], "?"), v.get("veredito") or "?", key=_gravidade)
        vereditos.update(julgadas.values())
        sem += len({c["n"] for c in cenas} - pretas - set(julgadas))
        pendencias.update(m.split(":")[0].strip() for ms in rev.get("motivos", {}).values() for m in ms)
    return {"blocos": len(blocos), "blocos_revisados": lidos, "julgadas": sum(vereditos.values()),
            "vereditos": dict(vereditos.most_common()), "sem_veredito": sem, "pendencias": dict(pendencias.most_common())}


def placar(pasta: Path) -> dict:
    """Os números de um vídeo pronto. Só lê; o que a produção não gravou fica vazio, nunca inventado."""
    rel = ler_json(pasta / "saida" / "relatorio.json") or {}
    cenas = [c for c in ler_json(pasta / "direcao" / "cenas.json") or [] if c.get("tipo") != "preto"]
    midia = {int(m["n"]): m for m in ler_json(pasta / "midia" / "midia.json") or [] if m.get("tipo") != "preto"}
    durs = [float(c["fim"]) - float(c["ini"]) for c in cenas]
    total = sum(durs)

    def pct(s: float) -> float:
        return round(100 * s / total, 1) if total else 0.0

    tela: dict = {}
    for c, dur in zip(cenas, durs):
        t = tela.setdefault((midia.get(int(c["n"])) or {}).get("meio") or "sem_midia", {"cenas": 0, "segundos": 0.0})
        t["cenas"] += 1
        t["segundos"] += dur
    for t in tela.values():
        t["segundos"] = round(t["segundos"], 1)
        t["pct"] = pct(t["segundos"])
    # motion por cima de cena que já é motion inteira não soma tela nova
    cima = [float(s["fim"]) - float(s["ini"]) for s in ler_json(pasta / "direcao" / "sobreposicoes.json") or []
            if (midia.get(int(s["cena"])) or {}).get("meio") != "motion"]
    mistura = ler_json(pasta / "midia" / "mistura.json") or {}
    return {
        "projeto": pasta.name,
        "video": {"sha": rel.get("sha"), "duracao_s": (rel.get("video") or {}).get("duracao"),
                  "narracao_s": rel.get("narracao_s"), "cenas": len(cenas)},
        "exibicao": {"mediana_s": round(statistics.median(durs), 1) if durs else None,
                     "maior_s": round(max(durs), 1) if durs else None,
                     "cenas_por_minuto": round(60 * len(durs) / total, 1) if total else None},
        "tela": tela,
        "motion_por_cima": {"vezes": len(cima), "segundos": round(sum(cima), 1), "pct": pct(sum(cima))},
        "imagens": {"repetidas": sum(bool(m.get("repetida")) for m in midia.values()),
                    "texto_por_cima": sum(bool(m.get("texto_por_cima")) for m in midia.values()),
                    "da_reserva": sum(bool(m.get("motivo_reserva")) for m in midia.values()),
                    "juiz": dict(Counter((m.get("juiz") or {}).get("encaixe") or "sem_juiz"
                                         for m in midia.values()).most_common())},
        "revisor": _revisor(pasta),
        "mistura": {k: mistura[k] for k in ("meta", "efetivo") if k in mistura},
    }


def _lista(d: dict) -> str:
    return " · ".join(f"{k} {v}" for k, v in d.items()) or "nada"


def texto(d: dict) -> str:
    """O placar para ele abrir: só números."""
    v, e, r, im, mc = d["video"], d["exibicao"], d["revisor"], d["imagens"], d["motion_por_cima"]
    minutos = f" ({v['duracao_s'] / 60:.1f} min)" if v["duracao_s"] else ""
    linhas = ["# Placar do vídeo (Avaliador 1)", "",
              "Só números, somados do que a produção gravou. Sem IA e sem placa de vídeo.", "",
              f"- Projeto: {d['projeto']}",
              f"- Duração: {v['duracao_s']} s{minutos} · cenas: {v['cenas']}",
              f"- Tempo de cada cena na tela: mediana {e['mediana_s']} s · maior {e['maior_s']} s · "
              f"{e['cenas_por_minuto']} cenas por minuto",
              "", "## O que ocupou a tela", "", "| Tipo | Vezes | Segundos | % do vídeo |", "|---|---|---|---|"]
    linhas += [f"| {NOMES.get(k, k)} | {t['cenas']} | {t['segundos']} | {t['pct']} |" for k, t in d["tela"].items()]
    linhas += [f"| motion por cima da imagem | {mc['vezes']} | {mc['segundos']} | {mc['pct']} |"]
    if d["mistura"]:
        linhas += ["", f"- Mistura pedida: {_lista(d['mistura'].get('meta') or {})}",
                   f"- Mistura que saiu: {_lista(d['mistura'].get('efetivo') or {})}"]
    linhas += ["", "## Imagens", "",
               f"- Repetidas: {im['repetidas']} · texto por cima de imagem já usada: {im['texto_por_cima']} · "
               f"vindas da reserva: {im['da_reserva']}",
               f"- Juiz da mídia (antes de gravar): {_lista(im['juiz'])}",
               "", "## Revisor (depois de gravar, bloco a bloco)", ""]
    if r["blocos_revisados"]:
        linhas += [f"- Blocos revisados: {r['blocos_revisados']} de {r['blocos']}",
                   f"- Cenas julgadas: {r['julgadas']} · {_lista(r['vereditos'])} · sem veredito: {r['sem_veredito']}",
                   f"- Pendências que ficaram no vídeo: {_lista(r['pendencias'])}"]
    else:
        linhas += ["- O revisor não rodou neste vídeo (ele só roda em vídeo feito em blocos)."]
    return "\n".join(linhas) + "\n"


def gravar(p) -> dict:
    """Roda no fim da produção. Nunca derruba a produção: o placar que não saiu vira aviso visível."""
    p.m["avisos"] = [a for a in p.m["avisos"] if a["codigo"] != AVISO]  # vale só o desta rodada
    try:
        d = placar(p.pasta)
        gravar_json(p.pasta / PASTA / "avaliador.json", d)
        (p.pasta / PASTA / "avaliador.md").write_text(texto(d), encoding="utf-8")
    except Exception as e:  # noqa: BLE001  o vídeo já está pronto
        p.aviso(AVISO, f"o placar do vídeo não saiu: {str(e)[:200]}")
        return {}
    r = d["revisor"]
    log(f"  placar do vídeo: {d['video']['cenas']} cenas · revisor {_lista(r['vereditos'])} · "
        f"sem veredito {r['sem_veredito']}; em {PASTA}/avaliador.md")
    return d


if __name__ == "__main__":  # só leitura: mostra o placar sem gravar nada
    print(texto(placar(Path(sys.argv[1]))))
