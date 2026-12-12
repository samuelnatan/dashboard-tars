#!/usr/bin/env python3
"""Importa o motor externo (commit fixado) para engine/motor-morph/ de forma reproduzível (OCE-46).

Uso:  python scripts/morph-import/importar.py --fonte <clone do PANDORA-Studio> [--destino engine/motor-morph]

- Lê o commit fixado com `git archive` (não depende do estado do checkout da fonte).
- Aplica exclusões, descarta binários e renomeia a marca (regras.py).
- Grava MANIFESTO.json (uma linha por arquivo da fonte: ação, motivo, SHA-256 de origem e de destino).
- Não executa nada do código importado.
"""
import argparse, hashlib, io, json, shutil, subprocess, sys, tarfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import regras as R
import remendos as RM


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def ler_fonte(fonte: Path):
    r = subprocess.run(["git", "-C", str(fonte), "-c", "core.longpaths=true", "-c", "core.autocrlf=false", "archive", "--format=tar", R.COMMIT],
                       capture_output=True, check=True)
    with tarfile.open(fileobj=io.BytesIO(r.stdout)) as tf:
        for m in tf.getmembers():
            if m.isfile():
                yield m.name, tf.extractfile(m).read()


def processar(nome: str, dados: bytes):
    """Devolve (acao, motivo, destino, bytes_de_destino)."""
    motivo = R.excluido(nome)
    if motivo:
        return "excluido", motivo, None, None
    ext = "." + nome.rsplit(".", 1)[-1].lower() if "." in nome.rsplit("/", 1)[-1] else ""
    if ext in R.EXT_BINARIAS:
        return "binario", "binário não entra no git", None, None
    if R.intacto(nome):
        return "intacto", "aviso legal sem alteração", nome, dados
    try:
        txt = dados.decode("utf-8")
    except UnicodeDecodeError:
        return "binario", "não é UTF-8", None, None
    if "\x00" in txt:
        return "binario", "contém byte nulo", None, None
    novo = R.renomear_texto(txt.replace("\r\n", "\n"), nome)
    destino = R.renomear_caminho(nome)
    if nome == ".gitignore":
        novo = novo.rstrip("\n") + "\n" + R.GITIGNORE_EXTRA
    novo, remendos = RM.remendar(destino, novo)
    acao = "remendado" if remendos else ("copiado" if (novo.encode() == dados and destino == nome) else "renomeado")
    return acao, (f"{remendos} remendos (scripts/morph-import/remendos.py)" if remendos else ""), destino, novo.encode("utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fonte", required=True)
    ap.add_argument("--destino", default=R.DESTINO)
    a = ap.parse_args()
    raiz = Path(__file__).resolve().parents[2]
    destino = (raiz / a.destino).resolve()
    if destino.exists():
        shutil.rmtree(destino)
    destino.mkdir(parents=True)
    manifesto, contagem, vistos = [], {}, {}
    for nome, dados in sorted(ler_fonte(Path(a.fonte))):
        acao, motivo, dest, novo = processar(nome, dados)
        contagem[acao] = contagem.get(acao, 0) + 1
        item = {"origem": nome, "acao": acao, "sha256_origem": sha(dados)}
        if motivo:
            item["motivo"] = motivo
        if dest:
            if dest in vistos:
                sys.exit(f"colisão de destino: {dest} ({vistos[dest]} e {nome})")
            vistos[dest] = nome
            p = destino / dest
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(novo)
            item["destino"] = dest
            item["sha256_destino"] = sha(novo)
        manifesto.append(item)
    (destino / "MANIFESTO.json").write_bytes(
        (json.dumps({"commit_origem": R.COMMIT, "contagem": contagem, "arquivos": manifesto}, ensure_ascii=False, indent=1) + "\n").encode("utf-8"))
    print(json.dumps(contagem, ensure_ascii=False))


if __name__ == "__main__":
    main()
