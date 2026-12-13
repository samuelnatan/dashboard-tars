# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Texto animado sozinho na tela além do teto seguido: a cena ganha material real já aprovado do vídeo e o texto vai
por cima. Mudou de etapa.py em 11/12 (teto de linhas); o nome continua valendo em etapa."""
from __future__ import annotations

from collections import Counter

from ..util import gravar_json, ler_json
from . import julgamento, reuso


def quebrar_texto_seguido(cenas: list[dict], resultados: dict, p) -> int:
    """Texto animado sozinho na tela além do teto seguido (ritmo.texto_seguido_s): as cenas de material real caíam no
    motion uma a uma e nada olhava a sequência (25/11: até 3 min só de cartões). A cena de material real que
    estoura o teto ganha uma foto ou filmagem já aprovada do vídeo (do mesmo lugar primeiro, senão a mais perto, longe
    da 1.ª vez e no máximo USOS_MAX vezes) e o texto dela entra POR CIMA (sobreposicoes.json). Devolve as cenas ajustadas."""
    from ..producao.qualidade import recusado
    from ..producao.ritmo import texto_seguido_s
    r = p.entrada.get("ritmo") or {}
    if p.entrada.get("obra") or int(r.get("motion_pct") or 0) >= 100:  # vídeo todo em motion: não há o que misturar
        return 0
    teto = texto_seguido_s(r)
    chave = lambda m: (m.get("fonte") or {}).get("id") and recusado((m.get("fonte") or {}).get("provedor", ""), m["fonte"]["id"]) or m.get("arquivo")
    reais = [(c, resultados[c["n"]]) for c in cenas if (resultados.get(c["n"]) or {}).get("meio") in ("foto", "video")
             and resultados[c["n"]].get("tipo") == "estoque" and resultados[c["n"]].get("arquivo")]
    usos = Counter(chave(m) for _, m in reais)  # as repetições de rodadas anteriores também contam
    # sem base de satélite (nome e tamanho de outra cena) nem foto de outro lugar/fato da fala; região herdada aceita a dela (10/12)
    reais = [(c, m) for c, m in reais if not m.get("texto_por_cima") and not str((m.get("fonte") or {}).get("id", "")).startswith("gibs")]
    outro_lugar = lambda c, c2: (bool(c.get("lugar") and c.get("lugar_herdado") != "regiao" and c2.get("lugar") and c2["lugar"] != c["lugar"])  # noqa: E731
                                 or bool(c.get("lugar_da_fala") and c2.get("lugar_da_fala") != c["lugar_da_fala"]))
    arq = p.caminho("direcao", "sobreposicoes.json")
    sobre = ler_json(arq, []) or []
    com_texto, antes, feitas, sobrou, seguido = {o.get("cena") for o in sobre}, len(sobre), 0, 0, 0.0
    for c in cenas:
        res = resultados.get(c["n"]) or {}
        if res.get("meio") == "motion" and res.get("tipo_pedido") != "motion" and seguido + float(c.get("dur") or 0) > teto:
            longe = [(c2, m) for c2, m in reais if abs(c2["ini"] - c["ini"]) >= julgamento.VISTO_S and usos[chave(m)] < reuso.USOS_MAX
                     and chave(m) not in (c.get("recusados") or []) and not outro_lugar(c, c2)]
            base = min(longe, key=lambda x: (not c.get("lugar") or x[0].get("lugar") != c["lugar"], x[1]["meio"] != "foto",
                                             abs(x[0]["ini"] - c["ini"])), default=None)
            if base:
                usos[chave(base[1])] += 1
                res = resultados[c["n"]] = {
                    **{k: v for k, v in base[1].items() if k not in ("n", "tipo_pedido", "assinatura", "fala_sha", "reserva_passos", "motion")},
                    "n": c["n"], "tipo_pedido": res.get("tipo_pedido"), "repetida": True, "texto_por_cima": res.get("motion"),
                    "assinatura": res.get("assinatura"), "fala_sha": res.get("fala_sha")}
                feitas += 1
            else:
                sobrou += 1
        if res.get("texto_por_cima") and c["n"] not in com_texto:  # também na retomada, se a direção regravou o arquivo
            sobre.append({"cena": c["n"], "ini": c["ini"], "fim": c["fim"], "motion": res["texto_por_cima"], "da_midia": True})
            com_texto.add(c["n"])
        seguido = seguido + float(c.get("dur") or 0) if res.get("meio") == "motion" else 0.0
    if len(sobre) != antes:
        gravar_json(arq, sorted(sobre, key=lambda o: o.get("ini", 0)))
    if feitas or sobrou:
        p.aviso("TEXTO_SEGUIDO", f"{feitas} cena(s) passavam do teto de {teto:g} s seguidos só de texto animado: o texto foi "
                "por cima de material real já aprovado do vídeo" + (f"; {sobrou} ficaram em texto sozinho (sem material "
                "livre para repetir)" if sobrou else ""))
    return feitas
