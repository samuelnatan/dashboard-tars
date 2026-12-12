# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Edições manuais pela interface (telas 08, 10, 13, 14, 16, 19, 23): sem refazer o que não mudou.

Cada edição grava o artefato da etapa e atualiza o hash de saída dela; pelo hash encadeado,
só as etapas seguintes (e, na mídia, só a cena alterada) são refeitas na próxima execução.
"""
from __future__ import annotations

import re
import time
from pathlib import Path

from PIL import Image

from .legenda import estilo_legenda
from ..projeto import Projeto
from ..util import PLACAS, RAIZ, gravar_json, info_video, ler_json, placa, sha, sha_arquivo

PASTA_PROJETOS = RAIZ / "projetos"


# ---------------- mídia de uma cena (telas 13, 17, 19) ----------------

def _hash_midia(midia: list[dict]) -> str:
    return sha(repr([(r["n"], r.get("arquivo"), r["tipo"]) for r in midia]))  # mesma fórmula de etapa_midia


def atualizar_midia(pasta: Path, n: int, campos: dict) -> None:
    from .blocos import alvo
    pai, (pasta, n) = pasta, alvo(pasta, n)
    if pasta != pai and campos.get("arquivo"):  # o arquivo novo ficou na pasta do projeto principal
        campos = {**campos, "arquivo": str((pai / campos["arquivo"]).resolve())}
    arq = pasta / "midia" / "midia.json"
    midia = ler_json(arq, [])
    alvo = next((x for x in midia if x["n"] == n), None)
    if not alvo:
        raise ValueError("Cena não encontrada (rode a etapa Cenas antes).")
    if campos.get("arquivo") and "do_lugar" not in campos:  # troca à mão: o selo antigo ("gerada") não vale para o material novo
        cena = next((c for c in ler_json(pasta / "direcao" / "cenas.json", []) or [] if c.get("n") == n), {})
        campos = {**campos, "do_lugar": "lugar" if cena.get("lugar") else None}
    alvo.update(campos)
    gravar_json(arq, midia)
    p = Projeto(pasta)
    if p.m["etapas"].get("midia", {}).get("status") == "ok":
        p.m["etapas"]["midia"]["hash_saida"] = _hash_midia(midia)
        p.salvar()


def pelo_conteudo(arq: Path) -> Path:
    """escolhido.jpg → escolhido_<resumo>.jpg: o caminho muda quando o conteúdo muda, então o render (que assina pelo
    caminho) não reaproveita a cena antiga numa 2.ª troca com a mesma extensão (auditoria 14/11). Tira as trocas antigas."""
    alvo = arq.with_name(f"{arq.stem}_{sha_arquivo(arq)[:10]}{arq.suffix}")
    for velho in arq.parent.glob(f"{arq.stem}_*.*"):
        if velho != alvo:
            velho.unlink(missing_ok=True)
    arq.replace(alvo)
    return alvo


def buscar_material(provedor: str, q: str, video: bool) -> list[dict]:
    from .. import midia
    q = q.strip()[:120]
    if not q:
        raise ValueError("Escreva o que procurar.")
    fontes = {"pixabay": lambda: midia.bancos._pixabay(q, video, 12), "pexels": lambda: midia.bancos._pexels(q, video, 12),
              "wikimedia": lambda: midia.bancos._wikimedia(q, 12), "unsplash": lambda: midia.bancos._unsplash(q, 12),
              "europeana": lambda: midia.bancos._europeana(q, 12)}
    if provedor not in fontes:
        raise ValueError("Banco desconhecido.")
    return [c for c in fontes[provedor]() if c.get("miniatura")]


def usar_material(pasta: Path, n: int, c: dict) -> dict:
    """Baixa o candidato escolhido na tela e o coloca na cena (com origem, autor e licença registrados)."""
    from ..midia.bancos import baixar_da_tela, url_do_banco
    if not url_do_banco(c.get("arquivo_url"), str(c.get("provedor") or "")):
        raise ValueError("Material inválido.")
    if not c.get("confirmado"):
        raise ValueError("Confirme que conferiu a origem e os termos.")
    meio = "video" if c.get("meio") == "video" else "foto"
    d = pasta / "midia" / f"{n:03d}"
    d.mkdir(parents=True, exist_ok=True)
    arq = d / ("escolhido.mp4" if meio == "video" else "escolhido.jpg")
    baixar_da_tela(c["arquivo_url"], c["provedor"], arq)
    assinatura = None
    if meio == "foto":
        Image.open(arq).verify()
        from ..midia.reuso import repetida_na_tela
        assinatura, repetida = repetida_na_tela(pasta, n, arq)  # pela imagem, não pelo nome do arquivo (18/11)
        if repetida:
            arq.unlink(missing_ok=True)
            raise ValueError(repetida)
    elif not info_video(arq)["ok"]:
        arq.unlink(missing_ok=True)
        raise ValueError("O vídeo baixado não decodifica.")
    arq = pelo_conteudo(arq)
    atualizar_midia(pasta, n, {"tipo": "estoque", "meio": meio, "arquivo": str(arq.relative_to(pasta)), "motion": None, "dhash": assinatura,
                               "juiz": {"encaixe": "escolha manual", "observado": str(c.get("motivo") or "")[:300]},
                               "fonte": {k: c.get(k) for k in ("provedor", "id", "pagina", "autor", "licenca")}})
    return {"ok": True}


def instrucoes_externas(pasta: Path, d: dict) -> Path:
    """Alternativa manual da geração externa: um arquivo com o pedido de cada cena para gerar fora do MOTOR MORPH."""
    cenas = ler_json(pasta / "direcao" / "cenas.json")
    if not cenas:
        raise ValueError("Planeje as cenas (Direção visual) antes.")
    prop = d.get("proporcao") if d.get("proporcao") in ("16:9", "4:3", "1:1", "3:4", "9:16") else "16:9"
    saida = "vídeo" if d.get("saida") == "video" else "imagem"
    sel = set(d.get("cenas") or [c["n"] for c in cenas])
    linhas = [f"# Geração externa — {Projeto(pasta).entrada.get('titulo', pasta.name)}", "",
              f"Saída: {saida} · proporção {prop}. Nomeie cada arquivo com o número da cena (ex.: cena_03.png) e importe no MOTOR MORPH.", ""]
    for c in cenas:
        if c["n"] in sel:
            linhas += [f"## Cena {c['n'] + 1:02d} ({c['dur']:.1f} s)", f"Fala: {c['fala']}", f"O que mostrar: {c['descricao']}",
                       f"Prompt: {c.get('prompt_ia') or c['descricao']}", ""]
    arq = pasta / "saida" / "instrucoes_geracao_externa.md"
    arq.parent.mkdir(exist_ok=True)
    arq.write_text("\n".join(linhas), encoding="utf-8")
    return arq


def numero_da_cena(nome: str) -> int | None:
    m = re.search(r"(?:cena[_\- ]?)?(\d{1,4})", Path(nome).stem, re.I)
    return int(m.group(1)) - 1 if m else None


# ---------------- storyboard (tela 10) ----------------

def salvar_cena(pasta: Path, n: int, d: dict) -> dict:
    """Edita uma cena da direção. A mídia refaz só essa cena (a assinatura dela muda)."""
    from .blocos import alvo
    from .direcao import MODELOS_MOTION
    pasta, n = alvo(pasta, n)
    arq = pasta / "direcao" / "cenas.json"
    cenas = ler_json(arq)
    c = next((x for x in cenas or [] if x["n"] == n), None)
    if not c:
        raise ValueError("Cena não encontrada.")
    if "tipo" in d and c["tipo"] != "preto":  # a tela preta de fim não troca de material
        if d["tipo"] not in ("estoque", "ia", "motion"):
            raise ValueError("Material inválido.")
        c["tipo"] = d["tipo"]
        if "material" in c:  # painel dos vídeos longos: a cor da barra do tempo segue o material novo
            c["material"] = {"estoque": "video_real" if c.get("preferir_video", True) else "imagem_real", "ia": "imagem_gerada",
                             "motion": "motion_inteiro"}[c["tipo"]]
        if c["tipo"] == "motion" and not c.get("motion"):
            c["motion"] = {"modelo": "palavra_chave", "texto": c.get("frase_chave") or " ".join(c["fala"].split()[:5]), "evidencia": ""}
    for k, lim in (("descricao", 400), ("prompt_ia", 600), ("frase_chave", 80), ("funcao", 60)):
        if k in d:
            c[k] = str(d[k] or "").strip()[:lim]
    if "busca" in d:
        c["busca"] = [s.strip()[:80] for s in (d["busca"] if isinstance(d["busca"], list) else str(d["busca"]).split(",")) if s.strip()][:3]
    if "motion_texto" in d and c.get("motion") and c["motion"].get("modelo") in MODELOS_MOTION:
        c["motion"]["texto"] = str(d["motion_texto"] or "")[:120]
    c["estado"] = d.get("estado") if d.get("estado") in ("pendente", "aprovada", "rever") else c.get("estado", "pendente")
    gravar_json(arq, cenas)
    sobre = ler_json(pasta / "direcao" / "sobreposicoes.json", []) or []
    p = Projeto(pasta)
    if p.m["etapas"].get("direcao", {}).get("status") == "ok":
        p.m["etapas"]["direcao"]["hash_saida"] = sha(repr((cenas, sobre)))
        hist = p.m.setdefault("historico", [])
        hist.append({"quando": time.strftime("%Y-%m-%d %H:%M"), "o_que": f"cena {n + 1} editada no storyboard",
                     "campos": sorted(k for k in d if k != "estado")})
        p.salvar()
    return {"ok": True}


def aprovar_storyboard(pasta: Path) -> dict:
    p = Projeto(pasta)
    cenas = ler_json(pasta / "direcao" / "cenas.json")
    if not cenas:
        raise ValueError("Não há storyboard ainda.")
    p.m.setdefault("aprovacoes", {})["storyboard"] = {"hash": sha(repr(cenas)), "quando": time.strftime("%Y-%m-%d %H:%M:%S"), "por": "humano"}
    p.salvar()
    return {"ok": True}


# ---------------- legendas editadas (tela 14) ----------------

def _t_srt(s: str) -> float:
    h, m, rest = s.strip().replace(".", ",").split(":")
    seg, ms = rest.split(",")
    return int(h) * 3600 + int(m) * 60 + int(seg) + int(ms) / 1000


def ler_srt(texto: str) -> list[dict]:
    segs = []
    for bloco in re.split(r"\n\s*\n", texto.replace("\r", "").strip()):
        linhas = [l for l in bloco.split("\n") if l.strip()]
        i = next((k for k, l in enumerate(linhas) if "-->" in l), None)
        if i is None:
            continue
        a, b = linhas[i].split("-->")
        segs.append({"ini": round(_t_srt(a), 3), "fim": round(_t_srt(b.split()[0]), 3), "texto": " ".join(linhas[i + 1:])})
    return segs


def validar_segmentos(segs: list[dict], duracao: float | None) -> list[dict]:
    out, ultimo = [], 0.0
    for k, s in enumerate(segs[:5000], 1):
        ini, fim, txt = float(s["ini"]), float(s["fim"]), " ".join(str(s.get("texto") or "").split())[:200]
        if not txt:
            continue
        if ini < 0 or fim <= ini:
            raise ValueError(f"Segmento {k}: tempo inválido (início {ini:.2f} s, fim {fim:.2f} s).")
        if ini < ultimo - 0.001:
            raise ValueError(f"Segmento {k} começa antes do fim do anterior ({ini:.2f} s < {ultimo:.2f} s).")
        if duracao and ini >= duracao:
            raise ValueError(f"Segmento {k} começa depois do fim da narração ({duracao:.1f} s).")
        out.append({"ini": round(ini, 3), "fim": round(min(fim, duracao or fim), 3), "texto": txt})
        ultimo = fim
    return out


def palavras_de_segmentos(segs: list[dict]) -> tuple[list[dict], list[list[int]]]:
    """Cada segmento vira um grupo; o tempo das palavras é repartido pelo tamanho de cada uma."""
    pal, grupos = [], []
    for s in segs:
        ws = s["texto"].split()
        peso = [len(w) + 1 for w in ws]
        tot, t = sum(peso), s["ini"]
        g = []
        for w, pz in zip(ws, peso):
            d = (s["fim"] - s["ini"]) * pz / tot
            g.append(len(pal))
            pal.append({"t": w, "ini": round(t, 3), "fim": round(t + d, 3)})
            t += d
        grupos.append(g)
    return pal, grupos


def previa_legenda(lc: dict) -> Path:
    """Clipe de 3 s com o estilo de legenda escolhido, renderizado na GPU sobre uma foto de teste (prévia real, tela 25)."""
    import numpy as np
    from ..estilos import ESTILOS
    from .legenda import grupos
    from .render import FONTES
    from ..util import ffmpeg_exe, rodar_gpu
    pasta = RAIZ / "cache" / "previas"
    pasta.mkdir(parents=True, exist_ok=True)
    destino = pasta / f"leg_{sha(repr(sorted(lc.items())))[:16]}.mp4"
    if destino.exists():
        return destino
    foto = pasta / "fundo_legenda.jpg"
    if not foto.exists():  # pôr do sol sintético: fundo claro e escuro na mesma imagem testa a leitura
        y = np.linspace(0, 1, 1080)[:, None, None]
        img = (np.array([250, 170, 90]) * (1 - y) + np.array([40, 30, 70]) * y) * np.ones((1080, 1920, 3))
        Image.fromarray(img.astype(np.uint8)).save(foto, quality=92)
    pal = [{"t": w, "ini": round(0.25 + k * 0.42, 2), "fim": round(0.25 + k * 0.42 + 0.38, 2)}
           for k, w in enumerate("A criação começa com uma ideia.".split())]
    est = ESTILOS["documentario"]
    leg = {"modo": "palavra", "cor": lc.get("cor") or "#FFFFFF", "destaque": lc.get("destaque") or "#FFD84D", "estilo": estilo_legenda(lc.get("estilo")),
           "tamanho": lc.get("tamanho", "medio"), "posicao": lc.get("posicao", "inferior"), "margem": lc.get("margem", 0.5),
           "palavras": pal, "grupos": grupos(pal)}
    trab = destino.with_suffix(".json")
    gravar_json(trab, {"ffmpeg": ffmpeg_exe(), "grade": est["grade"], "paleta": est["paleta"], "fontes": FONTES, "legenda": leg, "mbps": 8,
                       "cenas": [{"n": 0, "meio": "foto", "arquivo": str(foto), "motion": None, "quadros": 90, "f0": 0, "destino": str(destino)}]})
    rodar_gpu("render_gpu.py", trab)
    return destino


def previa_mixagem(pasta: Path) -> Path:
    """Ouvir mixagem (tela 26): os primeiros 30 s da narração com a música e os ajustes atuais, mixados na GPU."""
    from .montagem import escolher_musica, passo_mixar
    from ..util import rodar_gpu, run_ffmpeg
    p = Projeto(pasta)
    voz = pasta / "audio" / "narracao.wav"
    if not voz.exists():
        raise ValueError("Gere a narração antes de ouvir a mixagem.")
    musica = escolher_musica(p, online=False)  # a prévia não baixa faixa
    if not musica:
        raise ValueError("Escolha uma faixa (ou ligue a música de fundo) antes.")
    d = pasta / "montagem"
    d.mkdir(exist_ok=True)
    trecho, mus, saida = d / "previa_voz.wav", d / "previa_musica.wav", d / "previa_mix.wav"
    run_ffmpeg(["-i", str(voz), "-t", "30", "-c:a", "pcm_s16le", str(trecho)])  # só recorta e decodifica
    run_ffmpeg(["-i", str(musica), "-t", "30", "-vn", "-c:a", "pcm_s16le", str(mus)])
    rodar_gpu("audio_gpu.py", *passo_mixar(p, trecho, mus, saida))  # a mesma mistura do vídeo final
    return saida


def registro_tecnico(pasta: Path) -> dict:
    """O que cada etapa realmente usou (modelos, serviços, executores), para a fila e a revisão."""
    m = Projeto(pasta).m
    e = m["entrada"]
    voz = ler_json(pasta / "audio" / "voz.json") or {}
    midia = ler_json(pasta / "midia" / "midia.json") or []
    provedores: dict = {}
    for x in midia:
        k = (x.get("fonte") or {}).get("provedor") or x.get("tipo")
        provedores[k] = provedores.get(k, 0) + 1
    llm: dict = {}
    for c in m.get("custos", []):
        k = (c["etapa"].split(".")[0], c.get("modelo"))
        llm[k] = llm.get(k, 0) + 1
    return {"etapas": {k: {"status": v.get("status"), "segundos": v.get("segundos")} for k, v in m.get("etapas", {}).items()},
            "ia": [{"area": a, "modelo": mo, "chamadas": n} for (a, mo), n in llm.items()],
            "voz": {k: voz.get(k) for k in ("provedor", "perfil", "engine", "partes", "duracao")} if voz else None,
            "materiais": provedores, "estilo_motion": (e.get("motion") or {}).get("estilo"),
            "gpu": f"{(PLACAS.get(placa() or '') or {}).get('nome', 'sem placa compatível')} · Whisper/áudio em PyTorch",
            "skills": e.get("skills"), "revisao": e.get("revisao", "pendencias")}


# ---------------- predefinições e instruções (telas 16 e 23) ----------------

PREDEF_PADRAO = [
    {"id": "documentario", "nome": "Documentário narrado", "descricao": "Estilo documental, narrativa em voz e imagens reais.", "fixa": True,
     "valores": {"caracteres": 10000, "voz": "vozlab", "ritmo": {"motion_pct": 15, "cada_s": 12, "dur_s": 2, "modo": "sobre", "ritmo": "padrao"},
                 "legenda_cfg": {"estilo": "classica"}}},
    {"id": "misto", "nome": "Vídeo misto com motion", "descricao": "Combina cenas reais, motion e elementos visuais.", "fixa": True,
     "valores": {"caracteres": 10000, "voz": "vozlab", "ritmo": {"motion_pct": 40, "cada_s": 5, "dur_s": 2, "modo": "sobre", "ritmo": "rapido"},
                 "legenda_cfg": {"estilo": "faixa"}, "motion": {"estilo": "mg15.12-aurora-glass"}}},
    {"id": "explicacao", "nome": "Explicação em motion", "descricao": "Animações e elementos gráficos para explicar ideias.", "fixa": True,
     "valores": {"caracteres": 8000, "voz": "vozlab", "ritmo": {"motion_pct": 70, "cada_s": 9, "dur_s": 6, "modo": "cena", "ritmo": "padrao"},
                 "legenda_cfg": {"estilo": "karaoke"}, "motion": {"estilo": "code2mp4.tech"}}},
    {"id": "cinematico", "nome": "Mistério cinematográfico", "descricao": "Ritmo lento, pouca animação, legenda de impacto.", "fixa": True,
     "valores": {"caracteres": 12000, "voz": "vozlab", "ritmo": {"motion_pct": 20, "cada_s": 15, "dur_s": 3, "modo": "sobre", "ritmo": "lento"},
                 "legenda_cfg": {"estilo": "grande"}, "motion": {"estilo": "code2mp4.cinematic"}}},
]
CHAVES_PREDEF = ("caracteres", "voz", "voz_perfil", "voz_cfg", "ritmo", "legenda", "legenda_cfg", "motion", "motion_direcao",
                 "musica_cfg", "revisao", "estilo", "camera", "edicao_intensidade")


def _arq(nome: str) -> Path:
    return RAIZ / "biblioteca" / nome


def predefinicoes() -> list[dict]:
    return PREDEF_PADRAO + (ler_json(_arq("predefinicoes.json"), []) or [])


def salvar_predefinicao(d: dict, entrada: dict, escopo: str | None = None, alvo: str | None = None) -> dict:
    valores = {k: entrada[k] for k in CHAVES_PREDEF if k in entrada and k != "caracteres"}
    if entrada.get("chars_alvo"):
        valores["caracteres"] = entrada["chars_alvo"]
    return salvar_predefinicao_valores(d.get("nome"), d.get("descricao"), valores, escopo, alvo)


def salvar_predefinicao_valores(nome, descricao, valores: dict, escopo: str | None = None, alvo: str | None = None) -> dict:
    """Mesmo nome atualiza a cópia própria; as fixas nunca mudam. escopo: biblioteca | projeto (alvo=nome) | canal (alvo=estilo)."""
    nome = str(nome or "").strip()[:60]
    if not nome:
        raise ValueError("Dê um nome à predefinição.")
    if any(x["nome"] == nome for x in PREDEF_PADRAO):
        raise ValueError("Esse nome é de uma predefinição pronta; escolha outro.")
    valores = {k: v for k, v in dict(valores).items() if k in CHAVES_PREDEF}
    lista = [x for x in (ler_json(_arq("predefinicoes.json"), []) or []) if x["nome"] != nome]
    item = {"id": "u_" + sha(nome)[:8], "nome": nome, "descricao": str(descricao or "")[:140], "valores": valores}
    if escopo in ("projeto", "canal") and alvo:
        item.update(escopo=escopo, alvo=str(alvo)[:120])
    lista.append(item)
    _arq("x").parent.mkdir(exist_ok=True)
    gravar_json(_arq("predefinicoes.json"), lista)  # biblioteca local: não inclui chaves, arquivos nem aprovações
    return {"ok": True, "id": item["id"]}


def remover_predefinicao(pid: str) -> dict:
    lista = [x for x in (ler_json(_arq("predefinicoes.json"), []) or []) if x["id"] != pid]
    gravar_json(_arq("predefinicoes.json"), lista)
    return {"ok": True}


def instrucoes_salvas() -> list[dict]:
    return ler_json(_arq("instrucoes.json"), []) or []


def salvar_instrucao(d: dict) -> dict:
    nome, texto = str(d.get("nome") or "").strip()[:60], str(d.get("texto") or "").strip()[:1000]
    if not nome or not texto:
        raise ValueError("Dê um nome e escreva a instrução.")
    lista = [x for x in instrucoes_salvas() if x["nome"] != nome] + [{"nome": nome, "texto": texto}]
    _arq("x").parent.mkdir(exist_ok=True)
    gravar_json(_arq("instrucoes.json"), lista)
    return {"ok": True}


def remover_instrucao(nome: str) -> dict:
    """Ajustes › Instruções salvas › Remover (achado T054)."""
    lista = instrucoes_salvas()
    if not any(x["nome"] == nome for x in lista):
        raise ValueError("Instrução não encontrada.")
    gravar_json(_arq("instrucoes.json"), [x for x in lista if x["nome"] != nome])
    return {"ok": True}


def sugerir_tom(referencias: list[str], briefing: str = "") -> dict:
    """Tom, estrutura e público a partir das referências; sem referência, a partir do título e do pedido (contrato F02)."""
    from ..llm import perguntar
    refs = [r[:5000] for r in referencias if r and r.strip()][:3]
    if not refs and not briefing.strip():
        raise ValueError("Escreva o título ou cole uma referência.")
    base = "Leia os roteiros de referência" if refs else "Leia o título e o pedido do vídeo"
    r = perguntar(f"{base} e descreva, em português, o tom e o gênero em até 12 palavras, a estrutura em até "
                  "8 palavras e o público em até 8 palavras. Não copie frases.\n\n" +
                  ("\n\n".join(f"--- referência {i} ---\n{t}" for i, t in enumerate(refs, 1)) if refs else briefing[:2000]),
                  {"type": "object", "properties": {"tom": {"type": "string"}, "estrutura": {"type": "string"}, "publico": {"type": "string"}},
                   "required": ["tom", "estrutura", "publico"]}, etapa="roteiro.tom", timeout=300)
    return r


# ---------------- projetos (tela 08) ----------------

def renomear(pasta: Path, titulo: str) -> dict:
    titulo = str(titulo or "").strip()[:120]
    if not titulo:
        raise ValueError("Escreva o novo nome.")
    p = Projeto(pasta)
    p.m["nome_exibicao"] = titulo  # entrada.titulo fica: ele entra no hash do roteiro e mudar regeraria o texto aprovado
    p.salvar()
    return {"ok": True}


def duplicar(pasta: Path) -> str:
    """Novo projeto com as mesmas configurações; arquivos de origem e resultados não são copiados."""
    e = dict(Projeto(pasta).entrada)
    e["titulo"] = (e.get("titulo") or "Projeto") + " (cópia)"
    for k in ("audio_importado", "video_local", "video_url", "cortes_aprovados", "legenda_edicao", "transcricao_fonte", "legenda_fonte_versao"):
        e.pop(k, None)
    return Projeto.criar(e).pasta.name


def arquivar(pasta: Path, sim: bool) -> dict:
    p = Projeto(pasta)
    p.m["arquivado"] = bool(sim)
    p.salvar()
    return {"ok": True}


def historico(pasta: Path) -> list[dict]:
    m = Projeto(pasta).m
    itens = [{"quando": v.get("quando"), "o_que": f"aprovado: {k}"} for k, v in (m.get("aprovacoes") or {}).items()]
    itens += m.get("historico", [])
    return sorted(itens, key=lambda x: x.get("quando") or "", reverse=True)[:50]
