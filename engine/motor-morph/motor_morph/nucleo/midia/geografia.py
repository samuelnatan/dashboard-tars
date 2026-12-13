# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Vídeo de lugar usa material do lugar: filtro por lugar, região e país, lista de estabelecimentos, acervo de fotos do
lugar, pontos no mapa e a grafia do nome na tela."""
from __future__ import annotations

import re
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import requests
from PIL import Image
from . import youtube
from ..config import cfg
from .usados import reciclada
from ..util import ler_json, log, sha
from . import bancos, etiquetas, julgamento
from .paises import PAISES_NA_FONTE, escritos as _paises_escritos  # a tabela do país escrito na etiqueta

ASSUNTO_MIN = 0.0001  # abaixo disso o juiz não viu o assunto (o mesmo valor do estudo de canal, mimico_dna)


# ---- vídeo de lugar usa material do lugar (regra de edição) ----
# "Se o canal é vídeo e imagem do local, o vídeo é vídeo e imagem DO LOCAL." Na cena de lugar (campo 'lugar' da direção)
# só vale o material cuja fonte liga a imagem a esse lugar, ou ao departamento ou região dele; genérico ou de outro
# lugar é falha. Ordem: filmagem do lugar, foto do lugar, o mesmo da região, imagem gerada do TIPO do lugar, motion.
# Linha de base medida: num vídeo de lista a fonte citava o lugar em 17% do tempo de tela.
LUGAR_OCO = frozenset("de del la las los el the and of des do dos da das y e".split())  # ligações do nome, que não distinguem um lugar
DIVISOES = frozenset("department departamento province provincia state estado region regiao county district distrito".split())
_REGIOES: dict[str, str | None] = {}  # lugar -> departamento ou região (do geocodificador); a etapa de mídia preenche
_REGIAO_DO_VIDEO: list = [None]       # o departamento que mais aparece entre os lugares do vídeo (desempata homônimo)
_MAPAS: set[str] = set()              # lugares que já ganharam o mergulho de satélite nesta mídia (um por lugar: custa 1 a 3 min)
_SATELITES: set[str] = set()          # pontos ("gibs:lat,lon") com mergulho neste vídeo, blocos anteriores incluídos
_CARTOES: dict[str, list[float]] = {}  # lugar -> início das cenas com o cartão (ou o mergulho) dele nesta mídia
ACERVO_FOTOS, ACERVO_VIDEOS = 40, 4   # o que a busca do lugar pede: fotos à Wikimedia e vídeos ao YouTube (até 8 momentos de cada)


# Juiz por checklist da cena de lugar. Perguntas fechadas, e quem responde é a PLACA: cada pergunta é um grupo de rótulos do SigLIP (em inglês, que ele
# entende melhor) e o grupo de maior nota diz o que a imagem é. Só "vista" entra; os outros são eliminatórios e reprovam
# com o nome do motivo. Uma contagem simples de "sim" não serve: com 6 de 8 passavam guerra e gente posando.
# Medido em 173 imagens de um vídeo de lista de lugares que a produção aprovou ou trocou à mão: a placa reprovou 28 das
# 35 ruins e 3 das 90 boas (92% de acerto, 0 tokens); o Haiku com as mesmas perguntas, 29 e 6 (90%, ~1 mil tokens por
# imagem); o pedido de hoje (nota geral) no Sonnet, 26 e 23 (74%).
CHECKLIST_LUGAR = {
    "vista": ["a street in a small town", "the exterior of a building", "a countryside landscape", "an aerial view of a town",
              "a church", "a town square"],
    "gente em primeiro plano": ["a group of people posing for a photo", "people at a meeting or conference", "a portrait of a person",
                                "a person standing close to the camera", "a selfie of a person talking to the camera"],
    "imagem antiga ou de guerra": ["an old black and white photograph", "soldiers in a war",
                                   "an old engraving or illustration from a newspaper"],
    "mapa, desenho ou documento": ["a map", "a painting", "a drawing", "a document or printed page with text"],
    "loja ou placa": ["a shopping mall or store front with brand logos", "a sign or plaque with text"],
    "detalhe sem lugar": ["a close-up of leaves or plants", "a close-up of an object"],
    "câmera de carro": ["a dashcam view of a road from inside a car", "a photo taken through a car windshield with the hood visible"],
}
# Foto de rua tirada de dentro do carro (capô, para-brisa, limpador): é do lugar, mas tem cara de amador. É decisão de
# questão de gosto: True = sai; para aceitar, troque para False (uma linha). Prova de 17/11: com o
# piso de 0,15 saem 21 das 320 escolhidas, todas do Mapillary; sem o piso sairiam 36, e as 15 a mais são ruas comuns
# vistas da pista, sem capô. No conjunto do vídeo de 15/11, 1 das 90 boas.
CAMERA_DE_CARRO_SAI = True
PISO_ROTULO = {r: 0.15 for r in CHECKLIST_LUGAR["câmera de carro"]}  # nota mínima para o rótulo contar
_ROTULOS = [(a, r) for a, rs in CHECKLIST_LUGAR.items() for r in rs]
# Rótulo que elimina mesmo perdendo para a "vista": a nota dele vale este tanto de vezes. Na rua com uma pessoa em
# destaque a placa dá mais nota à rua que à pessoa. Prova de 17/11 (320 escolhidas, 7 trocadas à mão por pessoa em
# destaque): com peso 4 saem 5 das 7 (a selfie de vlog, o vulto de noite, 3 pedestres colados na câmera) e 1 das 295
# boas; com peso 1, 4 e 0. As outras 2 a miniatura não mostra (a sombra do fotógrafo; a pessoa só aparece no trecho).
# No conjunto do vídeo de 15/11 (173 imagens) nenhuma das 90 boas sai por eles.
PESO_ROTULO = {"a person standing close to the camera": 4, "a selfie of a person talking to the camera": 4}
TIPOS_DE_LUGAR = ("a street with houses in a small town", "the facade of a typical old house", "a countryside landscape near a small town")


def _vista_do_lugar(notas: list[float], item: bool = False) -> tuple[float, str | None]:
    """O checklist da placa numa imagem: (nota de vista, None) quando ela é uma vista de lugar (rua, prédio, praça,
    paisagem, vista aérea); (0, motivo) quando é outra coisa (gente, guerra, mapa, loja, detalhe). Nada parece com a
    imagem (tudo abaixo de ASSUNTO_MIN): (0, None), nem vista nem reprovada. `item`: a cena é de um estabelecimento,
    e a fachada da loja com a placa dele é a vista certa."""
    melhor: dict[str, float] = {}
    for (a, r), v in zip(_ROTULOS, notas):
        if v >= PISO_ROTULO.get(r, 0) and (CAMERA_DE_CARRO_SAI or a != "câmera de carro"):
            melhor[a] = max(melhor.get(a, 0.0), v * PESO_ROTULO.get(r, 1))
    a = max(melhor, key=melhor.get)
    if melhor[a] < ASSUNTO_MIN:
        return 0.0, None
    return (melhor[a], None) if a == "vista" or item and a == "loja ou placa" else (0.0, a)


# A própria fonte diz que a imagem é antiga ou é arte: a categoria da Wikimedia ("History of <lugar>", "<Lugar> in the
# 1870s", "Wood engravings from <país>", "<Lugar> in art") e o ano no nome do arquivo ("1876 <rua>", "(-1938)")
FONTE_ANTIGA = re.compile(r"\bhistory of\b|\bin art\b|\bengravings?\b|\bwoodcuts?\b|\blithographs?\b|\bold (photographs|postcards|maps)\b"
                          r"|\b(paintings?|drawings?|postcards?) (of|by|from|in)\b|\bin the \d{4}s\b|\bhistorical (images|photographs)\b", re.I)
ANO_NO_NOME = re.compile(r"^File:\s*1[5-9]\d\d\b|\((?:-|ca?\.? ?)?1[5-9]\d\d\)")
ANTIGA = "imagem antiga ou de guerra"
# A fonte diz que a imagem não mostra o lugar (18/11, 22 planos trocados à mão): a Terra vista da estação espacial e a
# imagem de satélite têm a coordenada do lugar (um povoado de serra ganhou litoral e nuvens), e a foto de um inseto ou de
# uma planta feita ali é do bicho, não do povoado (11 insetos num povoado)
FONTE_ESPACO = re.compile(r"\biss\d{3}-e-\d+|view of earth|earth observations?|astronaut photograph|from space\b"
                          r"|satellite (image|picture|photo|view)|\blandsat\b|\bsentinel-\d|\bmodis\b", re.I)
FONTE_ESPECIME = re.compile(r"inaturalist|\bspecimens?\b|species of (insect|plant|fungus|bird|animal|moth|beetle|spider|fly)"
                            r"|\b(coleoptera|lepidoptera|diptera|hymenoptera|hemiptera|orthoptera|odonata|araneae|insects|beetles"
                            r"|moths|butterflies|spiders|fungi|flora|fauna) (of|in)\b|\((syrphidae|[a-z]+idae)\)", re.I)
# Caso real (18/11): o acervo de uma cidade era quase só "Fire-fighting-facility…" e 10 cenas mostraram um hidrante na grama
FONTE_OBJETO = re.compile(r"fire[- ]?fighting[- ]facilit|\bhydrants?\b|\bhydrant[yó]w?\b|\bmanholes?\b|(traffic|road|street) signs?\b"
                          r"|utility poles?\b|(electricity|power) pylons?\b|\btransformer (station|box)", re.I)


def sem_cor(img: Image.Image) -> bool:
    """Foto em preto e branco: os três canais quase iguais em toda a miniatura. Nas 493 imagens medidas (17/11) as
    preto e branco deram 0,0 a 0,2 e a colorida mais apagada (neblina, neve) 4,9. A sépia fica para a fonte.
    shortcut: PIL na CPU sobre 1 mil pixels (custo desprezível, a imagem já está aberta), como o dhash."""
    px = img.convert("RGB").resize((32, 32)).tobytes()
    return sum(max(px[i:i + 3]) - min(px[i:i + 3]) for i in range(0, len(px), 3)) / (len(px) // 3) <= 2


def _fonte_antiga(c: dict) -> bool:
    if c.get("provedor") != "wikimedia":
        return False
    nome = str(c.get("sobre") or "").split(" Category:")[0]  # o "sobre" da Wikimedia começa pelo nome do arquivo
    return bool(ANO_NO_NOME.search(nome) or any(FONTE_ANTIGA.search(str(k)) for k in c.get("categorias") or []))


def _eliminada(c: dict, cena: dict, motivo: str | None) -> str | None:
    """As perguntas eliminatórias da cena de lugar que o CÓDIGO responde, junto com a da placa (`motivo`). Prova de
    17/11: uma xilogravura, uma pintura sépia e uma foto de 1876 (2 vezes) entraram em falas de hoje sobre preço de
    imóvel, e a placa via "praça" e "igreja". Cena do presente: sai a imagem sem cor, a que a fonte diz ser antiga ou
    arte e o desenho. Cena que a direção marcou como lembrança ('passado'): a imagem antiga é a certa e fica; a Terra
    vista da estação espacial e o inseto saem igual (18/11: 6 fotos da ISS entraram em dois povoados, todas
    em cenas 'passado', que pulavam a fonte inteira)."""
    if motivo and not (cena.get("passado") and motivo == ANTIGA):
        return motivo
    fonte = str(c.get("sobre") or "")
    if FONTE_ESPACO.search(fonte):
        return "vista do espaço ou de satélite"
    if FONTE_ESPECIME.search(fonte):
        return "espécime (inseto, planta), não o lugar"
    if FONTE_OBJETO.search(fonte):
        return "equipamento de rua (hidrante, placa, poste), não o lugar"
    if cena.get("passado"):
        return None
    if c.get("tipo_img") == "desenho":
        return "mapa, desenho ou documento"
    return ANTIGA if c.get("sem_cor") or _fonte_antiga(c) else None


def _pela_placa(c: dict, cena: dict) -> bool:
    """Cena de lugar resolvida sem a IA: a fonte liga a candidata ao lugar (código) e a placa respondeu o checklist
    (é uma vista de lugar, sem marca, legenda nem barra). A frase de duas ideias continua indo ao juiz por IA."""
    return bool(cena.get("lugar") and not cena.get("duas_ideias") and c.get("vista") and not c.get("comercial")
                and not julgamento._problemas_qc(c) and _vale_para_o_lugar(c, cena))


def _sentido_do_lugar(cena: dict) -> str:
    """Linha a mais do pedido ao juiz por IA na cena de lugar: a vista do lugar vale mesmo sem o assunto exato da frase."""
    if not cena.get("lugar"):
        return ""
    return (f"Esta fala é do trecho sobre {cena['lugar']} e a fonte de cada candidata já a liga a esse lugar ou à região dele: "
            "uma vista do lugar (rua, casas, praça, paisagem) é 'generico' mesmo sem mostrar o assunto exato da frase; 'errado' "
            "só se contradiz a fala ou se não mostra nem o lugar nem o assunto da frase.\n")


_PAISES: dict[str, list[str]] = {}  # "época e lugar" do vídeo -> nomes do país (em inglês e como a direção escreveu); a etapa de mídia preenche


def _paises(cena: dict) -> list[str]:
    """Os nomes do país do vídeo, pelo geocodificador (_regioes_dos_lugares). "Época e lugar" é texto livre da IA: em
    já veio "Cidade, Região, País, 2020" e o 1.º trecho, que valia como país, era a cidade. Sem a resposta do
    geocodificador vale esse 1.º trecho sem número (ex.: "País, década de 2020")."""
    epoca = str(cena.get("epoca") or "")
    primeiro = next((x.strip() for x in epoca.split(",") if x.strip() and not any(ch.isdigit() for ch in x)), "")
    return _PAISES.get(epoca) or ([primeiro] if primeiro else [])


def _pais(cena: dict) -> str:
    """O país do vídeo, em inglês quando o geocodificador respondeu (é como os bancos escrevem)."""
    return (_paises(cena) or [""])[0]


def _com_pais(nome: str, cena: dict) -> str:
    """O texto da busca do lugar. Nome em outra escrita vai sozinho: "<kanji> <país>" não acha nada na Wikimedia e "<kanji>"
    acha a foto do povoado (18/11); quem confere que é o lugar é a fonte (_nivel_do_lugar), não a palavra do país."""
    pais = _pais(cena)
    return nome if not pais or not _palavras(nome) or julgamento._plano(pais) in julgamento._plano(nome) else f"{nome} {pais}"


def _palavras(t) -> list[str]:
    """As palavras de um texto, sem acento, pontuação nem ligações (para comparar nomes de lugar)."""
    return [w for w in re.findall(r"[a-z0-9]+", julgamento._plano(t)) if w not in LUGAR_OCO]


def _cita_lugar(c: dict, nome: str | None) -> bool:
    """A fonte da candidata traz o nome do lugar? As palavras do nome inteiras, seguidas e na ordem, fora as ligações:
    "<Nome> del <Santo>" casa com "<Nome> de <Santo>"; "<A> de la <B>" não casa com "la <a> vista
    desde la <b>", nem um nome curto com "<nome>ville"."""
    partes = _palavras(nome)
    if not partes:  # nome em outra escrita: inteiro no texto da fonte, ou a foto veio da busca por esse nome (_wiki_acervo)
        nativo = julgamento._plano(nome).replace(" ", "")
        return bool(nativo) and (nativo in julgamento._texto_da_fonte(c).replace(" ", "") or julgamento._plano(c.get("achada_por")).replace(" ", "") == nativo)
    return bool(partes) and f" {' '.join(partes)} " in f" {' '.join(_palavras(julgamento._texto_da_fonte(c)))} "


