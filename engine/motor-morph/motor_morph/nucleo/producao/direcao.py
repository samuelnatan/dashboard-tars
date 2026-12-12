# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Etapa DIREÇÃO: divide a narração em cenas e decide o visual de cada uma.

1. Corta a fala em trechos de ~N segundos respeitando frases e vírgulas (tempos reais).
2. O diretor (LLM) agrupa trechos em cenas e escolhe para cada uma:
   - 'estoque': filmagem/foto real de banco (busca em inglês),
   - 'ia': imagem gerada (prompt em inglês, o estilo é somado depois),
   - 'motion': animação própria com dados tirados da fala.
3. Validação local: cobertura total da timeline sem buracos; dados de motion
   precisam de evidência literal na fala, senão viram 'palavra_chave'.
"""
from __future__ import annotations

import re
import shutil
import time
import unicodedata
from collections import Counter
from pathlib import Path

from ..estilos import estilo
from . import diretor
from ..config import cfg
from ..llm import perguntar
from .roteiro import _FONTE, _ORIGEM, _SITE
from .ritmo import FIM_FRASE, RITMOS, TETO_PLANO_S, TIPOS, cobertura, plano, sobreposicoes, validar
from ..util import PROGRAMA, RAIZ, REFS_REPOS, RESPIRO_S, gravar_json, guia_pacote, ler_json, log, sha

# ---- Cérebro da direção (D01–D06): guias de guias/direcao (vão no pacote; a cópia de fora deixou de ser lida, 04/12), quando a escolha pede ----
DIRECTOR = Path(rf"{REFS_REPOS}\Cérebro\2. Motion Design\DirectorSKILL")  # só as referências de diretor (opcionais, fora do git)
GUIAS = {  # id: (função, nome, arquivo, quando entra)
    "storyboard": ("D03", "Storyboard para motores de vídeo por código", guia_pacote("direcao/storyboard.md"), "sempre que a direção planeja as cenas"),
    "camera": ("D01", "Linguagem de câmera", guia_pacote("direcao/camera.md"), "câmera: variar planos ligado ou takes descritos"),
    "luz": ("D01", "Luz e cor", guia_pacote("direcao/luz.md"), "universo das cenas preenchido"),
    "continuidade": ("D02", "Bíblia de continuidade", guia_pacote("direcao/continuidade.md"), "personagens consistentes ligados"),
    "composicao": ("D06", "Composição de explicações", guia_pacote("direcao/composicao.md"), "motion acima de 0%"),
    "acoes_fala": ("D06", "Ações sincronizadas com palavras", guia_pacote("direcao/acoes-fala.md"), "motion acima de 0%"),
    "relogio": ("D06", "Sincronização pela narração", guia_pacote("direcao/relogio.md"), "motion acima de 0%"),
    "genero": ("REF", "Gramática do gênero", guia_pacote("direcao/genero.md"), "marcada em Configurar guias de direção"),
    "montagem": ("REF", "Direção de montagem", guia_pacote("direcao/montagem.md"), "marcada em Configurar guias de direção"),
    "falhas": ("REF", "Diagnóstico de falhas visuais", guia_pacote("direcao/falhas.md"), "marcada em Configurar guias de direção"),
    "producao": ("REF", "Organização da produção", guia_pacote("direcao/producao.md"), "marcada em Configurar guias de direção"),
}
REFS_OPCIONAIS = ("genero", "montagem", "falhas", "producao")
LIMITE_GUIA = 16000  # shortcut: guias longos entram só no começo (16 mil caracteres); se a direção pedir mais, trocar por trechos escolhidos por assunto


def _juntar(ts) -> str:
    """Palavras do tempo → texto da cena; os trechos em japonês e chinês se juntam sem espaço."""
    ts = list(ts)
    return ("" if ts and re.search(r"[\u3040-\u30ff\u3400-\u9fff]", ts[0]) else " ").join(ts)


def diretores() -> list[dict]:
    """Os 20 arquivos director_styles (D01): só o escolhido entra no pedido."""
    pasta = DIRECTOR / "references" / "director_styles"
    arqs = sorted(pasta.glob("[0-9][0-9]_*.md")) if pasta.exists() else []
    return [{"id": a.stem, "nome": a.stem[3:].replace("_", " ").title()} for a in arqs]


def guias_escolhidos(e: dict, motion_pct: float) -> list[str]:
    cam, ref = e.get("camera") or {}, e.get("direcao_ref") or {}
    ids = ["storyboard"]
    if cam.get("variar", True) or cam.get("takes"):
        ids.append("camera")
    if cam.get("escopo"):
        ids.append("luz")
    if e.get("personagens"):
        ids.append("continuidade")
    if motion_pct > 0:
        ids += ["composicao", "acoes_fala", "relogio"]
    return ids + [k for k in REFS_OPCIONAIS if k in (ref.get("refs") or [])]


def ler_guias(e: dict, motion_pct: float, p=None) -> tuple[str, list[dict]]:
    """Texto dos guias para o pedido + registro (qual arquivo, versão, tamanho, se foi cortado)."""
    ref = e.get("direcao_ref") or {}
    itens = [(k, *GUIAS[k][:3]) for k in guias_escolhidos(e, motion_pct)]
    if ref.get("diretor"):
        itens.append(("diretor", "D01", f"Referência de diretor: {ref['diretor']}", DIRECTOR / "references" / "director_styles" / f"{ref['diretor']}.md"))
    partes, reg = [], []
    for k, fn, nome, arq in itens:
        try:
            txt = arq.read_text(encoding="utf-8", errors="replace")
        except OSError:
            reg.append({"id": k, "funcao": fn, "nome": nome, "caminho": str(arq), "erro": "arquivo não encontrado"})
            if p is not None:
                p.aviso("GUIA_AUSENTE", f"Guia de direção '{nome}' não encontrado: {arq}")
            continue
        reg.append({"id": k, "funcao": fn, "nome": nome, "caminho": str(arq), "versao": sha(txt)[:12],
                    "modificado": time.strftime("%Y-%m-%d %H:%M", time.localtime(arq.stat().st_mtime)),
                    "caracteres": len(txt), "truncado": len(txt) > LIMITE_GUIA})
        partes.append(f"=== {fn} · {nome} ===\n{txt[:LIMITE_GUIA]}")
    if (ref.get("guia_md") or "").strip():
        txt = ref["guia_md"]
        reg.append({"id": "guia_md", "funcao": "USUARIO", "nome": ref.get("guia_md_nome") or "guia .md do usuário",
                    "caminho": "projeto (direcao_ref.guia_md)", "versao": sha(txt)[:12], "caracteres": len(txt), "truncado": False})
        partes.append(f"=== Guia do usuário · {ref.get('guia_md_nome') or 'guia .md'} ===\n{txt}")
    sistema = ("Guias de direção escolhidos para este projeto (referência de método; as regras do pedido e as escolhas do usuário "
               "têm prioridade; não imponha regras dos guias que contradigam o pedido, como duração fixa de plano ou proibição de texto):\n\n"
               + "\n\n".join(partes)) if partes else ""
    return sistema, reg

MODELOS_MOTION = {
    "palavra_chave": "frase de impacto curta (2-6 palavras) em destaque",
    "numero": "um número grande contando até o valor, com rótulo",
    "data": "ano ou data em destaque com rótulo do acontecimento",
    "citacao": "citação literal entre aspas com autor",
    "lista": "título + até 4 itens curtos que aparecem um a um",
    "comparacao": "duas barras comparando dois valores numéricos",
    "local": "nome de lugar em destaque com detalhe (país, ano)",
}

# Índice dos tipos de motion para a direção: id | papel na narrativa | faixa de palavras | para que serve | quando não
# usar. Uma linha por tipo, que cabe em qualquer contexto; as palavras são as que a janela da fala leva (motor_morph/nucleo/producao/leitura.py)
INDICE_MOTION = {
    "palavra_chave": ("ênfase", "2–6 palavras", "fala com número, data, lista ou citação (use o tipo do dado)"),
    "numero": ("dado", "1–6 palavras", "fala que não diz o número; opinião ou palpite de quem fala"),
    "data": ("dado no tempo", "1–6 palavras", "fala que não diz o ano ou a data"),
    "citacao": ("voz de alguém", "4–14 palavras", "ninguém é citado; frase longa demais para o tempo da fala"),
    "lista": ("enumeração", "4–12 palavras", "menos de 3 itens ditos na fala"),
    "comparacao": ("contraste", "4–8 palavras", "faltam os dois valores na fala"),
    "local": ("onde", "1–5 palavras", "fala que não cita o lugar"),
}


def indice_motion(fora=()) -> str:
    """Os tipos de motion como vão para a IA da direção: uma linha por tipo."""
    return "\n".join(f"- {k} | {INDICE_MOTION[k][0]} | {INDICE_MOTION[k][1]} | {v} | não usar: {INDICE_MOTION[k][2]}"
                     for k, v in MODELOS_MOTION.items() if k not in fora)


TELA = "aparece na tela: no idioma da fala (o do vídeo), nunca traduzido para o português"
S_CENAS = {
    "type": "object",
    "properties": {"cenas": {"type": "array", "items": {"type": "object", "properties": {
        "de": {"type": "integer"}, "ate": {"type": "integer"},
        "tipo": {"type": "string", "enum": ["estoque", "ia", "motion"]},
        "descricao": {"type": "string", "description": "o que aparece na tela, em português"},
        "funcao": {"type": "string", "description": "função da cena na história, 1-3 palavras em português (ex.: Abertura, Contexto, Explicação, Exemplo, Virada, Conclusão)"},
        "busca": {"type": "array", "items": {"type": "string"}, "description": "2-3 buscas curtas em inglês para banco de imagens, da mais específica para a mais ampla (sempre, também serve de reserva)"},
        "duas_ideias": {"type": "boolean", "description": "true se a fala liga ou compara duas coisas (X é Y, X como Y, antes/depois, X contra Y)"},
        "evitar": {"type": "array", "items": {"type": "string"}, "description": "1-3 coisas em inglês que NÃO podem aparecer (o engano provável, ex.: 'velociraptor alone', 'video game')"},
        "pessoa": {"type": "string", "description": "nome completo da pessoa que a fala cita pelo nome ou cuja fala reproduz (ex.: 'Alberto Santos Dumont'); omita se a fala não cita ninguém pelo nome"},
        "lugar": {"type": "string", "description": "só em vídeo sobre lugares: o nome do lugar de que a fala trata (cidade, bairro, rio, prédio), como se escreve lá (ex.: 'Ouro Preto', 'San Miguel de Allende'); no trecho do roteiro sobre uma cidade, essa cidade, mesmo quando a fala é de assunto geral (preço, aposentadoria, clima, saúde): a imagem será da cidade do trecho; fora do trecho de uma cidade (abertura, fecho), a região ou o país do vídeo; omita só em vídeo que não é sobre lugares"},
        "frase_chave": {"type": "string", "description": "2 a 5 palavras completas que resumem a fala (reserva em motion), no idioma da fala"},
        "preferir_video": {"type": "boolean"},
        "passado": {"type": "boolean", "description": "true só se a fala é lembrança ou flashback de algo que já passou"},
        "obra": {"type": "string", "description": "só em vídeo de análise de UM quadro (o pedido traz o MAPA DA OBRA): o id da região "
                 "do mapa de que a fala trata (ex.: 'R3'), 'inteira' se fala do quadro todo, ou 'contexto' se a fala cita OUTRA "
                 "coisa (o pintor, o museu, outra obra, um documento, um lugar). Na dúvida, 'inteira'."},
        "prompt_ia": {"type": "string", "description": "prompt em inglês, detalhado: sujeito com a quantidade (a single...), pose, lugar, época, luz, enquadramento; sem texto na imagem"},
        "motion": {"type": "object", "properties": {
            "modelo": {"type": "string", "enum": list(MODELOS_MOTION)},
            "texto": {"type": "string", "description": TELA}, "valor": {"type": "string", "description": TELA},
            "rotulo": {"type": "string", "description": TELA}, "autor": {"type": "string", "description": TELA},
            "itens": {"type": "array", "items": {"type": "string"}, "description": TELA},
            "valor_b": {"type": "string", "description": TELA}, "rotulo_b": {"type": "string", "description": TELA},
            "evidencia": {"type": "string", "description": "trecho LITERAL da fala que sustenta os dados"}},
            "required": ["modelo", "evidencia"]},
    }, "required": ["de", "ate", "tipo", "descricao", "busca", "frase_chave"]}},
        "epoca_e_lugar": {"type": "string", "description": "época e lugar do vídeo, ex.: 'Escócia, 1900' (para o juiz visual)"}},
    "required": ["cenas", "epoca_e_lugar"],
}
_CAMPOS_CENA = S_CENAS["properties"]["cenas"]["items"]["properties"]
LIGA = re.compile(r"\b(são|é|virou|viraram|descendem|descende)\b", re.I)          # "as aves são dinossauros"
COMPARA = re.compile(r"\b(contra|versus|em vez de|parecid[oa]s? com|igual a|maior que|menor que)\b", re.I)


def liga_duas(fala: str) -> bool:
    """Reserva sem IA da marca 'duas_ideias' (a da direção vale primeiro): frase curta "X é/são Y" (até 7 palavras) ou
    comparação explícita. Essas cenas vão sempre ao juiz Claude. shortcut: por palavra; a direção marca o resto."""
    return any((LIGA.search(f) and len(f.split()) <= 7) or COMPARA.search(f) for f in re.split(r"(?<=[.!?])\s+", fala or ""))


REGRAS_SENTIDO = (  # prova dos dinossauros (10/11): "o match do sentido das coisas" reprovou
    "- Leia a FALA INTEIRA do take, não só a primeira palavra. Se ela liga duas coisas (X é Y, X virou Y, X contra Y, "
    "antes e depois), o visual mostra AS DUAS juntas no mesmo quadro (ex.: 'as aves são dinossauros' = uma galinha ao lado "
    "de um esqueleto de dinossauro, nunca um velociraptor sozinho).\n"
    "- Jogo, animação, desenho animado ou captura de jogo (Minecraft etc.) só quando o assunto do vídeo É o jogo.\n"
    "- 'busca': a primeira é a mais específica (o nome exato), a última a mais ampla (a categoria). "
    "'evitar': o engano provável que o banco ou o gerador trariam para essa fala. "
    "'duas_ideias': true quando a fala liga ou compara duas coisas.\n"
    # buscas sem o lugar ("small town street empty") trouxeram farmácia brasileira e beco asiático para um vídeo de outro país
    "- Vídeo sobre um lugar (país, cidade, região): a busca de rua, casa, comércio, placa, gente e paisagem leva o nome do "
    "lugar em inglês (ex.: 'Portugal small town street'), e o 'evitar' dessas cenas começa por 'foreign country signs'.\n"
    # a busca "mayor speaking press conference" trouxe um prefeito dos EUA para a fala de uma autoridade de outro país
    "- Fala que cita alguém pelo nome ou reproduz o que alguém disse: escreva o nome em 'pessoa'. A busca dessa cena é o "
    "NOME da pessoa (1ª busca) e depois o LUGAR ou o OBJETO ligado a ela (o prédio, a cidade, o atril vazio). Nunca busque "
    "'official speaking', 'press conference', 'politician' ou outro cargo genérico: isso traz o rosto de outra pessoa.\n"
    # regra de edição: canal de lugar mostra vídeo e imagem DO lugar; foto genérica ou de outro lugar é
    # falha. Num vídeo de teste de cidades 58% do tempo de tela era de planos que nem pediam um lugar (mãos, lupa, caderno)
    "- Vídeo sobre lugares (cidades, bairros, uma região, um país): quem assiste quer ver as casas, as ruas e a paisagem "
    "de lá. Em 'lugar' vai o nome do lugar de que a fala trata: o que ela cita ou, no trecho do roteiro sobre uma cidade, "
    "essa cidade, mesmo quando a frase não repete o nome; o país quando a fala é do país inteiro. As buscas dessa cena "
    "descrevem o que aparece NESSE lugar, com o nome dele (ex.: 'Ouro Preto main square', 'Ouro Preto hillside street'). Nunca peça "
    "uma cena genérica ('small town street', 'hands writing notebook') para cobrir a fala de um lugar com nome. Só fica "
    "sem 'lugar' a fala que não é de lugar nenhum (uma ideia, um número, um objeto).\n")
# Mídia certa para cada frase: o que a fala trata decide entre vídeo e imagem.
REGRA_ASSUNTO = ("- 'assunto': 'especifico' quando a fala trata de UMA pessoa, lugar, evento ou coisa exata (tem nome próprio ou "
                 "é única: 'o Monte St. Helens', 'Karl von Drais'); 'generico' quando é uma categoria ou ideia (uma floresta, "
                 "dinheiro, medo); 'antigo' quando é específico mas de uma época SEM filmagem (antes de ~1900: não existe "
                 "vídeo real disso). Específico pede VÍDEO real; genérico e antigo pedem IMAGEM.\n")
_CAMPO_ASSUNTO = {"type": "string", "enum": ["especifico", "generico", "antigo"]}


def material_por_assunto(material: str, assunto: str | None, tipos: dict, dur: float) -> str:
    """A regra em código: assunto ESPECÍFICO = vídeo real; assunto GENÉRICO = imagem. Só troca entre os materiais que o
    painel deixou marcados; motion e vídeo gerado não mudam; plano longo demais para foto continua vídeo."""
    if material not in ("video_real", "imagem_real", "imagem_gerada"):
        return material
    if assunto == "especifico" and tipos.get("video_real"):
        return "video_real"
    # "antigo" (12/11): uma história do século 19 pedia vídeo de coisa que nunca foi filmada e caía em foto de plano longo
    if assunto in ("generico", "antigo") and material == "video_real":
        img = max((k for k in ("imagem_gerada", "imagem_real") if tipos.get(k)), key=lambda k: tipos[k], default=None)
        if img and dur <= TETO_PLANO_S[img] + 0.5:
            return img
    return material


S_TAKES = {  # painel dos vídeos longos: o material e o tempo de cada take já vêm decididos; a IA só diz o que aparece
    "type": "object",
    "properties": {"takes": {"type": "array", "items": {"type": "object", "properties": {
        "id": {"type": "integer"},
        "de": {"type": "integer", "description": "só ao dividir o take: número da frase ‹n› em que esta parte começa (a primeira parte é 0)"},
        "assunto": _CAMPO_ASSUNTO,
        **{k: _CAMPOS_CENA[k] for k in ("descricao", "funcao", "busca", "evitar", "pessoa", "lugar", "duas_ideias", "frase_chave", "passado", "prompt_ia", "motion", "obra")}},
        "required": ["id", "descricao", "busca", "frase_chave"]}},
        "epoca_e_lugar": S_CENAS["properties"]["epoca_e_lugar"]},
    "required": ["takes", "epoca_e_lugar"],
}
SIGLAS = {"video_real": "VR", "imagem_real": "IR", "imagem_gerada": "IG", "video_gerado": "VG", "motion_inteiro": "MI"}
DIRETOR_MOTION = PROGRAMA / "guias" / "diretor_motion"


def guia_diretor_motion(e: dict) -> tuple[str, list[dict]]:
    """Diretor de motion em .md (aprovado em 03/11): o núcleo e o arquivo do formato. Quem chama só pede quando há motion.
    shortcut: cinematografia-ia.md fica de fora até o Google Flow entrar (ele só vale para plano gerado no Flow)."""
    partes, reg = [], []
    for nome in ("diretor-motion.md", "formato-shorts.md" if e.get("formato") == "9:16" else "formato-longo.md"):
        arq = DIRETOR_MOTION / nome
        if arq.exists():
            txt = arq.read_text(encoding="utf-8")
            partes.append(f"=== Diretor de motion · {nome} ===\n{txt}")
            reg.append({"id": nome, "funcao": "MOTION", "nome": f"Diretor de motion ({nome})", "caminho": str(arq),
                        "versao": sha(txt)[:12], "caracteres": len(txt), "truncado": False})
    if not partes:
        return "", reg
    return ("O diretor de motion abaixo decide onde o motion entra, o texto dele e a palavra em que entra; a cena exata da "
            "biblioteca é escolhida depois, no render. Responda só no JSON pedido.\n\n" + "\n\n".join(partes)), reg


def para_painel(r: dict, e: dict) -> dict:
    """Vídeo longo ainda com o painel antigo: as escolhas antigas viram caixinhas (mesma mistura, mesmo motion)."""
    if r.get("tipos"):
        return r
    b = e.get("busca") or {}
    real = 100 if b.get("origem") == "real" else 0 if b.get("origem") == "gerada" else int(b.get("real_pct", 40))
    cena = r.get("modo") == "cena"
    motion = int(r.get("motion_pct", 0)) if cena else 0
    tipos = {"video_real": (100 - motion) * real / 100, "imagem_gerada": (100 - motion) * (100 - real) / 100, "motion_inteiro": motion}
    rapidos, lentos = ("ultra_rapido", "rapido", "filmagem_rapido"), ("lento", "muito_lento", "turtle")
    return {**r, "tipos": {k: v for k, v in tipos.items() if v},
            "sobre_min": 0 if cena or not r.get("motion_pct") else round(60 / float(r.get("cada_s") or 10), 1),
            "ritmo": "rapido" if r.get("ritmo") in rapidos else "lento" if r.get("ritmo") in lentos else "intercalado",
            "abertura_s": 60 if r.get("inicio_animado") else 0}


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s.lower()).encode("ascii", "ignore").decode()
    return " ".join(re.sub(r"[^a-z0-9 ]+", " ", s).split())


def _contem(trecho: str, evidencia: str) -> bool:
    b = _norm(evidencia)
    return bool(b) and b in _norm(trecho)


GANCHO_CORTE_S = 2.2   # abertura montada: uma imagem nova a cada ~2,2 s


def fim_do_gancho(texto: str, palavras: list[dict], duracao: float) -> float:
    """Fim (s) do 1º parágrafo do roteiro, que é o gancho, se ele couber em 1/4 do vídeo e em 75 s; senão 0."""
    par = [b for b in re.split(r"\n\s*\n", texto.strip()) if b.strip()]
    k = len(par[0].split()) if len(par) > 1 else 0
    if not 0 < k < len(palavras):
        return 0.0
    fim = palavras[k - 1]["fim"]
    return fim if fim <= min(75.0, duracao / 4) else 0.0


GANCHO_REAL_S = 15.0  # os primeiros segundos em que o material real do lugar vale mais que a imagem gerada


def gancho_real(cenas: list[dict], tipos: dict) -> int:
    """Gancho com o lugar de verdade (teste da Beta 2, 22/11: a 1.ª foto real do lugar veio aos 27 s). A
    imagem gerada dos primeiros GANCHO_REAL_S com 'lugar' vira foto real: a mídia busca o lugar antes (uma busca a mais,
    só no gancho) e, sem foto dele, cai na reserva do lugar, que inclui a imagem gerada. Só com material real no painel."""
    if not (tipos.get("video_real") or tipos.get("imagem_real")):
        return 0
    trocadas = [c for c in cenas if c["ini"] < GANCHO_REAL_S and c.get("lugar") and c.get("material") == "imagem_gerada"]
    for c in trocadas:
        c.update(tipo="estoque", material="imagem_real", preferir_video=False, gancho_real=True)
    return len(trocadas)


def cartoes_de_item(cenas: list[dict], palavras: list[dict], idioma: str = "pt") -> list[dict]:
    """Vídeo de lista: cada "Número N: Nome" do roteiro abre o item com uma cena-cartão própria
    (motion 'titulo': o #N e o nome), cortando a cena em que cai. Só regra, sem IA; precisa de 3 itens ou mais."""
    from .. import idioma_tela
    from . import leitura
    lim = lambda w: re.sub(r"[^\wÀ-ÿ]", "", w)  # noqa: E731
    itens = []
    for k in range(len(palavras) - 2):
        inicio = k == 0 or re.search(r"[.!?…:]$", palavras[k - 1]["t"])
        if inicio and lim(palavras[k]["t"]).lower() in ("numero", "número", "number", "numer") and lim(palavras[k + 1]["t"]).isdigit():
            fim = next((j for j in range(k + 2, min(k + 9, len(palavras))) if re.search(r"[.,:;!?…]$", palavras[j]["t"])), k + 4)
            nome = " ".join(palavras[j]["t"] for j in range(k + 2, min(fim + 1, len(palavras)))).strip(" .,:;!?…")
            itens.append((k, fim, int(lim(palavras[k + 1]["t"])), nome or palavras[k + 1]["t"]))
    if len(itens) < 3:
        return cenas
    out, cortes = [], {k: (k, fim, n, nome) for k, fim, n, nome in itens}
    for c in cenas:
        pedacos, ini_i = [], c["i0"]
        for k in sorted(x for x in cortes if c["i0"] <= x <= c["i1"]):
            k, fim, n, nome = cortes[k]
            fim_card = min(c["i1"], max(fim, k + 1))
            # O cartão durava só o "Número N: Nome" falado: em vídeo de lugares (12/11) 6 dos 10 ficaram com 0,9 a
            # 2,1 s, menos que a entrada do texto. Ele se estende pelas palavras seguintes da mesma cena até dar para ler
            nome = leitura.encurtar(nome, 0, 6)  # até 6 palavras de conteúdo, inteiras (antes: 40 letras, no meio da palavra)
            precisa = leitura.ENTRADA_S + leitura.tempo_de_leitura(f"{nome} {n}") + leitura.RESPIRO_S
            while fim_card < c["i1"] and palavras[fim_card]["fim"] - palavras[k]["ini"] < precisa:
                fim_card += 1
            if k > ini_i:
                pedacos.append(dict(c, i0=ini_i, i1=k - 1))
            pedacos.append(dict(c, i0=k, i1=fim_card, tipo="motion", material="motion_inteiro", descricao=f"cartão do item {n}",
                                motion={"modelo": "titulo", "texto": nome, "rotulo": idioma_tela.fixo("Número {}", idioma, n), "evidencia": ""}))
            ini_i = fim_card + 1
        if ini_i <= c["i1"]:
            pedacos.append(dict(c, i0=ini_i, i1=c["i1"]))
        out += pedacos or [c]
    for n, c in enumerate(out):  # tempos e fala de cada pedaço a partir das palavras
        c.update(n=n, ini=round(palavras[c["i0"]]["ini"] if c["i0"] else 0.0, 3),
                 fala=_juntar(w["t"] for w in palavras[c["i0"]:c["i1"] + 1]))
    for a, b in zip(out, out[1:]):
        a["fim"] = b["ini"]
    out[-1]["fim"] = cenas[-1]["fim"]
    for c in out:
        c["dur"] = round(c["fim"] - c["ini"], 3)
    return out


def trechos(palavras: list[dict], alvo_s: float, gancho_fim: float = 0.0) -> list[dict]:
    """Corta em trechos de ~alvo_s, preferindo fim de frase, depois vírgula. No gancho, trechos curtos que terminam
    exatamente no fim dele."""
    out, i0 = [], 0
    n = len(palavras)
    for i, w in enumerate(palavras):
        dur = w["fim"] - palavras[i0]["ini"]
        alvo = GANCHO_CORTE_S if palavras[i0]["ini"] < gancho_fim else alvo_s
        fim_frase = bool(re.search(r"[.!?…。！？]['\"”»)」』）]?$", w["t"]))
        virgula = w["t"].endswith((",", ";", ":", "、"))
        ultimo = i == n - 1 or (gancho_fim and w["fim"] == gancho_fim)
        if ultimo or (fim_frase and dur >= alvo * 0.6) or (virgula and dur >= alvo * 1.2) or dur >= alvo * 1.9:
            out.append({"id": len(out), "i0": i0, "i1": i, "ini": palavras[i0]["ini"], "fim": w["fim"],
                        "texto": _juntar(palavras[k]["t"] for k in range(i0, i + 1))})
            i0 = i + 1
    # timeline contínua: cada trecho vai até o início do próximo; o primeiro começa em 0
    for a, b in zip(out, out[1:]):
        a["fim"] = b["ini"]
    if out:
        out[0]["ini"] = 0.0
    return out


def _conferir_motion(c: dict, texto: str, p, n: int, dur: float | None = None) -> None:
    """Cena inteira ou sobreposição: o dado precisa estar na fala, senão vira palavra-chave. Com `dur` (a janela da
    fala, em segundos), o texto também precisa caber no tempo de leitura: o que não cabe é encurtado ou recusado
    (motor_morph/nucleo/producao/leitura.py), nunca cortado calado na tela."""
    m = c.get("motion")
    if m and m.get("modelo") not in MODELOS_MOTION and m.get("modelo") != "titulo":
        # tipo que não existe é recusado, nunca adivinhado: antes passava calado e o render punha numa cena qualquer
        p.aviso("MOTION_TIPO_RECUSADO", f"cena {n}: o tipo de motion '{m.get('modelo')}' não existe (existem: {', '.join(MODELOS_MOTION)}); "
                "virou palavra-chave")
        c["motion"] = {"modelo": "palavra_chave", "texto": str(m.get("texto") or c.get("frase_chave") or "").strip()
                       or " ".join(texto.split()[:5]), "evidencia": ""}
    m = c.get("motion")
    if m and m.get("modelo") in ("numero", "data", "citacao", "comparacao", "local", "lista") and not _contem(texto, m.get("evidencia", "")):
        p.aviso("MOTION_SEM_EVIDENCIA", f"cena {n}: '{m.get('modelo')}' sem evidência na fala; virou palavra-chave")
        c["motion"] = {"modelo": "palavra_chave", "texto": (m.get("texto") or m.get("rotulo") or "").strip()
                       or " ".join(texto.split()[:5]), "evidencia": ""}
    m = c.get("motion")
    from . import sinais
    if m and m.get("modelo") in ("numero", "data", "comparacao") and sinais.opiniao(sinais.frase_com(texto, str(m.get("evidencia") or ""))):
        # nunca cartão de dado em opinião: "creo que debe haber unos mil" é palpite de quem fala, não dado
        p.aviso("MOTION_OPINIAO", f"cena {n}: '{m.get('modelo')}' numa fala de opinião; virou palavra-chave")
        c["motion"] = {"modelo": "palavra_chave", "texto": str(c.get("frase_chave") or "").strip() or " ".join(texto.split()[:5]), "evidencia": ""}
    m = c.get("motion")
    from .linha_pecas import _PRECISA  # o que cada modelo precisa para não aparecer vazio na tela
    falta = [k for k in _PRECISA.get((m or {}).get("modelo"), ()) if not str(m.get(k) or "").strip()]
    if falta:  # 13/11: comparação só com dois nomes, sem os números, desenhou "0 / 0" no vídeo
        p.aviso("MOTION_INCOMPLETO", f"cena {n}: '{m.get('modelo')}' sem {' e '.join(falta)}; virou palavra-chave")
        c["motion"] = {"modelo": "palavra_chave", "texto": (m.get("texto") or m.get("rotulo") or "").strip()
                       or " ".join(texto.split()[:5]), "evidencia": m.get("evidencia", "")}
    m = c.get("motion")
    from . import leitura
    if m and m.get("modelo") == "palavra_chave" and leitura.cjk_cortado(m.get("texto"), c.get("frase_chave")):
        p.aviso("MOTION_TEXTO_CORTADO", f"cena {n}: '{m.get('texto')}' é a frase-chave '{c.get('frase_chave')}' cortada no meio; "
                "ficou a frase-chave inteira")
        c["motion"] = m = {**m, "texto": str(c["frase_chave"]).strip()}
    if m and dur:
        novo, feito = leitura.ajustar(m, dur, str(c.get("frase_chave") or ""))
        if feito:
            pedia = leitura.ENTRADA_S + leitura.tempo_de_leitura(leitura.texto_do_motion(m)) + leitura.RESPIRO_S
            nota = f"cena {n}: o texto do motion ({m.get('modelo')}) pedia {pedia:.1f} s e a fala dura {dur:.1f} s; {feito}"
            # só a troca de modelo é pendência (o dado deixou de aparecer); encurtar é rotina e fica no registro
            p.aviso("MOTION_NAO_CABE", nota) if novo.get("modelo") != m.get("modelo") else log("  " + nota)
            c["motion"] = novo


SETAS = str.maketrans({"→": "–", "←": "–", "↔": "–", "⇒": "–", "➜": "–", "➔": "–"})
# a regra da narração (motor_morph/nucleo/producao/roteiro.py: nunca dizer de onde veio a informação) vale para o texto na tela: o site com a
# palavra que o introduz ("Według <site>.pl", "na <site>.pl"), o "segundo…" e o rótulo "Źródło:"
_ORIGEM_TELA = re.compile(
    r"(?:\b(?:wed[łl]ug|segundo|conforme|seg[úu]n|according to|selon|d['’]apr[eè]s|laut|secondo|na|w|z|ze|em|no|on|at|from|de|"
    rf"da|do|du|sur|auf|bei|su|in|en|par|por|via)\s+)?(?:{_SITE.pattern})\S*|(?:{_ORIGEM.pattern})(?:\s+(?!\d)[^\s,.;:·]+)?"
    rf"|^\W*{_FONTE}\s*[:：].*", re.I)  # "según el INE": a palavra seguinte é o nome da fonte; "Fuente: …": o campo inteiro


def sem_origem_na_tela(cenas: list[dict], sobre: list[dict], p=None) -> list[str]:
    """Tira dos textos de motion a origem da informação e deixa só o dado. Cartão que só dizia a origem vira a frase-chave
    da cena (cena inteira) ou sai (sobreposição). Devolve as notas (também viram aviso MOTION_CITA_ORIGEM)."""
    notas = []
    def limpar(t: str) -> str:
        return re.sub(r"\s{2,}", " ", re.sub(r"^[\s,;:–—-]+|[\s,;:–—-]+$", "", _ORIGEM_TELA.sub(" ", t))).strip()
    for x, inteira in [(c, True) for c in cenas] + [(o, False) for o in sobre]:
        m = x.get("motion") or {}
        campos = [k for k in ("valor", "valor_b", "texto", "titulo", "rotulo", "rotulo_b") if isinstance(m.get(k), str) and _ORIGEM_TELA.search(m[k])]
        if not campos:
            continue
        antes = {k: m[k] for k in campos}
        for k in campos:
            m[k] = limpar(m[k])
        n = x.get("n", x.get("cena"))
        if not any(re.search(r"\w{2,}", str(m.get(k) or "")) for k in ("valor", "texto", "titulo", "rotulo", "itens")):
            chave = str(x.get("frase_chave") or "")
            chave = chave if chave and not _ORIGEM_TELA.search(chave) else limpar(" ".join(str(x.get("fala") or "").split()[:6]))
            # a cena inteira de motion precisa de um texto; a sobreposição sem dado simplesmente sai
            x["motion"] = {"modelo": "palavra_chave", "texto": chave, "evidencia": m.get("evidencia", "")} if inteira and chave else None
        notas.append(f"cena {n}: o texto na tela dizia de onde veio a informação ({'; '.join(antes.values())[:80]}); "
                     + (f"ficou '{texto_do(x['motion'])[:60]}'" if x.get("motion") else "o cartão saiu"))
    sobre[:] = [o for o in sobre if o.get("motion")]
    for nota in notas:
        if p is not None:
            p.aviso("MOTION_CITA_ORIGEM", nota)
    return notas


def texto_do(m: dict) -> str:
    return " ".join(str(m.get(k)) for k in ("valor", "texto", "titulo", "rotulo") if m.get(k))
VIZINHAS_EXATO = 5  # o número exato de um "quase dois milhões" é procurado até 5 cenas antes ou depois


def _formatar_como(v: float, modelo: str, idioma: str = "") -> str:
    """O valor no mesmo jeito de escrever do número que estava na tela (separador de milhar, vírgula decimal)."""
    sep = (re.search(r"\d([\s.,])\d{3}(?!\d)", modelo) or [None, ""])[1]
    ponto = idioma[:2] in ("en", "ja", "zh")
    if not sep and v >= 10000 and idioma[:2] not in ("ja", "zh"):  # "16" que vira 16 592: o milhar no jeito do idioma
        sep = "," if idioma[:2] == "en" else "." if idioma[:2] in ("pt", "es", "de", "it") else " "
    inteiro = f"{int(v):,}".replace(",", sep) if sep else str(int(v))
    if v == int(v):
        return inteiro
    return inteiro + ("." if ponto else ",") + f"{v:.6f}".split(".")[1].rstrip("0")  # 4 480,74 (antes "4480,74", sem o milhar)


def _arredonda_para(y: float, v: float) -> bool:
    """y arredondado nos algarismos de v dá v e fica a menos de 5% dele (1 910 000 -> 2 000 000; 486 -> 500; 9,8 -> 10;
    7 -> 10 não: é outro número)."""
    zeros = len(str(int(v))) - len(str(int(v)).rstrip("0"))
    return y != v and round(y / 10 ** zeros) * 10 ** zeros == v and abs(y - v) < 0.05 * v


def conferir_numeros(cenas: list[dict], sobre: list[dict], idioma: str, p=None, fontes: str = "") -> list[str]:
    """O número do cartão (valor, valor_b) é o número da fala e da fonte, nunca um pedaço nem o redondo (18/11).
    Cortado entre duas cenas (em outro idioma: "32" de "trzysta | trzydzieści dwie"): fica o número inteiro da fala.
    Redondo de uma fala aproximada (em polonês: "2 000 000" de "prawie dwa miliony"; "~500" de "prawie pięćset",
    486 na fonte): fica o exato, dito até VIZINHAS_EXATO cenas perto ou, senão, o da fonte com a mesma unidade, quando
    só um arredonda para o da tela; com dois ou mais, aviso. Devolve as notas (também viram aviso MOTION_NUMERO)."""
    from .. import numeros
    falas = [str(c.get("fala") or "") for c in cenas]
    def ler(t):  # (valor, aproximado?, unidade)
        return [(v, a, numeros.unidade(t, f, idioma)) for v, a, _, f in numeros.valores(t, idioma)]
    lidos = [ler(f) for f in falas]
    da_fonte = ler(fontes) if fontes else []
    notas = []
    for n, x in [(c.get("n", k), c) for k, c in enumerate(cenas)] + [(o.get("cena", -1), o) for o in sobre]:
        m = x.get("motion") or {}
        if m.get("modelo") not in ("numero", "data", "comparacao") or not isinstance(n, int) or not 0 <= n < len(cenas):
            continue
        for campo in ("valor", "valor_b"):
            tela = str(m.get(campo) or "")
            na_tela = numeros.valores(tela, idioma)
            if len(na_tela) != 1 or na_tela[0][0] != int(na_tela[0][0]):
                continue
            v, trecho = na_tela[0][0], tela[na_tela[0][2]:na_tela[0][3]]
            # 1) o número da fala atravessa a divisa das cenas e a tela pegou só a ponta dele
            partido = set()
            for a, b in ((n - 1, n), (n, n + 1)):
                if 0 <= a and b < len(cenas):
                    junto = f"{falas[a]} {falas[b]}"
                    # os centavos na cena seguinte ("…oitenta | reais e setenta e quatro centavos"): 4 480 → 4 480,74
                    partido |= {y for y, _, i, f in numeros.valores(junto, idioma) if i < len(falas[a]) < f and y != v and (
                                int(y) == v if y != int(y) else str(int(y)).endswith(str(int(v))) or str(int(y)).startswith(str(int(v))))}
            if len(partido) == 1:
                m[campo] = tela.replace(trecho, _formatar_como(partido.pop(), trecho, idioma), 1)
                notas.append(f"cena {n}: '{tela}' era um pedaço do número dito entre duas cenas; ficou '{m[campo]}'")
                continue
            # 3) o milhar ficou no número de antes: "sete mil reais, | e não dezesseis" é 16 mil, não 16 (16 592
            # na fonte). Fica o exato da fonte ou das vizinhas que dá esse milhar; sem um só, o número da fala (16 000)
            if v < 1000:
                junto = f"{falas[n - 1]} {falas[n]}" if n else falas[n]
                lj = numeros.valores(junto, idioma)
                for (w, _, _, fw), (y, _, iy, fy) in zip(lj, lj[1:]):
                    if y != v or w < 1000 or w % 1000 or iy < len(junto) - len(falas[n]) or re.search(r"[.!?…]", junto[fw:iy]) \
                            or re.match(r"\s*[^\W\d_]", junto[fy:]):  # "500 filiais": o número tem o seu substantivo, não é elipse
                        continue
                    mil, un = (10 ** 6 if w % 10 ** 6 == 0 else 1000), numeros.unidade(junto, fw, idioma)
                    if un in ("", "ano") or not w / 10 <= v * mil <= w * 10:  # "dois mil anos, e você tem vinte" não é 20 mil
                        continue
                    viz = [z for k in range(max(0, n - VIZINHAS_EXATO), min(len(cenas), n + VIZINHAS_EXATO + 1)) for z in lidos[k]]
                    achados = {z[0] for z in viz + da_fonte if un and z[2] == un and z[0] >= mil and int(z[0] // mil) == v}
                    m[campo] = tela.replace(trecho, _formatar_como(achados.pop() if len(achados) == 1 else v * mil, trecho, idioma), 1)
                    notas.append(f"cena {n}: '{tela}' era o número com o milhar dito antes; ficou '{m[campo]}'")
                    break
                if m[campo] != tela:
                    continue
            # 2) redondo de fala aproximada ("quase", "prawie", "~" na tela): o exato que arredonda para ele
            perto = [y for k in range(max(0, n - 1), min(len(cenas), n + 2)) for y in lidos[k]]
            if v < 10 or not (numeros.aproximado_na_tela(tela) or any(y[0] == v and y[1] for y in perto)):
                continue
            un = next((y[2] for y in perto if y[0] == v), None)
            un = numeros.unidade(tela, na_tela[0][3], idioma) if un is None else un
            def exatos(lista):
                return {y[0] for y in lista if not y[1] and y[2] == un and _arredonda_para(y[0], v)}
            achados = exatos(y for k in range(max(0, n - VIZINHAS_EXATO), min(len(cenas), n + VIZINHAS_EXATO + 1)) for y in lidos[k])
            troca = bool(achados)
            if not achados:  # da fonte: troca só com a mesma unidade dita (zł, %, km, 年); sem unidade, só avisa
                achados, troca = exatos(da_fonte), bool(un)
            if troca and len(achados) == 1 and re.fullmatch(r"[\d\s.,]+", trecho):  # "35 tys.", "5万6000": só aviso
                limpo = re.sub(r"^\s*(?:[~≈]|ok\.?|około|prawie|ca\.?|cerca de|quase|casi|aprox\.?|約|およそ)\s*", "", tela, flags=re.I)
                m[campo] = limpo.replace(trecho, _formatar_como(achados.pop(), trecho, idioma), 1)
                notas.append(f"cena {n}: '{tela}' era o número arredondado da fala; ficou o exato, '{m[campo]}'")
            elif achados:
                notas.append(f"cena {n}: '{tela}' é número arredondado; o exato pode ser {' ou '.join(_formatar_como(y, trecho, idioma) for y in sorted(achados))}"
                             " (confira com a fonte)")
    for nota in notas:
        if p is not None:
            p.aviso("MOTION_NUMERO", nota)
    return notas


def _chave_motion(o: dict) -> tuple | None:
    m = o.get("motion") or {}
    v = str(m.get("valor") or "").strip().lower()
    return None if o.get("titulo_video") or not v else (m.get("modelo"), v)


def ja_mostrados(pasta: Path) -> set:
    """Motion por cima já mostrado nos blocos anteriores do mesmo vídeo (beta T045: o mesmo cartão saiu 2 vezes,
    um em cada bloco, porque a fala repete o fato e cada bloco escolhe sem ver o outro)."""
    if pasta.parent.name != "blocos":
        return set()
    vistos = set()
    for irmao in sorted(x for x in pasta.parent.iterdir() if x.is_dir() and x.name < pasta.name):
        vistos |= {k for o in ler_json(irmao / "direcao" / "sobreposicoes.json", []) or [] if (k := _chave_motion(o))}
    return vistos


def _quando(sobre: list[dict], cenas: list[dict], palavras: list[dict], p) -> list[dict]:
    """A IA disse o quê (o motion e o dado); o motor de regras (motor_morph/nucleo/producao/quando.py) decide o quando pela palavra dita.
    Ensaio a seco primeiro: as recusas viram aviso com o motivo; depois aplica a mesma conta."""
    from . import quando
    from .ritmo import chaves_motion
    por_n = {c["n"]: c for c in cenas}
    props = []
    for k, o in enumerate(sobre):
        c, m = por_n.get(o.get("cena")), o.get("motion") or {}
        ch = chaves_motion(m) if m else set()
        w = next((w for w in palavras if c and c["ini"] <= w["ini"] < c["fim"] and quando._norm(w["t"]) in {quando._norm(x) for x in ch}), None)
        texto = " ".join(str(m.get(x) or "") for x in ("texto", "valor", "rotulo", "titulo")).strip()
        base = {"id": k, "texto": texto, "dur": o["fim"] - o["ini"], "ini_min": c["ini"] if c else o["ini"], "fim_max": c["fim"] if c else o["fim"]}
        props.append({**base, "ancora": w["t"]} if w and not o.get("titulo_video") else {**base, "ini": o["ini"], "fim": o["fim"]})
    for r in quando.ensaio(props, palavras):
        p.aviso("MOTION_RECUSADO", f"motion por cima na cena {sobre[r['id']].get('cena', 0) + 1}: {r['motivo']}")
    postas, _ = quando.encaixar(props, palavras)
    sobre = [{**sobre[e["id"]], "ini": e["ini"], "fim": e["fim"]} for e in postas]
    ent = getattr(p, "entrada", None) or {}
    if isinstance(ent, dict) and ent.get("intensidade") is not None:  # botão 0–100 + semente (motor_morph/nucleo/producao/edicao_plano.py)
        from . import edicao_plano as ep
        forca = {"abertura": 1.0, "frase_forte": 0.8, "dado": 0.6, "enfase": 0.5, "apoio": 0.4}
        mom = [{"id": k, "t": o["ini"], "papel": ep.papel_do_motion(o), "estilo": (o.get("motion") or {}).get("modelo"),
                "forca": forca.get(ep.papel_do_motion(o), 0.4)} for k, o in enumerate(sobre)]
        dur = max((c["fim"] for c in cenas), default=60.0)
        fica, recusas = ep.planejar(mom, dur, float(ent["intensidade"]), int(ent.get("semente") or 0))
        if recusas:
            log(f"  intensidade {ent['intensidade']}: {len(recusas)} motion(s) por cima ficaram de fora (cota, distância, respiro ou repetição)")
        sobre = [sobre[m["id"]] for m in fica]
    return sobre


def sem_repetir(sobre: list[dict], vistos: set) -> list[dict]:
    """O mesmo dado (modelo + valor) entra uma vez só no vídeo; a filmagem embaixo segue no lugar."""
    out, vistos = [], set(vistos)
    for o in sobre:
        k = _chave_motion(o)
        if k in vistos:
            continue
        if k:
            vistos.add(k)
        out.append(o)
    return out


def _validar(cenas: list[dict], trs: list[dict], p, deslocar: int = 0) -> list[dict]:
    ok, esperado = [], deslocar
    for c in sorted(cenas, key=lambda c: c["de"]):
        de, ate = max(c["de"], esperado), min(c["ate"], deslocar + len(trs) - 1)
        if de > ate:
            continue
        if de > esperado:  # buraco: estende a cena anterior
            if ok:
                ok[-1]["ate"] = de - 1
            else:
                de = esperado
        c["de"], c["ate"] = de, ate
        texto = " ".join(t["texto"] for t in trs[de - deslocar: ate - deslocar + 1])
        _conferir_motion(c, texto, p, de, trs[ate - deslocar]["fim"] - trs[de - deslocar]["ini"])
        c["duas_ideias"] = bool(c.get("duas_ideias")) or liga_duas(texto)
        if c["tipo"] == "estoque" and not c.get("busca"):
            c["tipo"] = "ia"
        if c["tipo"] == "ia" and not c.get("prompt_ia"):
            c["prompt_ia"] = c["descricao"]
        ok.append(c)
        esperado = ate + 1
    if ok and ok[-1]["ate"] < deslocar + len(trs) - 1:
        ok[-1]["ate"] = deslocar + len(trs) - 1
    return ok


def _camera_personagens(e: dict) -> str:
    """Tela 18: preferências de câmera e personagens consistentes viram regras do diretor."""
    cam, out = e.get("camera") or {}, []
    if cam.get("variar", True):
        out.append("Varie os planos ao longo do vídeo (geral, médio, close) nos prompts de imagem.")
    for k, rot in (("takes", "Como o usuário quer os takes (prioridade sobre o automático)"),
                   ("nunca", "NUNCA mostrar"), ("escopo", "Escopo das cenas (época, lugares)")):
        if cam.get(k):
            out.append(f"{rot}: {cam[k][:400]}")
    for pe in (e.get("personagens") or [])[:4]:
        regra = f"Personagem '{pe['nome']}': {pe['descricao'][:300]}. Quando ele aparecer numa cena 'ia', copie essa descrição no prompt."
        if pe.get("cenas"):
            regra += f" Só pode aparecer nas cenas {pe['cenas']}."
        if pe.get("obrigatorias"):
            regra += f" Deve aparecer nas cenas {pe['obrigatorias']}."
        if pe.get("limite_pct"):
            regra += f" No máximo em {pe['limite_pct']}% das cenas (as obrigatórias contam e nunca são removidas)."
        out.append(regra)
    return ("\n" + "\n".join(f"- {x}" for x in out)) if out else ""


PARTE_MIN_S, PARTES_MAX = 2.0, 3  # take dividido pela direção: cada parte fica na tela pelo menos 2 s, até 3 partes


def _frases(t: dict, palavras: list[dict] | None) -> list[int]:
    """Índice da palavra em que começa cada frase do take (o corte do ritmo é por tempo: um take pode trazer várias)."""
    if not palavras:
        return [t["i0"]]
    return [t["i0"]] + [k + 1 for k in range(t["i0"], t["i1"]) if FIM_FRASE.search(palavras[k]["t"])]


def _partes(t: dict, entradas: list[dict], palavras: list[dict] | None) -> list[tuple[dict, dict]]:
    """O take como a direção devolveu: inteiro, ou dividido no começo das frases que ela apontou em 'de'.
    Parte que ficaria com menos de PARTE_MIN_S (ou além de PARTES_MAX) não é aceita: fica junto com a anterior."""
    ini = _frases(t, palavras)
    por = {}
    for x in entradas:
        por.setdefault(x["de"] if isinstance(x.get("de"), int) and 0 < x["de"] < len(ini) else 0, x)
    if t["material"] == "motion_inteiro" or 0 not in por:  # motion tem tempo próprio; sem a 1ª parte não há o que dividir
        por = {0: entradas[0]} if entradas else {}
    cortes = [0]
    for d in sorted(por)[1:]:
        t_corte = palavras[ini[d]]["ini"]
        if len(cortes) < PARTES_MAX and t_corte - (palavras[ini[cortes[-1]]]["ini"] if cortes[-1] else t["ini"]) >= PARTE_MIN_S \
                and t["fim"] - t_corte >= PARTE_MIN_S:
            cortes.append(d)
    out = []
    for k, d in enumerate(cortes if por else []):
        i0 = ini[d]
        i1 = ini[cortes[k + 1]] - 1 if k + 1 < len(cortes) else t["i1"]
        out.append(({**t, "i0": i0, "i1": i1, "ini": palavras[i0]["ini"] if d else t["ini"],
                     "fim": palavras[i1 + 1]["ini"] if k + 1 < len(cortes) else t["fim"],
                     "texto": " ".join(w["t"] for w in palavras[i0:i1 + 1]) if len(cortes) > 1 else t["texto"]}, por[d]))
    return out or [(t, {})]


LUGAR_EVITAR = "foreign country signs"  # a marca da cena que depende do lugar do vídeo (REGRAS_SENTIDO)


def _herdar_evitar(cenas: list[dict], p) -> None:
    """'evitar' (o que NÃO pode aparecer) é opcional na resposta e a IA às vezes o larga num lote inteiro: em 13/11, num
    vídeo de lugares, o 2.º lote de 150 takes veio com ele em 5 de 120 planos de mídia (nos outros dois, em 164 de 173).
    Sem ele o filtro da placa e o juiz ficam só com os negativos fixos. O plano de mídia sem 'evitar' herda o que o
    próprio vídeo mais repete (num vídeo de lugar, 'foreign country signs'); a falta em muitos planos vira aviso."""
    midia = [c for c in cenas if c.get("tipo") in ("estoque", "ia")]
    vazios = [c for c in midia if not c.get("evitar")]
    cheios = len(midia) - len(vazios)
    # vídeo sobre um lugar: a direção marca as cenas de rua, casa e gente com 'foreign country signs', mas esquece em
    # placas, objetos e documentos (placa da UNESCO em francês e uma rua da Ásia num vídeo sobre outro país). Se um
    # quarto ou mais dos planos de mídia tem a marca, o vídeo é de lugar e TODO plano de mídia a leva, em 1.º lugar
    com_lugar = sum(any(LUGAR_EVITAR in str(x).lower() for x in c.get("evitar") or []) for c in midia)
    # vídeo de HISTÓRIA: metade ou mais dos planos de mídia são de época sem filmagem ('antigo'). A foto de hoje do lugar
    # não mostra o fato, e o lugar citado é detalhe da fala: num vídeo sobre 1066, 14 fotos saíram do pub, da praça e da
    # igreja de hoje da vila, e a busca de cada cena (tapeçaria, pintura da batalha) nem rodou (10/12)
    historia = bool(midia) and sum(c.get("assunto") == "antigo" for c in midia) * 2 >= len(midia)
    if not historia and (com_lugar >= max(2, cheios / 4) or sum(bool(c.get("lugar")) for c in midia) >= max(2, len(midia) / 4)):
        for c in midia:
            if c.get("evitar") and not any(LUGAR_EVITAR in str(x).lower() for x in c["evitar"]):
                c["evitar"] = [LUGAR_EVITAR] + list(c["evitar"])
    else:  # "material do lugar" (campo 'lugar') só vale em vídeo de lugar: fora dele o lugar citado é detalhe da fala
        for c in cenas:
            if c.get("lugar"):
                if historia:  # onde a fala se passa: a imagem que volta noutra cena vem do mesmo lugar da história
                    c["lugar_da_fala"] = c["lugar"]
                c["lugar"] = None
            if historia and c.get("evitar"):  # sem a marca do lugar: o barco viking e a tapeçaria são de "outro país"
                c["evitar"] = [x for x in c["evitar"] if LUGAR_EVITAR not in str(x).lower()]
    if not vazios:
        return
    conta = Counter(str(x).strip().lower() for c in midia for x in (c.get("evitar") or []) if str(x).strip())
    comuns = [x for x, n in conta.most_common(2) if n >= max(2, cheios / 4)]  # o engano de um plano só não vale para os outros
    for c in vazios:
        c["evitar"] = list(comuns)
    if len(vazios) >= max(3, len(midia) / 5):
        p.aviso("DIRECAO_SEM_EVITAR", f"a direção deixou {len(vazios)} de {len(midia)} planos de mídia sem dizer o que NÃO pode "
                "aparecer" + (f"; eles herdaram o que o vídeo mais repete ({', '.join(comuns)})" if comuns else
                              "; a busca e o juiz ficam só com os filtros fixos") + ". Se a mídia vier fora do tema, refaça a direção.")


def _perguntar_lote(p, nome: str, pergunta: str, esquema: dict, sistema: str | None, etapa: str) -> dict:
    """Um lote da direção, guardado em direcao/lotes assim que a IA responde. Antes os lotes ficavam só na memória até o
    fim da etapa: em 13/11 o PC reiniciou e a direção de 358 takes voltou do take 0 (com IA de lote pequeno são 12
    perguntas, e cair na 11.ª refazia as 12). A resposta guardada só vale para a MESMA pergunta (takes, materiais, guias
    e o resumo dos lotes anteriores). A etapa que termina apaga a guarda: "refazer a direção" pergunta tudo de novo."""
    arq = p.caminho("direcao", "lotes", f"{nome}.json")
    em_disco = isinstance(arq, Path)  # projeto de teste sem pasta: pergunta sempre
    chave = sha(pergunta + "\n" + (sistema or ""))
    guardado = ler_json(arq, None) if em_disco else None
    if isinstance(guardado, dict) and guardado.get("chave") == chave:
        log(f"    {nome}: já dirigido antes da parada (resposta guardada, sem nova pergunta)")
        return guardado["resposta"]
    r = perguntar(pergunta, esquema, sistema=sistema, projeto=p, etapa=etapa)
    if em_disco:
        gravar_json(arq, {"chave": chave, "resposta": r})
    return r


def _dirigir_takes(p, est: dict, rot: dict, trs: list[dict], gancho: float, extra: str, modelos: str, sistema: str,
                   palavras: list[dict] | None = None, tipos: dict | None = None) -> list[dict]:
    """Storyboard único dos vídeos longos: o material e o tempo de cada take já vêm do painel (ritmo.plano);
    a IA diz o que aparece em cada um e escreve os dados do motion, numa chamada por lote de takes (economica.lote_da_direcao).
    O ritmo corta pelo tempo, sem ler a frase: quando um take junta frases de assuntos diferentes, a direção o divide
    no fim de frase (prova dos dinossauros, 10/11: 4 frases sob uma imagem só; nenhuma imagem servia)."""
    feitos, resumo, epoca = {}, "", ""
    from ..economica import lote_da_direcao
    LOTE = lote_da_direcao(p)  # 60 para o Claude; 30 para as outras IAs (IA econômica: pedido curto, menos erro)
    # Sinais da fala, por código (motor_morph/nucleo/producao/sinais.py): o take de motion cuja fala traz UM dado claro (porcentagem,
    # dinheiro, data, contagem, ano) vira cartão de dado aqui e nem vai à IA. O número e o rótulo saem da fala.
    from . import sinais
    from ..idioma_tela import codigo
    idioma = codigo(p.entrada if isinstance(getattr(p, "entrada", None), dict) else None)
    vizinho = lambda k: trs[k]["texto"] if 0 <= k < len(trs) else ""  # noqa: E731
    # os sinais só leem português e espanhol: em outro idioma escreveriam "millones" e "sep" na tela (15/11)
    cartoes = {t["id"]: c for k, t in enumerate(trs)
               if idioma in ("pt", "es") and (c := sinais.cartao(t["texto"], idioma, vizinho(k - 1), vizinho(k + 1)))}
    do_codigo = {i for i, t in ((t["id"], t) for t in trs) if t["material"] == "motion_inteiro" and i in cartoes}
    for i in do_codigo:
        c = cartoes[i]
        feitos[i] = [{"id": i, "funcao": "Dado", "descricao": f"cartão de dado: {c['valor']} {c['rotulo']}"[:90], "motion": c}]
    if do_codigo:
        log(f"  {len(do_codigo)} take(s) de motion com dado claro na fala viraram cartão de dado por código, sem a IA")

    def marcado(t):  # da 2ª frase em diante, numeradas ‹1› ‹2›…, para a direção dizer onde dividir
        ini = _frases(t, palavras)
        if len(ini) < 2 or t["material"] == "motion_inteiro":
            return t["texto"]
        return " ".join((f"‹{n}› " if n else "") + " ".join(w["t"] for w in palavras[a:b])
                        for n, (a, b) in enumerate(zip(ini, ini[1:] + [t["i1"] + 1])))
    for k in range(0, len(trs), LOTE):
        lote = [t for t in trs[k:k + LOTE] if t["id"] not in do_codigo]
        if not lote:
            continue
        so_lista = ", só os da lista (os que faltam o MOTOR MORPH já resolveu)" if len(lote) < len(trs[k:k + LOTE]) else ""
        linhas = "\n".join(f"[{t['id']}][{SIGLAS[t['material']]}]{'[G]' if t['ini'] < gancho else ''} ({t['fim'] - t['ini']:.1f}s) {marcado(t)}"
                           for t in lote)
        log(f"  dirigindo takes {k}–{k + len(trs[k:k + LOTE]) - 1} de {len(trs)}")
        r = _perguntar_lote(
            p, f"takes{k // LOTE}",
            f"Você é diretor de edição de um canal faceless ({est['nome']}). Vídeo: {rot['titulo']}.\n"
            "A montagem já foi decidida pelo usuário sobre o áudio real: cada take abaixo tem o MATERIAL fixo e a duração. "
            f"Não troque o material nem junte takes. Para CADA id de {lote[0]['id']} a {lote[-1]['id']}{so_lista}, diga o que aparece na tela.\n"
            + ("DIVIDIR: num take com mais de uma frase, a 2ª frase em diante vem marcada ‹1› ‹2› (a primeira é a 0). Se elas falam de coisas diferentes, que "
               "uma imagem só não mostra, divida o take: devolva mais de uma entrada com o MESMO id, cada uma com 'de' = número da "
               f"frase em que a parte começa (a primeira parte é 0), até {PARTES_MAX} partes de pelo menos {PARTE_MIN_S:g} s. Cada parte tem a sua "
               "descrição, busca e prompt, só para as frases dela. Se uma imagem cobre o take inteiro, uma entrada só, sem 'de'.\n"
               if palavras else "") +
            f"Takes anteriores (resumo): {resumo or '(início)'}\n"
            "Materiais: [VR] vídeo real de banco; [IR] foto real de banco; [IG] imagem gerada; [VG] vídeo gerado; [MI] motion de tela inteira.\n"
            "Regras:\n"
            "- O visual mostra exatamente o que a fala diz naquele momento (pessoa, lugar, objeto, ação). Nada genérico.\n"
            "- Todo take traz 'busca' (2-3 buscas curtas e concretas em inglês, DA MAIS ESPECÍFICA PARA A MAIS AMPLA, ex.: "
            "'1870s brigantine sailing ship', depois 'old sailing ship'; vídeo para VR, foto para IR; nos outros é a reserva) "
            "e 'frase_chave' com palavras COMPLETAS da ideia.\n"
            "- Todo take [VR], [IR], [IG] e [VG] traz 'evitar': 1 a 3 coisas em inglês que NÃO podem aparecer (o engano "
            "provável do banco ou do gerador para essa fala). Não é campo opcional.\n"
            + (REGRA_ASSUNTO + "  O MOTOR MORPH troca o material por essa regra: num take [VR] genérico escreva também 'prompt_ia'.\n"
               if tipos else "") +
            "- [IG] e [VG]: 'prompt_ia' detalhado em inglês (sujeito com a quantidade, pose/ação, lugar, época, luz, enquadramento). Sem texto na imagem. "
            "Nunca rosto de pessoa real famosa.\n"
            "- [MI]: preencha 'motion' só com dados que estão LITERALMENTE na fala e copie o trecho em 'evidencia'; sem dado, use 'palavra_chave'.\n"
            "- Não repita o mesmo visual em takes seguidos. Imagens respeitam a época e o lugar da história.\n"
            + REGRAS_SENTIDO +
            "- JSON curto: 'descricao' até 12 palavras; omita campos opcionais vazios.\n"
            f"{extra}"
            f"Modelos de motion:\n{modelos}\n\nTAKES:\n{linhas}",
            S_TAKES, sistema or None, f"direcao.lote{k // LOTE}")
        for x in r.get("takes") or []:
            if isinstance(x.get("id"), int) and x["id"] not in do_codigo:  # o que o código resolveu a IA não reabre
                feitos.setdefault(x["id"], []).append(x)
        epoca = epoca or r.get("epoca_e_lugar", "")
        resumo = "; ".join(str(feitos[t["id"]][-1].get("descricao", ""))[:60] for t in trs[k:k + LOTE][-6:] if t["id"] in feitos)
    faltam = [t["id"] for t in trs if t["id"] not in feitos]
    if faltam:
        p.aviso("DIRECAO_INCOMPLETA", f"{len(faltam)} take(s) sem resposta da IA ({faltam[:8]}): ficaram com a própria fala como descrição")
    final, trocas = [], {}
    for t, x in (par for tk in trs for par in _partes(tk, feitos.get(tk["id"]) or [], palavras)):
        x = {k: v for k, v in x.items() if k != "de"}
        material = material_por_assunto(t["material"], x.get("assunto"), tipos or {}, t["fim"] - t["ini"])
        if material != t["material"]:
            trocas[material] = trocas.get(material, 0) + 1
            t = {**t, "material": material}
        tipo, video = TIPOS[t["material"]][:2]
        fala = t["texto"]
        x.setdefault("descricao", " ".join(fala.split()[:12]))
        x["frase_chave"] = x.get("frase_chave") or " ".join(fala.split()[:5])
        x["busca"] = x.get("busca") or [x["frase_chave"]]
        if tipo == "motion" and not x.get("motion"):
            x["motion"] = {"modelo": "palavra_chave", "texto": x["frase_chave"], "evidencia": ""}
        if tipo != "motion" and not x.get("motion") and t["id"] in cartoes and len(feitos.get(t["id"]) or []) < 2:
            x["motion"] = cartoes[t["id"]]  # plano de mídia com dado claro que a IA não marcou: o dado fica para o motion por cima
        _conferir_motion(x, fala, p, len(final), t["fim"] - t["ini"])
        final.append({"n": len(final), "ini": round(t["ini"], 3), "fim": round(t["fim"], 3), "dur": round(t["fim"] - t["ini"], 3),
                      "i0": t["i0"], "i1": t["i1"], "fala": fala, "tipo": tipo, "material": t["material"], "preferir_video": video,
                      "funcao": x.get("funcao"), "descricao": x["descricao"], "busca": x["busca"], "evitar": x.get("evitar") or [],
                      "pessoa": str(x.get("pessoa") or "").strip() or None, "lugar": str(x.get("lugar") or "").strip() or None,
                      "duas_ideias": bool(x.get("duas_ideias")) or liga_duas(fala),
                      "frase_chave": x["frase_chave"], "prompt_ia": (x.get("prompt_ia") or x["descricao"]) if tipo == "ia" else None, "motion": x.get("motion"),
                      "assunto": x.get("assunto"), "obra": x.get("obra"),
                      "passado": x.get("passado"), "estado": "pendente", "epoca": epoca, "titulo": rot["titulo"]})
    if trocas:
        log("  mídia pela frase (específico = vídeo, genérico = imagem): " + ", ".join(f"{n} plano(s) viraram {TIPOS[k][2].lower()}" for k, n in trocas.items()))
    from ..opcionais import ajustar_fatias  # Mímico: a proporção do canal manda sobre a troca pela frase
    n = ajustar_fatias(final, p.entrada)
    if n:
        log(f"  proporção do canal (Mímico): {n} plano(s) trocaram de tipo para o total voltar à faixa do canal")
    return final


def redirigir(p, cenas: list[dict], motivos: dict[int, str]) -> list[int]:
    """Plano que o revisor visual recusou por SENTIDO: a direção dele é refeita (descrição, buscas, evitar, prompt) com o
    motivo em mãos, numa chamada só para todos os planos do bloco. Antes só o material era trocado: o banco devolvia a
    próxima candidata das mesmas buscas e o gerador repetia o erro (prova de 10/11: esqueleto, galinhas, esqueleto).
    Sem resposta da IA o plano fica como estava (aviso visível). Devolve os n redirigidos."""
    alvo = {c["n"]: c for c in cenas if c["n"] in motivos}
    if not alvo:
        return []
    linhas = "\n".join(f"[{n}][{'IG' if c.get('tipo') == 'ia' else 'VR' if c.get('preferir_video', True) else 'IR'}] ({c.get('dur', 0):.1f}s) {c.get('fala', '')}\n"
                       f"   direção recusada: {c.get('descricao', '')} | buscas: {', '.join(c.get('busca') or [])}\n"
                       f"   motivo do revisor: {motivos[n]}" for n, c in alvo.items())
    try:
        r = perguntar(
            f"Você é diretor de edição. Vídeo: {next(iter(alvo.values())).get('titulo', '')}.\n"
            "O revisor assistiu ao vídeo gravado e recusou os takes abaixo porque a imagem não mostra o que a fala diz. "
            "Refaça a direção de CADA id para corrigir exatamente o motivo dele: descrição, buscas e (em [IG]) prompt novos, "
            "diferentes dos recusados. Não mude a fala, o material nem a duração.\n"
            "Materiais: [VR] vídeo real de banco; [IR] foto real de banco; [IG] imagem gerada.\n"
            "- 'busca': 2-3 buscas curtas e concretas em inglês, da mais específica para a mais ampla.\n"
            "- [IG]: 'prompt_ia' detalhado em inglês (sujeito com a quantidade, ação, lugar, época, luz, enquadramento), sem texto na imagem.\n"
            "- Se a fala traz mais coisas do que uma imagem mostra, escolha a ideia principal dela e mostre essa, por inteiro.\n"
            + REGRAS_SENTIDO + f"- JSON curto: 'descricao' até 12 palavras.\n\nTAKES:\n{linhas}",
            S_TAKES, projeto=p, etapa="direcao.redirigir")
    except Exception as e:  # é uma melhora do conserto: nenhuma falha dela pode impedir o plano de ser refeito
        p.aviso("REDIRIGIR_FALHOU", f"planos {sorted(alvo)} ficaram com a direção antiga: {str(e)[:150]}")
        return []
    feitos = []
    for x in r.get("takes") or []:
        c = alvo.get(x.get("id"))
        if not c or not x.get("descricao") or not x.get("busca") or c["n"] in feitos:
            continue
        c.update(descricao=x["descricao"], busca=x["busca"], evitar=x.get("evitar") or c.get("evitar") or [],
                 duas_ideias=bool(x.get("duas_ideias")) or liga_duas(c.get("fala", "")))
        if c.get("tipo") == "ia":
            c["prompt_ia"] = x.get("prompt_ia") or x["descricao"]
        feitos.append(c["n"])
    return feitos


S_AJUSTE = {"type": "object", "required": ["cenas"], "properties": {"cenas": {"type": "array", "items": {
    "type": "object", "required": ["n"], "properties": {"n": {"type": "integer"}, "descricao": {"type": "string"},
                                                       "busca": {"type": "array", "items": {"type": "string"}}, "prompt_ia": {"type": "string"}}}}}}


def _diretor_cenas(p, titulo: str, final: list[dict]) -> list[dict]:
    """Ponto 3 do diretor (tela 29): confere cenas e prompts; se reprovar, a IA da direção corrige só as cenas afetadas."""
    if not diretor.ligado():
        return final
    linhas = "\n".join(f"[{c['n']}] {c.get('tipo')} · fala: {c.get('fala', '')[:120]} · visual: {c.get('descricao') or ''} · "
                       f"busca: {', '.join(c.get('busca') or [])}" + (f" · prompt: {c['prompt_ia'][:160]}" if c.get("prompt_ia") else "")
                       for c in final if c.get("tipo") != "preto")

    def refazer(motivo: str) -> list[dict]:
        r = perguntar(f"O diretor devolveu estas cenas com o motivo: {motivo}\nCorrija só as cenas afetadas: devolva o 'n' de cada uma "
                      "e os campos novos (descricao, busca curta em inglês, prompt_ia só em cena 'ia'). Não mude tempos nem tipos.\n\n"
                      f"CENAS:\n{linhas}", S_AJUSTE, projeto=p, etapa="direcao.diretor")
        novas = {c["n"]: c for c in r["cenas"] if isinstance(c, dict)}
        return [{**c, **{k: v for k, v in (novas.get(c["n"]) or {}).items() if k in ("descricao", "busca", "prompt_ia") and v}}
                for c in final]
    return diretor.conferir(p, "cenas", f"Vídeo: {titulo}", linhas, final, perguntar, refazer)


def etapa_direcao(p) -> str:
    e = p.entrada
    est = estilo(e["estilo"])
    tempos = ler_json(p.caminho("tempos", "tempos.json"))
    rot = ler_json(p.caminho("roteiro.json"))
    longo = e.get("formato") != "9:16"  # vídeo longo: painel de montagem (decisão de 03/11); Shorts seguem o painel de ritmo
    if longo:
        from ..opcionais import ritmo_do_projeto  # Mímico em partes: "ritmo" marcado usa os números medidos no canal
        rc, avisos = validar(para_painel(ritmo_do_projeto(e), e))
        rp = None
    else:
        rc, avisos = validar(e["ritmo"]) if e.get("ritmo") else (None, [])  # sem painel: ritmo do estilo
        from ..motion.pacotes import pacote
        from .render import _estilo_pacote
        rp = ((pacote(_estilo_pacote(p)[0]) or {}).get("edicao") or {}).get("ritmo")  # ritmo de corte do estilo de motion
        if rp in RITMOS and (not rc or not (e.get("ritmo") or {}).get("ritmo")):
            if rc:
                rc["ritmo"], (rc["min_s"], rc["max_s"]) = rp, map(float, RITMOS[rp])
            else:
                est = {**est, "corte_s": float(RITMOS[rp][0])}
    gancho = (fim_do_gancho(rot["texto"], tempos["palavras"], tempos["duracao"])
              if (e.get("abertura") or {}).get("montada", True) else 0.0)
    pl = plano(tempos["palavras"], tempos["duracao"], rc) if longo else None
    trs = ([{"id": i, "i0": tk["i0"], "i1": tk["i1"], "ini": tk["ini"], "fim": tk["fim"], "material": tk["material"],
             "texto": " ".join(w["t"] for w in tempos["palavras"][tk["i0"]:tk["i1"] + 1])} for i, tk in enumerate(pl["takes"])]
           if longo else trechos(tempos["palavras"], min(rc["min_s"], 6.0) if rc else est["corte_s"], gancho))
    mix = dict(e.get("mix_midia") or est["midia"])
    busca = e.get("busca") or {}
    if busca.get("origem") in ("real", "gerada"):  # F04: só material real ou só mídia gerada (motion à parte)
        resto = 1 - mix["motion"]
        mix = {"estoque": resto if busca["origem"] == "real" else 0.0, "ia": resto if busca["origem"] == "gerada" else 0.0, "motion": mix["motion"]}
    elif busca.get("proporcao") == "manual":  # meta de filmagem real × imagem gerada (independente do motion)
        real = max(0, min(100, int(busca.get("real_pct", 60)))) / 100
        mix = {"estoque": real * (1 - mix["motion"]), "ia": (1 - real) * (1 - mix["motion"]), "motion": mix["motion"]}
    if rc:  # a % do painel substitui a do estilo; no modo 'sobre' o motion vai por cima da filmagem
        pct = rc["motion_pct"] / 100 if rc["modo"] == "cena" else 0.0
        resto = (mix["estoque"] + mix["ia"]) or 1.0
        mix = {"estoque": (1 - pct) * mix["estoque"] / resto, "ia": (1 - pct) * mix["ia"] / resto, "motion": pct}
    duracao_cena = (f"{rc['min_s']:g} a {rc['max_s']:g} segundos" if rc else
                    f"{RITMOS[rp][0]:g} a {RITMOS[rp][1]:g} segundos" if rp in RITMOS else "3 a 8 segundos")
    extra = ("- Nesta montagem o motion entra POR CIMA da filmagem: não use tipo 'motion'. Em toda cena cuja fala traga "
             "número, data, citação, lista, comparação ou lugar, preencha 'motion' com evidência literal.\n"
             if not longo and rc and rc["modo"] == "sobre" and rc["motion_pct"] else "")
    if longo and rc["sobre_min"]:
        extra += ("- Nos takes VR, IR, IG e VG cuja fala traga número, data, citação, lista, comparação ou lugar, preencha "
                  "'motion' com evidência literal: ele entra POR CIMA da imagem, apontando o dado.\n")
    if longo and gancho:
        extra += "- Takes marcados [G] são o GANCHO (abertura): as imagens mais fortes e concretas do vídeo (o título entra depois, sozinho).\n"
    elif gancho:
        extra += ("- Trechos marcados [G] são o GANCHO (abertura): cada um é uma cena só dele, com as imagens mais fortes e "
                  "concretas do vídeo, 'estoque' ou 'ia', sem motion (o título entra depois, sozinho).\n")
    from ..opcionais import guia_da_direcao  # Mímico em partes: motion.md e texto-na-tela.md, só os marcados
    extra += guia_da_direcao(e)
    from . import mapa_obra
    extra += mapa_obra.para_direcao(p)  # análise de pintura: o mapa e o campo 'obra' (a cena do próprio quadro não busca)
    from .. import idioma_tela
    if idioma_tela.codigo(e) != "pt":  # 15/11: o pedido em português fazia a IA escrever a tela em português
        extra += (f"- IDIOMA DA TELA: tudo o que aparece escrito na tela (no 'motion': texto, rotulo, rotulo_b, valor, autor, "
                  f"itens, titulo; e 'frase_chave') vai em {idioma_tela.nome(e)}, o idioma da fala, nunca em português "
                  "(ex.: o rótulo de um número é a palavra dita na fala, no idioma dela). Só 'descricao' e 'funcao' ficam "
                  "em português; buscas e prompts em inglês.\n")
    sem_estoque = not e.get("tem_estoque", True)
    if sem_estoque:
        mix = {"estoque": 0.0, "ia": mix["estoque"] + mix["ia"], "motion": mix["motion"]}
    md = e.get("motion_direcao") or {}
    el = {"dados": True, "titulos": True, "comparacoes": True, **(md.get("elementos") or {})}
    el = {"mapas": el["titulos"], "citacoes": el["titulos"], **el}  # projeto de antes: "títulos" valia para mapas e citações
    fora = {*(("numero", "data") if not el["dados"] else ()), *(("lista",) if not el["titulos"] else ()),
            *(("local",) if not el["mapas"] else ()), *(("citacao",) if not el["citacoes"] else ()),
            *(("comparacao",) if not el["comparacoes"] else ())}
    modelos = "(tipo | papel | palavras | para que serve | quando não usar)\n" + indice_motion(fora)
    if md.get("recado"):
        modelos += f"\nRecado do usuário ao diretor (siga): {md['recado'][:400]}"
    modelos += _camera_personagens(e)
    from ..estilos import perfil_busca
    perfil = perfil_busca(e)  # perfil de busca do estilo (ou do projeto): o que procurar e o que evitar
    if perfil.get("procurar"):
        modelos += f"\n- O que procurar nas buscas (modelo, lugar, época, objeto): {str(perfil['procurar'])[:400]}"
    if perfil.get("evitar"):
        modelos += (f"\n- Nunca buscar nem pedir; quando couber na cena, ponha no 'evitar' dela (em inglês): "
                    f"{str(perfil['evitar'])[:300]}")
    if busca.get("modo") == "rapido":
        modelos += "\n- Modo rápido: descrições curtas; vá direto aos termos de busca."
    from .ritmo import orientacao  # M02/M03: guias de motion sobre a fala, só os que a montagem escolhida pede
    guia_motion = orientacao(e.get("ritmo") or {}, e, p)
    if guia_motion:
        modelos += f"\n\nGUIAS DE MOTION ESCOLHIDOS (orientam onde e como o motion entra; não são regras de render):\n{guia_motion}"

    tem_motion = (rc["motion_pct"] if rc else mix["motion"] * 100) > 0  # motion por cima também conta (D05)
    sistema, guias = ler_guias(e, 100 if tem_motion else 0, p)
    if tem_motion:  # diretor de motion em .md: só entra quando o vídeo tem motion
        dm, reg = guia_diretor_motion(e)
        sistema, guias = "\n\n".join(x for x in (sistema, dm) if x), guias + reg
    if (e.get("motion") or {}).get("estilo"):  # D05: o estilo escolhido é registrado; o guia dele vai para o motor de motion
        guias.append({"id": "estilo_motion", "funcao": "D05", "nome": e["motion"]["estilo"], "caminho": "Biblioteca de Motion"})
    log("  guias de direção: " + (", ".join(g["nome"] for g in guias if not g.get("erro")) or "nenhum"))

    if longo:
        final = _dirigir_takes(p, est, rot, trs, gancho, extra, modelos, sistema, tempos["palavras"], rc["tipos"])
    else:
        cenas, resumo, epoca = [], "", ""
        LOTE = 150  # lotes grandes: cada chamada repete guias e regras, então menos chamadas = menos tokens
        for k in range(0, len(trs), LOTE):
            lote = trs[k:k + LOTE]
            linhas = "\n".join(f"[{t['id']}]{'[G]' if t['ini'] < gancho else ''} ({t['fim'] - t['ini']:.1f}s) {t['texto']}"
                               for t in lote)
            log(f"  dirigindo trechos {k}–{k + len(lote) - 1} de {len(trs)}")
            r = _perguntar_lote(
                p, f"trechos{k // LOTE}",
                f"Você é diretor de edição de um canal faceless ({est['nome']}). Vídeo: {rot['titulo']}.\n"
                f"Proporção desejada de cenas: estoque {mix['estoque']:.0%}, imagem IA {mix['ia']:.0%}, motion {mix['motion']:.0%}.\n"
                f"Cenas anteriores (resumo): {resumo or '(início)'}\n\n"
                f"Agrupe os trechos numerados em cenas consecutivas (cada cena com um ou mais trechos, {duracao_cena}) "
                f"cobrindo TODOS os ids de {lote[0]['id']} a {lote[-1]['id']}, sem pular nenhum.\n"
                "Regras:\n"
                "- O visual mostra exatamente o que a fala diz naquele momento (pessoa, lugar, objeto, ação). Nada genérico.\n"
                "- 'estoque' para coisas reais e filmáveis; buscas curtas e concretas em inglês (ex.: 'abandoned hospital corridor').\n"
                "- Mídia pela frase: a fala trata de UMA pessoa, lugar, evento ou coisa exata (nome próprio, única) = 'estoque' com "
                "'preferir_video' true (vídeo real); categoria ou ideia (uma floresta, dinheiro, medo) = imagem ('ia', ou 'estoque' "
                "com 'preferir_video' false).\n"
                "- 'ia' para cenas narrativas, reconstituições ou o que não existe em banco. Prompt concreto: sujeito, ação, lugar, época, enquadramento. Sem texto na imagem. Nunca rosto de pessoa real famosa.\n"
                "- 'motion' quando a fala traz número, data, citação, lista, comparação, lugar, ou frase de impacto. "
                "Preencha só com dados que estão LITERALMENTE na fala e copie o trecho em 'evidencia'.\n"
                # a sequência de motion tem uma regra só, no guia motion.md (vem junto do guia da direção: guias_etapa.JUNTO)
                "- Não repita o mesmo visual em cenas seguidas; a sequência de motion segue o guia motion.md. A primeira cena deve ser forte.\n"
                "- Toda cena traz 'busca' (reserva se a imagem falhar; da mais específica para a mais ampla, ex.: "
                "'Volkswagen truck', depois 'truck') e 'frase_chave' com palavras COMPLETAS da ideia.\n"
                "- Imagens devem respeitar a época e o lugar da história (nada moderno numa história antiga).\n"
                + REGRAS_SENTIDO +
                "- JSON curto: 'descricao' até 12 palavras; 'prompt_ia' só em cena 'ia'; "
                "omita campos opcionais vazios.\n"
                f"{extra}"
                f"Modelos de motion:\n{modelos}\n\nTRECHOS:\n{linhas}",
                S_CENAS, sistema or None, f"direcao.lote{k // LOTE}")
            validas = _validar(r["cenas"], lote, p, deslocar=lote[0]["id"])
            cenas.extend(validas)
            epoca = epoca or r.get("epoca_e_lugar", "")
            resumo = "; ".join(c["descricao"][:60] for c in cenas[-6:])

        final = []
        for n, c in enumerate(cenas):
            ini, fim = trs[c["de"]]["ini"], trs[c["ate"]]["fim"]
            final.append({"n": n, "ini": round(ini, 3), "fim": round(fim, 3), "dur": round(fim - ini, 3),
                          "i0": trs[c["de"]]["i0"], "i1": trs[c["ate"]]["i1"],
                          "fala": " ".join(t["texto"] for t in trs[c["de"]:c["ate"] + 1]), **{
                              k: c.get(k) for k in ("tipo", "funcao", "descricao", "busca", "frase_chave", "preferir_video", "prompt_ia", "motion", "passado", "obra")},
                          # 13/11: o Short perdia estes dois campos aqui, mesmo com a IA respondendo (o filtro da placa e o
                          # juiz nunca viam o 'evitar', e a frase de duas ideias aceitava material genérico)
                          "evitar": c.get("evitar") or [], "duas_ideias": bool(c.get("duas_ideias")),
                          "pessoa": str(c.get("pessoa") or "").strip() or None, "lugar": str(c.get("lugar") or "").strip() or None,
                          "estado": "pendente",
                          "epoca": epoca, "titulo": rot["titulo"]})
        final[-1]["fim"] = tempos["duracao"] + RESPIRO_S
        final[-1]["dur"] = round(final[-1]["fim"] - final[-1]["ini"], 3)
    _herdar_evitar(final, p)
    final = _diretor_cenas(p, rot["titulo"], cartoes_de_item(final, tempos["palavras"], idioma_tela.codigo(e)))
    if longo and (n_g := gancho_real(final, rc["tipos"])):
        log(f"  gancho: {n_g} plano(s) de imagem gerada com lugar buscam primeiro a foto real do lugar")
    if longo:  # a sobra depois da última palavra vira tela preta de fim (fecha no tempo do áudio + respiro)
        npal = len(tempos["palavras"])
        final.append({"n": len(final), "ini": pl["preto"]["ini"], "fim": pl["preto"]["fim"], "dur": round(pl["preto"]["fim"] - pl["preto"]["ini"], 3),
                      "i0": npal, "i1": npal - 1, "fala": "", "tipo": "preto", "material": "preto", "funcao": "Fim",
                      "descricao": "tela preta de fim", "busca": [], "frase_chave": "", "estado": "aprovada", "titulo": rot["titulo"]})
        if rc["tipos"].get("video_gerado") and cfg().get("video_ia") == "externo":
            n_vg = sum(c.get("material") == "video_gerado" for c in final)
            p.aviso("VIDEO_GERADO_CUSTO", f"{n_vg} take(s) de vídeo gerado: cada um gasta créditos da sua conta no site de geração "
                    "(no Flow, Veo 3.1 Lite: 10 créditos por vídeo de 8 s, em 12/11).")
        elif rc["tipos"].get("video_gerado"):
            p.aviso("VIDEO_GERADO_PENDENTE", "Vídeo gerado está desligado ('video_ia' na configuração): esses takes saem como "
                    "imagem gerada com movimento de câmera.")
        avisos = avisos + pl["avisos"]
    gravar_json(p.caminho("direcao", "trechos.json"), trs)
    gravar_json(p.caminho("direcao", "guias.json"), {"quando": time.strftime("%Y-%m-%d %H:%M:%S"), "guias": guias})
    from .micro_direcao import buscas, prompts
    final = prompts(p, buscas(p, final))  # micro-skills: forma da busca e do prompt (refazem só as cenas reprovadas)
    final = mapa_obra.na_obra(p, final)  # análise de pintura: a cena do próprio quadro fica na obra (sem busca nem juiz)
    from ..midia.geografia import _lugares_com_algarismo
    _lugares_com_algarismo(final)  # o roteiro é por extenso para a voz; lugar, busca e tela com algarismo ("<N> de <mês>")
    gravar_json(p.caminho("direcao", "cenas.json"), final)
    from ..memoria_canal import registrar_lugares
    registrar_lugares(p, final)  # memória do canal: os lugares principais deste vídeo
    sobre = sobreposicoes(final, tempos["palavras"], tempos["duracao"], rc) if rc else []
    sobre = _quando(sobre, final, tempos["palavras"], p)
    alvo = next((c for c in final if c["ini"] <= gancho < c["fim"]), None) if gancho else None
    if alvo and alvo["tipo"] not in ("motion", "preto"):  # o título do vídeo pousa no fim do gancho (com o impacto do som)
        fim_t = min(alvo["fim"], gancho + 2.6)
        sobre = [{**o, "fim": min(o["fim"], round(gancho, 3))} if o["ini"] < gancho < o["fim"] and gancho - o["ini"] >= 1.0 else o
                 for o in sobre]  # a que atravessa o título termina onde ele começa
        sobre = [o for o in sobre if o["fim"] <= gancho or o["ini"] >= fim_t]
        sobre.append({"cena": alvo["n"], "ini": round(gancho, 3), "fim": round(fim_t, 3), "titulo_video": True,
                      # o título inteiro: o corte em 60 letras deixou o título cortado no meio na tela
                      "motion": {"modelo": "palavra_chave", "texto": rot["titulo"]}})
        sobre.sort(key=lambda o: o["ini"])
    gravar_json(p.caminho("direcao", "gancho.json"), {"fim": gancho})
    sobre = sem_repetir(sobre, ja_mostrados(Path(p.caminho("direcao")).parent))
    _lugares_com_algarismo(sobre)
    conferir_numeros(final, sobre, idioma_tela.codigo(e), p, " ".join(str(f.get("afirmacao") or "") for f in rot.get("fontes") or []))
    sem_origem_na_tela(final, sobre, p)
    from ..numeros import estilo_ja
    ja = idioma_tela.codigo(e) == "ja"  # um estilo só de número na tela: o de 万, sem vírgula de milhar
    for m in (x.get("motion") or {} for x in final + sobre):
        # a seta vira travessão: a fonte do cartão de lugar não tem "→" e desenhou "<LUGAR> □ <LUGAR>"
        m.update({k: (estilo_ja(m[k]) if ja else m[k]).translate(SETAS) for k in ("valor", "valor_b", "texto", "titulo", "rotulo")
                  if isinstance(m.get(k), str)})
    from ..numeros import algarismos  # o roteiro é por extenso para a voz; na tela, algarismo (teste da Beta 2, 22/11)
    cod = idioma_tela.codigo(e)
    for x in final + sobre:
        m = x.get("motion") or {}
        m.update({k: algarismos(m[k], cod) for k in ("texto", "titulo", "rotulo", "rotulo_b") if isinstance(m.get(k), str)})
        if isinstance(x.get("frase_chave"), str):
            x["frase_chave"] = algarismos(x["frase_chave"], cod)
    if ja:  # a frase-chave da cena vira o cartão de lugar e a capa: "6,700円" sobrava ali
        for x in final + sobre:
            if isinstance(x.get("frase_chave"), str):
                x["frase_chave"] = estilo_ja(x["frase_chave"])
    gravar_json(p.caminho("direcao", "cenas.json"), final)  # o número consertado no cartão
    if idioma_tela.codigo(e) != "pt":  # trava antes do render: português na tela de vídeo em outro idioma
        idioma_tela.conferir(p, final, sobre)
        gravar_json(p.caminho("direcao", "cenas.json"), final)  # os textos traduzidos das cenas
    gravar_json(p.caminho("direcao", "sobreposicoes.json"), sobre)
    for a in avisos:
        p.aviso("RITMO", a)
    img = sum(c["dur"] for c in final if c["tipo"] != "preto") or 1.0
    gravar_json(p.caminho("direcao", "plano_ritmo.json"), {
        "meta": rc["motion_pct"] if rc else None, "planejado": cobertura(final, sobre, tempos["duracao"]),
        "efetivo": None, "duracao": tempos["duracao"], "avisos": avisos,
        "painel": {"alvo": rc["tipos"], "sobre_min": rc["sobre_min"], "sobre": len(sobre),
                   "planejado": {k: round(100 * sum(c["dur"] for c in final if c.get("material") == k) / img, 1) for k in rc["tipos"]}}
        if longo else None})
    cont = {t: sum(1 for c in final if c["tipo"] == t) for t in ("estoque", "ia", "motion")}
    log(f"  {len(final)} cenas: {cont}" + (f", {len(sobre)} motion(s) sobre a filmagem" if sobre else ""))
    shutil.rmtree(p.caminho("direcao", "lotes", "x").parent, ignore_errors=True)  # a guarda dos lotes só serve à etapa interrompida
    return sha(repr((final, sobre)))
