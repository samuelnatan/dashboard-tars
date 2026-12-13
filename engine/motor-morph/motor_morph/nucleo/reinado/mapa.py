# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""O mapa do Reinado: quando está desenhado, se está velho, e o pedido de desenho em segundo plano (spec §5.4).

Interface fixa, a única que as rotas de rotas_cidade.py chamam:
  chave_atual(ruas)   chave do mapa que o desenho de agora teria (ruas = [{"id","indice"}], só as não guardadas)
  estado()            os campos "mapa" do /estado (a chave_atual e o desatualizado, quem calcula é o painel)
  ler_json(chave)     o JSON de caixas da chave (ou o mais novo e válido, sem chave); sem mapa: {"existe": False, "motivo"}
  desenhar(ruas)      pede o desenho: um subprocesso limitado a 2 núcleos, sem placa, com prazo de 300 s
Nada aqui desenha sozinho: só `desenhar` (o botão) lança o processo. Falha vira erro escrito, nunca sucesso fingido.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
import threading
import time
from pathlib import Path

from ..caminhos import PROGRAMA
from ..util import matar_arvore, gravar_json, trava_arquivo
from . import dados, leitura

MAX_RUAS = 16
PRAZO_S = 300  # o desenho de 16 ruas deve levar cerca de 1 minuto
VELHO_S = 600  # desenhando.json mais velho que isso é de um desenho que morreu
GUARDAR = 3  # mapas mantidos em disco
MOTOR = ("iso.py", "tabelas.py", "texturas.py", "pecas.py", "chao.py", "cidade.py", "exporta.py")
MEMORIA_MINIMA = 3 * 1024 ** 3  # com menos memória livre que isto o desenho nem começa
F_PRODUCAO = ("Há uma produção rodando. Desenhar o mapa agora usa o PROCESSADOR (limitado a 2 núcleos, em prioridade baixa) e até "
              "cerca de 1 GB de memória por até 1 minuto, e pode atrasar a produção que está rodando. Desenhar mesmo assim?")
F_MEMORIA = "Pouca memória livre agora; tente quando a produção terminar."
_PRODUCAO_VIVA = re.compile(r"-m motor_morph (novo|retomar|produzir)")
COMANDO = "from motor_morph.nucleo.reinado.motor import exporta; exporta.principal()"

_hash_motor: tuple[tuple, str] | None = None
_validos: dict[str, tuple[tuple, dict | None]] = {}
_fio: threading.Thread | None = None


def _pasta() -> Path:
    return dados.PASTA / "mapas"


def _resumo_motor() -> str:
    """Hash do conteúdo dos arquivos do motor (guardado enquanto data e tamanho não mudam)."""
    global _hash_motor
    pasta = Path(__file__).with_name("motor")
    sinal = tuple((p.stat().st_mtime_ns, p.stat().st_size) for p in (pasta / n for n in MOTOR))
    if _hash_motor is None or _hash_motor[0] != sinal:
        h = hashlib.sha1()
        for n in MOTOR:
            h.update((pasta / n).read_bytes())
        _hash_motor = (sinal, h.hexdigest())
    return _hash_motor[1]


def chave_atual(ruas: list[dict]) -> str:
    """Só (id, indice) de cada rua, o motor e o modo: o nome da rua nunca entra (renomear não redesenha)."""
    lista = sorted((str(r["id"]), int(r["indice"])) for r in ruas)
    return hashlib.sha1(repr((lista, _resumo_motor(), True)).encode("utf-8")).hexdigest()[:12]


# ---------------------------------------------------------------- o que já está desenhado
def _validar(chave: str) -> dict | None:
    """O JSON da chave, só se o PNG existe e tem o tamanho que o JSON diz; senão None."""
    pasta = _pasta()
    arq, png = pasta / f"mapa-{chave}.json", pasta / f"mapa-{chave}.png"
    try:
        sinal = (arq.stat().st_mtime_ns, arq.stat().st_size, png.stat().st_mtime_ns, png.stat().st_size)
    except OSError:
        return None
    if chave in _validos and _validos[chave][0] == sinal:
        return _validos[chave][1]
    try:
        from PIL import Image
        mapa = json.loads(arq.read_text(encoding="utf-8"))
        with Image.open(png) as im:
            tamanho = im.size
        ok = mapa.get("existe") and tamanho == (mapa["largura"], mapa["altura"])
    except Exception:
        ok = False
    _validos[chave] = (sinal, mapa if ok else None)
    return _validos[chave][1]