TIPO_DIVISAO = DIVISOES | frozenset("powiat gmina wojewodztwo voivodeship municipality municipio municipalidad kreis landkreis oblast canton prefecture".split())
_LATINO: dict[str, str] = {}  # região em outra escrita -> como os bancos a escrevem (kanji -> latino); a etapa de mídia preenche
_PONTOS: dict[str, dict] = {}  # lugar -> o ponto dele depois do desempate dos homônimos (_pontos_do_video); a etapa de mídia zera
LONGE_KM = 25      # foto da Wikimedia com coordenada a mais que isso do lugar é do homônimo (um palácio vizinho, a 45 km)
DESEMPATE_KM = 20  # o 1.º da lista do geocodificador a mais que isso de todos os outros lugares do vídeo: suspeito de homônimo


def _km(a, b) -> float:
    """Distância em km entre dois pontos (lat, lon)."""
    import math
    (la1, lo1), (la2, lo2) = ((math.radians(float(p[0])), math.radians(float(p[1]))) for p in (a, b))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def _outra_divisao(complemento: str | None, adm: list[str]) -> bool:
    """O complemento da categoria ("..., <divisão> <A>") nomeia OUTRA divisão do mesmo tipo que uma das do lugar
    ("<divisão> <B>")? Só compara quando o tipo aparece dos dois lados: "<B> County" contra "<divisão> <B>"
    não diz nada (idiomas diferentes) e a categoria continua valendo."""
    q = set(_palavras(complemento))
    for a in adm:
        ws = set(_palavras(a))
        tipo = ws & TIPO_DIVISAO
        if tipo & q and not (ws - tipo) & q:
            return True
    return False


def _categoria_do_lugar(c: dict, nome: str, divisao: bool = False) -> bool:
    """Wikimedia: alguma categoria da foto é a do lugar ("<Lugar>, <País>", "Churches in <lugar>", "<Lugar>, <Região>",
    "Monumento a <pessoa> (<Região>)")? Categoria que só contém o nome não vale ("Posta del <Lugar>", "<Lugar> <Pessoa>",
    "Busts of <pessoa>"). `divisao`: o nome é de departamento ou região e vale com a palavra ao lado ("<Lugar> Department");
    para a cidade não vale ("<Lugar> Region" é de outro país, não a cidade)."""
    sufixo = "( department| province| state| region)?" if divisao else ""
    padrao = re.compile(rf"(^|\b(in|of|en|de|from|at) |, |\(){re.escape(julgamento._plano(nome))}{sufixo}(?P<q>, [\w .]+| \([\w .]+\))?\)?$")
    # o homônimo de outra divisão não vale: "Fire station in <lugar>, <divisão> <A>" entrou em <lugar> do
    # <divisão> <B> (17/11); as divisões do lugar vêm do geocodificador (_pontos_do_video)
    adm = (_PONTOS.get(nome) or {}).get("adm") or []
    # a categoria exata do lugar leva a divisão ao lado ("<Lugar>, <Região> <divisão>"): na Commons o nome sozinho
    # é do outro lugar. "Post Office in <lugar>" é uma cidade de outra região: 11 fotos dela entraram na aldeia do
    # vídeo. Com o país ao lado ("<Lugar>, <País>") o nome sozinho continua valendo
    exata = julgamento._plano(bancos._CATEGORIAS.get((_PONTOS.get(nome) or {}).get("wikidata")))
    so_com_divisao = exata.startswith(julgamento._plano(nome) + ",") and bool(set(_palavras(exata[len(julgamento._plano(nome)):])) & TIPO_DIVISAO)
    return any((m := padrao.search(julgamento._plano(k))) and not _outra_divisao(m.group("q"), adm) and not (so_com_divisao and not m.group("q"))
               for k in c["categorias"])


