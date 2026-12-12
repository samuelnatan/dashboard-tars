# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Perfil da máquina: mede RAM, processador, placa de vídeo e disco e recomenda os valores do config.json para ela.

Os números fixos do MOTOR MORPH foram medidos no PC de referência (32 GB de RAM, 6 núcleos, AMD RX 7600 8 GB); aqui eles
viram regra para outra máquina. Só lê o sistema (nada vai para a placa). Guia: instalador/GUIA-DA-IA.md.

Uso: python -m motor_morph.nucleo.perfil_maquina   (mostra a medida e a recomendação; não grava nada)
"""
from __future__ import annotations

import math
import re
import shutil
import time

from .util import RAIZ, RAM_FOLGA_GB, RAM_POR_SCRIPT

REFERENCIA = {"ram_gb": 32, "fisicos": 6, "vram_mb": 8192}  # o PC onde os prazos e limites foram medidos
RESERVA_GB = 3      # livre para o Windows não travar. shortcut: estimativa, só o PC de 32 GB foi medido; medir num de 16 GB
TETO_PCT = 80       # medido no PC de 32 GB: acima de ~25 GB em uso ele trava
SISTEMA_GB = 4      # Windows + servidor do MOTOR MORPH abertos, sem navegador
NAVEGADOR_GB = 3.5  # o que um navegador aberto costuma somar ao SISTEMA_GB (16 GB com navegador: 7-8 GB em uso)
RENDER_GB = RAM_POR_SCRIPT["render_gpu.py"] + RAM_FOLGA_GB  # a etapa que mais pede RAM de uma vez
WHISPER_PEQUENO = "openai/whisper-small"  # cabe numa placa de 4 GB (~1,2 GB livres bastam)


def piso_de_memoria(repo: str) -> int:
    """Memória livre da placa (bytes) que o Whisper pedido precisa; gpu/whisper_gpu.py tem uma cópia, mudam juntas."""
    pequeno = any(p in repo.lower() for p in ("small", "base", "tiny"))
    return int(1.2 * 2**30) if pequeno else 3 * 2**30


def _nome_do_processador() -> str | None:
    """O nome do processador no registro do Windows; None se não der para ler."""
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0", 0,
                            winreg.KEY_READ | winreg.KEY_WOW64_64KEY) as k:
            return str(winreg.QueryValueEx(k, "ProcessorNameString")[0]).strip() or None
    except (ImportError, OSError):
        return None


def medir() -> dict:
    """RAM, processador (nome e núcleos), placa (fabricante, nome, VRAM total) e disco (livre e total) da pasta dos dados."""
    import psutil
    from . import util
    nomes = util._placas_windows()
    fab = util.escolher_placa(nomes)
    cand = [n for n in nomes if re.search("nvidia" if fab == "nvidia" else "amd|radeon", n, re.I)] if fab else []
    util.vram_livre_mb()  # lê o total pelo registro do driver (o Win32_VideoController para em 4 GB)
    disco = shutil.disk_usage(RAIZ)
    return {"ram_gb": round(psutil.virtual_memory().total / 2**30, 1),
            "processador_nome": _nome_do_processador(),
            "fisicos": psutil.cpu_count(logical=False), "logicos": psutil.cpu_count(),
            "placa_fabricante": fab, "placa_nome": next((n for n in cand if re.search(r"RX|RTX|GTX", n)), cand[0] if cand else None),
            "placas_windows": list(nomes),
            "vram_mb": round(util._VRAM_TOTAL[0]) if util._VRAM_TOTAL else None,
            "disco_livre_gb": round(disco.free / 2**30, 1), "disco_total_gb": round(disco.total / 2**30, 1)}


def recomendar(medida: dict) -> dict:
    """{'valores': chaves do config.json, 'fator_prazo', 'porque': texto curto por item, 'avisos'}."""
    ram = float(medida["ram_gb"])
    pct = min(TETO_PCT, math.floor((ram - RESERVA_GB) / ram * 100))
    limite = ram * pct / 100
    sobra = limite - SISTEMA_GB - RENDER_GB  # o que fica para o resto depois do Windows e de um render
    avisos, porque, valores = [], {}, {}
    if sobra < 0:  # 11/12: abaixo do recomendado o render grava com ressalva e o teto vira a memória inteira (ram_baixa.py)
        valores["limite_ram_pct"] = None
        porque["limite_ram_pct"] = (f"{ram:g} GB ficam abaixo do recomendado: o Windows ({SISTEMA_GB} GB) e um render ({RENDER_GB:g} GB) "
                                    f"passam do limite seguro de {limite:.1f} GB; o teto do MOTOR MORPH vira a memória inteira")
        avisos.append(f"Memória RAM abaixo do recomendado ({ram:g} GB): o recomendado é 16 GB ou mais (a partir de 13 GB grava sem "
                      "aperto). Com menos, o MOTOR MORPH grava mesmo assim, mas a gravação fica lenta e o PC pode travar enquanto grava.")
    else:
        valores["limite_ram_pct"] = pct
        porque["limite_ram_pct"] = (f"total {ram:g} GB menos {RESERVA_GB} GB livres para o Windows, no máximo {TETO_PCT}% "
                                    f"(o PC de 32 GB trava acima disso): {limite:.1f} GB")
        if sobra < NAVEGADOR_GB:
            avisos.append(f"Com {ram:g} GB, feche o navegador e outros programas enquanto o vídeo grava: sobram só "
                          f"{sobra:.1f} GB além do Windows e do render.")
    # prazo: a máquina mais fraca entre placa (memória dela) e processador (núcleos de verdade), nunca menos que 1
    vram = medida.get("vram_mb") or 0
    f_placa = min(3.0, REFERENCIA["vram_mb"] / vram) if vram else 3.0
    f_cpu = min(2.0, REFERENCIA["fisicos"] / medida["fisicos"]) if medida.get("fisicos") else 2.0
    fator = round(max(1.0, f_placa, f_cpu), 1)
    porque["fator_prazo"] = (f"placa {vram or '?'} MB contra {REFERENCIA['vram_mb']} MB (x{max(1.0, f_placa):.1f}, até x3) e "
                             f"{medida.get('fisicos') or '?'} núcleos contra {REFERENCIA['fisicos']} (x{max(1.0, f_cpu):.1f}, até x2): "
                             "vale o mais lento")
    if not medida.get("placa_fabricante"):
        avisos.append("Nenhuma placa AMD Radeon ou NVIDIA: só o modo PC fraco grava, no processador e bem mais devagar.")
    elif vram and vram < 3900:  # piso do produto: placa de 4 GB (GTX 1050 Ti)
        avisos.append(f"Placa com {vram / 1024:.1f} GB: abaixo do mínimo de 4 GB. Voz, legenda e gravação não cabem; nesta máquina o MOTOR MORPH instala no modo PC fraco, que grava bem mais devagar.")
    elif vram and vram < 6000:
        avisos.append("Placa com menos de 6 GB: o Whisper pequeno entra no lugar do grande (cabe junto do resto).")
        valores["whisper_modelo"] = WHISPER_PEQUENO
        porque["whisper_modelo"] = (f"placa de {vram} MB: o Whisper grande pede 3 GB livres e não cabe junto do resto; "
                                    f"o pequeno roda com ~{piso_de_memoria(WHISPER_PEQUENO) // 2**20} MB")
    elif vram and vram < 7680:
        avisos.append("Placa com menos de 8 GB: use o Whisper small e vídeos curtos.")
    if medida.get("disco_livre_gb") is not None and medida["disco_livre_gb"] < 25:
        avisos.append(f"Só {medida['disco_livre_gb']:g} GB livres no disco: a instalação pede uns 25 GB, mais o espaço dos vídeos.")
    from .requisitos import aviso_placa, placa_ok
    if not placa_ok():  # o instalador marcou a placa como fora do mínimo: o aviso vem antes de tudo
        avisos.insert(0, aviso_placa())
    return {"valores": valores, "fator_prazo": fator, "porque": porque, "avisos": avisos}


def aplicar(recomendado: dict) -> dict:
    """Grava no config.json só o que muda e é editável pela tela (config_tela.salvar); devolve antes → depois.
    O que muda mas a tela não grava volta em 'nao_editavel', sem gravar."""
    from .config import cfg
    from .config_tela import CONFIG_EDITAVEL, salvar
    atual = cfg()
    muda = {k: v for k, v in recomendado["valores"].items() if v is not None and atual.get(k) != v}
    editavel = {k: v for k, v in muda.items() if k in CONFIG_EDITAVEL}
    if editavel:
        salvar(editavel)
    return {"mudou": {k: [atual.get(k), v] for k, v in editavel.items()},
            "nao_editavel": {k: [atual.get(k), v] for k, v in muda.items() if k not in editavel}}


CHAVE_DATA = "perfil_maquina_em"  # quando o "Pegar leve neste PC" foi aplicado (a tela Ajustes mostra)


def pegar_leve() -> dict:
    """O botão "Pegar leve neste PC" (tela Ajustes e "Deixar tudo pronto para mim" do Início): mede, recomenda, grava só o
    que muda e é editável, e guarda a data. Devolve o que aplicar() devolve (mudou, nao_editavel)."""
    from .config_tela import CONFIG_EDITAVEL, salvar
    feito = aplicar(recomendar(medir()))
    if CHAVE_DATA in CONFIG_EDITAVEL:  # a data vai pelo mesmo caminho de aplicar(), que só grava chave editável pela tela
        salvar({CHAVE_DATA: time.strftime("%d/%m/%Y %H:%M")})
    return feito


if __name__ == "__main__":
    m = medir()
    r = recomendar(m)
    print("Medida:")
    for k, v in m.items():
        print(f"  {k}: {v}")
    print("Recomendação (nada foi gravado):")
    for k, v in r["valores"].items():
        print(f"  {k} = {v}  ({r['porque'][k]})")
    print(f"  fator_prazo = {r['fator_prazo']}  ({r['porque']['fator_prazo']})")
    for a in r["avisos"]:
        print(f"  AVISO: {a}")
