# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Conferência antes de produzir (achados 2.7, 2.8, 2.9 e 1.3 do teste da Beta 2, 22/11): o que vai faltar no vídeo,
uma linha por item. Aparece na pergunta "Produzir?" da tela (P.navegador em motor_morph/web/estudio/app.js, pelo campo
antes_de_produzir do projeto) e no ver_projeto da IA guia. Só lê arquivos e o config: sem rede, sem IA, sem placa.
"Tema com pouco material livre" fica de fora: medir pede buscar nos bancos, e rodadas seguidas bloqueiam os bancos."""
from __future__ import annotations

from pathlib import Path

from ..config import cfg


def guias_faltando() -> list[str]:
    """Guias da direção, do juiz e do plano de motion que não estão nem no pacote (guias/) nem na pasta de fora."""
    from . import direcao, ritmo
    from .. import midia
    faltam = [nome for _f, nome, arq, _q in direcao.GUIAS.values() if not Path(arq).is_file()]
    faltam += [f"juiz de mídia ({g})" for g, arq in midia.julgamento.GUIAS_JUIZ.items() if not Path(arq).is_file()]
    return faltam + [ritmo.GUIAS[i][1] for i in ritmo.GUIAS if not ritmo.arquivo_guia(i).is_file()]


def sem_musica(entrada: dict) -> Path | None:
    """A pasta de músicas sem nenhuma faixa; None se há trilha ou se a música está desligada no projeto."""
    from .montagem import EXT_MUSICA, pasta_musicas
    if (entrada.get("musica_cfg") or {}).get("ligada") is False:
        return None
    c = Path(entrada.get("musica") or pasta_musicas())
    if c.is_file() or (c.is_dir() and any(f.suffix.lower() in EXT_MUSICA for f in c.rglob("*"))):
        return None
    return c


def sem_login_nas_imagens() -> bool:
    """No automático, o ChatGPT do navegador do MOTOR MORPH sem login: fora os poucos planos importantes que vão à extensão,
    as imagens geradas caem no Pollinations (sem o gerador local, desde 04/12, é a maioria, mesmo com a extensão aberta).
    shortcut: 'sem login' = perfil do navegador nunca aberto ou marca de falha das últimas horas; login nunca testado
    num perfil já aberto só aparece depois da 1ª produção (testar de verdade abriria o navegador)."""
    from .. import midia
    if (cfg().get("imagem_ia") or "auto") != "auto":
        return False
    return "chatgpt" in midia.geracao.sem_login_recente() or not (midia.geracao.NAVEGADOR_IA / "perfil").exists()


SEM_IA = "Nenhuma IA de texto pronta"  # a tela procura este começo para pôr o botão que leva à tela Início (Projeto.jsx, PdJanelas.jsx)


def sem_ia_texto() -> list[str]:
    """O aviso do topo quando nenhuma IA de texto respondeu neste PC (preparo.checar nunca chama IA). Só aviso: o servidor
    não recusa a produção, porque quem usa só Antigravity ou OpenCode não pode ficar trancado."""
    from .. import preparo
    try:
        c = preparo.checar()
    except Exception:  # noqa: BLE001  o aviso nunca derruba a leitura do projeto
        return []
    ia = next((i for i in c["itens"] if i.get("id") != "placa"), None)  # o item da placa (se houver) vem antes e tem aviso próprio
    if ia is None or ia.get("estado") == "ok":
        return []
    return [f"{SEM_IA}. {ia['msg']} Na tela Início, a faixa do topo leva você até ela passo a passo."]


def sem_placa() -> list[str]:
    """Placa fora do mínimo: sem o modo PC fraco o vídeo não grava (a produção falha clara na hora); com ele, grava devagar
    no processador. Nos dois casos só aviso, como os outros."""
    from ..requisitos import aviso_placa, placa_ok
    return [] if placa_ok() else [aviso_placa()]


def avisos_do_projeto(entrada: dict, memoria: bool = True) -> list[str]:
    return sem_placa() + sem_ia_texto() + avisos(entrada, memoria)


def memoria_curta() -> str:
    """Aviso de RAM (auditoria 11/12): a gravação pede uns 5,5 GB livres e espera no máximo 45 min por eles; num PC de
    16 GB o navegador aberto já tira esse espaço. Vazio se a memória dá folga."""
    import psutil
    from .. import ram_baixa
    from ..config import cfg
    from ..util import ESPERA_RENDER_MAX_S, RAM_FOLGA_GB, RAM_POR_SCRIPT, ram_a_liberar
    vm, precisa = psutil.virtual_memory(), RAM_POR_SCRIPT["render_gpu.py"]
    total, uso = vm.total / 2**30, (vm.total - vm.available) / 2**30
    virgula = lambda x: f"{x:.1f}".replace(".", ",")  # o aviso vai para a tela: vírgula decimal
    # a conta do ram_curta, dita como ele confere no Gerenciador de Tarefas: além dos GB livres, a folga do PC
    porque = (f"a gravação precisa de uns {virgula(precisa + RAM_FOLGA_GB)} GB e o MOTOR MORPH deixa "
              f"{100 - int(cfg().get('limite_ram_pct', 80))}% da memória de folga para o PC não travar")
    if ram_baixa.pouca():  # abaixo do recomendado a gravação não espera 45 min: espera pouco e grava com a ressalva
        return (f"Com {total:.0f} GB de RAM (abaixo do recomendado), a gravação espera uns {ram_baixa.ESPERA_S // 60} min pela "
                "memória e grava assim mesmo: o PC pode ficar lento ou travar enquanto grava. Feche os outros programas e as "
                "abas do navegador que não estiver usando.")
    if (falta := ram_a_liberar(precisa)) > 0:
        return (f"Memória RAM cheia agora ({virgula(uso)} de {total:.0f} GB em uso): feche programas ou abas do navegador "
                f"que somem uns {virgula(max(0.1, falta))} GB ({porque}). Se não houver espaço, a gravação espera até "
                f"{ESPERA_RENDER_MAX_S // 60} min e para pedindo isso.")
    if total < 24:
        return (f"Com {total:.0f} GB de RAM, feche os outros programas e as abas do navegador que não estiver usando "
                f"enquanto o vídeo grava: {porque}.")
    return ""


def avisos(entrada: dict, memoria: bool = True) -> list[str]:
    out = []
    faltam = [] if entrada.get("animado") else guias_faltando()  # o vídeo animado não passa pela direção
    if faltam:
        out.append(f"{len(faltam)} guia(s) da direção não estão nesta instalação ({', '.join(faltam[:3])}"
                   f"{'…' if len(faltam) > 3 else ''}): a direção roda sem eles e o vídeo sai com menos motion. "
                   "Reinstale o MOTOR MORPH para trazer a pasta guias.")
    ram = memoria_curta() if memoria else ""
    if ram:
        out.append(ram)
    if entrada.get("modo") in ("cortes", "recorte"):  # o vídeo é o seu: sem música da biblioteca nem busca de material
        return out
    pasta = sem_musica(entrada)
    if pasta:
        from .montagem import clima_da_busca
        if clima_da_busca(entrada, pasta):  # a produção baixa a faixa (a fonte e a licença estão em musica_online.py)
            out.append("Sem músicas na biblioteca ainda: na produção o MOTOR MORPH baixa uma faixa livre (Kevin MacLeod, licença CC BY 4.0) "
                       "e põe o crédito em saida/creditos.txt. Precisa de internet; sem rede o vídeo sai só com a voz.")
        else:
            out.append(f"Sem música de fundo: o vídeo sai sem trilha. Ponha músicas em {pasta}\\<clima>, "
                       "com o crédito de cada faixa no creditos.json.")
    if entrada.get("animado"):  # vídeo 100% animado: não busca vídeo nem gera imagem
        return out
    if (entrada.get("busca") or {}).get("origem") != "gerada":
        faltam_ch = [n for n, k in (("Pexels", "pexels_chave"), ("Pixabay", "pixabay_chave")) if not cfg().get(k)]
        if faltam_ch:
            out.append(f"Sem a chave grátis do {' e do '.join(faltam_ch)}, a busca de vídeo real fica fraca e o vídeo sai "
                       "com muita imagem de IA. Pegue a chave em Conexões.")
    from ..midia.geracao import extensao_parada
    if (parada := extensao_parada()) and (cfg().get("imagem_ia") or "auto") in ("auto", "externo"):  # só se via no fim, no mapa
        out.append(f"A extensão do Flow parou ({parada.split(': ', 1)[-1].rstrip('.')}). Sem ela, as cenas de lugar sem foto "
                   "saem no mapa e as imagens geradas vão para o próximo gerador.")
    if sem_login_nas_imagens():
        out.append("ChatGPT sem login no navegador do MOTOR MORPH: as imagens que não vão para a extensão saem do Pollinations "
                   "(mais lento e pior). Entre no ChatGPT em Conexões; é opcional.")
    return out
