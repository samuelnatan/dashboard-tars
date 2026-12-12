# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
r"""Tabela de medição de um vídeo de prova contra o vídeo anterior do mesmo canal. A produção roda sozinha no fim (depois
da entrega); a skill relatorio-de-prova roda à mão. Só lê arquivos.

Uso (na pasta do MOTOR MORPH):
  .venv\Scripts\python.exe ferramentas\relatorio_prova.py <projeto> [<projeto anterior>]
Sem o anterior, escolhe sozinho o projeto pronto mais novo do mesmo canal (ou, sem canal, do mesmo idioma).
Grava projetos/<projeto>/conferencia/relatorio.md e mostra o mesmo texto.

De onde vem cada número:
  tempo por etapa e tokens ...... execucao.log e custos do projeto.json (ferramentas/medir_producao.py)
  mistura (% do lugar, motion) .. midia/midia.json × duração das cenas em direcao/cenas.json (tempo de tela)
  trocas à mão por tipo ......... conferencia/trocas.json (gravado pelo trocar.py da skill conferir-por-quadros)
  avisos ........................ avisos do projeto.json, contados por código
  achados de código ............. conferencia/achados.txt (uma linha por achado, escrita durante a produção)
"""
from __future__ import annotations

import collections
import json
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parents[1])]
from medir_producao import VOZ, medir  # noqa: E402
from motor_morph.nucleo.caminhos import DADOS as RAIZ  # noqa: E402  (projetos/ mora nos dados, que podem ser outra pasta)

AVISOS_CHAVE = ("MIDIA_GENERICA", "SEM_MATERIAL_REAL", "LUGAR_SEM_MATERIAL", "TEXTO_TELA_IDIOMA", "FAIXA_MOTION",
                "JUIZ_INDISPONIVEL", "IA_COTA", "TEMPOS_FRACOS", "CANAL_REPETIDO", "MISTURA_FORA_DA_META")


