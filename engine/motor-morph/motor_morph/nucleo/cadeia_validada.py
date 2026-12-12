# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Ordem automática das IAs de texto (sistema anti-burro).

A primeira IA da função (a escolha da tela ou a exceção do projeto) continua na frente, a menos que tenha falhado nas
últimas 24 h; entre as reservas, a que já respondeu neste PC vem antes da nunca tentada, e a que falhou vai para o fim.
A IA extra (GPT, Gemini, OpenCode) que ainda não respondeu neste PC tem prazo curto quando há reserva de outro programa:
um GPT travado não segura mais a Direção por 15 minutos, e o GPT sem login sai da frente depois da primeira recusa.
A memória é o registro das chamadas que o rodapé já usa (llm.ARQ_LOGIN, cache/ia_login.json):
{"Codex": {"ok": hora, "sem_login": hora, "falhou": hora}}; os modelos do Claude contam juntos (o login é um só).
"""
from __future__ import annotations

import sys
import time

FALHA_VALE_S = 24 * 3600   # a falha conta por um dia; depois a IA volta a ser tentada na ordem escolhida
PRAZO_SEM_PROVA = 300      # segundos (ou 1/3 do prazo da etapa, se maior) para a IA extra que ainda não respondeu aqui


def _registro() -> dict:
    """O registro das chamadas, com os modelos do Claude somados numa chave só ("Claude"). Ilegível = sem notícia."""
    from . import llm
    from .util import ler_json
    if "unittest" in sys.modules and llm.ARQ_LOGIN == llm._ARQ_LOGIN_DE_VERDADE:
        return {}  # teste com IA falsa não lê o registro de verdade deste PC
    try:
        reg = ler_json(llm.ARQ_LOGIN, {})
    except (OSError, ValueError):
        return {}  # registro quebrado nunca derruba uma pergunta
    junto: dict = {}
    for ia, v in (reg.items() if isinstance(reg, dict) else ()):
        if not isinstance(v, dict):
            continue
        d = junto.setdefault("Claude" if str(ia).startswith("Claude ") else ia, {})
        for campo, t in v.items():
            if isinstance(t, (int, float)):
                d[campo] = max(d.get(campo) or 0, t)
    return junto


def _chave(m: str) -> str:
    from . import llm
    return "Claude" if llm.programa(m) == "claude" else llm.nome_ia(m)


def estado(m: str, reg: dict | None = None, agora: float | None = None) -> str:
    """"ok" (a última notícia é uma resposta), "falhou" (falha nas últimas 24 h) ou "nunca"."""
    v = (_registro() if reg is None else reg).get(_chave(m)) or {}
    ok, falha = v.get("ok") or 0, max(v.get("sem_login") or 0, v.get("falhou") or 0)
    if falha > ok and (agora or time.time()) - falha < FALHA_VALE_S:
        return "falhou"
    return "ok" if ok else "nunca"


def ordenar(cadeia: list[str], manter_primeira: bool = True) -> list[str]:
    """A primeira na frente se não falhou (escolha da pessoa); depois as que responderam, as nunca tentadas e, no fim, as
    que falharam. No automático (manter_primeira=False) quem já respondeu neste PC vai primeiro, mesmo atrás na lista."""
    reg, agora = _registro(), time.time()
    st = {m: estado(m, reg, agora) for m in cadeia}
    frente = cadeia[:1] if manter_primeira and cadeia and st[cadeia[0]] != "falhou" else []
    return frente + [m for grupo in ("ok", "nunca", "falhou") for m in cadeia if st[m] == grupo and m not in frente]


def automatico(area: str, projeto=None) -> bool:
    """Modo Automático (padrão do estúdio): vale quando ninguém escolheu a IA desta função: preset
    "pre_selecionado" ou sem preset e sem lista da função. Escolha da pessoa (personalizado, ia_<função>, chave antiga) e
    exceção do projeto continuam mandando. O motion nunca é automático: o Claude forte é a base recomendada (11/12)."""
    from . import llm
    if area == "motion":
        return False
    c, antiga = llm.cfg(), llm.ANTIGAS.get(area)
    proj = (projeto.entrada.get("modelos") or {}) if projeto is not None else {}
    if proj.get(area) or (antiga and proj.get(antiga)):
        return False
    preset = c.get("ia_preset") or ""
    return preset == "pre_selecionado" or (not preset and not c.get(f"ia_{area}") and not (antiga and c.get(f"modelo_{antiga}")))


def cadeia(area: str, projeto=None) -> list[str]:
    """A cadeia da função na ordem de uso: validada primeiro; a escolha da pessoa na frente, salvo no automático.
    A reserva que nem está instalada sai: quem só tem o Claude não ganha um GPT de mentira (perderia a segunda tentativa
    do Claude e a quarentena da IA lenta passaria a vez para ninguém). A escolha da pessoa fica, para o erro dizer o que falta."""
    from . import llm
    auto = automatico(area, projeto)
    ordem = ordenar(llm.cadeia_da_area(area, projeto), manter_primeira=not auto)
    fixa = [] if auto else ordem[:1]
    return (fixa + [m for m in ordem if m not in fixa and instalada(m)]) or ordem[:1]


def serve(m: str) -> bool:
    """Instalada e sem falha nas últimas 24 h: só assim uma IA fixa de etapa (o Opus do revisor visual) fica na frente.
    Sem isso o PC sem o Claude (ou com o Claude sem login) perdia a revisão das imagens, que não tem reserva (11/12)."""
    return instalada(m) and estado(m) != "falhou"


ACHAR = {"claude": "_exe", "codex": "_codex_exe", "antigravity": "_antigravity_exe", "opencode": "_opencode_exe"}


def instalada(m: str) -> bool:
    """O programa da IA está neste PC? Só procura o arquivo, nunca chama a IA. API e IA guia: quem chama confere."""
    if "unittest" in sys.modules:
        return True  # teste com IA falsa: o programa "existe" (o teste do filtro troca esta função; procurar tem teste próprio)
    return procurar(m)


def procurar(m: str) -> bool:
    """Procura o programa da IA de verdade, também nos testes (o preparo mostra o que falta instalar)."""
    from . import llm
    prog = llm.programa(m)
    try:
        if prog == "agente":  # a IA guia não tem arquivo: vale se está conectada pelo MCP (só lê o estado)
            from . import ia_guia
            return bool(ia_guia.estado()["conectada"])
        achar = ACHAR.get(prog)
        return not achar or bool(getattr(llm, achar)())
    except Exception:  # noqa: BLE001  ausente ou instalado com defeito: como reserva não serve
        return False


def prazo(m: str, reservas: list[str], timeout: int) -> int:
    """Prazo curto só para a IA extra que ainda não respondeu neste PC e tem reserva de outro programa. O Claude é a IA
    padrão e faz as etapas longas (pesquisa na web): o prazo dele não muda."""
    from . import llm
    prog = llm.programa(m)
    outras = [r for r in reservas if llm.programa(r) not in (prog, "agente")]  # a IA guia pode nem estar conectada
    if prog != "claude" and outras and estado(m) != "ok":
        return min(timeout, max(PRAZO_SEM_PROVA, timeout // 3))
    return timeout


def anotar(m: str, e: Exception, forcar: bool = False) -> None:
    """A falha entra no registro, sem nunca trocar o erro da IA por um erro do arquivo. Login recusado conta sempre;
    cota que acabou volta sozinha e não conta; o resto (sem resposta, não instalada, erro) só conta para a IA que ainda
    não respondeu neste PC, ou no teste da tela (forcar): um estouro isolado não manda o Claude para o fim da fila."""
    from . import llm
    try:
        ia = llm.nome_ia(m)
        if llm._LOGIN_VENCEU.search(str(e)):
            llm.marcar_login(ia, False)
        elif not isinstance(e, llm.ErroCota) and (forcar or estado(m) != "ok"):
            llm.marcar_login(ia, False, "falhou")
    except Exception:  # noqa: BLE001  anotação é aviso: a pergunta segue com o erro de verdade
        pass


def testado(m: str, pergunta):
    """Roda o teste da tela (Testar, Validar todas) e guarda o resultado: a ordem automática aprende com ele."""
    from . import llm
    try:
        r = pergunta()
    except Exception as e:
        anotar(m, e, forcar=True)
        raise
    llm.marcar_login(llm.nome_ia(m), True)
    return r
