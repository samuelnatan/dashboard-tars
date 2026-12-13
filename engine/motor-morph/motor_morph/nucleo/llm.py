# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Cérebro: Claude Code CLI em modo não interativo (padrão), com saída JSON validada por schema.

O Claude Code usa a assinatura já logada no `claude` da máquina; o Codex (`codex exec`), a do ChatGPT. Outras IAs
(OpenAI, OpenRouter, modelo local Ollama/LM Studio) entram pela API compatível com OpenAI. Cada função (tela 29) tem
uma lista de IAs: quando a cota da principal acaba, a reserva assume com aviso visível.
Antigravity: linha de comando `agy` ("antigravity", só texto, com o login do PC); continua também como IA guia pelo MCP ("agente").
OpenCode: o motor que vem no OpenCode Desktop (`resources/opencode-cli.exe`, `run --format json`), com a conta e os
modelos já escolhidos nele; a pasta é a de onde roda (cache/opencode) e o modelo vai por `-m` ("opencode:<provedor/modelo>"
ou config "opencode_modelo"). O OpenCode de linha de comando antigo (npm, 1.19) não abre o banco do Desktop: não usar.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import threading
import time
from pathlib import Path

from . import cadeia_validada, roteiro_modelo
from .config import cfg
from .util import PROGRAMA, RAIZ, exe_valido, log, rodar_com_prazo
from .llm_sinais import PADRAO_COTA, trecho_de_cota, motivo_do_prazo, sem_linhas_da_resposta, silencio_maximo_s, motivo  # noqa: F401  moram lá desde 11/12 (teto de linhas)


class ErroLLM(RuntimeError):
    pass


class ErroCota(ErroLLM):
    """Cota ou limite de uso acabou: a reserva da função assume."""


class ErroAusente(ErroLLM):
    """Programa da IA não instalado ou não conectado: vira pendência visível e a reserva assume."""


class ErroTempo(ErroAusente):
    """A IA não respondeu no prazo: a reserva assume na hora (antes eram 3 prazos seguidos, até 45 min por pergunta)."""


_LENTAS: dict[str, list] = {}   # IA -> [prazos estourados seguidos, fora até]
LENTA_VEZES, LENTA_FORA_S = 2, 600  # 2 prazos seguidos: a IA fica 10 min de fora quando há reserva


CLAUDE_SO_DO_APP = ("Só existe o Claude Code que vem dentro do app Claude (desktop): ele não tem login próprio e muda de "
                    "pasta a cada atualização. Instale o Claude Code oficial (no PowerShell: irm https://claude.ai/install.ps1 | iex), "
                    "abra 'claude' uma vez e faça o /login com a sua conta.")


def claude_do_app() -> bool:
    """Nota (c) de um testador: o claude.exe que vem dentro do app desktop (Claude-Data\\<id>\\claude-code\\<versão>\\...)."""
    return any((Path(os.environ.get("LOCALAPPDATA", "")) / "Claude-Data").glob("*/claude-code/*/*/claude.exe"))


def _conferido(c: str | None, nome: str) -> str | None:
    """Beta F02: programa achado mas quebrado (o .exe reserva do npm) nunca roda; vira aviso calado na tela."""
    if c and not exe_valido(c):
        raise ErroAusente(f"{nome} instalado com defeito ({Path(c).name} não abre neste Windows): reinstale o {nome}.")
    return c


def _exe() -> str:
    """O Claude Code oficial: config, ~/.local/bin (instalador oficial) ou o PATH; nunca o de dentro do app desktop."""
    oficial = Path.home() / ".local" / "bin" / "claude.exe"
    c = cfg().get("claude_exe") or (str(oficial) if oficial.exists() else None) or shutil.which("claude")
    if c and "Claude-Data" in c and not cfg().get("claude_exe"):  # o do app desktop no PATH (sessão aberta pelo app)
        c = None
    if not _conferido(c, "Claude Code"):
        raise ErroAusente(CLAUDE_SO_DO_APP if claude_do_app() else
                          "Claude CLI não encontrado. Instale o Claude Code ou defina 'claude_exe' em config.json.")
    return c


def _codex_exe() -> str:
    """O codex.exe de verdade (o codex.cmd do npm passa pelo cmd.exe, que estraga acentos nos caminhos)."""
    c = cfg().get("codex_exe")
    if not c:
        w = shutil.which("codex")  # npm noutra pasta (nvm, prefixo trocado; o Node do instalador grava em runtime/node)
        pastas = [Path(os.environ.get("APPDATA", "")) / "npm"] + [b / "runtime" / "node" for b in (RAIZ, PROGRAMA)] + ([Path(w).parent] if w else [])
        c = next((str(x) for p in pastas for x in (p / "node_modules" / "@openai" / "codex").glob(
            "node_modules/@openai/codex-win32-*/vendor/*/bin/codex.exe")), None) or w
    if not _conferido(c, "Codex"):
        raise ErroAusente("Codex CLI não encontrado. Instale com 'npm i -g @openai/codex' e entre com 'codex login'.")
    return c


OPENCODE_PADRAO = "opencode/deepseek-v4.1-flash-free"  # DeepSeek grátis do próprio OpenCode; troque em Conexões


def _opencode_candidatos() -> list[Path]:
    """Onde o OpenCode Desktop põe o motor: a pasta antiga (@opencodedesktop) e a das versões 2.x (ai.opencode.desktop,
    auditoria 14/11), e um opencode.exe nativo no PATH. O atalho do npm (.cmd) fica de fora: o Windows não o abre direto."""
    loc = Path(os.environ.get("LOCALAPPDATA", ""))
    pastas = [loc / "Programs" / "@opencodedesktop" / "resources", loc / "Programs" / "ai.opencode.desktop",
              loc / "Programs" / "ai.opencode.desktop" / "resources", loc / "ai.opencode.desktop", loc / "Programs" / "OpenCode",
              loc / "OpenCode"]
    achados = [p / n for p in pastas for n in ("opencode-cli.exe", "opencode.exe")]
    nativo = shutil.which("opencode")
    return achados + ([Path(nativo)] if nativo and nativo.lower().endswith(".exe") else [])


def _opencode_exe() -> str:
    """O motor do OpenCode Desktop (a mesma versão do banco de conversas dele)."""
    c = cfg().get("opencode_exe")
    if not c:
        c = next((str(x) for x in _opencode_candidatos() if x.is_file()), None)
    if not _conferido(c, "OpenCode"):
        raise ErroAusente("OpenCode não encontrado. Instale o OpenCode Desktop e escolha um modelo nele.")
    return c


def _antigravity_exe() -> str:
    c = cfg().get("antigravity_exe") or shutil.which("agy")
    if not c:
        candidato = Path(os.environ.get("LOCALAPPDATA", "")) / "agy" / "bin" / "agy.exe"
        c = str(candidato) if candidato.exists() else None
    if not _conferido(c, "Antigravity"):
        raise ErroAusente("Antigravity (agy) não encontrado. Instale o Antigravity e entre com a sua conta.")
    return c


# respostas de programa sem conta conectada (Claude Code, Codex e Antigravity, em inglês)
_SEM_LOGIN = re.compile(r"not (logged|signed) in|log ?in required|please (log|sign) ?in|unauthori[sz]ed|\b401\b|not authenticated|"
                        # "oauth", "authenticat" e "credentials" sozinhos pegavam aviso que não é login (ex.: um plugue
                        # MCP sem conta citado no meio de outro erro): só valem junto de falha, vencimento ou falta
                        r"fail(ed|ure)? to authenticate|authentication (failed|error|required|expired)|"
                        r"(invalid|expired|missing|no) (api key|credentials)|credentials (are |have )?(invalid|expired|missing|not found)|"
                        r"oauth (session|token)[^.\n]{0,40}(expired|revoked|invalid)|session expired|token (has )?expired|re-?login", re.I)


