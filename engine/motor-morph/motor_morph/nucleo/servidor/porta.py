# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Escolha da porta do estúdio: a 4330 pode estar com outra instalação do MOTOR MORPH (ou outro programa)."""
import json

TENTATIVAS = 10  # da porta padrão até ela + 9


def escolher(base: int, livre, minha, tentativas: int = TENTATIVAS):
    """(porta, "minha") se esta instalação já está ligada em alguma; senão (primeira livre, "livre"); senão (None, None).

    Olha a faixa inteira antes de escolher uma livre: a outra instalação pode ter fechado e deixado a porta padrão
    livre com esta ainda ligada na seguinte, e ligar de novo poria dois servidores nos mesmos dados.
    Porta de outro nunca é tocada."""
    primeira = None
    for p in range(base, base + tentativas):
        if livre(p):
            primeira = p if primeira is None else primeira
        elif minha(p):
            return p, "minha"
    return (primeira, "livre") if primeira is not None else (None, None)


def e_minha(porta: int, programa, abrir=None) -> bool:
    """A porta responde com a credencial DESTA instalação e, se disser a pasta do programa, é a desta pasta. Erro = não é minha."""
    import urllib.error
    import urllib.request
    from ..credencial import cabecalho
    try:
        with (abrir or urllib.request.urlopen)(urllib.request.Request(f"http://127.0.0.1:{porta}/api/versao", headers=cabecalho()), timeout=10) as r:
            dados = json.load(r)
            return r.status == 200 and "inicio" in dados and dados.get("programa", str(programa)) == str(programa)
    except urllib.error.HTTPError as e:
        return e.code == 402  # assinatura não conferida: a credencial desta instalação já foi aceita
    except Exception:  # noqa: BLE001
        return False
