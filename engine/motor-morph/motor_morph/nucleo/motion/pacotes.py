# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Pacotes de motion (docs/MOTION-PACOTES.md): cenas-modelo fiéis a cada repositório, gravadas no motor HTML.

Cada estilo da Biblioteca com pasta em motion_pacotes/<id>/ deixa de ser a aproximação nativa da GPU e passa a usar
as próprias cenas: o diretor de motion lê a ficha (quando usar, campos, exemplo) e o motor grava a cena com o texto
do roteiro. Aqui também mora o validador (python -m motor_morph pacote <id>), que grava tudo em 16:9 e 9:16, aponta
texto fora da tela e quadro parado, monta a folha de conferência e a prévia de 5 s.
"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path

from ..util import FPS, PROGRAMA, RAIZ, codificador, ffmpeg_exe, gravar_json, ler_json, log, sha

PASTA = RAIZ / "motion_pacotes"
PREVIAS_LEVES = PROGRAMA / "motion_pacotes" / "_previas"  # prévias leves (pasta "_": não é estilo); sem demonstrações pagas
NOMES_MINIMOS = ("titulo", "numero", "lista", "citacao", "comparacao", "linha_do_tempo", "rotulo", "destaque")


def _arq(estilo_id: str) -> Path | None:
    """A descrição do estilo na pasta: pacote.json, ou estilo.json (o que ferramentas/nova_gaveta.py cria)."""
    sid = str(estilo_id or "")
    if not sid or "/" in sid or "\\" in sid or sid.startswith("."):
        return None
    return next((a for n in ("pacote.json", "estilo.json") if (a := PASTA / sid / n).is_file()), None)


def pacote(estilo_id: str) -> dict | None:
    arq = _arq(estilo_id)
    if not arq:
        return None
    p = ler_json(arq)
    p["_pasta"] = arq.parent
    # variações criadas com o uso (motor_morph/nucleo/motion/variacoes.py): mesmo contrato da cena original, outro arquivo
    base = {c["nome"]: c for c in p.setdefault("cenas", [])}  # pacote recém-criado pelo Mímico ainda sem cenas
    # variacoes.json = aprovadas (no git); variacoes_uso.json = criadas pela produção neste PC (fora do git)
    p["cenas"] += [{**base[v["base"]], **v} for nome in ("variacoes.json", "variacoes_uso.json")
                   for v in (ler_json(arq.parent / nome, {}) or {}).get("cenas", []) if v.get("base") in base]
    return p


def _fonte_edicao(estilo_id: str) -> tuple[dict | None, Path | None]:
    """Dados (com 'edicao') e pasta da identidade de edição do pacote em motion_pacotes/. Sem pacote: (None, None)."""
    p = pacote(estilo_id)
    return (p, p["_pasta"]) if p else (None, None)


def config_edicao(estilo_id: str) -> dict | None:
    return ((_fonte_edicao(estilo_id)[0] or {}).get("edicao")) or None


def pasta_edicao(estilo_id: str) -> Path | None:
    return _fonte_edicao(estilo_id)[1]


def existe(estilo_id: str) -> bool:
    return pacote(estilo_id) is not None


def listar() -> list[str]:
    return sorted(d.name for d in PASTA.iterdir() if d.is_dir() and _arq(d.name)) if PASTA.exists() else []


def menu(estilo_id: str) -> list[dict]:
    """Fichas no formato que o diretor (motor_html.dirigir) já entende."""
    p = pacote(estilo_id)
    if not p:
        return []
    return [{"nome": c["nome"], "quando": c["quando"], "props": json.dumps(c["campos"], ensure_ascii=False),
             "exemplo": c.get("exemplo") or {}, "dur_s": c.get("dur_s", 5), "cobre": bool(c.get("cobre", True)),
             "modelos": c.get("modelos") or [], "slots": True, "usa_foto": False} for c in p["cenas"] if not c.get("base")]


# Índice curto do catálogo (meta final: IA barata, mesma qualidade): uma linha por cena, que cabe no contexto de
# qualquer IA; a ficha inteira (campos, limites de letras, exemplo) sai só por id. A cena pode trazer "papel" e
# "nao_usar" no pacote.json; sem eles, valem os do tipo de motion que ela declara em "modelos".
PAPEL = {"palavra_chave": "ênfase", "titulo": "abertura de bloco", "numero": "dado", "data": "dado no tempo", "lista": "enumeração",
         "citacao": "voz de alguém", "comparacao": "contraste", "local": "onde"}
NAO_USAR = {"palavra_chave": "fala com número, data ou lista (use a cena do dado)", "titulo": "meio de explicação",
            "numero": "fala sem número", "data": "fala sem data", "lista": "menos de 3 itens na fala", "citacao": "ninguém é citado",
            "comparacao": "sem os dois valores", "local": "fala sem lugar"}


