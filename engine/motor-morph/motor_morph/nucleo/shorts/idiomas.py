# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Vídeo em outros idiomas: o vídeo é o mesmo (imagens, motion e edição); mudam a voz, a legenda e os textos da tela.

Aqui ficam as peças comuns (idiomas aceitos, subprojeto do idioma, âncoras de tempo entre a voz do português e a voz
nova) e a versão do vídeo longo, bloco a bloco. A versão do Short fica em idiomas_short.py, que não vem em toda versão.
"""
from __future__ import annotations

import copy
import shutil
from pathlib import Path

from ..llm import perguntar
from ..util import gravar_json, ler_json, log, sha

IDIOMAS = {"pt": "português do Brasil", "en": "inglês americano", "es": "espanhol latino-americano"}


def texto_traduzido(frases_pt: list[dict], frases: list[str], texto_pt: str) -> str:
    """Junta as frases traduzidas com a quebra de parágrafo no mesmo lugar do português (a voz respira nos parágrafos)."""
    fins, n = set(), 0
    for par in texto_pt.split("\n\n"):
        n += len(par.split())
        fins.add(n - 1)  # índice da última palavra de cada parágrafo
    out = ""
    for f_pt, f in zip(frases_pt, frases):
        out += f.strip() + ("\n\n" if f_pt["i1"] in fins else " ")
    return out.strip()


def ancoras(frases_pt: list[dict], frases: list[str], pal: list[dict], dur_pt: float, dur: float) -> list[tuple]:
    """(segundo no português, segundo no idioma) do começo de cada frase; as palavras do idioma seguem o texto traduzido."""
    pares, i = [(0.0, 0.0)], 0
    for f_pt, f in zip(frases_pt, frases):
        if i < len(pal) and f_pt["ini"] > pares[-1][0] and pal[i]["ini"] > pares[-1][1]:
            pares.append((f_pt["ini"], pal[i]["ini"]))
        i += len(f.split())
    pares.append((max(dur_pt, pares[-1][0] + 0.01), max(dur, pares[-1][1] + 0.01)))
    return pares


def esticar(t: float, pares: list[tuple]) -> float:
    for (a0, b0), (a1, b1) in zip(pares, pares[1:]):
        if t <= a1:
            return b0 + (t - a0) * (b1 - b0) / (a1 - a0)
    return pares[-1][1] + (t - pares[-1][0])


def subprojeto(p, idioma: str, texto: str, pasta: Path | None = None):
    """O projeto do idioma, em <projeto>/idiomas/<xx>/ (ou na pasta dada, no caso dos blocos do longo): a mesma entrada com o texto traduzido e a MESMA voz falando o
    idioma (voz_cfg.idioma). Vale para o Short e para cada bloco do vídeo longo. Voz que não fala outro idioma vira
    pendência clara em vez de narrar errado."""
    from ..projeto import Projeto
    e = p.entrada
    if e.get("audio_importado"):
        raise RuntimeError(f"IDIOMA_SEM_VOZ: a narração deste vídeo foi importada pronta; não dá para gerar a voz em {IDIOMAS[idioma]}.")
    from ..config import cfg
    motor = e.get("voz") or cfg().get("voz_motor")  # sem escolha no projeto, a versão narraria com o padrão de Conexões
    if motor == "edge":
        raise RuntimeError(f"IDIOMA_SEM_VOZ: a voz da nuvem (Edge TTS) deste vídeo fala só português. Escolha uma voz da "
                           f"biblioteca na tela da Voz para gerar a versão em {IDIOMAS[idioma]}.")
    if motor == "google_tts":  # a voz do Google escolhida é de português do Brasil: leria o texto traduzido com sotaque
        raise RuntimeError(f"IDIOMA_SEM_VOZ: a voz do Google deste vídeo é de português do Brasil. Escolha uma voz da "
                           f"biblioteca na tela da Voz para gerar a versão em {IDIOMAS[idioma]}.")
    if pasta:
        pasta.mkdir(parents=True, exist_ok=True)
    f = Projeto(pasta or p.caminho("idiomas", idioma, "projeto.json").parent)
    vc = {**(e.get("voz_cfg") or {}), "idioma": idioma}
    if vc.get("idioma_falado"):  # a versão fala o idioma do roteiro traduzido, nunca um idioma falado herdado (decisão de 01/12)
        vc.pop("idioma_falado")
    if str(vc.get("idioma_voz") or "").lower().split("-")[0] == idioma.lower():  # a voz é do idioma desta versão: aqui não há sotaque
        from ..voz.idioma_fala import _sem_persona
        _sem_persona(vc)
    entrada = {**e, "texto": texto, "chars_alvo": len(texto), "idioma": idioma, "voz_cfg": vc, "idiomas": None}
    f.m = {"versao_esquema": 1, "entrada": entrada, "etapas": (f.m or {}).get("etapas", {}), "avisos": [], "custos": []}
    f.salvar()
    gravar_json(f.caminho("roteiro.json"), {"texto": texto, "idioma": idioma, "origem": "traducao"})
    log(f"  {idioma}: {len(texto)} caracteres traduzidos")
    return f


# ============================== vídeo longo ==============================
# O longo sai em blocos (motor_morph/nucleo/producao/blocos.py) e cada bloco tem a direção dele: cenas com a fala e o tempo, e motion com
# texto gravado na tela. A versão no idioma copia a direção do português: traduz (1 chamada por bloco), reestica os
# tempos pela voz nova e troca os textos do motion. Mídia e escolhas de edição ficam as mesmas.
TEXTO_MOTION = ("texto", "rotulo", "valor", "titulo", "rotulo_b", "valor_b")  # "evidencia" é a fala e "autor" é nome: ficam


S_TRADUCAO_LONGO = {
    "type": "object",
    "properties": {"frases": {"type": "array", "items": {"type": "string"}}, "textos": {"type": "array", "items": {"type": "string"}}},
    "required": ["frases", "textos"],
}


def _motions(cenas: list[dict], sobre: list[dict]) -> list[dict]:
    """Os motions com texto, sempre na mesma ordem: os das cenas e depois os que entram por cima."""
    return [x["motion"] for x in [*cenas, *sobre] if isinstance(x.get("motion"), dict)]


def _campos_de_texto(m: dict) -> list[str]:
    return [k for k in TEXTO_MOTION if isinstance(m.get(k), str) and m[k].strip()]


def textos_do_motion(cenas: list[dict], sobre: list[dict]) -> list[str]:
    """Tudo o que o motion escreve na tela, em ordem (campos de texto e itens de lista)."""
    out = []
    for m in _motions(cenas, sobre):
        out += [m[k] for k in _campos_de_texto(m)]
        out += [i for i in m.get("itens") or [] if isinstance(i, str)]
    return out


def aplicar_textos(cenas: list[dict], sobre: list[dict], textos: list[str]) -> tuple[list[dict], list[dict]]:
    """Cópias da direção com os textos do motion trocados, na ordem de textos_do_motion. Contagem diferente é erro:
    um texto no lugar errado apareceria na cena errada."""
    if len(textos) != len(textos_do_motion(cenas, sobre)):
        raise ValueError(f"textos do motion: vieram {len(textos)}, a direção tem {len(textos_do_motion(cenas, sobre))}")
    cenas, sobre = copy.deepcopy(cenas), copy.deepcopy(sobre)
    it = iter(textos)
    for m in _motions(cenas, sobre):
        for k in _campos_de_texto(m):
            m[k] = next(it)
        if m.get("itens"):
            m["itens"] = [next(it) if isinstance(i, str) else i for i in m["itens"]]
    return cenas, sobre


def traduzir_longo(p, idioma: str, frases: list[str], textos: list[str]) -> dict:
    """Narração (frase por frase) e textos do motion de um bloco do vídeo longo; guardada em idiomas/<xx>/traducao.json."""
    memo = p.caminho("idiomas", idioma, "traducao.json")
    chave = sha(repr((idioma, frases, textos)))
    velho = ler_json(memo, {}) or {}
    if velho.get("chave") == chave:
        return velho["traducao"]
    numeradas = "\n".join(f"{i + 1}. {f}" for i, f in enumerate(frases))
    na_tela = "\n".join(f"{i + 1}. {x}" for i, x in enumerate(textos)) or "(nenhum)"
    r = perguntar(
        f"Traduza a narração de um vídeo de YouTube (documentário narrado) do português do Brasil para {IDIOMAS[idioma]}. "
        "Mantenha o tom do narrador e o tamanho aproximado de cada frase (o vídeo é cortado frase a frase). Regras:\n"
        f"- 'frases': EXATAMENTE {len(frases)} frases, na mesma ordem, uma tradução para cada frase numerada; nunca junte "
        "nem divida frases. Números por extenso como na fala original (a voz lê o texto). Nomes próprios ficam como são.\n"
        f"- 'textos': EXATAMENTE {len(textos)} textos da tela, na mesma ordem. São curtos (rótulos, datas, títulos, itens de "
        "lista): traduza sem alongar; números e datas em algarismos ficam iguais; nomes próprios ficam como são.\n\n"
        f"FRASES:\n{numeradas}\n\nTEXTOS DA TELA:\n{na_tela}",
        S_TRADUCAO_LONGO, projeto=p, etapa=f"idiomas.{idioma}", timeout=600)
    for k, original in (("frases", frases), ("textos", textos)):
        if len(r[k]) != len(original):
            raise RuntimeError(f"Tradução para {idioma}: '{k}' veio com {len(r[k])} itens, o português tem {len(original)}.")
    gravar_json(memo, {"chave": chave, "traducao": r})
    return r


def direcao_no_idioma(cenas: list[dict], sobre: list[dict], pares: list[tuple], pal: list[dict],
                      textos: list[str]) -> tuple[list[dict], list[dict]]:
    """A direção do português na voz nova: cada cena e cada motion por cima vão para o tempo em que a mesma frase é dita
    no idioma (pares = idiomas.ancoras), a fala da cena passa a ser a do idioma e os textos do motion são os traduzidos.
    As cenas continuam encostadas; a tela preta de fim mantém a duração e fica depois da voz."""
    cenas, sobre = aplicar_textos(cenas, sobre, textos)
    t = lambda x: round(esticar(x, pares), 3)
    ant, ultimo = 0.0, -1
    for c in cenas:
        if c.get("tipo") == "preto":
            c["ini"], c["fim"] = ant, round(ant + (c["fim"] - c["ini"]), 3)
        else:
            c["ini"], c["fim"] = ant, max(t(c["fim"]), round(ant + 0.04, 3))
        c["dur"] = round(c["fim"] - c["ini"], 3)
        idx = [i for i, w in enumerate(pal) if c["ini"] <= w["ini"] < c["fim"]]
        c["i0"], c["i1"] = (idx[0], idx[-1]) if idx else (ultimo + 1, ultimo)  # i1 é a última palavra da cena (vazia: i0 - 1)
        c["fala"] = " ".join(pal[i]["t"] for i in idx)
        ant, ultimo = c["fim"], c["i1"]
    for s in sobre:
        s["ini"] = t(s["ini"])
        s["fim"] = max(t(s["fim"]), round(s["ini"] + 0.04, 3))
    return cenas, sobre


def versao_do_bloco(b, idioma: str, destino: Path, etapas: dict):
    """Um bloco pronto em português (b) vira o mesmo bloco no idioma, na pasta destino: traduz (1 chamada), gera a voz e
    os tempos, leva a direção para o tempo da voz nova com os textos do motion traduzidos, aponta para a mesma mídia e
    regrava a legenda e as cenas. etapas = as funções de etapa do MOTOR MORPH (voz, tempos, legenda, render_cenas)."""
    tj = ler_json(b.caminho("tempos", "tempos.json"))
    cenas = ler_json(b.caminho("direcao", "cenas.json"))
    sobre = ler_json(b.caminho("direcao", "sobreposicoes.json"), []) or []
    frases_pt = tj["frases"]
    trad = traduzir_longo(b, idioma, [f["texto"] for f in frases_pt], textos_do_motion(cenas, sobre))
    f = subprojeto(b, idioma, texto_traduzido(frases_pt, trad["frases"], ler_json(b.caminho("roteiro.json"))["texto"]), destino)
    f.rodar("voz", etapas["voz"])
    f.rodar("tempos", etapas["tempos"])
    pal = ler_json(f.caminho("tempos", "tempos.json"))["palavras"]
    dur, dur_pt = ler_json(f.caminho("audio", "voz.json"))["duracao"], ler_json(b.caminho("audio", "voz.json"))["duracao"]
    pares = ancoras(frases_pt, trad["frases"], pal, dur_pt, dur)
    c2, s2 = direcao_no_idioma(cenas, sobre, pares, pal, trad["textos"])
    for arq in (b.pasta / "direcao").glob("*.json"):  # o resto da direção (ritmo, guias usados) vale igual
        if arq.name not in ("cenas.json", "sobreposicoes.json", "gancho.json"):
            shutil.copy2(arq, f.caminho("direcao", arq.name))
    gravar_json(f.caminho("direcao", "cenas.json"), c2)
    gravar_json(f.caminho("direcao", "sobreposicoes.json"), s2)
    gancho = ler_json(b.caminho("direcao", "gancho.json"), {}) or {}
    gravar_json(f.caminho("direcao", "gancho.json"), {**gancho, "fim": round(esticar(gancho.get("fim", 0.0), pares), 3)})
    # a mesma mídia do português (caminho absoluto): nada é buscado nem gerado de novo
    gravar_json(f.caminho("midia", "midia.json"), [{**m, "arquivo": str((b.pasta / m["arquivo"]).resolve())} if m.get("arquivo") else m
                                                  for m in ler_json(b.caminho("midia", "midia.json"), []) or []])
    for nome in ("legenda", "render_cenas"):
        f.rodar(nome, etapas[nome])
    log(f"  {idioma}: bloco {b.pasta.name} pronto ({dur:.1f} s; português {dur_pt:.1f} s)")
    return f


def versao_longa(p, idioma: str, etapas: dict) -> Path:
    """O vídeo longo inteiro no idioma: cada bloco do português vira um bloco no idioma (versao_do_bloco), os blocos são
    juntados e montados pelo caminho normal (blocos.etapa_juntar + montagem) num projeto ao lado, em
    <projeto>/idiomas/<xx>/, e o vídeo vai para saida/video_final_<xx>.mp4."""
    from ..producao import blocos
    from ..projeto import Projeto
    bs = blocos.ler(p)
    if not bs or any(b.get("estado") != "pronto" for b in bs):
        raise RuntimeError("IDIOMA_SEM_BLOCOS: a versão em outro idioma parte dos blocos prontos do vídeo em português. "
                           "Termine o vídeo em português (produção em blocos) e peça de novo.")
    g = Projeto(p.caminho("idiomas", idioma, "projeto.json").parent)
    g.m = {"versao_esquema": 1, "entrada": {**p.entrada, "idioma": idioma, "idiomas": None, "miniatura": False},
           "etapas": (g.m or {}).get("etapas", {}), "avisos": [], "custos": []}
    g.salvar()
    for b in bs:
        versao_do_bloco(Projeto(p.pasta / b["pasta"]), idioma, g.pasta / b["pasta"], etapas)
    gravar_json(g.caminho("blocos", "blocos.json"), {"blocos": bs})
    # o roteiro do projeto no idioma (a montagem lê as fontes e os créditos dele): o do português com o texto traduzido
    texto = "\n\n".join(ler_json(g.pasta / b["pasta"] / "roteiro.json")["texto"] for b in bs)
    gravar_json(g.caminho("roteiro.json"), {**(ler_json(p.caminho("roteiro.json"), {}) or {}), "idioma": idioma, "origem": "traducao",
                                            "texto": texto})
    g.caminho("roteiro.txt").write_text(texto, encoding="utf-8")  # vai para a pasta de saída junto do vídeo
    g.rodar("render_cenas", blocos.etapa_juntar, forcar=True)
    g.rodar("montagem", etapas["montagem"], forcar=True)
    destino = p.caminho("saida", f"video_final_{idioma}.mp4")
    shutil.copy2(g.caminho("saida", "video_final.mp4"), destino)
    log(f"  pronto: {destino.name}")
    return destino


def versoes_longas(p, pedidos: list[str] | None, etapas: dict) -> list[Path]:
    """Comando `motor_morph idiomas <projeto>`: o vídeo longo pronto em cada idioma pedido (ou nos marcados no projeto)."""
    pedidos = [x for x in (pedidos or p.entrada.get("idiomas") or []) if x != "pt"]
    for x in pedidos:
        if x not in IDIOMAS:
            raise ValueError(f"Idioma '{x}' não existe; escolha entre {', '.join(IDIOMAS)}.")
    if not pedidos:
        raise ValueError("Nenhum idioma pedido: marque inglês ou espanhol no projeto, ou passe --idiomas en,es.")
    return [versao_longa(p, x, etapas) for x in pedidos]
