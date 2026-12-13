# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Tempo estimado para gerar o vídeo (barra da produção), aprendido no PC de quem usa.

Cada etapa grava quantos segundos levou (projeto.json). Aqui a etapa vira "segundos por (1 + minutos de vídeo)": o 1 é o
custo fixo (carregar modelo, abrir navegador), o resto cresce com o vídeo. Vale a mediana dos vídeos mais recentes deste
PC, do mesmo tipo (longo ou Short), sem a espera pela placa de vídeo ocupada por outra tarefa. Sem histórico, vale a tabela
inicial (medida numa RX 7600 8 GB) e a tela diz que é inicial: depois do 1º vídeo a conta já é a da placa de cada um.
Cérebro mais lento escolhido na tela Inteligência (medido em 10/11) multiplica as etapas de texto.
"""
from __future__ import annotations

import glob
import json
import statistics
import time
from pathlib import Path

from .util import RAIZ, ler_json

# s por (1 + min de vídeo), mediana dos projetos desta máquina em 10/11 (RX 7600); só vale até haver histórico próprio
PADRAO = {  # miniatura: segundos fixos (não cresce com o vídeo; 1 capa desde 14/11, eram 3 em 100 s); cenas_claude: Claude MOTOR MORPH, 3 blocos de 12 s em paralelo
    "longo": {"roteiro": 46, "voz": 104, "tempos": 16, "direcao": 11, "cenas_claude": 0, "midia": 184, "legenda": 1,
              "render_cenas": 23, "montagem": 6, "miniatura": 40,
              "animado": 150},  # medido em 09/12: 286 s para 55 s de vídeo (a IA escreve, conserta e olha os quadros: ~4 min por minuto)
    "short": {"roteiro": 83, "voz": 119, "tempos": 16, "direcao": 11, "cenas_claude": 570, "midia": 159, "legenda": 1,
              "render_cenas": 30, "montagem": 6, "miniatura": 40, "plano_personagem": 26, "render_personagem": 40},
}
FIXAS = {"miniatura"}
FATOR_CEREBRO = {"opencode": 6.7, "antigravity": 3.8}  # × Claude Sonnet: direção (OpenCode) e juiz de imagem (Gemini), 10/11
AREA_DA_ETAPA = {"roteiro": "escrita", "direcao": "direcao"}  # etapas cujo tempo é quase todo a resposta da IA
ETAPAS_DE_IA = (*AREA_DA_ETAPA, "cenas_claude")  # atrasou aqui = a IA de texto demorando, nunca a placa (caso de 10/12)
RECENTES = 12        # só os vídeos mais recentes: o MOTOR MORPH fica mais rápido com o tempo
_CACHE: dict = {}    # (taxas, quando): a tela pergunta a cada poucos segundos; o histórico muda devagar


def _tipo(entrada: dict) -> str:
    return "short" if entrada.get("formato") == "9:16" else "longo"


def _espera_gpu(m: dict, etapa: str) -> float:
    return sum(float(c.get("espera_gpu_s") or 0) for c in m.get("custos") or [] if str(c.get("etapa", "")).split(".")[0] == etapa)


def taxas(raiz: Path = RAIZ) -> dict:
    """{tipo: {etapa: (s por (1+min), amostras)}} medido nos projetos deste PC; cache de 60 s."""
    if _CACHE.get("raiz") == raiz and time.time() - _CACHE.get("quando", 0) < 60:
        return _CACHE["taxas"]
    amostras: dict = {}
    arqs = sorted(glob.glob(str(raiz / "projetos" / "*" / "projeto.json")), key=lambda f: Path(f).stat().st_mtime, reverse=True)
    for f in arqs[:200]:
        try:
            m = json.loads(Path(f).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        dur = (ler_json(Path(f).parent / "audio" / "voz.json", {}) or {}).get("duracao")
        if not dur or dur < 10:
            continue
        por = amostras.setdefault(_tipo(m.get("entrada") or {}), {})
        for etapa, e in (m.get("etapas") or {}).items():
            s = float(e.get("segundos") or 0) - _espera_gpu(m, etapa)
            lista = por.setdefault(etapa, [])
            if e.get("status") == "ok" and s > 0.5 and len(lista) < RECENTES:
                lista.append(s if etapa in FIXAS else s / (1 + dur / 60))
    out = {t: {e: (statistics.median(v), len(v)) for e, v in por.items() if v} for t, por in amostras.items()}
    _CACHE.update(raiz=raiz, quando=time.time(), taxas=out)
    return out


def _minutos(p) -> float:
    voz = ler_json(p.caminho("audio", "voz.json"), {}) or {}
    if voz.get("duracao"):
        return voz["duracao"] / 60
    from .producao.roteiro import chars_por_minuto
    e = p.entrada
    return (e.get("chars_alvo") or e.get("caracteres") or 10000) / chars_por_minuto(e)


def _fator(etapa: str, p) -> float:
    area = AREA_DA_ETAPA.get(etapa)
    if not area:
        return 1.0
    from .cadeia_validada import cadeia
    return FATOR_CEREBRO.get(cadeia(area, p)[0].split(":")[0], 1.0)


def estimar(p) -> dict:
    """Tempo de cada etapa e quanto falta. {"total_s", "restante_s", "feito_s", "inicial": bool, "etapas": [...]}."""
    from .projeto import ordem_de
    tipo, minutos = _tipo(p.entrada), _minutos(p)
    medido = taxas().get(tipo, {})
    linhas, feito, restante, inicial, atrasada = [], 0.0, 0.0, False, None
    for etapa in ordem_de(p.entrada):
        e = (p.m.get("etapas") or {}).get(etapa) or {}
        taxa, n = medido.get(etapa, (None, 0))
        if taxa is None:
            taxa, inicial = PADRAO[tipo].get(etapa, 30), inicial or etapa in PADRAO[tipo]
        prev = (taxa if etapa in FIXAS else taxa * (1 + minutos)) * _fator(etapa, p)
        if e.get("status") == "ok":
            s, estado = float(e.get("segundos") or 0), "feito"
            feito += s
        elif e.get("status") == "rodando" and e.get("inicio"):
            h, mi, se = (int(x) for x in str(e["inicio"]).split(":"))
            agora = time.localtime()
            corrido = max(0.0, (agora.tm_hour * 3600 + agora.tm_min * 60 + agora.tm_sec) - (h * 3600 + mi * 60 + se)) % 86400
            s, estado = max(prev, corrido + 5), "rodando"  # passou da previsão: não promete que acaba já
            atrasada = etapa if corrido > prev * 1.2 else atrasada
            feito += corrido
            restante += s - corrido
        else:
            s, estado = prev, "falta"
            restante += prev
        linhas.append({"etapa": etapa, "s": round(s), "estado": estado, "amostras": n})
    total = feito + restante
    return {"total_s": round(total), "restante_s": round(restante), "feito_s": round(feito), "minutos_video": round(minutos, 1),
            "inicial": inicial, "atrasada": atrasada, "atrasada_ia": atrasada in ETAPAS_DE_IA, "etapas": linhas}


CAPRICHO_INFO = {  # o que a tela mostra de cada capricho (achado T031); o dinheiro não é medido: a IA vai pela assinatura
    "rapido": ("Rápido", "cenas montadas pelo MOTOR MORPH a partir dos estilos; quase nada de IA além do roteiro e da direção"),
    "padrao": ("Padrão", "cada trecho de ~12 s vira uma cena nova no estilo, feita pelo Claude (Opus), sem a revisão do Claude MOTOR MORPH"),
    "claude_motor_morph": ("Claude MOTOR MORPH", "cada trecho de ~12 s vira uma cena nova feita pelo Claude (Opus): usa bem mais da sua cota de IA"),
}


def por_capricho(p) -> list[dict]:
    """Tempo total da produção em cada capricho (o total, não o que falta: vídeo pronto não vira "~1 min"; achado T036).
    A diferença entre eles é a etapa das cenas do Claude MOTOR MORPH: no Rápido ela não faz nada; no Claude MOTOR MORPH vale o
    tempo real dela (se já rodou), o medido neste PC ou a tabela inicial dos Shorts."""
    from .opcionais import caprichos
    CAPRICHOS = caprichos()
    base, curto = estimar(p), p.entrada.get("formato") == "9:16" and p.entrada.get("modo") != "cortes"
    cc = next((linha for linha in base["etapas"] if linha["etapa"] == "cenas_claude"), None)
    cc_s = cc["s"] if cc else 0
    sem_cc = base["total_s"] - cc_s
    taxa = (taxas().get("short", {}).get("cenas_claude") or (None,))[0] or PADRAO["short"]["cenas_claude"]
    com_cc = sem_cc + (cc_s if cc and cc["estado"] == "ok" and cc_s else taxa * (1 + _minutos(p)))
    out = []
    for c in ("rapido", "padrao", "claude_motor_morph"):
        nome, nota = CAPRICHO_INFO[c]
        motivo = "não faz parte desta versão do MOTOR MORPH" if c not in CAPRICHOS else "só nos Shorts" if c != "rapido" and not curto else ""
        out.append({"id": c, "nome": nome, "nota": nota, "disponivel": not motivo, "motivo": motivo,
                    "total_s": None if motivo else round(sem_cc if c == "rapido" else com_cc)})
    return out