NOME_DE_DATA = re.compile(r"^\d{1,2} de \w+$")  # "<dia> de <mês>": também é nome de rua e de bairro no país inteiro
# a palavra antes do nome-data diz que é a rua, o bairro ou a instituição, não o povoado ("Avenida <data>, <cidade>",
# "Mercado <data> de <cidade>", "ACTO <DATA>": entraram numa lista de povoados, 14/11)
RUA_ANTES = frozenset("avenida av avda calle bulevar boulevard barrio mercado acto plaza liceo escuela colegio club rambla "
                      "estadio hospital edificio parque rua bairro praca".split())


def _rua_com_o_nome(c: dict, nome: str) -> bool:
    """A fonte cita o nome-data logo depois de "avenida", "barrio", "mercado"...?"""
    ws, alvo = _palavras(julgamento._texto_da_fonte(c)), _palavras(nome)
    return any(ws[i:i + len(alvo)] == alvo and i and ws[i - 1] in RUA_ANTES for i in range(len(ws)))


LIGA_RUA = frozenset("de del la republica".split())  # "Avenida <País>", "Rambla República de <País>": é a rua, não o país
NAO_E_O_PAIS = re.compile(r"\b(rio uruguay|uruguay river|concepcion del uruguay)\b")  # o rio e a cidade de outro país com o nome


def _de_outro_pais(c: dict, cena: dict) -> bool:
    """A fonte diz que a imagem é de OUTRO país? A coordenada da foto decide quando existe; sem ela, a fonte que cita
    outro país e não cita o do vídeo. Exemplo: dois
    povoados valiam só pelo nome, e há os dois num país vizinho; o nome do país solto também é um rio e uma cidade
    de outro país. O país que é parte do nome do lugar ("Villa <País>", "Colonia <Gentílico>") não conta.
    shortcut: a fonte que cita os dois países passa (fronteira, história); estado ou cidade sem o país ("<estado>") não
    é conferido aqui, a falta do nome do lugar na fonte já o barra."""
    proprios = {julgamento._plano(x) for x in _paises(cena)}
    meu = next((k for k, ns in PAISES_NA_FONTE.items() if proprios & set(ns)), None)
    if c.get("pais_coord") and meu:
        return str(c["pais_coord"]).lower() != meu
    fonte = c.get("titulo") if c.get("provedor") == "youtube" else f"{c.get('titulo')} {c.get('pagina')} {c.get('id')} {c.get('sobre')}"
    nome = " ".join(re.findall(r"[a-z]+", julgamento._plano(cena.get("lugar"))))
    ws = NAO_E_O_PAIS.sub("|", " ".join(re.findall(r"[a-z]+", julgamento._plano(fonte))))
    ws = (re.sub(rf"\b{re.escape(nome)}\b", "|", ws) if nome else ws).split()

    def cita(nomes) -> bool:
        for alvo in (n.split() for n in nomes):
            for i in range(len(ws) - len(alvo) + 1):
                if ws[i:i + len(alvo)] == alvo:
                    j = i - 1
                    while j >= 0 and ws[j] in LIGA_RUA:
                        j -= 1
                    if j < 0 or ws[j] not in RUA_ANTES:
                        return True
        return False
    if not proprios or cita(proprios | set(PAISES_NA_FONTE.get(meu, ()))):
        return False
    return any(cita(ns) for k, ns in PAISES_NA_FONTE.items() if k != meu)


def _nivel_do_lugar(c: dict, cena: dict) -> int | None:
    """0 = a fonte liga a imagem ao lugar da cena; 1 = ao departamento ou à região dele; None = sem ligação. Nome de uma
    palavra só é de muitos lugares e de muita coisa: a busca "<Lugar> <País>" da Wikimedia devolveu uma avenida de
    outro país, um ator com o mesmo nome e 5 fotos de um ponto histórico de outra região (13/11); o nome de uma divisão
    pode ser sobrenome, herói e estado. Para esses nomes a foto da Wikimedia vale pela CATEGORIA dela; nos outros
    bancos a fonte precisa trazer junto o país ou a região (para a região: o país, ou "departamento", "estado" ao lado).
    shortcut: fora da Wikimedia o homônimo dentro do mesmo país ainda passa; conferir pela coordenada quando doer."""
    lugar, pais = str(cena.get("lugar") or ""), _pais(cena)
    pt = _PONTOS.get(lugar)
    if pt and c.get("coord") and _km(c["coord"], (pt["lat"], pt["lon"])) > LONGE_KM:
        return None  # a coordenada da própria foto diz que ela é de outro lugar com o mesmo nome
    if c.get("pais_coord") and _de_outro_pais(c, cena):
        return None  # a coordenada da foto cai em outro país
    if c.get("categorias") and _de_outro_pais({"sobre": " ".join(map(str, c["categorias"]))}, cena):
        return None  # categoria "in <país>" na foto achada pela coordenada de um lugar de fronteira (24/11)
    if c.get("perto") and julgamento._plano(c["perto"]) == julgamento._plano(lugar):  # veio pela coordenada ou pela categoria exata do lugar
        return 0
    if _de_outro_pais(c, cena):
        return None  # a fonte diz outro país e não o do vídeo: "<Lugar>, <outro país>" não é o <lugar> do vídeo
    regiao, fonte = _REGIOES.get(lugar), julgamento._texto_da_fonte(c)
    nativo = not _palavras(lugar)  # nome em outra escrita: a região é a do vídeo quando o geocodificador não conhece o lugar
    regioes = [r for r in dict.fromkeys([regiao, *([_REGIAO_DO_VIDEO[0]] if nativo else [])]) if r]
    do_pais = not pais or any(julgamento._plano(n) in fonte for n in _paises(cena))
    da_regiao = any(_cita_lugar(c, r) for x in regioes for r in (x, _LATINO.get(x)) if r)

    def liga(nome, ancora, divisao=False):  # a fonte liga a imagem a este nome?
        if not nome or not _cita_lugar(c, nome):
            return False
        if c.get("provedor") == "youtube" and not _cita_lugar({"sobre": c.get("titulo")}, nome):
            return False  # vídeo vale pelo título: a descrição de um diário de viagem cita vários lugares (13/11)
        if not _palavras(nome):  # outra escrita: o país não desempata (o kanji há em duas regiões); a fonte tem de citar a região
            return da_regiao
        if NOME_DE_DATA.match(nome):  # nome-data: precisa do departamento na fonte (o país não basta) e não pode ser a rua
            return da_regiao and not _rua_com_o_nome(c, nome) and (c.get("categorias") is None or _categoria_do_lugar(c, nome, divisao))
        if len(_palavras(nome)) > 1:  # nome de duas palavras há em vários países (24/11): o país ou a região também
            return bool(ancora) or divisao
        return bool(ancora) and (c.get("categorias") is None or _categoria_do_lugar(c, nome, divisao))
    if liga(lugar, do_pais or julgamento._plano(pais) in julgamento._plano(lugar) or da_regiao):
        return 0
    if c.get("provedor") == "youtube" and not DIVISOES & set(_palavras(c.get("titulo"))):
        return None  # vídeo de outro lugar da região: "<Lugar> <Região> 4k" entrava em dois outros povoados
    return 1 if liga(regiao, do_pais or DIVISOES & set(_palavras(fonte)), divisao=True) else None


# Item 6 (17/11). Medido nos 4 vídeos de lugar: 60 a 89% dos planos de material real têm 'lugar'; nos outros vídeos, 0%
LUGAR_VIDEO_MIN = 0.4  # fração dos planos de material real com 'lugar' que faz o vídeo ser "de lugar"
BLOCO_MIN = 3          # de 4 cenas de lugar seguidas, quantas no mesmo lugar para ele abrir um trecho do vídeo
PLANO_COBRE = 0.3      # os principais do plano valem quando são o lugar de pelo menos esta fração das cenas de lugar
TRECHO_MIN = 5         # com o plano do roteiro: cenas do lugar para o trecho valer para as falas sem lugar em volta. Na prova
# de 17/11 o gancho da abertura citava uma aldeia 4 vezes e as 30 falas seguintes herdariam essa aldeia; as partes de
# verdade têm de 9 a 36 cenas, e a aldeia do município com 3 ou 4 deixa as falas com o município de antes
_LUGARES_DO_VIDEO: list[str] = []  # os lugares que têm trecho no vídeo e a região dele; a etapa de mídia preenche (herdar_lugar)


def lugar_do_video(cenas: list[dict]) -> str | None:
    """A região de um vídeo de lugar: a que mais aparece entre os lugares dele (geocodificador) ou, sem ela, o país.
    None = o vídeo não é de lugar (menos de LUGAR_VIDEO_MIN dos planos de material real têm 'lugar')."""
    reais = [c for c in cenas if c.get("tipo") == "estoque"]
    com = [c for c in reais if c.get("lugar") and not c.get("lugar_herdado")]
    if not com or len(com) < LUGAR_VIDEO_MIN * len(reais):
        return None
    return _REGIAO_DO_VIDEO[0] or _pais(com[0]) or Counter(c["lugar"] for c in com).most_common(1)[0][0]


