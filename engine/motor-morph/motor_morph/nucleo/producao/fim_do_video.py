# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Conferência do fim: todo vídeo que termina se confere sozinho e deixa o relatório de defeitos.

1. A revisão de qualidade (qualidade.py) roda sozinha, só com as medidas (sem IA, sem custo; a placa só entra se o vídeo
   mudou depois do relatório da montagem). O resultado é o mesmo revisao/qualidade.json que a tela de Revisão mostra.
   O botão Revisar continua para a revisão com a IA olhando os quadros em dúvida.
2. revisao/relatorio_defeitos.md junta etapas, avisos e achados, sem chaves nem dados pessoais. Ele vai no .zip do
   diagnóstico: o defeito chega a quem conserta o programa. O programa não mexe no próprio código (o catálogo de
   problemas proíbe a IA de reescrever o código no PC da pessoa).
Vale igual nas duas versões. Falha aqui vira aviso: o vídeo já está pronto.
"""
from __future__ import annotations

import time

from ..util import PROGRAMA, ler_json, log

AVISO = "REVISAO_DO_FIM"
ARQ = ("revisao", "relatorio_defeitos.md")


def _versao() -> str:
    v = PROGRAMA / "VERSAO.txt"
    return v.read_text(encoding="utf-8").strip() if v.exists() else "dev"


def _revisao(p) -> dict:
    """A revisão só com as medidas; a que já existe para este mesmo vídeo vale (não apaga a que a IA fez pelo botão)."""
    from . import qualidade
    rel = ler_json(p.pasta / "saida" / "relatorio.json") or {}
    feita = ler_json(qualidade.arquivo(p.pasta)) or {}
    if feita.get("estado") == "pronto" and rel.get("sha") and feita.get("video_sha") == rel.get("sha"):
        return feita
    return qualidade.conferir(p.pasta, ia=False)


def relatorio(p, rev: dict) -> str:
    """O texto do relatório de defeitos (sem chaves nem dados pessoais)."""
    from ..servidor.rotas_beta import sem_pessoal
    from ..config import cfg
    linhas = [f"# MOTOR MORPH: relatório de defeitos ({time.strftime('%Y-%m-%d %H:%M')})", "",
              f"- Versão: {_versao()}", f"- Projeto: {p.pasta.name}",
              f"- Formato: {p.entrada.get('formato', '16:9')} · estilo: {p.entrada.get('estilo') or '-'}", "", "## Etapas", "",
              "| Etapa | Estado | Tempo |", "|---|---|---|"]
    erros = []
    for nome, e in p.m["etapas"].items():
        linhas.append(f"| {nome} | {e.get('status', '?')} | {e.get('segundos', '-')} s |")
        if e.get("status") == "falhou":
            erros.append(f"### {nome}\n{e.get('erro', '')}\n\n```\n{(e.get('detalhe') or '')[-1500:]}\n```")
    avisos = [a for a in p.m.get("avisos", []) if a["codigo"] != AVISO]
    linhas += ["", f"## Avisos ({len(avisos)})", ""] + ([
        f"- `{a['codigo']}` ({a.get('etapa') or '-'}): {a['mensagem'][:400]}" for a in avisos] or ["- nenhum"])
    linhas += ["", "## Conferência do fim (medidas, sem IA)", "", f"- Estado: {rev.get('estado')}"
               + (f" · {rev.get('erro')}" if rev.get("erro") else "")]
    linhas += [f"- [{a['gravidade']}] {a['categoria']}" + (f" · cena {a['cena']}" if a.get("cena") is not None else "")
               + f": {a['evidencia']} → {a['acao']}" for a in rev.get("achados", [])]
    if erros:
        linhas += ["", "## Etapas que falharam", ""] + erros
    return sem_pessoal("\n".join(linhas) + "\n", dict(cfg()))


def conferir(p) -> dict:
    """Roda no fim da produção (vídeo montado). Devolve a revisão; nunca derruba a produção."""
    from ..servidor.web import video_final
    if not video_final(p.pasta):
        return {}
    p.m["avisos"] = [a for a in p.m["avisos"] if a["codigo"] != AVISO]  # vale só a conferência desta rodada
    try:
        rev = _revisao(p)
        p.caminho(*ARQ).write_text(relatorio(p, rev), encoding="utf-8")
    except Exception as e:  # noqa: BLE001  o vídeo já está pronto: a conferência que não saiu fica visível
        p.aviso(AVISO, f"a conferência do fim não saiu: {str(e)[:200]}")
        return {}
    graves = [a for a in rev.get("achados", []) if a["gravidade"] == "erro"]
    if rev.get("estado") != "pronto":  # qualidade.conferir não levanta: devolve estado "falhou"
        p.aviso(AVISO, f"a conferência do fim falhou: {str(rev.get('erro'))[:200]}. "
                       "Relatório de defeitos em revisao/relatorio_defeitos.md")
    elif rev.get("achados"):
        p.aviso(AVISO, f"a conferência do fim achou {len(rev['achados'])} ponto(s) ({len(graves)} erro(s)); "
                       "veja na Revisão. Relatório de defeitos em revisao/relatorio_defeitos.md")
    else:
        p.salvar()
    log(f"  conferência do fim: {rev.get('estado')} · {len(rev.get('achados', []))} achado(s); "
        "relatório de defeitos em revisao/relatorio_defeitos.md")
    return rev
