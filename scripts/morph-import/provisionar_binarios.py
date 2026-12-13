#!/usr/bin/env python3
"""Provisiona os binários de fonte (.ttf/.otf/.woff/.woff2) dos estilos de motion_pacotes (OCE-64).

O importador (importar.py) descarta todo binário: o git do dashboard nunca os recebe. O Motor MORPH, porém, os lê em tempo de render
(`assets/fonts.css`). Sem eles o servidor local do motor responde 404 e cenas com `await document.fonts.load(...)` sem `catch`
(lemo.archive-lighttable) ficam sem `window.READY`: o render falha depois de 30 s com `Waiting failed | Runtime.callFunctionOn timed out`.

Uso:  python scripts/morph-import/provisionar_binarios.py --fonte <clone do PANDORA-Studio> --destino <motion_pacotes> [--estilo ID ...] [--aplicar]

- Sem --aplicar só mostra o que faria (dry-run). Nunca baixa nada, nunca sobrescreve, nunca segue link, só copia fontes.
- Lê do commit fixado (regras.COMMIT) com `git show`, sem depender do checkout da fonte.
- Só copia fonte que o estilo declara em `assets/*.css` do destino e que está ausente; confere o SHA-256 contra o blob do commit.
- GSAP não é copiado aqui: tem licença própria e vem do npm (instalar.ps1 / docs/morph/03-baseline.md).
"""
import argparse, hashlib, re, subprocess, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import regras as R

EXT = (".ttf", ".otf", ".woff", ".woff2")
URL = re.compile(r"url\(\s*(['\"]?)([^)'\"?#]+\.(?:ttf|otf|woff2?))\1\s*\)", re.I)


def declaradas(destino: Path, estilo: str):
    assets = destino / estilo / "assets"
    if not assets.is_dir() or assets.is_symlink():
        return
    for css in sorted(assets.glob("*.css")):
        for m in URL.finditer(css.read_text(encoding="utf-8", errors="replace")):
            ref = m.group(2).strip()
            if re.match(r"^([a-z][a-z0-9+.-]*:|/)", ref, re.I):
                continue
            alvo = (assets / ref).resolve()
            if assets.resolve() in alvo.parents:
                yield assets, ref, alvo


def blob(fonte: Path, caminho: str):
    r = subprocess.run(["git", "-C", str(fonte), "show", f"{R.COMMIT}:{caminho}"], capture_output=True)
    return r.stdout if r.returncode == 0 else None


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--fonte", required=True)
    ap.add_argument("--destino", required=True)
    ap.add_argument("--estilo", action="append")
    ap.add_argument("--aplicar", action="store_true")
    a = ap.parse_args()
    fonte, destino = Path(a.fonte), Path(a.destino)
    if destino.is_symlink() or not destino.is_dir():
        print("destino inválido (precisa ser uma pasta regular motion_pacotes)"); return 2
    estilos = a.estilo or sorted(p.name for p in destino.iterdir() if p.is_dir() and not p.name.startswith("_") and not p.is_symlink())
    copiadas = ausentes = 0
    for est in estilos:
        for assets, ref, alvo in declaradas(destino, est):
            if alvo.exists():
                continue
            dados = blob(fonte, f"motion_pacotes/{est}/assets/{ref}")
            if dados is None:
                ausentes += 1
                print(f"SEM ORIGEM  {est}/assets/{ref} (não existe no commit {R.COMMIT[:7]})"); continue
            h = hashlib.sha256(dados).hexdigest()
            print(f"{'COPIA' if a.aplicar else 'COPIARIA'}  {est}/assets/{ref}  sha256={h[:16]}  {len(dados)} B")
            if a.aplicar:
                with open(alvo, "xb") as f:  # "x": nunca sobrescreve
                    f.write(dados)
                if hashlib.sha256(alvo.read_bytes()).hexdigest() != h:
                    print(f"FALHA de verificação em {est}/assets/{ref}"); return 3
            copiadas += 1
    print(f"resumo: {copiadas} {'copiada(s)' if a.aplicar else 'a copiar'}, {ausentes} sem origem")
    return 0 if ausentes == 0 else 4


if __name__ == "__main__":
    sys.exit(main())
