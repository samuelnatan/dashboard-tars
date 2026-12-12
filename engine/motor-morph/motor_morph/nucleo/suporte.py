# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Chat de suporte (sistema anti-burro, pacote 4): o MOTOR MORPH olha o próprio PC e explica o
problema em palavras simples.

fatos()     o bloco FATOS que o guia (guias/suporte/agente-suporte.md) espera. Só lê; nunca chama IA e nunca leva chave.
relatorio() os mesmos fatos num texto para colar na comunidade.
sistema()   o guia + as regras de saída do chat.
sem_ia()    a resposta automática para quando nenhuma IA de texto responde (o caso mais comum de quem pede ajuda).
Cada fato é lido à parte: o que falhar vira "não consegui ler" e o resto segue.
"""
from __future__ import annotations

import platform
import re
import shutil
import time

from .caminhos import PROGRAMA

GUIA = PROGRAMA / "guias" / "suporte" / "agente-suporte.md"
NAO_LEU = "não consegui ler"
SEM_IA = "resposta automática, sem IA"
ESTADO_IA = {"ok": "responde neste PC", "nunca": "instalada, nunca testada", "falhou": "falhou (login, cota ou prazo)",
             "ausente": "não instalada"}
RESERVA = ("Você é a Motor MORPH do suporte. Fale como para uma criança de 5 anos: frases curtas, um passo por vez, "
           "dizendo onde clicar. Use só os FATOS e a conversa; se um dado não veio, diga que não veio.")
SAIDA = ("\n\nFORMATO DA SAÍDA: responda em JSON com \"resposta\" (o texto para a pessoa, no formato do guia, no máximo 2500 "
         "caracteres) e, só se ajudar, \"acoes\" (até 3) do tipo \"tela\" (valor = {telas}) ou do tipo \"conserto\" (valor = "
         "{consertos}; só o que a Conferência do PC aponta). Ação só roda se a pessoa clicar, e o conserto ainda pede que ela "
         "confirme; nunca diga que já fez. Marque retorno=false.")


# última barreira antes da IA e da comunidade: chave de API, token, senha e o nome da pessoa no caminho do Windows
_SEGREDOS = (
    (re.compile(r"\b(sk|rk|pk)-[\w-]{8,}"), "[chave apagada]"),
    (re.compile(r"\bAIza[\w-]{20,}"), "[chave apagada]"),
    (re.compile(r"\b(gh[pousr]_|xox[abp]-)[\w-]{10,}"), "[chave apagada]"),
    (re.compile(r"(?i)\b(bearer)\s+[\w.~+/=-]{8,}"), r"\1 [apagado]"),
    (re.compile(r"(?i)((?:api[_-]?key|apikey|access[_-]?token|token|secret|senha|password|authorization|chave)"
                r"[\"']?\s*[:=]\s*[\"']?)[^\s\"',;&]+"), r"\1[apagado]"),
    (re.compile(r"(?i)([a-z]:\\users\\)[^\\/\s\"']+"), r"\1<usuario>"),
)
_CACHE_S = 60  # a medida da placa abre o PowerShell: uma conversa não mede de novo a cada mensagem
_cache: list = [0.0, ""]


def limpo(texto: str) -> str:
    """Tira do texto o que nunca pode ir para a IA nem para a comunidade."""
    t = str(texto or "")
    for padrao, troca_por in _SEGREDOS:
        t = padrao.sub(troca_por, t)
    return t


def _gb(b) -> str:
    return f"{b / 2**30:.1f}".replace(".", ",") + " GB"


def _versao() -> str:
    try:
        return (PROGRAMA / "VERSAO.txt").read_text(encoding="utf-8").splitlines()[0].strip() or "sem número"
    except (OSError, IndexError):
        return "sem número (pasta sem VERSAO.txt)"


def _pc() -> list[str]:
    from . import perfil_maquina
    m = perfil_maquina.medir()
    placa = m.get("placa_nome") or ", ".join(m.get("placas_windows") or []) or "não achei"
    vram = f"{m['vram_mb'] / 1024:.1f}".replace(".", ",") + " GB" if m.get("vram_mb") else "não informada"
    return [f"Placa de vídeo: {placa}; memória da placa: {vram}; driver: não informado",
            f"Memória do computador (RAM): {str(m.get('ram_gb')).replace('.', ',')} GB",
            f"Processador: {m.get('processador_nome') or 'não informado'}"]


def _disco() -> str:
    return f"Espaço livre no disco da pasta do programa: {_gb(shutil.disk_usage(PROGRAMA).free)}"


def _item_ia(p: dict) -> dict:
    """O item da IA de texto no preparo (o da placa, quando existe, vem antes dele)."""
    itens = p.get("itens") or [{}]
    return next((i for i in itens if i.get("id") == "ia"), itens[0])


def _placa_compativel() -> list[str]:
    from .requisitos import placa_ok
    from .config import cfg
    from .pc_fraco import gravador, ligado
    if placa_ok():
        return ["Placa compatível: sim"]
    if ligado():
        return [f"Placa compatível: não ({cfg().get('placa_aviso') or 'fora dos requisitos mínimos'}); modo PC fraco ligado: "
                f"calcula no processador (2 núcleos) e grava no {gravador()['nome']}"]
    return [f"Placa compatível: não ({cfg().get('placa_aviso') or 'fora dos requisitos mínimos'}); o MOTOR MORPH instalou só o estúdio e não grava vídeo nesta placa"]


def _preparo() -> list[str]:
    from . import preparo
    p = preparo.checar()
    item = _item_ia(p)
    pronta = bool(p.get("pronto")) or item.get("estado") == "ok"
    out = [f"IA de texto no MOTOR MORPH: {'pronta' if pronta else 'NÃO pronta'}; passo que falta: {item.get('passo') or 'nenhum'}",
           f"Situação: {item.get('msg') or ''}"]
    out += [f"IA {i['nome']}: {'instalada' if i['instalada'] else 'não instalada'}, estado {i['estado']} ({ESTADO_IA.get(i['estado'], i['estado'])})"
            for i in item.get("ias") or []]
    if item.get("fora"):
        out.append("O que fica de fora: " + item["fora"])
    return out


def _ias_de_hoje() -> list[str]:
    from . import cadeia_validada, llm
    from .config import cfg
    c = cfg()
    return [f"IA que faz o roteiro hoje: {llm.nome_ia(cadeia_validada.cadeia('escrita')[0])}",
            f"IA que faz a direção hoje: {llm.nome_ia(cadeia_validada.cadeia('direcao')[0])}",
            f"Escolha na tela IA de texto: ia_preset={c.get('ia_preset')}; modelo_llm={c.get('modelo_llm')}"]


def _videos() -> list[str]:
    from .servidor import web
    from .util import sem_chaves
    pastas = sorted((p for p in web.PASTA_PROJETOS.glob("*/projeto.json")), key=lambda a: a.stat().st_mtime, reverse=True)[:3]
    if not pastas:
        return ["Últimos vídeos: nenhum ainda"]
    out = []
    for a in pastas:
        r = web._resumo_seguro(a.parent)
        erro = f"; falhou em {r['falhou_em']}: {sem_chaves(r['erro'])}" if r.get("falhou_em") else ""
        out.append(f"Vídeo \"{r['titulo']}\": {r['estado']}, atualizado em {r['atualizado']}{erro}")
    return out


def _versao_linhas() -> list[str]:
    return [f"Versão do MOTOR MORPH: {_versao()}", f"Windows: {platform.system()} {platform.release()} ({platform.version()})"]


def _conferencia() -> list[str]:
    from . import conserto  # o mesmo que a janela Conserte o MOTOR MORPH mostra (só lê)
    return conserto.texto_para_ia()


def fatos() -> str:
    """O bloco FATOS: curto, legível, sem IA e sem segredo (nada de config.json além de ia_preset e modelo_llm)."""
    if time.time() - _cache[0] < _CACHE_S:
        return _cache[1]
    linhas = ["FATOS (lidos neste computador agora)"]
    for nome, ler in (("versão e Windows", _versao_linhas), ("placa e memória", _pc), ("placa compatível", _placa_compativel), ("disco", lambda: [_disco()]),
                      ("IAs de texto", _preparo), ("IAs de hoje", _ias_de_hoje), ("vídeos", _videos),
                      ("conferência do PC", _conferencia)):
        try:
            linhas += ler()
        except Exception:  # noqa: BLE001  um fato que falha não derruba os outros
            linhas.append(f"{nome[0].upper() + nome[1:]}: {NAO_LEU}")
    _cache[:] = [time.time(), limpo("\n".join(linhas))]
    return _cache[1]


def relatorio() -> str:
    """Os fatos num bloco para colar na comunidade (o guia confere que não há senha nem chave)."""
    return f"RELATÓRIO MOTOR MORPH ({time.strftime('%d/%m/%Y %H:%M')})\n" + fatos().split("\n", 1)[1]


def sistema() -> str:
    from .servidor.rotas_chat import TELAS
    try:
        guia = GUIA.read_text(encoding="utf-8")
    except OSError:
        guia = RESERVA
    from .conserto import CONSERTOS
    return guia + SAIDA.format(telas="|".join(TELAS), consertos="|".join(CONSERTOS))


def sem_ia(texto: str = "", anexo: str = "") -> str:
    """Sem IA que responda: diz isso com honestidade, dá os passos do preparo e o relatório. Nunca finge que pensou."""
    try:
        from . import preparo
        p = preparo.checar()
        item = _item_ia(p)
        passo, msg = item.get("passo"), item.get("msg") or ""
        from .pc_fraco import ligado
        from .requisitos import aviso_placa, placa_ok
        placa_ruim = "" if placa_ok() or ligado() else aviso_placa()  # no modo PC fraco o vídeo sai: a placa não vem primeiro
    except Exception:  # noqa: BLE001
        passo, msg, placa_ruim = None, "", ""
    passos = {
        "instalar": "1. Na tela Início, procure a faixa \"Falta conectar uma IA\" e clique em Resolver.\n"
                    "2. Clique em Instalar o Claude (ou, se prefere o ChatGPT, em Copiar comando e cole numa janela do PowerShell).\n"
                    "3. Quando terminar, clique em Entrar na minha conta.\n4. Depois clique em Testar minha IA.",
        "entrar": "1. Na tela Início, na faixa \"Falta conectar uma IA\", clique em Resolver.\n"
                  "2. Clique em Entrar na minha conta e entre na janela da IA.\n3. Depois clique em Testar minha IA.",
        "testar": "1. Na tela Início, na faixa \"Falta conectar uma IA\", clique em Resolver.\n"
                  "2. Clique em Testar minha IA (gasta um pouquinho da sua cota).",
        "escolher": "1. Abra a tela IA de texto.\n2. Escolha Automático (recomendado).",
    }
    como = passos.get(passo or "", "Não achei um passo certo aqui. Olhe os fatos abaixo e cole o relatório na comunidade.")
    if placa_ruim:  # a placa vem primeiro: sem ela, conectar a IA não faz o vídeo sair
        como = f"Primeiro, a placa de vídeo: {placa_ruim}\n\nDepois, para a IA de texto escrever os roteiros:\n{como}"
    return ("Esta é uma resposta automática, sem IA. Nenhuma IA de texto está respondendo agora, então eu não consegui pensar "
            "sobre a sua mensagem" + (f" nem ler o anexo {anexo}" if anexo else "") + ". Eu só consigo olhar o seu PC.\n\n"
            f"O que falta: {msg or 'não consegui ler o que falta.'}\n\nO que fazer\n{como}\n\n"
            "Se continuar igual, copie o relatório abaixo (ou use o botão Copiar relatório) e cole na comunidade. "
            "Confira o texto antes: ele leva os títulos dos seus últimos vídeos e nunca deve ter senha nem chave.\n\n" + relatorio())
