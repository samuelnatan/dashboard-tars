# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Tabelas do Reinado isométrico: medidas, as oito casas, cores e telhados (sem numpy, para o exporta ler cedo)."""

ALTO, TH, BEIRAL, OITAO = 52, 4, 6, 5  # andar de cima, espessura do telhado, beiral, sobra no oitão
PORTA = 52  # a moradora tem 57 px de altura: a porta e o térreo crescem para ela caber
X_CASAS, MURO_O = 84, 18  # onde começam as casas; muro oeste (com os portões)

# chave, etapa, largura, fundo, térreo, andares, cumeeira, telhado, parede, recuo, ícone, porta (fração), janelas
FUNCOES = [
    ("escriba", "Roteiro", 84, 60, 78, 2, "y", "ardosia", "reboco", 4, "pena", 0.2, [0.7]),
    ("barda", "Voz", 100, 62, 78, 1, "x", "telha", "reboco", 22, "nota", 0.12, [0.56, 0.84]),
    ("professora", "Direção", 116, 64, 82, 1, "x", "ardosia", "pedra", 14, "sino", 0.62, [0.12, 0.34, 0.88]),
    ("pintora", "Mídias", 92, 60, 78, 1, "y", "palha", "reboco", 14, "paleta", 0.14, []),
    ("copista", "Legenda", 88, 58, 78, 2, "x", "telha", "pedra", 14, "letras", 0.16, [0.68]),
    ("ferreiro", "Render", 104, 62, 78, 1, "x", "ardosia", "pedra", 20, "martelo", 0.1, [0.42]),
    ("cozinha", "Montagem", 108, 66, 78, 2, "x", "telha", "pedra", 16, "panela", 0.12, [0.5, 0.78]),
    ("cartazista", "Miniatura", 80, 56, 76, 1, "y", "palha", "tabua", 14, "quadro", 0.58, [0.18]),
]
CORES_CANAL = ("vermelho", "azul", "verde", "ocre", "roxo", "turquesa", "laranja")
TELHADO_CANAL = ("telha", "ardosia", "palha", "tabuinha", "telha_laranja")
ENTRE_RUAS = 210
REBOCOS = (("reboco", 0.34), ("reboco_ocre", 0.2), ("reboco_branco", 0.2), ("reboco_rosa", 0.15), ("reboco_salvia", 0.11))
CORES_PORTA = ("tabua", "tabua", "verde", "azul", "vermelho", "ocre")
FLORES = (("vermelho", 5), ("ouro", 6), ("roxo", 5), ("papel", 6))

MORADORA = {"escriba": "escriba", "barda": "barda", "professora": "professora", "pintora": "pintora",
            "copista": "copista", "ferreiro": "ferreiro", "cozinha": "cozinheira", "cartazista": "cartazista"}
POSES = {"escriba": (5, 6, 7), "guarda": (3, 5, 6, 7)}  # colunas da folha; a escriba com o pergaminho na frente lê como roupa faltando
POSE = (3, 4, 5, 6, 7)
