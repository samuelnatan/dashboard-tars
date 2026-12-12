# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""O país escrito na etiqueta de uma foto ou vídeo de banco (tabela usada pela conferência de lugar em geografia.py)."""
from __future__ import annotations

import re

# o país escrito na fonte (inglês, espanhol, português e a forma de lá), pelo código que a Commons dá à coordenada.
# Fora ficam as palavras de duplo sentido: "india" (nome de lugar que a contém), "peru" e "cuba" (ave e tina em português),
# "china", "turkey", "georgia", "jersey", e os gentílicos ("Spanish colonial" é de uma cidade colonial)
PAISES_NA_FONTE = {
    "uy": ("uruguay", "uruguai"), "ar": ("argentina",), "br": ("brazil", "brasil"), "cl": ("chile",), "py": ("paraguay", "paraguai"),
    "bo": ("bolivia",), "co": ("colombia",), "ve": ("venezuela",), "ec": ("ecuador", "equador"), "mx": ("mexico", "monterrey"),
    # o estado americano sem o país no rótulo do banco também conta
    "us": ("usa", "united states", "estados unidos", "eeuu", "hawaii", "california", "alaska", "texas", "utah", "arizona"),
    "ca": ("canada",), "es": ("spain", "espana", "espanha"),
    "pt": ("portugal",), "fr": ("france", "francia", "franca"), "it": ("italy", "italia"), "de": ("germany", "alemania", "alemanha", "deutschland"),
    "gb": ("united kingdom", "england", "scotland", "wales", "inglaterra", "escocia", "reino unido"), "ie": ("ireland", "irlanda"),
    "nl": ("netherlands", "holanda", "holland"), "ch": ("switzerland", "suiza"),  # sem "suica": "Suíça brasileira" é apelido de cidade daqui
 "at": ("austria",), "pl": ("poland", "polska", "polonia", "polsce"),
    "cz": ("czech republic", "czechia"), "sk": ("slovakia", "eslovaquia"), "ru": ("russia", "rusia"), "ua": ("ukraine", "ucrania"),  # sem o gentílico: "Ukrainian church" é de uma cidade brasileira
    "jp": ("japan", "japon", "japao"), "au": ("australia",), "nz": ("new zealand",), "za": ("south africa", "sudafrica"),
    # 03/12: os destinos mais comuns de drone e praia nos bancos, que passavam por não estarem na lista
    "th": ("thailand", "tailandia"), "gr": ("greece", "grecia"), "id": ("indonesia",), "hr": ("croatia", "croacia"),
    "no": ("norway", "noruega"), "is": ("iceland", "islandia"), "mv": ("maldives", "maldivas"), "vn": ("vietnam",),
    "ph": ("philippines", "filipinas"), "se": ("sweden", "suecia"), "dk": ("denmark", "dinamarca"), "fi": ("finland", "finlandia"),
    "be": ("belgium", "belgica"), "hu": ("hungary", "hungria"), "ro": ("romania",), "bg": ("bulgaria",), "eg": ("egypt", "egito", "egipto"),
    "ma": ("morocco", "marrocos", "marruecos"), "ke": ("kenya",), "tz": ("tanzania",), "np": ("nepal",), "lk": ("sri lanka",),
    "my": ("malaysia", "malasia"), "sg": ("singapore", "singapura"), "kr": ("south korea", "korea", "coreia"),
    # 04/12 (vídeo brasileiro com arrozal e pasto de outros países): mais destinos de drone dos bancos
    "bd": ("bangladesh",), "mn": ("mongolia",), "pk": ("pakistan", "paquistao"), "kh": ("cambodia", "camboja"), "mm": ("myanmar",),
    "uz": ("uzbekistan",), "kz": ("kazakhstan", "cazaquistao"), "gh": ("ghana",), "ng": ("nigeria",), "et": ("ethiopia", "etiopia"),
    "ug": ("uganda",), "gt": ("guatemala",),  # a Costa Rica fica de fora: é também uma cidade brasileira
}


def escritos(texto: str) -> list[str]:
    """Os nomes de país da tabela que aparecem num texto já sem acento e em minúsculas (ex.: "época e lugar" do vídeo)."""
    return [n for ns in PAISES_NA_FONTE.values() for n in ns if re.search(rf"\b{n}\b", texto)]
