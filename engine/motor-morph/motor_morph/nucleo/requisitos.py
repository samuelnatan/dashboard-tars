# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Requisitos mínimos do MOTOR MORPH e o estado da placa de vídeo desta instalação.

O instalador nunca para por causa da placa: ele grava `placa_compativel` (true/false) e `placa_aviso` (o motivo) no config.json.
Placa fora do mínimo = o instalador liga o modo PC fraco (`modo_pc_fraco`, 11/12/2026): o vídeo grava no chip de vídeo do
PC e no processador, sempre limitado (motor_morph/nucleo/pc_fraco.py), bem mais devagar. Sem o modo (instalação de antes dele),
só o estúdio: abre, avisa na tela e NÃO grava vídeo. Instalação antiga (sem a chave) conta como placa boa. Este é o único
lugar onde o texto dos requisitos está escrito no programa.
"""
from __future__ import annotations

REQUISITOS = ("Windows 10 ou 11 de 64 bits; placa de vídeo AMD Radeon RX 7000 ou 9000, ou NVIDIA GeForce GTX 1050 Ti com 4 GB ou melhor "
              "(na NVIDIA, driver 551.76 ou mais novo); 16 GB de memória RAM (com menos de 13 GB grava devagar e o PC pode travar); 25 GB livres no disco.")
PC_FRACO = ("Seu PC não atende aos requisitos mínimos, e o MOTOR MORPH ligou o modo PC fraco: grava o vídeo sem a placa, no chip "
            "de vídeo do PC e no processador (sempre limitado a 2 núcleos, para o PC não travar), com a mesma qualidade e bem "
            "mais devagar: um vídeo de 10 minutos leva de 1 a 3 horas. Opte pela voz grátis do Google (Gemini): crie a chave em "
            "aistudio.google.com/apikey, cole em Conexões e escolha a voz do Gemini na etapa Voz; a mesma chave faz os tempos "
            "da legenda. No plano grátis, o Google usa o texto e o áudio enviados. A voz local e o juiz de imagens precisam da "
            "placa e ficam de fora.")
SO_NA_PLACA = ("Isto só roda na placa de vídeo, e este PC está no modo PC fraco. A voz local também precisa da placa: escolha "
               "a voz grátis do Google (Gemini) ou outra voz por chave na etapa Voz, ou use um áudio seu.")


def placa_ok() -> bool:
    from .config import cfg
    return cfg().get("placa_compativel", True) is not False


def aviso_placa() -> str:
    """Frase para leigo: o motivo gravado pelo instalador, os requisitos e o que o MOTOR MORPH faz (e não faz) nesta máquina."""
    from .config import cfg
    from .pc_fraco import ligado
    motivo = str(cfg().get("placa_aviso") or "").strip()
    inicio = f"Esta placa de vídeo está fora do mínimo do MOTOR MORPH. {motivo} " if motivo else "Esta placa de vídeo está fora do mínimo do MOTOR MORPH. "
    if ligado():
        return inicio + PC_FRACO
    return (inicio + f"O que o MOTOR MORPH pede: {REQUISITOS} "
            "Aqui o estúdio abre e você escreve roteiros, mas o vídeo não sai. Para gravar mesmo assim, devagar, no processador: "
            "rode o instalador de novo, que ele liga o modo PC fraco. Depois de trocar a placa ou atualizar o driver, rode o "
            "instalador de novo para instalar o resto.")


def exigir_placa_ok(so_placa: bool = False) -> None:
    """A etapa da placa pode rodar? No modo PC fraco, sim (no processador), menos o que só existe na placa (so_placa)."""
    from .pc_fraco import ligado
    from .util import ErroGPU
    if placa_ok():
        return
    if not ligado():
        raise ErroGPU("PLACA_FORA_DO_MINIMO: " + aviso_placa())
    if so_placa:
        raise ErroGPU("PC_FRACO_SO_NA_PLACA: " + SO_NA_PLACA)
