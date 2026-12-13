# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Catálogo próprio de estilos visuais para canais faceless.

Cada estilo define: tom do roteiro, preferência de mídia, sufixo de prompt para
imagem gerada, tratamento de cor (parâmetros aplicados na GPU), paleta do motion e da legenda,
e ritmo médio de corte. Textos escritos para este projeto.
"""
from __future__ import annotations

ESTILOS: dict[str, dict] = {
    "documentario": {
        "nome": "Documentário editorial",
        "tom": "jornalístico, claro e envolvente; fatos com fonte; frases curtas",
        "midia": {"estoque": 0.55, "ia": 0.15, "motion": 0.30},
        "prompt_ia": "documentary photograph, natural light, realistic, 35mm, sharp focus, editorial",
        "grade": {"contraste": 1.05, "saturacao": 0.95, "vinheta": 0.25, "grao": 0.0},
        "paleta": {"fundo1": "#0E1116", "fundo2": "#1B2430", "acento": "#F2B134", "texto": "#F5F5F0"},
        "legenda": {"cor": "#FFFFFF", "destaque": "#F2B134"},
        "corte_s": 4.5,
        "factual": True,
    },
    "dark_cinematic": {
        "nome": "Dark cinematográfico",
        "tom": "misterioso, grave, pausado; ganchos de curiosidade a cada bloco",
        "midia": {"estoque": 0.40, "ia": 0.40, "motion": 0.20},
        "prompt_ia": "cinematic dark scene, low key lighting, deep shadows, teal and orange, film grain, anamorphic, moody",
        "grade": {"contraste": 1.15, "brilho": -0.04, "saturacao": 0.8, "balanco": [-0.01, 0.01, 0.04], "vinheta": 0.45, "grao": 0.03},
        "paleta": {"fundo1": "#050608", "fundo2": "#141a22", "acento": "#C8A25A", "texto": "#EDEDED"},
        "legenda": {"cor": "#FFFFFF", "destaque": "#C8A25A"},
        "corte_s": 4.0,
        "factual": True,
    },
    "terror": {
        "nome": "Relatos de terror",
        "tom": "narrativa em primeira ou terceira pessoa, tensão crescente, detalhes sensoriais, pausas dramáticas",
        "midia": {"estoque": 0.15, "ia": 0.75, "motion": 0.10},
        "prompt_ia": "eerie horror atmosphere, found footage look, dim flashlight, fog, unsettling, grainy, desaturated, night",
        "grade": {"contraste": 1.2, "brilho": -0.06, "saturacao": 0.55, "balanco": [-0.01, 0.02, 0.03], "vinheta": 0.55, "grao": 0.05},
        "paleta": {"fundo1": "#030303", "fundo2": "#1a0c0c", "acento": "#B3261E", "texto": "#E8E2D9"},
        "legenda": {"cor": "#F0EDE6", "destaque": "#E0453A"},
        "corte_s": 5.0,
        "factual": False,
    },
    "true_crime": {
        "nome": "Casos reais (true crime)",
        "tom": "sóbrio e respeitoso com as vítimas; cronologia precisa; sem sensacionalismo gráfico",
        "midia": {"estoque": 0.45, "ia": 0.25, "motion": 0.30},
        "prompt_ia": "true crime documentary still, police archive aesthetic, overcast, muted colors, 1990s film photo, evidence",
        "grade": {"contraste": 1.1, "saturacao": 0.7, "balanco": [0.0, 0.0, 0.025], "vinheta": 0.4, "grao": 0.025},
        "paleta": {"fundo1": "#0B0C0E", "fundo2": "#20242B", "acento": "#D64545", "texto": "#F1F1F1"},
        "legenda": {"cor": "#FFFFFF", "destaque": "#FFD84D"},
        "corte_s": 4.5,
        "factual": True,
    },
    "misterio_historico": {
        "nome": "Mistério histórico",
        "tom": "contador de histórias erudito; datas e lugares exatos; contraste entre lenda e evidência",
        "midia": {"estoque": 0.45, "ia": 0.30, "motion": 0.25},
        "prompt_ia": "historical archive photograph, sepia, aged paper texture, 19th century, documentary realism",
        "grade": {"contraste": 1.08, "saturacao": 0.6, "sepia": True, "vinheta": 0.45, "grao": 0.04},
        "paleta": {"fundo1": "#120E09", "fundo2": "#2B2116", "acento": "#D9A441", "texto": "#F3E9D2"},
        "legenda": {"cor": "#F3E9D2", "destaque": "#D9A441"},
        "corte_s": 5.0,
        "factual": True,
    },
    "curiosidades": {
        "nome": "Curiosidades e ciência",
        "tom": "entusiasmado e didático; analogias do cotidiano; números traduzidos em escala humana",
        "midia": {"estoque": 0.45, "ia": 0.15, "motion": 0.40},
        "prompt_ia": "vivid high detail photograph, bright, clean composition, scientific illustration style",
        "grade": {"contraste": 1.05, "saturacao": 1.1, "vinheta": 0.2, "grao": 0.0},
        "paleta": {"fundo1": "#0A1024", "fundo2": "#14306B", "acento": "#3DDC97", "texto": "#FFFFFF"},
        "legenda": {"cor": "#FFFFFF", "destaque": "#3DDC97"},
        "corte_s": 3.5,
        "factual": True,
    },
    "storyboard_2d": {
        "nome": "Histórias ilustradas 2D",
        "tom": "narrativa de ficção envolvente, personagens com nome, diálogo indireto, reviravolta",
        "midia": {"estoque": 0.0, "ia": 0.90, "motion": 0.10},
        "prompt_ia": "2D illustrated storyboard frame, clean ink lines, flat muted colors, cinematic composition, graphic novel",
        "grade": {"contraste": 1.03, "vinheta": 0.25, "grao": 0.0},
        "paleta": {"fundo1": "#14131A", "fundo2": "#2A2838", "acento": "#F28C38", "texto": "#FAF7F0"},
        "legenda": {"cor": "#FFFFFF", "destaque": "#F28C38"},
        "corte_s": 5.0,
        "factual": False,
    },
    "cosmos": {
        "nome": "Cosmos sombrio",
        "tom": "contemplativo e grandioso; escala cósmica; silêncio e espanto",
        "midia": {"estoque": 0.45, "ia": 0.35, "motion": 0.20},
        "prompt_ia": "deep space, nebula, cosmic scale, dark cinematic, ultra detailed, NASA style imagery",
        "grade": {"contraste": 1.12, "brilho": -0.03, "saturacao": 1.05, "vinheta": 0.4, "grao": 0.015},
        "paleta": {"fundo1": "#02030A", "fundo2": "#0D1030", "acento": "#8FB8FF", "texto": "#EEF2FF"},
        "legenda": {"cor": "#FFFFFF", "destaque": "#8FB8FF"},
        "corte_s": 5.0,
        "factual": True,
    },
}


# perfil de busca pré-montado por estilo: vai para a direção; o "evitar" (em inglês, como
# as buscas) orienta o 'evitar' de cada cena, que o filtro negativo da GPU usa (midia.negativos)
PERFIL_BUSCA = {
    "documentario": {"procurar": "lugares, objetos e pessoas reais do assunto, luz natural",
                     "evitar": "cartoon, illustration, vector, clipart, logo, 3d render"},
    "dark_cinematic": {"procurar": "cenas reais de pouca luz, sombra, neblina, chuva, cidade à noite",
                       "evitar": "cartoon, illustration, vector, clipart, logo, happy, party, bright"},
    "terror": {"procurar": "lugares abandonados, corredores, florestas e casas à noite",
               "evitar": "cartoon, illustration, vector, clipart, halloween costume, party, toy"},
    "true_crime": {"procurar": "ruas, fachadas, documentos, polícia e tribunal reais, sem rosto de vítima",
                   "evitar": "cartoon, illustration, vector, clipart, toy, costume"},
    "misterio_historico": {"procurar": "arquivos, mapas antigos, objetos, navios e lugares da época da história",
                           "evitar": "modern, smartphone, laptop, car, drone, cartoon, illustration, vector, clipart"},
    "curiosidades": {"procurar": "o objeto ou fenômeno exato da fala, close e detalhe",
                     "evitar": "clipart, logo, vector"},
    "storyboard_2d": {"procurar": "ilustração do momento da fala", "evitar": "logo, watermark"},
    "cosmos": {"procurar": "imagens reais de telescópio, planetas, nebulosas, foguetes e missões",
               "evitar": "cartoon, clipart, vector, toy, logo"},
}


def perfil_busca(e: dict) -> dict:
    """Perfil do estilo, trocado campo a campo pelo do projeto (busca_perfil) e pelo "o que ver" antigo da tela de busca."""
    base = PERFIL_BUSCA.get(e.get("estilo"), {})
    proj = {k: v for k, v in (e.get("busca_perfil") or {}).items() if v}
    o_que_ver = ((e.get("busca") or {}).get("o_que_ver") or "").strip()
    return {**base, **({"procurar": o_que_ver} if o_que_ver else {}), **proj}


def estilo(chave: str) -> dict:
    if chave not in ESTILOS:
        raise KeyError(f"Estilo '{chave}' não existe. Opções: {', '.join(ESTILOS)}")
    return {"chave": chave, **ESTILOS[chave]}
