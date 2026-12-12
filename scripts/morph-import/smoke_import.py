#!/usr/bin/env python3
"""Smoke de importação (OCE-46): importa cada módulo Python do pacote e imprime o resultado em JSON.

Uso:  python -I scripts/morph-import/smoke_import.py --raiz engine/motor-morph --pacote motor_morph
      python -I scripts/morph-import/smoke_import.py --raiz <clone original> --pacote pandora   (referência)

Não executa o motor: só importa. Dados e cache vão para uma pasta temporária descartável.
"""
import argparse, importlib, json, os, sys, tempfile, traceback
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
ap = argparse.ArgumentParser()
ap.add_argument("--raiz", required=True)
ap.add_argument("--pacote", required=True)
a = ap.parse_args()
raiz = Path(a.raiz).resolve()
tmp = tempfile.mkdtemp(prefix="smoke_morph_")
for v in ("PANDORA_DADOS", "MOTOR_MORPH_DADOS"):
    os.environ[v] = tmp
sys.path.insert(0, str(raiz))
sys.dont_write_bytecode = True
res = {}
for p in sorted((raiz / a.pacote).rglob("*.py")):
    rel = p.relative_to(raiz).with_suffix("")
    partes = list(rel.parts)
    if partes[-1] == "__main__":
        continue
    if partes[-1] == "__init__":
        partes.pop()
    nome = ".".join(partes)
    try:
        importlib.import_module(nome)
        res[nome] = "ok"
    except BaseException as e:  # noqa: BLE001
        res[nome] = f"{type(e).__name__}: {str(e)[:120]}"
ok = sum(1 for v in res.values() if v == "ok")
print(json.dumps({"pacote": a.pacote, "modulos": len(res), "ok": ok, "falhas": {k: v for k, v in res.items() if v != "ok"}},
                 ensure_ascii=False, indent=1))
