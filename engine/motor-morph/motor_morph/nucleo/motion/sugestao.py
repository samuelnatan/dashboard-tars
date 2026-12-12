# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Sugestão de 10 estilos de motion para o painel de montagem.

1. O tipo de vídeo, o tema e o começo do roteiro (sem IA) são comparados com as folhas reais de cada pacote pelo
   SigLIP 2 na GPU (gpu/estilos_gpu.py); a impressão digital de cada folha fica em cache.
2. Um peso de tom por gênero puxa os estilos certos (escuros para terror e mistério, diagramas para explicar,
   jornalísticos para notícia, coloridos para leve e infantil), pela técnica do pacote e pela cor da folha.
3. Variedade por MMR: cada nova sugestão vale pela nota menos a semelhança com as já escolhidas.
Vários estilos no mesmo vídeo alternam por bloco (`por_bloco`), aplicados no render.
"""
from __future__ import annotations

import bisect
import re

from ..util import RAIZ, gravar_json, ler_json, rodar_gpu, sha

CACHE = RAIZ / "cache" / "estilos_siglip.json"
GENEROS = {  # gênero: (palavras do tipo/tema que o ligam, palavras da técnica que ele puxa, cor da folha que ele pede, por quê)
    "escuro": (("terror", "mistério", "misterio", "crime", "dark", "sombri", "assombr", "cosmos", "assassin", "macabr", "desaparec"),
               ("escur", "preto", "quase-preto", "noir", "sombr", "vhs", "grão", "carvão", "negr", "vinheta", "dossiê", "investiga"),
               "escura", "escuro, combina com terror e mistério"),
    "dados": (("curiosidades", "ciência", "ciencia", "explica", "como ", "por que", "document", "tecnologia", "dados", "economia"),
              ("gráfico", "diagrama", "dado", "infográfico", "número", "mapa", "linha do tempo", "esquema", "isométric",
               "quadro branco", "estatística", "prancheta"),
              None, "diagramas e dados, bom para explicar"),
    "noticia": (("notícia", "noticia", "jornal", "atualidade", "política", "politica", "plantão", "urgente"),
                ("jornal", "telejornal", "manchete", "notícia", "cinejornal", "imprensa", "revista", "editorial"),
                None, "visual jornalístico, bom para notícia"),
    "leve": (("infantil", "criança", "divertid", "leve", "ilustrad", "2d", "fofo", "curiosidades"),
             ("colorid", "pastel", "cartoon", "desenho", "giz", "brincalh", "adesivo", "blocos de montar", "alegre", "anime", "elástic"),
             "colorida", "colorido e leve"),
}
PESO_TOM, LAMBDA, GEMEO, BLOCO_MIN_S = 1.2, 0.5, 0.9, 45.0  # LAMBDA: metade nota, metade diferença das já escolhidas


def generos(contexto: str) -> list[str]:
    c = contexto.lower()
    return [g for g, (gatilhos, *_) in GENEROS.items() if any(x in c for x in gatilhos)]


def tom(ativos: list[str], tecnica: str, lum: float, sat: float) -> tuple[float, str | None]:
    """Nota de 0 a 1 de quanto o estilo serve ao gênero do vídeo, e o porquê do gênero que mais pesou."""
    melhor, porque, t = 0.0, None, tecnica.lower()
    for g in ativos:
        _, palavras, cor, txt = GENEROS[g]
        n = min(1.0, sum(p in t for p in palavras) / 2)
        nota = (0.6 * n + 0.4 * ((1 - lum) if cor == "escura" else sat * min(1.0, 1.5 * lum))) if cor else n
        if nota > melhor:
            melhor, porque = nota, txt
    return melhor, porque


def escolher(ids: list[str], rel: list[float], par: list[list[float]], tons: list[float], n: int = 10) -> list[int]:
    """MMR: a nota (semelhança em desvios-padrão + peso do tom) menos a semelhança com o que já entrou.
    Um estilo quase igual a um já escolhido (acima de GEMEO na escala da biblioteca) só entra se não sobrar outro."""
    media = sum(rel) / len(rel)
    dp = (sum((x - media) ** 2 for x in rel) / len(rel)) ** 0.5 or 1.0
    nota = [(r - media) / dp + PESO_TOM * t for r, t in zip(rel, tons)]
    lo, hi = min(nota), max(nota)
    nota = [(x - lo) / ((hi - lo) or 1.0) for x in nota]
    fora = [par[i][j] for i in range(len(ids)) for j in range(len(ids)) if i != j] or [0.0, 1.0]
    plo, phi = min(fora), max(fora)
    perto = lambda i, sel: max(((par[i][j] - plo) / ((phi - plo) or 1.0) for j in sel), default=0.0)  # noqa: E731
    sel: list[int] = []
    while len(sel) < min(n, len(ids)):
        resto = [i for i in range(len(ids)) if i not in sel]
        resto = [i for i in resto if perto(i, sel) < GEMEO] or resto
        sel.append(max(resto, key=lambda i: LAMBDA * nota[i] - (1 - LAMBDA) * perto(i, sel)))
    return sel


def _textos(e: dict, rot: dict | None, pela_referencia: bool = False) -> tuple[list[str], str]:
    from ..estilos import ESTILOS
    tipo = (ESTILOS.get(e.get("estilo")) or {}).get("nome") or e.get("estilo") or ""
    tema = (rot or {}).get("titulo") or e.get("titulo") or ""
    comeco = lambda t: " ".join(re.split(r"(?<=[.!?])\s+", " ".join(t.split()))[:2])[:220]  # noqa: E731  começo do texto: sem IA
    if pela_referencia:  # t07 "Recomendar pela referência": o começo de cada referência anexada no lugar do roteiro
        refs = [comeco(r) for r in (e.get("referencias") or []) if str(r).strip()]
        if not refs:
            raise ValueError("Anexe uma referência (etapa 2) antes de recomendar por ela.")
        return [f"vídeo {tipo}: {tema}", *refs], " ".join(str(x) for x in (e.get("estilo"), tipo, tema, e.get("tom"), e.get("nicho"), *refs) if x)
    resumo = comeco((rot or {}).get("texto") or e.get("texto") or "")
    contexto = " ".join(str(x) for x in (e.get("estilo"), tipo, tema, e.get("tom"), e.get("nicho"), resumo) if x)
    return [f"vídeo {tipo}: {tema}", resumo or tema], contexto


def sugerir(pasta, e: dict, forcar: bool = False, pela_referencia: bool = False) -> list[dict]:
    """As 10 sugestões do projeto (guardadas em direcao/estilos_sugeridos.json até o texto ou os pacotes mudarem)."""
    from . import pacotes
    textos, contexto = _textos(e, ler_json(pasta / "roteiro.json"), pela_referencia)
    imagens = {}
    for pid in pacotes.listar():
        arqs = [pacotes.PASTA / pid / f for f in ("folha.jpg", "folha_edicao.jpg") if (pacotes.PASTA / pid / f).exists()]
        if arqs:
            imagens[pid] = [str(a) for a in arqs]
    if not imagens:
        raise ValueError("Nenhum pacote de motion tem folha de conferência ainda: valide os pacotes antes de pedir sugestões.")
    chave = sha(repr((textos, sorted(imagens))))
    arq = pasta / "direcao" / "estilos_sugeridos.json"
    feito = ler_json(arq)
    if feito and feito.get("chave") == chave and not forcar:
        return feito["sugestoes"]
    trab = pasta / "direcao" / "estilos_gpu.json"
    trab.parent.mkdir(exist_ok=True)
    gravar_json(trab, {"textos": textos, "imagens": imagens, "cache": str(CACHE)})
    CACHE.parent.mkdir(exist_ok=True)
    saida = trab.with_name("estilos_gpu_saida.json")
    rodar_gpu("estilos_gpu.py", trab, saida)
    r = ler_json(saida)
    ativos = generos(contexto)
    info = [pacotes.pacote(i) or {} for i in r["ids"]]
    tons = [tom(ativos, f"{x.get('nome', '')} {x.get('tecnica', '')}", lu, sa) for x, lu, sa in zip(info, r["lum"], r["sat"])]
    media = sum(r["rel"]) / len(r["rel"])
    sugestoes = []
    for i in escolher(r["ids"], r["rel"], r["par"], [t for t, _ in tons]):
        porque = [tons[i][1]] if tons[i][0] >= 0.45 and tons[i][1] else []
        if r["rel"][i] > media:
            porque.append("as imagens do estilo lembram o tema")
        sugestoes.append({"id": r["ids"][i], "nome": info[i].get("nome") or r["ids"][i],
                          "porque": "; ".join(porque) or "diferente das outras sugestões, para variar",
                          "tecnica": (info[i].get("tecnica") or "").split(":")[0][:90]})
    gravar_json(arq, {"chave": chave, "generos": ativos, "textos": textos, "sugestoes": sugestoes})
    return sugestoes


def miniatura(pid: str):
    """Quadro final da cena de prévia recortado da folha (cada linha da folha: rótulo de 24 px + 4 quadros de 320×180),
    guardado em cache/estilos_miniaturas até a folha mudar."""
    from PIL import Image
    from . import pacotes
    folha = pacotes.PASTA / pid / "folha.jpg"
    if not pacotes.existe(pid) or not folha.exists():
        raise ValueError("Estilo sem folha de conferência.")
    destino = RAIZ / "cache" / "estilos_miniaturas" / f"{pid}_{int(folha.stat().st_mtime)}.jpg"
    if not destino.exists():
        destino.parent.mkdir(parents=True, exist_ok=True)
        nomes = [c["nome"] for c in pacotes.pacote(pid).get("cenas", [])]
        img = Image.open(folha)
        linha = min(nomes.index(pacotes.pacote(pid).get("cena_previa")) if pacotes.pacote(pid).get("cena_previa") in nomes else 0,
                    img.height // 204 - 1)
        img.crop((960, linha * 204 + 24, 1280, linha * 204 + 204)).save(destino, quality=88)
    return destino


def por_bloco(cenas: list[dict], texto: str, estilos: list[str]) -> dict[int, str]:
    """Vários estilos no vídeo: os parágrafos do roteiro viram blocos de pelo menos 45 s e os estilos se revezam
    de bloco em bloco (A, B, A, B...). Devolve {cena: estilo}; com um estilo só, nada muda.
    Vídeo curto demais para todos (02/12: 5 estilos em 2min25s, só 3 entravam): o bloco mínimo encolhe para a duração
    dividida por um bloco a mais que os estilos, e cada estilo escolhido ganha a vez."""
    if len(estilos) < 2 or not cenas:
        return {}
    total = max(float(c.get("fim", c["ini"])) for c in cenas)
    minimo = BLOCO_MIN_S if total >= BLOCO_MIN_S * len(estilos) else total / (len(estilos) + 1)
    pars = [len(b.split()) for b in re.split(r"\n\s*\n", texto.strip()) if b.strip()]
    limites = [sum(pars[:k + 1]) for k in range(len(pars))]  # índice da primeira palavra de cada parágrafo seguinte
    out, bloco, ini_bloco, par_atual = {}, 0, 0.0, 0
    for c in cenas:
        par = bisect.bisect_right(limites, c.get("i0", 0))
        if par != par_atual and c["ini"] - ini_bloco >= minimo:  # bloco novo só na troca de parágrafo
            bloco, ini_bloco = bloco + 1, c["ini"]
        par_atual = par
        out[c["n"]] = estilos[bloco % len(estilos)]
    return out
