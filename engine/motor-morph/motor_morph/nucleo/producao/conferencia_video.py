# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Conferência de quadros que mede de novo antes de reprovar.

A medição decodifica o arquivo na placa (`info_video`). Com outra tarefa do mesmo vídeo rodando na mesma hora (a mídia
do bloco seguinte anda junto da gravação do anterior), a decodificação pode acabar cedo sem acusar erro: em 03/12 uma
cena boa de 179 quadros foi contada como 23 e derrubou a produção; no bloco seguinte, 5 de 16 cenas boas vieram curtas
na primeira medição. Arquivo com defeito de verdade continua reprovado: faltam quadros no próprio arquivo.

Sem TravaGPU de propósito: ela não é reentrante, não segura o juiz e a conferência de mídia que rodam junto no mesmo
processo e poderia esperar a narração inteira do bloco seguinte.
"""
from __future__ import annotations

import re
import time
from pathlib import Path

from ..util import ffmpeg_curto, ffmpeg_exe, info_video, log, prazo_video

PAUSAS_S = (3, 10)  # espera antes da 2ª e da 3ª medição: uma chamada do juiz ou da conferência de mídia na placa dura segundos
_ERRO = re.compile(r"(?i)error|fail|invalid|surface|removed|missing")


def _ler_ate_o_fim(caminho: Path, na_placa: bool) -> tuple[int, str]:
    """Quadros que o FFmpeg contou e as linhas de erro dele. `na_placa`: decodifica na placa (como o `info_video`).
    Sem `na_placa`: só lê o arquivo e conta os quadros gravados, sem decodificar (leitura de arquivo, nada pesado)."""
    modo = ["-hwaccel", "d3d11va", "-hwaccel_output_format", "d3d11"] if na_placa else []
    p = ffmpeg_curto([ffmpeg_exe(), "-hide_banner", *modo, "-i", str(caminho), "-map", "0:v:0",
                      *([] if na_placa else ["-c", "copy"]), "-f", "null", "-"], prazo=prazo_video(caminho))
    err = p.stderr.decode("utf-8", "replace")
    contados = re.findall(r"frame=\s*(\d+)", err)
    erros = "; ".join(dict.fromkeys(ln.strip()[:160] for ln in err.splitlines() if _ERRO.search(ln)))
    return (int(contados[-1]) if contados and p.returncode == 0 else 0), erros[:600]


def medir(caminho: Path, quadros: int, avisar=None) -> dict:
    """O `info_video` do arquivo; se a decodificação falhar ou a contagem não bater com `quadros`, espera e mede de novo
    (até 3 medições). Se a placa continuar contando a menos sem acusar erro, vale a contagem dos quadros gravados no
    arquivo, com aviso (`avisar(codigo, mensagem)`). Devolve a medição final: quem chama decide se reprova."""
    nome = Path(caminho).name

    def fim(i):
        if i.get("sem_decodificar") and avisar:  # revisão da auditoria 11/12: a reserva que só copia não passa calada
            avisar("CONFERENCIA_SEM_DECODIFICAR", f"{nome}: o decodificador da placa não respondeu; o arquivo foi conferido "
                   "sem decodificar (os quadros gravados batem, mas a imagem não foi lida). Assista antes de postar.")
        return i
    info = info_video(caminho)
    for pausa in PAUSAS_S:
        if info["ok"] and info["quadros"] == quadros:
            return fim(info)
        log(f"  conferência de {nome}: a placa contou {info['quadros']} de {quadros} quadros"
            f"{'' if info['ok'] else ' e a decodificação falhou'}; medindo de novo em {pausa} s")
        time.sleep(pausa)
        info = info_video(caminho)
    if not info["ok"] or info["quadros"] == quadros:
        return fim(info)
    contou, erros = _ler_ate_o_fim(caminho, na_placa=True)  # 4ª medição, agora guardando o que a placa disse
    log(f"  conferência de {nome}: a placa contou {contou} de {quadros} quadros; o que ela disse: {erros or 'nenhuma linha de erro'}")
    if contou != quadros:
        if _ler_ate_o_fim(caminho, na_placa=False)[0] != quadros:
            return info  # faltam quadros no próprio arquivo: defeito de verdade
        if avisar:
            avisar("CONFERENCIA_PELA_CONTAGEM", f"{nome}: a placa contou {contou} de {quadros} quadros depois de "
                   f"{len(PAUSAS_S) + 2} medições, mas o arquivo tem os {quadros} gravados. A conferência valeu pela contagem "
                   "do arquivo, sem decodificar.")
    return fim({**info, "quadros": quadros})
