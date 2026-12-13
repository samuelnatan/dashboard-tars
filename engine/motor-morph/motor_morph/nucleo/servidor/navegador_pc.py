# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""O navegador de cada PC: qual é o padrão, quais aceitam a extensão do Flow e se ela já está
instalada. Só lê registro e arquivos deste computador; nada vem do pedido da tela, o executável é sempre achado aqui."""
from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path

# id: (nome, página de extensões, pasta dos perfis em %LOCALAPPDATA% ou %APPDATA%, Opera = perfil direto na pasta)
_TABELA = {
    "chrome": ("Chrome", "chrome", ("LOCALAPPDATA", r"Google\Chrome\User Data"), "chrome.exe"),
    "edge": ("Edge", "edge", ("LOCALAPPDATA", r"Microsoft\Edge\User Data"), "msedge.exe"),
    "brave": ("Brave", "brave", ("LOCALAPPDATA", r"BraveSoftware\Brave-Browser\User Data"), "brave.exe"),
    "opera": ("Opera", "opera", ("APPDATA", r"Opera Software\Opera Stable"), "opera.exe"),
    "operagx": ("Opera GX", "opera", ("APPDATA", r"Opera Software\Opera GX Stable"), ""),  # sem "" o GX usa a pasta própria (exe_do_navegador)
    "vivaldi": ("Vivaldi", "vivaldi", ("LOCALAPPDATA", r"Vivaldi\User Data"), "vivaldi.exe"),
}
_PROGIDS = [("opera gx", "operagx"), ("operagx", "operagx"), ("opera", "opera"), ("brave", "brave"), ("chromehtml", "chrome"), ("msedge", "edge"),
            ("vivaldi", "vivaldi"), ("firefox", "firefox")]  # o início do ProgId do Windows -> id (operagx antes de opera)


def _progid() -> str:
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice") as k:
            return str(winreg.QueryValueEx(k, "ProgId")[0])
    except (ImportError, OSError):
        return ""


def _exe_do_progid(progid: str) -> str:
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, rf"{progid}\shell\open\command") as k:
            cmd = str(winreg.QueryValueEx(k, "")[0]).strip()
    except (ImportError, OSError):
        return ""
    return cmd[1:cmd.find('"', 1)] if cmd.startswith('"') else cmd.split(" ")[0]


def _exe_app_paths(arquivo: str) -> str:
    try:
        import winreg
    except ImportError:
        return ""
    # as duas vistas do registro: o Edge (instalado em Program Files (x86)) só aparece na de 32 bits
    for raiz in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
        for vista in (winreg.KEY_WOW64_64KEY, winreg.KEY_WOW64_32KEY):
            try:
                chave = rf"Software\Microsoft\Windows\CurrentVersion\App Paths\{Path(arquivo).name}"
                with winreg.OpenKey(raiz, chave, 0, winreg.KEY_READ | vista) as k:
                    return str(winreg.QueryValueEx(k, "")[0]).strip('"')
            except OSError:
                continue
    return ""


def exe_do_navegador(id_: str) -> str:
    """O executável deste navegador neste PC ("" se não está instalado)."""
    if id_ == "operagx":  # o Opera GX divide o opera.exe do Opera no registro: procura na pasta própria dele
        achado = Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Opera GX" / "opera.exe"
        return str(achado) if achado.is_file() else ""
    if id_ == (padrao() or {}).get("id"):
        e = _exe_do_progid(_progid())
        if e and Path(e).is_file():
            return e
    e = _exe_app_paths(_TABELA[id_][3])
    return e if e and Path(e).is_file() else ""


def padrao() -> dict | None:
    """O navegador padrão do Windows deste usuário; None se não deu para ler."""
    progid = _progid()
    if not progid:
        return None
    low = progid.lower()
    for inicio, id_ in _PROGIDS:
        if low.startswith(inicio):
            if id_ == "firefox":
                return {"id": "firefox", "nome": "Firefox", "serve": False, "extensoes": ""}
            return {"id": id_, "nome": _TABELA[id_][0], "serve": True, "extensoes": f"{_TABELA[id_][1]}://extensions"}
    return {"id": "outro", "nome": "outro navegador", "serve": False, "extensoes": ""}


def instalados() -> list[dict]:
    pad = (padrao() or {}).get("id")
    lista = [{"id": i, "nome": t[0], "extensoes": f"{t[1]}://extensions", "padrao": i == pad} for i, t in _TABELA.items() if exe_do_navegador(i)]
    return sorted(lista, key=lambda x: not x["padrao"])


def resumo() -> dict:
    return {"padrao": padrao(), "instalados": instalados()}


def abrir_extensoes(id_: str) -> dict:
    """Abre uma janela do navegador escolhido (só entre os instalados; o executável nunca vem do pedido). A página de
    extensões não abre por fora: o navegador recusa esse endereço na linha de comando (conferido no Brave, 03/12), então a
    tela copia o endereço e a pessoa cola."""
    if id_ not in {x["id"] for x in instalados()}:
        raise ValueError("Esse navegador não foi encontrado neste PC.")
    subprocess.Popen([exe_do_navegador(id_)])
    return {"ok": True, "navegador": _TABELA[id_][0], "extensoes": f"{_TABELA[id_][1]}://extensions"}


def mostrar_pasta(pasta: Path) -> None:
    """Abre o Explorador na pasta-mãe com a da extensão selecionada (dá para ver o nome e arrastar)."""
    subprocess.Popen(["explorer", "/select,", str(pasta)])


def _bases() -> list[tuple[str, Path]]:
    return [(t[0], Path(os.environ.get(t[2][0], "")) / t[2][1]) for t in _TABELA.values()]


def _perfis(base: Path, nome: str) -> list[Path]:
    if nome.startswith("Opera"):  # o Opera guarda o perfil direto na pasta
        return [base]
    return [p for p in [base / "Default", *sorted(base.glob("Profile *"))][:12] if p.is_dir()]


def _norm(p: str) -> str:
    return os.path.normcase(os.path.normpath(p))


def extensao_instalada(pasta_extensao: Path, bases: list[tuple[str, Path]] | None = None) -> dict:
    """Olha o Secure Preferences de cada perfil (só extensions.settings e extensions.ui.developer_mode) atrás da extensão
    "MOTOR MORPH Hub" carregada de pasta. Só leitura; um arquivo que não abre vai para nao_lidos."""
    try:
        versao_pasta = str(json.loads((pasta_extensao / "manifest.json").read_text(encoding="utf-8")).get("version", ""))
    except (OSError, ValueError):
        versao_pasta = ""
    achadas, olhados, nao_lidos = [], [], []
    for nome, base in bases if bases is not None else _bases():
        if not base.is_dir():
            continue
        olhados.append(nome)
        for perfil in _perfis(base, nome):
            arq = perfil / "Secure Preferences"
            if not arq.is_file():
                continue
            rotulo = perfil.name if perfil != base else "Default"
            try:
                ext = json.loads(arq.read_text(encoding="utf-8")).get("extensions") or {}
                itens = list((ext.get("settings") or {}).values())
                modo = (ext.get("ui") or {}).get("developer_mode")
            except (OSError, ValueError, AttributeError):
                nao_lidos.append(f"{nome} ({rotulo})")
                continue
            for s in itens:
                if not isinstance(s, dict) or s.get("location") != 4 or not s.get("path"):
                    continue
                caminho = str(s["path"])
                try:
                    man = json.loads((Path(caminho) / "manifest.json").read_text(encoding="utf-8"))
                except (OSError, ValueError):
                    man = {}
                if not isinstance(man, dict):
                    man = {}
                desta = _norm(caminho) == _norm(str(pasta_extensao))
                if not (desta or man.get("name") == "MOTOR MORPH Hub" or (s.get("manifest") if isinstance(s.get("manifest"), dict) else {}).get("name") == "MOTOR MORPH Hub"):
                    continue
                ligada = not s.get("disable_reasons") and s.get("state") != 0
                achadas.append({"navegador": nome, "perfil": rotulo, "ligada": ligada, "pasta": caminho, "desta_pasta": desta,
                                "versao": str(man.get("version", "")), "modo_dev": modo if isinstance(modo, bool) else None})
    return {"estado": (e := _estado(achadas, versao_pasta, olhados))[0], "resumo": e[1], "achadas": achadas,
            "versao_pasta": versao_pasta, "olhados": olhados, "nao_lidos": nao_lidos}


def _estado(achadas: list[dict], versao_pasta: str, olhados: list[str]) -> tuple[str, str]:
    if not achadas:
        onde = ", ".join(olhados) or "nenhum navegador"
        return "falta", f"Não achei a extensão em: {onde}. Siga o passo a passo para instalar."
    for a in achadas:
        if a["ligada"] and a["versao"] == versao_pasta and a["modo_dev"] is not False:
            onde = f"{a['navegador']} ({a['perfil']})"
            return "ok", (f"Extensão instalada e ligada no {onde}." if a["desta_pasta"]
                          else f"Extensão instalada e ligada no {onde}, carregada de outra pasta: {a['pasta']}.")
    a = achadas[0]
    onde = f"{a['navegador']} ({a['perfil']})"
    if not a["ligada"]:
        return "atencao", f"A extensão está no {onde}, mas desligada. Ligue-a na página de extensões."
    if not a["versao"]:
        return "atencao", f"A extensão do {onde} foi carregada de uma pasta que sumiu. Carregue de novo a pasta atual."
    if a["versao"] != versao_pasta:
        como = ("Clique na seta de atualizar no cartão dela, na página de extensões." if a["desta_pasta"]
                else f"Ela veio de outra pasta ({a['pasta']}): remova e carregue a pasta desta instalação.")
        return "atencao", f"A extensão do {onde} é a versão {a['versao']} e esta instalação tem a {versao_pasta}. {como}"
    return "atencao", f"O modo do desenvolvedor está desligado no {onde}. Ligue-o na página de extensões."