# Tela 29 (Personalizar inteligência): cada função tem uma lista de IAs, a principal e as reservas.
FUNCOES = {"escrita": "Escrita (roteiro, pesquisa, título, humanizar)", "direcao": "Direção e prompts (cenas, cortes, miniatura)",
           "motion": "Motion por código (Hyperframes, GSAP, lemo-opuscar)", "busca": "Busca de mídia na internet",
           "visao": "Olhar imagens e vídeos", "mimico": "Mímico", "3d": "Animação 3D (a implementar)", "diretor": "Diretor"}
# funções que nenhuma etapa usa ainda: fora da tela Inteligência e do selo (item 11, 15/11: as buscas de mídia são escritas
# pela direção, não por uma IA de busca; a função volta quando alguma etapa tiver nome começando por busca.)
SEM_ETAPA = ("3d", "busca")
AREAS = {"roteiro": "escrita", "direcao": "direcao", "cortes": "direcao", "miniatura": "direcao", "recorte": "direcao",
         "efeitos_sonoros": "direcao", "midia": "visao", "busca": "busca", "motion": "motion", "hyperframes": "motion",
         "gsap": "motion", "lemo": "motion", "mimico": "mimico", "3d": "3d", "diretor": "diretor",
         # 14/11: estas caíam no modelo padrão e ignoravam a tela Inteligência (testes/test_ia_escolhida.py confere todas)
         "idiomas": "escrita", "entrega": "escrita", "capricho": "direcao", "personagem": "direcao", "revisor_visual": "visao",
         "conferencia_midia": "visao",
         "mapa_obra": "direcao"}  # 18/11: os objetos e os rótulos do mapa da obra (vídeo de arte) passaram a pedir IA
ETAPA_AREA = {"direcao.motion_html": "motion", "direcao.motion_receita": "motion", "direcao.motion_nova": "motion",
              "direcao.animado": "motion"}  # vídeo 100% animado: as cenas são código, escritas pela IA do Motion
# chaves modelo_<x> de antes da tela 29: continuam valendo quando a função ainda não tem lista própria (ia_<função>)
ANTIGAS = {"escrita": "roteiro", "direcao": "direcao", "motion": "direcao", "visao": "avaliacao"}
# Motion (11/12; antes só Opus/Sonnet): o Claude forte é a base recomendada; a escolha da pessoa vale; as outras IAs, de reserva
MOTION_SO = ("opus", "sonnet")
# "claude" = o modelo padrão do Claude em Configurar APIs; "agente" = IA guia pelo MCP (hoje o caminho do Antigravity)
PRESETS = {
    # Automático (10/12): a ordem é só o ponto de partida; cadeia_validada põe na frente quem já respondeu neste PC. O Codex é a
    # última reserva onde ele consegue (texto e imagem anexada; sem web nem arquivos): quem só tem o GPT também produz.
    "pre_selecionado": {"escrita": ["claude", "codex"], "direcao": ["codex", "claude"], "motion": ["opus", "sonnet"],
                        "busca": ["claude", "agente"], "visao": ["claude", "codex"], "mimico": ["claude"], "diretor": ["claude", "codex"]},
    "tudo_claude": {**{a: ["claude"] for a in ("escrita", "direcao", "busca", "visao", "mimico", "diretor")}, "motion": ["opus", "sonnet"]},
    # Codex e o Claude mais leve na frente; o Sonnet fica de reserva
    "economizar": {"escrita": ["codex", "sonnet"], "direcao": ["codex", "haiku"], "motion": ["sonnet", "opus"],
                   "busca": ["sonnet", "agente"], "visao": ["haiku", "sonnet"], "mimico": ["sonnet"], "diretor": ["haiku", "codex"]},
    # IA econômica (12/11): Codex (GPT), Antigravity (Gemini) e OpenCode escrevem e dirigem, com molde e exemplo no pedido
    # (motor_morph/nucleo/economica.py). Ficam no Claude: a web (só ele pesquisa; por isso o Sonnet está na escrita), a conferência
    # de foto e o juiz, no modelo mais leve, e o motion (nos presets, o Claude forte).
    "economica": {"escrita": ["codex", "antigravity", "opencode", "sonnet"], "direcao": ["codex", "antigravity", "opencode", "haiku"],
                  "motion": ["sonnet", "opus"], "busca": ["haiku", "sonnet"], "visao": ["haiku", "antigravity"],
                  "mimico": ["sonnet"], "diretor": ["haiku", "codex"]},
}

# Outras IAs pela API compatível com OpenAI. Escolha por área: "openai", "openrouter" ou "local" (Ollama/LM Studio),
# com o modelo de cada provedor em Configurar APIs. Claude Code continua o padrão.
PROVEDORES = {"openai": ("https://api.openai.com/v1", "openai_chave", "gpt-4.1"),
              "openrouter": ("https://openrouter.ai/api/v1", "openrouter_chave", "anthropic/claude-sonnet-4.5"),
              "local": (None, None, "qwen2.5:14b")}


def _provedor(modelo: str) -> tuple[str, str] | None:
    """'openai' / 'openai:gpt-4.1' → ('openai', 'gpt-4.1'); modelo do Claude Code → None."""
    prov, _, nome = modelo.partition(":")
    if prov not in PROVEDORES:
        return None
    return prov, nome or cfg().get(f"{prov}_modelo") or PROVEDORES[prov][2]


def _extrair_json(txt: str) -> dict:
    txt = txt.strip()
    if txt.startswith("```"):
        txt = txt.split("\n", 1)[1].rsplit("```", 1)[0]
    ini, fim = txt.find("{"), txt.rfind("}")
    return json.loads(txt[ini:fim + 1])


def _perguntar_api(prov: str, nome: str, prompt: str, schema: dict, sistema: str | None, timeout: int) -> tuple[dict, dict]:
    import requests
    base, chave_cfg, _ = PROVEDORES[prov]
    base = base or cfg().get("local_llm_url") or "http://127.0.0.1:11434/v1"
    chave = cfg().get(chave_cfg) if chave_cfg else cfg().get("local_llm_chave")
    if chave_cfg and not chave:
        raise ErroAusente(f"Sem chave de {prov} em Configurar APIs.")
    msgs = ([{"role": "system", "content": sistema}] if sistema else []) + [{"role": "user", "content":
            prompt + "\n\nResponda SOMENTE com um objeto JSON válido que siga este esquema (sem texto fora do JSON):\n"
            + json.dumps(schema, ensure_ascii=False)}]
    r = requests.post(base.rstrip("/") + "/chat/completions", timeout=timeout,
                      headers={"Authorization": f"Bearer {chave}"} if chave else {},
                      json={"model": nome, "messages": msgs, "response_format": {"type": "json_object"}})
    if not r.ok:
        raise (ErroCota if r.status_code == 429 or PADRAO_COTA.search(r.text[:300]) else ErroLLM)(f"{prov} recusou (HTTP {r.status_code}): {r.text[:200]}")
    j = r.json()
    dados = _extrair_json(j["choices"][0]["message"]["content"])
    falta = [k for k in schema.get("required", []) if k not in dados]
    if falta:
        raise ValueError(f"resposta sem os campos {falta}")
    return dados, j.get("usage") or {}


SISTEMA_CURTO = "Você trabalha para o MOTOR MORPH, estúdio de vídeo em português do Brasil. Responda só com o JSON pedido."


def _resultado(saida: str) -> dict:
    """Objeto final do CLI: o JSON único (--output-format json) ou a linha 'result' do stream-json."""
    if saida.strip().count("\n") == 0:
        return json.loads(saida)
    return next(o for o in (json.loads(l) for l in reversed(saida.splitlines()) if l.startswith("{")) if o.get("type") == "result")


