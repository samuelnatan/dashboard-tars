# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""NetWorking: overlays × animações × movimentos (canvas NETWORKING).

Cada tipo de OVERLAY (A, B, C...: número, título, tarja, lista...) tem o SEU pacote de ANIMAÇÕES de entrada (A1, A2...),
e cada foto ou vídeo recebe um MOVIMENTO de câmera de uma lista de modelos. Num vídeo, sorteia-se (ou escolhe-se a dedo)
uma combinação com pelo menos 10 variações, sem repetir em seguida; a paleta e a fonte são escolhidas antes e valem para
o vídeo inteiro. Assim nenhum vídeo sai igual ao outro, mesmo com o mesmo estilo de motion.

A biblioteca se alimenta de referências: `alimentar()` recebe as medidas que o Mímico já tira de um vídeo (câmera por
plano, textos na tela) e, se houver, a análise plano a plano de uma ferramenta externa, e guarda o que aprendeu
(proporção de movimentos, força do zoom, tamanho/posição/cor dos textos) em biblioteca/networking.json.

É uma função EXTRA: não importa nem altera o Mímico, os pacotes de motion nem a direção. Quem produz o vídeo pede
`plano_de_video()` e usa as escolhas. Só biblioteca padrão do Python; nada pesado.
"""
from __future__ import annotations

import random
import statistics as st
from pathlib import Path

from ..util import RAIZ, gravar_json, ler_json

CURVAS = {"ease_out": "saida_suave", "ease_in_out": "entra_e_sai_suave", "ease_in": "entrada_suave", "linear": "linear", "instant": "seco"}
ARQUIVO = RAIZ / "biblioteca" / "networking.json"   # o que foi aprendido ou criado nesta instalação (fora do git)
MINIMO = 10

# 20 animações de entrada: de onde o overlay parte (frações da tela; escala; giro em graus; opacidade) até pousar no lugar
ANIMACOES = {
    "entra_esquerda": {"de": {"x": -1.0}, "dur_s": 0.45, "curva": "saida_suave"},
    "entra_direita": {"de": {"x": 1.0}, "dur_s": 0.45, "curva": "saida_suave"},
    "sobe": {"de": {"y": 1.0}, "dur_s": 0.45, "curva": "saida_suave"},
    "desce": {"de": {"y": -1.0}, "dur_s": 0.45, "curva": "saida_suave"},
    "zoom_entra": {"de": {"escala": 0.6, "opacidade": 0.0}, "dur_s": 0.4, "curva": "saida_suave"},
    "zoom_assenta": {"de": {"escala": 1.35, "opacidade": 0.0}, "dur_s": 0.4, "curva": "saida_suave"},
    "pop": {"de": {"escala": 0.2}, "dur_s": 0.35, "curva": "mola"},
    "surge": {"de": {"opacidade": 0.0}, "dur_s": 0.5, "curva": "linear"},
    "cortina_esquerda": {"de": {"mascara_x": 0.0}, "dur_s": 0.5, "curva": "saida_suave"},
    "cortina_cima": {"de": {"mascara_y": 0.0}, "dur_s": 0.5, "curva": "saida_suave"},
    "gira_entra": {"de": {"giro": -14.0, "escala": 0.8, "opacidade": 0.0}, "dur_s": 0.45, "curva": "saida_suave"},
    "cai_quica": {"de": {"y": -1.0}, "dur_s": 0.6, "curva": "quique"},
    "letra_a_letra": {"de": {"letras": 0.0}, "dur_s": 0.7, "curva": "linear"},
    "estica": {"de": {"escala_x": 0.0}, "dur_s": 0.4, "curva": "saida_suave"},
    "diagonal": {"de": {"x": -0.6, "y": 0.6, "opacidade": 0.0}, "dur_s": 0.5, "curva": "saida_suave"},
    "pisca": {"de": {"piscadas": 2.0}, "dur_s": 0.3, "curva": "linear"},
    "empurra": {"de": {"x": 1.0, "empurra_anterior": 1.0}, "dur_s": 0.5, "curva": "entra_e_sai_suave"},
    "desfoca_entra": {"de": {"desfoque": 18.0, "opacidade": 0.0}, "dur_s": 0.5, "curva": "saida_suave"},
    "treme_pousa": {"de": {"escala": 1.15, "tremor": 1.0}, "dur_s": 0.35, "curva": "saida_suave"},
    "conta": {"de": {"contagem": 0.0}, "dur_s": 0.9, "curva": "saida_suave"},
}
_IDS = list(ANIMACOES)
# 10 tipos de overlay de partida; o pacote de cada um são 10 das 20 animações (deslocadas, para os pacotes diferirem)
_TIPOS = ("numero", "titulo", "tarja", "lista", "nota", "mapa", "citacao", "comparacao", "selo", "rodape")
OVERLAYS = {chr(65 + i): {"tipo": t, "animacoes": [_IDS[(i * 3 + k * 2) % 20] for k in range(10)]} for i, t in enumerate(_TIPOS)}
OVERLAYS["A"]["animacoes"][-1] = "conta"   # número sempre pode contar

# 10 modelos de movimento de foto/vídeo: quanto anda no plano inteiro (fração do quadro; giro em graus)
MOVIMENTOS = {
    "chega_lento": {"zoom": 0.08}, "chega_forte": {"zoom": 0.18}, "afasta_lento": {"zoom": -0.08},
    "desliza_esquerda": {"x": -0.07, "zoom": 0.03}, "desliza_direita": {"x": 0.07, "zoom": 0.03},
    "sobe": {"y": -0.06, "zoom": 0.03}, "desce": {"y": 0.06, "zoom": 0.03}, "diagonal": {"x": 0.05, "y": -0.04, "zoom": 0.05},
    "respira": {"zoom": 0.02}, "soco": {"zoom": 0.14, "dur_s": 0.4},
}
MISTURA = {"chega_lento": 30, "chega_forte": 12, "afasta_lento": 12, "desliza_esquerda": 8, "desliza_direita": 8,
           "sobe": 6, "desce": 6, "diagonal": 8, "respira": 6, "soco": 4}


def biblioteca() -> dict:
    """A biblioteca em uso: a de partida mais o que esta instalação aprendeu ou criou (o arquivo vale por cima)."""
    u = ler_json(ARQUIVO, {}) or {}
    return {"animacoes": {**ANIMACOES, **(u.get("animacoes") or {})}, "overlays": {**OVERLAYS, **(u.get("overlays") or {})},
            "movimentos": {**MOVIMENTOS, **(u.get("movimentos") or {})}, "mistura": u.get("mistura") or MISTURA,
            "referencias": u.get("referencias") or {}}


def sortear(usos: int, semente, overlays: list[str] | None = None, escolhas: list[tuple[str, str]] | None = None,
            minimo: int = MINIMO) -> list[dict]:
    """`usos` pares (overlay, animação) para um vídeo: as escolhas feitas a dedo primeiro, o resto sorteado dos pacotes
    dos overlays pedidos (todos, se nenhum). Nunca o mesmo par em seguida; com `usos` >= `minimo` saem pelo menos
    `minimo` pares diferentes (se os pacotes escolhidos tiverem tantos). A mesma semente dá o mesmo sorteio."""
    b = biblioteca()
    ovs = overlays or sorted(b["overlays"])
    for o in ovs:
        if o not in b["overlays"]:
            raise ValueError(f"overlay desconhecido: {o}")
    pares = [(o, a) for o in ovs for a in b["overlays"][o]["animacoes"] if a in b["animacoes"]]
    for o, a in escolhas or []:
        if o not in b["overlays"] or a not in b["animacoes"]:
            raise ValueError(f"escolha desconhecida: {o} {a}")
    rng = random.Random(str(semente))
    rng.shuffle(pares)
    saida = list(escolhas or [])[:usos]
    fila = [p for p in pares if p not in saida]
    while len(saida) < usos:
        if not fila:   # usou todos os pares: recomeça em outra ordem
            fila = pares[:]
            rng.shuffle(fila)
        k = next((i for i, p in enumerate(fila) if not saida or (p != saida[-1] and (len(ovs) == 1 or p[0] != saida[-1][0]))), 0)
        saida.append(fila.pop(k))
    if usos >= minimo and len(set(saida)) < min(minimo, len(set(pares) | set(saida))):
        raise RuntimeError("sorteio com menos variações que o mínimo")   # não acontece: a fila só repete depois de esgotar
    return [{"overlay": o, "tipo": b["overlays"][o]["tipo"], "animacao": a, **b["animacoes"][a]} for o, a in saida]


def movimentos_do_video(planos: int, semente, mistura: dict | None = None) -> list[dict]:
    """Um modelo de movimento por plano, na proporção da mistura (a da biblioteca, ou a de uma referência), sem o mesmo
    modelo três vezes seguidas."""
    b = biblioteca()
    mist = {k: v for k, v in (mistura or b["mistura"]).items() if k in b["movimentos"] and v > 0} or MISTURA
    rng, saida = random.Random(f"mov-{semente}"), []
    nomes, pesos = list(mist), list(mist.values())
    while len(saida) < planos:
        m = rng.choices(nomes, pesos)[0]
        if len(nomes) > 1 and saida[-2:] == [m, m]:
            continue
        saida.append(m)
    return [{"movimento": m, **b["movimentos"][m]} for m in saida]


def plano_de_video(semente, usos_de_overlay: int, planos: int, paleta: list[str] | None = None, fonte: str | None = None,
                   overlays: list[str] | None = None, escolhas: list[tuple[str, str]] | None = None, referencia: str | None = None) -> dict:
    """O que um vídeo usa: paleta e fonte (escolhidas antes, valem para o vídeo inteiro), os overlays com as suas animações
    e o movimento de cada plano. `referencia`: nome de uma referência já aprendida (usa a mistura, a paleta e a fonte dela)."""
    ref = (biblioteca()["referencias"].get(referencia) or {}) if referencia else {}
    ovs = sortear(usos_de_overlay, semente, overlays, escolhas)
    return {"semente": str(semente), "paleta": paleta or ref.get("paleta") or [], "fonte": fonte or ref.get("fonte"),
            "da_referencia": ref.get("overlays") or {},   # como a referência faz os overlays entrarem e onde põe som
            "overlays": ovs, "variacoes": len({(o["overlay"], o["animacao"]) for o in ovs}),
            "movimentos": movimentos_do_video(planos, semente, ref.get("mistura"))}


def _movimento_do_plano(p: dict) -> str:
    """Modelo de movimento mais próximo de um plano medido (zoom_s, pan_x_s, pan_y_s: variação por segundo)."""
    d = float(p.get("dur_s") or 1.0)
    z, x, y = (float(p.get(k) or 0.0) * d for k in ("zoom_s", "pan_x_s", "pan_y_s"))
    if max(abs(z), abs(x), abs(y)) < 0.012:
        return "respira"
    if abs(x) > max(abs(z), abs(y)):
        return "desliza_direita" if x > 0 else "desliza_esquerda"
    if abs(y) > abs(z):
        return "desce" if y > 0 else "sobe"
    if z < 0:
        return "afasta_lento"
    return "soco" if d < 0.8 else "chega_forte" if z >= 0.12 else "chega_lento"


def _paleta(cores: list[str], n: int = 5) -> list[str]:
    """As cores mais usadas, sem quase-repetidas (#ffe433 e #ffe434 contam como a mesma)."""
    rgb = lambda c: tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))
    saida = []
    for c, _ in sorted(((c, cores.count(c)) for c in set(cores)), key=lambda x: (-x[1], x[0])):
        if len(c) == 7 and all(max(abs(a - b) for a, b in zip(rgb(c), rgb(k))) > 24 for k in saida):
            saida.append(c)
    return saida[:n]


