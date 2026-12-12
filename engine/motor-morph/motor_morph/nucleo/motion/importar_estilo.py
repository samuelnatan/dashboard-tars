# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Trazer um estilo novo: a pessoa solta um .zip (ou aponta uma pasta) e o MOTOR MORPH confere e instala em motion_pacotes/.

Nada é instalado antes de passar em todas as conferências, e tudo é montado primeiro numa pasta temporária (cache/): só
depois, e só com instalar=True, a pasta pronta é movida para o lugar. Nunca sobrescreve: id que já existe é recusado.
Erro de qualquer conferência vira ValueError com texto para a tela. As cenas rodam no navegador interno e o script delas
não é inspecionado: a tela avisa para instalar só de quem a pessoa confia.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import stat
import time
import uuid
import zipfile
from pathlib import Path

from ..util import RAIZ, gravar_json
from . import pacotes
from .estilo_pasta import MARCA

CACHE = RAIZ / "cache" / "estilo_novo"
LIM_ZIP, LIM_TOTAL, LIM_ARQ, LIM_N = 80 * 2**20, 200 * 2**20, 60 * 2**20, 600
EXT_OK = {".json", ".html", ".css", ".md", ".txt", ".png", ".jpg", ".jpeg", ".webp", ".svg", ".gif", ".mp4", ".webm", ".woff", ".woff2",
          ".ttf", ".otf", ".mp3", ".wav", ".ogg", ".js", ".mjs", ".gltf", ".glb", ".bin", ".hdr"}  # .js: o HTML já roda script
SEM_EXT_OK = {"license", "readme"}
RESERVADOS = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
ID_OK = re.compile(r"[a-z0-9][a-z0-9._-]{1,58}[a-z0-9]")
CENA_OK = re.compile(r"[A-Za-z0-9_-]{1,50}")
# endereço de fora (http, https ou //) em src, href, url(), @import, fetch( e import(; o xmlns do w3.org não é endereço de rede
REMOTO = re.compile(r"""(?:\b(?:src|href|poster|action)\s*=\s*|\burl\(\s*|@import\s+(?:url\(\s*)?|\b(?:fetch|import)\s*\(\s*)["'`]?\s*(?:https?:)?//(?!www\.w3\.org)""", re.I)
LOCAL = re.compile(r"""(?:\b(?:src|href|poster)\s*=\s*|\burl\(\s*|@import\s+(?:url\(\s*)?)["']?(/[^/"')\s][^"')\s]*)""", re.I)


def _nome_seguro(rel: str) -> str:
    rel = rel.replace("\\", "/")
    partes = rel.split("/")
    if rel.startswith("/") or ":" in rel or any(p in ("", ".", "..") for p in partes):
        raise ValueError(f"Caminho recusado dentro do pacote: {rel[:80]}")
    if any(p[-1] in ". " or p.split(".")[0].upper() in RESERVADOS for p in partes):
        raise ValueError(f"Nome de arquivo recusado dentro do pacote: {rel[:80]}")
    nome = partes[-1]
    if nome == MARCA or (Path(nome).suffix.lower() not in EXT_OK and nome.lower() not in SEM_EXT_OK):
        raise ValueError(f"Tipo de arquivo não aceito num estilo: {nome[:60]}")
    return rel


def _gravar(dest: Path, rel: str, abrir, estado: dict) -> None:
    rel = _nome_seguro(rel)
    estado["n"] += 1
    if rel.lower() in estado["vistos"] or estado["n"] > LIM_N:
        raise ValueError("Pacote com arquivo repetido ou com arquivos demais (máximo 600).")
    estado["vistos"].add(rel.lower())
    alvo = (dest / rel).resolve()
    if dest.resolve() not in alvo.parents:
        raise ValueError(f"Caminho recusado dentro do pacote: {rel[:80]}")
    alvo.parent.mkdir(parents=True, exist_ok=True)
    este = 0
    with abrir() as src, open(alvo, "wb") as out:
        while bloco := src.read(1 << 20):  # conta o que sai de verdade: o tamanho que o zip diz pode mentir
            este += len(bloco)
            estado["total"] += len(bloco)
            if este > LIM_ARQ or estado["total"] > LIM_TOTAL:
                raise ValueError("Pacote grande demais (máximo 200 MB no total e 60 MB por arquivo).")
            out.write(bloco)