def _lista(v) -> list[str]:
    return [x for x in ([v] if isinstance(v, str) else list(v or [])) if x]


def precisa_de(ferramentas: list[str] | None, imagens) -> set[str]:
    f = set(ferramentas or [])
    # "imagens" = anexadas na pergunta; "abrir_arquivos" = a IA abre com Read (o Codex só enxerga as anexadas)
    return ({"web"} if f & {"WebSearch", "WebFetch"} else set()) | ({"imagens"} if imagens else set()) | \
        ({"abrir_arquivos"} if "Read" in f else set()) | ({"escrever"} if f & {"Write", "Edit"} else set())


def capacidades(modelo: str) -> set[str]:
    """O que cada IA faz pelo MOTOR MORPH. Codex: vê imagens (--image), sem web nem gravar arquivos (sandbox só leitura)."""
    if modelo.split(":")[0] == "codex":
        return {"imagens"}
    if modelo.split(":")[0] == "antigravity":  # o agy abre sozinho a imagem copiada para a pasta dele (testado 10/11 com Gemini)
        return {"imagens", "web"}  # e pesquisa na web com a ferramenta própria (testado 17/11 com Gemini 4 Hydrogen)
    if modelo.split(":")[0] == "opencode":  # só texto: sem permissão de ferramentas (o OpenCode roda sem --auto)
        return set()
    if _provedor(modelo):
        return set()
    return {"web", "imagens", "abrir_arquivos", "escrever"}  # Claude Code e IA guia


def area_da_etapa(etapa: str, precisa: set[str] = frozenset()) -> str:
    area = ETAPA_AREA.get(etapa) or AREAS.get(etapa.split(".")[0], "")
    return "visao" if precisa & {"imagens", "abrir_arquivos"} and area not in ("mimico", "diretor", "motion") else area


def cadeia_da_area(area: str, projeto=None) -> list[str]:
    """Principal e reservas da função. Ordem: exceção do projeto → lista da tela 29 (ia_<função>) → chave antiga
    (modelo_roteiro/direcao/avaliacao) → modelo padrão. O modo "IA guia escreve" (chave antiga = "agente") vale sobre a lista."""
    c, antiga = cfg(), ANTIGAS.get(area)
    proj = (projeto.entrada.get("modelos") or {}) if projeto is not None else {}
    escolhida = proj.get(area) or (proj.get(antiga) if antiga else None)
    velho = c.get(f"modelo_{antiga}") if antiga else None
    # de fábrica (sem preset, sem lista, sem chave antiga): o Claude na frente como sempre e o GPT de reserva onde ele faz (10/12)
    fabrica = None if area == "motion" else (PRESETS.get(c.get("ia_preset") or "", {}).get(area) or ["claude"] + [
        m for m in PRESETS["pre_selecionado"].get(area, []) if m not in ("claude", "agente")])
    cad = ["agente"] if velho == "agente" else (_lista(c.get(f"ia_{area}")) or _lista(velho) or _lista(fabrica) or [c["modelo_llm"]])
    if escolhida:
        cad = [escolhida] + cad
    cad = list(dict.fromkeys(c["modelo_llm"] if m == "claude" else m for m in cad))
    if area == "motion":  # sem escolha da pessoa, só o Claude forte na frente; o Claude e as outras IAs dela ficam de reserva
        cad = cad if escolhida or _lista(c.get("ia_motion")) or velho == "agente" else [m for m in cad if m in MOTION_SO]
        cad += [m for m in MOTION_SO + ("codex", "antigravity", "opencode") if m not in cad]
    return cad


# Chave "Escolher o modelo pela tarefa" (tela Inteligência, desligada de fábrica). Estas etapas são simples (classificar,
# resumir, título curto, traduzir rótulo) e vão para o modelo leve da mesma IA; todo o resto (roteiro, direção, revisão,
# conserto) vai para o mais forte. Na dúvida, a etapa fica fora daqui.
TAREFAS_SIMPLES = ("roteiro.tom", "entrega.descricao", "miniatura.texto", "direcao.idioma_da_tela", "mapa_obra.rotulos", "diretor.preferencias")
CLAUDES = ("fable", "sonnet", "opus", "haiku")  # fable (o programa Claude aceita --model fable)


def _leve(m: str, projeto) -> str:
    """O modelo leve conhecido da mesma IA; "" = não há um (fica o forte). Nunca inventa nome: só o rápido do Claude
    (modelo_llm_rapido) e o grátis do próprio OpenCode, se a conta ainda o tiver."""
    if m in CLAUDES:
        return cfg().get("modelo_llm_rapido") or "haiku"
    if (programa(m) == "opencode" and (m.partition(":")[2] or cfg().get("opencode_modelo") or OPENCODE_PADRAO) != OPENCODE_PADRAO
            and _modelo_do_plano("opencode", OPENCODE_PADRAO, projeto, "o modelo de sempre na tarefa simples.")):
        return "opencode:" + OPENCODE_PADRAO
    return ""


def pela_tarefa(cadeia: list[str], etapa: str, projeto=None) -> list[str]:
    """Com a chave ligada: tarefa simples no leve, o resto no mais forte (Claude = Opus; as outras IAs = o escolhido).
    O modelo escolhido continua logo atrás: se o trocado falhar, ele assume. Desligada: a cadeia de sempre."""
    if not cfg().get("modelo_pela_tarefa"):
        return cadeia
    simples = etapa in TAREFAS_SIMPLES
    out = []
    for m in cadeia:
        forte = "opus" if m in ("sonnet", "haiku") else m  # Fable e Opus ficam como estão
        out += [_leve(m, projeto) or forte, forte] if simples else [forte, m]
    return list(dict.fromkeys(out))


def modelo_da_area(etapa: str, projeto=None, precisa: set = frozenset()) -> str:
    cad = cadeia_validada.cadeia(area_da_etapa(etapa), projeto)  # a 1ª que faz o que `precisa`; nenhuma: a 1ª, e o erro diz o que falta
    return next((m for m in cad if precisa <= capacidades(m)), cad[0])


def nome_ia(modelo: str) -> str:
    return {"codex": "Codex", "antigravity": "Antigravity", "agente": "IA guia (Antigravity)", "opencode": "OpenCode", "openai": "OpenAI", "openrouter": "OpenRouter",
            "local": "modelo local"}.get(modelo.split(":")[0], f"Claude {modelo.capitalize() if modelo in CLAUDES else roteiro_modelo.NOMES.get(modelo, modelo)}")


ROTULO_AREA = {"escrita": "no roteiro", "direcao": "na direção", "motion": "no motion", "busca": "na busca",
               "visao": "no olhar imagens", "mimico": "no mímico", "diretor": "no diretor"}


def _curto(modelo: str) -> str:
    return modelo.capitalize() if modelo in CLAUDES else nome_ia(modelo)


