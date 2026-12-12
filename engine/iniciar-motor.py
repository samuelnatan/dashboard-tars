"""Sobe o servidor do Motor MORPH importado em loopback, na porta escolhida pelo supervisor do Dashboard.

Fica fora de engine/motor-morph/ (que é gerada). Não altera o motor: só define a porta antes de iniciar.
Variáveis: MOTOR_MORPH_PORTA (obrigatória) e MOTOR_MORPH_DADOS (pasta de dados do motor).
"""
import os
import sys

raiz = os.path.join(os.path.dirname(os.path.abspath(__file__)), "motor-morph")
sys.path.insert(0, raiz)
porta = int(os.environ["MOTOR_MORPH_PORTA"])

from motor_morph.nucleo.servidor import web  # noqa: E402

web.PORTA = porta
web.main(abrir=False)
