# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Etapa MÍDIA: caçador + juiz visual + gerador de imagem.

Separação de papéis (cada um com falha própria e registro):
- buscar(): candidatos de bancos (Wikimedia sem chave; Pexels/Pixabay com chave grátis);
- julgar(): o Claude olha as miniaturas e classifica encaixe certo/genérico/errado,
  qualidade e problemas (marca d'água, texto, tela, rosto famoso);
- escolher(): ordem explícita, sem pontuação somada;
- gerar_ia(): imagem gerada com o sufixo do estilo;
- tudo com origem, autor e licença registrados. Imagem só é aceita se decodificar."""
from . import bancos, julgamento, geografia, geracao, reuso, teto_flow, etapa  # noqa: F401  (nesta ordem: cada arquivo só precisa, ao carregar, dos anteriores)