def selo_cerebro(projeto=None) -> dict:
    """Selo "é o cérebro" da abertura com o modelo que cada função usa de verdade. Funções com modelos diferentes
    aparecem assim: "Opus no roteiro e na direção · Sonnet no resto" (antes mostrava só o do Diretor)."""
    from .config import cortes
    fora = set(cortes().get("fora") or [])
    por = {a: cadeia_validada.cadeia(a, projeto)[0] for a in FUNCOES
           if a not in SEM_ETAPA and a not in fora and (a != "diretor" or cfg().get("ia_diretor"))}
    conta = {}
    for m in por.values():
        conta[m] = conta.get(m, 0) + 1
    resto = max(conta, key=lambda m: (conta[m], m == por.get("diretor")))  # empate: o do Diretor
    if len(conta) == 1:
        curto = f"Claude {_curto(resto)}" if programa(resto) == "claude" else nome_ia(resto)
        texto = f"{curto} é a IA de texto"
    else:
        def juntar(l):
            return l[0] if len(l) < 2 else ", ".join(l[:-1]) + " e " + l[-1]
        outros = [f"{_curto(m)} " + juntar([ROTULO_AREA[a] for a, x in por.items() if x == m]) for m in conta if m != resto]
        curto = " · ".join(outros + [f"{_curto(resto)} no resto"])
        texto = f"IA de texto: {curto}"
    linhas = [f"{FUNCOES[a].split(' (')[0]}: {_curto(m)}" for a, m in por.items()]
    from .producao.revisor_visual import modelo_revisor
    rev = modelo_revisor(projeto)
    if rev and rev != por.get("visao"):
        linhas.append(f"Revisão visual final: {_curto(rev)}")
    return {"texto": texto, "curto": curto, "modelo": resto, "testada": cadeia_validada.estado(resto) == "ok", "por_area": por, "detalhe": "\n".join(linhas)}


def _avisar(projeto, codigo: str, msg: str) -> None:
    log(f"  aviso: {msg}")
    if projeto is not None:
        projeto.aviso(codigo, msg)


# A mesma régua do rodapé do estúdio (RE_LOGIN no app.js): o texto do erro diz que o login da IA venceu
_LOGIN_VENCEU = re.compile(r"fail(ed|ure)? to authenticate|authentication (failed|error|required|expired)|"
                           r"oauth (session|token)[^.\n]{0,40}(expired|revoked|invalid)|session expired|token (has )?expired|"
                           r"not (logged|signed) in|log ?in required|unauthori[sz]ed|\b401\b|sem login", re.I)
ARQ_LOGIN = RAIZ / "cache" / "ia_login.json"
_TRAVA_LOGIN = threading.Lock()  # chamadas em paralelo (blocos, revisor) gravam o mesmo registro
_ARQ_LOGIN_DE_VERDADE = ARQ_LOGIN


def marcar_login(ia: str, ok: bool, campo: str = "sem_login") -> None:
    """Guarda a hora da última resposta de cada IA e da última recusa por login (o rodapé do estúdio mostra a verdade)."""
    from .util import gravar_json, ler_json
    import sys
    if "unittest" in sys.modules and ARQ_LOGIN == _ARQ_LOGIN_DE_VERDADE:
        return  # teste com IA falsa não mexe no registro de verdade (o teste do registro troca o arquivo)
    try:
        with _TRAVA_LOGIN:
            try:
                d = ler_json(ARQ_LOGIN, {}) or {}
            except ValueError:  # registro quebrado: começa de novo
                d = {}
            d.setdefault(ia, {})["ok" if ok else campo] = time.time()  # "falhou": a ordem automática (cadeia_validada) usa
            ARQ_LOGIN.parent.mkdir(parents=True, exist_ok=True)
            gravar_json(ARQ_LOGIN, d)
    except OSError:
        pass  # só um aviso de tela: nunca derruba a produção


def logins_vencidos() -> list[str]:
    """As IAs cuja ÚLTIMA chamada foi recusada por login (se respondeu depois, o login está bom)."""
    from .util import ler_json
    return sorted(ia for ia, v in (ler_json(ARQ_LOGIN, {}) or {}).items() if (v.get("sem_login") or 0) > (v.get("ok") or 0))


def perguntar(
    prompt: str,
    schema: dict,
    *,
    sistema: str | None = None,
    modelo: str | None = None,
    ferramentas: list[str] | None = None,
    pasta: Path | None = None,
    tentativas: int = 3,
    timeout: int = 900,
    projeto=None,
    etapa: str = "",
    imagens: list[Path] | None = None,
) -> dict:
    """Envia o prompt pela IA da função e devolve o objeto estruturado.

    `ferramentas` vazio = só texto. Ex.: ["WebSearch", "WebFetch"] para pesquisa.
    `imagens` vão junto na pergunta (uma volta só, sem a ferramenta Read abrindo uma por uma).
    IA sem cota ou ausente: a próxima da lista assume, com aviso no projeto. IA que não faz o que a etapa pede é pulada.
    """
    from .guias_etapa import no_pedido
    prompt = no_pedido(etapa, prompt, projeto)  # o MD da etapa vai para qualquer IA (regra de 17/11: o MOTOR MORPH é um conjunto de skills)
    precisa = precisa_de(ferramentas, imagens)
    area = area_da_etapa(etapa, precisa)
    modelo = modelo or roteiro_modelo.fixo(etapa, projeto) or None  # roteiro do vídeo longo: modelo fixo, acima da tela e sem reserva
    escolhida = [modelo] if modelo else cadeia_validada.cadeia(area, projeto)  # quem respondeu na frente (no automático)
    cadeia = escolhida if modelo else pela_tarefa(escolhida, etapa, projeto)
    capazes = [m for m in cadeia if precisa <= capacidades(m)]
    if not capazes and precisa - {"web"}:
        raise ErroLLM(f"'{etapa}' precisa {'gravar arquivos' if 'escrever' in precisa else 'abrir arquivos' if 'abrir_arquivos' in precisa else 'olhar imagens'}: "
                      f"nenhuma IA de '{FUNCOES.get(area, area)}' faz isso pelo MOTOR MORPH. Escolha o Claude Code ou ligue a sua IA pelo plugue (IA guia).")
    sem_web = [m for m in cadeia if m not in capazes and precisa - {"web"} <= capacidades(m)]
    capazes += sem_web  # só falta a web: quem não pesquisa é a última reserva e usa o que já sabe (11/12: Claude sem login parava o vídeo)
    if capazes[0] != cadeia[0]:
        log(f"  {nome_ia(cadeia[0])} não faz {', '.join(sorted(precisa))}: '{etapa}' vai para {nome_ia(capazes[0])}")
    erros = []

    def chamar(i, m, prazo=timeout):
        if m == "agente":  # ninguém pega a tarefa: esperar 2 h calado parecia vídeo travado em 0% (11/12); falha na hora, com o que fazer
            from . import ia_guia
            if time.time() - (ia_guia.estado().get("ultimo") or 0) > ia_guia.VIVA_S:
                raise ErroAusente("nenhuma IA conectada pelo plugue do MOTOR MORPH: abra a sua IA e peça para ela pegar as tarefas, ou desligue \"A IA conectada escreve\"")
        try:
            from .economica import reforco  # IA que não é o Claude recebe molde e exemplo completo no pedido
            r = _um(m, prompt + reforco(etapa, m, projeto), schema, sistema, ferramentas, pasta, tentativas, prazo, projeto, etapa, imagens)
        except Exception as e:
            cadeia_validada.anotar(m, e)
            raise
        marcar_login(nome_ia(m), True)
        if m in sem_web and not _provedor(m): _avisar(projeto, "IA_SEM_WEB", f"{nome_ia(m)} não pesquisa na internet: '{etapa}' usa só o que a IA já sabe")
        return r

    for i, m in enumerate(capazes):
        prox = capazes[i + 1] if i + 1 < len(capazes) else None
        if prox and time.time() < (_LENTAS.get(m) or [0, 0])[1]:
            erros.append(f"{nome_ia(m)} não respondeu no prazo: de fora por alguns minutos ({LENTA_VEZES} vezes seguidas)")
            continue
        try:
            try:
                r = chamar(i, m, cadeia_validada.prazo(m, capazes[i + 1:], timeout))
            except ErroTempo:
                if prox:
                    raise
                log(f"  {nome_ia(m)} estourou o prazo em '{etapa}' e não há reserva: mais uma tentativa")
                r = chamar(i, m)
            _LENTAS.pop(m, None)
            return r
        except ErroLLM as e:
            if not prox and not isinstance(e, (ErroCota, ErroAusente)):  # com reserva, até o erro comum passa a vez (10/12)
                raise
            cota, tempo = isinstance(e, ErroCota), isinstance(e, ErroTempo)
            if tempo:
                conta = _LENTAS.setdefault(m, [0, 0])
                conta[0] += 1
                if conta[0] >= LENTA_VEZES:
                    conta[:] = [0, time.time() + LENTA_FORA_S]
            o_que = "sem cota" if cota else "não respondeu no prazo" if tempo else "indisponível" if isinstance(e, ErroAusente) else "deu erro"
            erros.append(f"{nome_ia(m)} {o_que}: {motivo(e) if cota else str(e)[:200]}")  # o tipo escrito: a janela da tela lê (projeto.falha_da_ia)
            ditos = vars(projeto).setdefault("_ia_ausente_dita", set()) if hasattr(projeto, "__dict__") else set()
            if isinstance(e, ErroAusente) and not tempo and m in ditos:  # IA que não está no PC: um aviso por vídeo, não um por passo
                log(f"  {nome_ia(m)} indisponível em '{etapa}'" + (f"; {nome_ia(prox)} assumiu" if prox else ""))
                continue
            if isinstance(e, ErroAusente) and not tempo:
                ditos.add(m)
            _avisar(projeto, "IA_COTA" if cota else "IA_AUSENTE",
                    f"{nome_ia(m)} {o_que} em '{etapa}'"
                    + (f": {motivo(e)}" if cota else f" ({str(e)[:160]})") + (f"; {nome_ia(prox)} assumiu" if prox else ""))
            roteiro_modelo.parar_sem_cota(cota and m == roteiro_modelo.fixo(etapa, projeto), nome_ia(m), etapa, motivo(e))
    raise ErroLLM(f"Nenhuma IA de '{FUNCOES.get(area, area or 'padrão')}' conseguiu responder em '{etapa}': " + " | ".join(erros))