def _mais_novo() -> str | None:
    pasta = _pasta()
    if not pasta.is_dir():
        return None
    arqs = sorted(pasta.glob("mapa-*.json"), key=lambda p: p.stat().st_mtime_ns, reverse=True)
    for a in arqs:
        chave = a.stem[5:]
        if _validar(chave):
            return chave
    return None


def _ler_erro(chave: str | None = None) -> str | None:
    """O erro do último desenho. Com `chave`, só vale se foi o desenho DESSE mapa (erro de outro mapa não fica na tela)."""
    try:
        d = json.loads((_pasta() / "erro.json").read_text(encoding="utf-8"))
        return None if chave is not None and d.get("chave") != chave else d.get("erro")
    except (OSError, ValueError, AttributeError):
        return None


def _desenhando() -> bool:
    arq = _pasta() / "desenhando.json"
    try:
        info = json.loads(arq.read_text(encoding="utf-8"))
        inicio = info.get("inicio") or arq.stat().st_mtime
    except FileNotFoundError:
        return False
    except (OSError, ValueError, AttributeError):  # gravando agora, ou estragado: vale a idade do arquivo
        try:
            info, inicio = {}, arq.stat().st_mtime
        except OSError:
            return False
    if time.time() - inicio > VELHO_S:
        return False
    import psutil
    return not info.get("pid") or psutil.pid_exists(info["pid"])


def estado() -> dict:
    chave = _mais_novo()
    mapa = _validar(chave) if chave else None
    quando = None
    if chave:
        quando = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime((_pasta() / f"mapa-{chave}.json").stat().st_mtime))
    return {"existe": bool(mapa), "chave_desenhada": chave, "chave_atual": None, "desenhando": _desenhando(),
            "desatualizado": True, "erro": _ler_erro(), "aviso": (mapa or {}).get("aviso"), "desenhado_em": quando}


def ler_json(chave: str | None = None) -> dict:
    mapa = _validar(chave) if chave else None
    if not chave:
        achada = _mais_novo()
        mapa = _validar(achada) if achada else None
    if mapa:
        return mapa
    return {"existe": False, "motivo": _ler_erro() or "ainda não desenhado"}


# ---------------------------------------------------------------- o pedido de desenho
def _threads() -> str:
    """Quantos fios o filho usa: os processadores da máscara de 2 núcleos (4 com SMT); 1 se o PC só tem 1 núcleo."""
    import psutil
    from ..nucleos_cpu import mascara_nucleos
    fisicos = psutil.cpu_count(logical=False) or 1
    mascara = mascara_nucleos(min(2, fisicos))
    n = bin(mascara).count("1") or (1 if fisicos == 1 else 2)
    # o servidor já pode estar preso a menos processadores (Job): os fios seguem o que o processo pode usar de fato
    return str(min(n, len(psutil.Process().cpu_affinity()) or n))


def _bloqueio(mesmo_assim: bool) -> dict | None:
    """Recusa do desenho (None = pode desenhar). Pouca memória: recusa sempre. Produção viva (processo de produção ou pasta da
    trava da placa): pede confirmação, e `mesmo_assim` libera só isto. O filho se prende aos 2 núcleos sozinho, com ou sem."""
    import psutil
    if psutil.virtual_memory().available < MEMORIA_MINIMA:
        return {"ok": False, "precisa_confirmar": False, "desenhando": False, "motivo": F_MEMORIA, "texto": F_MEMORIA}
    procs = leitura.processos() or {}
    if not mesmo_assim and (os.path.isdir(leitura.TRAVA_GPU) or any(_PRODUCAO_VIVA.search(p.get("cmd") or "") for p in procs.values())):
        return {"ok": False, "precisa_confirmar": True, "desenhando": False, "motivo": F_PRODUCAO, "texto": F_PRODUCAO}
    return None