_SO_VISTAS: list = [False]  # o molde do canal diz que só a vista do lugar exige material do lugar (so_vistas); a mídia preenche


def so_vistas(entrada: dict) -> bool:
    """Canal de TEMA: o vídeo fala de um tipo de coisa e cita cidades. Só o plano que mostra a cidade
    exige material dela; objeto, documento e celular vêm do banco, como o molde mede. Quem liga é o molde do
    Mímico: pacote.json com "midia": {"lugar": "vistas"}. Sem isso vale a regra do vídeo de lugar (banco genérico
    nunca numa cena de lugar)."""
    from ..opcionais import PACOTES, pacote_de
    pid = pacote_de(entrada)
    return bool(pid) and ((ler_json(PACOTES / pid / "pacote.json", {}) or {}).get("midia") or {}).get("lugar") == "vistas"


def soltar_temas(cenas: list[dict]) -> int:
    """Canal de tema: o plano de material real cujas buscas não pedem o lugar deixa de ser cena de lugar e busca nos
    bancos; 'lugar_citado' guarda a cidade da fala. É vista do lugar quando mais da metade das buscas traz o nome dele.
    Caso real (25/11): a direção pedia um documento genérico com lugar "<estado>"; nenhum material é
    "do <estado>", 99 planos caíram em mapa ou motion e o vídeo saiu com 42% de motion num canal que mede 0 a 2%."""
    soltos = 0
    for c in cenas:
        nome, buscas = julgamento._plano(c.get("lugar")), [julgamento._plano(b) for b in c.get("busca") or []]
        if c.get("tipo") == "estoque" and nome and sum(nome in b for b in buscas) * 2 <= len(buscas):
            c["lugar_citado"], c["lugar"] = c["lugar"], None
            soltos += 1
    return soltos


def solta(cena: dict) -> bool:  # cena sem lugar de canal de tema (liberada por soltar_temas ou criada sem lugar): passa pela conferência de país
    return not cena.get("lugar") and bool(cena.get("lugar_citado") or _SO_VISTAS[0])


def _e_a_regiao(lugar, regiao) -> bool:
    """O 'lugar' da cena é a própria região do vídeo? Também pela forma em letras latinas: a direção escreve o kanji numa
    cena e a forma latina em outra, e sem o geocodificador a região do vídeo vem de "época e lugar" em letras latinas."""
    a, b = julgamento._plano(lugar), julgamento._plano(regiao)
    return bool(a) and (a == b or _LATINO.get(str(lugar)) == b or _LATINO.get(str(regiao)) == a)


def _de_outra_regiao(lugar: str) -> bool:
    """O geocodificador pôs este lugar numa região que não é a do vídeo?"""
    dom, reg = _REGIAO_DO_VIDEO[0], _REGIOES.get(lugar)
    return bool(dom and reg and reg != dom)


def _principais(p, cenas: list[dict]) -> list[str]:
    """Os lugares principais do vídeo pelo mesmo critério da memória do canal: o tema (no título) e os itens da lista
    (o cabeçalho de cada parte do plano do roteiro). Sem plano, ou sem lugar nenhum nele: [] (vale a regra dos trechos)."""
    raiz = p.pasta.parent.parent if p.pasta.parent.name == "blocos" else p.pasta
    plano = ler_json(raiz / "roteiro" / "plano.json", None)
    if not isinstance(plano, dict) or not plano.get("partes"):
        return []
    # o mesmo critério de memoria_canal.principais, com a comparação que guarda o kanji (lá o nome em kanji vira texto
    # vazio e todo lugar "está" no título)
    alvo = julgamento._plano(" | ".join([str(plano.get("titulo") or p.entrada.get("titulo") or ""),
                              *(str(x.get("objetivo") or "").split(":")[0] for x in plano["partes"])]))
    return sorted(l for l in {c["lugar"] for c in cenas if c.get("lugar")} if julgamento._plano(l).strip() and julgamento._plano(l) in alvo)


def herdar_lugar(cenas: list[dict], principais: list[str] | tuple = ()) -> int:
    """Vídeo de lugar: o plano de material real sem 'lugar' herda o do trecho em que está. Um trecho abre quando
    BLOCO_MIN de BLOCO_MIN + 1 cenas de lugar seguidas são do mesmo lugar: a cidade citada de passagem no trecho de
    outra não o troca ("a 40 km da capital", no meio de outra cidade). Antes do 1.º trecho o plano herda a região do vídeo, e aí vale o
    material de qualquer lugar dele. Num vídeo de lista de cidades (15/11) esses planos pegaram foto genérica de
    banco (dinheiro, casal, escritório) e vídeo de outro país: 105 trocados à mão. Devolve quantos planos herdaram.
    O plano cujo 'lugar' é largo demais herda também (prova de 17/11, 5 trocados à mão): o país inteiro (o nome do país trouxe
    uma igreja e uma estrada de outra região) e o lugar de outra região citado de passagem (a capital, do ministério,
    num vídeo de cidadezinhas de uma região). O país nunca abre trecho; o lugar de fora só com um trecho de verdade.
    `principais` (o tema e os itens da lista, do plano do roteiro): só eles abrem trecho. O lugar que não é principal
    fica com o material dele só quando é citado dentro do trecho de UM principal (a aldeia do município, o lago da cidade);
    citado em mais de um trecho ou fora de todos, é comparação ou a região inteira e herda. Na prova de 17/11, a capital
    (25 cenas, a base de comparação) tinha trecho e acervo próprios e deu 9 das 26 trocas à mão; a região tinha um
    acervo dela, de onde veio o vídeo com logo."""
    _LUGARES_DO_VIDEO.clear()
    regiao = lugar_do_video(cenas)
    if not regiao:
        return 0

    def pais(c):  # também pela forma latina: a direção escreve o país em kanji e ele vem em inglês (caso real, 18/11)
        nomes = {julgamento._plano(x) for x in _paises(c)}
        return julgamento._plano(c["lugar"]) in nomes or _LATINO.get(str(c["lugar"])) in nomes
    de_lugar = [c for c in cenas if c.get("lugar") and not pais(c) and not _e_a_regiao(c["lugar"], regiao)]
    donos = {julgamento._plano(l) for l in principais if not _e_a_regiao(l, regiao)}
    if sum(julgamento._plano(c["lugar"]) in donos for c in de_lugar) < PLANO_COBRE * len(de_lugar):
        # o plano do roteiro não nomeia os lugares das cenas: vale a regra dos trechos, em que todo lugar pode abrir um.
        # Num caso real (18/11) o plano escreve o nome em kana e as cenas em kanji: só a região (do título) era principal,
        # nenhum lugar abria trecho e as 180 cenas herdavam a região
        donos = set()
    com = [c for c in de_lugar if not donos or julgamento._plano(c["lugar"]) in donos]
    abre: dict[int, str] = {}  # cena de lugar que está num trecho -> o lugar do trecho
    for i in range(max(1, len(com) - BLOCO_MIN) if com else 0):  # sem cena de lugar (só a região, ou refazendo poucas cenas): nada abre trecho
        janela = com[i:i + BLOCO_MIN + 1]
        lugar, vezes = Counter(c["lugar"] for c in janela).most_common(1)[0]
        if vezes >= BLOCO_MIN:
            abre.update({c["n"]: lugar for c in janela if c["lugar"] == lugar})
    if donos:  # trecho curto (o gancho, a lembrança no fecho) não vale para as falas em volta
        seguidas: list[list] = []
        for n in sorted(abre):
            if seguidas and abre[seguidas[-1][-1]] == abre[n]:
                seguidas[-1].append(n)
            else:
                seguidas.append([n])
        abre = {n: abre[n] for ns in seguidas if len(ns) >= TRECHO_MIN for n in ns}
    _LUGARES_DO_VIDEO[:] = dict.fromkeys([*(c["lugar"] for c in com if donos), *abre.values(), regiao])
    onde: dict[str, set] = {}  # lugar que não é principal -> os trechos em que é citado (None = fora de todos)
    atual = None
    for c in cenas if donos else ():
        atual = abre.get(c["n"], atual)
        if c.get("lugar") and julgamento._plano(c["lugar"]) not in donos:
            onde.setdefault(c["lugar"], set()).add(atual)
    de_passagem = {l for l, trechos in onde.items() if len(trechos) > 1 or None in trechos}
    atual, n = None, 0
    for c in cenas:
        largo = c.get("lugar") and c["n"] not in abre and (pais(c) or _de_outra_regiao(c["lugar"]) or c["lugar"] in de_passagem
                                                           or _e_a_regiao(c["lugar"], regiao))
        if c.get("lugar") and not largo:
            atual = abre.get(c["n"], atual)
        elif c.get("tipo") == "estoque":
            if c.get("lugar") and not atual and pais(c) and _REGIOES.get(c["lugar"]) == regiao:
                # o país que é a própria região ("Inglaterra" -> "England" do geocodificador): a tarja do mapa fica com o
                # nome do roteiro, no idioma do vídeo (10/12)
                c.setdefault("lugar_dito", c["lugar"])
            c["lugar"], c["lugar_herdado"] = atual or regiao, "trecho" if atual else "regiao"
            n += 1
    return n


