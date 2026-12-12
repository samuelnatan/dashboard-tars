# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Rotas e campos da área GESTÃO (telas 08, 09, 11, 12, 23, 27): projetos, biblioteca de motion, roteiro próprio,
predefinições e conexões. Carregado por web.py (_extensoes); validação na fronteira."""
from __future__ import annotations

import time

from ...nucleo.util import gravar_json, ler_json, sha

VERIFICACOES = ("motor_morph_nerd",)
S_ACHADOS = {
    "type": "object",
    "properties": {"achados": {"type": "array", "items": {"type": "object", "properties": {
        "skill": {"type": "string", "enum": list(VERIFICACOES)},
        "trecho": {"type": "string", "description": "cópia EXATA de um trecho do roteiro"},
        "sugestao": {"type": "string", "description": "texto que substituiria o trecho"},
        "motivo": {"type": "string"}}, "required": ["skill", "trecho", "sugestao", "motivo"]}}},
    "required": ["achados"],
}


def campos(d: dict, out: dict) -> None:
    if "manter_texto" in d:
        out["manter_texto"] = bool(d["manter_texto"])
    if "texto_original" in d:  # roteiro próprio: o texto importado fica guardado como veio
        out["texto_original"] = str(d["texto_original"] or "")[:400_000]


def _parado(pasta) -> None:
    from ...nucleo.servidor.web import _pid_vivo
    if _pid_vivo(pasta):
        raise ValueError("Espere a etapa atual terminar (ou cancele) antes de mudar o projeto.")


def _verificar_roteiro(pasta, d: dict) -> dict:
    """Revisões do roteiro próprio: as skills de verdade (cerebro.skill) produzem sugestões; o texto não é reescrito."""
    from ...nucleo import cerebro
    from ...nucleo.llm import perguntar
    from ...nucleo.projeto import Projeto
    texto = str(d.get("texto") or "").strip()[:400_000]
    if len(texto) < 50:
        raise ValueError("Cole ou importe o roteiro antes de verificar.")
    from ...nucleo.producao.roteiro import normalizar_skills
    pedidas = [k for k in VERIFICACOES if normalizar_skills(d.get("skills") or {"motor_morph_nerd": False})[k]]
    if not pedidas:
        raise ValueError("Ligue pelo menos uma revisão.")
    p = Projeto(pasta) if pasta else None
    e = p.entrada if p else {"skills_versao": d.get("skills_versao") or {}}
    usadas, blocos = [], []
    for k in pedidas:
        s = cerebro.skill(k, e)
        usadas.append({"skill": k, "origem": s["origem"], "versao": s["versao"]})
        blocos.append(f"===== INSTRUÇÃO '{k}' ({s['origem']}) =====\n{s['texto']}")
    instr = str(d.get("instrucoes") or "")[:1000]
    r = perguntar("O roteiro abaixo foi escrito pelo usuário e deve ser PRESERVADO. Aplique as instruções de revisão só para "
                  "APONTAR achados: para cada um, copie o trecho exato do roteiro, a sugestão que o substituiria e o motivo. "
                  "Não reescreva o roteiro inteiro, não invente fatos; o que não puder ser confirmado vira achado com o motivo. "
                  "Campo 'skill' = nome da instrução que gerou o achado.\n" + (f"Instruções do usuário: {instr}\n" if instr else "") +
                  "\n\n".join(blocos) + f"\n\n===== ROTEIRO =====\n{texto}", S_ACHADOS,
                  ferramentas=["WebSearch", "WebFetch"],
                  projeto=p, etapa="roteiro.verificar", timeout=1800)
    achados = [a for a in r["achados"] if a["trecho"] and a["trecho"] in texto and a["skill"] in pedidas]
    out = {"achados": achados, "descartados": len(r["achados"]) - len(achados), "skills": usadas,
           "quando": time.strftime("%Y-%m-%d %H:%M:%S"), "versao_texto": sha(texto)[:12]}
    if pasta:
        gravar_json(pasta / "roteiro" / "verificacao_propria.json", out)
    return out


def GET(partes, dados, h):
    if len(partes) == 4 and partes[:3] == ["api", "gestao", "verificacao"]:
        return ler_json(h._projeto(partes[3]) / "roteiro" / "verificacao_propria.json", {}) or {}
    if partes == ["api", "gestao", "motion", "copias"]:
        from ...nucleo.motion.motion_estilos import copias
        return copias()
    return None


def POST(partes, dados, h):
    if partes[:3] != ["api", "gestao"]:
        return None
    if partes[3:] == ["roteiro", "verificar"]:
        return _verificar_roteiro(h._projeto(dados["projeto"]) if dados.get("projeto") else None, dados)
    if partes[3:] == ["motion", "copia"]:
        from ...nucleo.motion.motion_estilos import criar_copia
        return criar_copia(str(dados.get("base") or ""), dados.get("nome"), dados.get("cores"))
    if partes[3:] == ["predefinicoes", "copia"]:  # Criar cópia: qualquer predefinição vira uma própria, editável
        from ...nucleo.producao.edicao import predefinicoes, salvar_predefinicao_valores
        orig = next((x for x in predefinicoes() if x["id"] == dados.get("id")), None)
        if not orig:
            raise ValueError("Predefinição não encontrada.")
        return salvar_predefinicao_valores(dados.get("nome") or f"{orig['nome']} (cópia)", orig.get("descricao", ""), orig["valores"],
                                           orig.get("escopo"), orig.get("alvo"))
    if partes[3:] == ["predefinicoes", "salvar"]:  # Salvar para: este projeto, minha biblioteca ou canal
        from ...nucleo.producao.edicao import salvar_predefinicao
        from ...nucleo.projeto import Projeto
        e = Projeto(h._projeto(str(dados.get("projeto") or ""))).entrada
        escopo = dados.get("escopo") if dados.get("escopo") in ("biblioteca", "projeto", "canal") else "biblioteca"
        alvo = {"projeto": dados.get("projeto"), "canal": e.get("estilo")}.get(escopo)
        return salvar_predefinicao(dados, e, escopo, alvo)
    return None
