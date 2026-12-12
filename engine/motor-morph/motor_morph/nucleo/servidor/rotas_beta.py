# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""MOTOR MORPH Beta: primeira abertura (assistente) e diagnóstico para os amigos mandarem os erros.

- GET  /api/beta              placa encontrada, se o assistente ainda precisa aparecer, pasta de projetos, IAs no PC
- POST /api/beta/pasta        {pasta}: projetos/ passa a apontar para a pasta escolhida (junção do Windows, sem copiar)
- POST /api/beta/concluir     grava no config.json que o assistente já foi feito
- GET  /api/beta/build        versão da build e se a pasta mistura versões (MANIFESTO.json, uma conta por versão)
- GET  /api/beta/log/<projeto> o erro real do projeto (etapa, motivo, avisos, fim do registro) para ler e copiar
- POST /api/beta/diagnostico  junta registro, sistema e placa num .zip SEM chaves e abre a pasta no Explorador
"""
from __future__ import annotations

import json
import os
import platform
import re
import subprocess
import time
import zipfile
from pathlib import Path

from .. import gavetas
from ..config import cfg
from ..util import PLACAS, PROGRAMA, RAIZ, RUNTIME, _placas_windows, gravar_json, ler_json, placa, python_gpu

PROJETOS = RAIZ / "projetos"
SEGREDO = re.compile(r"(chave|key|token|senha|secret|password|cookie)", re.I)
PARECE_CHAVE = re.compile(r"\b(sk-[\w-]{12,}|AIza[\w-]{20,}|gh[pousr]_\w{20,}|xox[abp]-[\w-]{10,}|eyJ[\w-]{20,}\.[\w-]+\.[\w-]+)")


def sem_chaves(texto: str, cfg_atual: dict | None = None) -> str:
    """Tira do texto todo valor de chave do config e tudo que tem cara de chave (sk-, AIza, ghp_, token JWT...)."""
    for k, v in (cfg_atual or {}).items():
        if SEGREDO.search(k) and isinstance(v, str) and len(v) >= 6:
            texto = texto.replace(v, "***")
    return PARECE_CHAVE.sub("***", texto)


# Diagnóstico (auditoria 14/11): o fim dos registros continua indo, porque é dele que sai o suporte; o que é pessoal sai
# antes: senha em endereço (?key=, token=...), "Bearer ...", e-mail e o nome da pessoa no caminho C:\Users\<nome>.
# (02/12) api_key=, access_token=: o "_" colado não deixava casar; pasta com espaço ("Maria Silva") vazava o sobrenome
PESSOAL = [(re.compile(r"(?i)\b([\w-]*?(?:key|token|senha|secret|password|passwd|sig|signature|auth))=[^\s&\"']+"), r"\1=***"),
           (re.compile(r"(?i)\bbearer\s+[\w.~+/=-]{8,}"), "Bearer ***"),
           (re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+"), "***@***"),
           (re.compile(r"(?i)([a-z]:[\\/]+users[\\/]+)(?:[^\\/\"'\n]+(?=[\\/])|[^\\/\s\"']+)"), r"\1***")]


def sem_pessoal(texto: str, cfg_atual: dict | None = None) -> str:
    texto = sem_chaves(texto, cfg_atual)
    for padrao, troca in PESSOAL:
        texto = padrao.sub(troca, texto)
    return texto


def config_sem_chaves(c: dict) -> dict:
    return {k: ("***" if SEGREDO.search(k) and v else v) for k, v in c.items()}


def estado() -> dict:
    p = placa()
    from .. import llm
    ias = {}
    for n, achar in (("claude", llm._exe), ("codex", llm._codex_exe), ("antigravity", llm._antigravity_exe), ("opencode", llm._opencode_exe)):
        try:
            ias[n] = bool(achar())
        except llm.ErroAusente:
            ias[n] = False
    return {"beta": bool(cfg().get("beta")), "primeira_vez": bool(cfg().get("beta")) and not cfg().get("assistente_ok"),
            "placa": p, "placa_nome": PLACAS[p]["nome"] if p else None, "placas_windows": list(_placas_windows()),
            "placa_info": {"modelo": next((n for n in _placas_windows() if p in n.lower() or (p == "amd" and "radeon" in n.lower())),
                                          PLACAS[p]["nome"]), "tipo": PLACAS[p]["nome"].split("(")[1].rstrip(")"),
                           "h264": PLACAS[p]["h264"], "hevc": PLACAS[p]["hevc"]} if p else None,
            "pasta_projetos": str(PROJETOS.resolve()), "ias": ias}


def apontar_projetos(pasta: str) -> dict:
    """projetos/ vira uma junção (atalho de pasta do Windows, sem administrador) para a pasta escolhida: todo o código
    continua usando RAIZ/projetos e os vídeos ficam onde a pessoa quer (outro disco, por exemplo)."""
    alvo = Path(pasta).expanduser()
    if not alvo.is_absolute():
        raise ValueError("Escolha uma pasta com o caminho completo (ex.: D:\\Vídeos MOTOR MORPH).")
    alvo.mkdir(parents=True, exist_ok=True)
    if PROJETOS.resolve() == alvo.resolve():
        return {"ok": True, "pasta": str(alvo)}
    antigo = None
    if PROJETOS.exists():
        if PROJETOS.is_junction():
            antigo = os.path.realpath(PROJETOS)
            os.rmdir(PROJETOS)  # tira só o atalho; a pasta antiga e os vídeos dela continuam onde estavam
        elif any(PROJETOS.iterdir()):
            raise ValueError("Já existem projetos na pasta padrão; mova-os para a pasta nova antes de trocar.")
        else:
            PROJETOS.rmdir()
    # junção pela chamada nativa do Windows: o caminho nunca passa por um interpretador de comandos (& [ ' etc.)
    import _winapi
    try:
        _winapi.CreateJunction(str(alvo.resolve()), str(PROJETOS))
    except OSError as e:
        if antigo:
            _winapi.CreateJunction(antigo, str(PROJETOS))  # volta o apontamento anterior
        else:
            PROJETOS.mkdir(exist_ok=True)
        raise ValueError(f"Não deu para ligar a pasta: {e}") from e
    return {"ok": True, "pasta": str(alvo)}


def concluir() -> dict:
    arq = RAIZ / "config.json"
    atual = ler_json(arq, {}) or {}
    atual["assistente_ok"] = time.strftime("%Y-%m-%d %H:%M")
    gravar_json(arq, atual)
    cfg.cache_clear()
    return {"ok": True}


# Conferência da build (beta, item 3): o MANIFESTO.json que o montar_beta grava × o que está na pasta.
# Só código conta: a produção grava variações .html/.json em motion_pacotes e isso não é versão misturada.
CODIGO = (".py", ".js", ".mjs", ".ps1", ".bat", ".css")
VIGIADAS = ("motor_morph", "gpu", "motion_pacotes")  # onde arquivo que sobrou de versão antiga atrapalha


def _conta(rel: str) -> bool:
    return rel.startswith(("motor_morph/", "gpu/")) or rel.endswith(CODIGO)


def _resumo_arquivo(f: Path) -> str:
    import hashlib
    with open(f, "rb") as x:
        return hashlib.file_digest(x, "sha256").hexdigest()


def _modulo(rel: str) -> str:
    """Pasta + nome do módulo de um arquivo do manifesto: rotas_x.py, rotas_x.pyc e __pycache__/rotas_x.cpython-312.pyc dão o mesmo."""
    p = rel.split("/")
    pasta = p[:-2] if p[-2:-1] == ["__pycache__"] else p[:-1]
    return "/".join(pasta + [p[-1].split(".")[0]])


def conferir_build(raiz: Path = RAIZ) -> dict:
    """Versão na tela e "esta instalação mistura versões?". Uma vez por versão: o resultado fica em
    cache/conferencia_build.json (chave = versão + data do manifesto + VERSAO.txt), a abertura não refaz as contas."""
    man, ver = raiz / "MANIFESTO.json", raiz / "VERSAO.txt"
    texto_ver = ver.read_text(encoding="utf-8").strip() if ver.is_file() else ""
    m = ler_json(man, None) if man.is_file() else None
    if not m:  # PC de desenvolvimento (sem pacote), Beta antiga sem manifesto ou a gratuita (sem manifesto: não há o que conferir)
        # a montagem da gratuita grava "MOTOR MORPH Gratuito AAAA-MM-DD" (montar_free.MARCA)
        d = re.search(r"(\d{4})-(\d{2})-(\d{2})", texto_ver) if texto_ver.startswith("MOTOR MORPH Gratuito") else None
        n = re.search(r"\bversão (\d+\.\d+\.\d+)\b", texto_ver)  # a versão que a montagem carimba (versao_numero_na_tela)
        rotulo = f"Gratuita · {d[3]}/{d[2]}" + (f" · versão {n[1]}" if n else "") if d else None
        return {"versao": texto_ver or "dev", "rotulo": rotulo, "conferida": None}
    d = str(m.get("data") or "")
    nome = str(m.get("versao") or "").split(d)[0].strip() if len(d) == 10 else ""  # o manifesto grava "Beta 4 <data> (<ramo> <commit>)"
    rotulo = f"{nome or 'Beta'} · {d[8:10]}/{d[5:7]} · {m.get('commit', '')}" if len(d) == 10 else m.get("versao") or "Beta"
    chave = f"{m.get('versao')}|{man.stat().st_mtime_ns}|{texto_ver}"
    arq = raiz / "cache" / "conferencia_build.json"
    guardado = ler_json(arq, {}) or {}
    if guardado.get("chave") == chave:
        return guardado["resultado"]
    lista = m.get("arquivos") or {}
    faltando, alterados = [], []
    for rel, h in lista.items():
        if _conta(rel):
            f = raiz / rel
            if not f.is_file():
                faltando.append(rel)
            elif _resumo_arquivo(f) != h:
                alterados.append(rel)
    compilados = {_modulo(rel) for rel in lista if rel.endswith(".pyc")}  # .py solto cujo compilado veio na versão não é sobra
    sobrando = sorted(rel for pasta in VIGIADAS if (raiz / pasta).is_dir() for f in (raiz / pasta).rglob("*")
                      if f.is_file() and "__pycache__" not in f.parts
                      and (rel := f.relative_to(raiz).as_posix()) not in lista and _conta(rel)
                      and not (rel.endswith(".py") and _modulo(rel) in compilados))
    if texto_ver != m.get("versao"):
        alterados.insert(0, f"VERSAO.txt (diz \"{texto_ver or 'nada'}\", o manifesto é \"{m.get('versao')}\")")
    ok = not (faltando or alterados or sobrando)
    r = {"versao": m.get("versao"), "rotulo": rotulo, "conferida": ok, "faltando": faltando, "alterados": alterados,
         "sobrando": sobrando, "msg": "✓ build conferida" if ok else
         "Esta instalação mistura versões. Arraste o zip da Beta nova para cima de ATUALIZAR_MOTOR_MORPH_BETA.bat: ele troca o código "
         "inteiro e deixa a pasta conferida (o LEIA-ME-BETA.md, em 'Atualizando', diz o passo a passo)."}
    try:
        gravar_json(arq, {"chave": chave, "resultado": r})
    except OSError:
        pass
    return r


SITUACAO = {"falhou": "parou com erro", "pendente": "não saiu (o vídeo seguiu sem ela)", "rodando": "rodando agora"}


def ver_log(pasta: Path) -> dict:
    """Beta F04, botão "Ver log": o erro real do projeto (etapa, motivo, avisos e o fim do registro), sem chaves,
    num texto só para a pessoa ler e copiar."""
    m = ler_json(pasta / "projeto.json", {}) or {}
    titulo = m.get("nome_exibicao") or (m.get("entrada") or {}).get("titulo") or pasta.name
    ruins = [(k, v) for k, v in (m.get("etapas") or {}).items() if v.get("status") in SITUACAO]
    resumo = [f"{k}: {SITUACAO[v['status']]}" + (f". {v['erro']}" if v.get("erro") else "") for k, v in ruins]
    partes = [f"MOTOR MORPH · {conferir_build().get('versao')} · projeto: {titulo}"]
    for k, v in ruins:
        partes.append(f"\n== etapa {k}: {SITUACAO[v['status']]} ==\n{v.get('erro', '')}")
        if v.get("detalhe"):
            partes.append("detalhe técnico:\n" + v["detalhe"][-1500:])
    avisos = (m.get("avisos") or [])[-12:]
    if avisos:
        partes.append("\n== avisos ==\n" + "\n".join(f"{a.get('quando', '')} {a.get('codigo')}: {a.get('mensagem')}" for a in avisos))
    reg = pasta / "execucao.log"
    if reg.is_file():
        partes.append("\n== fim do registro (execucao.log) ==\n" + "\n".join(reg.read_text(encoding="utf-8", errors="replace").splitlines()[-120:]))
    return {"titulo": titulo, "resumo": resumo or ["nenhuma etapa com erro neste projeto"],
            "texto": sem_chaves("\n".join(partes), dict(cfg()))}


def _placa_torch() -> str:
    """O PyTorch da placa enxerga a GPU? (uma pergunta rápida ao driver)."""
    try:
        cod = ("import torch,json;print(json.dumps({'torch':torch.__version__,'cuda':torch.version.cuda,"
               "'hip':getattr(torch.version,'hip',None),'gpu':torch.cuda.is_available(),"
               "'nome':torch.cuda.get_device_name(0) if torch.cuda.is_available() else None}))")
        p = subprocess.run([python_gpu(), "-c", cod], capture_output=True, text=True, timeout=120)
        return (p.stdout.strip() or p.stderr.strip())[-800:]
    except Exception as e:
        return f"{type(e).__name__}: {e}"


def _ffmpeg_codificadores() -> str:
    from ..util import ffmpeg_exe
    try:
        p = subprocess.run([ffmpeg_exe(), "-hide_banner", "-encoders"], capture_output=True, text=True, timeout=30)
        return "\n".join(l for l in p.stdout.splitlines() if "nvenc" in l or "_amf" in l)
    except Exception as e:
        return f"{type(e).__name__}: {e}"


def diagnostico() -> dict:
    c = dict(cfg())
    from . import web  # import tardio: evita ciclo com o web
    destino = Path.home() / "Desktop" / f"MOTOR MORPH-diagnostico-{time.strftime('%Y%m%d-%H%M')}.zip"
    if not destino.parent.is_dir():
        destino = RAIZ / destino.name
    info = {"quando": time.strftime("%Y-%m-%d %H:%M:%S"), "windows": platform.platform(), "python": platform.python_version(),
            "estado": estado(), "pytorch_da_placa": _placa_torch(), "ffmpeg": _ffmpeg_codificadores(),
            "versao_motor_morph": (PROGRAMA / "VERSAO.txt").read_text(encoding="utf-8").strip() if (PROGRAMA / "VERSAO.txt").exists() else "dev",
            "build": conferir_build(),  # versão misturada (zip novo por cima de um antigo) aparece aqui também
            "rotas_carregadas": len(gavetas.rotas()),  # instalação sem nenhuma rota passava como "sem problema"
            "rotas_com_falha": {n: e for n, (_, e) in web._FALHAS.items()}}  # arquivo de rotas que não carregou
    with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("sistema.json", sem_pessoal(json.dumps(info, ensure_ascii=False, indent=2)))
        z.writestr("config_sem_chaves.json", sem_pessoal(json.dumps(config_sem_chaves(c), ensure_ascii=False, indent=2)))
        for f in [RUNTIME / "instalar.log", RUNTIME / "ajuste_gpu.json", RUNTIME / "diagnostico_instalacao.json",
                  RUNTIME / "skill_instalar.log", *sorted(PROJETOS.glob("*/execucao.log"), key=lambda x: x.stat().st_mtime)[-5:],
                  # o relatório de defeitos que cada vídeo deixa no fim (fim_do_video.py, 02/12)
                  *sorted(PROJETOS.glob("*/revisao/relatorio_defeitos.md"), key=lambda x: x.stat().st_mtime)[-5:]]:
            if f.is_file():  # só o final de cada registro (os erros ficam no fim) e sem nada com cara de chave
                texto = f.read_text(encoding="utf-8", errors="replace")[-200_000:]
                dono = f.parent.parent if f.parent.name == "revisao" else f.parent  # o relatório leva o nome do projeto
                z.writestr(f"registros/{dono.name}_{f.name}", sem_pessoal(texto, c))
    subprocess.Popen(["explorer", "/select,", str(destino)])
    return {"ok": True, "arquivo": str(destino),
            "msg": "Diagnóstico pronto (sem chaves nem senhas). Use este arquivo ao pedir ajuda."}


def GET(partes, dados, h):
    if partes == ["api", "beta"]:
        return estado()
    if len(partes) == 4 and partes[:3] == ["api", "beta", "log"]:  # "Ver log" das pendências e da Fila
        return ver_log(h._projeto(partes[3]))
    if partes == ["api", "beta", "build"]:  # versão no rodapé + conferência do pacote
        return conferir_build()
    if partes == ["api", "beta", "cortes"]:  # o que esta versão não tem: a interface some com os botões
        from ..config import cortes
        return {"fora": cortes().get("fora") or []}
    return None


def POST(partes, dados, h):
    if partes == ["api", "beta", "pasta"]:
        return apontar_projetos(str(dados.get("pasta") or ""))
    if partes == ["api", "beta", "concluir"]:
        return concluir()
    if partes == ["api", "beta", "diagnostico"]:
        return diagnostico()
    return None