# ---- vídeo de lista de ESTABELECIMENTOS (redes de loja, tabernas, padarias): o item é a busca, o município desempata ----
# Caso real (18/11, lista de redes de loja de uma província): a busca ia pelo município da sede e só 4 cenas mostraram uma loja
# das redes; 8 mostraram outra empresa da cidade (concessionária, banco), embora a Wikimedia tenha fotos de 7 delas.
_ITENS: dict[str, list[str]] = {}  # item da lista -> as formas do nome (como o plano escreve, entre parênteses, em letras latinas)
MARCA_ITEM = re.compile(r"(?:(?<![\d.])\d{1,2}\s*位|N[º°o]\.?\s*\d{1,2}\b|#\s?\d{1,2}\b)[\s・.:：]*")
FIM_ITEM = re.compile(r"[（(：:、,，+—–」』”\"»]|\s[-—–]\s|\d")
LATINO_ANTES = re.compile(r"((?:[A-ZÀ-Þ][\w'&-]* ){0,3}[A-ZÀ-Þ][\w'&-]*) ?[（(]([^)）]{1,30})[)）]")
ITENS_MIN = 3  # uma lista: com menos itens não é vídeo de lista


def _itens_do_plano(plano: dict) -> list[list[str]]:
    """Os itens da lista, pelo número do item no plano do roteiro ("10位 <nome>（<forma>）：", "Nº12 <nome>:", "#3 ..."):
    o nome até a pontuação, a forma entre parênteses e o nome em letras latinas que os fatos escrevem antes dela
    ("A <Nome> (<kanji>)"). Os pontos das partes antes (cada um é um item); sem número neles, os objetivos."""
    partes = plano.get("partes") or []
    fatos = " ".join(str(f.get("afirmacao") or "") for f in plano.get("fatos") or [] if isinstance(f, dict))
    latinos = [(" ".join(w for w in m.group(1).split() if len(w) > 2), julgamento._plano(m.group(2)).replace(" ", "")) for m in LATINO_ANTES.finditer(fatos)]
    # no ponto o número abre o texto (no meio é dado: "2位" numa frase); no objetivo ele vem depois de espaço ou de "+"
    for textos, so_no_inicio in (([str(q).strip() for x in partes for q in x.get("pontos") or []], True),
                                 ([str(x.get("objetivo") or "") for x in partes], False)):
        itens: dict[str, list[str]] = {}
        for t in textos:
            for m in MARCA_ITEM.finditer(t):
                if m.start() if so_no_inicio else (m.start() and t[m.start() - 1] not in " 　+＋、,・(（"):
                    continue
                resto = t[m.end():]
                aspas = re.match(r"[「『“\"„«]([^」』”\"»]{1,40})[」』”\"»]", resto)
                nome = (aspas.group(1) if aspas else FIM_ITEM.split(resto, 1)[0]).strip(" 　・.'")
                if not nome or len(nome) > 40 or not nome[0].isalnum():
                    continue
                formas = itens.setdefault(julgamento._plano(nome), [nome])
                par = re.match(r"\s*[（(]([^）)]{1,30})[）)]", resto[(aspas.end() if aspas else len(FIM_ITEM.split(resto, 1)[0])):])
                if par and par.group(1).strip() not in formas:
                    formas.append(par.group(1).strip())
        if len(itens) >= ITENS_MIN:
            for formas in itens.values():
                nativos = [julgamento._plano(f).replace(" ", "") for f in formas if not _palavras(f)]
                for lat, par in latinos:
                    if lat and par and any(par in n or n in par for n in nativos) and lat not in formas:
                        formas.append(lat)
            return list(itens.values())
    return []


def _curto(ws: list[str]) -> list[str]:
    """A parte do nome do item que o identifica sozinha: a 1.ª palavra ("<Nome> <Tipo>" -> "<Nome>"). Quando a mesma 1.ª
    palavra abre outros itens do vídeo ela é o tipo da casa ("<Tipo> <A>", "<Tipo> <B>": caso real, 18/11) e
    traria a foto de outra casa do mesmo tipo: vale o resto, que é o nome ("<A>")."""
    # shortcut: tipo da casa só é detectado quando se repete entre os itens; um tipo usado por um item só ainda vale
    # como nome curto (o _do_item exige o lugar junto). Se aparecer foto de outra casa assim, tratar aqui.
    if len(ws) < 2:
        return ws
    alvo = (_palavras(ws[0]) or [""])[0]
    primeiras = [(_palavras(next((f for f in fs if _palavras(f)), "")) or [""])[0] for fs in _ITENS.values()]
    if alvo and primeiras.count(alvo) > 1:
        return ws[1:]
    return ws[:1] if len(ws[0]) >= 4 else ws


def _cita_item(c: dict, forma: str) -> bool:
    """A fonte da candidata traz esta forma do nome do item? Em letras latinas: as palavras inteiras, ou a 1.ª palavra
    (4 letras ou mais) de um nome composto, ou o nome junto ("<Nome> <Tipo>" casa com "<Nome>_<Tipo>" e "<Nome><tipo>");
    em outra escrita: o nome inteiro no texto da fonte."""
    ws = _palavras(forma)
    if not ws:
        nativo = julgamento._plano(forma).replace(" ", "")
        return bool(nativo) and nativo in julgamento._texto_da_fonte(c).replace(" ", "")
    fonte = f" {' '.join(_palavras(julgamento._texto_da_fonte(c)))} "
    return any(f" {' '.join(x)} " in fonte for x in (ws, _curto(ws), ["".join(ws)]))


def _do_item(c: dict, cena: dict) -> bool:
    """Cena de vídeo de estabelecimentos: a fonte cita o item do trecho (antes do 1.º item: um dos itens) e, para
    desempatar nome curto ou comum (o mesmo nome há em duas regiões), o lugar da cena, a região do vídeo ou a
    coordenada perto. O nome inteiro de duas palavras ou mais em letras latinas basta sozinho."""
    formas = _ITENS.get(cena.get("item") or "") or [f for fs in _ITENS.values() for f in fs]
    cita = [f for f in formas if _cita_item(c, f)]
    if not cita:
        return False
    if any(len(_palavras(f)) > 1 and _cita_lugar(c, f) for f in cita):
        return True
    reg = _REGIAO_DO_VIDEO[0]
    return bool(c.get("perto")) or any(_cita_lugar(c, x) for x in (cena.get("lugar"), _REGIOES.get(str(cena.get("lugar"))), reg,
                                                                    _LATINO.get(str(cena.get("lugar"))), _LATINO.get(str(reg))) if x)


def _dono(cena: dict) -> str:
    """De quem é o acervo da cena: do item (vídeo de estabelecimentos) ou do lugar."""
    return cena.get("item") or cena["lugar"]


def marcar_itens(cenas: list[dict], itens: list[list[str]]) -> int:
    """Vídeo de lugar cuja lista é de estabelecimentos: cada plano de material real fica com o item do trecho dele
    ('item'), do anúncio do item na fala até o anúncio do próximo (na ordem do plano; o item que a fala nunca cita é
    pulado). Os itens são lugares (a lista de cidades, de povoados) quando um deles é o 'lugar' de alguma cena; em outra
    escrita (kana no plano, kanji nas cenas) não dá para comparar, e vale o município: 10 cidades diferentes são 10
    lugares, e a mesma cidade em vários itens (a mesma em 6 das 10 redes) quer dizer que o item não é a cidade. Sem
    'lugar' nas cenas (vídeo que não é de lugar) nada muda. Devolve quantos planos ficaram com item."""
    _ITENS.clear()
    if len(itens) < ITENS_MIN or not any(c.get("lugar") for c in cenas):
        return 0
    lugares = {c["lugar"] for c in cenas if c.get("lugar")}

    def igual(f, l):
        return _palavras(f) == _palavras(l) if _palavras(f) and _palavras(l) else julgamento._plano(f).replace(" ", "") == julgamento._plano(l).replace(" ", "")
    # a lista é de lugares quando a MAIORIA dos itens é lugar de cena: um item só não basta (caso real, 18/11: a direção
    # usou uma taberna como lugar em 6 cenas e os 10 itens foram desligados)
    if sum(any(igual(f, l) for f in fs for l in lugares) for fs in itens) * 2 > len(itens):
        return 0  # vale a regra do lugar

    def cita(c, fs):
        return any(_cita_item({"sobre": c.get("fala")}, f) for f in fs)
    citados = [fs for fs in itens if any(cita(c, fs) for c in cenas)]
    k, de = -1, {}
    for c in cenas:
        if k + 1 < len(citados) and cita(c, citados[k + 1]):
            k += 1
        if k >= 0:
            de[c["n"]] = citados[k][0]
    donos = [Counter(c["lugar"] for c in cenas if de.get(c["n"]) == fs[0] and c.get("lugar") and not c.get("lugar_herdado")).most_common(1)
             for fs in citados]
    donos = [d[0][0] for d in donos if d]
    comparavel = any(_palavras(f) for fs in citados for f in fs[:1]) and any(_palavras(l) for l in donos)
    if len(citados) < ITENS_MIN or (not comparavel and len(set(donos)) == len(donos)):
        return 0
    _ITENS.update({fs[0]: fs for fs in citados})
    n = 0
    for c in cenas:
        if c.get("lugar") and c.get("tipo") == "estoque" and c["n"] in de:
            c["item"] = de[c["n"]]
            n += 1
    return n


