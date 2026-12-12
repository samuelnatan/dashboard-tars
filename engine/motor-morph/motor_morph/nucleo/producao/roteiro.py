# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Etapa ROTEIRO: pesquisa → plano → escrita por partes → checagem e revisão (achados aplicados) → humanizar.

Modos de entrada: 'titulo', 'ideia' ou 'roteiro' (texto pronto é preservado;
só passa por limpeza para fala se o usuário pedir).
"""
from __future__ import annotations

import json
import re

from . import diretor
from .roteiro_fontes import NOTA_FONTES, _FONTE, lista_de_fontes  # noqa: F401  (a lista de fontes que não é narrada mora lá)
from .roteiro_lista import marcador_no_titulo, pedido_de_lista, pesquisar_em_rodadas, titulo_vs_itens  # noqa: F401  (a conta da lista do título mora lá)
from .roteiro_titulo import preencher_marcador  # noqa: F401  mora lá desde 11/12 (teto de linhas deste arquivo)
from .. import memoria_canal, micro
from ..estilos import estilo
from ..llm import perguntar
from ..roteiro_modelo import repassar_cota
from ..config import cfg
from ..util import RAIZ, gravar_json, ler_json, log, sha

CHARS_POR_MIN = 900  # caracteres com espaços por minuto de narração pt-BR (só estimativa; o áudio dá o tempo real)
TOLERANCIA_TAMANHO = 0.10  # fora disso, uma rodada de ajuste de tamanho
LOOP_SEG_PADRAO = 120  # guia "loops": duração de cada laço aberto, em segundos de fala
RITMO_VOZES = RAIZ / "vozes" / "config" / "ritmo_vozes.json"  # {perfil: {"cpm": média das últimas narrações, "amostras": n}}
RITMO_AMOSTRAS = 5


def _voz_id(e: dict) -> str | None:
    if e.get("audio_importado") or (e.get("voz") or "vozlab") != "vozlab":
        return None
    return (e.get("voz_cfg") or {}).get("voz_id") or e.get("voz_perfil") or cfg().get("vozlab_perfil")


# shortcut: médias de narração conhecidas (japonês ~330 caracteres/min, chinês ~280), sem medida das nossas vozes; quando
# houver vídeos CJK narrados, guardar a medida por idioma em ritmo_vozes.json como no português
CHARS_POR_MIN_CJK = {"ja": 330, "zh": 280}
# shortcut: uma medição só (pedido de 7.500 caracteres, vieram 6.000 em japonês); recalibrar com mais vídeos
PEDIDO_CJK = 1.25


def _cjk(e: dict | None) -> str:
    from ..idioma_tela import codigo
    c = codigo(e or {})
    return c if c in CHARS_POR_MIN_CJK else ""


def tamanho_pedido(n: int, e: dict | None) -> int:
    """O tamanho a PEDIR para a IA: em japonês e chinês ela escreve ~20% a menos do que pedem; a meta conferida é a real."""
    return round(n * PEDIDO_CJK) if _cjk(e) else n


def chars_por_minuto(e: dict | None) -> float:
    """Velocidade medida da voz escolhida no projeto; sem medida, a estimativa padrão. Japonês e chinês têm a sua (a medida
    da voz vem das narrações em português e não serve para eles)."""
    if _cjk(e):
        return float(CHARS_POR_MIN_CJK[_cjk(e)])
    v = _voz_id(e or {})
    cpm = (ler_json(RITMO_VOZES, {}) or {}).get(v, {}).get("cpm") if v else None
    return float(cpm) if cpm else CHARS_POR_MIN


def registrar_ritmo_voz(e: dict, caracteres: int, duracao: float) -> None:
    """Guarda a velocidade real desta narração (média móvel das últimas 5). Narração importada não conta."""
    v = _voz_id(e)
    if not v or duracao <= 0 or caracteres <= 0:
        return
    todos = ler_json(RITMO_VOZES, {}) or {}
    ult = [*todos.get(v, {}).get("ultimas", []), round(caracteres / duracao * 60, 1)][-RITMO_AMOSTRAS:]
    todos[v] = {"cpm": round(sum(ult) / len(ult), 1), "amostras": len(ult), "ultimas": ult}
    RITMO_VOZES.parent.mkdir(parents=True, exist_ok=True)
    gravar_json(RITMO_VOZES, todos)


def loop_chars(e: dict) -> int:
    """Tamanho do loop em caracteres com espaços (mesma estimativa do resto do roteiro)."""
    return round(int(e.get("loop_seg") or LOOP_SEG_PADRAO) * chars_por_minuto(e) / 60)

SISTEMA = (
    "Você é roteirista sênior de canais faceless do YouTube em português do Brasil. "
    "Escreve para ser OUVIDO: frases curtas, ritmo variado, ganchos de retenção, zero clichê de IA "
    "(nada de 'mergulhar', 'jornada', 'no mundo de hoje', 'vale ressaltar'). "
    "Nunca invente fatos, números, datas ou citações: o que não tiver fonte vira pendência. "
    # regra de funcionamento do MOTOR MORPH, para todo formato: vale mais que qualquer molde ou guia
    "A narração NUNCA diz de onde veio a informação: nada de 'segundo…', 'de acordo com…', nome de site, Wikipédia, "
    "jornal, órgão, estudo, museu ou 'as fontes dizem'. Afirme o fato direto, como análise própria; a origem fica só "
    "no campo de fontes, que vai para a descrição."
)

# Gancho fraco (teste da Beta 2, 22/11): um vídeo abriu citando a agência de notícias, outro com uma lista de perguntas
REGRA_GANCHO = ("Os primeiros 10 a 15 segundos são UMA cena forte e concreta (de preferência no meio da ação), com a "
                "promessa do vídeo já na primeira frase. Nunca a fonte da informação, nunca uma lista de perguntas.")

S_PLANO = {
    "type": "object",
    "properties": {
        "titulo": {"type": "string"},
        "promessa": {"type": "string", "description": "a promessa exata do título: o que o espectador ganha até o fim"},
        "publico": {"type": "string"},
        "angulo": {"type": "string", "description": "o eixo real que torna este vídeo diferente"},
        "gancho": {"type": "string", "description": "primeiros 10 a 15 segundos, pronto para narrar. " + REGRA_GANCHO},
        "partes": {"type": "array", "items": {"type": "object", "properties": {
            "objetivo": {"type": "string"}, "pontos": {"type": "array", "items": {"type": "string"}},
            "prende": {"type": "string", "description": "o que segura quem assiste até o próximo bloco"},
            "caracteres": {"type": "integer"}}, "required": ["objetivo", "pontos", "caracteres"]}},
        "ponto_alto_bloco": {"type": "integer"},
        "tom": {"type": "string"},
        "evitar": {"type": "array", "items": {"type": "string"}},
        "dna": {"type": "string", "description": "DNA do canal tirado das referências; vazio sem referência"},
        "fechamento": {"type": "string"},
    },
    "required": ["titulo", "promessa", "gancho", "partes", "tom", "fechamento"],
}

S_PARTE = {
    "type": "object",
    "properties": {"texto": {"type": "string"}, "resumo_continuidade": {"type": "string"}},
    "required": ["texto", "resumo_continuidade"],
}

S_LEITURAS = {
    "type": "object",
    "properties": {"nomes": {"type": "array", "items": {"type": "object", "properties": {
        "escrita": {"type": "string"}, "leitura": {"type": "string"}}, "required": ["escrita", "leitura"]}}},
    "required": ["nomes"],
}


def leituras_ja(p, texto: str) -> dict:
    """Nome próprio em kanji → leitura em kana, só para a voz (voz.texto_para_voz): os dois motores erravam nome de lugar
    em kanji. Uma pergunta curta com o texto pronto; o código só aceita kana e escrita que está no texto.
    Falha não derruba o roteiro: a voz lê o kanji e fica um aviso."""
    try:
        r = perguntar("Liste os nomes próprios escritos com kanji no texto japonês abaixo (lugares, pessoas, empresas, obras), "
                      "copiando a escrita exatamente como está no texto, com a leitura certa em hiragana. Sem repetir.\n\n"
                      f"TEXTO:\n{texto}", S_LEITURAS, sistema=SISTEMA, projeto=p, etapa="roteiro.leituras")
    except Exception as ex:
        repassar_cota(ex)
        p.aviso("LEITURAS_JA", f"não consegui as leituras em kana dos nomes próprios ({str(ex)[:120]}); a voz lê o kanji")
        return {}
    return {n["escrita"]: n["leitura"] for n in r.get("nomes") or []
            if n.get("escrita") and n["escrita"] in texto and re.search(r"[㐀-鿿]", n["escrita"])
            and re.fullmatch(r"[぀-ヿー・]+", n.get("leitura") or "")}


def _conferir_canal(p, texto: str, perguntar_) -> tuple[str, list[str]]:
    """Memória do canal: o código confere o roteiro pronto. Abertura repetida → uma reescrita só da abertura; o que
    continuar repetido (lugar principal de vídeo recente, abertura) vira aviso visível, nunca passa calado."""
    def abertura(t: str) -> list[str]:  # só a abertura se refaz; o lugar repetido é assunto do vídeo: vira aviso
        return [m for m in memoria_canal.conferir(p, t) if m.startswith(("abertura", "terceira abertura"))]

    def pedir(motivos: list[str]) -> str:
        r = perguntar_(f"Reescreva SÓ a abertura (o primeiro parágrafo) do roteiro abaixo: {'; '.join(motivos)}. Use outro tipo de "
                       "abertura e outra frase, com os mesmos fatos e o mesmo tom; o resto do texto fica igual. Devolva o roteiro "
                       f"inteiro em 'texto_final' e liste as mudanças.\n\nROTEIRO:\n{texto}",
                       S_TEXTO, sistema=SISTEMA, projeto=p, etapa="roteiro.memoria_canal")
        return _limpar_para_fala(r["texto_final"]) or texto
    texto, _ = micro.rodar(p, micro.Micro("roteiro.memoria_canal", pedir, abertura), texto)
    motivos = memoria_canal.conferir(p, texto)
    for m in motivos:
        p.aviso("CANAL_REPETIDO", f"roteiro repete o canal: {m}")
    return texto, motivos


def _limpar_para_fala(texto: str) -> str:
    texto = re.sub(r"\[[^\]]*\]|\([^)]*https?://[^)]*\)|https?://\S+", "", texto)
    texto = re.sub(r"[#*_>`]+", "", texto)
    texto = re.sub(r"[ \t]+", " ", texto)
    return re.sub(r"\n{3,}", "\n\n", texto).strip()


# A narração confessando que não conferiu o próprio dado (nunca passa). Só 1ª pessoa + verbo de conferir:
# "ninguém sabe quem construiu" e "as medições não confirmam" são fato, não confissão.
# shortcut: lista de frases por idioma (pt, es, en, fr, pl, de, it, ja); idioma novo ou jeito novo de confessar entra aqui.
_INSEGURA = re.compile("|".join((
    r"\bn[ãa]o (conferimos|confirmamos|verificamos|checamos|conferi|confirmei|verifiquei|chequei)\b",r"\bn[ãa]o (conseguimos|consegui|foi poss[íi]vel) (confirmar|verificar|conferir|checar)",
    r"\ba fonte n[ãa]o (diz|informa|traz)\b",
    r"\bno (hemos |he |pudimos |pude |fue posible )?(verific|confirm|comprob)(amos|ado|ar|é)\b", r"\bla fuente no (dice|indica|precisa)\b",
    r"\b(we|i) (did not|didn't|could not|couldn't|have not|haven't|were unable to|was unable to) (re-?|double-)?(verif|confirm|check)",
    r"\bthe source (does not|doesn't) (say|specify|state)\b",
    r"\b(nous n'avons|je n'ai|on n'a) pas (pu )?(re)?(v[ée]rifi|confirm|recoup|contr[ôo]l)", r"\bimpossible de (v[ée]rifier|confirmer)\b",
    r"\bla source ne (pr[ée]cise|dit|indique) pas\b",
    r"\bnie (sprawdzi|potwierdzi|zweryfikowa)(li[śs]my|[łl]em|[łl]am)\b", r"\bnie uda[łl]o (nam )?si[ęe] (potwierdzi[ćc]|sprawdzi[ćc]|zweryfikowa[ćc])",
    r"[źz]r[óo]d[łl]o (tego )?nie podaje", r"niesprawdzon", r"\bczego nie wiem\b",
    r"\b(wir haben|ich habe|wir konnten|ich konnte)\b[^.!?]{0,40}\bnicht\b[^.!?]{0,20}(überprüf|geprüft|bestätig|verifizier)",
    r"\bnon (abbiamo|ho|siamo riusciti a) [^.!?]{0,20}(verificat|confermat|controllat|verificare|confermare)", r"\bla fonte non (dice|precisa|indica)\b",
    r"(私たち|我々|当チャンネル|今回)[^。！？]{0,15}(確認|検証|裏付け)[^。！？]{0,6}(できません|できていません|していません|取れていません|できなかった|取れなかった)",
    r"出典[^。！？]{0,12}(記載|明記)[^。！？]{0,6}(ありません|されていません)")), re.I)


def _frases(texto: str) -> list[str]:
    """Frase a frase: o ponto só fecha a frase com espaço depois ('<site>.pl' e '1.391' ficam inteiros); 。！？ fecham sempre."""
    return re.split(r"(?<=[.!?])\s+|(?<=[。！？])", texto)


def frases_inseguras(texto: str) -> list[str]:
    return [f for f in (x.strip() for x in _frases(texto)) if f and _INSEGURA.search(f)]


# A narração citando site de pesquisa (proibido; "segundo a Wikipédia" tira a credibilidade: o vídeo é
# análise própria, não repasse). Em vídeos de teste a Wikipédia foi citada mais de 10 vezes. As fontes ficam na descrição.
# shortcut: só a família Wikipédia e endereço de site; outro site citado pelo nome entra aqui quando aparecer.
# Em outro idioma: "na <site>.pl" e "Według <site>.pl" passaram: nome de site com domínio também é site.
_SITE = re.compile(r"wiki\s?p[eé]di|wikimedia|wikidata|ウィキ|википеди|https?://|www\.|\b[a-z0-9-]{3,}\.(pl|com|org|net|fr|jp|br|de|it|es|uk|io|gov|edu)\b", re.I)
# A regra inteira (mesmo dia): a narração não diz a ORIGEM da informação, em formato nenhum ("vira jornalismo chato").
# Aqui só o jeito mais comum de atribuir em cada idioma; a IA reescreve uma vez e o que sobrar vira aviso (não corta:
# "o segundo a chegar" e "d'après nature" não são fonte, e cortar frase boa por engano é pior).
_ORIGEM = re.compile("|".join((
    r"(?<![a-zà-ú] )\b(segundo|conforme|de acordo com) (o|a|os|as|dados|informa[çc][õo]es|um|uma|estimativas?|registros?|relatos?|"
    r"especialistas|historiadores|fontes?|pesquisas?|estudos?|levantamentos?)\b",
    r"\bseg[úu]n (el|la|los|las|datos|un|una|cifras|informes?|registros?|fuentes?|estudios?)\b", r"\bde acuerdo con\b",
    r"\baccording to\b", r"\bselon (le|la|les|l['’]|un|une|des|ses)", r"\bwed[łl]ug (danych|raportu|bada[nń]|[źz]r[óo]de[łl]|szacunk[óo]w|spisu|"
    r"rankingu|portalu|serwisu|artyku[łl]u|GUS)\b", r"\bjak (podaje|podaj[ąa]|pisze|pisz[ąa]|informuje)\b",
    r"\blaut (dem|der|den|einer|einem)\b", r"(?<![a-z] )\bsecondo (il|la|i|le|l['’]|gli|un|una|dati|fonti)\b",
    r"によると|によれば|の調べでは|の調査(では|によ)|と報じ",r"\bportal(u|e|em|ach|i|es|ów)?\b (og[łl]osze|de an[úu]ncios|inmobiliari|immobili)")), re.I)


# O narrador falando da pesquisa, de si ou do próprio vídeo (teste da Beta 2, 22/11): "É o que tenho de fonte, e é com ele
# que vou trabalhar", "neste vídeo a gente responde", "sem pressa, mas sem enrolação", "não há número confiável". O
# cuidado com a fonte fica na pesquisa e na descrição. Só no vídeo longo: o Short da Motor MORPH fala dela de propósito.
# shortcut: só português; outro idioma entra aqui quando aparecer no teste.
_META = re.compile("|".join((
    r"\b(neste|nesse|deste|desse|no) v[íi]deo\b", r"\bv[íi]deo de hoje\b", r"\bsem (enrola[çc][ãa]o|mais delongas|rodeios)\b",
    r"\b(a gente|eu|n[óo]s) (responde|respondo|respondemos|explica|explico|explicamos|vai responder|vou responder|vamos responder)\b",
    r"\bvou trabalhar\b", r"\b(tenho|temos|achei|achamos|encontrei|encontramos) (de |como )?fontes?\b", r"\bfontes? (secund[áa]ri|prim[áa]ri)",
    r"\b(minha|nossa) pesquisa\b", r"\b(pesquisei|pesquisamos|apurei|apuramos)\b",
    r"\bn[ãa]o h[áa] (n[úu]meros?|dados?|registros?|fontes?) confi[áa]ve")), re.I)


# O convite do fim ("se curtiu este vídeo, se inscreva") fala do vídeo de propósito: não é metacomentário. Sem isto o passe
# de segurança o reescrevia "sem o narrador" e o vídeo saía sem o convite que o pedido trazia (pente-fino de 03/12).
# só a frase que convida o espectador: "curta" e "comentários" soltas são texto comum ("uma curta caminhada")
_CONVITE = re.compile(r"inscrev|suscr[ií]b|sininho|\bcurt[ae]\b[^.!?\n]{0,15}\bv[íi]deo|\b(seu|o|um|aquele) (like|joinha)\b"
                      r"|\bcoment(e|em)\b|\bnos coment[áa]rios\b|\bcompartilhe\b", re.I)
_PEDE = re.compile(r"\b(pe[çc]a|pe[çc]o|pedir|pedindo|convite|convid\w+|chamada|cta|fecho|canal)\b", re.I)
_ALVO = re.compile(r"inscri|\bcurtid|\bcurtir\b|\blikes?\b|\bcoment[áa]rio|\bcomentar\b", re.I)
_NAO_PEDE = re.compile(r"\b(n[ãa]o|nunca)\s+(pe[çc]a|pedir|coloque|colocar|inclua|incluir|termine|quero|ponha|fa[çc]a)\b|\bsem (pedido|pedir|convite|chamada|cta)\b", re.I)
FIM_DO_ROTEIRO = 1500  # o convite é conferido no fim do texto: é lá que o pedido o quer


def metacomentario(texto: str) -> list[str]:
    return [f for f in (x.strip() for x in _frases(texto)) if f and _META.search(f) and not _CONVITE.search(f)]


def sem_dado(alertas: list) -> list[str]:
    """Os alertas da pesquisa que dizem que um dado pedido NÃO foi achado. Ficavam só no roteiro.json (03/12: o preço
    do anúncio não existia, o roteiro saiu sem ele e ninguém avisou). Divergência entre fontes não entra."""
    # com \b: "independente" e "dependência" não são pendência; "sem fonte secundária" é cautela, não dado que falta
    falta = r"\bpend[eê]n|n[aã]o ach|\bsem (dado|an[uú]ncio)|\bsem fonte\b(?! secund)|n[aã]o h[aá] (dado|fonte)"
    return [str(a) for a in alertas or [] if re.search(falta, str(a), re.I)]


def falta_o_convite(pedido: str, texto: str, cta: bool = False) -> bool:
    """O pedido do vídeo traz convite de curtida ou inscrição (ou a opção "chamada no final" está ligada) e o roteiro final
    terminou sem ele? Conferência por código, depois do último passe (a IA pode apagar o convite de outros jeitos).
    No pedido conta a frase que manda pedir ("peça inscrição", "convite para curtir e comentar"), não a palavra solta
    ("inscrições rupestres"); "não peça inscrição" não conta, "não esqueça de pedir inscrição" conta."""
    pede = any((re.search("inscrev", f, re.I) or (_ALVO.search(f) and _PEDE.search(f))) and not _NAO_PEDE.search(f)
               for f in re.split(r"[.!?\n]+", pedido))
    return bool(pede or cta) and not _CONVITE.search(texto[-FIM_DO_ROTEIRO:])


def gancho_fraco(texto: str, chars: int) -> list[str]:
    """As perguntas da abertura (os primeiros `chars` caracteres), quando ela é uma lista de perguntas (2 ou mais)."""
    perguntas = [f.strip() for f in _frases(texto[:chars]) if f.strip().endswith("?")]
    return perguntas if len(perguntas) >= 2 else []


def problemas_da_fala(texto: str, longo: bool = True, gancho_chars: int = 0) -> list[str]:
    """A revisão do roteiro antes de aprovar, por código: cada frase que não vai ao ar, com o motivo entre colchetes."""
    out = [f"[confessa] {f}" for f in frases_inseguras(texto)] + [f"[origem] {f}" for f in citam_site(texto) + citam_origem(texto)]
    if longo:
        out += [f"[metacomentário] {f}" for f in metacomentario(texto)] + [f"[gancho] {f}" for f in gancho_fraco(texto, gancho_chars)]
    return out


def citam_site(texto: str) -> list[str]:
    return [f for f in (x.strip() for x in _frases(texto)) if f and _SITE.search(f)]


def citam_origem(texto: str) -> list[str]:
    return [f for f in (x.strip() for x in _frases(texto)) if f and _ORIGEM.search(f) and not _SITE.search(f)]


# Última frase obrigatória do pedido (o diretor pegou a falta na 1ª versão; na 2ª os passes de
# reescrita a apagaram e ninguém conferiu). Conferida por código no fim, sem IA.
_ULTIMA_FRASE = re.compile(r"(?:[ÚU]ltima\s+(?:frase|oraci[óo]n)|Last\s+sentence)\s*:\s*[\"“«]([^\"”»\n]+)[\"”»]", re.I)


def garantir_ultima_frase(pedido: str, texto: str) -> tuple[str, str | None]:
    """Devolve (texto, frase posta). Sem a regra no pedido, ou com o texto já terminando nela, nada muda."""
    m = _ULTIMA_FRASE.search(pedido or "")
    if not m:
        return texto, None
    frase = m.group(1).strip()
    norm = lambda s: re.sub(r"[\W_]+", " ", s).strip().lower()
    if norm(texto).endswith(norm(frase)):
        return texto, None
    return f"{_limpar_para_fala(texto.replace(frase, ''))}\n\n{frase}", frase  # se estava no meio, vai para o fim


def fora_do_alvo(n: int, alvo: int) -> bool:
    return abs(n - alvo) > alvo * TOLERANCIA_TAMANHO


SKILLS_PADRAO = {"planejar": True, "pesquisar": True, "motor_morph_nerd": True}
_SKILLS_ANTIGAS = ("conferir", "revisar", "fala_natural")  # ids de projetos/predefinições antigos: qualquer um ligado = Motor MORPH Nerd


def normalizar_skills(sk: dict | None) -> dict:
    """Aceita o formato antigo (5 chaves) e devolve o novo (3). Motor MORPH Nerd liga se ela ou qualquer id antigo estava ligado."""
    sk = dict(sk or {})
    antigas = [bool(sk[k]) for k in _SKILLS_ANTIGAS if k in sk]
    nerd = bool(sk["motor_morph_nerd"]) if "motor_morph_nerd" in sk else (any(antigas) if antigas else True)
    return {"planejar": bool(sk.get("planejar", True)), "pesquisar": bool(sk.get("pesquisar", True)), "motor_morph_nerd": nerd}


# Biblioteca das 3 skills (tela 01b): uma versão ativa por função. Cópias do usuário ficam em biblioteca/skills.json
# e são escolhidas por projeto em entrada["skills_versao"]; o texto do MOTOR MORPH nunca é sobrescrito.
SKILLS_INFO = {
    "planejar": {"nome": "Planejar a história", "momento": "antes", "web": False,
                 "explicacao": "Monta promessa, gancho, blocos e fechamento antes de escrever.",
                 "instrucao": "Divida em partes de 1.500 a 2.700 caracteres cuja soma dê o tamanho pedido. Defina a promessa "
                              "(o que o espectador ganha até o fim), um gancho de 10 a 15 segundos pronto para narrar e um fechamento."},
    "pesquisar": {"nome": "Pesquisar fatos e fontes", "momento": "antes", "web": True,
                  "explicacao": "Pesquisa na web e só usa fatos confirmados, com link.",
                  "instrucao": "Pesquise na web antes. Em 'fatos', liste só afirmações que você CONFIRMOU, com a URL da fonte. "
                               "Prefira fontes primárias, enciclopédias e imprensa reconhecida."},
    "motor_morph_nerd": {"nome": "Motor MORPH Nerd", "momento": "depois", "web": True,
                     "explicacao": "Confere fatos, tira o que faz sair do vídeo e deixa o texto pronto para a voz, mantendo o tamanho.",
                     "instrucao": "Fatos: compare dados, nomes e citações com os fatos confirmados. Ritmo: corte repetição e trecho morno. "
                                  "Fala: texto para ser ouvido, sem marcações."},
}



REF_INTRO = 2500  # "só a introdução" e o trecho que acompanha cada parte escrita


def _refs(e: dict, uso: str) -> list[str]:
    """Quanto de cada referência entra. 'plano' segue a escolha do usuário (tempo de pensamento: intro, metade ou inteiro);
    'escrita' leva só a abertura de cada uma, porque o plano já destilou o DNA do canal (poupa cota em cada parte)."""
    textos = [] if e.get("sem_referencias") else [r for r in (e.get("referencias") or []) if r and r.strip()]
    if uso == "escrita":
        return [r[:1500] for r in textos]
    modo = e.get("referencia_uso") or "intro"
    return [r if modo == "inteiro" else r[:max(REF_INTRO, len(r) // 2)] if modo == "metade" else r[:REF_INTRO] for r in textos]


def _contexto(e: dict, est: dict, uso: str = "plano") -> str:
    """Bloco editorial montado só com os campos que o usuário preencheu. uso: 'plano', 'escrita' ou 'sem_ref'."""
    substituir = e.get("instrucao_modo") == "substituir" and e.get("instrucoes")
    if substituir:  # tela 16: a instrução do usuário vira a base editorial; tom e estrutura padrão saem
        linhas = [f"BASE EDITORIAL (siga acima de qualquer padrão): {e['instrucoes'][:1000]}"]
    else:
        linhas = [f"Tom e gênero: {e.get('tom') or est['tom']}"]
    for chave, rotulo in (("nicho", "Nicho"), ("publico", "Público"), ("idioma", "Idioma da narração"),
                          ("estrutura", "Estrutura")):
        if e.get(chave) and not (substituir and chave == "estrutura"):
            linhas.append(f"{rotulo}: {e[chave]}")
    if e.get("instrucoes") and not substituir:
        linhas.append(f"Instruções do usuário: {e['instrucoes'][:1000]}")
    if e.get("cta"):
        linhas.append("Termine com uma chamada para se inscrever ou comentar, no mesmo tom.")
    elif e.get("formato") == "9:16":
        # só nos Shorts a opção desligada proíbe. No vídeo longo ela vem desligada de fábrica e a proibição apagava o
        # convite que o pedido do vídeo ou o guia do canal trazem (03/12: dois vídeos saíram sem ele)
        linhas.append("Não termine com pedido de inscrição ou comentário.")
    refs = [] if uso == "sem_ref" else _refs(e, uso)
    if refs:
        linhas.append("Roteiros-modelo do canal (imite ritmo, estrutura e voz; NUNCA copie frases nem fatos deles):")
        linhas += [f"--- referência {i} ---\n{r}" for i, r in enumerate(refs, 1)]
    return "\n".join(linhas)


MOLDES = ["investigação com revelações progressivas", "linha do tempo do começo ao fim", "contagem regressiva de itens",
          "ensaio com tese, objeções e conclusão", "história de um personagem com virada", "pergunta central respondida no fim",
          "comparação entre duas versões dos fatos", "do mito à verdade"]


def _molde(e: dict) -> str:
    """Molde vazio: a IA varia a estrutura. Número: reutiliza sempre a mesma família narrativa (não promete texto idêntico)."""
    m = e.get("molde")
    if m in (None, ""):
        return ""
    return f"\nMolde da estrutura nº {int(m)}: use a família narrativa '{MOLDES[int(m) % len(MOLDES)]}'."


S_PESQUISA = {
    "type": "object",
    "properties": {
        "fatos": {"type": "array", "items": {"type": "object", "properties": {
            "afirmacao": {"type": "string"}, "fonte": {"type": "string"}, "link": {"type": "string"},
            "confianca": {"type": "string", "enum": ["alta", "media", "baixa"]}}, "required": ["afirmacao", "fonte", "confianca"]}},
        "alertas": {"type": "array", "items": {"type": "string"}}, "itens_que_faltam": {"type": "integer"},  # da lista do título
    },
    "required": ["fatos", "alertas"],
}

S_ACHADOS = {
    "type": "object",
    "properties": {"achados": {"type": "array", "items": {"type": "object", "properties": {
        "trecho": {"type": "string", "description": "trecho EXATO do roteiro, copiado letra por letra"},
        "problema": {"type": "string"}, "sugestao": {"type": "string", "description": "a frase pronta que substitui o trecho"}},
        "required": ["trecho", "problema", "sugestao"]}}},
    "required": ["achados"],
}

S_TEXTO = {
    "type": "object",
    "properties": {"texto_final": {"type": "string"}, "mudancas": {"type": "array", "items": {"type": "string"}},
                   "ideias": {"type": "array", "items": {"type": "object", "properties": {
                       "ideia": {"type": "string", "description": "rótulo da ideia, até 6 palavras"},
                       "comeca_com": {"type": "string", "description": "as 6 primeiras palavras da ideia, copiadas do texto_final"}},
                       "required": ["ideia", "comeca_com"]}}},
    "required": ["texto_final", "mudancas"],
}
# blocos da produção ao vivo (motor_morph/nucleo/producao/blocos.py): a narração nunca quebra no meio de uma ideia
PEDIDO_IDEIAS = ("Em 'ideias', divida o texto_final por IDEIA, na ordem, cobrindo tudo (cada ideia com 1 a 4 parágrafos; "
                 "nunca corte uma ideia no meio): um rótulo curto e as 6 primeiras palavras dela, copiadas exatamente.")


def blocos_por_ideia(texto: str, ideias: list | None) -> list[dict]:
    """Corta o texto no começo de cada ideia que o cérebro marcou ('comeca_com'), em ordem, sempre no início de uma frase.
    A primeira ideia começa no começo do texto; a marca que não casa (um passe posterior reescreveu aquela frase) ou cai no
    meio de uma frase junta a ideia com a anterior. Antes UMA marca ruim jogava fora todas e o vídeo era cortado por
    parágrafos, no meio das ideias (03/12: a memória do canal reescreveu a abertura e a 1.ª marca deixou de casar).
    Menos de dois pedaços: devolve [] e a produção usa a divisão por parágrafos (blocos.trechos)."""
    import re
    posicoes = []
    for i, x in enumerate(ideias or []):
        rotulo, palavras = str(x.get("ideia") or "").strip(), str(x.get("comeca_com") or "").split()[:6]
        if i == 0:
            posicoes.append((0, rotulo))
            continue
        # a 1.ª ocorrência que começa uma frase (a mesma sequência no meio de outra frase, antes, não conta)
        achados = re.compile(r"\s+".join(map(re.escape, palavras))).finditer(texto, posicoes[-1][0] + 1) if palavras else ()
        m = next((x for x in achados if re.search(r"([.!?…»”\"]\s*\n?\s*|\n\s*)$", texto[:x.start()])), None)
        if not m:
            posicoes[-1] = (posicoes[-1][0], " · ".join(r for r in (posicoes[-1][1], rotulo) if r))
            continue
        posicoes.append((m.start(), rotulo))
    pedacos = [(texto[a:b].strip(), ideia) for (a, ideia), (b, _) in zip(posicoes, posicoes[1:] + [(len(texto), "")])]
    return [{"ideia": ideia, "texto": t} for t, ideia in pedacos] if len(pedacos) > 1 and all(t for t, _ in pedacos) else []


def _aplicar_achados(texto: str, achados: list[dict], skill_nome: str) -> tuple[str, list[dict], list[dict]]:
    """Troca cada trecho exato pela sugestão; o que não casa com o texto vira pendência visível (nada some em silêncio)."""
    aplicados, pendentes = [], []
    for a in achados:
        trecho, sug = (a.get("trecho") or "").strip(), (a.get("sugestao") or "").strip()
        if trecho and sug and trecho in texto:
            texto = texto.replace(trecho, sug, 1)
            aplicados.append({**a, "skill": skill_nome})
        else:
            pendentes.append({"trecho": trecho, "problema": f"[{skill_nome}] {a.get('problema', '')}" + (f" — sugestão: {sug}" if sug else "")})
    return texto, aplicados, pendentes


def _figuras(p, texto: str, mapa: dict | None) -> list[dict]:
    """Análise de pintura com mapa da obra: cada trecho que analisa uma figura cita a região dela e traz 1 ou 2 curiosidades
    para o cartão. O CÓDIGO confere (região que não existe, trecho fora do roteiro, cartão comprido) e refaz uma vez; o
    que sobrar reprovado sai da lista e vira aviso: nada inventado chega ao render."""
    from . import mapa_obra
    if not mapa or not mapa.get("regioes"):
        return []

    def pedir(motivos):
        return perguntar(mapa_obra.pedido_figuras(mapa, texto, motivos), mapa_obra.S_FIGURAS, sistema=SISTEMA, projeto=p,
                         etapa="roteiro.figuras", timeout=600)["figuras"]
    figs, sobra = micro.rodar(p, micro.Micro("roteiro.figuras", pedir, lambda f: mapa_obra.conferir_figuras(f, mapa, texto)))
    if sobra:
        p.aviso("MAPA_FIGURA_INVALIDA", f"Figuras fora do mapa ou do roteiro saíram da lista: {'; '.join(sobra)[:300]}")
    return mapa_obra.figuras_validas(figs, mapa, texto)


def _pedido_usuario(e: dict, alvo: int) -> str:
    """O pedido que o diretor lê, INTEIRO: cortado em 3.000 caracteres, o "Fecho" do fim do pedido não chegava a ele (03/12)."""
    return f"Título: {e['titulo']}\nPedido ({e['modo']}): {e['texto'] or e['titulo']}\nMeta: ~{alvo} caracteres com espaços."


def _plano_txt(plano: dict) -> str:
    """O plano que a revisão e o diretor leem. Com o fechamento: sem ele a revisão cortava o convite do fim como sobra."""
    return (f"PLANO: promessa '{plano.get('promessa', '')}', gancho '{plano.get('gancho', '')}', fechamento '{plano.get('fechamento', '')}', "
            f"ponto alto no bloco {plano.get('ponto_alto_bloco', '?')}.")


def _pesquisar_o_que_falta(p, pedido: str, curto: str, pesquisa: dict, web, etapa: str = "roteiro.pesquisa2") -> dict:
    """O plano saiu com menos itens que o título (04/12: a pesquisa só sustentou 5 dos 12 itens e o vídeo saiu com 5
    sob o título de 12), ou a própria pesquisa disse que a lista não fechou (as rodadas do roteiro_lista). Uma pesquisa a
    mais, só do que falta; os fatos se somam e a conta dos itens é a nova. Falha não derruba o roteiro."""
    log(f"  {curto.split(':')[0]}: pesquisando só o que falta")
    try:
        mais = perguntar(
            f"{pedido}\n\nNOVA PESQUISA. A anterior não sustentou a lista do título ({curto.split(':')[0]}). Pesquise SÓ o "
            "que falta para completar a lista, item por item, com os mesmos critérios do pedido (fonte, data e link em cada "
            "fato). A quantidade de fatos pedida acima não vale aqui: devolva só os fatos NOVOS, quantos forem precisos, sem "
            "repetir os já achados. Em 'alertas', devolva a lista COMPLETA e atualizada: os alertas da pesquisa anterior "
            "que continuam valendo e os novos; em 'itens_que_faltam', a conta refeita, com os fatos já achados e os novos. "
            "O que continuar sem dado confiável fica nos alertas, nunca inventado.\n\n"
            "FATOS JÁ ACHADOS:\n" + "\n".join(f"- {f['afirmacao']}" for f in pesquisa["fatos"]) +
            "\n\nALERTAS DA PESQUISA ANTERIOR:\n" + "\n".join(f"- {a}" for a in pesquisa["alertas"]),
            S_PESQUISA, sistema=SISTEMA, ferramentas=web, projeto=p, etapa=etapa, timeout=1200)
    except Exception as ex:  # noqa: BLE001
        repassar_cota(ex)  # menos a falta de cota do modelo fixo do roteiro: o vídeo espera
        log(f"  a pesquisa do que falta falhou ({str(ex)[:160]}); o roteiro segue com o que já tem")
        return pesquisa
    return {**mais, "fatos": pesquisa["fatos"] + mais["fatos"]}


def etapa_roteiro(p) -> str:
    from .. import cerebro
    from . import mapa_obra
    e = p.entrada
    est = estilo(e["estilo"])
    alvo = int(e.get("chars_alvo") or e["duracao_min"] * chars_por_minuto(e))  # caracteres com espaços
    sk = normalizar_skills(e.get("skills"))
    mapa = mapa_obra.ler(p) if e.get("obra") else None

    if e["modo"] == "roteiro":
        texto = _limpar_para_fala(e["texto"])
        dados = {"titulo": e["titulo"], "texto": texto, "fontes": [], "pendencias": [], "modo": "roteiro_fornecido",
                 "caracteres": len(texto), "alvo_caracteres": len(texto)}  # texto próprio não tem meta a cumprir
        if _cjk(e) == "ja":
            dados["leituras"] = leituras_ja(p, texto)
        if mapa:
            dados["figuras"] = _figuras(p, texto, mapa)
        gravar_json(p.caminho("roteiro.json"), dados)
        p.caminho("roteiro.txt").write_text(texto, encoding="utf-8")
        memoria_canal.registrar_roteiro(p, texto, None)  # texto próprio não é reescrito; só entra na memória do canal
        return sha(texto)

    usadas = []  # registro do que a IA realmente recebeu (versão de cada instrução), exigido pela fila/auditoria

    def instr(nome: str) -> str:
        s = cerebro.skill(nome, e)
        usadas.append({"skill": nome, "origem": s["origem"], "versao": s["versao"]})
        return s["texto"]

    ctx = _contexto(e, est, "escrita" if sk["planejar"] else "plano")  # sem plano não há DNA destilado: a escrita lê a escolha inteira
    pesquisar = sk["pesquisar"] and est["factual"] and e.get("pesquisa", True)
    web = ["WebSearch", "WebFetch"] if pesquisar else None
    base = lambda uso: (f"Título: {e['titulo']}\nPedido ({e['modo']}): {e['texto'] or e['titulo']}\n"
                        f"Estilo visual do canal: {est['nome']}.\n{_contexto(e, est, uso)}\n")
    pedido_base = base("sem_ref")  # a pesquisa de fatos não precisa das referências
    pedido_usuario = _pedido_usuario(e, alvo)

    # 1) pesquisa (antes de escrever)
    pesquisa = {"fatos": [], "alertas": []}
    if pesquisar:
        log("  pesquisando os fatos")
        pedido_pesquisa = f"{instr('pesquisar')}\n\n{pedido_base}{pedido_de_lista(e.get('titulo') or '')}"
        pesquisa = perguntar(pedido_pesquisa, S_PESQUISA, sistema=SISTEMA, ferramentas=web,
                             projeto=p, etapa="roteiro.pesquisa", timeout=1200)
        extras = []  # as pesquisas a mais deste roteiro, cada uma com o seu número na etapa (roteiro.pesquisa2, 3…)

        def o_que_falta(ps: dict, curto: str) -> dict:
            extras.append(curto)
            return _pesquisar_o_que_falta(p, pedido_pesquisa, curto, ps, web, f"roteiro.pesquisa{len(extras) + 1}")
        pesquisa = pesquisar_em_rodadas(e.get("titulo") or "", pesquisa, o_que_falta)
        gravar_json(p.caminho("roteiro", "pesquisa.json"), pesquisa)

    def lidos() -> tuple[str, str]:  # os fatos e os alertas como a IA do plano e da escrita os lê
        return ("\n".join(f"- {f['afirmacao']} ({f.get('fonte', '')}{' · ' + f['link'] if f.get('link') else ''}; confiança {f.get('confianca', '?')})"
                          for f in pesquisa["fatos"]) or "(nenhum fato pesquisado: use só o que o pedido informa; o resto vira pendência)",
                "\n".join(f"- {a}" for a in pesquisa["alertas"]) or "(nenhum)")
    fatos, alertas = lidos()

    # 2) plano
    ligados_plano = cerebro.guias_ligados(e, "plano")
    for g in ligados_plano + cerebro.guias_ligados(e, "escrita"):
        usadas.append({"guia": g["id"], "origem": g["arquivo"], "versao": g["versao"]})
    tam_bloco = (f"cada um é um loop de ~{loop_chars(e)} caracteres (tamanho do loop, no lugar do intervalo padrão)."
                 if any(g["id"] == "loops" for g in ligados_plano) else "cada um com 1.500 a 2.700 caracteres.")
    if sk["planejar"]:
        log("  planejando o roteiro")
        cabeca = (f"{instr('planejar')}\n\n{cerebro.ADAPTACAO}{cerebro.bloco_guias(e, 'plano')}\n\n"
                  f"META: ~{alvo} caracteres com espaços (estimativa ~{alvo / chars_por_minuto(e):.1f} min). Os blocos ('partes') somam a meta; "
                  f"{tam_bloco}{_molde(e)}\n\n{base('plano')}{mapa_obra.para_roteiro(mapa)}\n")
        montar = lambda: f"{cabeca}FATOS PESQUISADOS:\n{fatos}\n\nALERTAS:\n{alertas}{memoria_canal.evitar(p)}"
        pedido_plano = montar()
        plano = perguntar(pedido_plano, S_PLANO, sistema=SISTEMA, projeto=p, etapa="roteiro.plano", timeout=1200)
        feita, devolvido = [], []  # a pesquisa do plano curto roda uma vez por roteiro; o motivo do diretor segue para o plano refeito

        def completar(plano: dict, etapa: str) -> dict:
            """Plano com menos itens que o título: a pesquisa não sustentou a lista. Mais uma pesquisa e plano de novo."""
            nonlocal pesquisa, fatos, alertas, pedido_plano
            if feita or not pesquisar or not (curto := titulo_vs_itens(e.get("titulo") or "", plano, so_curta=True)):
                return plano
            feita.append(curto)
            nova = o_que_falta(pesquisa, curto)
            if len(nova["fatos"]) <= len(pesquisa["fatos"]):
                return plano
            pesquisa = nova
            gravar_json(p.caminho("roteiro", "pesquisa.json"), pesquisa)
            fatos, alertas = lidos()
            pedido_plano = montar()
            log("  planejando de novo com a pesquisa completa")
            try:
                return perguntar(pedido_plano + "".join(devolvido), S_PLANO, sistema=SISTEMA, projeto=p, etapa=etapa, timeout=1200)
            except Exception as ex:  # noqa: BLE001  o plano que já existe (e que o diretor pode já ter conferido) não se perde
                repassar_cota(ex)
                log(f"  o plano com a pesquisa nova falhou ({str(ex)[:160]}); ficou o plano anterior")
                return plano

        def refazer(motivo: str) -> dict:
            devolvido.append(f"\n\nO DIRETOR DEVOLVEU O PLANO ANTERIOR. Corrija isto: {motivo}")
            return perguntar(pedido_plano + devolvido[0], S_PLANO, sistema=SISTEMA, projeto=p, etapa="roteiro.plano_diretor", timeout=1200)

        plano = completar(plano, "roteiro.plano2")
        plano = diretor.conferir(p, "plano", pedido_usuario, json.dumps(plano, ensure_ascii=False), plano, perguntar, refazer)
        # 04/12: o 1º plano prometia os 10 itens sem dado, o diretor devolveu e o plano refeito caiu para 5 sem pesquisar
        plano = completar(plano, "roteiro.plano3")
    else:  # sem planejamento: uma parte só, sem chamada extra à IA
        log("  sem planejamento")
        plano = {"titulo": e["titulo"], "promessa": "", "gancho": "", "fechamento": "", "tom": "", "evitar": [], "dna": "",
                 "partes": [{"objetivo": "roteiro completo", "pontos": [], "caracteres": alvo}]}
    plano["fatos"] = pesquisa["fatos"]
    gravar_json(p.caminho("roteiro", "plano.json"), plano)

    # 3) escrita por partes
    guia_escrita = cerebro.bloco_guias(e, "escrita")
    direcao = "".join(f"\n{r}: {v}" for r, v in (("Tom da narração", plano.get("tom")), ("DNA do canal", plano.get("dna")),
                                                 ("Evitar", "; ".join(plano.get("evitar") or [])), ("Ângulo", plano.get("angulo"))) if v)
    partes, continuidade = [], ""
    # parte fixa no sistema: igual em todas as partes, o Claude lê do cache (10% do custo) da 2ª parte em diante
    # frase desenhável = a mídia acha imagem certa de primeira (menos troca e menos correção depois); nos Shorts é regra
    desenhavel = ("\nRegra dos Shorts: toda frase tem que ser desenhável, algo concreto que dá para mostrar na tela (objeto, lugar, "
                  "número, ação). Frase abstrata vira um exemplo visível." if e.get("formato") == "9:16" else
                  "\nPrefira frases que dá para mostrar na tela (objeto, lugar, número, ação) a frases abstratas.")
    sis_escrita = (f"{SISTEMA}\n\nVídeo: {plano['titulo']}\nPromessa: {plano.get('promessa', '')}{direcao}{desenhavel}\n{ctx}{guia_escrita}{mapa_obra.para_roteiro(mapa)}\n"
                   f"Fatos permitidos:\n{fatos}\nAlertas:\n{alertas}")
    for i, parte in enumerate(plano["partes"], 1):
        log(f"  escrevendo parte {i}/{len(plano['partes'])}")
        abertura = (f"Comece EXATAMENTE com este gancho, adaptando só se necessário:\n{plano['gancho']}\n"
                    if i == 1 and plano.get("gancho") else f"{REGRA_GANCHO}\n" if i == 1 else "")
        final = (f"Termine com este fechamento:\n{plano['fechamento']}\n"
                 if i == len(plano["partes"]) and plano.get("fechamento") else "")
        r = perguntar(
            f"Já foi narrado até aqui (resumo):\n{continuidade or '(início)'}\n\n"
            f"Escreva a parte {i} de {len(plano['partes'])}: {parte['objetivo']}\n"
            f"Pontos: {'; '.join(parte['pontos'])}\n{('O que prende até o próximo bloco: ' + parte['prende'] + chr(10)) if parte.get('prende') else ''}"
            f"Tamanho: ~{tamanho_pedido(parte['caracteres'], e)} caracteres com espaços.\n{abertura}{final}"
            "Texto corrido para narração, sem títulos, marcações, listas ou indicações de cena. "
            "Não repita o que já foi dito. Termine a parte com uma ponte que puxe para a próxima.\n"
            "Em 'resumo_continuidade', atualize o resumo de TUDO que já foi narrado (fatos, nomes, revelações).",
            S_PARTE, sistema=sis_escrita, projeto=p, etapa=f"roteiro.parte{i}")
        partes.append(r["texto"].strip())
        continuidade = r["resumo_continuidade"]
    texto = _limpar_para_fala("\n\n".join(partes))
    p.caminho("roteiro", "antes_das_skills.txt").write_text(texto, encoding="utf-8")

    # 4) depois de escrito: checagem e revisão devolvem achados (trecho exato → frase corrigida), aplicados no texto
    aplicados, pendencias, mudancas, ideias = [], [], [], None
    plano_txt = _plano_txt(plano)
    if sk["motor_morph_nerd"]:  # Partes 1 e 2 (fatos + ritmo) numa passada só: o roteiro inteiro vai uma vez, não duas
        rotulo = "nerd"
        log("  Motor MORPH Nerd: procurando problemas")
        try:
            r = perguntar(instr("motor_morph_nerd") +
                          f"\n\n{ctx}\n{plano_txt}\n\nFATOS PESQUISADOS:\n{fatos}\n\nALERTAS:\n{alertas}\n\nROTEIRO:\n{texto}",
                          S_ACHADOS, sistema=SISTEMA, ferramentas=web, projeto=p,
                          etapa="roteiro.checagem_revisao", timeout=1200)
            texto, aplicados, pendencias = _aplicar_achados(texto, r["achados"], rotulo)
        except Exception as ex:  # skill que falha não derruba o roteiro: fica registrada e visível
            repassar_cota(ex)  # menos a falta de cota do modelo fixo do roteiro: o vídeo espera
            pendencias.append({"trecho": "", "problema": f"[{rotulo}] a skill falhou: {str(ex)[:200]}"})
    # 5) Parte 3 da Nerd: reescreve o texto inteiro para soar como narrador nativo
    if sk["motor_morph_nerd"]:
        log("  Motor MORPH Nerd: deixando pronto para a voz")
        s3 = cerebro.nerd_fala(e)
        usadas.append({"skill": "motor_morph_nerd_fala", "origem": s3["origem"], "versao": s3["versao"]})
        r = perguntar(f"{s3['texto']}\n\n{cerebro.ADAPTACAO}\nMeta: ~{tamanho_pedido(alvo, e)} caracteres com espaços. Preserve todos os fatos. "
                      f"Devolva o roteiro inteiro em 'texto_final' e liste as mudanças principais. {PEDIDO_IDEIAS}"
                      f"\n\n{ctx}\n{plano_txt}\n\nROTEIRO:\n{texto}",
                      S_TEXTO, sistema=SISTEMA, projeto=p, etapa="roteiro.humanizar", timeout=1200)
        texto, mudancas, ideias = _limpar_para_fala(r["texto_final"]), r["mudancas"], r.get("ideias")
    def pedir_tamanho(motivos: list[str]) -> str:  # micro-skill do tamanho: a conferência é a conta de caracteres
        nonlocal ideias
        log(f"  tamanho {len(texto)} fora do alvo {alvo}: ajustando sem mudar fatos")
        # o alvo REAL: ajustando um texto que já existe, a IA acerta o número pedido (pedido 8.500, o
        # alvo inflado do japonês, para um texto de 7.725 com alvo 6.800 → voltou 8.505)
        aj = perguntar(
            f"Ajuste o roteiro abaixo para ~{alvo} caracteres com espaços (hoje tem {len(texto)}). "
            f"{'Corte' if len(texto) > alvo else 'Desenvolva'} sem acrescentar fatos novos nem remover os confirmados, "
            f"mantendo gancho, fechamento e tom. Devolva o texto inteiro. {PEDIDO_IDEIAS}\n\nFatos confirmados:\n{fatos}\n\nROTEIRO:\n{texto}",
            S_TEXTO, sistema=SISTEMA, projeto=p, etapa="roteiro.tamanho")
        novo = _limpar_para_fala(aj["texto_final"])
        if abs(len(novo) - alvo) >= abs(len(texto) - alvo):  # o ajuste só vale se chegar mais perto do alvo
            log(f"  roteiro.tamanho: o ajuste deu {len(novo)} caracteres, mais longe do alvo {alvo}; fica o texto de {len(texto)}")
            return texto
        ideias = aj.get("ideias") or ideias
        return novo
    texto, sobra = micro.rodar(p, micro.Micro("roteiro.tamanho", pedir_tamanho,
                                              lambda t: [f"{len(t)} caracteres, alvo {alvo}"] if fora_do_alvo(len(t), alvo) else []), texto)
    if sobra:
        p.aviso("ROTEIRO_TAMANHO", f"{len(texto)} caracteres para um alvo de {alvo}; não cortei para não perder conteúdo")
    # IA econômica: passe só de voz, com o texto pronto (instrução focada rende mais que tudo junto); o Claude não precisa
    from ..economica import passe_de_voz
    texto, voz_medida = passe_de_voz(p, texto, alvo, perguntar, S_TEXTO)
    if voz_medida:
        texto = _limpar_para_fala(texto)
        log(f"  passe de voz: {'aplicado' if voz_medida['aplicado'] else 'recusado'}; expressões de IA "
            f"{voz_medida['antes']['proibidas']} → {(voz_medida.get('depois') or {}).get('proibidas', '?')}")
    texto = diretor.conferir(p, "roteiro", f"{pedido_usuario}\n{plano_txt}{NOTA_FONTES}", texto, texto, perguntar, lambda motivo: _limpar_para_fala(perguntar(
        f"O diretor devolveu o roteiro abaixo. Corrija só isto, sem mexer no resto nem acrescentar fatos: {motivo}\n"
        f"Meta: ~{alvo} caracteres com espaços. Devolva o roteiro inteiro em 'texto_final' e liste as mudanças.\n\n"
        f"Fatos confirmados:\n{fatos}\n\nROTEIRO:\n{texto}", S_TEXTO, sistema=SISTEMA, projeto=p, etapa="roteiro.diretor", timeout=1200)["texto_final"]))

    def sem_fontes(t: str, so_topicos: bool = False) -> str:  # a lista de fontes não é narrada: já vai na descrição (roteiro.json "fontes")
        for par in lista_de_fontes(t, so_topicos):
            t = t.replace(par, "")
            p.aviso("ROTEIRO_FONTES", f"lista de fontes tirada da narração (fica só na descrição): “{par[:100]}…”")
        return t.strip()
    # a lista em tópicos sai inteira antes da revisão de segurança: ela corta por frase, e a lista é uma "frase" só, que
    # saía aos pedaços e deixava de ser reconhecida (04/12)
    texto = sem_fontes(texto, so_topicos=True)
    texto, repete = _conferir_canal(p, texto, perguntar)
    longo = e.get("formato") != "9:16"
    gancho_chars = round(15 * chars_por_minuto(e) / 60)  # os primeiros ~15 s

    def tirar_confissao(frases: list[str]) -> str:  # micro-skill: a revisão antes de aprovar; a conferência é por código
        return _limpar_para_fala(perguntar(
            "As frases da lista abaixo não podem ir ao ar; o motivo vem entre colchetes. [confessa]: confessa ao espectador que "
            "um dado não foi conferido. [origem]: diz de onde veio a informação (site, Wikipédia, 'segundo…', órgão, jornal, "
            "estudo). Nos dois, afirme o fato direto, sem dizer a origem; se o dado não está nos fatos confirmados, tire a frase e "
            "o dado. [metacomentário]: o narrador fala da pesquisa, das fontes, de si ou do próprio vídeo ('neste vídeo', 'sem "
            "enrolação', 'é o que tenho de fonte'): troque pelo fato ou pela cena, sem o narrador; a promessa vira afirmação do "
            f"que o espectador vai ver. [gancho]: a abertura virou lista de perguntas. {REGRA_GANCHO} O vídeo é análise própria. "
            "Frase da lista que não tem o problema apontado fica como está. Reescreva SÓ essas frases, não mexa no resto nem "
            "acrescente fatos. Devolva o roteiro inteiro em 'texto_final' e liste as mudanças.\n\nFRASES:\n- " + "\n- ".join(frases) +
            f"\n\nFatos confirmados:\n{fatos}\n\nROTEIRO:\n{texto}", S_TEXTO, sistema=SISTEMA, projeto=p, etapa="roteiro.seguranca", timeout=1200)["texto_final"])
    texto, _ = micro.rodar(p, micro.Micro("roteiro.seguranca", tirar_confissao, lambda t: problemas_da_fala(t, longo, gancho_chars)), texto)
    for f in frases_inseguras(texto):  # a IA não tirou: o código corta a frase inteira, e fica o aviso
        texto = texto.replace(f, "")
        p.aviso("ROTEIRO_INSEGURO", f"frase cortada pelo código (confessava dado não conferido): “{f[:140]}”")
    for f in citam_site(texto):
        texto = texto.replace(f, "")
        p.aviso("ROTEIRO_CITA_SITE", f"frase cortada pelo código (citava site de pesquisa na narração): “{f[:140]}”")
    for f in citam_origem(texto):
        p.aviso("ROTEIRO_CITA_ORIGEM", f"a narração ainda diz de onde veio a informação (confira e reescreva): “{f[:140]}”")
    for f in (metacomentario(texto) if longo else []):  # não corta: "neste vídeo" pode levar a promessa junto
        p.aviso("ROTEIRO_METACOMENTARIO", f"o narrador ainda fala da pesquisa, de si ou do vídeo (confira e reescreva): “{f[:140]}”")
    if longo and (perguntas := gancho_fraco(texto, gancho_chars)):
        p.aviso("ROTEIRO_GANCHO", f"a abertura ainda é uma lista de {len(perguntas)} perguntas, não uma cena forte: “{perguntas[0][:140]}”")
    texto = _limpar_para_fala(sem_fontes(texto))  # de novo, inteira: a revisão devolve o roteiro todo e pode trazer a lista de volta
    texto, posta = garantir_ultima_frase(e.get("texto") or "", texto)  # depois do último passe: nenhum passe a apaga mais
    if posta:
        p.aviso("ROTEIRO_ULTIMA_FRASE", f"a última frase pedida tinha sumido nos passes; o código a pôs no fim: “{posta[:140]}”")
    if longo and falta_o_convite(e.get("texto") or "", texto, bool(e.get("cta"))):  # nunca em silêncio (03/12: dois vídeos saíram sem o convite pedido)
        p.aviso("ROTEIRO_SEM_CONVITE", "o pedido traz convite de curtida ou inscrição e o roteiro terminou sem ele: confira o fim do roteiro antes de narrar")
    # o título do PEDIDO, que vai para a pasta e para o YouTube: o plano reescreve o dele ("5 Itens…") e a conta fechava
    if falta := titulo_vs_itens(e.get("titulo") or plano.get("titulo") or "", plano):
        pendencias.append({"trecho": plano.get("titulo") or "", "problema": falta})
    preenchidos: dict = {}  # o modelo de título da fila traz "US$[X]" de propósito: o marcador nunca chega à pasta nem à capa
    pedido = (getattr(p, "m", None) or {}).get("nome_exibicao") or e.get("titulo") or ""  # o nome dado pelo lápis vale
    for qual, tit in (("plano", plano.get("titulo") or ""), ("pedido", pedido)):
        if not (marca := marcador_no_titulo(tit)):
            continue
        if tit not in preenchidos:
            preenchidos[tit] = preencher_marcador(p, tit, fatos, perguntar)
            if not preenchidos[tit]:
                pendencias.append({"trecho": tit, "problema": f"o título tem o marcador {marca} e a pesquisa não trouxe o "
                                   "dado (o MOTOR MORPH não inventa): troque o título pelo lápis ao lado do nome do vídeo antes de postar"})
        if not (novo := preenchidos[tit]):
            continue
        if qual == "plano":
            plano["titulo"] = novo
        else:  # entrada.titulo fica (entra no hash do roteiro); a tela, a entrega e a capa usam o nome de exibição
            p.m["nome_exibicao"] = novo
            p.aviso("ROTEIRO_TITULO_PREENCHIDO", f"o marcador {marca} do título foi trocado pelo dado da pesquisa: “{novo[:140]}”")
    fontes = [{"afirmacao": f["afirmacao"], "fonte": f.get("link") or f.get("fonte", ""), "confianca": f.get("confianca")} for f in pesquisa["fatos"]]
    dados = {"titulo": plano["titulo"], "texto": texto, "plano": plano, "fontes": fontes, "alertas": pesquisa["alertas"],
             **({"repete_canal": repete} if repete else {}),
             "pendencias": pendencias, "achados_aplicados": aplicados, "mudancas_revisao": mudancas, "skills": sk,
             "instrucoes_usadas": usadas, "caracteres": len(texto), "alvo_caracteres": alvo,
             **({"voz_medida": voz_medida} if voz_medida else {})}
    blocos = blocos_por_ideia(texto, ideias)  # passes posteriores mexem no texto: a marca que não casa junta a ideia com a anterior
    if blocos:
        dados["blocos"] = blocos
        if len(blocos) * 2 <= len(ideias):  # metade ou mais das marcas não casou: os blocos ficam grandes, e isso se vê no vídeo
            p.aviso("ROTEIRO_IDEIAS_JUNTADAS", f"só {len(blocos)} das {len(ideias)} ideias marcadas casaram com o texto final; os blocos do vídeo ficam maiores")
        elif len(blocos) < len(ideias):
            log(f"  ideias: {len(ideias)} marcadas, {len(blocos)} cortes (a marca que não casou com o texto final ficou junto da anterior)")
    elif longo and sk["motor_morph_nerd"] and len(ideias or []) != 1:  # uma ideia só é um vídeo de um bloco, não uma falha; nunca em silêncio: sem as ideias, o vídeo feito em blocos é cortado por parágrafos
        p.aviso("ROTEIRO_SEM_IDEIAS", ("a IA não marcou as ideias do roteiro" if not ideias else "as ideias marcadas não casaram com o texto final")
                + "; se o vídeo for feito em blocos, eles serão cortados por parágrafos")
    if _cjk(e) == "ja":
        dados["leituras"] = leituras_ja(p, texto)
    if mapa:
        dados["figuras"] = _figuras(p, texto, mapa)
    gravar_json(p.caminho("roteiro.json"), dados)
    p.caminho("roteiro.txt").write_text(texto, encoding="utf-8")
    memoria_canal.registrar_roteiro(p, texto, plano)
    for pend in pendencias:
        p.aviso("ROTEIRO_PENDENCIA", f"{pend['problema'][:160]} — “{pend['trecho'][:90]}”")
    for a in sem_dado(pesquisa["alertas"]):  # aviso, não parada (o código fica fora das PENDENCIAS do __main__)
        p.aviso("PESQUISA_SEM_DADO", f"a pesquisa não achou um dado do pedido e o roteiro saiu sem ele: {a[:300]}")
    log(f"  roteiro: {len(texto)} caracteres com espaços (alvo {alvo}); {len(aplicados)} correção(ões) aplicada(s)")
    return sha(texto)
