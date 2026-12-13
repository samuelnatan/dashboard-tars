# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Mistura do material: meta × medido, por TEMPO DE TELA (não por número de cenas).

Três classes: real (filmagens e fotos da internet com origem conferida, e material próprio), IA (imagem ou vídeo
gerado: Pollinations, OpenAI, ChatGPT ou Flow importados) e motion. No modo "sobre a filmagem" o motion entra por
cima: real + IA somam o vídeo todo e o motion é medido à parte (cobertura). Padrão do estúdio: 40% real, o resto IA,
20% de motion; a pessoa muda no painel, e o aviso compara com o que ela escolheu (a meta do projeto).
"""
from __future__ import annotations

from ..util import gravar_json, ler_json

REGRA_CANAL = {"real_pct": 40, "motion_pct": 20, "real_min": 30, "real_max": 50, "motion_min": 20}
TOLERANCIA = 10  # pontos percentuais: fora disso, aviso visível


def ritmo_da_regra(e: dict) -> dict:
    """O ritmo do padrão do estúdio, o mesmo na criação (web._novo) e no "aplicar a regra" (auditoria 14/11: no longo o
    aplicar mexia em campos que o painel de tipos ignora, e os valores antigos do painel continuavam valendo)."""
    from .ritmo import validar
    r = REGRA_CANAL
    if e.get("formato") != "9:16":  # longo: painel de montagem (tipos por tempo de tela) com motion por cima
        base = {"ritmo": "lento", "abertura_s": 30, **(e.get("ritmo") or {})}
        return validar({**base, "tipos": {"video_real": r["real_pct"], "imagem_gerada": 100 - r["real_pct"]},
                        "sobre_min": 3, "motion_max_s": 4})[0]
    return validar({**(e.get("ritmo") or {}), "motion_pct": r["motion_pct"], "modo": "sobre", "cada_s": 10.0, "dur_s": 2.0})[0]


def classe(r: dict) -> str | None:
    tipo = r.get("tipo")
    if tipo == "preto":
        return None  # tela preta de fim: fora da conta
    if tipo in ("motion", "claude_motor_morph"):  # bloco do Claude MOTOR MORPH: animação inteira (motor_morph/nucleo/shorts/capricho.py)
        return "motion"
    if tipo == "ia":
        return "ia"
    if tipo == "proprio" and (r.get("fonte") or {}).get("provedor") == "geracao_externa":
        return "ia"  # Flow / ChatGPT importados pela pasta temporária
    return "real"


def _dos_tipos(t: dict) -> dict:
    return {"real": t.get("video_real", 0) + t.get("imagem_real", 0), "ia": t.get("imagem_gerada", 0) + t.get("video_gerado", 0),
            "motion": t.get("motion_inteiro", 0)}


def meta(e: dict) -> dict:
    """O que o projeto pede, em % do tempo do vídeo."""
    from .ritmo import validar
    rc = validar(e["ritmo"])[0] if e.get("ritmo") else None
    if rc and rc.get("tipos") and e.get("formato") != "9:16":  # painel dos vídeos longos: as caixinhas já dizem tudo
        from ..opcionais import ritmo_do_projeto
        # com canal imitado a direção segue a proporção DELE (regra de 13/11), não a do painel: a meta é a que valeu, e o
        # relatório diz que houve troca (vídeo de 03/12: aviso "meta 40%" num vídeo em que o canal mandava 100% real)
        painel, vale = _dos_tipos(rc["tipos"]), _dos_tipos(validar(ritmo_do_projeto(e))[0].get("tipos") or rc["tipos"])
        troca = {"origem": "canal imitado", "painel_real": painel["real"], "painel_ia": painel["ia"]} if vale != painel else {}
        return {**vale, "motion_modo": "cena", "automatico": False, **troca}
    busca = e.get("busca") or {}
    real_pct = {"real": 100, "gerada": 0}.get(busca.get("origem"), busca.get("real_pct") if busca.get("proporcao") == "manual" else None)
    motion = rc["motion_pct"] if rc else None
    tela_motion = motion if rc and rc["modo"] == "cena" else 0
    base = 100 - (tela_motion or 0)
    return {"real": None if real_pct is None else round(base * real_pct / 100), "ia": None if real_pct is None else round(base * (100 - real_pct) / 100),
            "motion": motion, "motion_modo": rc["modo"] if rc else None, "automatico": real_pct is None}


def medir(p) -> dict:
    """Depois da mídia (e de novo depois do render): quanto ficou de cada classe na tela, e de onde veio o real."""
    cenas = {c["n"]: c for c in ler_json(p.caminho("direcao", "cenas.json"), []) or []}
    midia = ler_json(p.caminho("midia", "midia.json"), []) or []
    total = sum(c["fim"] - c["ini"] for c in cenas.values() if c.get("tipo") != "preto") or 1.0
    seg, fontes = {"real": 0.0, "ia": 0.0, "motion": 0.0}, {}
    for r in midia:
        c = cenas.get(r["n"])
        k = classe(r)
        if not c or not k:
            continue
        seg[k] += c["fim"] - c["ini"]
        prov = (r.get("fonte") or {}).get("provedor") or ("motion" if k == "motion" else "?")
        chave = f"{prov} · {'vídeo' if r.get('meio') == 'video' else 'foto' if r.get('meio') == 'foto' else 'motion'}"
        fontes[chave] = fontes.get(chave, 0) + 1
    efetivo = {k: round(100 * v / total) for k, v in seg.items()}
    plano = ler_json(p.caminho("direcao", "plano_ritmo.json"), {}) or {}
    m = meta(p.entrada)
    claude = any(r.get("tipo") == "claude_motor_morph" for r in midia)  # capricho Claude MOTOR MORPH: a meta de real × IA não vale
    # motion na tela pelos arquivos de agora (cena trocada depois do render conta), sobreposição simultânea conta uma vez
    from .ritmo import cobertura
    sobre = ler_json(p.caminho("direcao", "sobreposicoes.json"), []) or []
    meios = {r["n"]: "motion" if classe(r) == "motion" else r.get("meio") for r in midia}
    fim = max((c["fim"] for c in cenas.values()), default=0.0)
    efetivo["motion_total"] = round(cobertura(list(cenas.values()), sobre, fim, meios)) if fim else 0
    efetivo["motion_sobre"] = max(0, efetivo["motion_total"] - efetivo["motion"])
    if m["motion_modo"] == "sobre" and not claude:
        efetivo["motion"] = efetivo["motion_total"] if fim else plano.get("planejado")
    reservas = sum(1 for r in midia if r.get("motivo_reserva"))
    avisos = []
    if m["real"] is not None and not claude and abs(efetivo["real"] - m["real"]) > TOLERANCIA:
        troca = (f"; o painel pedia {m['painel_real']}% real e {m['painel_ia']}% gerada, mas vale a proporção do canal imitado"
                 if m.get("origem") else "")
        avisos.append(f"Material real ficou em {efetivo['real']}% do tempo (meta {m['real']}%{troca})"
                      + (f": {reservas} cena(s) caíram na reserva porque a busca não achou material aprovado" if reservas else ""))
    if m["motion"] and efetivo.get("motion") is not None and efetivo["motion"] < m["motion"] - TOLERANCIA:
        avisos.append(f"Motion ficou em {efetivo['motion']}% (meta {m['motion']}%)")
    r = {"meta": m, "efetivo": efetivo, "segundos": {k: round(v, 1) for k, v in seg.items()}, "duracao": round(total, 1),
         "fontes": dict(sorted(fontes.items(), key=lambda x: -x[1])), "reservas": reservas, "avisos": avisos}
    gravar_json(p.caminho("midia", "mistura.json"), r)
    for a in avisos:
        p.aviso("MISTURA_FORA_DA_META", a)
    return r