def _vale_para_o_lugar(c: dict, cena: dict) -> bool:
    """Cena sem lugar: qualquer candidata (a do canal de tema, menos a de outro país). Cena de lugar: só a que a fonte liga ao PRÓPRIO lugar, e nunca o vídeo de
    imobiliária, notícia ou vlog que pede seguidores (youtube.comercial: risco de logo e de gente falando para a câmera).
    O material só da região não vale mais (17/11): era foto de OUTRA cidade com o rótulo desta (duas cidades
    vizinhas); as 16 que entraram assim num vídeo de lista foram todas trocadas à mão. A cena que
    herdou a região do vídeo (abertura, fecho) aceita o material de qualquer lugar dele."""
    if not cena.get("lugar"):
        # canal de tema: o assunto vem de qualquer banco, menos o que a fonte diz ser de outro país (03/12: drone de dois países
        # de fora num vídeo de uma região do país). Só com o país do vídeo reconhecido (senão até o próprio país cairia)
        return not (solta(cena) and _PAISES.get(str(cena.get("epoca") or "")) and (_de_outro_pais(c, cena) or etiquetas.continente_alheio(c, _paises(cena))))
    if c.get("comercial"):
        return False
    if _ITENS:  # vídeo de estabelecimentos: o material tem de citar o item (foto de outra empresa da cidade não vale)
        return _do_item(c, cena)
    if cena.get("lugar_herdado") == "regiao":  # o material dos lugares do vídeo; o da região inteira só se não houver lugar nenhum
        return any(_nivel_do_lugar(c, {**cena, "lugar": l}) == 0 for l in _LUGARES_DO_VIDEO[:-1] or _LUGARES_DO_VIDEO)
    return _nivel_do_lugar(c, cena) == 0


def _prompt_do_tipo(cena: dict) -> str:
    """O pedido da imagem gerada do TIPO do lugar: a busca mais ampla da direção (em inglês, diz o que aparece: rua,
    casa, praça) com o país, como fotografia documental. O gerador não conhece a cidade: sai um lugar do mesmo tipo.
    Vale a mais ampla que nomeia o lugar: antes era sempre a última, e "agricultural land countryside" (sem o lugar)
    virava a rua de cidade do rodízio numa fala do campo."""
    buscas, pais = [julgamento.limpar_busca(b) for b in (cena.get("busca") or [])[:3]], _pais(cena)
    # busca que não fala do lugar (um objeto, uma ideia): um tipo de lugar, em rodízio
    base = next((b for b in reversed(buscas) if _cita_lugar({"sobre": b}, cena["lugar"])), TIPOS_DE_LUGAR[cena["n"] % len(TIPOS_DE_LUGAR)])
    # o gerador inventaria o ponto turístico com o nome do lugar: só a paisagem comum de lá
    return (f"{base}{', ' + pais if pais and julgamento._plano(pais) not in julgamento._plano(base) else ''}, documentary photograph of the place, "
            f"natural light, {SEM_MARCO}")


SEM_MARCO = "ordinary everyday scenery typical of the region, no famous landmark or monument, no readable text or signs"


MAPILLARY_RAIO = 0.004       # graus em volta do ponto do lugar (~400 m): a busca do Mapillary só aceita área pequena
MAPILLARY_POR_SEQUENCIA = 2  # fotos seguidas de um mesmo trajeto são quase iguais
MAPILLARY_LICENCA = "CC BY-SA 4.0"


def _mapillary(nome: str, cena: dict, n: int = 12) -> list[dict]:
    """Fotos de rua do lugar EXATO (Mapillary): busca numa área pequena em volta da coordenada
    do lugar (o mesmo geocodificador do mergulho de satélite). CC BY-SA 4.0, crédito obrigatório ao autor. A cobertura
    é falha (no centro de uma cidade não veio nada): sem foto, o acervo segue com os outros bancos. Panorâmica fica de fora
    (sai torta num plano comum)."""
    chave = str(cfg().get("mapillary_chave") or "").strip()
    if not chave:
        return []
    pais = _pais(cena)
    try:
        g = _ponto(nome, cena)  # a cidade, não o departamento nem o homônimo de outro departamento (14/11)
    except requests.RequestException:  # o geocodificador fora do ar não é queda do Mapillary
        return []
    if not g:
        return []
    lat, lon, r_ = g["lat"], g["lon"], MAPILLARY_RAIO
    r = requests.get("https://graph.mapillary.com/images", headers={"Authorization": f"OAuth {chave}"}, timeout=30, params={
        "bbox": f"{lon - r_:.5f},{lat - r_:.5f},{lon + r_:.5f},{lat + r_:.5f}", "limit": 4 * n,
        "fields": "id,thumb_1024_url,thumb_2048_url,captured_at,creator,is_pano,sequence"})
    r.raise_for_status()
    out, por_trajeto = [], Counter()
    for x in r.json().get("data") or []:
        if x.get("is_pano") or not x.get("thumb_1024_url") or por_trajeto[x.get("sequence")] >= MAPILLARY_POR_SEQUENCIA:
            continue
        por_trajeto[x.get("sequence")] += 1
        autor = (x.get("creator") or {}).get("username") or "colaborador"
        out.append({"provedor": "mapillary", "meio": "foto", "id": str(x["id"]), "miniatura": x["thumb_1024_url"],
                    "arquivo_url": x.get("thumb_2048_url") or x["thumb_1024_url"], "pagina": f"https://www.mapillary.com/app/?pKey={x['id']}",
                    "autor": f"{autor} (Mapillary)", "licenca": MAPILLARY_LICENCA, "categorias": None,
                    "sobre": f"{nome}, {pais}: foto de rua no lugar (Mapillary)"})
        if len(out) >= n:
            break
    return out


def _wiki_acervo(consulta: str, rua: str | None, cena: dict) -> list[dict]:
    """Wikimedia no acervo: pela coordenada e pela categoria do lugar exato antes; a busca por texto só reforça quando
    elas trazem menos que ACERVO_FOTOS (no centro de uma cidade trouxeram 55 e a busca por texto não é pedida)."""
    achou = []
    if rua:
        try:
            achou = bancos._wiki_do_lugar(rua, cena)
        except requests.RequestException as e:  # geocodificador fora do ar: fica a busca por texto, como antes
            log(f"  {rua}: busca pela coordenada indisponível ({type(e).__name__}); só a busca por texto na Wikimedia")
    texto = bancos._wikimedia(consulta, ACERVO_FOTOS) if len(achou) < ACERVO_FOTOS else []
    if rua and not _palavras(rua):  # a busca pelo nome nativo casa com o texto inteiro da página, que a resposta não traz toda
        for x in texto:
            x["achada_por"] = rua
    return achou + texto


def buscas_de_rua(consulta: str) -> list[str]:
    """Busca do YouTube no acervo do lugar: primeiro o passeio de rua e o vlog (fachada, rua e orla com a cara do lugar,
    material verídico), depois o nome do lugar como antes."""
    return [f"caminando por {consulta}", f"{consulta} walking tour", f"recorrido {consulta}", consulta]


def _acervo(consulta: str, cena: dict, pasta, p, rua: str | None = None) -> list[dict]:
    """O acervo de um lugar (ou da região dele): UMA busca maior por lugar em vez de uma busca pequena por cena. Só fica
    o que a fonte liga ao lugar da `cena` (ou à região dele); as miniaturas baixam uma vez e servem a todas as cenas.
    `rua`: o nome do lugar exato; com ele entram a Wikimedia pela coordenada e pela categoria e as fotos de rua do
    Mapillary (só no lugar, nunca na região)."""
    fontes = [("wikimedia", lambda: _wiki_acervo(consulta, rua, cena)), ("pixabay", lambda: bancos._pixabay(consulta, True, 10)),
              ("pixabay", lambda: bancos._pixabay(consulta, False, 10)), ("pexels", lambda: bancos._pexels(consulta, True, 10)),
              ("pexels", lambda: bancos._pexels(consulta, False, 10)),
              ("openverse", lambda: bancos._openverse(consulta, 20)),  # inclui fotos CC do Flickr (estudo dos bancos, 14/11)
              ("europeana", lambda: bancos._europeana(consulta, 10))]  # o Unsplash não: banco genérico (ondas soltas num povoado, 24/11)
    if cfg()["youtube"]:
        fontes.append(("youtube", lambda: youtube.candidatos({"busca": buscas_de_rua(consulta)}, pasta, p, ACERVO_VIDEOS)))
    if rua:
        fontes.append(("mapillary", lambda: _mapillary(rua, cena)))
    cands, vistos = [], set()
    for i, (banco, fonte) in enumerate(fontes):
        if not bancos._ligada(banco) or bancos.banco_fora((banco, f"acervo{i}")):
            continue
        try:
            for c in fonte():
                if (c["provedor"], c["id"]) not in vistos and (c.get("miniatura") or c.get("local")) and _vale_para_o_lugar(c, cena):
                    vistos.add((c["provedor"], c["id"]))
                    cands.append(c)
        except Exception as e:  # rede ou resposta estranha: o banco fica de fora, o acervo segue com os outros
            bancos._banco_falhou((banco, f"acervo{i}"), e, p)
    julgamento._miniaturas(cands, pasta)
    falhou = sum(not c.get("mini_ok") for c in cands)
    if falhou:  # pendência visível: antes a imagem que não baixava sumia calada e o acervo parecia pequeno
        p.aviso("ACERVO_INCOMPLETO", f"{falhou} de {len(cands)} imagens do acervo '{consulta}' não baixaram e ficaram de fora")
    return [c for c in cands if c.get("mini_ok")]