def alimentar(nome: str, medidas: dict | None = None, analise: dict | None = None) -> dict:
    """Aprende com uma referência e guarda em biblioteca/networking.json → referencias[nome]:
    - `medidas`: as do Mímico (planos com zoom_s/pan_x_s/pan_y_s/dur_s; textos com cx, cy, altura_rel, cor, entrada);
    - `analise`: o que outra ferramenta de análise viu (tudo opcional): "planos" [{"dur_s", "zoom", "x", "y"}] já no plano
      inteiro; "entradas"/"saidas" {tipo: quantas vezes} dos overlays (corte, pop, surge, desliza, revela); "eventos"
      {"deslizes": {direita: n...}, "varreduras": {...}, "curvas": {...}, "dur_mediana_s"}; "som_na_entrada" {tipo: fração};
      "base" {tipo de plano: %}.
    Devolve o que aprendeu: mistura de movimentos, força mediana do zoom, o retrato dos textos na tela e, com a análise,
    como os overlays entram. Cada deslize visto vira uma animação nova da biblioteca, com a duração e a curva medidas."""
    planos = list((medidas or {}).get("planos") or [])
    planos += [{"dur_s": a.get("dur_s") or 1.0, "zoom_s": (a.get("zoom") or 0) / (a.get("dur_s") or 1.0),
                "pan_x_s": (a.get("x") or 0) / (a.get("dur_s") or 1.0), "pan_y_s": (a.get("y") or 0) / (a.get("dur_s") or 1.0)}
               for a in (analise or {}).get("planos") or []]
    an = analise or {}
    if not planos and not (an.get("entradas") or an.get("eventos")):
        raise ValueError("referência sem planos medidos")
    tipos = [_movimento_do_plano(p) for p in planos]
    mistura = {m: round(100 * tipos.count(m) / len(tipos)) for m in MOVIMENTOS if tipos.count(m)} if planos else {}
    zooms = [abs(float(p.get("zoom_s") or 0) * float(p.get("dur_s") or 1)) for p, t in zip(planos, tipos) if t.startswith("chega")]
    textos = [t for t in (medidas or {}).get("textos") or [] if not t.get("fixo")]
    cores = [((t.get("cor") or {}).get("texto") or "").lower() for t in textos]
    cores = [c for c in cores if c]
    entradas = [(t.get("entrada") or {}).get("tipo") for t in textos if (t.get("entrada") or {}).get("tipo")]
    ref = {"planos": len(planos), "mistura": mistura, "plano_mediano_s": round(st.median(float(p.get("dur_s") or 0) for p in planos), 2) if planos else None,
           "zoom_mediano": round(st.median(zooms), 3) if zooms else None,
           "textos": {"quantos": len(textos), "altura_mediana": round(st.median(t["altura_rel"] for t in textos), 3) if textos else None,
                      "centro_y_mediano": round(st.median(t["cy"] for t in textos), 3) if textos else None,
                      "entradas": {e: entradas.count(e) for e in sorted(set(entradas))}},
           "paleta": _paleta(cores)}
    u = ler_json(ARQUIVO, {}) or {}
    velha = (u.get("referencias") or {}).get(nome) or {}
    if not planos:   # só a análise dos overlays: o que o Mímico já tinha medido desta referência continua valendo
        ref = {**velha, **{k: v for k, v in ref.items() if v not in (None, {}, [], 0)}}
    if an.get("entradas") or an.get("eventos"):
        ev = an.get("eventos") or {}
        ref["overlays"] = {k: an[k] for k in ("entradas", "saidas", "som_na_entrada", "base") if an.get(k)}
        ref["overlays"]["eventos"] = ev
        curva = max(ev.get("curvas") or {"saida_suave": 1}, key=(ev.get("curvas") or {"saida_suave": 1}).get)
        de = {"direita": {"x": 1.0}, "esquerda": {"x": -1.0}, "cima": {"y": 1.0}, "baixo": {"y": -1.0}}
        for direcao in {**(ev.get("deslizes") or {}), **(ev.get("varreduras") or {})}:   # a biblioteca cresce com o que viu
            if direcao in de:
                u.setdefault("animacoes", {})[f"desliza_{direcao}_{nome}"] = {
                    "de": de[direcao], "dur_s": float(ev.get("dur_mediana_s") or 0.4), "curva": CURVAS.get(curva, "saida_suave"), "origem": nome}
    elif velha.get("overlays"):
        ref["overlays"] = velha["overlays"]
    u.setdefault("referencias", {})[nome] = ref
    if ref["zoom_mediano"]:   # o "chega" desta referência vira um modelo próprio, com a força que ela usa
        u.setdefault("movimentos", {})[f"chega_{nome}"] = {"zoom": ref["zoom_mediano"], "origem": nome}
    ARQUIVO.parent.mkdir(parents=True, exist_ok=True)
    gravar_json(ARQUIVO, u)
    return ref
