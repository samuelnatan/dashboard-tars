# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Buscar atualização e número da versão, só na versão grátis (núcleo; as rotas ficam em servidor/rotas_atualizacao.py).
se houver versão nova, avança a pasta até ela (git fetch + merge --ff-only), o mesmo que o ATUALIZAR_MOTOR_MORPH.bat faz.

- POST /api/atualizacao/buscar  -> {mudou, msg, reinstalar}
- GET  /api/atualizacao/versao   -> {estado, msg, local, publicada}: a última conferência (refeita a cada 30 min)
- POST /api/atualizacao/conferir -> o mesmo, conferindo agora
- GET  /api/atualizacao/novidades -> {atual, notas, abrir}: as notas do NOVIDADES.md (janela O que mudou)
- POST /api/atualizacao/novidades/vistas -> marca que a janela já mostrou as notas desta versão
estado: "atualizado", "nova" ou "sem_conferir". Nunca "atualizado" sem ter lido a versão publicada: sem internet, sem
resposta do GitHub ou sem número para comparar, a tela diz que não conseguiu conferir.
Projetos, vozes, configuração e programas instalados ficam fora do git (.gitignore): atualizar não mexe neles. Com
produção rodando, só avisa que há versão nova: trocar o código no meio estragaria a produção."""
from __future__ import annotations

import http.client
import os
import re
import subprocess
import threading
import time
import urllib.request
from pathlib import Path

from .execucao import rodando
from .util import PROGRAMA, RAIZ, rodar_com_prazo

ZIP = ("Esta pasta veio de um ZIP, sem o git. Para atualizar, baixe o ZIP novo no GitHub e copie o conteúdo da pasta de "
       "dentro dele por cima desta, aceitando substituir. Projetos, vozes e configuração não são tocados.")
_TRAVA = threading.Lock()


def _git(pasta: Path, *args) -> tuple[bool, str]:
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")  # o repositório é público: sem isto, um pedido de senha travaria o git
    r = rodar_com_prazo(["git", "-C", str(pasta), *args], text=True, encoding="utf-8", errors="replace", timeout=180, env=env)
    return r.returncode == 0, (r.stdout if r.returncode == 0 else r.stderr or r.stdout or "").strip()


def _ler_versao(pasta: Path) -> str:
    try:
        return (pasta / "VERSAO.txt").read_text(encoding="utf-8").splitlines()[0].strip()
    except (OSError, IndexError):
        return ""


def _versao(pasta: Path) -> str:
    return _ler_versao(pasta) or "a versão nova"


# só lê o arquivo público da versão (o mesmo que qualquer pessoa vê no GitHub); o pedido não leva nada do PC
PUBLICADA = "https://origem.invalid/"
CONFERE_A_CADA_S, TENTA_DE_NOVO_S = 30 * 60, 5 * 60
_CONFERIDA: dict = {}
_PARTIDA: dict = {}  # a versão que este servidor carregou: a pasta pode mudar por baixo (Buscar atualização)
_TRAVA_VERSAO = threading.Lock()


def numero_da_versao(texto: str) -> tuple[int, int, int] | None:
    """A versão que a montagem carimba no VERSAO.txt ("MOTOR MORPH Gratuito 2026-12-11 · versão 1.0.0"): conserto sobe o
    último número, função nova o do meio, mudança grande o primeiro."""
    m = re.search(r"\bversão (\d+)\.(\d+)\.(\d+)\b", texto or "")
    return tuple(int(x) for x in m.groups()) if m else None


def _ler_publicada() -> str:
    ped = urllib.request.Request(PUBLICADA, headers={"User-Agent": "MOTOR MORPH"})
    with urllib.request.urlopen(ped, timeout=10) as r:
        return r.read(400).decode("utf-8", "replace").splitlines()[0].strip()


def conferir_versao(agora: bool = False, pasta: Path = PROGRAMA) -> dict:
    """Esta pasta é a versão mais nova publicada? A resposta fica guardada: 30 min quando conferiu, 5 quando não deu."""
    with _TRAVA_VERSAO:
        r = _CONFERIDA.get("r")
        if r and not agora and time.time() - _CONFERIDA["quando"] < (CONFERE_A_CADA_S if r["estado"] != "sem_conferir" else TENTA_DE_NOVO_S):
            return r
        local = _ler_versao(pasta)
        partida = _PARTIDA.setdefault(str(pasta), local)
        r = {"local": local or "sem número", "publicada": None}
        try:
            r["publicada"] = pub = _ler_publicada()
        except (OSError, ValueError, IndexError, http.client.HTTPException):  # sem internet, GitHub fora ou mais de 10 s
            r.update(estado="sem_conferir", msg="Não consegui conferir se há versão nova (sem internet ou o GitHub não "
                                                 "respondeu). Confiro de novo daqui a alguns minutos.")
        else:
            n_pub, n_local = numero_da_versao(pub), numero_da_versao(local)
            if n_pub is None:
                r.update(estado="sem_conferir", msg="A versão publicada ainda não tem número: não dá para comparar.")
            elif n_local is None or n_pub > n_local:
                r.update(estado="nova", msg=f"Versão nova disponível: {pub}. Clique em Buscar atualização.")
            else:
                r.update(estado="atualizado", msg=f"Atualizado: esta é a versão mais nova publicada ({pub}).")
                if local != partida:  # a pasta já é a nova, o programa aberto ainda é o antigo
                    r["msg"] += " Feche o MOTOR MORPH e abra de novo para usar a versão nova."
        _CONFERIDA.update(quando=time.time(), r=r)
        return r


VISTAS = RAIZ / "cache" / "novidades_vistas.txt"  # a última versão cujas notas a janela O que mudou já mostrou


def _ja_usou() -> bool:
    from .execucao import PASTA_PROJETOS
    try:
        return any(p.is_dir() for p in PASTA_PROJETOS.iterdir())
    except OSError:
        return False


def marcar_vistas(versao: str | None, vistas: Path = VISTAS) -> dict:
    if not versao:
        return {"ok": False}
    try:
        vistas.parent.mkdir(parents=True, exist_ok=True)
        vistas.write_text(versao, encoding="utf-8")
    except OSError:  # disco cheio ou pasta sem permissão: a janela abre de novo, mas a rota não cai
        return {"ok": False}
    return {"ok": True}


def novidades(pasta: Path = PROGRAMA, vistas: Path = VISTAS) -> dict:
    """As notas do NOVIDADES.md, a mais nova primeiro, e se a janela O que mudou abre sozinha: só na primeira vez
    depois de atualizar. Instalação nova (nenhum projeto ainda) não tem o que comparar: só marca a versão como vista."""
    try:
        texto = (pasta / "NOVIDADES.md").read_text(encoding="utf-8")
    except OSError:
        texto = ""
    notas = [{"versao": v, "itens": [" ".join(i.split()) for i in re.split(r"^- ", corpo, flags=re.M)[1:]]}
             for v, corpo in re.findall(r"^##[ \t]*(\d+\.\d+\.\d+)[ \t]*$(.*?)(?=^## |\Z)", texto, re.M | re.S)]
    n = numero_da_versao(_ler_versao(pasta))
    atual = ".".join(map(str, n)) if n else None
    try:
        vista = vistas.read_text(encoding="utf-8").strip()
    except OSError:
        vista = ""
    abrir = bool(notas and atual and vista != atual)
    if abrir and not vista and not _ja_usou():
        abrir = not marcar_vistas(atual, vistas)["ok"]  # sem conseguir marcar, mostra as notas em vez de calar
    return {"atual": atual, "notas": notas, "abrir": abrir}


def _buscar(pasta: Path) -> dict:
    nada = lambda msg: {"mudou": False, "msg": msg}  # noqa: E731
    if not (pasta / ".git").exists():
        return nada(ZIP)
    ok, saida = _git(pasta, "fetch", "--quiet")
    if not ok:
        return nada("Não consegui falar com o GitHub (sem internet ou o GitHub fora do ar). Nada foi mudado. "
                    "Mensagem do git: " + " ".join(saida.split())[:400])
    ok, novas = _git(pasta, "rev-list", "--count", "HEAD..@{u}")
    if not ok:
        return nada("Não achei de onde esta pasta veio no GitHub. Nada foi mudado. Mensagem do git: " + " ".join(novas.split())[:400])
    if novas == "0":
        return nada("Não há mudanças: você já está na versão mais nova.")
    from .execucao import TRAVA_INICIAR  # a mesma trava de iniciar produção: nenhuma começa no meio da troca do código
    with TRAVA_INICIAR:
        vivos = rodando()
        if vivos:
            return nada(f"Há uma versão nova, mas há produção rodando ({', '.join(vivos)}). Espere terminar e clique de novo.")
        _, de = _git(pasta, "rev-parse", "HEAD")
        ok, saida = _git(pasta, "merge", "--ff-only", "--quiet", "@{u}")  # só local: o fetch acima já baixou tudo
    if not ok:
        return nada("Não atualizei: algum arquivo do programa foi mudado nesta pasta, ou o git recusou. Nada foi apagado. "
                    "Se não entender, mostre esta mensagem à sua IA: " + " ".join(saida.split())[:400])
    # o que o instalar.ps1 lê: mudou, a versão nova pede programa, pacote ou voz que esta pasta ainda não tem
    _, pede = _git(pasta, "diff", "--name-only", de, "HEAD", "--", "requirements.txt", "instalador", "INSTALAR_MOTOR_MORPH.bat",
                   "motor_html/package.json", "motor_html/package-lock.json", "pacotes/vozes-prontas.zip")
    _CONFERIDA.clear()  # a próxima conferência lê de novo a versão desta pasta
    msg = f"Atualizado para {_versao(pasta)}. Feche o MOTOR MORPH e abra de novo para usar a versão nova."
    if pede:
        msg += " Antes de abrir, rode INSTALAR_MOTOR_MORPH.bat: a versão nova pede programas novos, e ele só baixa o que faltar."
    return {"mudou": True, "msg": msg, "reinstalar": bool(pede)}


def buscar(pasta: Path = PROGRAMA) -> dict:
    if not _TRAVA.acquire(blocking=False):
        return {"mudou": False, "msg": "Já estou buscando a atualização. Espere a resposta."}
    try:
        return _buscar(pasta)
    except FileNotFoundError:
        return {"mudou": False, "msg": "Falta o programa git neste PC (site oficial: git-scm.com). Nada foi mudado."}
    except subprocess.TimeoutExpired:
        return {"mudou": False, "msg": "O GitHub demorou demais para responder. Nada foi mudado; tente de novo daqui a pouco."}
    finally:
        _TRAVA.release()