def _acervos(cenas: list[dict], juntas: dict[int, list[dict]], p, usados: set = frozenset()) -> None:
    """Cena de lugar: antes das buscas da cena entra o acervo do lugar dela. Uma busca por lugar (o nome exato e o
    país); cada cena recebe a sua cópia das candidatas, sem o que os blocos anteriores do vídeo já mostraram
    (`usados`): a repartição não gasta vaga com o que não pode entrar."""
    por_lugar: dict[str, list[dict]] = {}
    for c in cenas:
        por_lugar.setdefault(_dono(c), []).append(c)

    pontos: dict[str, list[dict]] = {}  # o ponto é do LUGAR, também no vídeo de estabelecimentos (o item não é um lugar)
    for c in cenas:
        pontos.setdefault(c["lugar"], []).append(c)
    _pontos_do_video({l: cs[0] for l, cs in pontos.items() if cs[0].get("lugar_herdado") != "regiao"})

    def um(item):
        nome, cena = item  # `cena` = uma cena do lugar que pede este acervo: é contra ela que a fonte é conferida
        if not cena.get("item") and (cena.get("lugar_herdado") == "regiao" or _ITENS) and len(por_lugar) > 1:
            return nome, []  # a região não tem acervo próprio: a cena dela escolhe no acervo dos lugares do vídeo (17/11)
        t0, consulta = time.time(), _com_pais(nome, cena)
        pasta = p.caminho("midia", "lugares", re.sub(r"[^a-z0-9]+", "-", julgamento._plano(nome)).strip("-") or f"lugar-{sha(nome)[:10]}", "x").parent
        if cena.get("item"):  # o item pelo nome em letras latinas (como a Wikimedia escreve) com o município ou a região
            lat = next((f for f in _ITENS[nome] if _palavras(f)), "")
            perto = next((x for x in (cena["lugar"], _LATINO.get(cena["lugar"]), _LATINO.get(str(_REGIAO_DO_VIDEO[0]))) if _palavras(x)), "")
            # o nome inteiro, a 1.ª palavra ("<Nome> <Tipo> <região>" não acha nada; "<Nome> <região>" acha a loja) e o nome nativo
            consultas = [f"{x} {perto}".strip() if julgamento._plano(perto) not in julgamento._plano(x) else x
                         for x in dict.fromkeys([lat, " ".join(_curto(lat.split()))]) if x]
            achou = []
            for consulta in dict.fromkeys([*consultas, nome]):
                if achou := _acervo(consulta, cena, pasta, p):
                    break
            p.custo("midia.busca", {"item": nome, "segundos": round(time.time() - t0, 1), "candidatas": len(achou), "tokens": 0})
            return nome, achou
        # "época e lugar" vem da IA em texto livre: se o 1.º trecho não for o país, a busca "lugar país" volta vazia
        rua = nome if nome in por_lugar else None  # o Mapillary busca pela coordenada: uma vez por lugar exato, nunca na região
        achou = _acervo(consulta, cena, pasta, p, rua) or (_acervo(nome, cena, pasta, p) if consulta != nome else [])
        p.custo("midia.busca", {"lugar": nome, "segundos": round(time.time() - t0, 1), "candidatas": len(achou), "tokens": 0})
        return nome, achou
    with ThreadPoolExecutor(max_workers=cfg()["max_paralelo_midia"]) as ex:
        acervo = dict(ex.map(um, [(l, cs[0]) for l, cs in por_lugar.items()]))
    for l, cs in por_lugar.items():
        # a cena que herdou a região do vídeo (abertura, fecho) escolhe no acervo de todos os lugares dele
        # (no vídeo de estabelecimentos, a fala antes do 1.º item escolhe no acervo dos itens)
        geral = not cs[0].get("item") and (cs[0].get("lugar_herdado") == "regiao" or _ITENS)
        outros = [x for o, xs in acervo.items() if o != l for x in xs] if geral else []
        do_lugar = {(x["provedor"], x["id"]): x for x in outros + acervo[l]}
        for c in cs:  # conferida de novo contra a cena
            juntas[c["n"]] += [dict(x) for chave, x in do_lugar.items() if chave not in usados and _vale_para_o_lugar(x, c)]
    log(f"  acervo dos lugares: {len(por_lugar)} lugar(es) buscados para {len(cenas)} cena(s); "
        + ", ".join(f"{l} {len(acervo[l])}" for l in por_lugar))