def _palavras_da_cena(c: dict) -> str:
    """De quantas a quantas palavras a cena leva, pelos limites escritos nos campos ("até 22 letras", "3 a 4 itens")."""
    lo = hi = 0
    for desc in (str(d) for d in c.get("campos", {}).values()):
        letras = int(m.group(1)) if (m := re.search(r"até (\d+) letras", desc)) else 24
        varios = re.search(r"(\d+) a (\d+) (?:itens|marcos)", desc)
        hi += (int(varios.group(2)) if varios else 1) * max(1, round(letras / 6))
        lo += 0 if "opcional" in desc else int(varios.group(1)) if varios else 1
    return f"{max(1, lo)}–{max(1, lo, min(18, hi))} palavras"


def indice(estilo_id: str) -> list[dict]:
    """Uma entrada por cena do estilo: id, papel na narrativa, tela, faixa de palavras, para que serve e quando não usar."""
    out = []
    for c in (pacote(estilo_id) or {}).get("cenas", []):
        if c.get("base"):  # a versão de cada cena é escolhida depois, pelo uso (variacoes.py)
            continue
        tipos = c.get("modelos") or []
        out.append({"id": c["nome"], "papel": c.get("papel") or " / ".join(dict.fromkeys(PAPEL.get(t, t) for t in tipos)) or "apoio",
                    "tela": "inteira" if c.get("cobre", True) else "por cima", "palavras": _palavras_da_cena(c), "serve": c["quando"],
                    "nao_usar": c.get("nao_usar") or next((NAO_USAR[t] for t in tipos if t in NAO_USAR), "-")})  # o do tipo principal da cena
    return out


def indice_texto(estilo_id: str) -> str:
    """O índice como vai para a IA: uma linha por cena."""
    return "\n".join(f"{x['id']} | {x['papel']}, tela {x['tela']} | {x['palavras']} | serve: {x['serve']} | não usar: {x['nao_usar']}"
                     for x in indice(estilo_id))


def detalhe(estilo_id: str, nome: str) -> dict:
    """A ficha inteira de UMA cena. Estilo ou id que não existe é recusado com a lista dos que existem: nunca adivinhado."""
    p = pacote(estilo_id)
    if not p:
        raise ValueError(f"O estilo de motion '{estilo_id}' não existe. Os que existem: {', '.join(listar())}.")
    c = next((c for c in p["cenas"] if c["nome"] == nome and not c.get("base")), None)
    if not c:
        raise ValueError(f"A cena '{nome}' não existe no estilo {estilo_id}. As que existem: "
                         f"{', '.join(x['nome'] for x in p['cenas'] if not x.get('base'))}.")
    return {"id": c["nome"], "tela": "inteira" if c.get("cobre", True) else "por cima", "dur_s": c.get("dur_s", 5),
            "modelos": c.get("modelos") or [], "serve": c["quando"], "campos": c["campos"], "exemplo": c.get("exemplo") or {}}


def servem(estilo_id: str, modelo: str | None, inteira: bool) -> list[dict]:
    """As cenas do estilo que DECLARAM o tipo de motion e servem à tela (inteira ou por cima). O cartão de item
    ("titulo") aceita também a cena de palavra-chave. Sem tipo (None): todas as da tela."""
    aceitos = {modelo, "palavra_chave"} if modelo == "titulo" else {modelo}
    return [c for c in (pacote(estilo_id) or {}).get("cenas", []) if not c.get("base") and bool(c.get("cobre", True)) == inteira
            and (modelo is None or aceitos & set(c.get("modelos") or []))]


def cena(estilo_id: str, nome: str) -> dict | None:
    p = pacote(estilo_id)
    c = next((c for c in (p or {}).get("cenas", []) if c["nome"] == nome), None)
    return {**c, "html": str(p["_pasta"] / c["arquivo"])} if c else None


def escolher(estilo_id: str, modelo: str, inteira: bool, usadas: dict, motion: dict | None = None) -> dict | None:
    """Sem diretor: a cena que DECLARA o tipo de motion, alternando entre as que servem. Com `motion`, só a cena que o
    dado da direção consegue preencher (a de três tempos não aceita um texto só). Sem cena que sirva: None, e o motion
    fica com o desenho nativo. Antes caía em qualquer cena da mesma tela, em rodízio: a citação ia parar no campo do
    número (14/11: id que não existe é recusado, nunca adivinhado)."""
    opcoes = [c for c in servem(estilo_id, modelo, inteira) if motion is None or campos_ok(campos_do_motion(motion, c), c)]
    if not opcoes:
        return None
    k = usadas.get((estilo_id, modelo, inteira), 0)
    usadas[(estilo_id, modelo, inteira)] = k + 1
    return cena(estilo_id, opcoes[k % len(opcoes)]["nome"])


