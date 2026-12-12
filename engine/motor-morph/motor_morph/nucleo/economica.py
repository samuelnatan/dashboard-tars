# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""IA econômica: vídeo longo de vídeo + foto real com pouco motion, com Codex (GPT),
Antigravity (Gemini) e OpenCode no lugar do Claude na maior parte.

A premissa: essas IAs executam bem instrução detalhada e explícita, mas não criam bem do zero. Então, QUANDO QUEM
RESPONDE NÃO É O CLAUDE, o pedido ganha um reforço (`reforco`): um exemplo completo de entrada → saída certa e, no plano do
roteiro, um MOLDE pronto para preencher (o do canal imitado pelo Mímico, quando o projeto tem; senão um dos três do
MOTOR_MORPH). A direção também manda lotes menores (`LOTE_DIRECAO`). O Claude continua recebendo o pedido de sempre.

O que fica no Claude no preset "economica" (llm.PRESETS): pesquisa na web, conferência de foto, o juiz (no modelo mais
leve) e o motion (nos presets, o Claude forte). Com pouco motion, quem dá movimento são as coreografias de imagem (coreografia.py).
"""
from __future__ import annotations

import re

LOTE_DIRECAO = 30   # takes por pedido de direção quando a IA não é o Claude
# Claude: 60 takes por pedido (decisão do Diretor, 13/11: o menor lote que não perde o 'evitar' sem custar tempo). Medido
# numa direção de 360 takes (Sonnet): 150 → 7,9 min e 220 mil tokens; 90 → 6,7 min e 193 mil; 60 → 6,8 min
# e 248 mil. Os três trouxeram o 'evitar' em todos os planos de mídia; o lote menor responde em ~1 min por pergunta (a
# maior do lote de 150 levou 4,7 min) e perde menos quando a IA cai.
LOTE_DIRECAO_CLAUDE = 60

# ---------------- moldes prontos de roteiro: a IA preenche, não inventa a estrutura ----------------
MOLDES = {
    "lista": ("LISTA (Top N)",
              "1. GANCHO (até 8% do texto): o item mais forte anunciado sem entregar; a promessa do título em uma frase.\n"
              "2. REGRA DA LISTA (3%): o critério da ordem (do menos ao mais impressionante) em uma frase.\n"
              "3. ITENS, do último ao primeiro, um bloco por item, todos do mesmo tamanho: nome do item → o fato principal com "
              "número ou data → um detalhe que quase ninguém sabe → uma frase de passagem para o próximo.\n"
              "4. O NÚMERO 1 (bloco 30% maior): o mesmo desenho, com a virada que justifica ser o primeiro.\n"
              "5. FECHAMENTO (5%): o que os itens têm em comum e uma pergunta para o espectador."),
    "historia": ("HISTÓRIA (um caso do começo ao fim)",
                 "1. GANCHO (até 8%): a cena mais forte do caso, com data e lugar, cortada antes do desfecho.\n"
                 "2. QUEM E ONDE (12%): a pessoa ou o lugar, o que queria, o que estava em jogo.\n"
                 "3. O PROBLEMA (20%): o que deu errado, em ordem, com datas e números.\n"
                 "4. A VIRADA (20%): o fato que muda o que o espectador achava; uma frase curta sozinha antes dela.\n"
                 "5. AS CONSEQUÊNCIAS (25%): o que aconteceu depois, do mais próximo ao mais distante.\n"
                 "6. FECHAMENTO (até 15%): volta à cena do gancho, agora com a resposta, e o que fica."),
    "explicacao": ("EXPLICAÇÃO (como ou por que algo acontece)",
                   "1. GANCHO (até 8%): o CASO REAL mais forte da pesquisa (data, lugar, número), cortado antes do desfecho, e a "
                   "pergunta do título logo depois. Nunca uma cena inventada ou genérica.\n"
                   "2. A RESPOSTA CURTA (7%): a resposta em duas frases, avisando que falta o porquê.\n"
                   "3. PEÇA 1, PEÇA 2, PEÇA 3 (20% cada): cada peça da explicação num bloco: o que é → um exemplo do dia a dia → "
                   "o número ou a fonte que prova → a ligação com a próxima peça.\n"
                   "4. A PROVA QUE DÁ PARA VER (15%): o teste, a imagem ou o caso da pesquisa em que as peças aparecem juntas, "
                   "com data, lugar e número; fecha o caso aberto no gancho.\n"
                   "5. FECHAMENTO (até 10%): a resposta completa em uma frase e o que muda saber disso."),
}


# o vídeo é de filmagem e foto real: o roteiro escolhe, entre os fatos pesquisados, os que dão para MOSTRAR
FATOS_QUE_APARECEM = ("ESCOLHA DOS FATOS: entre os fatos pesquisados, prefira os que dão para MOSTRAR com vídeo ou foto real (um "
                      "teste filmado, um lugar, uma máquina, uma pessoa com nome, um acidente com data). Use os fatos mais fortes "
                      "da pesquisa, com o número e a fonte; regra ou norma só entra junto de um caso que a mostre funcionando.\n")


def molde_do_titulo(titulo: str) -> str:
    """Qual molde pronto serve ao título: número ou "top" = lista; "como/por que/o que é" = explicação; o resto = história."""
    t = (titulo or "").lower()
    if re.search(r"^\s*\d+\s|\btop\s*\d+|\b\d+\s+(coisas|motivos|fatos|lugares|casos|curiosidades|ciudades|cosas|maiores|piores|melhores)\b", t):
        return "lista"
    if re.search(r"\b(como|por que|por qué|porque|o que é|qué es|para que serve)\b", t):
        return "explicacao"
    return "historia"


def molde_do_roteiro(entrada: dict) -> str:
    """O molde que o plano do roteiro segue: o guia do canal imitado (Mímico) se o projeto tem; senão um molde do MOTOR MORPH."""
    from .opcionais import guias_do_projeto
    if any(g.startswith("mimico.") for g in guias_do_projeto(entrada)):
        return ("MOLDE: use a ESTRUTURA do guia do canal imitado (acima) como molde. Preencha cada parte dele com os fatos "
                "pesquisados, na ordem dele; não invente outra estrutura.\n")
    nome, corpo = MOLDES[molde_do_titulo(entrada.get("titulo") or "")]
    return (f"MOLDE DO ROTEIRO: {nome}. Preencha este molde com os fatos pesquisados; NÃO invente outra estrutura. Cada item "
            f"numerado vira uma ou mais 'partes' do plano, na ordem, com o tamanho indicado:\n{corpo}\n{FATOS_QUE_APARECEM}")


# ---------------- exemplos completos (entrada → saída certa), um por tipo de pedido ----------------
EXEMPLOS = {
    "direcao": (
        'EXEMPLO de entrada:\n[0][VR] (5.2s) Em dezoito de maio de mil novecentos e oitenta, o Monte St. Helens explodiu.\n'
        '[1][IG] (4.0s) O magma carrega gases dissolvidos, como água e dióxido de carbono.\n'
        '[2][MI] (3.1s) Morreram cinquenta e sete pessoas.\n'
        'EXEMPLO de saída certa:\n{"takes": [{"id": 0, "descricao": "Coluna de cinza subindo do Monte St. Helens", "funcao": "Abertura", '
        '"busca": ["Mount St. Helens 1980 eruption footage", "volcano ash column", "volcano eruption"], "evitar": ["lava flow Hawaii"], '
        '"frase_chave": "St. Helens explodiu", "assunto": "especifico"}, {"id": 1, "descricao": "Garrafa de refrigerante aberta soltando gás", '
        '"funcao": "Explicação", "busca": ["soda bottle fizzing", "carbonated drink bubbles"], "frase_chave": "gases dissolvidos", '
        '"assunto": "generico", "prompt_ia": "a single glass soda bottle being opened, foam and bubbles rushing out, dark studio '
        'background, side light, close-up, no text"}, {"id": 2, "descricao": "Número de mortos em destaque", "busca": ["memorial candles"], '
        '"frase_chave": "cinquenta e sete mortos", "motion": {"modelo": "numero", "valor": "57", "rotulo": "pessoas morreram", '
        '"evidencia": "Morreram cinquenta e sete pessoas."}}], "epoca_e_lugar": "Washington, EUA, 1980"}\n'
        'Repare: um item por id, na ordem; busca em inglês da mais específica para a mais ampla; motion só com dado que está '
        'LITERAL na fala, copiado em "evidencia".\n'),
    "roteiro.plano": (
        'EXEMPLO de saída certa (para "Como um vulcão entra em erupção", 3.600 caracteres):\n'
        '{"titulo": "Como um vulcão entra em erupção", "promessa": "entender em 3 minutos por que um vulcão explode e outro só escorre", '
        '"gancho": "Dezoito de maio de mil novecentos e oitenta. O lado de uma montanha desaba. E o que estava preso lá dentro sai de uma vez.", '
        '"partes": [{"objetivo": "a resposta curta: gás preso", "pontos": ["magma carrega gás dissolvido", "pressão cai, o gás vira bolha"], '
        '"prende": "mas por que alguns só escorrem?", "caracteres": 700}, {"objetivo": "peça 1: viscosidade", "pontos": ["magma grosso prende o gás", '
        '"comparação com mel e água"], "prende": "e a velocidade?", "caracteres": 900}], "tom": "direto, curioso, sem gíria", '
        '"fechamento": "Gás, viscosidade e velocidade: é isso que decide."}\n'
        'Repare: "caracteres" de cada parte somam o alvo; cada parte tem o que prende até a próxima.\n'),
    "roteiro.parte": (
        'EXEMPLO de saída certa (uma parte de 300 caracteres):\n'
        '{"texto": "O magma não é só rocha derretida. Ele carrega gases dissolvidos, principalmente água e dióxido de carbono. Lá no '
        'fundo, a pressão segura tudo. Quando o magma sobe, a pressão cai. E o gás vira bolha, como num refrigerante aberto. Mas por '
        'que alguns vulcões só escorrem?", "resumo_continuidade": "explicou o gás; falta viscosidade"}\n'
        'Repare: texto pronto para NARRAR (números por extenso, frases curtas, sem título, sem lista, sem markdown), só com fatos '
        'da pesquisa, e termina puxando a parte seguinte.\n'),
    "roteiro.pesquisa": (
        'EXEMPLO de saída certa:\n{"fatos": [{"afirmacao": "A erupção do Monte St. Helens em 18/05/1980 matou 57 pessoas.", '
        '"fonte": "USGS", "link": "https://www.usgs.gov/volcanoes/mount-st.-helens", "confianca": "alta"}]}\n'
        'Repare: uma afirmação por fato, com número e data; fonte com nome; sem opinião.\n'),
    "miniatura": (
        'EXEMPLO de saída certa:\n{"propostas": [{"texto": "57 SEGUNDOS", "ideia": "a cidade pequena diante da coluna de cinza", "prompt_ia": "a massive volcanic ash column rising behind a '
        'small town at dusk, dramatic orange light, subject on the right side, empty dark sky on the left for text, high contrast, no text"}]}\n'
        'Repare: texto de 2 a 4 palavras que NÃO repete o título; prompt em inglês com o sujeito de um lado e espaço vazio do outro.\n'),
}


# ---------------- voz: os guias de humanizar entram sempre e há um passe só de voz depois do roteiro ----------------
GUIAS_DE_VOZ = ("humanizar", "escrita_com_voz")
EXEMPLOS["roteiro.voz"] = (
    'EXEMPLO de entrada:\nÉ importante destacar que o Titanic, com seus duzentos e sessenta e nove metros, era uma verdadeira '
    'obra-prima da engenharia e, sem dúvida alguma, o maior navio do mundo, que acabou afundando em duas horas e quarenta minutos.\n'
    'EXEMPLO de saída certa:\n{"texto_final": "O Titanic tinha duzentos e sessenta e nove metros. Era o maior navio do mundo. E afundou '
    'em duas horas e quarenta minutos.", "mudancas": ["tirei \\"é importante destacar\\", \\"verdadeira obra-prima\\" e \\"sem dúvida alguma\\"", '
    '"uma frase longa virou três curtas"]}\n'
    'Repare: os três fatos (269 metros, maior do mundo, 2 h 40 min) continuam iguais; só mudou o jeito de dizer.\n')
PROIBIDAS = ("nos dias de hoje", "no mundo atual", "cada vez mais", "mas afinal", "é aí que mora", "vale ressaltar", "é importante destacar",
             "sem dúvida alguma", "verdadeira obra-prima", "revolucionário", "divisor de águas", "prepare-se", "você não vai acreditar",
             "mergulhar", "jornada", "além disso", "em suma", "em resumo", "nesse sentido", "vale lembrar", "é fundamental")
_NUMEROS = set("dois duas três quatro cinco seis sete oito nove dez onze doze treze catorze quatorze quinze dezesseis dezessete dezoito dezenove "
               "vinte trinta quarenta cinquenta sessenta setenta oitenta noventa cem cento duzentos trezentos quatrocentos quinhentos "
               "seiscentos setecentos oitocentos novecentos mil milhão milhões bilhão bilhões".split())


def guias_de_voz(entrada: dict | None) -> str:
    """O texto dos guias de voz que o projeto ainda NÃO ligou (ligados já entram pelo caminho de sempre)."""
    from . import cerebro
    ja = {g["id"] for g in cerebro.guias_ligados(entrada or {}, "escrita")}
    textos = [f"=== {g['nome']} ===\n{g['texto']}" for gid in GUIAS_DE_VOZ if gid not in ja and (g := cerebro.guia(gid))]
    return ("GUIAS DE VOZ (siga sempre):\n" + "\n\n".join(textos) + "\n") if textos else ""


def medida_de_voz(texto: str) -> dict:
    """Quanto o texto soa "certinho" (texto de IA): frases de tamanho igual, expressões da lista proibida e adjetivos em fila.
    Serve para comparar antes × depois do passe de voz, e Claude × IA econômica."""
    frases = [f.split() for f in re.split(r"[.!?…]+", texto) if f.split()]
    tam = [len(f) for f in frases] or [0]
    media = sum(tam) / len(tam)
    desvio = (sum((x - media) ** 2 for x in tam) / len(tam)) ** 0.5
    baixo = texto.lower()
    achadas = {x: baixo.count(x) for x in PROIBIDAS if x in baixo}
    return {"frases": len(frases), "palavras_por_frase": round(media, 1), "variacao_do_tamanho": round(desvio, 1),
            "curtas_pct": round(100 * sum(1 for x in tam if x <= 5) / len(tam)), "proibidas": sum(achadas.values()), "quais": sorted(achadas),
            "adjetivos_em_fila": len(re.findall(r"\b\w{4,}, \w{4,} e \w{4,}\b", baixo))}


def _fatos(texto: str) -> set[str]:
    """As marcas de fato de um roteiro narrado: algarismos, números por extenso e nomes próprios (maiúscula no meio da frase)."""
    palavras = re.findall(r"[\wÀ-ÿ]+", texto)
    proprios = {w.lower() for k, w in enumerate(palavras) if w[:1].isupper() and len(w) > 2 and k and not re.search(
        r"[.!?…:]\s*[\"“'(]?$", texto[:texto.find(w, sum(len(x) for x in palavras[:k]))][-4:] or ".")}
    return {w.lower() for w in palavras if w.isdigit() or w.lower() in _NUMEROS} | proprios


def fatos_perdidos(antes: str, depois: str) -> list[str]:
    return sorted(_fatos(antes) - _fatos(depois))


def passe_de_voz(p, texto: str, alvo: int, perguntar, esquema: dict) -> tuple[str, dict | None]:
    """Passe só de voz depois do roteiro pronto, para IA que não é o Claude: uma chamada com o texto e as regras de voz,
    preservando todos os fatos. Se o passe perder um fato ou sair do tamanho, fica o texto de antes (com aviso)."""
    from . import cerebro
    from .cadeia_validada import cadeia
    from .llm import programa
    from .roteiro_modelo import fixo
    if programa(fixo("roteiro.voz", p) or cadeia("escrita", p)[0]) == "claude":
        return texto, None
    regras = "\n\n".join(f"=== {g['nome']} ===\n{g['texto']}" for gid in GUIAS_DE_VOZ if (g := cerebro.guia(gid)))
    antes = medida_de_voz(texto)
    try:
        r = perguntar(
            "PASSE DE VOZ. O roteiro abaixo já está pronto e conferido. Sua única tarefa é mudar o JEITO DE DIZER, frase por frase, "
            "seguindo as regras de voz. NÃO mude a ordem das ideias, NÃO corte nem acrescente fatos. Todo número, data, nome próprio "
            f"e lugar do texto continua lá, escrito do mesmo jeito. Mantenha o tamanho (~{alvo} caracteres com espaços). Devolva o "
            f"roteiro inteiro em 'texto_final' e liste as mudanças.\n\nREGRAS DE VOZ:\n{regras}\n\nROTEIRO:\n{texto}",
            esquema, projeto=p, etapa="roteiro.voz", timeout=1200)
        novo = str(r.get("texto_final") or "").strip()
    except Exception as ex:  # o passe é um acabamento: se falhar, o roteiro conferido segue como está
        p.aviso("VOZ_PASSE_FALHOU", f"o passe de voz não rodou ({str(ex)[:140]}); o roteiro segue sem ele")
        return texto, {"antes": antes, "depois": None, "aplicado": False}
    perdidos = fatos_perdidos(texto, novo)
    if not novo or perdidos or abs(len(novo) - len(texto)) > 0.15 * len(texto):
        p.aviso("VOZ_PASSE_RECUSADO", "o passe de voz " + (f"perdeu fatos ({', '.join(perdidos[:8])})" if perdidos else "mudou demais o tamanho")
                + "; ficou o roteiro de antes")
        return texto, {"antes": antes, "depois": medida_de_voz(novo) if novo else None, "aplicado": False, "perdidos": perdidos[:20]}
    return novo, {"antes": antes, "depois": medida_de_voz(novo), "aplicado": True}


def _exemplo(etapa: str) -> str:
    """O exemplo do tipo de pedido: 'direcao.lote3' → direcao; 'roteiro.parte2' → roteiro.parte."""
    e = re.sub(r"\d+$", "", etapa or "")
    return EXEMPLOS.get(e) or EXEMPLOS.get(e.split(".")[0]) or ""


def reforco(etapa: str, modelo: str, projeto=None) -> str:
    """O que entra a mais no pedido quando quem responde NÃO é o Claude: o molde (no plano do roteiro) e o exemplo completo."""
    from .llm import programa
    if programa(modelo) == "claude":
        return ""
    partes = []
    entrada = getattr(projeto, "entrada", None)
    if (etapa or "").startswith("roteiro.plano") and isinstance(entrada, dict):
        partes.append(molde_do_roteiro(entrada))
    if re.match(r"roteiro\.parte\d*$", etapa or ""):  # escrita: humanizar e escrita com voz sempre ligados para IA que não é o Claude
        v = guias_de_voz(entrada if isinstance(entrada, dict) else None)
        if v:
            partes.append(v)
    ex = _exemplo(etapa)
    if ex:
        partes.append(ex + "Siga o FORMATO do exemplo; o conteúdo é o do pedido acima, nunca o do exemplo.\n")
    return ("\n\n" + "\n".join(partes)) if partes else ""


def lote_da_direcao(projeto=None) -> int:
    """Takes por pedido de direção: 60 para o Claude, 30 para as outras IAs (erram menos com pedido curto)."""
    from .cadeia_validada import cadeia
    from .llm import programa
    try:  # a IA que vai responder de verdade (instalada, quem respondeu), não a primeira da lista
        return LOTE_DIRECAO_CLAUDE if programa(cadeia("direcao", projeto)[0]) == "claude" else LOTE_DIRECAO
    except Exception:  # projeto sem entrada de verdade (teste): o lote de sempre
        return LOTE_DIRECAO_CLAUDE