def _perguntar_codex(nome: str, prompt: str, schema: dict, sistema: str | None, pasta: Path | None, tentativas: int,
                     timeout: int, projeto, etapa: str, imagens) -> dict:
    """Codex CLI (`codex exec`) com o login do ChatGPT já feito no PC. Só leitura, sem a config do usuário (MCP, ganchos).
    O esquema vai no texto (o --output-schema do Codex exige esquema estrito, que os do MOTOR MORPH não são)."""
    exe = _codex_exe()
    saida = RAIZ / "cache" / "prompts" / f"codex_{os.getpid()}_{threading.get_ident()}.txt"
    saida.parent.mkdir(parents=True, exist_ok=True)
    args = [exe, "exec", "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "--color", "never",
            "-s", "read-only", "-o", str(saida)] + (["-m", nome] if nome else []) + (["-C", str(pasta)] if pasta else [])
    args += [f"--image={i}" for i in imagens or []]  # "=": o --image aceita vários e engoliria o que vem depois
    texto = (f"{sistema or SISTEMA_CURTO}\n\n{prompt}\n\nResponda SOMENTE com um objeto JSON válido que siga este esquema "
             f"(sem texto fora do JSON):\n{json.dumps(schema, ensure_ascii=False)}")
    ultimo = ""
    for n in range(1, tentativas + 1):
        t0 = time.time()
        saida.unlink(missing_ok=True)
        try:
            p = rodar_com_prazo(args, input=texto, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout,
                                silencio=silencio_maximo_s(), rotulo=f"Codex em {etapa}")
        except subprocess.TimeoutExpired as e:
            ultimo = motivo_do_prazo(e, timeout)
            log(f"  LLM {etapa} (Codex): {ultimo}, tentativa {n}/{tentativas}")
            raise ErroTempo(ultimo)
        if p.returncode != 0:
            ultimo = (p.stderr or p.stdout)[-600:].strip()
            if c := trecho_de_cota((p.stderr or p.stdout)[-4000:]):  # só o fim: o começo do que o Codex escreve repete o pedido
                raise ErroCota(c)
            if _SEM_LOGIN.search(ultimo):  # login vencido não volta sozinho: 3 tentativas eram tempo perdido
                raise ErroAusente(f"Codex sem login: {ultimo[-200:]}")
            log(f"  LLM {etapa} (Codex): erro '{ultimo[-160:]}', tentativa {n}/{tentativas}")
            time.sleep(5 * n)
            continue
        try:
            dados = _extrair_json(saida.read_text(encoding="utf-8") if saida.exists() else p.stdout)
            falta = [k for k in schema.get("required", []) if k not in dados]
            if falta:
                raise ValueError(f"resposta sem os campos {falta}")
        except (ValueError, OSError) as e:  # JSONDecodeError é ValueError
            ultimo = f"{type(e).__name__}: {str(e)[:300]}"
            log(f"  LLM {etapa} (Codex): {ultimo[:160]}, tentativa {n}/{tentativas}")
            time.sleep(3 * n)
            continue
        if projeto is not None:
            projeto.custo(etapa, {"modelo": f"codex:{nome or 'padrão'}", "segundos": round(time.time() - t0, 1),
                                  "obs": "assinatura ChatGPT (Codex); sem cobrança por chave"})
        return dados
    raise ErroLLM(f"Codex falhou em '{etapa}' após {tentativas} tentativas: {ultimo}")


LIMITE_LINHA = 30_000  # a linha de comando do Windows aceita 32.767 caracteres