def _do_zip(z: Path, dest: Path) -> None:
    if z.stat().st_size > LIM_ZIP:
        raise ValueError("O .zip passa de 80 MB.")
    estado = {"n": 0, "total": 0, "vistos": set()}
    try:
        with zipfile.ZipFile(z) as zf:
            itens = [i for i in zf.infolist() if not i.is_dir() and not i.filename.startswith("__MACOSX/")]
            for i in itens:
                if i.flag_bits & 1:
                    raise ValueError("O .zip tem senha: não dá para conferir.")
                if stat.S_ISLNK(i.external_attr >> 16):
                    raise ValueError(f"Atalho (link) dentro do .zip: {i.filename[:80]}")
            for i in itens:
                _gravar(dest, i.filename, lambda i=i: zf.open(i), estado)
    except (zipfile.BadZipFile, RuntimeError, NotImplementedError, OSError) as e:
        raise ValueError(f"Não consegui ler o .zip ({type(e).__name__}).") from e


def _reparse(p: Path) -> bool:  # atalho (link) ou junção do Windows
    return p.is_symlink() or bool(getattr(os.lstat(p), "st_file_attributes", 0) & 0x400)


def _da_pasta(origem: Path, dest: Path) -> None:
    if not origem.is_absolute():
        raise ValueError("Informe o caminho completo da pasta (começando pela letra do disco).")
    estado = {"n": 0, "total": 0, "vistos": set()}
    for raiz, pastas, arqs in os.walk(origem):
        for nome in pastas + arqs:
            if _reparse(Path(raiz) / nome):
                raise ValueError(f"Atalho (link) dentro da pasta: {nome[:80]}")
        for nome in arqs:
            a = Path(raiz) / nome
            _gravar(dest, a.relative_to(origem).as_posix(), lambda a=a: open(a, "rb"), estado)


def _raiz(dest: Path) -> Path:
    if (dest / "pacote.json").is_file():
        return dest
    filhos = list(dest.iterdir())
    if len(filhos) == 1 and filhos[0].is_dir() and (filhos[0] / "pacote.json").is_file():
        return filhos[0]
    raise ValueError("Não achei o pacote.json na raiz do pacote (nem numa pasta única dentro dele).")


def _texto(d: dict, chave: str) -> str:
    v = d.get(chave)
    if not isinstance(v, str) or not v.strip():
        raise ValueError(f"O pacote.json precisa de “{chave}” escrito.")
    return v.strip()


def _referencias(raiz: Path, pid: str) -> None:
    for a in raiz.rglob("*"):
        if not (a.is_file() and a.suffix.lower() in (".html", ".css")):
            continue
        txt = a.read_text(encoding="utf-8", errors="replace")
        if REMOTO.search(txt):
            raise ValueError(f"{a.name} busca algo na internet (http, https ou //): as cenas têm de ser inteiras no pacote.")
        for m in LOCAL.findall(txt):
            p = m.split("?")[0].split("#")[0].lstrip("/")
            topo, _, resto = p.partition("/")
            alvo = raiz / resto if topo == pid else pacotes.PASTA / p if topo in ("_vendor", "_comum") else None
            if alvo is None or ".." in p.split("/") or not alvo.is_file():
                raise ValueError(f"{a.name} usa o arquivo /{p}, que não existe no pacote nem é do MOTOR MORPH.")


