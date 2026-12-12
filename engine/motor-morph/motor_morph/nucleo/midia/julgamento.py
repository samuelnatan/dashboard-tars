# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Juiz visual e escolha: miniaturas, nota e controle de qualidade na placa, o Claude só nas dúvidas e a ordem de escolha
(sem pontuação somada)."""
from __future__ import annotations

import io
import re
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from . import youtube
from ..config import cfg
from ..llm import ErroLLM, perguntar
import json
from pathlib import Path
from .usados import reciclada
from ..util import gravar_json, guia_pacote, ler_json, log, sha
from . import bancos, etiquetas


PARALELO_REDE = 8  # cenas buscadas nos bancos ao mesmo tempo e miniaturas baixadas juntas (só rede; cada banco tem a trava dele)
QC_TOPO = 6     # candidatas por cena em cada rodada do controle de qualidade na placa (as de maior nota primeiro)
QC_LIMPAS = 4   # a cena para de pedir conferência quando já tem este tanto de candidatas sem problema
BUSCA_MAX = 8  # candidatas por cena que vão ao juiz da placa (nota barata; o Claude só vê as que ficam na dúvida)
UA = {"User-Agent": "motor_morph/0.1 (ferramenta pessoal de edicao)"}
RANK_ENCAIXE = {"certo": 0, "generico": 1, "errado": 9}
RANK_QUALIDADE = {"boa": 0, "ok": 1, "fraca": 2}
VISTO_S = 30.0       # imagem parecida com outra escolhida a menos de 30 s fica para depois
_VISTOS: dict[int, tuple[float, int]] = {}   # cena -> (início em s, assinatura visual da escolhida)
_TRAVA_VISTOS = threading.Lock()


def dhash(img: Image.Image) -> int:
    """Assinatura visual de 64 bits (diferença de brilho entre vizinhos numa miniatura 9x8).
    shortcut: PIL na CPU sobre 72 pixels (custo desprezível, a imagem já está aberta); levar para a GPU se virar lote."""
    px = list(img.convert("L").resize((9, 8)).getdata())
    return sum(1 << i for i in range(64) if px[i // 8 * 9 + i % 8] > px[i // 8 * 9 + i % 8 + 1])


def parecida(h: int | None, cena: dict) -> bool:
    """A miniatura lembra uma imagem já escolhida para uma cena próxima (até VISTO_S antes ou depois)?
    shortcut: as cenas são resolvidas em paralelo; só compara com as que já terminaram."""
    if h is None:
        return False
    with _TRAVA_VISTOS:
        return any(n != cena["n"] and abs(ini - cena.get("ini", 0)) < VISTO_S and bin(h ^ outra).count("1") <= 10
                   for n, (ini, outra) in _VISTOS.items())


# ---------------- juiz ----------------

S_JUIZ = {
    "type": "object",
    "properties": {"avaliacoes": {"type": "array", "items": {"type": "object", "properties": {
        "i": {"type": "integer"},
        "encaixe": {"type": "string", "enum": ["certo", "generico", "errado"]},
        "qualidade": {"type": "string", "enum": ["boa", "ok", "fraca"]},
        "problemas": {"type": "array", "items": {"type": "string"}},
        "observado": {"type": "string"}}, "required": ["i", "encaixe", "qualidade", "problemas", "observado"]}}},
    "required": ["avaliacoes"],
}


# guias do juiz (C02/C03): as regras do caçador de mídia em guias/juiz/, que vai no pacote
GUIAS_JUIZ = {"juiz": str(guia_pacote("juiz/imagens.md")), "trecho": str(guia_pacote("juiz/quadros.md"))}
_TRAVA_GUIAS = threading.Lock()


def regras_guia(nome: str) -> str:
    """Linhas fixas do prompt do guia (as que não dependem da cena). Vazio se o arquivo não existe."""
    import re
    from pathlib import Path
    arq = Path(GUIAS_JUIZ[nome])
    if not arq.exists():
        return ""
    if arq.suffix == ".md":  # guia do pacote: as linhas "- " são as regras
        return "\n".join(l for l in arq.read_text(encoding="utf-8").splitlines() if l.startswith("- "))
    bloco = re.search(r"const prompt = \[(.*?)\]\.join", arq.read_text(encoding="utf-8", errors="replace"), re.S)
    linhas = re.findall(r"^\s*'((?:[^'\\]|\\.)*)'", bloco.group(1), re.M) if bloco else []
    return "\n".join("- " + l.replace("\\'", "'") for l in linhas)


def _registrar_guia(p, nome: str) -> None:
    """midia/guias_usados.json: quais guias entraram no juiz e quantas vezes."""
    with _TRAVA_GUIAS:
        arq = p.caminho("midia", "guias_usados.json")
        reg = ler_json(arq, {}) or {}
        g = reg.setdefault(nome, {"funcao": "C02" if nome == "juiz" else "C03", "caminho": GUIAS_JUIZ[nome], "vezes": 0})
        g["vezes"] += 1
        g["ultimo"] = time.strftime("%Y-%m-%d %H:%M")
        gravar_json(arq, reg)


def _miniaturas(cands: list[dict], pasta, inicio: int = 0) -> None:
    """Baixa/abre cada miniatura em cand{i}.jpg e guarda a assinatura visual; a que não abre fica de fora.
    Os downloads correm juntos (rede): um a um, 8 miniaturas somavam ~3 s por cena."""
    def uma(ic):
        i, c = ic
        try:
            if c.get("local"):
                img = Image.open(c["local"]).convert("RGB")
            else:
                ja = bancos._MINIS.get(c["miniatura"])
                if ja and Path(ja).exists():
                    img = Image.open(ja).convert("RGB")
                else:
                    resp = bancos.pedir_imagem(c["miniatura"], 30)
                    resp.raise_for_status()  # 403/429 do banco: antes virava "imagem quebrada" sem dizer o porquê
                    img = Image.open(io.BytesIO(resp.content)).convert("RGB")
                img.save(pasta / f"cand{i}.jpg", quality=85)
                bancos._MINIS[c["miniatura"]] = str(pasta / f"cand{i}.jpg")
            c["mini_ok"], c["dhash"], c["mini"] = True, dhash(img), c.get("local") or str(pasta / f"cand{i}.jpg")
            c["sem_cor"] = geografia.sem_cor(img)
        except Exception as e:
            c["mini_ok"], c["mini_erro"] = False, str(e)[:80] or type(e).__name__
    falta = [(i, c) for i, c in enumerate(cands, inicio) if "mini_ok" not in c]
    if falta:
        with ThreadPoolExecutor(max_workers=min(PARALELO_REDE, len(falta))) as ex:
            list(ex.map(uma, falta))


# nota do SigLIP (melhor busca da cena), calibrada contra 264 candidatas julgadas pelo Claude (projeto 20261028):
# ≥ 0,3 o Claude disse "certo" em 24 de 35 (o resto "genérico", nenhum "errado"); < 0,003 só 23 de 84 não eram "errado"
NOTA_CERTO, NOTA_ERRADO = 0.3, 0.003
# tipo da imagem (SigLIP zero-shot em gpu/juiz_gpu.py), calibrado nas miniaturas do projeto 20261103 (1144 imagens):
# desenho/cartum/ilustração ≥ 0,5 (tudo acima era mesmo desenho ou render; 0,41–0,44 eram documentos escaneados) e captura de
# tela/site ≥ 0,6 (abaixo disso são mapas e documentos, material legítimo). ASSUNTO_OUTRO: logit(assunto) − logit("outro da
# mesma categoria") abaixo disso = é de outro tipo (pastor alemão ≥ −0,3; labrador −2,5 a −5,7; sem cão ≈ −3, e esse não é do assunto).
TIPO_MIN = {"desenho": 0.5, "tela": 0.6, "grafico": 0.5}
ASSUNTO_OUTRO, ASSUNTO_FATOR = -2.0, 0.2
SO_REAL = False                                # busca.origem == "real": desenho e captura de tela não valem
ARTE = False                                   # projeto com `obra` (análise de pintura): pintura não é barrada como desenho
SEM_PESSOAS = False                            # busca.sem_pessoas: rosto na imagem barra (Shorts recorte: o único rosto é o do falante)
_ASSUNTO: tuple[str, str] | None = None        # (assunto, categoria) do vídeo, ex. ("german shepherd", "dog")
_CANDS: dict[int, list[dict]] = {}   # cena -> candidatas já buscadas e com nota da GPU (etapa_midia, antes das cenas)
_YT: dict[int, list[dict]] = {}      # cena -> candidatas do YouTube já buscadas e notadas em lote ([] = buscou e não achou)


def _minis_falhas(cands: list[dict]) -> str:
    """Parte do aviso da cena: miniaturas que não abriram, por banco. Sem isso o aviso dizia que os bancos não acharam nada."""
    por = {}
    for c in cands or []:
        if c.get("mini_erro"):
            por[c.get("provedor") or "?"] = por.get(c.get("provedor") or "?", 0) + 1
    return "" if not por else " (" + ", ".join(f"{n} miniatura(s) de {b} não abriram" for b, n in sorted(por.items())) + ")"


def _juiz_gpu(nota: float, problemas: list[str] | None = None) -> dict:
    enc = "certo" if nota >= NOTA_CERTO else "errado" if nota < NOTA_ERRADO else "generico"
    return {"encaixe": enc, "qualidade": "fraca" if problemas else "ok", "problemas": problemas or [],
            "observado": f"nota GPU {nota:.3f}" + (f"; QC local: {', '.join(problemas)}" if problemas else ""), "por": "gpu"}


# Categorias em que "outro tipo de X" faz sentido (pastor alemão × labrador; Monte St. Helens × outro vulcão).
# shortcut: lista curta em inglês; assunto de categoria fora dela fica sem o filtro (nenhuma candidata barrada por ele)
CATEGORIAS = frozenset("""dog cat horse bird fish shark whale snake spider insect butterfly bee wolf bear lion tiger elephant
monkey dinosaur cow pig chicken duck eagle owl frog turtle dolphin rabbit deer fox car truck ship boat train motorcycle bicycle
tank submarine helicopter rocket volcano mountain river lake island tree flower mushroom planet comet hurricane tornado waterfall
cave glacier bridge castle church temple tower pyramid lighthouse palace cathedral skyscraper stadium sword coin clock camera
robot guitar piano""".split())
FRASE_BUSCA = re.compile(r"\b(?:stock\s+)?(?:footage|photo(?:graph(?:y|s)?|s)?|pictures?|images?|videos?|clips?|b-?roll)\b(?:\s+of\b)?", re.I)
_MES = r"(?:january|february|march|april|may|june|july|august|september|october|november|december)"
DATA_BUSCA = re.compile(rf"\b{_MES}\s+\d{{1,2}}(?:st|nd|rd|th)?,?(?:\s+(?:19|20)\d\d)?\b|\b{_MES}\s+(?:19|20)\d\d\b", re.I)


def limpar_busca(q: str) -> str:
    """A busca só com o que aparece na imagem. A IA mais fraca termina as buscas com o tipo do arquivo ("... footage",
    "... photo") e põe a data do fato ("May 21 2024"): o banco casa palavra por palavra e acha menos, e a nota da placa
    compara a imagem com um texto que fala de arquivo e de calendário (prova da IA econômica, 13/11). Regra em código,
    para a busca não depender de a IA escrever certo."""
    limpa = " ".join(DATA_BUSCA.sub(" ", FRASE_BUSCA.sub(" ", str(q))).split())
    return limpa or str(q).strip()


def _assunto_do_video(cenas: list[dict]) -> tuple[str, str] | None:
    """Assunto e categoria do vídeo sem IA, pelas buscas em inglês da direção: o par de palavras mais repetido ("german
    shepherd") e a palavra mais repetida fora dele ("dog"). O filtro compara cada candidata com "outro tipo da
    categoria", então só liga quando a categoria é um tipo de coisa (CATEGORIAS) e aparece colada no assunto nas
    buscas ("german shepherd dog"). Antes bastava repetir 5 vezes: saíam pares como "small town" × "<país>", "old
    house" × "rural" e "aircraft wing" × "footage", e o filtro barrou por engano 70 candidatas "certo" num vídeo de teste,
    72 e 156 em outros dois. Sem assunto claro o filtro fica desligado."""
    pares, palavras, triplas = Counter(), Counter(), Counter()
    for c in cenas:
        for q in c.get("busca") or []:
            w = re.findall(r"[a-z]{3,}", limpar_busca(q).lower())
            pares.update(zip(w, w[1:]))
            triplas.update(zip(w, w[1:], w[2:]))
            palavras.update(set(w))
    if not pares or pares.most_common(1)[0][1] < 5:
        return None
    par = pares.most_common(1)[0][0]
    cat = [(n, w) for w, n in palavras.items() if w not in par and n >= 5]
    if not cat or max(cat)[1] not in CATEGORIAS or triplas[(*par, max(cat)[1])] < 2:
        return None
    return " ".join(par), max(cat)[1]


NEG_PADRAO = ["a video game screenshot", "a cartoon or animation frame", "a plastic toy figure"]  # fora do tema na prova de 10/11
NEG_MIN = 0.05  # nota mínima do negativo para ele barrar a candidata


def negativos(cena: dict) -> list[str]:
    """Contexto negativo do filtro: o 'evitar' da direção + jogo/desenho/brinquedo (fora quando o vídeo é sobre jogo)."""
    jogo = re.search(r"\b(jogo|game|games|minecraft|playstation|xbox|nintendo)\b", f"{cena.get('titulo', '')} {cena.get('epoca', '')}".lower())
    neg = [n for n in NEG_PADRAO if not (ARTE and "cartoon" in n)]  # no vídeo de arte a pintura não vira "desenho"
    return [str(x) for x in (cena.get("evitar") or [])[:3] if str(x).strip()] + ([] if jogo else neg)


def _item_juiz(cena: dict, ok: list[dict]) -> dict:
    """Entrada do juiz_gpu.py; o contraste de assunto só vai nas cenas cuja busca fala do assunto ou da categoria."""
    it = {"id": cena["n"], "imagens": [x["mini"] for x in ok], "textos": [limpar_busca(q) for q in (cena.get("busca") or [])[:3]] or [cena["descricao"]],
          "negativos": negativos(cena)}
    if cena.get("lugar"):  # cena de lugar: a placa diz também se a imagem é uma vista de lugar (_vista_do_lugar)
        it["textos"] = it["textos"] + [r for _, r in geografia._ROTULOS]
    if any(v := [x.get("video_id") if x.get("provedor") == "youtube" else None for x in ok]):
        it["videos"] = v  # quadros do mesmo vídeo: a placa procura o logo parado num canto (juiz_gpu.logo_parado)
    if _ASSUNTO and any(w in q.lower() for q in cena.get("busca") or [] for w in _ASSUNTO):
        it["assunto"] = [f"a photo of a {_ASSUNTO[0]}", f"a photo of a different kind of {_ASSUNTO[1]}"]
    return it


def _aplicar_extras(ok: list[dict], extras: list[dict]) -> None:
    for x, e in zip(ok, extras):
        x["tipo_img"] = e["tipo"] if e["p_tipo"] >= TIPO_MIN.get(e["tipo"], 1) else "real"
        a = e.get("assunto")
        x["assunto_errado"] = bool(a and a[0] - a[1] < ASSUNTO_OUTRO)
        x["neg"] = e.get("neg")  # comparado com a nota em _lote_gpu: o negativo ganhou = assunto errado
        x["logo_canto"] = bool(e.get("logo"))


FUNDO_VERDE = re.compile(r"green[\s_-]*screen|chroma[\s_-]*key", re.I)  # o próprio título do arquivo diz que é para recortar
_CITAM: dict[int, str] = {}  # cena -> nome da pessoa que a fala cita (campo 'pessoa' da direção); a etapa de mídia preenche


def _plano(t) -> str:
    """Texto sem acento e em minúsculas, para comparar nomes. Só a letra LATINA fora do ASCII some (o "ł", como sempre);
    kanji, kana, cirílico e as outras escritas ficam. Antes sumiam todas: nomes em kanji viravam texto vazio, todo
    lugar em kanji era igual a qualquer outro e todos dividiam a mesma pasta de miniaturas (18/11)."""
    import unicodedata
    return "".join(ch for ch in unicodedata.normalize("NFKD", str(t or "").lower())
                   if ch.isascii() or (ch.isalpha() and not unicodedata.name(ch, "LATIN").startswith("LATIN")))


def _texto_da_fonte(c: dict) -> str:
    """O que a fonte diz da candidata: título, página, autor, nome do arquivo e o "sobre" (categorias e descrição da
    Wikimedia, etiquetas do Pixabay, descrição do vídeo do YouTube)."""
    return _plano(f"{c.get('titulo')} {c.get('pagina')} {c.get('autor')} {c.get('id')} {c.get('sobre')}")


def _fonte_cita(c: dict, nome: str) -> bool:
    """A fonte da candidata traz o sobrenome da pessoa citada?"""
    partes = re.findall(r"[a-z]{4,}", _plano(nome))
    return bool(partes) and partes[-1] in _texto_da_fonte(c)


def _problemas_qc(c: dict) -> list[str]:
    """Problemas graves achados pelo controle de qualidade local (gpu/qc_gpu.py), com os nomes que o escolher() já trata.
    Rosto (c["qc"]["rostos"]) só barra com a opção "sem pessoas" (busca.sem_pessoas)."""
    qc = c.get("qc") or {}
    pr = ["barras pretas"] if qc.get("barras") else []
    if qc.get("texto") == "legenda":
        pr.append("legenda queimada")
    elif qc.get("texto") == "texto":
        pr.append("texto na imagem")
    elif qc.get("texto") == "marca" and not ACEITAR_MARCA:
        pr.append("marca d'agua")
    if c.get("logo_canto") and not ACEITAR_MARCA and "marca d'agua" not in pr:  # logo parado no canto dos quadros do vídeo
        pr.append("marca d'agua")
    if SO_REAL and c.get("tipo_img") == "desenho":
        pr.append("desenho/animação")
    elif c.get("tipo_img") == "tela":  # 13/11: página da internet em inglês, com anúncio, entrou rotulada com o nome de um jornal
        pr.append("captura de tela")
    if FUNDO_VERDE.search(f"{c.get('titulo') or ''} {c.get('pagina') or ''}"):  # 13/11: gráfico de fundo verde sem recorte
        pr.append("fundo verde")
    if c.get("rosto_alheio"):  # cena que cita uma pessoa: rosto cuja fonte não liga o nome à foto (_qc_gpu)
        pr.append("rosto de terceiro")
    if c.get("assunto_errado"):
        pr.append("assunto errado")
    if c.get("nao_vista"):  # checklist da cena de lugar: a placa disse que a imagem não é uma vista (gente, guerra, mapa, loja)
        pr.append(c["nao_vista"])
    if SEM_PESSOAS and qc.get("rostos"):
        pr.append("rosto de pessoa")
    return pr


def _qc_gpu(grupos: list[tuple], p, ent) -> bool:
    """Controle de qualidade visual na GPU (barras, texto queimado, rostos): grava c["qc"] em cada candidata.
    grupos = [(id da cena, [candidatas com miniatura])]. Sem GPU vira aviso: o Claude segue julgando tudo, sem reserva no processador.
    Devolve se a conferência rodou. O rosto só é contado quando o projeto barra pessoas (é a única regra que o usa)."""
    from ..util import ErroGPU, espera_gpu, rodar_gpu
    sai = ent.with_name(ent.stem + "_saida.json")  # nome próprio: cenas em paralelo gravavam todas em qc_gpu_saida.json
    gravar_json(ent, [{"id": i, "imagens": [x["mini"] for x in ok], "rostos": SEM_PESSOAS or i in _CITAM} for i, ok in grupos])
    t0 = time.time()
    try:
        rodar_gpu("qc_gpu.py", ent, sai, timeout=1800, tentativas=3)
    except ErroGPU as e:
        p.aviso("QC_GPU_INDISPONIVEL", str(e)[:200])
        return False
    r = ler_json(sai)
    for i, ok in grupos:
        for x, linha in zip(ok, r["itens"].get(str(i), [])):
            x["qc"] = linha
            # regra do estúdio: foto de rosto só entra para pessoa citada se a fonte ligar o nome à foto. Um
            # prefeito dos EUA entrou com a legenda de outra autoridade local; sem a ligação, vale o lugar ou o motion
            if i in _CITAM and linha.get("rostos") and not _fonte_cita(x, _CITAM[i]):
                x["rosto_alheio"] = True
    todas = [x for _, ok in grupos for x in ok]
    achados: dict[str, int] = {}
    for x in todas:
        for m in _problemas_qc(x):
            achados[m] = achados.get(m, 0) + 1
    p.custo("midia.qc_gpu", {"modelo": r["modelo"], "segundos": round(time.time() - t0, 1), "espera_gpu_s": round(espera_gpu(), 1),
                             "tokens": 0, "imagens": len(todas)})
    log(f"  QC GPU: {len(todas)} candidatas em {time.time() - t0:.0f}s; com problema: {sum(1 for x in todas if _problemas_qc(x))}"
        + (f" ({', '.join(f'{m} {n}' for m, n in achados.items())})" if achados else "")
        + (f"; com rosto: {sum(1 for x in todas if (x.get('qc') or {}).get('rostos'))}" if SEM_PESSOAS else ""))
    return True


def notas_gpu(cenas: list[dict], p, usados: set = frozenset()) -> None:
    """Busca as candidatas de todas as cenas e dá nota a todas de uma vez na GPU (um carregamento do modelo, uma trava)."""
    juntas: dict[int, list[dict]] = {c["n"]: [] for c in cenas}

    def busca(c, k):
        pasta = p.caminho("midia", f"{c['n']:03d}", "x").parent
        t0 = time.time()
        vistos = {(x["provedor"], x["id"]) for x in juntas[c["n"]]}
        cands = [x for x in bancos.buscar(c, p, so=k) if (x["provedor"], x["id"]) not in vistos and geografia._vale_para_o_lugar(x, c)]
        _miniaturas(cands, pasta, len(juntas[c["n"]]))
        p.custo("midia.busca", {"cena": c["n"], "busca": k, "segundos": round(time.time() - t0, 1), "candidatas": len(cands), "tokens": 0})
        return c, [x for x in cands if x.get("mini_ok")], cands

    def certa(c):  # na cena de lugar só conta a candidata do lugar: a busca segue até achar uma
        return any(x.get("nota", 0) >= NOTA_CERTO and not _problemas_qc(x) and geografia._vale_para_o_lugar(x, c)
                   for x in juntas[c["n"]] if x.get("mini_ok"))
    de_lugar = [c for c in cenas if c.get("lugar")]
    if de_lugar:  # o acervo do lugar antes das buscas da cena: quem já sai dele com um "certo" nem busca
        geografia._acervos(de_lugar, juntas, p, usados)
        _lote_gpu([(c, juntas[c["n"]]) for c in de_lugar], p, "_lugar", repartir=True)
    # da busca mais específica para a mais ampla: a ampla só roda na cena que a específica
    # não resolveu ("certo" pela GPU); antes a 1ª busca parava em 6 resultados, bons ou não, e a ampla nunca era tentada
    def servida(c):  # cena de lugar que já tem candidata limpa do lugar: o acervo é a busca dela (fotos e vídeos do lugar)
        return c.get("lugar") and any(x.get("nota", 0) >= NOTA_ERRADO and not _problemas_qc(x) and geografia._vale_para_o_lugar(x, c)
                                      for x in juntas[c["n"]] if x.get("mini_ok"))
    # Medido em 13/11 (2 capítulos de um vídeo de lista de lugares): as buscas por cena das 30 cenas sem "certo"
    # levaram minutos, com a Wikimedia recusando pedidos (429), para trazer 6 candidatas do lugar em 3 cenas. A cena de
    # lugar que o acervo não serviu faz só a busca mais específica dela: as amplas são genéricas, e genérico não entra
    falta = [c for c in cenas if not certa(c) and not servida(c)]
    for k in range(3):
        falta = [c for c in falta if k < len((c.get("busca") or [])[:3]) and not (k and c.get("lugar")) and not c.get("lugar_herdado")]
        if not falta:
            break
        with ThreadPoolExecutor(max_workers=PARALELO_REDE) as ex:  # só rede: de 3 em 3 cenas a busca de um bloco levava ~3 min
            achados = list(ex.map(lambda c: busca(c, k), falta))
        for c, _, cands in achados:
            juntas[c["n"]] += cands
        _lote_gpu([(c, ok) for c, ok, _ in achados], p, f"_b{k}" if k else "")
        falta = [c for c in falta if not certa(c)]
    for n, cands in juntas.items():
        _CANDS[n] = cands
    if not (cfg()["youtube"] and bancos._ligada("youtube")):
        return
    # YouTube em lote: só as cenas que os bancos não resolveram ("certo" pela GPU e sem problema grave), buscadas em paralelo
    # e notadas numa passada só da GPU. Antes era uma busca + 2 cargas de modelo + o Claude por cena (o maior gasto do vídeo).
    falta = [c for c in cenas if not certa(c) and not servida(c) and not c.get("lugar_herdado")]
    for c in cenas:
        if c.get("lugar") and c not in falta:
            _YT[c["n"]] = []  # os vídeos do lugar vieram no acervo: na hora de escolher a cena não busca vídeo de novo

    def yt(c):
        pasta = p.caminho("midia", f"{c['n']:03d}", "x").parent
        t0 = time.time()
        try:
            cands = [x for x in youtube.candidatos(c, pasta, p) if geografia._vale_para_o_lugar(x, c)]
        except Exception as e:
            p.aviso("YOUTUBE_FALHOU", f"cena {c['n']}: {str(e)[:150]}")
            cands = []
        _miniaturas(cands, pasta)
        p.custo("midia.youtube_busca", {"cena": c["n"], "segundos": round(time.time() - t0, 1), "candidatas": len(cands), "tokens": 0})
        return c, cands
    with ThreadPoolExecutor(max_workers=cfg()["max_paralelo_midia"]) as ex:
        ytres = list(ex.map(yt, falta))
    for c, cands in ytres:
        _YT[c["n"]] = cands
    _lote_gpu([(c, [x for x in cands if x.get("mini_ok")]) for c, cands in ytres], p, "_yt")


def _lote_gpu(achados: list[tuple], p, sufixo: str = "", repartir: bool = False) -> None:
    """Nota de relevância e controle de qualidade de várias cenas na GPU. achados = [(cena, candidatas com miniatura)].
    A nota (SigLIP, ~0,01 s por imagem) vem primeiro; o controle (OCR, ~0,5 s por imagem) só olha quem pode ser escolhida:
    nota acima de "errado", as QC_TOPO melhores de cada cena por rodada, até a cena ter QC_LIMPAS sem problema. Quem ficou
    sem conferência sai da escolha (mini_ok = False). Antes o controle olhava todas, e antes da nota (12/11: 5.765
    imagens, 48 min de placa num vídeo de 30 min, para escolher ~170)."""
    achados = [(c, ok) for c, ok in achados if ok]
    if not achados:
        return
    from ..util import ErroGPU, espera_gpu, rodar_gpu
    itens = [_item_juiz(c, ok) for c, ok in achados]
    ent = p.caminho("midia", f"juiz_gpu_entrada{sufixo}.json")
    sai = ent.with_name(f"juiz_gpu_saida{sufixo}.json")
    ent_qc = p.caminho("midia", f"qc_gpu_entrada{sufixo}.json")
    gravar_json(ent, itens)
    t0 = time.time()
    try:
        rodar_gpu("juiz_gpu.py", ent, sai, timeout=1800, tentativas=3)
    except ErroGPU as e:  # sem GPU não há reserva no processador: o Claude julga tudo e o aviso fica visível
        p.aviso("JUIZ_GPU_INDISPONIVEL", str(e)[:200])
        _qc_gpu([(c["n"], ok) for c, ok in achados], p, ent_qc)  # sem nota não há ordem: confere todas, como antes
        return
    r = ler_json(sai)
    notas = r["itens"]
    for c, ok in achados:
        _aplicar_extras(ok, r["extras"].get(str(c["n"]), []))
        for x, linha in zip(ok, notas.get(str(c["n"]), [])):
            vista = 0.0
            if c.get("lugar"):  # as últimas notas são as do checklist do lugar; as primeiras, as das buscas da cena
                (vista, motivo), linha = geografia._vista_do_lugar(linha[-len(geografia._ROTULOS):], bool(geografia._ITENS)), linha[:-len(geografia._ROTULOS)]
                motivo = geografia._eliminada(x, c, motivo)
                x["vista"] = 0.0 if motivo else vista
                if motivo:
                    x["nao_vista"] = motivo
            # parece mais com o que NÃO pode aparecer do que com a busca. O negativo precisa parecer de verdade com a
            # imagem: com as duas notas perto de zero (0,0005 contra 0,0001) era ruído, e 97% das barradas eram assim
            if x.get("neg") is not None and x["neg"] > max(linha) and x["neg"] >= NEG_MIN:
                x["assunto_errado"] = True
            x["nota"] = max(linha) * (ASSUNTO_FATOR if x.get("assunto_errado") else 1)  # outro tipo do assunto: nota despenca
            # Cena de lugar: a foto do lugar que não é o assunto exato da busca, mas é uma vista dele (rua, casas,
            # paisagem), entra na zona de dúvida e a IA confere com a fala. Sem isto as falas sem assunto visual ("há uma
            # regra que proíbe...") ficavam sem nada do lugar: num capítulo, 5 de 8 cenas (13/11)
            if vista and x["nota"] < NOTA_ERRADO and not x.get("assunto_errado") and geografia._vale_para_o_lugar(x, c):
                x["nota"] = NOTA_ERRADO * (1 + vista)
    p.custo("midia.juiz_gpu", {"modelo": r["modelo"], "segundos": round(time.time() - t0, 1), "espera_gpu_s": round(espera_gpu(), 1), "tokens": 0,
                               "imagens": sum(len(i["imagens"]) for i in itens)})
    log(f"  juiz GPU{' (YouTube)' if sufixo == '_yt' else ' (acervo dos lugares)' if repartir else ''}: "
        f"{sum(len(i['imagens']) for i in itens)} candidatas de {len(itens)} cenas em {time.time() - t0:.0f}s")
    if repartir:  # acervo do lugar: cada cena fica só com as dela antes do controle de qualidade
        geografia._repartir(achados)
    filas = {c["n"]: sorted((x for x in ok if x.get("nota", 0) >= NOTA_ERRADO and not x.get("nao_vista")), key=lambda x: -x["nota"])
             for c, ok in achados}
    limpas = dict.fromkeys(filas, 0)
    while any(filas.values()):
        grupos = [(n, fila[:QC_TOPO]) for n, fila in filas.items() if fila]
        if not _qc_gpu(grupos, p, ent_qc):
            return  # controle indisponível: ninguém sai da escolha por falta dele (o aviso já ficou visível)
        for n, vistas in grupos:
            limpas[n] += sum(not _problemas_qc(x) for x in vistas)
            filas[n] = filas[n][QC_TOPO:] if limpas[n] < QC_LIMPAS else []
    for _, ok in achados:
        for x in ok:
            if "qc" not in x:
                x["mini_ok"] = False


def folha(cands: list[dict], indices: list[int], destino) -> None:
    """Folha de contato: as candidatas numeradas pelo i numa imagem só (uma pergunta ao Claude por cena).
    shortcut: PIL na CPU colando até 6 miniaturas de 400 px (custo desprezível); levar para a GPU se virar lote grande."""
    from PIL import ImageDraw, ImageFont
    larg, alt, cols = 400, 225, 3
    linhas = (len(indices) + cols - 1) // cols
    fl = Image.new("RGB", (larg * cols, alt * linhas), (20, 20, 20))
    try:
        fonte = ImageFont.truetype("segoeuib.ttf", 34)
    except OSError:
        fonte = ImageFont.load_default()
    d = ImageDraw.Draw(fl)
    for k, i in enumerate(indices):
        img = Image.open(cands[i]["mini"]).convert("RGB")
        img.thumbnail((larg - 6, alt - 6))
        x, y = (k % cols) * larg, (k // cols) * alt
        fl.paste(img, (x + (larg - img.width) // 2, y + (alt - img.height) // 2))
        d.rectangle((x, y, x + 46, y + 44), fill=(255, 210, 0))
        d.text((x + 10, y + 2), str(i), fill=(0, 0, 0), font=fonte)
    fl.save(destino, quality=85)


JUIZ_LOTE = 4  # folhas por pergunta ao Claude. Cada pergunta custa ~6 mil tokens fixos, com 1 folha ou com 4
S_JUIZ_LOTE = {"type": "object", "required": ["avaliacoes"], "properties": {"avaliacoes": {"type": "array", "items": {
    "type": "object", "properties": {"folha": {"type": "integer"}, **S_JUIZ["properties"]["avaliacoes"]["items"]["properties"]},
    "required": ["folha", *S_JUIZ["properties"]["avaliacoes"]["items"]["required"]]}}}}
CRITERIOS_JUIZ = ("encaixe: 'certo' = mostra o assunto específico da fala; 'generico' = combina com o clima mas não é o assunto; "
                  "'errado' = outro assunto, época/lugar errado ou contradiz a fala.\n"
                  "problemas possíveis: marca d'agua, texto na imagem, captura de tela, rosto de pessoa famosa errada, "
                  "ilustracao quando a fala pede foto real, baixa resolucao, conteudo sensivel, outro país.\n"
                  # casos reais: farmácias brasileiras, placa "FOR SALE", "OPEN HOUSE" e beco asiático num vídeo sobre um país
                  "Vídeo sobre um lugar (veja 'época e lugar'): placa, fachada, letreiro ou documento com texto legível em "
                  "idioma de OUTRO país, ou cenário claramente de outro país, leva o problema 'outro país'. Texto do próprio "
                  "lugar (nome da cidade, estação, comércio local) é bom: não marque como problema.\n"
                  # casos reais: prefeito dos EUA com a legenda de outra autoridade local, bispos como "director nacional",
                  # e um criador do YouTube falando para a câmera em tela cheia
                  "Fala que cita ou reproduz a fala de uma pessoa (nome, cargo, aspas): rosto em primeiro plano de alguém "
                  "que não é comprovadamente essa pessoa = 'errado' com o problema 'rosto de terceiro'; o lugar, o prédio "
                  "ou o objeto sem rosto servem. Apresentador ou criador de vídeo falando para a câmera também é "
                  "'rosto de terceiro'.")
_TRAVA_GABARITO = threading.Lock()


def _gabarito(p, cena: dict, cands: list[dict], indices, lote: bool) -> None:
    """Guarda o que o Claude respondeu ao lado da nota da placa (midia/gabarito_juiz.jsonl): é a prova para calibrar
    NOTA_CERTO e NOTA_ERRADO com vídeos de verdade (ferramentas/calibrar_triagem.py). Só registro: não muda a escolha."""
    linhas = [json.dumps({"cena": cena["n"], "nota": cands[i].get("nota"), "meio": cands[i].get("meio"), "provedor": cands[i].get("provedor"),
                          "encaixe": cands[i]["juiz"]["encaixe"], "qualidade": cands[i]["juiz"]["qualidade"],
                          "problemas": cands[i]["juiz"]["problemas"], "lote": lote}, ensure_ascii=False)
              for i in indices if (cands[i].get("juiz") or {}).get("por") != "gpu" and "juiz" in cands[i]]
    if linhas:
        with _TRAVA_GABARITO, open(p.caminho("midia", "gabarito_juiz.jsonl"), "a", encoding="utf-8") as arq:
            arq.write("\n".join(linhas) + "\n")


def _texto_a_conferir(cena: dict, cands: list[dict], validos: list[int]) -> list[int]:
    """Vídeo com lugar: quando as candidatas que a placa daria como 'certo' têm todas texto na imagem (placa, letreiro),
    quem decide é o juiz por IA, que sabe ler de que país é o texto. Decisão do Diretor (13/11): tirar direto também
    tiraria a placa com o nome da cidade, que é a melhor foto de um vídeo de lugar; aprovar só pela nota deixou passar
    "FOR SALE" e "OPEN HOUSE" num vídeo sobre um país. Com uma candidata 'certo' sem texto, ela já ganha: ninguém vai ao juiz."""
    if not cena.get("epoca"):
        return []
    certos = [i for i in validos if cands[i].get("nota", 0) >= NOTA_CERTO]
    return certos if certos and all(_problemas_qc(cands[i]) == ["texto na imagem"] for i in certos) else []


def _na_duvida(cena: dict, cands: list[dict]) -> list[int]:
    """Candidatas que a nota da placa não decidiu (a mesma regra de julgar). Vazio = a placa resolve a cena sozinha."""
    validos = [i for i, c in enumerate(cands) if c.get("mini_ok")]
    if not validos or not all("nota" in cands[i] for i in validos):
        return []
    top = max(cands[i]["nota"] for i in validos)
    if (top >= NOTA_CERTO and not cena.get("duas_ideias")) or top < NOTA_ERRADO:
        ind = _texto_a_conferir(cena, cands, validos)
        if _lugar(cena) and not cena.get("lugar") and top >= NOTA_CERTO:  # a nota não vê país: as melhores (limpas e não recicladas) vão ao juiz
            limpas = sorted((i for i in validos if cands[i]["nota"] >= NOTA_CERTO and not _problemas_qc(cands[i])
                             and not reciclada(cands[i], _RECICLADOS[0])), key=lambda i: -cands[i]["nota"])
            ind = sorted(set(ind) | set(limpas[:LUGAR_AO_JUIZ]))
        return ind
    return [i for i in validos if cands[i]["nota"] >= NOTA_ERRADO and not _problemas_qc(cands[i]) and geografia._vale_para_o_lugar(cands[i], cena)
            and not geografia._pela_placa(cands[i], cena)]


def _juiz_em_lote(cenas: list[dict], p) -> None:
    """Triagem em cascata (12/11): a placa já resolveu as cenas fáceis; as que ficaram na dúvida vão ao Claude JUIZ_LOTE
    folhas por pergunta, em vez de uma pergunta por folha (lista de lugares: 273 perguntas, 2,16 milhões de tokens, quase
    tudo o custo fixo de cada pergunta). O juiz, as imagens e os critérios são os mesmos. Pergunta que falha ou folha
    sem resposta: julgar() pergunta a cena sozinha, como antes."""
    folhas = []
    for k, c in enumerate(cenas):
        viz = {"fala_antes": (cenas[k - 1].get("fala") or "")[:200] if k else "",
               "fala_depois": (cenas[k + 1].get("fala") or "")[:200] if k + 1 < len(cenas) else ""}
        for nome, lista in (("folha.jpg", _CANDS.get(c["n"])), ("folha_video.jpg", _YT.get(c["n"]))):
            ind = _na_duvida(c, lista or [])
            if ind:
                folhas.append(({**c, **viz}, lista, ind, p.caminho("midia", f"{c['n']:03d}", nome)))
    grupos = [g for g in (folhas[i:i + JUIZ_LOTE] for i in range(0, len(folhas), JUIZ_LOTE)) if len(g) > 1]

    def um(k_grupo):
        k, grupo = k_grupo
        guias = ["juiz"] + (["trecho"] if any(lista[i]["provedor"] == "youtube" for _, lista, ind, _ in grupo for i in ind) else [])
        regras = {g: regras_guia(g) for g in guias}
        extra = "".join(f"\n\nCritérios do guia ({'imagens' if g == 'juiz' else 'quadros de vídeo'}):\n{t}" for g, t in regras.items() if t)
        if extra:
            extra += ("\n(Tradução para este esquema: 'parcial' = 'generico'; avisos, logotipo e take fraco vão em 'problemas'; "
                      "não existe campo 'melhor', 'quadro' ou 'take': avalie cada i.)")
        for g, t in regras.items():
            if t:
                _registrar_guia(p, g)
        partes = []
        for n, (cena, lista, ind, arq) in enumerate(grupo, 1):
            folha(lista, ind, arq)
            partes.append(f"FOLHA {n} (a {n}ª imagem anexada)\nFala: \"{cena['fala']}\"\nIntenção do diretor: {cena['descricao']}\n"
                          f"Vídeo: {cena.get('titulo', '')} — época e lugar: {cena.get('epoca') or 'não informado'}\n"
                          + "\n".join(f"- i={i}: {lista[i]['meio']}, {lista[i]['provedor']}" for i in ind) + "\n"
                          + geografia._sentido_do_lugar(cena) + SENTIDO_JUIZ.format(evitar=", ".join(negativos(cena)), antes=cena["fala_antes"], depois=cena["fala_depois"]))
        try:
            r = perguntar(
                f"Você é o conferente visual de um editor de vídeo. Há {len(grupo)} folhas anexadas, uma por fala, na ordem "
                "abaixo; em cada folha as candidatas têm o número i no canto amarelo. Avalie cada candidata SÓ contra a fala "
                "da folha dela, sem comparar folhas, e responda uma avaliação por candidata com o número da folha e o i.\n\n"
                + "\n".join(partes) +
                "\nElementos de outra época ou lugar (prédios modernos, carros, roupas atuais numa história antiga) = 'errado'.\n"
                + CRITERIOS_JUIZ + extra + "\nO julgamento visual não aprova licença: só diga o que a imagem mostra.",
                S_JUIZ_LOTE, imagens=[arq for *_, arq in grupo], projeto=p, etapa=f"midia.juiz_lote{k}", timeout=600)
        except ErroLLM:
            return  # julgar() pergunta estas cenas uma a uma (e é lá que a falta do juiz vira aviso)
        for a in r["avaliacoes"]:
            if 1 <= a["folha"] <= len(grupo) and a["i"] in grupo[a["folha"] - 1][2]:
                grupo[a["folha"] - 1][1][a["i"]]["juiz"] = {**{x: v for x, v in a.items() if x != "folha"}, "lote": True}
        for cena, lista, ind, _ in grupo:
            _gabarito(p, cena, lista, ind, True)
    if grupos:
        log(f"  juiz em lote: {sum(len(g) for g in grupos)} folha(s) em dúvida em {len(grupos)} pergunta(s)")
        with ThreadPoolExecutor(max_workers=cfg()["max_paralelo_midia"]) as ex:
            list(ex.map(um, enumerate(grupos)))


def julgar(cena: dict, cands: list[dict], pasta, p, pendentes: bool = False, reciclados: bool = False) -> list[dict]:
    """pendentes=True: a escolha caiu no vazio e sobraram candidatas que só a nota da placa aprovou (_falta_o_juiz); a
    IA julga as melhores delas agora, numa pergunta. reciclados=True: as pendentes que um vídeo recente já mostrou."""
    _miniaturas(cands, pasta)
    validos = [i for i, c in enumerate(cands) if c.get("mini_ok")]
    if not validos:
        return []
    gpu_ligada = cfg()["juiz_visual"] and cfg().get("juiz_gpu", True)
    fora = [cands[i] for i in validos if "nota" not in cands[i] and "qc" not in cands[i]]
    if fora and gpu_ligada:  # candidatas fora do lote da GPU (YouTube pedido na hora, reserva): mesma nota e mesmo controle
        _lote_gpu([(cena, fora)], p, f"_c{cena['n']}")
        validos = [i for i in validos if cands[i].get("mini_ok")]
        if not validos:
            return []
    barradas = {i: _problemas_qc(cands[i]) for i in validos if _problemas_qc(cands[i])}  # o QC local barra: não vão à folha do Claude
    if barradas:
        motivos = sorted({m for v in barradas.values() for m in v})
        log(f"  cena {cena['n']:03d}: QC local barrou {len(barradas)} de {len(validos)} candidatas ({', '.join(motivos)})")
    if not cfg()["juiz_visual"]:
        for i in validos:
            cands[i]["juiz"] = {"encaixe": "generico", "qualidade": "ok", "problemas": barradas.get(i, []), "observado": "juiz desligado"}
        return [cands[i] for i in validos]
    if all("nota" in cands[i] for i in validos):  # a GPU já deu nota: o Claude só vê o que ficou na dúvida
        for i in validos:
            j = cands[i].get("juiz")
            if not j or (j.get("por") == "gpu" and not j.get("sem_juiz")):  # o que a IA já julgou (em lote ou na cena) fica
                cands[i]["juiz"] = _juiz_gpu(cands[i]["nota"], barradas.get(i))
        top = max(cands[i]["nota"] for i in validos)
        duas = cena.get("duas_ideias")  # frase com 2 ideias: a nota da GPU não vê o sentido (o velociraptor de 10/11 passou assim)
        if pendentes:
            claude = sorted((i for i in validos if i not in barradas and _falta_o_juiz(cands[i], cena) and geografia._vale_para_o_lugar(cands[i], cena)
                             and reciclada(cands[i], _RECICLADOS[0]) == reciclados), key=lambda i: -cands[i]["nota"])[:QC_TOPO]
            if not claude:
                return [cands[i] for i in validos]
        elif (top >= NOTA_CERTO and not duas) or top < NOTA_ERRADO:
            claude = [i for i in _na_duvida(cena, cands) if cands[i]["juiz"].get("por") == "gpu"]
            if not claude:  # a placa resolveu a cena (ou o juiz em lote já leu as que precisavam da IA)
                return [cands[i] for i in validos]
        else:
            validos = [i for i in validos if cands[i]["nota"] >= NOTA_ERRADO]
            claude = [i for i in validos if i not in barradas and geografia._vale_para_o_lugar(cands[i], cena) and not geografia._pela_placa(cands[i], cena)]
        if not claude or all(cands[i]["juiz"].get("por") != "gpu" for i in claude):
            return [cands[i] for i in validos]
    else:  # sem nota de relevância a barrada não tem o que comparar: fica de fora
        validos = claude = [i for i in validos if i not in barradas]
        if not validos:
            return []
    lista = "\n".join(f"- i={i}: {cands[i]['meio']}, {cands[i]['provedor']}" for i in claude)
    guias = ["juiz"] + (["trecho"] if any(cands[i]["provedor"] == "youtube" for i in claude) else [])
    regras = {g: regras_guia(g) for g in guias}
    extra = "".join(f"\n\nCritérios do guia ({'imagens' if g == 'juiz' else 'quadros de vídeo'}):\n{t}" for g, t in regras.items() if t)
    if extra:  # o guia veio de outro esquema de resposta: traduz os nomes para o deste juiz
        extra += ("\n(Tradução para este esquema: 'parcial' = 'generico'; avisos, logotipo e take fraco vão em 'problemas'; "
                  "não existe campo 'melhor', 'quadro' ou 'take': avalie cada i.)")
    for g, t in regras.items():
        if t:
            _registrar_guia(p, g)
        elif not any(a["codigo"] == "GUIA_AUSENTE" and f"'{g}'" in a["mensagem"] for a in (getattr(p, "m", None) or {}).get("avisos", [])):  # 1 aviso, não 1 por cena
            p.aviso("GUIA_AUSENTE", f"guia do juiz '{g}' não encontrado: {GUIAS_JUIZ[g]}")
    folha(cands, claude, pasta / "folha.jpg")
    try:
        r = perguntar(
            "Você é o conferente visual de um editor de vídeo. A imagem é uma folha com as candidatas, cada uma com o "
            f"número i no canto amarelo. Avalie se cada uma serve para ilustrar ESTA fala:\n\"{cena['fala']}\"\nIntenção do diretor: {cena['descricao']}\n"
            f"Vídeo: {cena.get('titulo', '')} — época e lugar: {cena.get('epoca') or 'não informado'}\n\n{lista}\n\n"
            "Elementos de outra época ou lugar (prédios modernos, carros, roupas atuais numa história antiga) = 'errado'.\n"
            + geografia._sentido_do_lugar(cena) + SENTIDO_JUIZ.format(evitar=", ".join(negativos(cena)), antes=cena.get("fala_antes", ""), depois=cena.get("fala_depois", "")) +
            CRITERIOS_JUIZ + extra +
            "\nO julgamento visual não aprova licença: só diga o que a imagem mostra.",
            S_JUIZ, imagens=[pasta / "folha.jpg"], projeto=p, etapa=f"midia.juiz{cena['n']}", timeout=300)
    except ErroLLM as e:
        from ..llm import motivo
        gpu = [cands[i] for i in validos if (cands[i].get("juiz") or {}).get("por") == "gpu" and i not in barradas]
        for c in gpu:
            c["juiz"]["sem_juiz"] = True  # sem a IA, a nota da placa é a reserva (o aviso abaixo fica visível)
        p.aviso("JUIZ_INDISPONIVEL", f"cena {cena['n']} ({_tempo(cena)}): {motivo(e)} e a imagem ficou sem a conferência da IA"
                + (", só com a nota da placa de vídeo" if gpu else "") + ". Confira esta cena antes de publicar.")
        return gpu  # reserva: a nota do SigLIP na placa (sem ela, a cena segue para o próximo gerador)
    for a in r["avaliacoes"]:
        if a["i"] in claude:
            cands[a["i"]]["juiz"] = a
    _gabarito(p, cena, cands, claude, False)
    return [cands[i] for i in validos if "juiz" in cands[i]]


def _tempo(cena: dict) -> str:
    s = int(cena.get("ini") or 0)
    return f"aos {s // 60}:{s % 60:02d}"


ACEITAR_MARCA = False
SENTIDO_JUIZ = ("Contexto: antes \"{antes}\"; depois \"{depois}\".\n"
                "Leia a fala INTEIRA: se ela liga duas coisas (X é Y, X virou Y, X contra Y), a imagem precisa mostrar as duas; "
                "só uma delas = 'errado'. Jogo, desenho animado ou brinquedo quando o assunto não é isso = 'errado'. "
                "Não pode aparecer: {evitar}.\n")


GRAVES = frozenset({"marca d'agua", "texto na imagem", "captura de tela", "desenho/animação", "assunto errado", "rosto de pessoa famosa errada",
                    "conteudo sensivel", "barras pretas", "legenda queimada", "rosto de pessoa", "fundo verde",
                    "rosto de terceiro"})  # barras, legenda, rosto de pessoa e fundo verde vêm só do controle local


_RECICLADOS: list = [set(), set()]  # (mídia, prompts) dos últimos vídeos; a etapa de mídia carrega (usados.recentes)


def ja_usados(pasta: Path) -> set:
    """Mídia que os blocos anteriores do mesmo vídeo já mostraram (12/11: a mesma foto do sismógrafo saiu nos blocos 2
    e 3 do longo de teste, porque cada bloco escolhia sem ver o outro). Fora dos blocos: nada."""
    if pasta.parent.name != "blocos":
        return set()
    vistos = set()
    for irmao in sorted(x for x in pasta.parent.iterdir() if x.is_dir() and x.name < pasta.name):
        for m in ler_json(irmao / "midia" / "midia.json", []) or []:
            f = m.get("fonte") or {}
            if f.get("id"):
                vistos.add((f.get("provedor"), f["id"]))
    return vistos


def _ja_no_video(ficaram: list[tuple], usados: set, pasta=None) -> None:
    """Retomada (ficaram = [(cena, resultado guardado)]): o material das cenas que ficaram entra em `usados` e nas
    imagens vistas ANTES de as refeitas escolherem. Na prova de 17/11, 48 cenas foram refeitas e duas pegaram a foto da
    vizinha que tinha ficado (242 e 243, coladas; 457 e 462): a que ficou só entrava em `usados` quando a vez dela
    chegava na fila, depois de a refeita já ter escolhido."""
    for cena, r in ficaram:
        f = r.get("fonte") or {}
        if f.get("id"):
            usados.add((f.get("provedor"), f["id"]))
        if r.get("dhash") is not None:
            _VISTOS[cena["n"]] = (cena.get("ini", 0), r["dhash"])
        if pasta and f.get("id") and r.get("meio") == "foto" and r.get("arquivo") and r.get("do_lugar") in ("lugar", "regiao"):
            reuso._mostrada(cena, {**f, "meio": "foto", "juiz": r.get("juiz"), "dhash": r.get("dhash")}, Path(pasta) / r["arquivo"])


DIRECAO_REFEITA = 0.5  # mais que esta fração das cenas com mídia chegou com o texto da direção diferente: a direção foi refeita


def _marca_da_fala(c: dict) -> str:
    return sha(repr((c.get("fala"), c.get("tipo"), c.get("material"))))


def _ficam(cenas: list[dict], anterior: dict[int, dict]) -> set[int]:
    """As cenas que ficam com a mídia que já têm mesmo com a direção reescrita: a mesma fala, o mesmo tipo e o mesmo
    material. Prova de 18/11: trocar a opção da busca refez a direção, as 260 cenas voltaram com outro texto e a mídia
    refez as 180 de material real, não só as 66 tiradas da lista; 111 cenas aprovadas mudaram, algumas para pior.
    Só vale quando a direção INTEIRA foi refeita (DIRECAO_REFEITA): a cena editada à mão na tela continua refazendo a
    mídia dela, como sempre. Quem quer mídia nova numa cena tira a cena da lista (ou usa "corrigir só esta cena")."""
    com = [c for c in cenas if c["n"] in anterior and not c.get("revisor_visual")]  # a marcada pelo revisor refaz sempre
    outras = [c for c in com if anterior[c["n"]].get("assinatura") != sha(repr(c))]
    if len(outras) <= DIRECAO_REFEITA * len(com):
        return set()
    return {c["n"] for c in outras if anterior[c["n"]].get("fala_sha") == _marca_da_fala(c)}


def sem_sentido(j: dict) -> bool:
    """O material não serve para a frase: o juiz disse "errado", ou disse "genérico" mas com qualidade fraca ou 3 problemas
    ou mais (12/11: gravura de outra cidade para a fala de um barão e tênis atuais numa história de
    1817 entraram como "genérico"). Sem material que sirva, a cena segue para a imagem gerada ou a palavra-chave."""
    pr = j.get("problemas") or []
    fraca = j.get("qualidade") == "fraca" and bool(problemas_do_juiz(j))  # "fraca" só com um motivo que a IA enxerga de verdade
    return (j["encaixe"] == "errado" or (j["encaixe"] == "generico" and (fraca or len(pr) >= 3))
            or any(m in str(x).lower() for x in pr for m in ("outro pa", "rosto de terceiro")))  # 13/11


# O que o código decide e a IA não: o tamanho real. O juiz vê a miniatura (ou o quadro de 480p do YouTube) e os bancos já
# barram por regra o que é pequeno (Wikimedia 800 px, Openverse 1200, Pexels e Pixabay 1920; o trecho do YouTube baixa em
# até 1080p). Na prova da IA econômica (12/11) o Haiku chamou de "fraca" 23 de 72 candidatas (o Claude, 6 de 42): 5 sem
# problema nenhum e várias só por "baixa resolução" na miniatura.
_SO_O_CODIGO = ("resolu", " px", "pixelad", "miniatura pequena")


def problemas_do_juiz(j: dict) -> list:
    """Os problemas do veredito que valem para a "qualidade fraca": sem os que só o código mede."""
    return [x for x in j.get("problemas") or [] if not any(m in str(x).lower() for m in _SO_O_CODIGO)]


LUGAR_AO_JUIZ = 2  # em cena que depende do lugar, as melhores candidatas pela nota vão ao juiz por IA mesmo com nota alta


def _lugar(cena: dict) -> bool:
    """A cena depende do lugar do vídeo (rua, fachada, comércio, gente, paisagem de um país ou cidade): a direção põe
    'foreign country signs' no 'evitar' dela, e o plano que veio sem 'evitar' herda o do vídeo."""
    return any("foreign country" in str(x).lower() for x in cena.get("evitar") or [])


def _falta_o_juiz(c: dict, cena: dict) -> bool:
    """A nota da placa sozinha não basta para esta candidata entrar no vídeo. Conferência de um vídeo de teste: 162
    das 253 mídias reais foram aprovadas só pela nota, que mede se a imagem parece com a busca em inglês e não enxerga
    país nem pessoa. Entraram um prefeito dos EUA como autoridade de outro país, jornais de outros países, uma placa em
    francês, uma rua da Ásia. Três casos em que a IA precisa ver antes:
    - nota na zona de dúvida ("genérico" pela nota): só ia ao juiz se a cena não tivesse nenhum "certo"; quando o
      "certo" caía (já usado, reciclado, download), a de dúvida entrava sem ninguém julgar (17 mídias no vídeo);
    - problema grave do controle local (texto, legenda, marca): o "barrou" só tirava a candidata da folha do juiz, e
      ela continuava valendo pela nota (15 mídias);
    - cena que depende do lugar: a nota alta não diz de que país é a foto. Na cena de lugar (campo 'lugar') quem diz
      é a fonte: só entra a candidata que a fonte liga ao lugar, e a "certa" pela nota não precisa da IA.
    Juiz por IA fora do ar: vale a nota da placa, com o aviso JUIZ_INDISPONIVEL (reserva de sempre)."""
    j = c["juiz"]
    if j.get("por") != "gpu" or j.get("sem_juiz") or j.get("quadro"):
        return False
    if j["encaixe"] != "errado" and not j.get("problemas") and geografia._pela_placa(c, cena):
        return False  # 17/11: na cena de lugar a fonte diz de onde é e o checklist da placa diz que é uma vista dele
    return j["encaixe"] != "certo" or bool(j.get("problemas")) or (_lugar(cena) and not cena.get("lugar")) or bool(c.get("comercial"))


PLANOS_POR_VIDEO = 4  # planos (trecho ou quadro) de um mesmo vídeo do YouTube no vídeo inteiro. Num vídeo de teste, 18 saíram do
# mesmo vídeo de origem, alguns com o mesmo trecho 3 vezes (estudo dos bancos). Antes o teto só valia no
# modo transformado. Os blocos anteriores contam (ja_usados traz o que eles mostraram).


def _origem_youtube(c: dict) -> str | None:
    return str(c["id"]).split("@")[0] if c.get("provedor") == "youtube" else None


def _video_cheio(c: dict, usados: set) -> bool:
    """O vídeo de origem desta candidata já deu PLANOS_POR_VIDEO planos ao vídeo?"""
    o = _origem_youtube(c)
    return bool(o) and sum(1 for u in usados if len(u) == 2 and u[0] == "youtube" and str(u[1]).split("@")[0] == o) >= PLANOS_POR_VIDEO


def escolher(avaliados: list[dict], cena: dict, usados: set, reciclados: bool = False) -> dict | None:
    """Ordem explícita: encaixe (repetida desce um nível) → sem problemas graves → não repetido → qualidade → meio.
    reciclados=True: só o material que um vídeo recente já mostrou (último recurso antes do motion, _ja_usada)."""
    graves = set(GRAVES)
    if ACEITAR_MARCA:  # o projeto aceita marca d'água (a licença continua sendo conferida à parte)
        graves.discard("marca d'agua")
    from ..producao.qualidade import recusado
    recusa = set(cena.get("recusados") or []) | reuso._RECUSADOS | reuso._licoes(cena)  # botão "corrigir só esta cena" da revisão e as trocas à mão
    aptos = [c for c in avaliados if not sem_sentido(c["juiz"]) and not _falta_o_juiz(c, cena) and recusado(c["provedor"], c["id"]) not in recusa
             and reciclada(c, _RECICLADOS[0]) == reciclados  # nada reciclado: mídia que um dos últimos vídeos já usou não volta
             and not (SO_REAL and any(m in pr.lower() for pr in c["juiz"]["problemas"] for m in ("desenho/anim", "ilustracao", "captura de tela")))  # só real: sem alternativa real vira motion
             and not (bancos.EXIGIR_LICENCA and (not c.get("licenca") or ("fair use" in str(c.get("licenca")).lower() and not youtube.modo_fair_use())))
             and not (c["provedor"] == "youtube" and youtube.transformado(c)
                      and youtube.restante_s(usados, c.get("video_id"), c.get("duracao_video")) < 1)
             and not _video_cheio(c, usados) and not etiquetas.gerada_por_ia(c)  # "ai generated" na etiqueta do banco não é material real
             and c.get("video_id") not in etapa._VIDEOS_COM_MARCA]  # o trecho de outra cena mostrou marca ou legenda neste vídeo
    if cena.get("lugar"):  # genérico ou de outro lugar é falha, não "genérico aceitável"; e o que o vídeo já mostrou não volta
        aptos = [c for c in aptos if geografia._vale_para_o_lugar(c, cena) and (c["provedor"], c["id"]) not in usados]
    elif geografia.solta(cena):  # cena sem lugar do canal de tema: sem isto a foto vinda direto do banco não passava por filtro de país nenhum
        aptos = [c for c in aptos if geografia._vale_para_o_lugar(c, cena)]
    quer_video = bool(cena.get("preferir_video", True))
    from ..producao.ritmo import TETO_PLANO_S
    longa = float(cena.get("dur") or 0) > TETO_PLANO_S["imagem_real"] + 0.5  # plano pensado para vídeo: foto parada cansa

    def chave(c):
        j = c["juiz"]
        tem_grave = any(any(g in pr.lower() for g in graves) for pr in j["problemas"])
        usado = (c["provedor"], c["id"]) in usados  # a mesma foto "certa" em 8 cenas cansa mais que uma "genérica" nova
        # foto num plano longo desce um nível, como a repetida (12/11: foto de 11,8 s num plano pensado para vídeo)
        # cena de lugar (ordem de prioridade): o do lugar antes do da região; em cada um, primeiro o meio que o plano
        # pede. A filmagem não passa na frente em toda cena: a fatia dela fica no topo da faixa do canal (ajustar_fatias)
        do_lugar = ((geografia._nivel_do_lugar(c, cena) or 0), (c["meio"] == "video") != quer_video) if cena.get("lugar") else (0, False)
        # por último: só desempata fotos iguais em todo o resto (antes do meio, a pequena perdia para um vídeo que o plano não pediu)
        pequena = c["meio"] == "foto" and (c.get("lado") or etapa.PEQUENA_PX) < etapa.PEQUENA_PX
        return (*do_lugar, RANK_ENCAIXE[j["encaixe"]] + usado + (longa and c["meio"] != "video"), tem_grave, parecida(c.get("dhash"), cena), usado,
                RANK_QUALIDADE[j["qualidade"]], (c["meio"] == "video") != quer_video, pequena)

    aptos.sort(key=chave)
    return aptos[0] if aptos else None


# no fim de propósito: eles importam este arquivo; em cima seria importação circular
from . import geografia, reuso, etapa  # noqa: E402