def _perguntar_antigravity(nome: str, prompt: str, schema: dict, sistema: str | None, tentativas: int, timeout: int,
                           projeto, etapa: str, imagens: list[Path] | None = None) -> dict:
    """Antigravity (`agy`, login do PC): pedido pela entrada padrão (stream-json, sem o limite da linha de comando); resposta na linha
    {"event":"result",...}, objeto em "structured_output". Modelo: "antigravity:<modelo>" ou antigravity_modelo (lista em `agy models`)."""
    exe = _antigravity_exe()
    nome = _modelo_do_plano("antigravity", nome or str(cfg().get("antigravity_modelo") or "").strip(), projeto)
    pasta = RAIZ / "cache" / "antigravity"  # conversa do agy fora das pastas do projeto
    nomes = []
    for img in imagens or []:  # o agy não tem opção de anexo: a imagem vai para a pasta dele e ele a abre com a leitura própria
        (pasta / "anexos").mkdir(parents=True, exist_ok=True)
        destino = pasta / "anexos" / f"{hashlib.sha1(str(img).encode('utf-8')).hexdigest()[:10]}_{Path(img).name}"
        shutil.copyfile(img, destino)
        nomes.append(destino.relative_to(pasta).as_posix())
    abrir = ("Antes de responder, abra e OLHE estas imagens (estão nesta pasta): " + ", ".join(nomes) + "\n\n") if nomes else ""
    esquema = json.dumps(schema, ensure_ascii=False)
    # o esquema vai também no texto: sem ele o Gemini respondeu certo no texto e preencheu o objeto errado (17/11)
    # a busca do Gemini devolve link de redirecionamento (vertexaisearch...grounding-api-redirect), que não serve de fonte (17/11)
    texto = (f"{sistema or SISTEMA_CURTO}\n\n{abrir}{prompt}\n\nTodo link na resposta é o endereço da página original "
             f"(abra a página se precisar), nunca um link de redirecionamento da busca.\n\nResponda com um objeto JSON neste "
             f"formato (JSON Schema), com todos os campos obrigatórios:\n{esquema}")
    entrada = json.dumps({"event": "user", "message": {"content": texto}}, ensure_ascii=False) + "\n"
    args = [exe, "--input-format", "stream-json", "--output-format", "stream-json", "--json-schema", esquema,
            "--disable-slash-commands", "--print-timeout", f"{timeout}s"] + (["--model", nome] if nome else []) + ["--print="]
    pasta.mkdir(parents=True, exist_ok=True)
    ultimo = ""
    for n in range(1, tentativas + 1):
        t0 = time.time()
        try:
            p = rodar_com_prazo(args, input=entrada, capture_output=True, text=True, encoding="utf-8", errors="replace",
                               timeout=timeout + 30, cwd=str(pasta), creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                               silencio=silencio_maximo_s(), rotulo=f"Antigravity em {etapa}")
        except subprocess.TimeoutExpired as e:
            ultimo = motivo_do_prazo(e, timeout)
            log(f"  LLM {etapa} (Antigravity): {ultimo}, tentativa {n}/{tentativas}")
            raise ErroTempo(ultimo)
        obj = {}
        for linha in reversed((p.stdout or "").strip().splitlines()):
            try:
                ev = json.loads(linha)
            except ValueError:
                continue
            if isinstance(ev, dict) and ev.get("event") == "result":
                obj = ev.get("result") or {}
                break
        vazio = obj.get("status") == "SUCCESS" and not obj.get("structured_output") and not str(obj.get("response") or "").strip()
        if p.returncode != 0 or obj.get("status") != "SUCCESS" or vazio:  # 11/12: a cota acabando vinha como SUCCESS vazio ("JSONDecodeError")
            ultimo = ("terminou sem resposta: " if vazio else "") + str(obj.get("error") or p.stderr or (
                "sem motivo dado (costuma ser a cota do Antigravity acabando)" if vazio else p.stdout) or f"código {p.returncode}")[-600:].strip()
            if trecho_de_cota(obj.get("error") or p.stderr or ("" if obj else p.stdout)):  # o resultado traz a resposta: fora da busca
                raise ErroCota(ultimo)  # inteiro: o "Resets in 30h" fica no meio do AGY_ERROR do stderr
            if _SEM_LOGIN.search(ultimo) and not vazio:  # na resposta vazia o stderr só vale para a cota (pode trazer aviso de plugue)
                raise ErroAusente(f"Antigravity sem login: {ultimo[-200:]}")
            if "invalid model selection" in ultimo or "not recognized as a known model" in ultimo:  # o modelo saiu da lista do agy (18/11): repetir não adianta, a reserva assume
                raise ErroAusente(f"o Antigravity não tem mais o modelo '{nome}': escolha outro na tela Inteligência ({ultimo[-160:]})")
            log(f"  LLM {etapa} (Antigravity): erro '{ultimo[-160:]}', tentativa {n}/{tentativas}")
            time.sleep(3 * n)
            continue
        try:
            dados = obj.get("structured_output")
            if not isinstance(dados, dict):  # sem o objeto conferido: o primeiro objeto completo do texto
                resp = str(obj.get("response") or "")
                dados = json.JSONDecoder().raw_decode(resp[resp.index("{"):])[0] if "{" in resp else _extrair_json(resp)
            falta = [k for k in schema.get("required", []) if k not in dados]
            if falta:
                raise ValueError(f"resposta sem os campos {falta}")
        except ValueError as e:
            ultimo = f"{type(e).__name__}: {str(e)[:300]}"
            log(f"  LLM {etapa} (Antigravity): {ultimo[:160]}, tentativa {n}/{tentativas}")
            continue
        if projeto is not None:
            uso = obj.get("usage") or {}
            projeto.custo(etapa, {"modelo": f"antigravity:{nome or 'padrão'}", "segundos": round(time.time() - t0, 1),
                                  "tokens": (uso.get("input_tokens") or 0) if isinstance(uso, dict) else 0,
                                  "tokens_saida": (uso.get("output_tokens") or 0) if isinstance(uso, dict) else 0,
                                  "obs": "assinatura do Antigravity; sem cobrança por chave"})
        return dados
    raise ErroLLM(f"Antigravity falhou em '{etapa}' após {tentativas} tentativas: {ultimo}")


def _perguntar_opencode(nome: str, prompt: str, schema: dict, sistema: str | None, tentativas: int, timeout: int,
                        projeto, etapa: str) -> dict:
    """OpenCode Desktop (`opencode-cli run --format json`): uma linha JSON por evento; o texto vem nos eventos "text".
    Cada pedido vira uma conversa "MOTOR MORPH · <etapa>" no histórico do OpenCode (é assim que ele guarda)."""
    exe, modelo = _opencode_exe(), _modelo_do_plano("opencode", nome or cfg().get("opencode_modelo") or OPENCODE_PADRAO, projeto)
    texto = (f"{sistema or SISTEMA_CURTO}\n\n{prompt}\n\nResponda SÓ com um objeto JSON válido, com as chaves e os textos entre "
             f"aspas duplas, neste formato (JSON Schema): {json.dumps(schema, ensure_ascii=False)}")
    pasta = RAIZ / "cache" / "opencode"  # a "pasta da conversa" que o Desktop pede: fora das pastas do projeto
    pasta.mkdir(parents=True, exist_ok=True)
    args = [exe, "run", "--format", "json"] + (["-m", modelo] if modelo else []) + ["--title", f"MOTOR MORPH · {etapa}"]  # sem -m: o padrão do OpenCode
    if len(texto) > LIMITE_LINHA:  # pedido grande (a direção tem ~55 mil caracteres): vai anexado num arquivo
        anexo = pasta / f"pedido_{hashlib.sha1(texto.encode('utf-8')).hexdigest()[:12]}.md"
        anexo.write_text(texto, encoding="utf-8")
        args += [f"--file={anexo}", "O pedido completo está no arquivo anexado. Siga-o e responda SÓ com o objeto JSON que ele pede."]
    else:
        args.append(texto)
    ultimo = ""
    for n in range(1, tentativas + 1):
        t0 = time.time()
        try:
            p = rodar_com_prazo(args, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout,
                               cwd=str(pasta), stdin=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                               silencio=silencio_maximo_s(), rotulo=f"OpenCode em {etapa}")
        except subprocess.TimeoutExpired as e:
            ultimo = motivo_do_prazo(e, timeout)
            log(f"  LLM {etapa} (OpenCode): {ultimo}, tentativa {n}/{tentativas}")
            raise ErroTempo(ultimo)
        eventos = []
        for linha in p.stdout.splitlines():
            try:
                eventos.append(json.loads(linha))
            except ValueError:
                pass
        resp = "".join(str((e.get("part") or {}).get("text") or "") for e in eventos if e.get("type") == "text")
        erro = next((json.dumps(e.get("error") or e, ensure_ascii=False) for e in eventos if e.get("type") == "error"), "")
        if p.returncode != 0 or erro or not resp.strip():
            ultimo = str(erro or p.stderr or p.stdout or f"código {p.returncode}")[-600:].strip() or "resposta vazia"
            if c := trecho_de_cota(erro or p.stderr or "\n".join(x for x in p.stdout.splitlines() if not re.search(r'"type"\s*:\s*"text"', x))):
                raise ErroCota(c)
            if _SEM_LOGIN.search(ultimo):
                raise ErroAusente(f"OpenCode sem login: {ultimo[-200:]}")
            log(f"  LLM {etapa} (OpenCode): erro '{ultimo[-160:]}', tentativa {n}/{tentativas}")
            time.sleep(3 * n)
            continue
        try:
            dados = _extrair_json(resp)
            falta = [k for k in schema.get("required", []) if k not in dados]
            if falta:
                raise ValueError(f"resposta sem os campos {falta}")
        except ValueError as e:  # modelo pequeno às vezes esquece as aspas: tenta de novo
            ultimo = f"{type(e).__name__}: {str(e)[:200]} · resposta: {resp[:120]}"
            log(f"  LLM {etapa} (OpenCode): {ultimo[:160]}, tentativa {n}/{tentativas}")
            continue
        if projeto is not None:
            projeto.custo(etapa, {"modelo": f"opencode:{modelo}", "segundos": round(time.time() - t0, 1),
                                  "obs": "conta do OpenCode no PC; o custo, se houver, é o do modelo escolhido nele"})
        return dados
    raise ErroLLM(f"OpenCode falhou em '{etapa}' após {tentativas} tentativas: {ultimo}")