def montar_comando(entrada: Path) -> tuple[list[str], dict]:
    """O comando do filho e os argumentos do Popen. `cwd` é o PROGRAMA (a cópia velha do programa que sobra nos dados
    não pode ser importada); `env` parte do ambiente de quem chama (sem SYSTEMROOT e MOTOR_MORPH_DADOS o filho falha)."""
    n = _threads()
    env = dict(os.environ, OMP_NUM_THREADS=n, OPENBLAS_NUM_THREADS=n, MKL_NUM_THREADS=n, PYTHONIOENCODING="utf-8")
    return ([sys.executable, "-c", COMANDO, str(entrada)],
            {"cwd": str(PROGRAMA), "env": env, "creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0) | getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0)})


def _limpar(manter: set[str]) -> None:
    """Fica com os GUARDAR mais novos (e nunca apaga o desenhado e o anterior: outro servidor pode estar mostrando)."""
    arqs = sorted(_pasta().glob("mapa-*.json"), key=lambda p: p.stat().st_mtime_ns, reverse=True)
    for a in arqs[max(GUARDAR, len(manter)):]:
        if a.stem[5:] not in manter:
            a.unlink(missing_ok=True)
            a.with_suffix(".png").unlink(missing_ok=True)
    for sobra in list(_pasta().glob("*.tmp")) + list(_pasta().glob("entrada-*.json")):
        if time.time() - sobra.stat().st_mtime > VELHO_S:
            sobra.unlink(missing_ok=True)


def _esperar(p: subprocess.Popen, chave: str, entrada: Path) -> None:
    erro = None
    try:
        _, texto = p.communicate(timeout=PRAZO_S)
        if p.returncode:
            linhas = [x for x in (texto or "").strip().splitlines() if x.strip()]
            erro = linhas[-1][:300] if linhas else "O desenho do mapa falhou."
        elif not _validar(chave):
            erro = "O desenho terminou, mas o mapa não ficou inteiro."
    except subprocess.TimeoutExpired:
        matar_arvore(p)
        erro = "O desenho do mapa passou de 5 minutos e foi encerrado."
    except Exception as e:
        erro = f"O desenho do mapa falhou: {type(e).__name__}"
    finally:
        try:
            if erro:
                gravar_json(_pasta() / "erro.json", {"chave": chave, "erro": erro, "em": time.time()})
            else:
                (_pasta() / "erro.json").unlink(missing_ok=True)
            entrada.unlink(missing_ok=True)
            novo = _mais_novo()
            anteriores = [a.stem[5:] for a in sorted(_pasta().glob("mapa-*.json"), key=lambda a: a.stat().st_mtime_ns,
                                                     reverse=True)[:2]]
            _limpar({novo, *anteriores} - {None})
        finally:
            with trava_arquivo(_pasta() / "desenhando.json"):
                (_pasta() / "desenhando.json").unlink(missing_ok=True)


def desenhar(ruas: list[dict], mesmo_assim: bool = False) -> dict:
    global _fio
    if len(ruas) > MAX_RUAS:
        raise ValueError("O mapa aguenta até 16 ruas; guarde alguma rua para desenhar.")
    chave = chave_atual(ruas)
    if _validar(chave):
        try:
            (_pasta() / "erro.json").unlink(missing_ok=True)  # o erro era de outro desenho: este mapa está bom
        except OSError:
            pass
        return {"desenhando": False, "chave_atual": chave, "motivo": "o mapa já está desenhado"}
    if _desenhando():
        return {"desenhando": True, "chave_atual": chave}
    recusa = _bloqueio(bool(mesmo_assim))
    if recusa:
        return {**recusa, "chave_atual": chave}
    try:
        pasta = _pasta()
        pasta.mkdir(parents=True, exist_ok=True)
        marca = pasta / "desenhando.json"
        entrada = pasta / f"entrada-{chave}.json"
        with trava_arquivo(marca):
            if _desenhando():
                return {"desenhando": True, "chave_atual": chave}
            marca.unlink(missing_ok=True)  # o de um desenho que morreu
            with open(marca, "x", encoding="utf-8") as f:  # quem criou primeiro é quem desenha
                json.dump({"pid": os.getpid(), "inicio": time.time(), "chave": chave}, f)
            try:
                gravar_json(entrada, {"ruas": [{"id": str(r["id"]), "nome": str(r.get("nome", "")), "indice": int(r["indice"])}
                                               for r in ruas], "saida": str(pasta), "chave": chave, "sem_moradoras": True})
                args, extra = montar_comando(entrada)
                p = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, encoding="utf-8",
                                     errors="replace", **extra)
                gravar_json(marca, {"pid": p.pid, "inicio": time.time(), "chave": chave})
            except BaseException:
                marca.unlink(missing_ok=True)
                entrada.unlink(missing_ok=True)
                raise
    except OSError as e:
        raise ValueError("Não consegui iniciar o desenho do mapa (disco ou pasta indisponível).") from e
    _fio = threading.Thread(target=_esperar, args=(p, chave, entrada), daemon=True)
    _fio.start()
    return {"desenhando": True, "chave_atual": chave}