def _conferir(raiz: Path) -> dict:
    try:
        d = json.loads((raiz / "pacote.json").read_text(encoding="utf-8-sig"))  # UnicodeDecodeError também é ValueError
    except ValueError as e:
        raise ValueError("O pacote.json não é um JSON válido.") from e
    if not isinstance(d, dict):
        raise ValueError("O pacote.json não é um JSON válido.")
    pid = _texto(d, "id")
    prefixos = {"motor_morph", "meu", "minhas", *json.loads((Path(__file__).parent / "estilos_pt.json").read_text(encoding="utf-8"))["familias"]}
    prefixo = pid.split(".")[0]
    if not ID_OK.fullmatch(pid) or ".." in pid or prefixo.upper() in RESERVADOS:
        raise ValueError("Código do estilo inválido: use letras minúsculas, números, ponto, hífen e _ (de 3 a 60 caracteres).")
    if prefixo in prefixos:
        raise ValueError(f"O começo “{prefixo}” é reservado do MOTOR MORPH: escolha outro código para o estilo.")
    nome, origem, licenca = _texto(d, "nome"), _texto(d, "origem"), _texto(d, "licenca")
    cenas = d.get("cenas")
    if not isinstance(cenas, list) or not cenas:
        raise ValueError("O pacote não tem cenas: só entra estilo com pelo menos uma cena.")
    nomes = set()
    for c in cenas:
        if not isinstance(c, dict) or not isinstance(c.get("nome"), str) or not CENA_OK.fullmatch(c["nome"]):
            raise ValueError("Toda cena precisa de um nome simples (letras, números, _ e -).")
        _texto(c, "quando")
        if not isinstance(c.get("campos"), dict):
            raise ValueError(f"A cena {c['nome']} não diz os campos que usa.")
        arq = _texto(c, "arquivo")
        alvo = (raiz / _nome_seguro(arq)).resolve()
        if not arq.lower().endswith(".html") or raiz.resolve() not in alvo.parents or not alvo.is_file():
            raise ValueError(f"A cena {c['nome']} aponta para um arquivo .html que não está no pacote.")
        nomes.add(c["nome"])
    if d.get("cena_previa") and d["cena_previa"] not in nomes:
        raise ValueError("A cena de prévia do pacote não existe.")
    for v in ("variacoes.json", "variacoes_uso.json"):  # viram cenas (pacotes.pacote): o arquivo de cada uma passa pela mesma conferência
        if not (raiz / v).is_file():
            continue
        try:
            extras = (json.loads((raiz / v).read_text(encoding="utf-8-sig")) or {}).get("cenas", [])
        except (ValueError, AttributeError) as e:
            raise ValueError(f"O arquivo {v} do pacote não é um JSON válido.") from e
        for c in extras if isinstance(extras, list) else [None]:
            arq = c.get("arquivo") if isinstance(c, dict) else None
            if not isinstance(arq, str) or not arq.lower().endswith(".html") or not (raiz / _nome_seguro(arq)).is_file():
                raise ValueError(f"Uma variação em {v} aponta para um arquivo .html que não está no pacote.")
    leg = ((d.get("edicao") or {}).get("legenda") or {}) if isinstance(d.get("edicao"), dict) else {}
    if leg.get("fonte"):
        if not isinstance(leg["fonte"], str) or not (raiz / _nome_seguro(leg["fonte"])).is_file():
            raise ValueError("A fonte da legenda do pacote não está dentro dele.")
    if (pacotes.PASTA / pid).exists():
        raise ValueError(f"Já existe um estilo com o código {pid}: o que veio com o programa nunca é trocado.")
    from . import motion_estilos
    cat = motion_estilos.catalogo()
    if any(x["id"] == pid for x in cat):
        raise ValueError(f"Já existe um estilo com o código {pid}.")
    tela = d.get("tela") if isinstance(d.get("tela"), dict) else {}
    usados = {" ".join(str(x.get("nome", "")).split()).lower() for x in cat}
    for n in (nome, tela.get("nome")):
        if isinstance(n, str) and " ".join(n.split()).lower() in usados:
            raise ValueError(f"Já existe um estilo chamado “{n.strip()[:60]}”: escolha outro nome.")
    _referencias(raiz, pid)
    tam = sum(f.stat().st_size for f in raiz.rglob("*") if f.is_file())
    return {"id": pid, "nome": nome, "cenas": len(cenas), "tamanho": tam, "origem": origem, "licenca": licenca}


def importar(origem: str | Path, instalar: bool = False) -> dict:
    """Confere o .zip ou a pasta. Com instalar=True e tudo certo, instala. Devolve o que a tela mostra na conferência."""
    tmp = CACHE / uuid.uuid4().hex
    try:
        (tmp / "c").mkdir(parents=True)
        if str(origem).startswith(("\\\\", "//")):  # antes de tocar no caminho: o Windows demora a procurar máquina de rede
            raise ValueError("Informe o caminho completo de uma pasta deste computador (nada de pasta de rede).")
        origem = Path(origem)
        if origem.is_dir():
            _da_pasta(origem, tmp / "c")
        elif origem.suffix.lower() == ".zip" and origem.is_file():
            _do_zip(origem, tmp / "c")
        else:
            raise ValueError("Escolha um arquivo .zip ou o caminho de uma pasta.")
        raiz = _raiz(tmp / "c")
        r = _conferir(raiz)
        if instalar:
            gravar_json(raiz / MARCA, {"data": time.strftime("%Y-%m-%d"), "origem": r["origem"], "licenca": r["licenca"]})
            try:
                pj = json.loads((raiz / "pacote.json").read_text(encoding="utf-8-sig"))
                if isinstance(pj.get("tela"), dict) and pj["tela"].pop("gratis", None) is not None:  # quem decide o que é gratuito é o MOTOR_MORPH
                    gravar_json(raiz / "pacote.json", pj)
                shutil.move(str(raiz), str(pacotes.PASTA / r["id"]))
            except OSError as e:
                shutil.rmtree(pacotes.PASTA / r["id"], ignore_errors=True)  # sobra de cópia pela metade bloquearia nova tentativa
                raise ValueError(f"Não consegui instalar a pasta ({type(e).__name__}).") from e
        return {**r, "instalado": bool(instalar)}
    except OSError as e:
        raise ValueError(f"Não consegui ler o pacote ({type(e).__name__}).") from e
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