# nomes amigáveis para o aviso da tela Inteligência ("✓ Antigravity confirmado como Roteirista!")
PAPEIS = {"escrita": "Roteirista", "direcao": "Diretor de cena", "motion": "Motion", "busca": "Busca de mídia",
          "visao": "Olhar imagens", "mimico": "Mímico", "diretor": "Diretor"}
ABRIR = {"claude": "Claude", "codex": "Codex", "antigravity": "Antigravity", "opencode": "OpenCode"}  # programas que a tela abre para entrar


def programa(modelo: str) -> str:
    p = modelo.split(":")[0]
    return p if p in ("codex", "antigravity", "agente", "opencode", *PROVEDORES) else "claude"


def confirmar(funcao: str, modelo: str | None = None) -> dict:
    """Teste real e curtíssimo da IA principal da função, com o login do PC. Nunca finge: sem resposta é ✗."""
    m = modelo or (cadeia_validada.cadeia(funcao) or [cfg()["modelo_llm"]])[0]
    m = cfg()["modelo_llm"] if m == "claude" else m
    papel, ia, prog = PAPEIS.get(funcao, funcao), nome_ia(m), programa(m)
    out = {"funcao": funcao, "papel": papel, "modelo": m, "ia": ia, "programa": prog}
    s = {"type": "object", "properties": {"ok": {"type": "boolean"}}, "required": ["ok"]}
    t0 = time.time()
    try:
        if prog == "agente":
            from . import ia_guia
            if not ia_guia.estado()["conectada"]:
                raise ErroAusente("nenhuma IA guia conectada pelo MCP (abra o Antigravity com o plugue do MOTOR MORPH)")
        else:
            cadeia_validada.testado(m, lambda: _um(m, 'Teste de conexão do MOTOR MORPH. Responda {"ok": true}.', s, None, None, None, 1, 240,
                                                   None, "validar", None))
        seg = round(time.time() - t0, 1)
        txt = str(seg).replace(".", ",")
        return {**out, "ok": True, "segundos": seg, "msg": f"✓ {ia} confirmado como {papel}! (respondeu em {txt} s)"}
    except ErroCota as e:
        motivo = "sem cota agora"
        det = str(e)
    except ErroAusente as e:
        det = str(e)
        motivo = "não instalado" if "não encontrado" in det or "não instalado" in det else "sem login" if _SEM_LOGIN.search(det) else det[:160]
    except Exception as e:  # erro do programa (inclusive sem login, que o Claude e o Codex não separam)
        det = f"{type(e).__name__}: {e}"
        motivo = "sem login" if _SEM_LOGIN.search(det) else det[:160]
    nome_prog = ABRIR.get(prog, ia)  # o login é do programa (Claude), não do modelo (Sonnet, Haiku)
    msg = (f"✗ {ia} não instalado" if motivo == "não instalado"
           else f"✗ O login do {nome_prog} venceu ou não foi feito: abra o {nome_prog} e entre de novo." if motivo == "sem login"
           else f"✗ {ia} não respondeu: {motivo}")
    return {**out, "ok": False, "motivo": motivo, "detalhe": det[-400:], "msg": msg,
            "abrir": prog if prog in ABRIR and motivo != "não instalado" else None}


def validar() -> dict:
    """"Validar todas" da tela 29: uma pergunta curtíssima a cada IA instalada, com o login que já está no PC.
    O MOTOR MORPH nunca pede nem guarda senha. A cota restante não é informada pelos programas."""
    s = {"type": "object", "properties": {"ok": {"type": "boolean"}}, "required": ["ok"]}
    out = {}
    for nome, modelo in (("claude", cfg().get("modelo_llm_rapido") or "haiku"), ("codex", "codex"), ("antigravity", "antigravity"), ("opencode", "opencode")):
        t0 = time.time()
        try:
            cadeia_validada.testado(modelo, lambda: _um(modelo, 'Teste de conexão. Responda {"ok": true}.', s, None, None, None, 1, 180,
                                                        None, "validar", None))
            out[nome] = {"ok": True, "instalado": True, "msg": f"respondeu em {time.time() - t0:.1f} s"}
        except ErroAusente as e:
            out[nome] = {"ok": False, "instalado": False, "msg": str(e)}
        except ErroCota as e:
            out[nome] = {"ok": False, "instalado": True, "msg": f"sem cota agora: {str(e)[:150]}"}
        except Exception as e:
            out[nome] = {"ok": False, "instalado": True, "msg": f"{type(e).__name__}: {str(e)[:150]}"}
    from . import ia_guia
    est = ia_guia.estado()
    out["ia_guia"] = {"ok": est["conectada"], "instalado": None,
                      "msg": "conectada pelo MCP" if est["conectada"] else "nenhuma IA guia conectada pelo MCP"}
    return out


_MODELOS_CONTA: dict[str, tuple[float, list[str]]] = {}  # ia → (quando, modelos)


