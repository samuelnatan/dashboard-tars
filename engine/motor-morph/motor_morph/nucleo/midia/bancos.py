# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Bancos de mídia: o ritmo de pedidos de cada banco e a busca em cada um (Wikimedia, Openverse, Pexels, Pixabay, NASA,
Internet Archive), com o disjuntor que tira da vez o banco que caiu."""
from __future__ import annotations

import re
import threading
import time
import urllib.parse
from itertools import zip_longest
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturoAtrasado
import requests
from ..config import cfg
from ..util import RAIZ, gravar_json, ler_json, log, sha


# ---------------- busca ----------------

# ---- ritmo por banco ----
# A Wikimedia bloqueou um vídeo de teste por excesso de pedidos nossos (erro 429, 58 planos caíram em mapa ou
# motion). A regra dela (Robot policy e Wikimedia APIs/Rate limits): busca, 1 pedido por vez e 10 por
# minuto para quem não se identifica (200 com um contato no cabeçalho); imagens, 2 por vez; no 429 ou no 503, esperar o
# tempo do Retry-After (sem ele, 5 s ou mais).
class BancoBloqueado(RuntimeError):
    """O banco mandou esperar mais do que a cena pode: ela segue sem ele e volta a buscar quando o bloqueio passar."""


def _retry_after(valor, padrao: float) -> float:
    """Segundos de espera pedidos pelo banco: o cabeçalho Retry-After vem em segundos ou como data."""
    try:
        s = float(valor)
    except (TypeError, ValueError):
        try:
            from email.utils import parsedate_to_datetime
            s = parsedate_to_datetime(str(valor)).timestamp() - time.time()
        except (TypeError, ValueError):
            s = padrao
    return min(3600.0, max(1.0, s))


class Ritmo:
    """Ritmo de um banco: `juntos` pedidos ao mesmo tempo e `intervalo_s` entre o começo de um e o do seguinte. O 429
    (ou 503) fecha a porta para TODOS os pedidos do banco até a hora do Retry-After; sem o cabeçalho, 5 s que dobram a
    cada recusa seguida."""
    ESPERA_MAX_S = 90.0  # quem pode esperar, espera até isto; acima, o banco conta como bloqueado

    def __init__(self, juntos: int, intervalo_s: float = 0.0):
        self.vagas, self.intervalo_s = threading.BoundedSemaphore(juntos), intervalo_s
        self.trava, self.proximo, self.fechado_ate = threading.Lock(), 0.0, 0.0
        self.recusas = self.bloqueios = self.pulados = 0

    def falta(self) -> float:
        """Segundos até a porta abrir (0 = aberta)."""
        return max(0.0, self.fechado_ate - time.time())

    def _vez(self) -> float:
        with self.trava:
            agora = time.time()
            falta = max(self.fechado_ate, self.proximo) - agora
            if falta <= 0:
                self.proximo = agora + self.intervalo_s
            return falta

    def pedir(self, fazer, esperar: bool = True):
        """fazer() devolve a resposta do banco (requests). Sem `esperar`, quem não cabe agora volta com None, sem pedir."""
        if not self.vagas.acquire(blocking=esperar):
            self.pulados += 1
            return None
        try:
            while (falta := self._vez()) > 0:
                if not esperar:
                    self.pulados += 1
                    return None
                if falta > self.ESPERA_MAX_S:
                    raise BancoBloqueado(f"mandou esperar {falta:.0f} s (excesso de pedidos)")
                time.sleep(min(falta, 5.0))  # em fatias: outro pedido pode fechar a porta de novo
            r = fazer()
            if r.status_code in (429, 503):
                self.recusou(r.headers.get("Retry-After"))
            else:
                self.recusas = 0
            return r
        finally:
            self.vagas.release()

    def recusou(self, retry_after) -> None:
        with self.trava:
            self.recusas += 1
            self.bloqueios += 1
            self.fechado_ate = max(self.fechado_ate, time.time() + _retry_after(retry_after, min(300.0, 5.0 * 2 ** (self.recusas - 1))))


WIKI_BUSCA_S, WIKI_BUSCA_COM_CONTATO_S = 6.0, 0.3  # 10 buscas por minuto sem identificação; 200 com contato no cabeçalho
_RITMO_WIKI = {"busca": Ritmo(1, WIKI_BUSCA_S), "imagem": Ritmo(2)}
WIKI_CACHE, WIKI_CACHE_S = RAIZ / "cache" / "wikimedia", 30 * 86400  # a mesma busca (o mesmo lugar) vale por 30 dias, entre vídeos
_MINIS: dict[str, str] = {}  # miniatura já baixada nesta mídia: endereço -> arquivo (o acervo e a 2ª chance não pedem de novo)
_SEGUNDA = [False]           # 2ª chance em andamento: a busca por cena espera a vez na Wikimedia em vez de pular


PAGINA_DO_PROJETO = "https://origem.invalid/"  # quem pede, quando o dono não pôs o contato dele


def _ua_wiki() -> dict:
    """Com 'wikimedia_contato' no config.json (e-mail ou página, escolha do dono do MOTOR MORPH) o pedido vai com o contato
    dele e a busca sobe de 10 para 200 por minuto. Sem ele vai a página pública do projeto: sem identificação nenhuma a
    Wikimedia recusou as 30 imagens do acervo de um vídeo de teste (10/12)."""
    contato = str(cfg().get("wikimedia_contato") or "").strip()
    return {"User-Agent": f"MOTOR_MORPH/2.0 ({contato or PAGINA_DO_PROJETO})"}


# Endereços que vêm da TELA (escolha manual, juiz sob demanda): só https, só do domínio do banco escolhido e só para
# IP público. O banco não muda o DNS dele a nosso favor, então o domínio fixo fecha também a troca de IP entre conferir e
# conectar (auditoria 14/11). A busca automática não passa por aqui: os endereços dela vêm da API do próprio banco.
DOMINIOS_BANCO = {"pixabay": ("pixabay.com",), "pexels": ("pexels.com",), "wikimedia": ("wikimedia.org",),
                  "nasa": ("nasa.gov",), "archive": ("archive.org",), "youtube": ("ytimg.com",)}
LIMITE_MANUAL = 1500 << 20  # 1,5 GB: maior que qualquer vídeo de banco, menor que encher o disco


def url_do_banco(url: str, provedor: str) -> bool:
    import ipaddress
    import socket
    u = urllib.parse.urlparse(str(url or ""))
    host = (u.hostname or "").lower().rstrip(".")
    if u.scheme != "https" or not any(host == d or host.endswith("." + d) for d in DOMINIOS_BANCO.get(provedor, ())):
        return False
    try:
        ips = {a[4][0] for a in socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)}
    except OSError:
        return False
    return bool(ips) and all(ipaddress.ip_address(ip.split("%")[0]).is_global for ip in ips)


def baixar_da_tela(url: str, provedor: str, destino, limite: int = LIMITE_MANUAL) -> None:
    """Download de um endereço que veio da tela, pelo download seguro (rede_segura): em cada salto confere https, o
    domínio do banco e se todos os IPs são públicos, e conecta no IP conferido. Corta no limite."""
    from .rede_segura import baixar
    # Wikimedia: o mesmo cabeçalho identificado das buscas (18/11: com o comum, 429 no 3.º arquivo trocado pela tela)
    baixar(url, destino, lambda h: any(h == d or h.endswith("." + d) for d in DOMINIOS_BANCO.get(provedor, ())), limite,
           _ua_wiki() if provedor == "wikimedia" else julgamento.UA)


def ler_com_prazo(r, prazo: float, teto: int, destino=None) -> bytes:
    """O corpo de uma resposta em stream com relógio total e teto de bytes (auditoria 11/12: o timeout do requests vale
    por leitura; um servidor que pinga bytes segurava a cena sem fim). Estourou: erro, e a cena segue com outro material.
    Com `destino` (arquivo aberto), grava nele em vez de devolver."""
    fim, total, partes = time.monotonic() + prazo, 0, []
    for b in r.iter_content(1 << 16):
        total += len(b)
        if total > teto:
            raise RuntimeError(f"arquivo do banco acima de {teto >> 20} MB")
        if time.monotonic() > fim:
            raise RuntimeError(f"o banco ficou lento demais (passou de {prazo:.0f} s)")
        if destino is None:
            partes.append(b)
        else:
            destino.write(b)
    return b"".join(partes)


IMAGEM_TETO = 80 << 20  # foto de banco (a da Wikimedia pode vir no tamanho original)


def _get_imagem(url: str, cab: dict, prazo: int):
    """GET de uma imagem com prazo total (2x o prazo de leitura) e teto de tamanho; a resposta volta com o corpo lido."""
    r = requests.get(url, headers=cab, timeout=prazo, stream=True)
    try:
        # shortcut: o corpo vai no atributo interno do requests (estável há anos); trocar se a biblioteca mudar
        r._content = ler_com_prazo(r, 2 * prazo, IMAGEM_TETO) if r.ok else b""
    finally:
        try:
            r.close()  # a conexão volta ao pool mesmo no prazo estourado
        except Exception:  # noqa: BLE001  resposta sem conexão aberta (já lida)
            pass
    return r


def pedir_imagem(url: str, prazo: int):
    """A imagem de um banco, no ritmo dele. Wikimedia: 2 por vez e, na recusa, uma nova tentativa depois do Retry-After."""
    if "wikimedia.org" not in url:
        r = _get_imagem(url, julgamento.UA, prazo)
        if r.status_code == 429:  # o banco recusou a rajada: espera um pouco e pede de novo, uma vez
            time.sleep(3)
            r = _get_imagem(url, julgamento.UA, prazo)
        return r
    pedir = lambda: _RITMO_WIKI["imagem"].pedir(lambda: _get_imagem(url, _ua_wiki(), prazo))  # noqa: E731
    r = pedir()
    return pedir() if r.status_code in (429, 503) else r


def _wiki_consulta(params: dict, chave: str, esperar: bool = True, guardada: bool = True) -> dict | None:
    """Um pedido à API da Wikimedia Commons, uma por vez e no ritmo dela; a resposta fica guardada por 30 dias (o mesmo
    lugar em outro vídeo não pede de novo). `esperar=False`: sem vaga agora, devolve None sem pedir. `guardada=False`
    (o teste de conexão da tela de configuração): pergunta ao banco mesmo com a resposta guardada."""
    arq = WIKI_CACHE / f"{sha(chave)}.json"
    if guardada and arq.exists() and time.time() - arq.stat().st_mtime < WIKI_CACHE_S:
        return ler_json(arq)
    dados = None
    for tent in range(3):
        r = _RITMO_WIKI["busca"].pedir(lambda: requests.get("https://commons.wikimedia.org/w/api.php", headers=_ua_wiki(), timeout=30,
                                                            params={**params, "format": "json", "maxlag": 5}), esperar)
        if r is None:
            return None  # não coube no ritmo: a cena segue com os outros bancos e, se cair na reserva, volta a buscar aqui
        if r.ok and r.headers.get("content-type", "").startswith("application/json") and "error" not in (dados := r.json()):
            break
        dados = None  # 429 e 503 (a porta já fechou pelo Retry-After), outro 5xx ou servidor atrasado (maxlag: 200 com "error")
        if tent < 2 and r.status_code not in (429, 503):
            time.sleep(3 * (tent + 1))
    if dados is None:  # antes devolvia vazio calado, depois de segurar a fila de todas as cenas por 18 s
        raise RuntimeError(f"Wikimedia não respondeu à busca (HTTP {r.status_code}, 3 tentativas)")
    gravar_json(arq, dados)
    return dados


WIKI_FOTOS = ("image/jpeg", "image/png")
WIKI_VIDEO_MIN = 960  # vídeo da Wikimedia mais estreito que isso estoura na tela 1080p (o único do lugar tem 384 px)
# na busca pela coordenada e pela categoria (estudo dos bancos, 14/11): capa de livro, brasão, bandeira, logo e foto de
# espécie ("Cypella herbertii 595872456.jpg", do iNaturalist) estão no lugar, mas não mostram o lugar
WIKI_NAO_E_VISTA = re.compile(r"\b(logo|logotipo|escudo|coat of arms|bandera|flag|portada|book cover|cover of|kit|firma|signature)\b"
                              r"|^File:[A-Z][a-z]+ [a-z]+ (\(\d+\)|\d{5,})\.", re.I)


def _wiki_itens(dados: dict, perto: str | None = None, pais: str | None = None) -> list[dict]:
    """As fotos (e, pela coordenada e pela categoria, os vídeos) de uma resposta da Commons, já com licença e crédito.
    `perto`: o lugar de onde vieram pela coordenada ou pela categoria exata dele (_wiki_do_lugar): ficam marcadas, na
    ordem da resposta (a da coordenada vem da mais perto para a mais longe), e sem o que não é vista do lugar."""
    out = []
    for pg in sorted((dados.get("query", {}).get("pages", {}) or {}).values(), key=lambda pg: pg.get("index", 0)):
        ii = (pg.get("videoinfo") or pg.get("imageinfo") or [{}])[0]
        meta, mime = ii.get("extmetadata", {}), ii.get("mime")
        lic = meta.get("LicenseShortName", {}).get("value", "")
        if pg.get("ns", 6) != 6 or not lic or (perto and WIKI_NAO_E_VISTA.search(str(pg.get("title") or ""))):
            continue
        cod = str((pg.get("coordinates") or [{}])[0].get("country") or "").lower()
        if pais and cod and cod != pais:  # o raio de 3 km cruza a fronteira: o farol de um lado virou foto do outro (14/11)
            continue
        co = (pg.get("coordinates") or [{}])[0]
        item = {"provedor": "wikimedia", "id": str(pg["pageid"]), "pagina": ii.get("descriptionurl"),
                **({"coord": [co["lat"], co["lon"]]} if "lat" in co and "lon" in co else {}), **({"pais_coord": cod} if cod else {}),
                "autor": _sem_html(meta.get("Artist", {}).get("value", "")), "licenca": lic,
                "categorias": [str(c.get("title") or "").split(":", 1)[-1] for c in pg.get("categories") or []],
                "sobre": " ".join([str(pg.get("title") or ""), *(str(c.get("title") or "") for c in pg.get("categories") or []),
                                   _sem_html(meta.get("ImageDescription", {}).get("value", ""))])[:600], **({"perto": perto} if perto else {})}
        # miniatura de 960 px (tamanho padrão de lá) para a nota e o controle: a de 1920 pesa 3,5 vezes mais e a
        # Wikimedia recusa rajadas (13/11: de 36 fotos de uma região só 9 baixaram); a de 1920 fica para a escolhida
        mini = str(ii.get("thumburl") or "").replace("/1920px-", "/960px-") or None
        if mime in WIKI_FOTOS and ii.get("width", 0) >= 800:
            lado = max(ii.get("thumbwidth") or ii.get("width") or 0, ii.get("thumbheight") or ii.get("height") or 0)  # o arquivo baixado é a miniatura grande
            out.append({**item, "meio": "foto", "miniatura": mini, "arquivo_url": ii.get("thumburl") or ii["url"], **({"lado": lado} if lado else {})})
        elif perto and (str(mime).startswith("video/") or mime == "application/ogg"):
            # a versão VP9 que a própria Wikimedia converte (o original .ogv não cabe num .mp4 sem recodificar)
            vp9 = max((d for d in ii.get("derivatives") or [] if "vp9" in str(d.get("type"))), key=lambda d: d.get("width") or 0, default=None)
            dur = float(ii.get("duration") or 0)
            if vp9 and (vp9.get("width") or 0) >= WIKI_VIDEO_MIN and mini and dur >= 3:
                out.append({**item, "meio": "video", "video_id": item["id"], "instante": dur / 2, "duracao_video": dur,
                            "miniatura": mini, "arquivo_url": vp9["src"]})
    return out


def _wikimedia(q: str, n=4, esperar: bool = True, guardada: bool = True) -> list[dict]:
    """Busca de fotos na Wikimedia pelo texto. `esperar=False` (busca por cena): sem vaga agora, devolve vazio sem pedir."""
    dados = _wiki_consulta(dict(action="query", generator="search", gsrsearch=f"{q} filetype:bitmap", gsrnamespace=6, gsrlimit=n,
                                prop="imageinfo|categories|coordinates", cllimit="max", clshow="!hidden",  # as categorias dizem de onde é a foto
                                coprop="country", colimit="max",  # e a coordenada, o país dela (_de_outro_pais)
                                iiprop="url|extmetadata|size|mime", iiurlwidth=1920), f"{q}|{n}", esperar, guardada)
    # só o país da coordenada: a distância ao lugar (LONGE_KM) fica para a busca pela coordenada, porque lago, costa e
    # departamento passam de 25 km do ponto deles
    return [{k: v for k, v in x.items() if k != "coord"} for x in _wiki_itens(dados)] if dados else []


WIKI_RAIO_M = 3000  # pela coordenada: no centro de uma cidade, 21 arquivos num raio de 3 km, ~15 vistas da cidade e 0 homônimo
WIKI_SUBCATS = 10   # subcategorias do lugar que viram UMA busca ("<Praça>, <Cidade>", "Churches in <Cidade>"...)
# subcategoria que não mostra o lugar: gente, coisa com o nome dele ("Things named after <Lugar>"), bandeira, mapa, som
# 15/11: também evento e guerra (uma conferência da Wikimedia num povoado, uma batalha de 1914),
# que mostram gente num salão ou um campo de batalha, não a cidade; "1900s in X" (foto antiga do lugar) continua
WIKI_SUBCAT_FORA = re.compile(r"named after|people|sportspeople|politicians|flags|coats of arms|logos|maps|audio|sounds"
                              r"|wikimedia|conferenc|konferencj|congress|kongres|meetings?\b|battle|bitwa|\bwars?\b|wojn|^\d{4}\s*[-–]", re.I)
_VIDEOINFO = dict(prop="videoinfo|categories|coordinates", cllimit="max", clshow="!hidden", viprop="url|extmetadata|size|mime|derivatives",
                  viurlwidth=1920, coprop="country", colimit="max")  # videoinfo = imageinfo + as versões convertidas; o país de cada foto


def _categoria_commons(qid: str | None) -> str | None:
    """A categoria exata do lugar na Commons (propriedade P373 do Wikidata): "<Cidade>, <País>", nunca "<Cidade> Department"
    nem um sobrenome igual. Guardada 30 dias junto das buscas da Wikimedia; sem resposta, None (fica a coordenada)."""
    if not qid:
        return None
    arq = WIKI_CACHE / f"{sha('p373|' + qid)}.json"
    if arq.exists() and time.time() - arq.stat().st_mtime < WIKI_CACHE_S:
        _CATEGORIAS[qid] = (ler_json(arq) or {}).get("categoria")
        return _CATEGORIAS[qid]
    try:
        r = requests.get("https://www.wikidata.org/w/api.php", headers=_ua_wiki(), timeout=30,
                         params={"action": "wbgetclaims", "entity": qid, "property": "P373", "format": "json"})
        r.raise_for_status()
        cat = ((r.json().get("claims", {}).get("P373") or [{}])[0].get("mainsnak", {}).get("datavalue", {}) or {}).get("value")
    except (requests.RequestException, ValueError) as e:
        log(f"  Wikidata: a categoria de {qid} não veio ({type(e).__name__}); fica a busca pela coordenada")
        return None
    gravar_json(arq, {"categoria": cat})
    _CATEGORIAS[qid] = cat
    return cat


_CATEGORIAS: dict[str, str | None] = {}  # Wikidata do lugar -> a categoria exata dele na Commons (_categoria_do_lugar)


def _consulta_geo(nome: str, cena: dict) -> str:
    pais = geografia._pais(cena)
    if " " in nome.strip() and not geografia._palavras(nome):  # em kanji vem "maior menor"; o geocodificador quer "menor, maior"
        nome = ", ".join(reversed(nome.split()))
    return f"{nome}, {pais}" if pais and julgamento._plano(pais) not in julgamento._plano(nome) else nome


def _wiki_do_lugar(nome: str, cena: dict) -> list[dict]:
    """O que a Wikimedia tem do lugar EXATO (estudo dos bancos, 14/11), antes da busca por texto: (1) os arquivos num
    raio de 3 km da coordenada dele, do mais perto ao mais longe; (2) os da categoria exata dele, pelo Wikidata; (3) os
    das subcategorias, que viram UMA busca (as praças, igrejas, prédios e fotos antigas, nomeados pela própria
    Wikimedia). Resolve o homônimo (lugar de outro país, sobrenome) e acha a foto sem o país no nome. Vídeos
    entram também. Até 3 pedidos à Commons por lugar, guardados 30 dias."""
    pt = geografia._ponto(nome, cena)
    if not pt:
        return []
    listas = [_wiki_itens(_wiki_consulta(dict(action="query", generator="geosearch", ggscoord=f"{pt['lat']}|{pt['lon']}",
                                              ggsradius=WIKI_RAIO_M, ggsnamespace=6, ggslimit=50, **_VIDEOINFO),
                                         f"geo2|{pt['lat']:.4f}|{pt['lon']:.4f}|{WIKI_RAIO_M}") or {}, nome, pt.get("pais"))]
    cat = _categoria_commons(pt.get("wikidata"))
    if cat:
        d = _wiki_consulta(dict(action="query", generator="categorymembers", gcmtitle=f"Category:{cat}", gcmtype="file|subcat",
                                gcmlimit=50, **_VIDEOINFO), f"cat2|{cat}") or {}
        listas.append(_wiki_itens(d, nome, pt.get("pais")))
        subs = [s for pg in (d.get("query", {}).get("pages", {}) or {}).values()
                if pg.get("ns") == 14 and not WIKI_SUBCAT_FORA.search(s := str(pg.get("title") or "").split(":", 1)[-1])][:WIKI_SUBCATS]
        if subs:  # "incategory:A|B|C" = arquivo de qualquer uma delas, num pedido só
            listas.append(_wiki_itens(_wiki_consulta(dict(action="query", generator="search", gsrsearch="incategory:" + "|".join(
                s.replace(" ", "_") for s in subs), gsrnamespace=6, gsrlimit=50, **_VIDEOINFO), f"subcats2|{cat}|{'|'.join(subs)}") or {}, nome, pt.get("pais")))
    # alternando as três (a mais perto, a da categoria, a da subcategoria...) e no máximo ACERVO_FOTOS: as miniaturas
    # baixadas não passam das de antes (a Wikimedia recusa rajadas de imagem; 14/11, lista de lugares: 35 de 67 não baixaram)
    unicos = {x["id"]: x for trio in zip_longest(*listas) for x in trio if x and x["id"]}
    return list(unicos.values())[:geografia.ACERVO_FOTOS]


_FILA_OPENVERSE = threading.Lock()
_OPENVERSE = {"ultimo": 0.0, "fora": False, "falhas": 0}  # fora = até quando fica de fora (hora do relógio); False = ligado
OPENVERSE_FORA_S = 600  # serviço caído ou limite do minuto: volta depois de 10 min (antes ficava fora o vídeo inteiro;
# num vídeo de lista de lugares caiu aos 29 min)


def _ov_fora() -> bool:
    return bool(_OPENVERSE["fora"]) and time.time() < float(_OPENVERSE["fora"])


def _ov_desligar() -> None:
    _OPENVERSE.update(fora=time.time() + OPENVERSE_FORA_S, falhas=0)
OPENVERSE_FALHAS = 2  # erros seguidos do servidor (5xx) ou sem resposta que desligam o banco no resto do vídeo
OPENVERSE_INTERVALO_S = 3.2  # sem chave o Openverse aceita 20 pedidos por minuto e 200 por dia (medido em 12/11)
# Com chave e o e-mail da conta confirmado (modelo "standard"): 100 por minuto e 10.000 por dia (código-fonte oficial do
# Openverse, api/conf/settings/rest_framework.py, lido em 14/11). Chave sem o e-mail confirmado segue o ritmo sem chave
OPENVERSE_INTERVALO_CHAVE_S = 0.7
_OV_TOKEN = {"valor": None, "vence": 0.0, "confirmada": False}


def _openverse_token() -> str | None:
    """Token do Openverse (openverse_id e openverse_segredo no config.json): pedido uma vez e renovado 2 min antes de
    vencer (vale 12 h). Sem a chave, ou se o pedido falhar, a busca segue sem token, como antes."""
    c = cfg()
    if not (c.get("openverse_id") and c.get("openverse_segredo")):
        return None
    if _OV_TOKEN["valor"] and time.time() < _OV_TOKEN["vence"]:
        return _OV_TOKEN["valor"]
    try:
        r = requests.post("https://api.openverse.org/v1/auth_tokens/token/", headers=julgamento.UA, timeout=15, data={
            "grant_type": "client_credentials", "client_id": c["openverse_id"], "client_secret": c["openverse_segredo"]})
        r.raise_for_status()
        d = r.json()
        _OV_TOKEN.update(valor=d["access_token"], vence=time.time() + float(d.get("expires_in") or 3600) - 120)
        lim = requests.get("https://api.openverse.org/v1/rate_limit/", headers={**julgamento.UA, "Authorization": f"Bearer {d['access_token']}"}, timeout=15)
        _OV_TOKEN["confirmada"] = bool(lim.ok and lim.json().get("verified"))
    except (requests.RequestException, ValueError, KeyError) as e:
        log(f"  Openverse: o token não veio ({type(e).__name__}); a busca segue sem chave")
        _OV_TOKEN.update(valor=None, vence=time.time() + 300)  # não pede de novo a cada busca
        return None
    return _OV_TOKEN["valor"]
OPENVERSE_LICENCAS = "cc0,pdm,by,by-sa"  # só o que permite uso comercial (NC e ND ficam de fora)


def _openverse(q: str, n=4) -> list[dict]:
    """Openverse (api.openverse.org, sem chave): fotos com licença Creative Commons de uso comercial, de vários acervos
    (Flickr, museus, Commons). O limite sem chave é curto, por isso só entra na busca mais ampla, que só roda nas cenas
    que os outros bancos não resolveram (buscar). A licença, o autor e a página de origem vêm em cada item."""
    if _ov_fora():
        return []
    with _FILA_OPENVERSE:
        token = _openverse_token()
        intervalo = OPENVERSE_INTERVALO_CHAVE_S if token and _OV_TOKEN["confirmada"] else OPENVERSE_INTERVALO_S
        time.sleep(max(0.0, _OPENVERSE["ultimo"] + intervalo - time.time()))
        if _ov_fora():  # desligou enquanto este pedido esperava a vez
            return []
        try:
            r = requests.get("https://api.openverse.org/v1/images/", timeout=8, headers={**julgamento.UA, **({"Authorization": f"Bearer {token}"} if token else {})}, params={
                "q": q, "license": OPENVERSE_LICENCAS, "page_size": n, "aspect_ratio": "tall" if RETRATO else "wide", "size": "large"})
        except requests.RequestException:
            r = None
        _OPENVERSE["ultimo"] = time.time()
        if r is None or r.status_code >= 500:  # serviço fora do ar: 2 seguidas e o vídeo segue sem ele (13/11: 79 buscas com 504)
            _OPENVERSE["falhas"] += 1
            if _OPENVERSE["falhas"] >= OPENVERSE_FALHAS:
                _ov_desligar()
                log(f"  Openverse fora do ar ({'sem resposta' if r is None else f'HTTP {r.status_code}'}, "
                    f"{OPENVERSE_FALHAS} vezes seguidas); a busca segue nos outros bancos e ele volta em {OPENVERSE_FORA_S // 60} min")
            return []
        _OPENVERSE["falhas"] = 0
    if r.status_code == 401 and token:  # token recusado: a próxima busca pede outro
        _OV_TOKEN.update(valor=None, vence=0.0)
        return []
    if r.status_code in (401, 403, 429):  # limite de pedidos: fica de fora 10 min e tenta de novo, sem aviso por cena
        _ov_desligar()
        log(f"  Openverse no limite (HTTP {r.status_code}); a busca segue nos outros bancos e ele volta em {OPENVERSE_FORA_S // 60} min")
        return []
    r.raise_for_status()
    out = []
    for x in r.json().get("results") or []:
        if x.get("mature") or int(x.get("width") or 0) < 1200 or x.get("filetype") not in (None, "jpg", "jpeg", "png"):
            continue
        lic = f"CC {str(x.get('license', '')).upper()} {x.get('license_version') or ''}".strip()
        out.append({"provedor": "openverse", "meio": "foto", "id": x["id"], "miniatura": x.get("thumbnail") or x["url"],
                    "arquivo_url": x["url"], "pagina": x.get("foreign_landing_url"), "autor": x.get("creator") or x.get("source") or "",
                    "licenca": f"{lic} ({x.get('license_url')})" if x.get("license_url") else lic, "titulo": x.get("title"),
                    "lado": max(int(x.get("width") or 0), int(x.get("height") or 0)),
                    "sobre": " ".join(str(g.get("name") or "") for g in x.get("tags") or [])[:300]})
    return out


def _sem_html(s: str) -> str:
    import re
    return re.sub(r"<[^>]+>", "", s).strip()[:120]


RETRATO = False  # projeto em pé (9:16, Shorts): bancos e gerador pedem material vertical


def _pexels(q: str, video: bool, n=4, orient: str | None = None) -> list[dict]:
    orient = orient or ("portrait" if RETRATO else "landscape")
    chave = cfg()["pexels_chave"]
    if not chave:
        return []
    url = "https://api.pexels.com/videos/search" if video else "https://api.pexels.com/v1/search"
    r = requests.get(url, headers={"Authorization": chave, **julgamento.UA}, timeout=30,
                     params={"query": q, "per_page": n, "orientation": orient})
    r.raise_for_status()
    out = []
    if video:
        for v in r.json().get("videos", []):
            arqs = sorted([f for f in v["video_files"] if f.get("width") and f["width"] <= 1920 and f.get("file_type") == "video/mp4"],
                          key=lambda f: -f["width"])
            if arqs:
                out.append({"provedor": "pexels", "meio": "video", "id": str(v["id"]), "miniatura": v["image"],
                            "arquivo_url": arqs[0]["link"], "pagina": v["url"], "autor": v["user"]["name"],
                            "licenca": "Pexels License", "duracao": v.get("duration")})
    else:
        for f in r.json().get("photos", []):
            out.append({"provedor": "pexels", "meio": "foto", "id": str(f["id"]), "miniatura": f["src"]["medium"],
                        "arquivo_url": f["src"]["large2x"], "pagina": f["url"], "autor": f["photographer"],
                        "licenca": "Pexels License"})
    return out


def _pixabay(q: str, video: bool, n=4, orient: str | None = None) -> list[dict]:
    orient = orient or ("portrait" if RETRATO else "landscape")
    chave = cfg()["pixabay_chave"]
    if not chave:
        return []
    url = "https://pixabay.com/api/videos/" if video else "https://pixabay.com/api/"
    params = {"key": chave, "q": q, "per_page": max(3, n), "safesearch": "true"}
    if not video:
        params.update(image_type="photo", orientation="vertical" if orient == "portrait" else "horizontal")
    r = requests.get(url, params=params, headers=julgamento.UA, timeout=30)
    r.raise_for_status()
    out = []
    for h in r.json().get("hits", [])[:n]:
        if video:
            vs = h["videos"]
            # menor versão que ainda tem 1920 de largura (4K só pesa: o vídeo sai em 1080p)
            opcoes = [v for v in (vs.get(k) or {} for k in ("medium", "large", "small")) if v.get("url")]
            boas = [v for v in opcoes if max(v.get("width", 0), v.get("height", 0)) >= 1920]
            f = min(boas, key=lambda v: v["width"]) if boas else max(opcoes, key=lambda v: v.get("width", 0))
            out.append({"provedor": "pixabay", "meio": "video", "id": str(h["id"]),
                        "miniatura": f.get("thumbnail") or vs.get("tiny", {}).get("thumbnail"),
                        "arquivo_url": f["url"], "pagina": h["pageURL"], "autor": h["user"],
                        "licenca": "Pixabay Content License", "duracao": h.get("duration"), "sobre": h.get("tags")})
        else:
            out.append({"provedor": "pixabay", "meio": "foto", "id": str(h["id"]), "miniatura": h["webformatURL"],
                        "arquivo_url": h.get("largeImageURL") or h["webformatURL"], "pagina": h["pageURL"],
                        "autor": h["user"], "licenca": "Pixabay Content License", "sobre": h.get("tags"),
                        "lado": 1280})  # a API sem acesso completo entrega no máximo 1280 px: sempre abaixo de PEQUENA_PX
    return out


def _unsplash(q: str, n=4, orient: str | None = None) -> list[dict]:
    """Unsplash (fotos; chave unsplash_chave). Licença Unsplash: uso comercial livre, crédito ao autor de cortesia.
    shortcut: não avisa o download_location da API (pedido para a cota de produção); ligar se pedirmos a cota maior."""
    chave = cfg().get("unsplash_chave")
    if not chave:
        return []
    r = requests.get("https://api.unsplash.com/search/photos", headers={"Authorization": f"Client-ID {chave}", **julgamento.UA}, timeout=30,
                     params={"query": q, "per_page": n, "orientation": "portrait" if (orient or ("portrait" if RETRATO else "landscape")) == "portrait" else "landscape"})
    r.raise_for_status()
    return [{"provedor": "unsplash", "meio": "foto", "id": str(f["id"]), "miniatura": f["urls"]["small"],
             "arquivo_url": f["urls"]["regular"].replace("w=1080", "w=1920"), "pagina": f["links"]["html"],
             "autor": (f.get("user") or {}).get("name"), "licenca": "Unsplash License",
             "sobre": f.get("description") or f.get("alt_description")} for f in r.json().get("results", [])[:n]]


def _licenca_europeana(url: str) -> str:
    """Endereço de direitos da Europeana em texto que a entrega entende (crédito do autor quando a licença pede)."""
    u = url.lower()
    if "publicdomain/zero" in u:
        return f"CC0 ({url})"
    if "publicdomain/mark" in u:
        return f"Public Domain Mark ({url})"
    m = re.search(r"licenses/([a-z-]+)/([\d.]+)", u)
    return f"CC {m.group(1).upper()} {m.group(2)} ({url})" if m else url


def _europeana(q: str, n=4) -> list[dict]:
    """Europeana (acervo de museus e arquivos da Europa; chave europeana_chave). Só fotos com reuso comercial
    (reusability=open: CC0, domínio público, CC BY e BY-SA)."""
    chave = cfg().get("europeana_chave")
    if not chave:
        return []
    r = requests.get("https://api.europeana.eu/record/v2/search.json", headers=julgamento.UA, timeout=30,
                     params={"wskey": chave, "query": q, "rows": n, "media": "true", "reusability": "open", "qf": "TYPE:IMAGE"})
    r.raise_for_status()
    out = []
    for it in r.json().get("items", [])[:n]:
        arq, mini = (it.get("edmIsShownBy") or [None])[0], (it.get("edmPreview") or [None])[0]
        if not (arq and mini):
            continue
        out.append({"provedor": "europeana", "meio": "foto", "id": str(it["id"]), "miniatura": mini, "arquivo_url": arq,
                    "pagina": it.get("guid"), "autor": ((it.get("dcCreator") or it.get("dataProvider") or [None])[0]),
                    "licenca": _licenca_europeana((it.get("rights") or [""])[0]), "titulo": (it.get("title") or [None])[0]})
    return out


ESPACO = re.compile(r"\b(nasa|space|spacecraft|shuttle|rocket|launch|satellite|orbit|astronaut|planet|moon|lunar|mars|jupiter|saturn|venus|"
                    r"mercury|galaxy|nebula|comet|asteroid|meteor|telescope|eclipse|aurora|solar|cosmos|universe|stars?|iss)\b", re.I)


def _nasa(q: str, video: bool, n=4) -> list[dict]:
    """Acervo da NASA (sem chave). Material da NASA costuma ser domínio público, mas logos e terceiros pedem conferência.
    Só entra em busca de assunto de espaço: fora dele o acervo devolve fotos dos centros da NASA, e a nota da placa
    aprovou uma para "two film directors monitor set" num vídeo sobre um país.
    shortcut: lista de palavras em inglês; ampliar se um vídeo de ciência da Terra sentir falta do acervo."""
    if not ESPACO.search(q):
        return []
    r = requests.get("https://images-api.nasa.gov/search", headers=julgamento.UA, timeout=30,
                     params={"q": q, "media_type": "video" if video else "image", "page_size": n})
    r.raise_for_status()
    out = []
    for it in r.json().get("collection", {}).get("items", [])[:n]:
        d = (it.get("data") or [{}])[0]
        nid = d.get("nasa_id")
        mini = next((l["href"] for l in it.get("links") or [] if l.get("render") == "image"), None)
        if not nid or not mini:
            continue
        base = f"https://images-assets.nasa.gov/{'video' if video else 'image'}/{nid}/{nid}"
        out.append({"provedor": "nasa", "meio": "video" if video else "foto", "id": nid, "miniatura": mini,
                    "arquivo_url": base + ("~medium.mp4" if video else "~large.jpg"), "pagina": f"https://images.nasa.gov/details/{nid}",
                    "autor": d.get("photographer") or d.get("center") or "NASA", "titulo": d.get("title"),
                    "licenca": "NASA (uso livre em geral; conferir logos e terceiros na página)"})
    return out


ARCHIVE_LICENCAS = ("*publicdomain*", r"*\/by\/*")  # domínio público, CC0 e CC BY: uso comercial (NC/ND ficam de fora)
ARCHIVE_MIN_LARG = {"video": 960, "foto": 1200}  # filme antigo de 640 px estoura na tela 1080p: fica de fora
_FILA_ARCHIVE = threading.Semaphore(2)  # o archive.org é lento e limita rajadas
_POOL_ARCHIVE = ThreadPoolExecutor(max_workers=2, thread_name_prefix="archive")  # corre ao lado dos outros bancos


def _archive(q: str, video: bool, n=3, momentos=4) -> list[dict]:
    """Internet Archive (archive.org, sem chave): fotos e filmes com licença de uso comercial. Do filme, cada miniatura
    que o próprio acervo guarda (uma a cada ~30 s, com o segundo no nome) vira uma candidata com o seu instante:
    o juiz escolhe o momento e a mídia baixa só o trecho dele."""
    docs = []
    with _FILA_ARCHIVE:
        for lic in ARCHIVE_LICENCAS:  # um OR de curingas derruba a busca do acervo: uma consulta por licença
            r = requests.get("https://archive.org/advancedsearch.php", headers=julgamento.UA, timeout=30, params={
                "q": f"({q}) AND mediatype:{'movies' if video else 'image'} AND licenseurl:{lic}",
                "fl[]": ["identifier", "title", "licenseurl", "creator"], "rows": n, "output": "json"})
            r.raise_for_status()
            docs += (r.json().get("response") or {}).get("docs") or []
            if len(docs) >= n:  # domínio público bastou: poupa a 2ª consulta (~1,5 s)
                break
    out = []
    for d in docs[:n]:
        ident = d["identifier"]
        with _FILA_ARCHIVE:
            m = requests.get(f"https://archive.org/metadata/{ident}", headers=julgamento.UA, timeout=30)
        if not m.ok:
            continue
        fs = m.json().get("files") or []
        base = {"provedor": "archive", "pagina": f"https://archive.org/details/{ident}", "titulo": d.get("title"),
                "autor": ", ".join(d["creator"]) if isinstance(d.get("creator"), list) else d.get("creator") or "Internet Archive",
                "licenca": d.get("licenseurl")}
        url = lambda nome: f"https://archive.org/download/{ident}/{requests.utils.quote(nome)}"  # noqa: E731
        if not video:
            for x in fs:
                if x.get("format") in ("JPEG", "PNG") and int(x.get("width") or 0) >= ARCHIVE_MIN_LARG["foto"]:
                    out.append({**base, "meio": "foto", "id": f"{ident}/{x['name']}", "miniatura": url(x["name"]), "arquivo_url": url(x["name"])})
                    break
            continue
        mp4 = max((x for x in fs if x.get("format") in ("h.264", "h.264 IA", "MPEG4") and x["name"].endswith(".mp4")),
                  key=lambda x: int(x.get("width") or 0), default=None)
        if not mp4 or int(mp4.get("width") or 0) < ARCHIVE_MIN_LARG["video"]:
            continue
        thumbs = sorted((int(mm.group(1)), x["name"]) for x in fs
                        if x.get("format") == "Thumbnail" and (mm := re.search(r"_(\d{6})\.jpg$", x["name"])))
        thumbs = [t for t in thumbs if t[0] > 1] or thumbs  # o 1º quadro costuma ser cartela de título
        for t, nome in thumbs[::max(1, len(thumbs) // momentos)][:momentos]:
            out.append({**base, "meio": "video", "id": f"{ident}@{t}", "video_id": ident, "instante": float(t),
                        "duracao_video": float(mp4.get("length") or 0) or None, "miniatura": url(nome), "arquivo_url": url(mp4["name"]),
                        "pagina": f"{base['pagina']}?start={t}"})
    return out


def baixar_trecho_url(url: str, ini: float, dur: float, destino) -> None:
    """Só o trecho usado, por cópia (sem recodificar): o ffmpeg pede ao servidor só os bytes dele e começa no quadro-chave."""
    from ..util import ffmpeg_exe
    import subprocess
    ua = (_ua_wiki() if "wikimedia.org" in url else julgamento.UA)["User-Agent"]  # a Wikimedia recusa pedido sem identificação
    subprocess.run([ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-user_agent", ua, "-ss", f"{ini:.2f}", "-i", url, "-t", f"{dur:.2f}",
                    "-map", "0:v:0", "-c", "copy", "-an", str(destino)], check=True, capture_output=True, timeout=300)


# fontes que o projeto deixou ligadas (Cenas › Critérios de busca); None = todas
FONTES: set | None = None
EXIGIR_LICENCA = False


def _ligada(nome: str) -> bool:
    return FONTES is None or nome in FONTES


_BANCOS: dict[tuple, dict] = {}  # disjuntor por banco: (nome, posição na busca) -> {"falhas": seguidas, "fora_ate": relógio}
_TRAVA_BANCOS = threading.Lock()
BANCO_FALHAS, BANCO_PAUSA_S = 2, 300
LIMITE_PAUSA_S = 3600  # limite por hora da chave (Unsplash: 50 pedidos por hora): 1 h de fora, não 5 min (auditoria 11/12)
COM_CHAVE = frozenset({"pexels", "pixabay", "unsplash", "europeana"})  # o 403 deles é a chave (limite ou recusada)
QUEDAS: dict[str, int] = {}  # bancos que caíram nesta mídia (sem o limite da chave): a 2ª chance busca neles de novo


def banco_fora(chave: tuple) -> bool:
    return time.time() < _BANCOS.get(chave, {}).get("fora_ate", 0.0)


def _banco_falhou(chave: tuple, e: Exception, p) -> None:
    """Banco que falha: UM aviso por queda (na 1ª falha) e, com 2 falhas seguidas, ele fica de fora por 5 min. Antes
    cada busca insistia no banco fora do ar (prazo de 30 s por chamada: 50 a 150 min perdidos num vídeo de 400 planos)
    e gravava um aviso por chamada (até 2.400). Só o Openverse tinha desligamento (13/11)."""
    resp = getattr(e, "response", None)
    cod = getattr(resp, "status_code", None)
    limite = (cod == 429 and chave[0] not in ("wikimedia", "openverse")) or (cod == 403 and chave[0] in COM_CHAVE)
    ra = str((getattr(resp, "headers", None) or {}).get("Retry-After") or "") if limite else ""
    pausa = (min(LIMITE_PAUSA_S, max(60, int(ra))) if ra.isdigit() else LIMITE_PAUSA_S) if limite else BANCO_PAUSA_S
    with _TRAVA_BANCOS:
        est = _BANCOS.setdefault(chave, {"falhas": 0, "fora_ate": 0.0, "avisado": False})
        est["falhas"] += 1
        avisar, pausar = not est["avisado"], est["falhas"] >= BANCO_FALHAS or limite
        est["avisado"] = True
        if pausar:
            # o limite por hora vale também nos próximos blocos; a chave recusada (403) não: ela pode ter sido trocada
            est.update(falhas=0, fora_ate=time.time() + pausa, limite=cod == 429)
            if not limite:
                QUEDAS[chave[0]] = QUEDAS.get(chave[0], 0) + 1
    if avisar:
        p.aviso("BANCO_INDISPONIVEL", (f"{chave[0]}: limite de pedidos da chave atingido (ou a chave foi recusada, HTTP {cod}): "
                f"fica de fora por ~{pausa // 60} min; se repetir, confira a chave em Conexões e APIs" if chave[0] in COM_CHAVE
                else f"{chave[0]}: limite de pedidos atingido (HTTP {cod}): fica de fora por ~{pausa // 60} min") if limite
                else f"{chave[0]}: {type(e).__name__}: {str(e)[:120]}")
    if pausar:
        log(f"  banco {chave[0]} {'no limite da chave' if limite else f'falhou {BANCO_FALHAS} vezes seguidas'}: fica de fora por "
            f"{pausa // 60} min; a busca segue nos outros")


def _do_acervo(acervo) -> list[dict]:
    """O acervo da cena, no máximo 60 s. Fila cheia (2 trabalhadores para até 8 cenas) não é queda do banco: a cena segue
    sem ele, sem contar falha (auditoria 11/12: o aviso "Internet Archive indisponível (TimeoutError)" era falso)."""
    try:
        return acervo.result(timeout=60)
    except FuturoAtrasado:
        if acervo.done():
            return acervo.result()  # acabou agora, ou deu o próprio erro de tempo (esse conta como falha do banco)
        acervo.cancel()
        log("  Internet Archive lento (fila cheia): esta cena segue sem ele")
        return []


def buscar(cena: dict, p, so: int | None = None) -> list[dict]:
    """Candidatas das buscas da cena; so=k usa só a k-ésima (da mais específica para a mais ampla, notas_gpu)."""
    cands, vistos = [], set()
    video = bool(cena.get("preferir_video", True))
    buscas = (cena.get("busca") or [])[:3]
    indices = range(len(buscas)) if so is None else [so] if so < len(buscas) else []
    # o acervo é lento (~5 s): só a busca mais específica, em paralelo com os outros bancos (o tempo não soma)
    acervo = _POOL_ARCHIVE.submit(_archive, julgamento.limpar_busca(buscas[0]), video) if 0 in indices and _ligada("archive") else None
    for k in indices:
        q = julgamento.limpar_busca(buscas[k])
        ultima = k == len(buscas) - 1  # a busca mais ampla só roda nas cenas que as outras não resolveram (notas_gpu)
        for i, (nome, fonte) in enumerate((("pexels", lambda: _pexels(q, video)), ("pixabay", lambda: _pixabay(q, video)),
                                           ("archive", lambda: _do_acervo(acervo) if acervo and k == 0 else []),
                                           ("pexels", lambda: _pexels(q, not video)), ("nasa", lambda: _nasa(q, video)),
                                           ("wikimedia", lambda: _wikimedia(q, esperar=_SEGUNDA[0])),
                                           ("unsplash", lambda: _unsplash(q)),
                                           ("openverse", lambda: _openverse(q) if ultima and so is not None else []),
                                           ("europeana", lambda: _europeana(q) if ultima and so is not None else []))):
            if not _ligada(nome) or banco_fora((nome, i)):
                continue
            try:
                for c in fonte():
                    chave = (c["provedor"], c["id"])
                    if chave not in vistos and c.get("miniatura"):
                        vistos.add(chave)
                        cands.append(c)
                if _BANCOS.get((nome, i)):  # voltou a responder: a próxima queda avisa de novo
                    with _TRAVA_BANCOS:
                        _BANCOS.pop((nome, i), None)
            except Exception as e:  # rede, resposta que não é JSON ou sem um campo: o banco fica de fora, a cena segue
                _banco_falhou((nome, i), e, p)
        if len(cands) >= 6:
            break
    por = {}  # uma de cada fonte por vez: a fonte que responde por último (o acervo) também chega ao juiz
    for c in cands:
        por.setdefault(c["provedor"], []).append(c)
    fila = [c for grupo in zip_longest(*por.values()) for c in grupo if c]
    return fila[:julgamento.BUSCA_MAX]


# no fim de propósito: eles importam este arquivo; em cima seria importação circular
from . import julgamento, geografia  # noqa: E402