def campos_do_motion(m: dict, c: dict) -> dict:
    """Campos da cena a partir do motion decidido pela direção (quando o diretor de motion não respondeu)."""
    mod = m.get("modelo")
    out = {}
    for k in c.get("campos", {}):
        v = {"valor": m.get("valor"), "rotulo": m.get("rotulo"), "texto": m.get("texto"), "autor": m.get("autor"),
             "titulo": m.get("texto") or m.get("rotulo"), "itens": m.get("itens"), "a": m.get("rotulo"), "b": m.get("rotulo_b"),
             "valor_a": m.get("valor"), "valor_b": m.get("valor_b"), "local": m.get("texto"), "subtitulo": m.get("rotulo")}.get(k)
        if v:
            out[k] = v
    if mod and not out:
        out = {k: m.get("texto") or "" for k in list(c.get("campos", {}))[:1]}
    return out


def campos_ok(campos: dict, c: dict) -> bool:
    """Todo campo que não é opcional na ficha da cena veio preenchido (cena sem texto sairia como enfeite vazio)."""
    return all((v := campos.get(k)) and (not isinstance(v, str) or v.strip()) for k, desc in c.get("campos", {}).items() if "opcional" not in str(desc))


def dados(campos: dict, largura: int, altura: int, alpha: bool, cores: list | None = None) -> dict:
    return {"campos": campos, "cores": cores if cores and len(cores) == 6 else None, "alpha": alpha}


# ---------------- validador ----------------

def _job(cenas: list[dict], trabalho: Path) -> list[dict]:
    from . import motor_html
    gravar_json(trabalho, {"chrome": motor_html.chrome(), "ffmpeg": ffmpeg_exe(), "codificador": codificador(), "fps": FPS, "cenas": cenas})
    import subprocess
    p = subprocess.run([motor_html.node(), str(PROGRAMA / "motor_html" / "render.mjs"), str(trabalho)], capture_output=True,
                       text=True, encoding="utf-8", errors="replace", timeout=3 * 3600)
    linhas = [json.loads(l) for l in p.stdout.splitlines() if l.startswith("{")]
    erros = [l for l in p.stderr.splitlines() if l.strip() and not l.lstrip().startswith("at ")]
    if p.returncode not in (0, 3) or not linhas:  # 3 = alguma cena falhou (cada uma tem sua linha com o erro)
        raise RuntimeError("motor HTML falhou: " + " | ".join(erros[-8:]))
    for l in linhas:
        l["erros_pagina"] = [e for e in erros if e.startswith("erro na cena") or e.startswith("faltando na cena")]
    return linhas