def _json(arq: Path, padrao, lista: bool = False):
    try:
        d = json.loads(arq.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return padrao
    return d.get("cenas", d) if lista and isinstance(d, dict) else d


def mistura(pasta: Path) -> dict:
    """% do tempo de tela: material do lugar, motion, imagem gerada, real sem lugar."""
    dur = {int(c["n"]): float(c.get("dur") or 0) for c in _json(pasta / "direcao" / "cenas.json", [], True)}
    t = collections.Counter()
    for x in _json(pasta / "midia" / "midia.json", [], True):
        d = dur.get(int(x["n"]), 0)
        if x.get("tipo") == "motion":
            t["motion"] += d
        elif x.get("tipo") == "ia":
            t["imagem gerada"] += d
        elif x.get("do_lugar") in ("lugar", "regiao"):
            t["material do lugar"] += d
        else:
            t["real sem lugar"] += d
    tot = sum(t.values()) or 1
    return {k: round(100 * v / tot, 1) for k, v in t.items()} | {"_cenas": len(dur), "_tela_min": round(tot / 60, 1)}


def trocas(pasta: Path) -> dict:
    """Cena contada pela 1.ª vez = troca à mão (contada antes de corrigir); a mesma cena contada de novo numa volta
    seguinte = sobrou depois de refazer."""
    reg = _json(pasta / "conferencia" / "trocas.json", {}) or {}
    rod = (reg.get("rodadas") or []) if isinstance(reg, dict) else []
    # a troca à mão pela tela (edicao) resolve a cena sem passar pelo trocas.json: não sobrou (caso real: "8" eram 2)
    a_mao = {int(x["n"]) for x in _json(pasta / "midia" / "midia.json", [], True)
             if x.get("tipo") == "proprio" or (x.get("juiz") or {}).get("encaixe") == "escolha manual"}
    por, vistas, depois = collections.Counter(), set(), 0
    for r in rod:
        novas = set()
        for k, v in r["motivos"].items():
            for n in v:
                if n in vistas:
                    depois += n not in a_mao
                else:
                    por[k] += 1
                    novas.add(n)
        vistas |= novas
    return {"total": sum(por.values()), "por_motivo": dict(por), "rodadas": len(rod), "depois": depois}


def anterior(pasta: Path) -> Path | None:
    e = json.loads((pasta / "projeto.json").read_text(encoding="utf-8"))["entrada"]
    cands = []
    for pj in (RAIZ / "projetos").glob("*/projeto.json"):
        if pj.parent == pasta or pj.parent.name >= pasta.name or not (pj.parent / "saida" / "video_final.mp4").exists():
            continue
        o = json.loads(pj.read_text(encoding="utf-8")).get("entrada") or {}
        if (e.get("canal") and o.get("canal") == e.get("canal")) or (o.get("idioma") == e.get("idioma") and o.get("formato") == e.get("formato")):
            cands.append(pj.parent)
    return max(cands, key=lambda p: p.name) if cands else None


def resumo(pasta: Path) -> dict:
    m = medir(pasta)
    pj = json.loads((pasta / "projeto.json").read_text(encoding="utf-8"))
    rel = _json(pasta / "saida" / "relatorio.json", {}) or {}
    return {"etapas": {k: s / 60 for k, (_, s) in m["etapas"].items()},
            "sem_voz": sum(s for k, (_, s) in m["etapas"].items() if k not in VOZ) / 60,
            "total": sum(s for _, s in m["etapas"].values()) / 60,
            "tokens": sum(x[3] for x in m["chamadas"].values()), "mistura": mistura(pasta), "trocas": trocas(pasta),
            "avisos": collections.Counter(a.get("codigo") for a in pj.get("avisos") or []),
            "duracao": ((rel.get("video") or {}).get("duracao") or 0) / 60, "caracteres": pj["entrada"].get("chars_alvo")}


def tabela(a: dict | None, b: dict, nome_a: str, nome_b: str) -> str:
    g = (lambda f: f(a)) if a else (lambda f: None)
    fmt = lambda v, suf="": "—" if v in (None, "") else (f"{v:.1f}{suf}" if isinstance(v, float) else f"{v}{suf}")  # noqa: E731
    L = [f"| Item | Anterior ({nome_a}) | Este ({nome_b}) |", "|---|---|---|"]
    linha = lambda rot, f, suf="": L.append(f"| {rot} | {fmt(g(f), suf)} | {fmt(f(b), suf)} |")  # noqa: E731
    linha("Duração do vídeo (min)", lambda r: r["duracao"])
    linha("Caracteres pedidos", lambda r: r["caracteres"])
    for k in sorted(set(b["etapas"]) | set((a or {}).get("etapas", {})), key=lambda k: -b["etapas"].get(k, 0)):
        linha(f"Tempo: {k} (min)", lambda r, k=k: r["etapas"].get(k))
    linha("Tempo total sem a voz (min)", lambda r: r["sem_voz"])
    linha("Tempo total (min)", lambda r: r["total"])
    linha("Tokens das IAs do MOTOR MORPH", lambda r: r["tokens"])
    for k in ("material do lugar", "motion", "imagem gerada", "real sem lugar"):
        linha(f"Mistura: {k}", lambda r, k=k: r["mistura"].get(k, 0.0), "%")
    linha("Trocas à mão (contadas antes de corrigir)", lambda r: r["trocas"]["total"] if r["trocas"]["rodadas"] else None)
    for k in sorted(b["trocas"]["por_motivo"]):
        linha(f"  trocas: {k}", lambda r, k=k: r["trocas"]["por_motivo"].get(k) if r["trocas"]["rodadas"] else None)
    linha("Trocas que sobraram depois de refazer", lambda r: r["trocas"]["depois"] if r["trocas"]["rodadas"] else None)
    for k in AVISOS_CHAVE:
        linha(f"Aviso {k}", lambda r, k=k: r["avisos"].get(k, 0))
    return "\n".join(L)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    p = RAIZ / "projetos" / sys.argv[1]
    q = RAIZ / "projetos" / sys.argv[2] if len(sys.argv) > 2 else anterior(p)
    b, a = resumo(p), (resumo(q) if q else None)
    outros = {k: v for k, v in b["avisos"].items() if k not in AVISOS_CHAVE}
    achados = p / "conferencia" / "achados.txt"
    texto = "\n".join([
        f"# Relatório de prova: {json.loads((p / 'projeto.json').read_text(encoding='utf-8'))['entrada']['titulo']}", "",
        f"Projeto: `{p.name}` · comparado com: `{q.name if q else 'nenhum (1.º vídeo do canal)'}`", "",
        tabela(a, b, q.name[:15] if q else "-", p.name[:15]), "",
        "Outros avisos: " + (", ".join(f"{k} {v}" for k, v in sorted(outros.items())) or "nenhum"), "",
        "## Achados de código", achados.read_text(encoding="utf-8").strip() if achados.exists() else "nenhum anotado", ""])
    (p / "conferencia").mkdir(parents=True, exist_ok=True)
    (p / "conferencia" / "relatorio.md").write_text(texto, encoding="utf-8")
    print(texto)
    print(f"\nGRAVADO em {p / 'conferencia' / 'relatorio.md'}")
