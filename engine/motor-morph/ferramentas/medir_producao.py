# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Mede uma produção pronta (ou em andamento) pelo registro dela: quanto cada etapa levou, quantas vezes rodou,
quanto foi fila da placa e quanto custou de IA. Serve para a tabela antes × depois da meta "30 min de vídeo em 1 hora".

Uso: python ferramentas/medir_producao.py <pasta do projeto> [<outra pasta para comparar>]
Só lê arquivos (execucao.log e projeto.json do projeto e dos blocos): nada na placa.
"""
import collections
import json
import re
import sys
from pathlib import Path

VOZ = {"voz"}  # fora da meta


def medir(raiz: Path) -> dict:
    etapas = collections.defaultdict(lambda: [0, 0.0])
    inicios = voltas = 0
    reg = raiz / "execucao.log"
    for linha in reg.read_text(encoding="utf-8", errors="replace").splitlines() if reg.exists() else []:
        m = re.search(r"✔ (\w+) \((\d+)s\)", linha)
        if m:
            etapas[m[1]][0] += 1
            etapas[m[1]][1] += int(m[2])
        inicios += "===== início" in linha
        voltas += bool(re.search(r"refazendo \d+ plano", linha))
    chamadas = collections.defaultdict(lambda: [0, 0.0, 0.0, 0, 0])
    for pj in [raiz / "projeto.json", *sorted((raiz / "blocos").glob("*/projeto.json"))]:
        if not pj.exists():
            continue
        for c in json.loads(pj.read_text(encoding="utf-8")).get("custos") or []:
            k = re.sub(r"\d+$", "", c.get("etapa", "?"))
            if k.startswith("midia.imagem"):
                k += ":" + str(c.get("provedor") or "")
            if k.startswith("revisor_visual."):
                k = "revisor_visual.folha"
            x = chamadas[k]
            x[0] += 1
            x[1] += c.get("segundos") or 0
            x[2] += c.get("espera_gpu_s") or 0
            x[3] += c.get("tokens") or 0
            x[4] += c.get("imagens") or 0
    planos = 0
    for cj in [*(raiz / "blocos").glob("*/direcao/cenas.json")] or [raiz / "direcao" / "cenas.json"]:
        if cj.exists():
            planos += len(json.loads(cj.read_text(encoding="utf-8")))
    return {"etapas": dict(etapas), "chamadas": dict(chamadas), "inicios": inicios, "voltas_revisor": voltas, "planos": planos}


def mostrar(nome: str, m: dict) -> None:
    print(f"\n== {nome} ==  ({m['inicios']} início(s) do processo, {m['voltas_revisor']} volta(s) do revisor visual)")
    total = sum(s for _, s in m["etapas"].values())
    sem_voz = sum(s for k, (_, s) in m["etapas"].items() if k not in VOZ)
    for k, (n, s) in sorted(m["etapas"].items(), key=lambda x: -x[1][1]):
        if s >= 1:
            print(f"  {k:14s} {n:3d}×  {s / 60:7.1f} min")
    print(f"  {'TOTAL':14s}      {total / 60:7.1f} min   ·   SEM A VOZ {sem_voz / 60:.1f} min")
    if m["planos"]:
        midia = m["etapas"].get("midia", (0, 0))[1]
        print(f"  {m['planos']} plano(s): mídia {midia / m['planos']:.1f} s por plano · tudo menos a voz {sem_voz / m['planos']:.1f} s por plano")
    print("  chamadas (soma de trabalhos que rodam juntos, não é relógio):")
    for k, (n, s, w, t, im) in sorted(m["chamadas"].items(), key=lambda x: -x[1][1])[:14]:
        print(f"    {k:26s} {n:4d}×  {s / 60:6.1f} min" + (f"  fila da placa {w / 60:5.1f} min" if w >= 1 else "")
              + (f"  {t / 1000:6.0f} mil tokens" if t else "") + (f"  {im} imagens" if im else ""))
    print(f"  tokens: {sum(x[3] for x in m['chamadas'].values()) / 1000:.0f} mil")


def comparar(a: dict, b: dict) -> None:
    print("\n== antes × depois (minutos) ==")
    for k in sorted(set(a["etapas"]) | set(b["etapas"]), key=lambda k: -(a["etapas"].get(k, (0, 0))[1])):
        x, y = a["etapas"].get(k, (0, 0)), b["etapas"].get(k, (0, 0))
        if x[1] >= 1 or y[1] >= 1:
            print(f"  {k:14s} {x[1] / 60:7.1f} ({x[0]}×)  →  {y[1] / 60:7.1f} ({y[0]}×)")
    sv = lambda m: sum(s for k, (_, s) in m["etapas"].items() if k not in VOZ) / 60  # noqa: E731
    tk = lambda m: sum(x[3] for x in m["chamadas"].values()) / 1000  # noqa: E731
    print(f"  {'SEM A VOZ':14s} {sv(a):7.1f}        →  {sv(b):7.1f}")
    print(f"  {'tokens (mil)':14s} {tk(a):7.0f}        →  {tk(b):7.0f}")


if __name__ == "__main__":
    pastas = [Path(x) for x in sys.argv[1:3]]
    if not pastas:
        sys.exit(__doc__)
    medidas = [medir(p) for p in pastas]
    for p, m in zip(pastas, medidas):
        mostrar(p.name, m)
    if len(medidas) == 2:
        comparar(*medidas)
