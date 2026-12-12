# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Conserte o MOTOR MORPH (versão grátis): confere o PC só lendo e oferece consertos de uma lista fechada.

conferir_pc()      o que foi conferido, em frases para leigo: ok, atencao, problema ou nao_conferi (nunca "ok" sem ter lido).
CONSERTOS          os únicos consertos que existem, com o que fazem, quanto demoram e se dá para desfazer. A IA do chat de
                   suporte só sugere um destes ids (rotas_chat.acoes_validas confere) e nada roda sem o clique em Fazer na tela.
aplicar_conserto() roda um conserto da lista; vídeo sendo feito bloqueia os que disputam a IA ou trocam programas.
Nada aqui atualiza o programa: versão nova só é avisada (atualizar é sempre no botão Buscar atualização).
"""
from __future__ import annotations

import os
import shutil
import subprocess
import threading
import time
from pathlib import Path

from .caminhos import DADOS, PROGRAMA

LOG = DADOS / "cache" / "conserto.log"
CONSERTOS = {
    "instalar_claude": {
        "titulo": "Instalar o Claude Code",
        "faz": "Abro uma janela do PowerShell com o instalador oficial do Claude Code. Ele grava o programa na pasta do seu "
               "usuário do Windows.",
        "demora": "de 2 a 5 minutos",
        "desfazer": "Dá para desinstalar depois. Não mexe nos seus vídeos nem nos seus ajustes.",
        "depois": "Quando a janela terminar, clique em Entrar na conta da IA."},
    "entrar_ia": {
        "titulo": "Entrar na conta da IA",
        "faz": "Abro a janela da sua IA para você entrar na sua conta. Eu não vejo nem guardo a sua senha.",
        "demora": "1 ou 2 minutos",
        "desfazer": "Não muda nada no PC.",
        "depois": "Depois de entrar, clique em Testar minha IA."},
    "testar_ia": {
        "titulo": "Testar minha IA",
        "faz": "Mando uma pergunta curtinha para cada IA instalada, para ver qual responde. Gasta um pouquinho da cota de cada uma.",
        "demora": "até 2 minutos",
        "desfazer": "Não muda nada no PC."},
    "pegar_leve": {
        "titulo": "Pegar leve neste PC",
        "faz": "Ajusto o MOTOR MORPH ao tamanho deste computador (limite de memória e de processador) e mostro o antes e o depois.",
        "demora": "alguns segundos",
        "desfazer": "Em Ajustes, volte cada valor ao \"antes\" que eu mostrar."},
    "reparar_instalacao": {
        "titulo": "Reparar a instalação",
        "faz": "Fecho o MOTOR MORPH e abro o instalador numa janela. Ele baixa o que falta (programas, pacotes e modelos), pode "
               "refazer os ambientes do Python do MOTOR MORPH que estiverem quebrados, mede a placa de vídeo de novo (grava o "
               "resultado nos ajustes) e refaz o atalho da área de trabalho. No fim apaga os arquivos que ele mesmo baixou.",
        "demora": "de 5 minutos a 1 hora, conforme o que faltar (pode baixar vários GB)",
        "desfazer": "Não se desfaz. Seus vídeos, projetos e vozes não são tocados, e os outros ajustes continuam como estão.",
        "depois": "Quando a janela do reparo terminar, abra o MOTOR MORPH de novo pelo atalho."},
}
BLOQUEIA_COM_VIDEO = {"testar_ia", "reparar_instalacao"}  # disputam a IA da produção ou trocam programa em uso
PASSO_IA = {"instalar": "instalar_claude", "entrar": "entrar_ia", "testar": "testar_ia"}  # preparo.item_ia -> conserto


def _placa() -> dict:
    from .config import cfg
    from .requisitos import aviso_placa, placa_ok
    if cfg().get("placa_compativel") is None:  # o estúdio conta instalação antiga como placa boa; aqui não digo "ok" sem medida
        return {"estado": "nao_conferi", "msg": "O instalador não gravou a medida da placa de vídeo (instalação antiga). "
                                                "Rodar o instalador de novo mede a placa."}
    if placa_ok():
        return {"estado": "ok", "msg": "A placa de vídeo está dentro do mínimo para gravar vídeo."}
    from .pc_fraco import ligado
    if ligado():  # grava devagar, no processador: não é defeito, é o modo
        return {"estado": "atencao", "msg": aviso_placa()}
    return {"estado": "problema", "msg": aviso_placa() + " Isso não se conserta pelo MOTOR MORPH: é a placa (ou o driver) do PC."}


def _ia() -> dict:
    from . import preparo
    ias = preparo.ias_instaladas()
    it = preparo.item_ia(ias)
    if it["estado"] == "ok":
        return {"estado": "ok", "msg": it["msg"]}
    out = {"estado": "atencao" if it.get("passo") in ("testar", "escolher") else "problema", "msg": it["msg"],
           "conserto": PASSO_IA.get(it.get("passo")), "programa": next((i["programa"] for i in ias if i["instalada"]), "claude")}
    if it.get("passo") == "escolher":
        out["tela"] = "inteligencia"
    return out


def _existe(rel: str) -> bool:
    return any((base / rel).exists() for base in (DADOS, PROGRAMA))


def faltando() -> list[str]:
    """O que o instalador põe e não está aqui. Sem placa dentro do mínimo ele instala o modo PC fraco (sem a voz local)."""
    from .pc_fraco import ligado
    from .requisitos import placa_ok
    partes = {"o Python do MOTOR MORPH": "runtime/python312/python.exe", "o Node (motor das animações)": "runtime/node/node.exe",
              "o navegador sem janela (motor das animações)": "runtime/ms-playwright",
              "os pacotes do motor das animações": "motor_html/node_modules",
              "a biblioteca de animação dos estilos": "motion_pacotes/_vendor/gsap.min.js"}
    if placa_ok() or ligado():  # no modo PC fraco o mesmo ambiente calcula no processador
        partes["o ambiente da placa de vídeo"] = "runtime/venv_gpu/Scripts/python.exe"
    if placa_ok():
        partes["o ambiente da voz"] = "runtime/venv_omnivoice/Scripts/python.exe"
    falta = [nome for nome, rel in partes.items() if not _existe(rel)]
    try:
        from .util import ffmpeg_exe
        ok = Path(ffmpeg_exe()).is_file()
    except Exception:  # noqa: BLE001  pacote do FFmpeg ausente ou quebrado: para a pessoa, falta o FFmpeg
        ok = False
    return falta + ([] if ok else ["o FFmpeg (grava o vídeo)"])


def _programas() -> dict:
    falta = faltando()
    if not falta:
        return {"estado": "ok", "msg": "Os programas que o instalador põe estão todos aqui."}
    return {"estado": "problema", "conserto": "reparar_instalacao",
            "msg": "Falta " + ", ".join(falta) + ". O reparo baixa só o que falta."}


def _disco() -> dict:
    livre = shutil.disk_usage(DADOS).free / 2**30
    gb = f"{livre:.1f}".replace(".", ",")
    if livre < 3:
        return {"estado": "problema", "msg": f"Só {gb} GB livres no disco do MOTOR MORPH: os vídeos param por falta de espaço. "
                                             "Apague ou mova arquivos seus (o MOTOR MORPH nunca apaga nada seu)."}
    if livre < 10:
        return {"estado": "atencao", "msg": f"{gb} GB livres no disco do MOTOR MORPH. O ideal é ter 10 GB livres para os vídeos."}
    return {"estado": "ok", "msg": f"{gb} GB livres no disco do MOTOR MORPH."}


def _memoria() -> dict:
    import psutil
    ram = psutil.virtual_memory().total / 2**30
    gb = f"{ram:.1f}".replace(".", ",")
    if ram < 13:
        return {"estado": "atencao", "conserto": "pegar_leve",
                "msg": f"{gb} GB de memória: abaixo de 13 GB o vídeo sai, mais devagar e com aviso. Pegar leve ajuda; a solução "
                       "de verdade é mais memória."}
    return {"estado": "ok", "msg": f"{gb} GB de memória."}


def _versao() -> dict:
    from .atualizacao import conferir_versao
    r = conferir_versao()
    return {"estado": {"atualizado": "ok", "nova": "atencao"}.get(r["estado"], "nao_conferi"), "msg": r["msg"]}


CHECAGENS = (("placa", "Placa de vídeo", _placa), ("ia", "IA de texto", _ia), ("programas", "Programas do MOTOR MORPH", _programas),
             ("disco", "Espaço em disco", _disco), ("memoria", "Memória do computador", _memoria),
             ("versao", "Versão do MOTOR MORPH", _versao))


def conferir_pc(com_versao: bool = True) -> dict:
    """{itens, consertos, problemas}. Só lê: não chama IA nem grava nada (a versão publicada vem do aviso de versão, que
    guarda a resposta por 30 min). O que falhar ao ler vira "não conferi", nunca "ok"."""
    itens = []
    for id_, titulo, ler in CHECAGENS:
        if id_ == "versao" and not com_versao:
            continue
        try:
            r = ler()
        except Exception as e:  # noqa: BLE001  uma conferência que falha não derruba as outras
            r = {"estado": "nao_conferi", "msg": f"Não consegui conferir agora ({type(e).__name__})."}
        itens.append({"id": id_, "titulo": titulo, "conserto": None, **r})
    return {"itens": itens, "consertos": CONSERTOS, "problemas": sum(i["estado"] != "ok" for i in itens)}


def texto_para_ia() -> list[str]:
    """A conferência para o chat de suporte: cada linha com o conserto que a pessoa pode confirmar."""
    v = conferir_pc(com_versao=False)  # o chat não espera a rede: a versão fica para a janela e o Buscar atualização
    return ([f"Conferência do PC: {i['titulo']}: {i['estado']}. {i['msg']}" + (f" (conserto: {i['conserto']})" if i["conserto"] else "")
             for i in v["itens"]]
            + ["Consertos que existem (ação do tipo conserto, valor = id): "
               + "; ".join(f"{k} = {c['titulo']}" for k, c in CONSERTOS.items())])


def _testar() -> dict:
    from . import llm
    testes = llm.validar()  # cada resposta (ou recusa) fica no registro, como no Testar minha IA da faixa do Início
    resumo = [f"{n}: {'respondeu' if t.get('ok') else 'não respondeu (' + str(t.get('msg'))[:90] + ')'}"
              for n, t in testes.items() if t.get("instalado") is not False and n != "ia_guia"]
    ok = any(t.get("ok") for n, t in testes.items() if n != "ia_guia")
    return {"ok": ok, "msg": ("; ".join(resumo) or "Nenhuma IA instalada para testar.") + "."}


def _pegar_leve() -> dict:
    from . import preparo
    r = preparo.pegar_leve()
    mudou = "; ".join(f"{m['chave']}: {m['antes']} → {m['depois']}" for m in r["mudou"])
    return {"ok": True, "msg": (f"Mudei: {mudou}. {r['desfazer']}" if mudou else "Este PC já estava ajustado: nada mudou.")}


def _instalar_claude() -> dict:
    from . import preparo
    return preparo.instalar_claude()


def _reparar_instalacao() -> dict:
    """INSTALAR_MOTOR_MORPH.bat numa janela visível que espera ESTE servidor fechar: o instalador não troca programa em uso. Quem
    chama (rotas_conserto) fecha o servidor logo depois de responder."""
    bat = PROGRAMA / "INSTALAR_MOTOR_MORPH.bat"
    if not bat.is_file():
        return {"ok": False, "msg": "Não achei o INSTALAR_MOTOR_MORPH.bat na pasta do MOTOR MORPH. Baixe a pasta de novo no GitHub."}
    caminho = str(bat).replace("'", "''")
    subprocess.Popen(["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command",
                      "Write-Host 'Esperando o MOTOR MORPH fechar para reparar...'; "
                      f"Wait-Process -Id {os.getpid()} -ErrorAction SilentlyContinue; & '{caminho}'"],
                     cwd=str(PROGRAMA), creationflags=getattr(subprocess, "CREATE_NEW_CONSOLE", 0))
    return {"ok": True, "fechar": True,
            "msg": "Abri a janela do reparo. O MOTOR MORPH vai fechar agora; " + CONSERTOS["reparar_instalacao"]["depois"]}


RODAR = {"instalar_claude": _instalar_claude, "testar_ia": _testar, "pegar_leve": _pegar_leve,
         "reparar_instalacao": _reparar_instalacao}  # entrar_ia é a janela de login da tela (cerebro/dados.entrar)


def _anotar(id_: str, r: dict) -> None:
    try:
        LOG.parent.mkdir(parents=True, exist_ok=True)
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(f"{time.strftime('%Y-%m-%d %H:%M')} · {id_} · {'ok' if r.get('ok') else 'não deu'} · {str(r.get('msg'))[:200]}\n")
    except OSError:
        pass  # o registro é só para o diagnóstico: não impede o conserto


# um conserto por vez: duas abas ou dois cliques nunca abrem dois instaladores; o reparo não solta (o MOTOR MORPH fecha em seguida)
_UM_POR_VEZ = threading.Lock()


def aplicar_conserto(id_: str) -> dict:
    """Roda um conserto da lista fechada. Só é chamado depois do clique em Fazer na tela."""
    if id_ not in RODAR:
        raise ValueError("Conserto desconhecido.")
    if not _UM_POR_VEZ.acquire(blocking=False):
        return {"ok": False, "msg": "Já há um conserto em andamento (ou o reparo já foi aberto). Espere ele terminar."}
    r: dict = {}
    try:
        if id_ in BLOQUEIA_COM_VIDEO:
            from .execucao import rodando
            vivos = rodando()
            if vivos:
                return {"ok": False, "msg": f"Há vídeo sendo feito ({', '.join(vivos)}). Espere terminar e tente de novo."}
        try:
            r = RODAR[id_]()
        except Exception as e:  # noqa: BLE001  o conserto que falha diz por quê; nunca finge que deu certo
            r = {"ok": False, "msg": f"Não deu certo: {e}"}
        _anotar(id_, r)
        return r
    finally:
        if not r.get("fechar"):
            _UM_POR_VEZ.release()
