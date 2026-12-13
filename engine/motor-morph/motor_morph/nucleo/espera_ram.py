# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""A RAM do PC: quanto falta soltar, o alívio da memória parada dos outros programas e a espera do render fora da trava
da placa (auditoria 11/12). Saiu de util.py, que tem teto de linhas (revisão de 11/12: nada espremido para caber).
util reexporta tudo (util.ram_curta, util.esperar_memoria_do_render...); esperar_memoria_do_render lê os nomes de util
na hora da chamada, para o mock.patch dos testes em util.ram_curta e util.maiores_programas continuar valendo."""
from __future__ import annotations

import os
import threading
import time

from . import ram_baixa
from .caminhos import DADOS

RAM_TRABALHADOR_GB = 4.5  # um trabalhador da placa ocupa até ~4,3 GB de RAM (Whisper grande, medido em 11/11)
RAM_POR_SCRIPT: dict[str, float] = {}
RAM_POR_SCRIPT["render_gpu.py"] = 5.0  # 4,8 GB medidos em 18/11 (uma gravação levou o PC de 22 para 26,9 GB)
# O render é o maior e o único que NÃO abre com a RAM curta: em 18/11 abriu com 23 GB em uso e o PC foi à tela preta, com
# 3 produções perdidas. Espera a memória baixar (outra produção saindo da etapa pesada) e, se não baixar, falha alto.
ESPERA_RENDER_S = 300  # uma linha no registro a cada 5 min: quem olha a tela vê que espera memória, não que travou
ESPERA_RENDER_MAX_S = 45 * 60  # auditoria 11/12: eram 6 h paradas; num PC de 16 GB com o navegador aberto a memória não volta
ESPERA_RAM_S = 20   # o que o MOTOR MORPH solta (voz parada, trabalhador leve) devolve a memória em segundos
RAM_FOLGA_GB = 0.5  # sobra abaixo do limite: a medida do sistema oscila e o PC de referência trava logo acima de 25 GB


def ram_a_liberar(precisa_gb: float = RAM_TRABALHADOR_GB) -> float:
    """Quantos GB faltam soltar para o trabalhador caber (0 se cabe): a RAM em uso mais o que ele pede não pode passar
    do limite do PC (config limite_ram_pct, 80%: o resto é a folga que evita o PC travar)."""
    import psutil
    from .config import cfg
    vm = psutil.virtual_memory()
    a_mais = (vm.total - vm.available) + (precisa_gb + RAM_FOLGA_GB) * 2**30 - vm.total * int(cfg().get("limite_ram_pct", 80)) / 100
    return max(0.0, a_mais / 2**30)


def ram_curta(precisa_gb: float = RAM_TRABALHADOR_GB) -> bool:
    """A RAM em uso mais o que o trabalhador pede passa do limite do PC?"""
    return ram_a_liberar(precisa_gb) > 0


def aliviar_ram() -> float:
    """Pede ao Windows a memória PARADA dos outros programas (navegador, chats, editores sem uso há pouco). Não fecha
    nada: o programa recarrega o que precisar. Era o alívio que o Diretor fazia à mão quando o render não abria (26/11:
    de 20,2 para 16,6 GB). Só mexe em quem está parado e nunca no MOTOR MORPH nem no que ele abriu. Devolve os GB soltos."""
    if os.name != "nt":
        return 0.0
    import ctypes
    import psutil
    eu = psutil.Process()
    nossos = {eu.pid} | {x.pid for x in eu.parents()} | {x.pid for x in eu.children(recursive=True)}
    raiz = str(DADOS).lower()  # a pasta do MOTOR MORPH (util.RAIZ)
    outros = []
    for pr in psutil.process_iter(["pid", "exe"]):
        if pr.info["pid"] in nossos or pr.info["pid"] < 8 or str(pr.info["exe"] or "").lower().startswith(raiz):
            continue
        try:
            pr.cpu_percent(None)  # 1ª leitura: zera o contador; a 2ª, logo abaixo, diz quem está parado
            outros.append(pr)
        except psutil.Error:
            pass
    time.sleep(0.5)
    antes = psutil.virtual_memory().available
    k32 = ctypes.windll.kernel32
    for pr in outros:
        try:
            if pr.cpu_percent(None) >= 1:  # trabalhando (jogo, render de outro programa): não se mexe
                continue
        except psutil.Error:
            continue
        h = k32.OpenProcess(0x0100 | 0x0400, False, pr.pid)  # PROCESS_SET_QUOTA | PROCESS_QUERY_INFORMATION
        if h:  # sem permissão (programa do sistema) volta 0: fica como está
            k32.K32EmptyWorkingSet(h)
            k32.CloseHandle(h)
    return round(max(0, psutil.virtual_memory().available - antes) / 2**30, 1)




class RamCurta(Exception):
    """O render não cabe na RAM agora: rodar_gpu solta a trava da placa e espera a memória fora dela."""


RESSALVA = threading.local()  # ok=True: a espera do PC abaixo do recomendado acabou e o próximo render abre assim mesmo


def esperar_memoria_do_render(desde: float) -> None:
    """Espera a RAM para o render SEM a trava da placa (auditoria 11/12: dentro dela, a outra produção que precisava da
    placa para terminar a etapa pesada e soltar a memória nunca andava). Alivia a memória parada dos outros programas a
    cada minuto e escreve no registro a cada 5 min. Passou de ESPERA_RENDER_MAX_S (contado de `desde`): para com o
    pedido claro de fechar programas e retomar, em vez de segurar a produção por horas. Abaixo da RAM recomendada
    (ram_baixa) a memória nunca sobra: espera pouco e grava com a ressalva de que o PC pode ficar lento."""
    import psutil
    from .util import (ESPERA_RENDER_MAX_S, ESPERA_RENDER_S, RAM_POR_SCRIPT, ErroGPU, aliviar_ram, log,
                       maiores_programas, ram_a_liberar, ram_curta)
    precisa, pouca = RAM_POR_SCRIPT["render_gpu.py"], ram_baixa.pouca()
    if time.time() - desde < 1:  # uma linha por espera, não uma por volta
        log(f"  RAM no limite: o render solta a placa e espera a memória baixar (até "
            f"{(ram_baixa.ESPERA_S if pouca else ESPERA_RENDER_MAX_S) // 60} min); feche outros programas e abas do navegador se puder")
    avisos = int((time.time() - desde) // ESPERA_RENDER_S)
    boas = 0
    while boas < 3:  # 3 leituras seguidas com folga (~10 s): a memória que oscila no limite não vira roda de pega-e-solta
        if not ram_curta(precisa):
            boas += 1
            if boas < 3:
                time.sleep(5)
            continue
        boas = 0
        esperou = time.time() - desde
        if pouca and esperou >= ram_baixa.ESPERA_S:
            log(ram_baixa.aviso())  # a ressalva: grava, e o PC pode ficar lento ou travar enquanto grava
            RESSALVA.ok = True
            return
        if esperou >= ESPERA_RENDER_MAX_S:
            quem = maiores_programas()
            raise ErroGPU(f"Memória RAM no limite: o render esperou {ESPERA_RENDER_MAX_S // 60} min e não abriu para não "
                          f"travar o PC (faltam liberar uns {f'{max(0.1, ram_a_liberar(precisa)):.1f}'.replace('.', ',')} GB). Feche outros programas e as abas "
                          "do navegador que não estiver usando e retome o projeto" + (f" (quem mais ocupa: {quem})." if quem else "."))
        if esperou >= (avisos + 1) * ESPERA_RENDER_S:
            avisos += 1
            quem = maiores_programas()
            log(f"  RAM no limite: o render espera a memória há {esperou / 60:.0f} min; livre "
                f"{psutil.virtual_memory().available / 2**30:.1f} GB, precisa {precisa:.1f} GB"
                + (f"; quem mais ocupa: {quem}" if quem else "") + ". Feche programas se puder")
        time.sleep(5)
        if int(time.time() - desde) % 60 < 5:  # os programas de fora voltam a crescer: alivia de novo a cada minuto
            aliviar_ram()
