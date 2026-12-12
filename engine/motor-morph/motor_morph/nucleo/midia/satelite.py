# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Mergulho do espaço até o lugar citado. Cena 'local' vira o mergulho quando o lugar é achado.

Imagens: NASA GIBS, domínio público (Blue Marble até o nível 8, Landsat WELD do 9 ao 12, ~30 m por pixel).
Coordenadas: geocodificador do OpenStreetMap (Nominatim), uma consulta por lugar, guardada em cache.
Aqui só rede e arquivos (CPU, inevitável); o mosaico, a câmera e a codificação AMF ficam em gpu/satelite_gpu.py.
"""
from __future__ import annotations

import json
import math
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

from ..producao import leitura
from ..util import FPS, RAIZ, ffmpeg_exe, fonte, gravar_json, log, rodar_gpu

GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/{camada}/default/{matriz}/{z}/{y}/{x}.jpeg"
CACHE = RAIZ / "cache" / "satelite"
UA = {"User-Agent": "motor_morph/0.1 (ferramenta pessoal de edicao de video)"}
CREDITO = {"provedor": "nasa", "id": "gibs", "pagina": "https://gibs.earthdata.nasa.gov", "autor": "NASA EOSDIS GIBS",
           "licenca": "Domínio público (NASA); coordenadas © colaboradores do OpenStreetMap", "titulo": "Imagens de satélite"}
Z0, Z1 = 3.0, 11.4
SOBRA_S = 0.6         # o vídeo do mergulho é gravado com esta sobra além do plano
POUSO = 0.72          # fração do vídeo em que a câmera pousa, quando o plano é longo
ROTULO_S = 0.4        # do pouso até o nome inteiro na tela (alfinete + etiqueta que abre, em gpu/satelite_gpu.py)
MERGULHO_MIN_S = 1.0  # o mergulho nunca é mais rápido que isso
_TRAVA_GEO = threading.Lock()
_ULTIMA = [0.0]
FALTA_MAX = 0.05      # mais que 5% dos pedaços sem baixar: buraco visível no mergulho, a cena fica no cartão comum
GEO_FORA_S = 600      # o geocodificador sem resposta 2 vezes seguidas fica de fora por 10 min (auditoria 11/12)
_GEO = {"fora": 0.0, "falhas": 0}
GIBS_FORA_S = 600     # depois disso a NASA GIBS fica de fora por 10 min (antes cada cena tentava ~1.260 pedaços de novo)
_GIBS_FORA = [0.0]


def pouso(dur: float, nome: str) -> float | None:
    """Fração do vídeo do mergulho em que a câmera pousa: cedo o bastante para o nome do lugar ficar inteiro na tela pelo
    tempo de leitura (motor_morph/nucleo/producao/leitura.py). None quando o plano é curto demais para mergulho + leitura: fica o cartão comum,
    que mostra o nome em 0,6 s. Antes pousava sempre em 72%: num plano de 3 s o nome terminava de abrir no último
    instante (nomes cortados na tela, 14/11)."""
    total, livre = dur + SOBRA_S, dur - ROTULO_S - leitura.tempo_de_leitura(nome)
    return None if livre < MERGULHO_MIN_S else round(min(POUSO * total, livre) / total, 3)


def _confere(q: str, d: dict) -> bool:
    """Nome em escrita não latina (kanji, kana, cirílico...): o que o geocodificador achou tem de ter esse nome. Para
    "<nome em kanji>, <país>" ele devolvia uma oficina de outra cidade, a 900 km: 14 fotos de bancos dela entraram como
    "o lugar" (18/11). Nome em letras latinas: como antes (ele conhece o nome traduzido da cidade como o local)."""
    nome = q.split(",")[0].replace(" ", "")
    if not nome or any(ch.isascii() and ch.isalpha() for ch in nome):
        return True
    achado = str(d.get("name") or "").replace(" ", "")
    return bool(achado) and (nome in achado or achado in nome)


class GeoFora(requests.ConnectionError):
    """O disjuntor aberto é queda de rede para quem chama: a busca por texto e o acervo da Wikimedia seguem sem ele
    (revisão 11/12: como RuntimeError, derrubava o acervo do lugar com um aviso falso)."""


def geo_fora() -> bool:
    return time.time() < _GEO["fora"]


def _nominatim(params: dict):
    """Uma consulta ao geocodificador (quem chama segura a _TRAVA_GEO): 1 por segundo, prazo curto e disjuntor. Sem
    rede ou sem resposta 2 vezes seguidas, fica de fora por 10 min e cada lugar desiste na hora (antes, num vídeo de
    100 lugares, eram ~50 min parados, 30 s por lugar)."""
    if geo_fora():
        raise GeoFora("geocodificador fora do ar (tento de novo em alguns minutos)")
    time.sleep(max(0.0, 1.1 - (time.time() - _ULTIMA[0])))   # regra do Nominatim: 1 consulta por segundo
    try:
        r = requests.get("https://nominatim.openstreetmap.org/search", headers=UA, timeout=(5, 15), params=params)
    except (requests.Timeout, requests.ConnectionError):
        _GEO["falhas"] += 1
        if _GEO["falhas"] >= 2:
            _GEO.update(fora=time.time() + GEO_FORA_S, falhas=0)
            log(f"  geocodificador sem resposta 2 vezes seguidas: fica de fora por {GEO_FORA_S // 60} min")
        raise
    finally:
        _ULTIMA[0] = time.time()
    _GEO["falhas"] = 0
    r.raise_for_status()
    return r.json()


def em_letras_latinas(nome: str) -> str | None:
    """O nome do lugar como os bancos de imagem escrevem: "<nome em kanji>" → "<Nome> Prefecture". Uma consulta, guardada em
    cache/satelite/latinos.json; None se o geocodificador não achar."""
    arq = CACHE / "latinos.json"
    with _TRAVA_GEO:
        cache = json.loads(arq.read_text(encoding="utf-8")) if arq.exists() else {}
        if nome not in cache:
            achados = _nominatim({"q": nome, "format": "json", "limit": 1, "accept-language": "en"})
            d = achados
            cache[nome] = str(d[0].get("name") or "") or None if d else None
            CACHE.mkdir(parents=True, exist_ok=True)
            arq.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    return cache[nome]


def paises(texto: str) -> list[str]:
    """O país citado num texto livre de "época e lugar" ("Cidade, Região, País, 2020", "País, década de 2020",
    "Cidade, EUA, 1980"): o trecho que o geocodificador reconhece como país. Devolve [nome em inglês, como veio no
    texto] (os bancos de imagem falam inglês: "Brasil" e "Brazil") ou [] se nenhum trecho é um país. Uma consulta por
    trecho, 1 por segundo, guardada em cache/satelite/paises.json."""
    import re
    arq = CACHE / "paises.json"
    with _TRAVA_GEO:
        cache = json.loads(arq.read_text(encoding="utf-8")) if arq.exists() else {}
        if texto not in cache:
            cache[texto] = []
            for t in [t.strip() for t in re.split(r"[,;()]| e ", texto) if t.strip() and not any(ch.isdigit() for ch in t)][:4]:
                achados = _nominatim({"q": t, "format": "json", "limit": 1, "featureType": "country", "accept-language": "en"})
                d = achados
                if d and d[0].get("addresstype") == "country":
                    cache[texto] = list(dict.fromkeys([str(d[0].get("name") or t), t]))
                    break
            CACHE.mkdir(parents=True, exist_ok=True)
            arq.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    return cache[texto]


def regiao(lugar: str, pais: str = "") -> str | None:
    """Departamento, estado ou região de um lugar, pelo mesmo geocodificador do mergulho (1 consulta por segundo, guardada
    em cache/regioes.json). É a 2.ª parada da busca da cena de lugar (regra de 13/11: vídeo de lugar usa material do
    lugar; depois do nome exato vem o departamento ou a região). None se não achar ou se a região é o próprio lugar."""
    import unicodedata
    plano = lambda t: unicodedata.normalize("NFKD", str(t or "").lower()).encode("ascii", "ignore").decode().strip()  # noqa: E731
    q = lugar if not pais or plano(pais) in plano(lugar) else f"{lugar}, {pais}"
    arq = CACHE / "regioes2.json"  # 2: com a província (alguns países não têm "state") e a conferência do nome; o antigo guardou None
    with _TRAVA_GEO:
        cache = json.loads(arq.read_text(encoding="utf-8")) if arq.exists() else {}
        if q not in cache:
            achados = _nominatim({"q": q, "format": "json", "limit": 1, "addressdetails": 1})
            d = achados
            end = (d[0].get("address") or {}) if d and _confere(q, d[0]) else {}
            achada = end.get("state") or end.get("province") or end.get("region") or end.get("county")
            # igual ao lugar = não acrescenta nada; em kanji o texto sem acento fica vazio, aí vale o nome como veio
            mesmo = achada and plano(achada) == plano(lugar) and (plano(achada) or achada.strip() == lugar.strip())
            cache[q] = achada if achada and not mesmo else None
            CACHE.mkdir(parents=True, exist_ok=True)
            arq.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    return cache[q]


def ponto_do_lugar(q: str, so_cidade: bool = False) -> dict | None:
    """{"lat", "lon", "wikidata"} do lugar, procurando antes uma cidade, vila ou povoado com esse nome (featureType=city).
    Sem isso "<Cidade>, <País>" era o DEPARTAMENTO (centro no campo): a busca da Wikimedia num raio de 3 km
    achava 1 arquivo e a da cidade acha 21 (14/11). Lago, praia ou cabo sem cidade com o nome: a busca comum. Uma
    consulta por segundo, guardada em cache/satelite/pontos.json. `so_cidade`: sem a busca comum de reserva (o pedido com o
    departamento: "<Capital>, <Depto>" acharia a rua com o nome da capital)."""
    arq, chave = CACHE / "pontos.json", q + ("|cidade" if so_cidade else "")
    with _TRAVA_GEO:
        cache = json.loads(arq.read_text(encoding="utf-8")) if arq.exists() else {}
        if chave not in cache or (cache[chave] and not {"pais", "nome"} <= set(cache[chave])):  # guardado antes do país ou do nome: pede de novo
            cache[chave] = None
            for tipo in ({"featureType": "city"},) + (() if so_cidade else ({},)):
                achados = _nominatim({"q": q, "format": "json", "limit": 1, "extratags": 1, "addressdetails": 1, **tipo})
                if (d := achados) and _confere(q, d[0]):
                    cache[chave] = {"lat": float(d[0]["lat"]), "lon": float(d[0]["lon"]), "wikidata": (d[0].get("extratags") or {}).get("wikidata"),
                                    "pais": str((d[0].get("address") or {}).get("country_code") or "").lower() or None,
                                    "nome": str(d[0].get("name") or "")}
                    break
            CACHE.mkdir(parents=True, exist_ok=True)
            arq.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    return cache[chave]


POVOADO = frozenset("city town village hamlet locality isolated_dwelling suburb quarter neighbourhood".split())


def povoado(q: str) -> dict | None:
    """O povoado pequeno que a busca de cidade (featureType=city) não acha: "<povoado>, <região>" é um
    'hamlet' de serra, e sem ele valia um homônimo de outra região, a 500 km (18/11). A busca comum devolve antes o riacho
    ou o cemitério com o nome: vale o 1.º que é lugar habitado (nunca a rua). Como ponto_do_lugar, mais a "regiao" do
    endereço (a busca comum sai da região pedida: "<povoado>, <região>" deu um povoado de outra região);
    chave "|povoado"."""
    arq, chave = CACHE / "pontos.json", q + "|povoado"
    with _TRAVA_GEO:
        cache = json.loads(arq.read_text(encoding="utf-8")) if arq.exists() else {}
        if chave not in cache:
            achados = _nominatim({"q": q, "format": "json", "limit": 5, "extratags": 1, "addressdetails": 1})
            d = next((d for d in achados if d.get("addresstype") in POVOADO and _confere(q, d)), None)
            end = (d or {}).get("address") or {}
            cache[chave] = d and {"lat": float(d["lat"]), "lon": float(d["lon"]), "wikidata": (d.get("extratags") or {}).get("wikidata"),
                                  "pais": str(end.get("country_code") or "").lower() or None, "nome": str(d.get("name") or ""),
                                  "regiao": end.get("state") or end.get("province") or end.get("region") or end.get("county")}
            CACHE.mkdir(parents=True, exist_ok=True)
            arq.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    return cache[chave]


def pontos_do_lugar(q: str) -> list[dict]:
    """Todos os lugares (cidade, vila, povoado) que respondem por este nome, na ordem do geocodificador:
    [{"lat", "lon", "wikidata", "pais", "adm": [município, condado, estado]}]. É o que desempata o homônimo
    dentro da mesma região: "<aldeia>, <região>" são 3 aldeias, e a 1.ª da lista fica a 45 km da
    capital da região, não é a do vídeo (17/11). Uma consulta, guardada em cache/satelite/pontos.json."""
    arq, chave = CACHE / "pontos.json", q + "|todas"
    with _TRAVA_GEO:
        cache = json.loads(arq.read_text(encoding="utf-8")) if arq.exists() else {}
        if chave not in cache:
            achados = _nominatim({"q": q, "format": "json", "limit": 10, "extratags": 1, "addressdetails": 1, "featureType": "city"})
            cache[chave] = [{"lat": float(d["lat"]), "lon": float(d["lon"]), "wikidata": (d.get("extratags") or {}).get("wikidata"),
                             "pais": str((d.get("address") or {}).get("country_code") or "").lower() or None,
                             "adm": [x for k in ("municipality", "county", "state", "province") if (x := (d.get("address") or {}).get(k))]}
                            for d in achados]
            CACHE.mkdir(parents=True, exist_ok=True)
            arq.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    return cache[chave]


def _tile(z: int, x: int, y: int) -> str | None:
    if not 0 <= y < 2 ** z:
        return None                                     # acima ou abaixo do mapa: espaço
    x %= 2 ** z
    arq = CACHE / str(z) / str(y) / f"{x}.jpg"
    if not arq.exists():
        camada, matriz = (("BlueMarble_NextGeneration", "GoogleMapsCompatible_Level8") if z <= 8 else
                          ("Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual", "GoogleMapsCompatible_Level12"))
        for _ in range(3):
            try:
                r = requests.get(GIBS.format(camada=camada, matriz=matriz, z=z, y=y, x=x), headers=UA, timeout=30)
                if r.status_code == 200 and r.content[:2] == b"\xff\xd8":
                    arq.parent.mkdir(parents=True, exist_ok=True)
                    arq.write_bytes(r.content)
                    break
            except requests.RequestException:
                time.sleep(1)
        else:
            return None
    return str(arq)


def niveis(lat: float, lon: float, w: int, h: int) -> dict:
    """Pedaços de cada nível que cobrem a tela com folga (1,6×, por causa da fusão entre níveis)."""
    mx = (lon + 180) / 360
    my = (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2
    pedidos, out = [], {}
    for L in range(math.floor(Z0), math.floor(Z1) + (2 if Z1 % 1 > 0.45 else 1)):   # só os níveis que a câmera usa
        cx, cy = mx * 2 ** L, my * 2 ** L
        mw, mh = 1.6 * w / 2 / 256 + 1, 1.6 * h / 2 / 256 + 1
        x0, x1, y0, y1 = math.floor(cx - mw), math.floor(cx + mw), math.floor(cy - mh), math.floor(cy + mh)
        out[L] = {"x0": x0, "y0": y0, "arquivos": [[(L, x, y) for x in range(x0, x1 + 1)] for y in range(y0, y1 + 1)]}
        pedidos += [t for linha in out[L]["arquivos"] for t in linha]
    if time.time() < _GIBS_FORA[0]:
        raise RuntimeError("NASA GIBS (imagens de satélite) falhou há pouco; o mergulho volta em alguns minutos")
    dentro = sum(1 for z, _x, y in pedidos if 0 <= y < 2 ** z)
    limite, falhas, trava = max(1, int(FALTA_MAX * dentro)), [0], threading.Lock()

    def um(t):
        if falhas[0] > limite:
            return None  # já é buraco demais: não gasta 90 s por pedaço no resto
        a = _tile(*t)
        if a is None and 0 <= t[2] < 2 ** t[0]:
            with trava:
                falhas[0] += 1
        return a
    with ThreadPoolExecutor(max_workers=16) as ex:
        feitos = dict(zip(pedidos, ex.map(um, pedidos)))
    if falhas[0] > limite:  # antes o pedaço que falhava virava buraco no mergulho sem aviso
        _GIBS_FORA[0] = time.time() + GIBS_FORA_S
        raise RuntimeError(f"satélite: mais de {falhas[0]} de {dentro} pedaços da NASA GIBS não baixaram (fora do ar ou lenta); "
                           "fica o cartão do lugar")
    for v in out.values():
        v["arquivos"] = [[feitos[t] for t in linha] for linha in v["arquivos"]]
    return out


TEXTURA_MIN = 20.0   # desvio do brilho (0–255) da tela do pouso em blocos de 40 px: abaixo é campo liso, sem referência
Z1_MIN = 8.4         # o recuo para no nível em que o litoral e as lagoas da região aparecem


def textura(nivel: dict, lat: float, lon: float, w: int, h: int, z: float) -> float:
    """Quanto a tela do pouso varia de brilho, medida nos pedaços já baixados do nível floor(z). Um povoado do
    interior, no zoom 11,4, deu 11,7 (tela verde lisa); uma cidade com o litoral, 24."""
    from PIL import Image
    import numpy as np
    L = math.floor(z)
    mx = (lon + 180) / 360
    my = (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2
    meio_w, meio_h = w / 2 * 2 ** (L - z), h / 2 * 2 ** (L - z)
    cx, cy = mx * 256 * 2 ** L - nivel["x0"] * 256, my * 256 * 2 ** L - nivel["y0"] * 256
    linhas = nivel["arquivos"]
    mos = Image.new("L", (len(linhas[0]) * 256, len(linhas) * 256))
    for j, linha in enumerate(linhas):
        for i, arq in enumerate(linha):
            if arq:
                mos.paste(Image.open(arq).convert("L"), (i * 256, j * 256))
    tela = mos.crop((round(cx - meio_w), round(cy - meio_h), round(cx + meio_w), round(cy + meio_h)))
    return float(np.asarray(tela.resize((48, max(1, round(48 * h / w))), Image.BOX), dtype=float).std())


def z_pouso(nv: dict, lat: float, lon: float, w: int, h: int) -> float:
    """Zoom final do mergulho: recua um nível por vez enquanto a tela do pouso é lisa demais para reconhecer o lugar."""
    z1 = Z1
    while z1 - 1 >= Z1_MIN - 1e-6 and math.floor(z1) in nv and textura(nv[math.floor(z1)], lat, lon, w, h, z1) < TEXTURA_MIN:
        z1 -= 1
    return z1


_TRAVA_FEITOS = threading.Lock()


def cena(cena: dict, pasta: Path, w: int, h: int, feitos: set | None = None) -> dict | None:
    """Grava pasta/midia.mp4 com o mergulho até o lugar da cena 'local'. None se o lugar não for achado.
    `feitos`: os pontos que já ganharam mergulho neste vídeo (id da fonte); o mesmo ponto não ganha outro."""
    from ..idioma_tela import do_caminho, fonte as fonte_cjk  # o nome do lugar na letra do idioma do áudio
    m = cena.get("motion") or {}
    nome = (m.get("texto") or "").strip()
    if not nome:
        return None
    chegada = pouso(cena["dur"], nome[:40]) if cena.get("dur") else POUSO  # sem a duração (só o teste da busca do lugar): o pouso de sempre
    if chegada is None:
        log(f"  satélite '{nome}': plano de {cena['dur']:.1f} s não cabe o mergulho e a leitura do nome; fica o cartão comum")
        return None
    detalhe = (m.get("rotulo") or "").strip()
    consulta = f"{nome}, {detalhe}" if detalhe and not any(ch.isdigit() for ch in detalhe) else nome
    # o lugar do vídeo (1.º trecho sem número de "época e lugar", ex. "País, década de 2020"): em 13/11 um nome
    # solto levou o mergulho para outra ilha. Com o lugar do vídeo conhecido, o nome solto não é mais tentado
    # o parêntese também separa: "<País> (<regiões>), <data>" deixava o país sem achar e o nome solto de um rio inglês
    # caiu numa rua dos EUA (10/12)
    lugar = next((x.strip() for x in re.split(r"[,;()]", str(cena.get("epoca") or "")) if x.strip() and not any(ch.isdigit() for ch in x)), "")
    # antes, a busca da própria cena que leva o nome ("River Derwent Yorkshire"): "Rio Derwent, Inglaterra" caía no rio
    # de outro condado, a 140 km da batalha; o certo era o 2.º da lista do geocodificador (10/12)
    marca = (re.findall(r"\w{4,}", nome.lower()) or [""])[-1]
    proprias = [str(b) for b in cena.get("busca") or [] if marca and marca in str(b).lower() and not any(ch.isdigit() for ch in str(b))]
    consultas = proprias + [consulta] + ([f"{nome}, {lugar}"] if lugar and lugar.lower() not in consulta.lower() else [])
    if not lugar and consulta != nome:
        consultas.append(nome)
    try:
        # a cidade antes do departamento do mesmo nome: o nome solto caía no meio do departamento, no campo
        # o ponto já desempatado na região do vídeo (midia._ponto): "<povoado>, <região>" caía no povoado errado
        # ponto em outro país que o do vídeo não vale: "Costa de <lugar>" sozinho caía em outro país
        pais = (ponto_do_lugar(lugar) or {}).get("pais") if lugar and not cena.get("ponto") else None
        if lugar and not pais:  # sem o país para conferir, só vale a busca que leva o lugar do vídeo junto
            consultas = [q for q in consultas if lugar.lower() in q.lower()]
        g = cena.get("ponto") or next(((p["lat"], p["lon"]) for p in map(ponto_do_lugar, consultas)
                                       if p and not (pais and p.get("pais") and p["pais"] != pais)), None)
    except requests.RequestException as e:  # vira aviso SATELITE_FALHOU (antes só no registro)
        raise RuntimeError(f"satélite: geocodificador do OpenStreetMap indisponível ({str(e)[:80]}); fica o cartão do lugar") from e
    if not g:
        return None
    # "<Lugar>" e "<Lugar>, <País>" caem no mesmo ponto: a chave é o ponto (antes o mesmo ponto se repetia 13 vezes)
    chave = f"gibs:{g[0]:.2f},{g[1]:.2f}"
    if feitos is not None:
        with _TRAVA_FEITOS:
            if chave in feitos:
                log(f"  satélite '{nome}': este ponto já teve o mergulho neste vídeo; fica o cartão comum")
                return None
            feitos.add(chave)
    t0 = time.time()
    try:
        nv = niveis(g[0], g[1], w, h)
        z1 = z_pouso(nv, g[0], g[1], w, h)
        job = {"ffmpeg": ffmpeg_exe(), "destino": str(pasta / "midia.mp4"), "largura": w, "altura": h,
               "quadros": round((cena["dur"] + SOBRA_S) * FPS), "lat": g[0], "lon": g[1], "nome": nome[:40],
               "fonte": fonte_cjk(do_caminho(pasta)) or fonte(["ariblk.ttf", "arialbd.ttf"]), "z0": Z0, "z1": z1, "pouso": chegada,
               "niveis": {str(k): v for k, v in nv.items()}}
        gravar_json(pasta / "satelite.json", job)
        rodar_gpu("satelite_gpu.py", pasta / "satelite.json")
    except BaseException:
        if feitos is not None:
            feitos.discard(chave)  # o mergulho não saiu: outra cena do mesmo lugar ainda pode tê-lo
        raise
    log(f"  satélite '{nome}': {g[0]:.3f}, {g[1]:.3f} em {time.time() - t0:.0f}s" + (f" (pouso recuado para o zoom {z1:.1f}: tela lisa)" if z1 != Z1 else ""))
    return {"tipo": "estoque", "meio": "video", "fonte": dict(CREDITO, id=chave, titulo=f"Imagens de satélite — {nome}"),
            "juiz": {"encaixe": "certo", "qualidade": "boa", "problemas": [], "observado": "mergulho de satélite"}}
