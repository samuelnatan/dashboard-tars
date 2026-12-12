# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Funções que não vêm em toda versão do MOTOR MORPH.

Uma versão sem a função não traz o ARQUIVO dela (o corte é feito na montagem do pacote, ferramentas/montar_beta.py);
nada aqui é chave escondida. O vídeo longo consulta estas peças em todo projeto: com o arquivo presente vale o dele;
ausente, vale o comportamento do vídeo longo sem a função. Toda chamada a um módulo cortável passa por aqui.
"""
from __future__ import annotations

from importlib import import_module

from .util import RAIZ

FORA_DA_VERSAO = "Esta função não faz parte desta versão do MOTOR MORPH."
PACOTES = RAIZ / "motion_pacotes"


# nome curto que o resto do código usa -> onde o arquivo mora (dentro de motor_morph.nucleo); a versão sem o arquivo não o traz
ONDE = {"cortes": "shorts.cortes", "shorts_recorte": "shorts.shorts_recorte", "personagem": "shorts.personagem",
        "blocos3d": "shorts.blocos3d", "capricho": "shorts.capricho", "idiomas_short": "shorts.idiomas_short", "mimico": "mimico.estudo", "mimico_md": "mimico.mimico_md",
        "mimico_dna": "mimico.mimico_dna", "rotas_mimico": "servidor.rotas_mimico"}


def modulo(nome: str):
    """O módulo motor_morph.nucleo.<lugar de nome>, ou None quando esta versão não o traz. Erro de DENTRO de um módulo presente
    não é escondido (só a falta do próprio arquivo, ou da pasta dele, vira None). Importa por nome em texto: o núcleo não
    liga em nada de forma fixa."""
    alvo = f"{__package__}.{ONDE.get(nome, nome)}"
    try:
        return import_module(alvo)
    except ModuleNotFoundError as e:
        if not (e.name and (alvo == e.name or alvo.startswith(e.name + "."))):
            raise
        return None


def exigir(nome: str):
    """O módulo, ou erro claro para a pessoa (função de outra versão chamada por fora da tela)."""
    m = modulo(nome)
    if m is None:
        raise RuntimeError(FORA_DA_VERSAO)
    return m


def etapa(nome_modulo: str, funcao: str):
    """Etapa de produção que só existe com o módulo: carrega na hora de rodar (o registro de etapas não importa nada)."""
    def rodar(p):
        return getattr(exigir(nome_modulo), funcao)(p)
    rodar.__name__ = funcao
    return rodar


# ---- capricho do motion (shorts/capricho.py): sem ele só existe o rápido, que é o dos vídeos longos ----

def caprichos() -> tuple:
    m = modulo("capricho")
    return m.CAPRICHOS if m else ("rapido",)


def etapa_cenas_claude(p):
    """A etapa das cenas do Claude MOTOR MORPH só mexe em Short; sem o arquivo ela não faz nada, como já é no vídeo longo."""
    from .projeto import SEM_EFEITO
    m = modulo("capricho")
    return m.etapa_cenas_claude(p) if m else SEM_EFEITO


# ---- molde de canal estudado (mimico_md): sem ele, o projeto não tem molde e segue o painel dele ----

def pacote_de(entrada: dict) -> str | None:
    m = modulo("mimico_md")
    return m.pacote_de(entrada) if m else None


def guias_do_projeto(entrada: dict) -> list[str]:
    m = modulo("mimico_md")
    return m.guias_do_projeto(entrada) if m else list(entrada.get("guias") or [])


def ritmo_do_projeto(entrada: dict) -> dict:
    m = modulo("mimico_md")
    return m.ritmo_do_projeto(entrada) if m else (entrada.get("ritmo") or {})


def faixa(valor: float) -> tuple[float, float]:
    m = modulo("mimico_md")
    return m.faixa(valor) if m else (valor, valor)


def ajustar_fatias(cenas: list[dict], entrada: dict) -> int:
    m = modulo("mimico_md")
    return m.ajustar_fatias(cenas, entrada) if m else 0


def so_o_estilo_do_mimico(motion: dict) -> dict:
    m = modulo("mimico_md")
    return m.so_o_estilo_do_mimico(motion) if m else motion


def guia_da_direcao(entrada: dict) -> str:
    m = modulo("mimico_md")
    return m.guia_da_direcao(entrada) if m else ""


def partes_do_molde() -> tuple:
    m = modulo("mimico_md")
    return m.PARTES if m else ()


# ---- motores pessoais (estilos de Shorts desta instalação): sem eles, nenhum ----

def motores_pessoais() -> list[dict]:
    m = modulo("motores_pessoais")
    return m.listar() if m else []


def guias_dos_motores() -> dict:
    m = modulo("motores_pessoais")
    return m.guias_roteiro() if m else {}


def versao_do_motor(mid: str) -> str:
    m = modulo("motores_pessoais")
    return m.versao(mid) if m else ""


def voz_do_motor(mid: str) -> str | None:
    m = modulo("motores_pessoais")
    return m.voz_padrao(mid) if m else None


# ---- personagem dos Shorts: sem ele, nenhum personagem ----

def personagens(todos: bool = False) -> list[str]:
    m = modulo("personagem")
    return m.personagens(todos) if m else []


def personagem_padrao() -> str | None:
    m = modulo("personagem")
    return m.personagem_padrao() if m else None