def modelos_da_conta(ia: str, novo: bool = False) -> list[str]:
    """Os modelos que a conta logada no programa (Antigravity, OpenCode) tem hoje: o plano decide e muda sem aviso
    (18/11: o plano caiu e o modelo escolhido sumiu). Vazio = não deu para listar; quem chama confia no escolhido.
    O Codex não lista modelos: sem modelo escolhido ele já usa o padrão da conta."""
    if not novo and time.time() - _MODELOS_CONTA.get(ia, (0, []))[0] < 600:
        return _MODELOS_CONTA[ia][1]
    modelos: list[str] = []
    try:
        exe = {"antigravity": _antigravity_exe, "opencode": _opencode_exe}[ia]()
        if Path(exe).is_file():
            r = subprocess.run([exe, "models"], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=90,
                               cwd=str(RAIZ), creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            if r.returncode == 0:
                modelos = ([l.split()[0] for l in r.stdout.splitlines() if l.strip() and "\t" in l] if ia == "antigravity"
                           else [m for m in r.stdout.split() if "/" in m])
    except (KeyError, ErroLLM, OSError, subprocess.SubprocessError):
        pass
    _MODELOS_CONTA[ia] = (time.time(), modelos)
    return modelos


def _modelo_do_plano(ia: str, escolhido: str, projeto, vale: str = "o padrão do programa. Escolha outro em Conexões.") -> str:
    """O modelo escolhido, se a conta ainda o tem; senão "" = o padrão do próprio programa, com aviso."""
    tem = modelos_da_conta(ia)
    if not escolhido or not tem or escolhido in tem:
        return escolhido
    _avisar(projeto, "IA_MODELO_FORA_DO_PLANO", f"{nome_ia(ia)}: a conta não tem mais o modelo '{escolhido}'; vale {vale}")
    return ""


def _um(modelo, prompt, schema, sistema, ferramentas, pasta, tentativas, timeout, projeto, etapa, imagens) -> dict:
    """Uma IA só, com as tentativas dela. ErroCota e ErroAusente sobem para a reserva assumir."""
    if modelo.split(":")[0] == "codex":
        return _perguntar_codex(modelo.partition(":")[2], prompt, schema, sistema, pasta, tentativas, timeout, projeto, etapa, imagens)
    if modelo.split(":")[0] == "opencode":
        return _perguntar_opencode(modelo.partition(":")[2], prompt, schema, sistema, tentativas, timeout, projeto, etapa)
    if modelo.split(":")[0] == "antigravity":
        return _perguntar_antigravity(modelo.partition(":")[2], prompt, schema, sistema, tentativas, timeout, projeto, etapa, imagens)
    if imagens and modelo == "agente":  # a IA guia abre os arquivos ela mesma
        prompt += "\n\nImagens (abra com Read):\n" + "\n".join(str(i) for i in imagens)
        ferramentas, pasta, imagens = ["Read"], Path(imagens[0]).parent, None
    if modelo == "agente":  # IA guia conectada pelo MCP resolve a tarefa (ia_guia.py)
        from . import ia_guia
        tid = ia_guia.criar(etapa, sistema, prompt, schema, ferramentas, pasta, projeto.pasta.name if projeto is not None else None)
        log(f"  tarefa '{etapa}' entregue à IA guia ({tid})")
        try:
            dados = ia_guia.esperar(tid, max(timeout, 2 * 3600))  # a IA guia pode levar mais (pesquisa, leitura)
        except TimeoutError as e:
            raise ErroLLM(str(e))
        if projeto is not None:
            projeto.custo(etapa, {"modelo": "ia_guia", "tarefa": tid})
        return dados
    api = _provedor(modelo)
    if api:  # outra IA: só texto. Pesquisa na web e leitura de imagens são do Claude Code; a falta vira aviso visível
        if ferramentas:
            msg = f"{api[0]} não usa {', '.join(ferramentas)} pelo MOTOR MORPH em '{etapa}': resposta só com o conhecimento do modelo"
            log(f"  aviso: {msg}")
            if projeto is not None:
                projeto.aviso("IA_SEM_FERRAMENTA", msg)
        if imagens or "Read" in (ferramentas or []):
            raise ErroLLM(f"'{etapa}' precisa olhar imagens: escolha o Claude Code para a avaliação de materiais.")
        ultimo = ""
        for n in range(1, tentativas + 1):
            t0 = time.time()
            try:
                dados, uso = _perguntar_api(api[0], api[1], prompt, schema, sistema, timeout)
            except ErroLLM:
                raise
            except Exception as e:  # resposta fora do formato ou rede: tenta de novo
                ultimo = f"{type(e).__name__}: {str(e)[:300]}"
                log(f"  LLM {etapa} ({api[0]}): {ultimo[:160]}, tentativa {n}/{tentativas}")
                time.sleep(3 * n)
                continue
            if projeto is not None:
                projeto.custo(etapa, {"modelo": f"{api[0]}:{api[1]}", "segundos": round(time.time() - t0, 1), "tokens": uso})
            return dados
        raise ErroLLM(f"LLM falhou em '{etapa}' após {tentativas} tentativas: {ultimo}")
    # sem CLAUDE.md, memórias, ganchos e servidores MCP do usuário: eram ~10 mil tokens fixos a mais por chamada
    # stream-json: cada passo vira uma linha na saída, o sinal de vida do vigia de silêncio (o json só escrevia no fim);
    # com as mensagens parciais, a resposta longa (roteiro, storyboard) dá sinal a cada pedaço e não parece calada
    args = [_exe(), "-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--json-schema", json.dumps(schema),
            "--model", modelo, "--setting-sources", "", "--strict-mcp-config"]
    sistema = sistema or SISTEMA_CURTO  # o sistema padrão do Claude Code (instruções de programador) não serve aqui
    if imagens:
        import base64
        import mimetypes
        conteudo = [{"type": "image", "source": {"type": "base64", "media_type": mimetypes.guess_type(str(i))[0] or "image/jpeg",
                                                 "data": base64.b64encode(Path(i).read_bytes()).decode()}} for i in imagens]
        prompt = json.dumps({"type": "user", "message": {"role": "user", "content": conteudo + [{"type": "text", "text": prompt}]}}) + "\n"
        args += ["--input-format", "stream-json"]
    ferramentas = ferramentas or []
    args += ["--tools", ",".join(ferramentas)] if ferramentas else ["--tools", ""]
    if ferramentas:
        args += ["--allowedTools", *ferramentas]
    if sistema and len(sistema) > 8000:  # a linha de comando do Windows aceita só 32.767 caracteres
        arq_sis = RAIZ / "cache" / "prompts" / f"sistema_{os.getpid()}_{threading.get_ident()}.md"
        arq_sis.parent.mkdir(parents=True, exist_ok=True)
        arq_sis.write_text(sistema, encoding="utf-8")
        args += ["--system-prompt-file", str(arq_sis)]
    elif sistema:
        args += ["--system-prompt", sistema]
    if pasta:
        args += ["--add-dir", str(pasta)]
    env = dict(os.environ)
    env.pop("ANTHROPIC_API_KEY", None)  # garante uso da assinatura, nunca cobrança por chave

    ultimo = ""
    for n in range(1, tentativas + 1):
        t0 = time.time()
        try:
            p = rodar_com_prazo(args, input=prompt, capture_output=True, text=True, encoding="utf-8",
                               timeout=timeout, cwd=str(pasta) if pasta else None, env=env,
                               silencio=silencio_maximo_s(), rotulo=f"Claude em {etapa}")
        except subprocess.TimeoutExpired as e:
            ultimo = motivo_do_prazo(e, timeout)
            log(f"  LLM {etapa}: {ultimo}, tentativa {n}/{tentativas}")
            raise ErroTempo(ultimo)
        try:
            obj = _resultado(p.stdout)
        except (json.JSONDecodeError, StopIteration):
            ultimo = (p.stderr or p.stdout)[-600:]
            if c := trecho_de_cota(p.stderr or sem_linhas_da_resposta(p.stdout)):  # a saída traz o texto da resposta: fora da busca
                raise ErroCota(c)
            log(f"  LLM {etapa}: resposta ilegível, tentativa {n}/{tentativas}")
            time.sleep(3 * n)
            continue
        if obj.get("is_error") or p.returncode != 0:
            ultimo = str(obj.get("result") or obj.get("subtype") or p.stderr)[-600:]
            if c := trecho_de_cota((obj.get("result") if obj.get("is_error") else "") or obj.get("subtype") or p.stderr):  # sem erro, "result" é a resposta
                raise ErroCota(c)
            if _SEM_LOGIN.search(ultimo):  # login vencido não volta sozinho: 3 tentativas eram tempo perdido
                raise ErroAusente(f"Claude sem login: {ultimo[-200:].strip()}")
            log(f"  LLM {etapa}: erro '{ultimo[:160]}', tentativa {n}/{tentativas}")
            time.sleep(5 * n)
            continue
        dados = obj.get("structured_output")
        if dados is None:
            try:
                dados = json.loads(obj.get("result", ""))
            except Exception:
                ultimo = "sem saída estruturada"
                continue
        if projeto is not None:
            uso, real = obj.get("usage") or {}, obj.get("modelUsage") or {}  # modelUsage: nome completo de quem respondeu
            projeto.custo(etapa, {"modelo": modelo, "segundos": round(time.time() - t0, 1), "custo_referencia_usd": obj.get("total_cost_usd"),
                                  "modelo_real": max(real, key=lambda k: (real[k] or {}).get("outputTokens") or 0) if real else None,
                                  "tokens": sum(int(uso.get(k) or 0) for k in ("input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")),
                                  "tokens_cache_lida": int(uso.get("cache_read_input_tokens") or 0),  # custam 10% dos outros
                                  "tokens_saida": int(uso.get("output_tokens") or 0), "obs": "assinatura Claude; valor é referência de tabela, não cobrança"})
        return dados
    raise ErroLLM(f"LLM falhou em '{etapa}' após {tentativas} tentativas: {ultimo}")