def _quadros(video: Path, tempos: list[float], largura: int) -> list:
    from PIL import Image
    import io
    import subprocess
    out = []
    for t in tempos:
        p = subprocess.run([ffmpeg_exe(), "-v", "error", "-ss", f"{t:.2f}", "-i", str(video), "-frames:v", "1",
                            "-vf", f"scale={largura}:-2", "-f", "image2pipe", "-c:v", "mjpeg", "-"], capture_output=True)
        out.append(Image.open(io.BytesIO(p.stdout)).convert("RGB") if p.stdout else Image.new("RGB", (largura, largura * 9 // 16)))
    return out


def _parado(quadros: list) -> bool:
    from PIL import ImageChops
    return all(ImageChops.difference(quadros[i], quadros[i + 1]).getbbox() is None for i in range(1, len(quadros) - 1))


# ---------------- leitura do texto na imagem final (OCR na GPU) ----------------

OCR_FRACOES = (0.45, 0.70, 0.92)  # momentos da cena em que o quadro é lido
OCR_ALTURA_MIN = 34.0             # px, altura da caixa da palavra com o lado menor = 1080 (equivale a corpo de 40 px)
OCR_BORDA = 0.02                  # 2,5% do lado menor (regra do DOM) menos 0,5% de folga: a caixa do OCR erra alguns px
OCR_CONF = 0.3                    # confiança mínima do EasyOCR para contar a palavra


def _norm(s: str) -> str:
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFKD", str(s).lower()) if c.isalnum() and ord(c) < 128)


def palavras_roteiro(campos) -> list[str]:
    """Palavras (normalizadas, 3+ caracteres) de todos os campos de uma cena: texto, listas, números."""
    if isinstance(campos, dict):
        campos = list(campos.values())
    if isinstance(campos, (list, tuple)):
        return list(dict.fromkeys(p for c in campos for p in palavras_roteiro(c)))
    return [n for n in (_norm(p) for p in str(campos).split()) if len(n) >= 3]


def _casa(lido: str, roteiro: list[str]) -> str | None:
    """A palavra do roteiro que a leitura representa (aceita pequenas diferenças de leitura do OCR)."""
    from difflib import SequenceMatcher
    n = _norm(lido)
    if len(n) < 3:
        return None
    for r in roteiro:
        if n == r or (len(n) >= 4 and len(r) >= 4 and (n in r or r in n) and min(len(n), len(r)) >= 0.7 * max(len(n), len(r))) \
                or (len(n) >= 4 and len(r) >= 4 and SequenceMatcher(None, n, r).ratio() >= 0.8):
            return r
    return None


def avaliar_ocr(lidos: dict, roteiro: list[str], t: float) -> tuple[list[dict], list[str]]:
    """lidos: {"w", "h", "palavras": [[x0, y0, x1, y1, texto, conf]]} de um quadro. Só conta o que pertence ao roteiro.
    Devolve (palavras do roteiro lidas com altura normalizada a 1080, problemas)."""
    w, h = lidos["w"], lidos["h"]
    esc, m = 1080 / min(w, h), min(w, h) * OCR_BORDA
    achadas, problemas = [], []
    for x0, y0, x1, y1, texto, conf in lidos["palavras"]:
        if conf < OCR_CONF:
            continue
        for token in texto.split():
            r = _casa(token, roteiro)
            if not r:
                continue
            alt = (y1 - y0) * esc
            achadas.append({"t": round(t, 2), "palavra": r, "lido": token, "altura_px": round(alt), "conf": round(conf, 2)})
            if alt < OCR_ALTURA_MIN:
                problemas.append(f"texto pequeno (OCR): {r} {round(alt)}px em {t:.1f}s")
            f = 0.08 * (y1 - y0)  # o EasyOCR alarga a caixa em ~10% da altura de cada lado: mede-se a letra, não a folga
            if x0 + f < m or y0 + f < m or x1 - f > w - m or y1 - f > h - m:
                problemas.append(f"texto na borda (OCR): {r} em x {round(x0)}–{round(x1)}, y {round(y0)}–{round(y1)} (tela {w}x{h}) em {t:.1f}s")
    return achadas, list(dict.fromkeys(problemas))


def _quadros_ocr(video: Path, dur: float, pasta: Path) -> list[tuple[float, Path]]:
    """3 quadros em tamanho original (decodificação na GPU, um só ffmpeg por vídeo; o corte do JPG é leve)."""
    import subprocess
    ts = [round(dur * f, 2) for f in OCR_FRACOES]
    arqs = [pasta / f"{video.stem}_{k}.jpg" for k in range(len(ts))]
    cmd = [ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y"]
    for t in ts:
        cmd += ["-hwaccel", "d3d11va", "-ss", f"{t:.2f}", "-i", str(video)]
    for k, a in enumerate(arqs):
        cmd += ["-map", f"{k}:v:0", "-frames:v", "1", "-q:v", "2", str(a)]
    subprocess.run(cmd, capture_output=True, timeout=120)
    return [(t, a) for t, a in zip(ts, arqs) if a.exists()]


def ler_texto_ocr(jobs: list[dict], teste: Path) -> tuple[dict, dict]:
    """Uma chamada da GPU por pacote. jobs: os da gravação (destino, quadros, dados). Devolve ({nome: {...}}, resumo)."""
    from ..util import ErroGPU, rodar_gpu
    t0 = time.time()
    pasta = teste / "ocr"
    pasta.mkdir(exist_ok=True)
    quadros, tempos = [], {}
    for j in jobs:
        v = Path(j["destino"])
        if not v.exists():
            continue
        for t, a in _quadros_ocr(v, j["quadros"] / FPS, pasta):
            quadros.append({"id": a.name, "arq": str(a)})
            tempos[a.name] = (v.stem, t)
    entrada, saida = pasta / "entrada.json", pasta / "saida.json"
    gravar_json(entrada, {"quadros": quadros})
    try:
        saida.unlink(missing_ok=True)
        rodar_gpu("qc_gpu.py", "ocr", str(entrada), str(saida), timeout=1800, tentativas=3)
    except ErroGPU as e:
        if "ERRO_GPU" not in str(e) and "não encontrado" not in str(e):
            raise
        log(f"OCR pulado: GPU indisponível ({str(e)[-160:]})")
        return {}, {"pulado": "GPU indisponível: texto não lido por OCR (sem alternativa no processador)"}
    lidos = ler_json(saida)["quadros"]
    por_cena = {Path(j["destino"]).stem: j for j in jobs}
    out = {}
    for qid, (nome, t) in tempos.items():
        roteiro = palavras_roteiro(por_cena[nome]["dados"]["campos"])
        ach, prob = avaliar_ocr(lidos[qid], roteiro, t)
        o = out.setdefault(nome, {"roteiro": roteiro, "lidas": [], "problemas": []})
        o["lidas"] += ach
        o["problemas"] += prob
    for o in out.values():
        o["palavras_lidas"] = len({a["palavra"] for a in o["lidas"]})
        o["menor_altura_px"] = min((a["altura_px"] for a in o["lidas"]), default=None)
    return out, {"quadros": len(quadros), "segundos": round(time.time() - t0, 1)}


PALAVRA_LONGA = 14  # palavra longa de teste: o validador testa uma palavra deste tamanho em todo campo de texto


def no_limite(exemplo: dict, campos: dict) -> dict:
    """O exemplo da cena esticado até o limite de letras de cada campo ("até N letras"), com uma palavra longa: é o texto
    que a produção escreve. Com o exemplo curto o validador aprovava a etiqueta que saía cortada e a palavra que partia
    entre linhas com o texto de verdade (caso real, 17/11). Número, lista e campo sem limite ficam como estão."""
    out = dict(exemplo or {})
    for k, desc in (campos or {}).items():
        v, m = out.get(k), re.search(r"até (\d+) letras", str(desc))
        if not (isinstance(v, str) and v.strip() and m) or re.search(r"\d", v):
            continue
        n, ps = int(m.group(1)), v.split()
        i = max(range(len(ps)), key=lambda j: len(ps[j]))
        if len(ps[i]) < PALAVRA_LONGA and ps[i].isalpha():
            ps[i] = (ps[i] * PALAVRA_LONGA)[:PALAVRA_LONGA]
        txt = ps[0][:n]
        for w in ps[1:] + ps * 4:  # o exemplo e depois as palavras dele que ainda cabem, até o limite (sem cortar palavra)
            if len(txt) + 1 + len(w) <= n:
                txt += " " + w
        out[k] = txt
    return out


def validar(estilo_id: str, so: list[str] | None = None, original: bool = False) -> dict:
    """Grava as cenas (16:9 e 9:16), confere e monta folha.jpg + previa.mp4. Devolve o relatório."""
    from PIL import Image, ImageDraw, ImageFont
    p = pacote(estilo_id)
    if not p:
        raise FileNotFoundError(f"pacote {estilo_id} não existe em {PASTA}")
    pasta, teste = p["_pasta"], p["_pasta"] / "_teste"
    teste.mkdir(exist_ok=True)
    if original:
        o = p.get("original")
        if not o:
            raise ValueError("pacote.json sem 'original' (html, raiz, inicio_s)")
        dest = teste / "original.mp4"
        _job([{"html": str(RAIZ / o["html"]), "raiz": str(RAIZ / o["raiz"]) if o.get("raiz") else None,  # caminhos relativos ao MOTOR_MORPH
               "inicio_s": o.get("inicio_s", 0), "acelerar": False,
               "quadros": int(o.get("dur_s", 8) * FPS), "destino": str(dest)}], teste / "original.json")
        fs = _quadros(dest, [0.5 + k * (o.get("dur_s", 8) - 1) / 5 for k in range(6)], 480)
        folha = Image.new("RGB", (480 * 3, fs[0].height * 2), "#111")
        for k, q in enumerate(fs):
            folha.paste(q, ((k % 3) * 480, (k // 3) * q.height))
        folha.save(pasta / "original.jpg", quality=88)
        log(f"original gravado: {dest}  folha: {pasta / 'original.jpg'}")
        return {"original": str(dest)}
    faltam = [n for n in NOMES_MINIMOS if n not in {c["nome"] for c in p["cenas"]}]
    cenas, jobs = [c for c in p["cenas"] if not so or c["nome"] in so], []
    for c in cenas:
        for (w, h) in ((1920, 1080), (1080, 1920)):
            alpha = not c.get("cobre", True)
            jobs.append({"html": str(pasta / c["arquivo"]), "raiz": str(PASTA), "quadros": int(float(c.get("dur_s", 5)) * FPS),
                         "largura": w, "altura": h, "conferir": True, "fundo_teste": alpha,
                         "dados": dados(no_limite(c.get("exemplo") or {}, c.get("campos")), w, h, alpha),
                         "destino": str(teste / f"{c['nome']}_{w}x{h}.mp4")})
    res = _job(jobs, teste / "validar.json")
    rel = {"pacote": estilo_id, "cenas": {}, "faltam_cenas": faltam, "problemas": []}
    for j, r in zip(jobs, res):
        nome = Path(j["destino"]).stem
        qs = _quadros(Path(j["destino"]), [0.3, 1.2, 2.4, 3.6, 4.6], 320)
        if r.get("falhou"):
            rel["cenas"][nome] = {"relogio": None, "problemas": [f"falhou: {r['erro']}"]}
            rel["problemas"].append(f"{nome}: falhou: {r['erro']}")
            continue
        prob = list(r.get("fora_da_tela") or []) + [f"texto pequeno: {x}" for x in r.get("texto_pequeno") or []]
        if _parado(qs):
            prob.append("quadro parado do começo ao fim")
        if r.get("relogio") is None:
            prob.append("sem relógio")
        rel["cenas"][nome] = {"relogio": r.get("relogio"), "fora_da_tela": r.get("fora_da_tela"), "problemas": prob}
        rel["problemas"] += [f"{nome}: {x}" for x in prob]
    # texto lido na imagem final, em qualquer motor (WebGL, letra a letra, camada separada, fonte pixel): um só OCR na GPU
    ocr, rel["ocr"] = ler_texto_ocr([j for j, r in zip(jobs, res) if not r.get("falhou")], teste)
    for nome, o in ocr.items():
        rel["cenas"][nome]["ocr"] = o
        rel["cenas"][nome]["problemas"] += o["problemas"]
        rel["problemas"] += [f"{nome}: {x}" for x in o["problemas"]]
    rel["problemas"] += list(dict.fromkeys(e for r in res for e in r.get("erros_pagina", [])))
    # folha de conferência: cada cena em 16:9 (4 quadros) + 9:16 (1 quadro), com o nome
    try:
        fonte = ImageFont.truetype("segoeui.ttf", 18)
    except OSError:
        fonte = ImageFont.load_default()
    linhas = []
    # a folha mostra todas as cenas já gravadas, não só as desta rodada (--cenas)
    for c in [c for c in p["cenas"] if (teste / f"{c['nome']}_1920x1080.mp4").exists() and (teste / f"{c['nome']}_1080x1920.mp4").exists()]:
        h = teste / f"{c['nome']}_1920x1080.mp4"
        v = teste / f"{c['nome']}_1080x1920.mp4"
        qs = _quadros(h, [0.4, 1.4, 2.8, 4.4], 320) + _quadros(v, [4.4], 102)  # 9:16 perto do fim: a cena já completa
        linha = Image.new("RGB", (320 * 4 + 110, 180 + 24), "#15151c")
        ImageDraw.Draw(linha).text((6, 2), f"{c['nome']}  ({'tela inteira' if c.get('cobre', True) else 'sobre a filmagem'})", fill="#e8e6ff", font=fonte)
        for k, q in enumerate(qs[:4]):
            linha.paste(q.resize((320, 180)), (k * 320, 24))
        linha.paste(qs[4].resize((102, 180)), (1288, 24))
        linhas.append(linha)
    if linhas:
        folha = Image.new("RGB", (linhas[0].width, sum(l.height for l in linhas)), "#000")
        y = 0
        for l in linhas:
            folha.paste(l, (0, y))
            y += l.height
        folha.save(pasta / "folha.jpg", quality=88)
    vit = teste / f"{p.get('cena_previa', 'numero')}_1920x1080.mp4"
    if vit.exists():
        import shutil
        shutil.copy(vit, pasta / "previa.mp4")
    gravar_json(teste / "relatorio.json", rel)
    return rel


# ---------------- identidade de edição (seção "edicao" do pacote.json) ----------------

def edicao(estilo_id: str, largura: int, altura: int, moldura: bool = True) -> dict | None:
    """A edição do estilo pronta para o worker da GPU. A moldura e a transição desenhadas em HTML são gravadas uma vez
    por formato (com transparência) e ficam em cache/edicao/; o resto é parâmetro aplicado na GPU.
    moldura=False: nenhuma cena é foto ou filmagem (a moldura só vale sobre elas), então não grava nem usa."""
    ed = dict(config_edicao(estilo_id) or {})
    if not ed:
        return None
    pasta_ed = pasta_edicao(estilo_id)
    ed["transicao"] = dict(ed.get("transicao") or {})
    sig = assinatura(estilo_id)
    gravar = []
    for chave, html, dur in (("moldura", ed.get("moldura") if moldura else None, float(ed.get("moldura_s", 2.0))),
                             ("transicao", ed["transicao"].get("html"), float(ed["transicao"].get("dur_s", 0.4)))):
        if not html:
            continue
        quadros = max(2, round(dur * FPS) // 2 * 2)
        pasta = RAIZ / "cache" / "edicao" / estilo_id / f"{chave}_{largura}x{altura}_{sha(sig + html)}"
        if not (pasta / "ok").exists():
            pasta.mkdir(parents=True, exist_ok=True)
            gravar.append({"html": str(pasta_ed / html), "raiz": str(pasta_ed.parent), "quadros": quadros, "largura": largura,
                           "altura": altura, "alpha": True, "dados": dados({}, largura, altura, True), "destino": str(pasta)})
        ed[f"{chave}_png"] = str(pasta)
    if gravar:
        for j, r in zip(gravar, _job(gravar, RAIZ / "cache" / "edicao" / estilo_id / "trabalho.json")):
            if r.get("falhou"):
                raise RuntimeError(f"edição de {estilo_id}: {Path(j['html']).name} falhou: {r['erro']}")
            (Path(j["destino"]) / "ok").write_text("ok", encoding="utf-8")
    return ed


def transicoes(ed: dict | None, n_cenas: int) -> list[str | None]:
    """Tipo de cada corte (o corte k fica entre a cena k-1 e a k; o corte 0 não existe)."""
    tipos = (ed or {}).get("transicao", {}).get("tipo") or "corte"
    tipos = tipos if isinstance(tipos, list) else [tipos]
    return [None] + [None if tipos[k % len(tipos)] == "corte" else tipos[k % len(tipos)] for k in range(1, n_cenas)]


def intensidade_planos(cenas: list[dict], meios: dict, texto: str, nivel: str) -> dict[int, dict]:
    """Decide, plano real por plano real, quem vai no cartão/moldura do estilo e com que força de cor.
    Padrão: leve 1 a cada 6, média 1 a cada 3, forte 1 a cada 2. Nunca 2 seguidos; de preferência
    abertura de bloco (parágrafo novo) e plano longo. Os outros ficam em tela cheia (no leve, com metade da cor).
    Determinístico (sem sorteio)."""
    import bisect
    import re
    reais = [c for c in cenas if meios.get(c["n"]) != "motion"]
    if not reais:
        return {}
    if nivel == "total":  # todo plano real no cartão/moldura, no estilo fixo do começo ao fim
        return {c["n"]: {"no_cartao": True, "cor_forca": 1.0} for c in reais}
    cada = {"forte": 2, "media": 3}.get(nivel, 6)
    cor_fora = 0.5 if cada == 6 else 1.0
    pars =[len(b.split()) for b in re.split(r"\n\s*\n", (texto or "").strip()) if b.strip()]
    lim = [sum(pars[:k + 1]) for k in range(len(pars))]
    par = {c["n"]: bisect.bisect_right(lim, c.get("i0", 0)) for c in cenas}
    ant = {c["n"]: (cenas[i - 1]["n"] if i else None) for i, c in enumerate(cenas)}
    abre = lambda c: ant[c["n"]] is None or par[c["n"]] != par[ant[c["n"]]]  # noqa: E731
    ordem = sorted(range(len(reais)), key=lambda k: (not abre(reais[k]), reais[k]["ini"] - reais[k]["fim"], k))
    cota, esc = max(1, round(len(reais) / cada)), set()
    for k in ordem:
        if len(esc) >= cota:
            break
        if k - 1 not in esc and k + 1 not in esc:
            esc.add(k)
    if len(esc) < cota:  # forte (1 a cada 2): a preferência pode travar a alternância; completa os vagos sem encostar
        for k in range(len(reais)):
            if len(esc) < cota and k not in esc and k - 1 not in esc and k + 1 not in esc:
                esc.add(k)
    return {c["n"]: {"no_cartao": k in esc, "cor_forca": 1.0 if k in esc else cor_fora} for k, c in enumerate(reais)}


AMOSTRAS = RAIZ / "cache" / "amostras_edicao"  # foto1-3.jpg e video.mp4 de projetos de teste (fora do git)
FRASE = ("O ponto mais fundo do oceano fica na Fossa das Marianas, a quase onze quilômetros abaixo da superfície, "
         "num escuro onde a pressão esmagaria um carro")


def validar_edicao(estilo_id: str) -> dict:
    """Mostra a edição do estilo com 3 fotos e 1 filmagem de amostra (3 s cada, legenda ligada), em 16:9 e 9:16, pelo
    mesmo worker da GPU da produção. Gera _teste/edicao_<W>x<H>.mp4 e folha_edicao.jpg."""
    from PIL import Image, ImageDraw, ImageFont
    from ..producao.legenda import grupos
    from ..producao.render import FONTES
    from ..util import rodar_gpu, run_ffmpeg
    p, pasta_ed = _fonte_edicao(estilo_id)
    if not p or not p.get("edicao"):
        raise ValueError(f"{estilo_id}: sem 'edicao' (pacote.json)")
    faltam = [a for a in ("foto1.jpg", "foto2.jpg", "video.mp4", "foto3.jpg") if not (AMOSTRAS / a).exists()]
    if faltam:
        raise FileNotFoundError(f"amostras ausentes em {AMOSTRAS}: {faltam}")
    teste = pasta_ed / "_teste" / "edicao"
    teste.mkdir(parents=True, exist_ok=True)
    seg, amostras = 3.0, ["foto1.jpg", "foto2.jpg", "video.mp4", "foto3.jpg"]
    pal = FRASE.split()
    dur = seg * len(amostras)
    palavras = [{"t": w, "ini": i * dur / len(pal), "fim": (i + 0.9) * dur / len(pal)} for i, w in enumerate(pal)]
    leg_ed = p["edicao"].get("legenda") or {}
    fontes = {**FONTES, **({"legenda": str(pasta_ed / leg_ed["fonte"])} if leg_ed.get("fonte") else {})}
    trs, saidas = transicoes(p["edicao"], len(amostras)), {}
    for (w, h) in ((1920, 1080), (1080, 1920)):
        ed = edicao(estilo_id, w, h)
        q = round(seg * FPS)
        cenas = [{"n": i, "meio": "video" if a.endswith(".mp4") else "foto", "arquivo": str(AMOSTRAS / a), "inicio": 2.0,
                  "quadros": q, "f0": i * q, "destino": str(teste / f"c{i}_{w}x{h}.mp4"), "sobre": [], "avatar": False,
                  "trans_in": trs[i], "trans_out": trs[i + 1] if i + 1 < len(amostras) else None,
                  "anterior_fim": str(teste / f"c{i - 1}_{w}x{h}.mp4") + ".fim.npy" if i else None}
                 for i, a in enumerate(amostras)]
        legenda = {"modo": "palavra", "cor": leg_ed.get("cor", "#FFFFFF"), "destaque": leg_ed.get("destaque", "#FFD400"),
                   "estilo": leg_ed.get("estilo", "documentario"), "tamanho": leg_ed.get("tamanho", "medio"), "posicao": "inferior", "margem": leg_ed.get("margem", 0.5),
                   "caixa": leg_ed.get("caixa"), "fonte_pacote": bool(leg_ed.get("fonte")),
                   "palavras": palavras, "grupos": grupos(palavras, max_pal=int(leg_ed.get("palavras_por_vez") or 4))}
        trabalho = teste / f"gpu_{w}x{h}.json"
        gravar_json(trabalho, {"ffmpeg": ffmpeg_exe(), "grade": {}, "paleta": {}, "fontes": fontes, "legenda": legenda,
                               "cenas": cenas, "mbps": 16, "motion_visual": None, "largura": w, "altura": h,
                               "acabamento": {"movimento": True, "fade": False}, "total_quadros": q * len(amostras),
                               "edicao": ed, "avatar": None})
        rodar_gpu("render_gpu.py", trabalho)
        lista = teste / f"lista_{w}x{h}.txt"
        lista.write_text("".join(f"file '{Path(c['destino']).name}'\n" for c in cenas), encoding="utf-8")
        saidas[(w, h)] = teste / f"edicao_{w}x{h}.mp4"
        run_ffmpeg(["-f", "concat", "-safe", "0", "-i", str(lista), "-c", "copy", str(saidas[(w, h)])])
    # folha: o meio de cada plano e os quadros em volta de cada corte (16:9), mais uma fileira em 9:16
    tempos = [0.5, 1.5, 2.9, 3.05, 3.2, 4.5, 5.9, 6.05, 6.2, 7.5, 8.9, 9.05, 9.2, 10.5, 11.8]
    try:
        fonte = ImageFont.truetype("segoeui.ttf", 16)
    except OSError:
        fonte = ImageFont.load_default()
    hz = _quadros(saidas[(1920, 1080)], tempos, 320)
    vt = _quadros(saidas[(1080, 1920)], [0.5, 2.0, 3.05, 4.5, 6.05, 7.5, 9.05, 10.5, 11.8], 120)
    folha = Image.new("RGB", (320 * 5, 180 * 3 + 213 + 22 * 2), "#15151c")
    d = ImageDraw.Draw(folha)
    d.text((6, 2), f"{estilo_id}: edição em 16:9 (cortes em 3, 6 e 9 s: quadros 2,9 / 3,05 / 3,2 s)", fill="#e8e6ff", font=fonte)
    for k, q in enumerate(hz):
        folha.paste(q.resize((320, 180)), ((k % 5) * 320, 22 + (k // 5) * 180))
    d.text((6, 22 + 540 + 2), "9:16", fill="#e8e6ff", font=fonte)
    for k, q in enumerate(vt):
        folha.paste(q.resize((120, 213)), (k * 125, 22 + 540 + 22))
    folha.save(pasta_ed / "folha_edicao.jpg", quality=88)
    log(f"edição gravada: {saidas[(1920, 1080)]}  folha: {pasta_ed / 'folha_edicao.jpg'}")
    return {"edicao": {f"{w}x{h}": str(s) for (w, h), s in saidas.items()}, "folha": str(pasta_ed / "folha_edicao.jpg")}


def previa(estilo_id: str) -> Path | None:
    p = pacote(estilo_id)
    if p and (p["_pasta"] / "previa.mp4").exists():
        return p["_pasta"] / "previa.mp4"
    # instalação nova: a prévia leve que vem com o programa (ferramentas/previas_leves.py), até gravar a sua
    leve = PREVIAS_LEVES / f"{estilo_id}.mp4"
    return leve if p and leve.is_file() else None


def assinatura(estilo_id: str) -> str:
    """Muda quando qualquer arquivo do pacote muda: refaz só as cenas que usam este estilo.
    Receita e variações ficam fora: criar uma variação não pode refazer o motion de todos os vídeos do estilo."""
    pasta_ed = pasta_edicao(estilo_id)
    if not pasta_ed:
        return ""
    return sha("|".join(f"{f.relative_to(pasta_ed)}:{f.stat().st_mtime_ns}:{f.stat().st_size}" for f in sorted(pasta_ed.rglob("*"))
                        if f.is_file() and "_teste" not in f.parts and "variacoes" not in f.parts and "variacoes_uso" not in f.parts and "versoes" not in f.parts and f.name not in ("receita.md", "variacoes.json", "variacoes_uso.json", "dna.json") and f.suffix != ".mp4" and f.name not in ("folha.jpg", "folha_edicao.jpg", "original.jpg")))