def _repartir(achados: list[tuple]) -> None:
    """Reparte o acervo de cada lugar entre as cenas dele: cada cena fica com as QC_TOPO de maior nota para ela, e a
    mesma imagem só vai para mais de uma cena quando o acervo é menor que a procura. Sem isto as cenas de uma cidade
    disputavam as mesmas 6 fotos (as de maior nota para "rua de X") e o resto do acervo nem era conferido."""
    por_lugar: dict[str, list[tuple]] = {}
    for c, ok in achados:
        por_lugar.setdefault(_dono(c), []).append((c, ok))
    for grupo in por_lugar.values():
        # em cada cena: primeiro o que nenhum vídeo recente mostrou, depois o meio que o plano pede (filmagem ou foto), depois a nota
        filas = [sorted((x for x in ok if x.get("nota", 0) >= julgamento.NOTA_ERRADO and not x.get("nao_vista")),
                        key=lambda x, c=c: (reciclada(x, julgamento._RECICLADOS[0]), (x["meio"] == "video") != bool(c.get("preferir_video", True)), -x["nota"]))
                 for c, ok in grupo]
        imagens = {(x["provedor"], x["id"]) for fila in filas for x in fila}
        teto = max(1, -(-julgamento.QC_TOPO * len(grupo) // max(1, len(imagens))))  # vezes que a mesma imagem pode ir a cenas diferentes
        vezes, ficam = Counter(), [[] for _ in grupo]
        for _ in range(julgamento.QC_TOPO):
            for fila, fica in zip(filas, ficam):
                x = next((x for x in fila if vezes[(x["provedor"], x["id"])] < teto and not any(x is y for y in fica)), None)
                if x is not None:
                    fica.append(x)
                    vezes[(x["provedor"], x["id"])] += 1
        for (_, ok), fica in zip(grupo, ficam):
            ok[:] = fica


def _rotulo_do_lugar(cena: dict, p) -> str:
    """A 2.ª linha do cartão do lugar: a região dele, como o geocodificador a escreve (no idioma do lugar). Sem a
    região, o país só entra em vídeo em inglês, português ou espanhol; nos outros o cartão fica só com o nome. Antes ia
    sempre o país em inglês: 48 cartões "<kanji> <país>" num vídeo em outro idioma (18/11)."""
    from ..idioma_tela import codigo
    regiao, nomes, cod = _REGIOES.get(cena["lugar"]) or _REGIAO_DO_VIDEO[0], _paises(cena), codigo(p.entrada)
    if regiao and julgamento._plano(regiao) != julgamento._plano(cena["lugar"]):
        return regiao
    return (nomes[0] if cod == "en" else nomes[-1]) if nomes and cod in ("en", "pt", "es") else ""


def _fora_da_escrita(texto, cod: str) -> bool:
    """Vídeo em japonês, chinês ou coreano: texto de tela só em letras latinas (com 3 letras seguidas ou mais)."""
    t = str(texto or "")
    return cod in ("ja", "zh", "ko") and bool(re.search(r"[A-Za-z]{3}", t)) and not julgamento._plano(re.sub(r"[ -~]", "", t))


def grafia_do_lugar(nome: str) -> str:
    """O nome do lugar como se escreve lá: o roteiro põe os números por extenso para a VOZ e a direção copiou "<dia por
    extenso> de <mês>"; o nome é "<dia> de <mês>" e a busca por extenso não achou nada (14/11: a cena virou motion).
    Só o número que é dia de um mês ("<dia> de <mês>", em es ou pt) vira algarismo: o número que faz parte do nome
    ("<n> y <n>") se escreve assim mesmo."""
    from ..producao.sinais import MESES, _numero, _plana
    ws = str(nome or "").split()
    pl = [_plana(w).strip(".,") for w in ws]
    for j in range(1, len(ws) - 1):
        if pl[j] == "de" and pl[j + 1] in MESES:
            for i in range(j):
                n = _numero(pl[:j], i, "es") or _numero(pl[:j], i, "pt")
                if n and i + n[1] == j and 1 <= n[0] <= 31 and not ws[i][0].isdigit():
                    return " ".join(ws[:i] + [str(int(n[0]))] + ws[j:])
    return str(nome or "")


def grafia_na_tela(texto: str) -> str:
    """Todo "dia de mês" por extenso de um texto de tela em algarismo ("<dia por extenso> de <mês>" -> "<dia> de <mês>")."""
    while (novo := grafia_do_lugar(texto)) != texto:
        texto = novo
    return texto


def _lugares_com_algarismo(cenas: list[dict]) -> None:
    """O campo 'lugar', as buscas e os textos de tela dos motions (cenas ou sobreposições da direção) com a grafia do
    lugar: o rótulo com o dia por extenso foi para a tela num vídeo de lista (14/11, 04:46)."""
    for c in cenas:
        velho = str(c.get("lugar") or "")
        novo = grafia_do_lugar(velho)
        if novo != velho:
            c["lugar"] = novo
            c["busca"] = [re.sub(re.escape(velho), novo, q, flags=re.I) for q in c.get("busca") or []]
        m = c.get("motion")
        if isinstance(m, dict):
            for k in ("texto", "rotulo", "rotulo_b"):
                if isinstance(m.get(k), str):
                    m[k] = grafia_na_tela(m[k])


def _regioes_dos_lugares(cenas: list[dict]) -> None:
    """O país do vídeo e o departamento ou a região de cada lugar dele, pelo geocodificador do satélite (código, não IA):
    a região é de onde vem o material quando o do próprio lugar não chega. Sem resposta, o lugar fica sem região e o
    país é o 1.º trecho de "época e lugar"."""
    from . import satelite
    for epoca in {str(c.get("epoca") or "") for c in cenas if c.get("lugar")}:
        if epoca and epoca not in _PAISES:
            try:
                _PAISES[epoca] = satelite.paises(epoca)
            except Exception as e:
                log(f"  país de '{epoca[:60]}' não conferido ({type(e).__name__}: {str(e)[:80]})")
            if not _PAISES.get(epoca) and (escritos := _paises_escritos(julgamento._plano(epoca))):
                _PAISES[epoca] = escritos  # sem resposta do geocodificador: vale o país escrito em "época e lugar"
    for c in cenas:
        lugar = str(c.get("lugar") or "").strip()
        if lugar and c.get("tipo") == "estoque" and lugar not in _REGIOES:
            try:
                _REGIOES[lugar] = satelite.regiao(lugar, _pais(c))
            except Exception as e:  # rede fora, resposta estranha: a regra do lugar continua valendo só com o nome exato
                _REGIOES[lugar] = None
                if satelite.geo_fora():  # uma linha só, em vez de uma por lugar (auditoria 11/12)
                    log("  geocodificador fora do ar: os lugares seguem sem a região (só com o nome exato)")
                    break
                log(f"  região de '{lugar}' não encontrada ({type(e).__name__}: {str(e)[:80]})")
    # O departamento que mais aparece no vídeo desempata o homônimo do mesmo país: "<Lugar>, <País>" é um povoado
    # de outro departamento; o do vídeo é "<Lugar>, <Departamento>". Lugar de outro departamento
    # (a capital) não acha cidade com o nome lá e fica com a região dele.
    regs = Counter(_REGIOES.get(str(c.get("lugar") or "").strip()) for c in cenas if c.get("lugar"))
    regs.pop(None, None)
    dom = regs.most_common(1)[0][0] if regs and regs.most_common(1)[0][1] >= 2 else None
    _REGIAO_DO_VIDEO[0] = dom
    if dom and not _palavras(dom) and dom not in _LATINO:
        try:
            _LATINO[dom] = " ".join(w for w in _palavras(satelite.em_letras_latinas(dom)) if w not in TIPO_DIVISAO)
        except Exception as e:
            log(f"  nome de '{dom}' em letras latinas não conferido ({type(e).__name__}: {str(e)[:80]})")
    for lugar in {str(c.get("lugar") or "").strip() for c in cenas if c.get("lugar")} if dom else ():
        c = next(c for c in cenas if str(c.get("lugar") or "").strip() == lugar)
        if lugar in _REGIOES and _REGIOES[lugar] != dom and julgamento._plano(dom) not in julgamento._plano(lugar) and julgamento._plano(lugar) != julgamento._plano(_pais(c)):
            try:  # nome em outra escrita: vale também o bairro ou o povoado (o nome conferido protege da rua homônima)
                if _ponto_na_regiao(lugar, c, dom):
                    _REGIOES[lugar] = dom
            except Exception as e:
                log(f"  '{lugar}' em {dom} não conferido ({type(e).__name__}: {str(e)[:80]})")


def _pontos_do_video(lugares: dict[str, dict]) -> None:
    """Desempata o homônimo dentro da região do vídeo (lugares = {nome: uma cena dele}). O geocodificador devolve todos
    os lugares com o nome na região; quando o 1.º da lista fica longe dos outros lugares do vídeo (a média dos 3 mais
    perto passa de DESEMPATE_KM) e outro fica a menos da metade dessa distância, vale o outro. Prova de 17/11: uma
    aldeia caiu no homônimo de outro município (28 km, na média) e a do vídeo fica a 3 km de dois outros lugares; as 3 fotos
    do bloco eram de um palácio desse município. Os 3 mais perto, e não o mais perto: o roteiro citava uma cidade a 13 km
    da aldeia errada. Guarda também as divisões do lugar (município, condado), que barram a categoria do homônimo. Fora da
    região do vídeo, ou num vídeo sem região, nada muda.
    shortcut: num vídeo em blocos só entram os lugares do bloco; juntar os do vídeo inteiro se um bloco de um lugar só errar."""
    from . import satelite
    dom = _REGIAO_DO_VIDEO[0]
    todos: dict[str, list[dict]] = {}
    for nome, cena in lugares.items() if dom else ():
        if _REGIOES.get(nome) == dom and julgamento._plano(dom) not in julgamento._plano(nome):
            try:
                todos[nome] = satelite.pontos_do_lugar(bancos._consulta_geo(f"{nome}, {dom}", cena))
                certo = _ponto_na_regiao(nome, cena, dom) if _palavras(nome) else None
                if certo and not any(_km((certo["lat"], certo["lon"]), (x["lat"], x["lon"])) < 1 for x in todos[nome]):
                    # a busca de cidade achou outro nome ("<X>" -> "<X> <Y>") ou nada (um povoado): vale o conferido
                    todos[nome] = [certo]
            except Exception as e:  # geocodificador fora do ar: fica o ponto de sempre
                log(f"  homônimos de '{nome}' não conferidos ({type(e).__name__}: {str(e)[:80]})")
    vizinhos = {frozenset(_palavras(n)) for n in lugares if _palavras(n)}
    for nome, cs in todos.items():
        outros = [(o[0]["lat"], o[0]["lon"]) for n, o in todos.items() if n != nome and o]
        if not cs:
            continue
        esc = cs[0]
        # o homônimo cujo município ou condado é outro lugar do vídeo: o do lago fica num município que o roteiro
        # cita; a 1.ª da lista era a de outro município, e fotos de dois outros povoados entraram no lugar (18/11)
        da_gmina = [x for x in cs if any(frozenset(_palavras(a)) - TIPO_DIVISAO in vizinhos - {frozenset(_palavras(nome))}
                                         for a in (x.get("adm") or []) if a != dom)]
        if da_gmina and esc not in da_gmina:
            log(f"  {nome}: {len(cs)} lugares com esse nome em {dom}; vale o da divisão que o vídeo cita ({', '.join(da_gmina[0]['adm'][:2])})")
            esc = da_gmina[0]
        elif len(cs) > 1 and outros:
            def longe(pt):
                perto3 = sorted(_km((pt["lat"], pt["lon"]), o) for o in outros)[:3]
                return sum(perto3) / len(perto3)
            perto = min(cs, key=longe)
            if longe(esc) > DESEMPATE_KM and longe(perto) < longe(esc) / 2:
                log(f"  {nome}: {len(cs)} lugares com esse nome em {dom}; vale o que fica a {longe(perto):.0f} km dos outros "
                    f"lugares do vídeo (o 1.º da lista ficava a {longe(esc):.0f} km)")
                esc = perto
        _PONTOS[nome] = esc


def _ponto(nome: str, cena: dict) -> dict | None:
    """A coordenada do lugar exato: com o departamento dele no pedido quando ele é o do vídeo (homônimo no mesmo país)."""
    from . import satelite
    if nome in _PONTOS:  # já desempatado entre os homônimos da região (_pontos_do_video)
        return _PONTOS[nome]
    dom = _REGIAO_DO_VIDEO[0]
    if dom and _REGIOES.get(nome) == dom and julgamento._plano(dom) not in julgamento._plano(nome):
        if pt := _ponto_na_regiao(nome, cena, dom):
            return pt
    return satelite.ponto_do_lugar(bancos._consulta_geo(nome, cena))


def _ponto_na_regiao(nome: str, cena: dict, dom: str) -> dict | None:
    """O lugar com este nome DENTRO da região do vídeo, com o nome conferido: a busca de cidade devolvia "<X> <Y>"
    para "<X>" (e fotos de trem de outra região entraram como <X>) e nada para um povoado, que aí caía
    num homônimo de outra região (35 trocas à mão em 18/11). Sem a cidade com o mesmo nome, o povoado (satelite.povoado) que
    fica mesmo na região."""
    from . import satelite
    q, latino = bancos._consulta_geo(f"{nome}, {dom}", cena), bool(_palavras(nome))
    mesmo = lambda pt: bool(pt) and (not latino or _palavras(pt.get("nome")) == _palavras(nome))  # noqa: E731
    if mesmo(pt := satelite.ponto_do_lugar(q, so_cidade=latino)):
        return pt
    return pt if latino and mesmo(pt := satelite.povoado(q)) and julgamento._plano(pt.get("regiao")) == julgamento._plano(dom) else None


def medida_do_lugar(cenas: list[dict], resultados: dict[int, dict]) -> dict | None:
    """% do tempo de tela com material do próprio lugar (medida do relatório), sobre o tempo
    do vídeo inteiro. Conta o plano de material real da cena de lugar; None se o vídeo não tem cena de lugar.
    "fora" = cena de lugar que ficou sem material do lugar, da região, a imagem do tipo ou o mapa dele."""
    dur = lambda c: float(c.get("dur") or 0)  # noqa: E731
    total = sum(dur(c) for c in cenas if c.get("tipo") != "preto")
    de_lugar = [c for c in cenas if c.get("lugar") and c.get("tipo") == "estoque"]
    if not de_lugar or not total:
        return None
    por = {k: 0.0 for k in ("lugar", "regiao", "gerada", "mapa", "fora")}
    for c in de_lugar:
        k = (resultados.get(c["n"]) or {}).get("do_lugar")
        por[k if k in por else "fora"] += dur(c)  # valor que não é da régua (escrito à mão na curadoria) conta como "fora"
    return {"cenas_de_lugar": len(de_lugar), "tempo_das_cenas_de_lugar_pct": round(100 * sum(por.values()) / total, 1),
            **{f"{k}_pct": round(100 * v / total, 1) for k, v in por.items()}}
