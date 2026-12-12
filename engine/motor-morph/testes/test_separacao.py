# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""A versão gratuita é outro código, não o programa inteiro com as telas trancadas. Este teste falha se algum arquivo,
import, rota ou tela de função da versão Pro aparecer nesta pasta, e também se o programa aceitar criar um Short ou um
corte quando a lista de cortes (beta_cortes.json) é ignorada. As conferências são as de ferramentas/auditar_separacao.py.

Rodar, na raiz do programa: python -m unittest testes.test_separacao"""
import sys
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "ferramentas"))
import auditar_separacao  # noqa: E402

VERSAO = RAIZ / "VERSAO.txt"
GRATUITA = VERSAO.is_file() and VERSAO.read_text(encoding="utf-8").startswith("MOTOR MORPH Gratuito")


@unittest.skipUnless(GRATUITA, "só vale na pasta da versão gratuita (a versão completa tem as funções pagas de propósito)")
class Separacao(unittest.TestCase):
    def test_nada_da_versao_pro_esta_aqui(self):
        for nome, falhas in auditar_separacao.conferir(RAIZ):
            with self.subTest(nome):
                self.assertEqual(falhas, [], nome)


if __name__ == "__main__":
    unittest.main()
