# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Junta as partes da interface nova (interface/telas_partes/*.json, uma por tela) em três arquivos gerados:

- interface/telas.json: o modo de cada função do catálogo em cada tela (testes/test_interface_zero_perda.py lê este);
- interface/src/telas/rotas.js: os endereços que já têm tela nova (os outros continuam abrindo a tela atual, em /chat);
- interface/src/telas/indice.js: endereço -> componente e a cerca do CSS dele (as classes e-<arquivo> dos CSS de tela que o
  componente carrega, direto ou por quem ele importa; a montagem cerca cada CSS de tela com @scope, ver interface/vite.config.js).

Cada parte: {"tela": "roteiro", "rotas": {"/p/:id/roteiro": "src/telas/projeto/Roteiro.jsx"},
             "arquivos": ["src/telas/projeto/Roteiro.jsx", ...], "funcoes": {"<id do catálogo>": "feito" | "ponte" | "em_breve"}}.
interface/telas_partes/_cobertas.json: lista das áreas do catálogo já completas na interface nova.
Assim cada tela nasce numa pasta só dela e ninguém edita os três arquivos comuns à mão.

Uso: python ferramentas/juntar_telas.py   (antes de "npm run build")
"""
import json
import re
import sys
from pathlib import Path

INTERFACE = Path(__file__).resolve().parents[1] / "interface"
PARTES = INTERFACE / "telas_partes"
ESTILO = INTERFACE / "src" / "estilo"
IMPORTA = re.compile(r"""(?:\bfrom|\bimport)\s*\(?\s*["'](\.[^"']+)["']""")


def css_comuns() -> set[str]:
    """Os CSS de todos são os que a entrada (main.jsx) carrega; qualquer outro de src/estilo é de tela e sai cercado."""
    return set(re.findall(r"estilo/([\w-]+\.css)", (INTERFACE / "src" / "main.jsx").read_text(encoding="utf-8")))


def cercas(arq: Path, comuns: set[str], visto: set[Path]) -> set[str]:
    arq = arq.resolve()
    if arq in visto or not arq.is_file():
        return set()
    visto.add(arq)
    achadas = set()
    for rel in IMPORTA.findall(arq.read_text(encoding="utf-8")):
        alvo = (arq.parent / rel).resolve()
        if alvo.suffix == ".css" and alvo.parent == ESTILO.resolve() and alvo.name not in comuns:
            achadas.add("e-" + alvo.stem)
        elif alvo.suffix in (".js", ".jsx"):
            achadas |= cercas(alvo, comuns, visto)
    return achadas
LEIA = ("GERADO por ferramentas/juntar_telas.py a partir de interface/telas_partes: não edite à mão. Para cada tela da interface "
        "nova, os arquivos que a desenham e o modo de cada função do catálogo nela: feito (faz de verdade pela mesma rota /api "
        "da tela atual), ponte (abre o lugar correspondente da tela atual em /chat#/...) ou em_breve (desligada, só para o que "
        "ainda não funciona).")


def main() -> int:
    partes = [json.loads(a.read_text(encoding="utf-8")) for a in sorted(PARTES.glob("*.json")) if not a.name.startswith("_")]
    cobertas = json.loads((PARTES / "_cobertas.json").read_text(encoding="utf-8")) if (PARTES / "_cobertas.json").is_file() else []
    erros, rotas, telas = [], {}, {}
    for p in partes:
        nome = p.get("tela")
        if not nome or nome in telas:
            erros.append(f"parte sem nome ou repetida: {nome}")
            continue
        for arq in [*p.get("arquivos", []), *p.get("rotas", {}).values()]:
            if not (INTERFACE / arq).is_file():
                erros.append(f"{nome}: arquivo que não existe: {arq}")
        for rota, arq in p.get("rotas", {}).items():
            if rota in rotas:
                erros.append(f"{nome}: o endereço {rota} já é de outra tela")
            if not arq.startswith("src/telas/"):
                erros.append(f"{nome}: a tela de {rota} tem de morar em src/telas/")
            rotas[rota] = arq
        telas[nome] = {"arquivos": sorted(set([*p.get("arquivos", []), *p.get("rotas", {}).values()])), "funcoes": p.get("funcoes", {})}
    if erros:
        print("\n".join(erros))
        return 1
    (INTERFACE / "telas.json").write_text(
        json.dumps({"leia": LEIA, "areas_cobertas": cobertas, "telas": telas}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    aviso = "// GERADO por ferramentas/juntar_telas.py a partir de interface/telas_partes: não edite à mão.\n"
    (INTERFACE / "src" / "telas" / "rotas.js").write_text(
        aviso + "// Os endereços que já têm tela na interface nova; os outros continuam abrindo a tela atual (/chat).\n"
        + "export const PADROES = " + json.dumps(sorted(rotas), ensure_ascii=False) + ";\n", encoding="utf-8", newline="\n")
    arquivos = sorted(set(rotas.values()))
    nomes = {a: f"T{n}" for n, a in enumerate(arquivos)}
    linhas = [aviso] + [f'import {nomes[a]} from "./{a[len("src/telas/"):]}";\n' for a in arquivos]
    comuns = css_comuns()
    cerca = {a: " ".join(sorted(cercas(INTERFACE / a, comuns, set()))) for a in arquivos}
    linhas.append("\n// endereço, componente e a cerca do CSS dele (classes e-<arquivo>, postas no <main> pelo App)\nexport const ROTAS = [\n"
                  + "".join(f"  [{json.dumps(r)}, {nomes[a]}, {json.dumps(cerca[a])}],\n" for r, a in sorted(rotas.items())) + "];\n")
    (INTERFACE / "src" / "telas" / "indice.js").write_text("".join(linhas), encoding="utf-8", newline="\n")
    print(f"{len(telas)} telas, {len(rotas)} endereços, {sum(len(t['funcoes']) for t in telas.values())} funções marcadas, áreas completas: {len(cobertas)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
