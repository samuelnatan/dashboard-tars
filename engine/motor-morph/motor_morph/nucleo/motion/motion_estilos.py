# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Biblioteca de Motion (telas 09 e 21): os 26 estilos do catálogo aprovado viram visuais nativos da GPU.

O catálogo (nomes, origens, guias) fica na pasta de estilos aprovada, só leitura. Aqui cada estilo
ganha uma interpretação própria para o compositor da GPU: tipo de fundo, tipo de painel atrás do
texto e paleta de 6 cores [fundo1, fundo2, acento, texto, extra1, extra2]. Nenhuma arte é copiada.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

from ..config import cfg, cortes
from ..util import RAIZ, REFS_REPOS, gravar_json, ler_json

PASTA_PADRAO = rf"{REFS_REPOS}\estilos"

# id: (fundo, painel, cores)  — fundo: aurora|grade|circulos|papel|liso|gradiente; painel: vidro|bloco|contorno|nenhum
VISUAIS = {
    "mg15.12-aurora-glass": ("aurora", "vidro", ["#0b0a24", "#1a1150", "#ff9a4d", "#f4f1ff", "#7c4dff", "#22d3ee"]),
    "code2mp4.warm-soft": ("aurora", "vidro", ["#2a1a14", "#4a2c20", "#ffb86b", "#fff4e8", "#ff7a59", "#f6d365"]),
    "code2mp4.organic": ("aurora", "nenhum", ["#0d1a12", "#163024", "#c8e66b", "#f3f7ee", "#4fb286", "#e9a65b"]),
    "code2mp4.tech": ("grade", "bloco", ["#0a0f1a", "#111c33", "#38bdf8", "#f1f5f9", "#22c55e", "#6366f1"]),
    "code2mp4.brutalist": ("liso", "bloco", ["#f2f0e6", "#f2f0e6", "#ff3b00", "#111111", "#111111", "#ffd400"]),
    "mg15.02-line-art": ("liso", "contorno", ["#fbfbf8", "#f1f1ec", "#111111", "#111111", "#888888", "#e63946"]),
    "code2mp4.editorial": ("liso", "nenhum", ["#f6f3ec", "#ebe6da", "#b91c1c", "#151515", "#57534e", "#a16207"]),
    "code2mp4.orbital": ("circulos", "contorno", ["#060816", "#0e1430", "#7dd3fc", "#f8fafc", "#a78bfa", "#f472b6"]),
    "herk.vox-explainer": ("papel", "bloco", ["#f1e9d8", "#e6dac0", "#ffd84d", "#1d1d1d", "#e4572e", "#2e86ab"]),
    "mg15.06-collage": ("papel", "bloco", ["#efe6d2", "#dccfb4", "#e63946", "#1d1d1d", "#457b9d", "#f4a261"]),
    "code2mp4.cinematic": ("gradiente", "nenhum", ["#05050a", "#1a1410", "#d4a64a", "#f5efe4", "#8a6a3a", "#3a2f25"]),
}
LIMITES = {}


def pasta() -> Path:
    return Path(cfg().get("estilos_motion_dir") or PASTA_PADRAO)


REPOS_PADRAO = rf"{REFS_REPOS}"
# palavras do nome/categoria → (fundo, painel) do compositor nativo
REGRAS_VISUAL = [
    (("neon", "hud", "hologram", "scifi", "ascii", "crt", "vhs", "spy", "backrooms", "lidar", "microscope", "terminal"), ("grade", "contorno")),
    (("glass", "aurora", "keynote", "product", "dolly", "tilt-shift"), ("aurora", "vidro")),
    (("paper", "lantern", "popup", "crayon", "watercolor", "ink", "ukiyo", "woodcut", "engraving", "risograph", "silkscreen", "halftone",
      "archive", "sketch", "whiteboard", "one-line", "papercut", "shadow", "stained", "impasto", "dossier", "warm-grain"), ("papel", "bloco")),
    (("data", "infographic", "pictogram", "swiss", "teardown", "briefing", "news", "caption", "satellite", "telestrator", "countdown",
      "blueprint", "diagram", "graph", "vignelli", "decision", "screencast", "clean", "minimal"), ("liso", "bloco")),
    (("film", "silent", "newsreel", "kino", "noir", "symphony", "investigation", "cinematic"), ("gradiente", "nenhum")),
    (("toon", "rubber", "midcentury", "anime", "game", "microgame", "pixel", "hd-2d", "brick", "deco", "lowpoly", "white-model", "kinetic", "play"),
     ("circulos", "bloco")),
]


def _visual_por_nome(texto: str) -> tuple[str, str]:
    t = texto.lower()
    return next((v for chaves, v in REGRAS_VISUAL if any(k in t for k in chaves)), ("gradiente", "vidro"))


def _cor_lum(h: str) -> float:
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def _paleta(cores: list[str]) -> list[str]:
    """Ordena para o compositor: [fundo1, fundo2, acento, texto, extra1, extra2], com texto legível sobre o fundo."""
    cores = list(dict.fromkeys(c.lower() for c in cores if re.fullmatch(r"#[0-9a-fA-F]{6}", c)))
    if len(cores) < 2:
        return ["#101020", "#202040", "#c8a25a", "#ffffff", "#8888ff", "#ff8888"]
    fundo = cores[0]
    satur = lambda h: max(int(h[i:i + 2], 16) for i in (1, 3, 5)) - min(int(h[i:i + 2], 16) for i in (1, 3, 5))
    resto = cores[1:]
    texto = max(resto, key=lambda c: abs(_cor_lum(c) - _cor_lum(fundo)))
    if abs(_cor_lum(texto) - _cor_lum(fundo)) < 0.45:
        texto = "#ffffff" if _cor_lum(fundo) < 0.5 else "#141414"
    acento = max([c for c in resto if c != texto] or [texto], key=satur)
    extras = [c for c in resto if c not in (texto, acento)] + ["#8888ff", "#ff8888"]
    fundo2 = extras.pop(0) if abs(_cor_lum(extras[0]) - _cor_lum(fundo)) < 0.25 else fundo
    return [fundo, fundo2, acento, texto, extras[0], extras[1]]


def _cores_do_poster(img: Path) -> list[str]:
    """Paleta real tirada do pôster do estilo (6 cores mais frequentes; leitura única, com cache)."""
    from PIL import Image
    cache = RAIZ / "cache" / "paletas.json"
    dados = ler_json(cache, {}) or {}
    chave = f"{img}|{img.stat().st_mtime}"
    if chave not in dados:
        q = Image.open(img).convert("RGB").resize((160, 90)).quantize(6)
        pal, cont = q.getpalette(), sorted(q.getcolors(), reverse=True)
        dados[chave] = ["#%02x%02x%02x" % tuple(pal[i * 3:i * 3 + 3]) for _, i in cont]
        cache.parent.mkdir(exist_ok=True)
        gravar_json(cache, dados)
    return dados[chave]


def _cores_do_texto(arq: Path) -> list[str]:
    txt = arq.read_text(encoding="utf-8", errors="replace")
    fundo = re.search(r"(?:background|bg|paper)[^#\n]{0,40}(#[0-9a-fA-F]{6})", txt, re.I)
    todas = re.findall(r"#[0-9a-fA-F]{6}\b", txt)
    return ([fundo.group(1)] if fundo else []) + todas[:12]


@lru_cache(maxsize=1)
def _extras(repos: str) -> tuple:
    return ()  # nesta versão os estilos vêm só de motion_pacotes


def uso_do_pacote(pacote: dict) -> dict:
    """Deriva das cenas (campo "cobre") se o estilo faz vídeo inteiro, só peças por cima da filmagem, ou os dois."""
    cenas = pacote.get("cenas") or []
    inteiras = sum(1 for c in cenas if c.get("cobre", True))
    por_cima = len(cenas) - inteiras
    return {"inteiras": inteiras, "por_cima": por_cima,
            "uso": "os_dois" if inteiras and por_cima else "overlay" if por_cima else "inteiro"}


def catalogo() -> list[dict]:
    """Estilos do catálogo aprovado + o visual nativo de cada um. Sem a pasta, usa só os ids conhecidos."""
    arq = pasta() / "catalogo.json"
    itens = json.loads(arq.read_text(encoding="utf-8"))["estilos"] if arq.exists() else \
        [{"id": k, "nome": k, "origem": k.split(".")[0], "resumo": "", "guia": None} for k in VISUAIS]
    out = []
    for e in itens:
        fundo, painel, cores = VISUAIS.get(e["id"], ("gradiente", "nenhum", ["#101020", "#202040", "#c8a25a", "#ffffff", "#8888ff", "#ff8888"]))
        out.append({"id": e["id"], "nome": e["nome"], "origem": e["origem"], "resumo": e.get("resumo", ""), "guia": e.get("guia"),
                    "familia": e["id"].split(".")[0], "fundo": fundo, "painel": painel, "cores": cores,
                    "limite": LIMITES.get(e["id"]), "rota": "Compositor nativo na GPU"})
    for e in _extras(cfg().get("repos_dir") or REPOS_PADRAO):
        out.append({"rota": "Compositor nativo na GPU (aproximação do guia)", "limite": None, "guia": None, **e})
    from . import estilo_pasta, pacotes  # estilos com pacote fiel ao repositório: cenas reais no motor HTML, não a aproximação nativa
    # o Blocos (historia_inteira) faz o Short inteiro pela etapa própria, não cenas soltas de motion
    com_pacote = {x for x in pacotes.listar() if not pacotes.pacote(x).get("historia_inteira")}
    for x in out:
        x["formato_ideal"] = "ambos"  # sem classificação: aparece nas duas partes (Motion Shorts e Motion Longos)
        if x["id"] in com_pacote:
            x.update(rota="Pacote fiel ao repositório (motor HTML, AMF)", limite=None, pacote=True,
                     formato_ideal=pacotes.pacote(x["id"]).get("formato_ideal") or "ambos", uso=uso_do_pacote(pacotes.pacote(x["id"])))
    for pid in sorted(com_pacote - {x["id"] for x in out}):  # pacotes próprios do MOTOR MORPH (ex.: motor_morph.*), sem repositório
        p = pacotes.pacote(pid)
        out.append({"id": pid, "nome": p.get("nome", pid), "origem": p.get("origem") or "MOTOR MORPH", "resumo": p.get("tecnica", "")[:160],
                    "guia": None, "familia": pid.split(".")[0], "fundo": "gradiente", "painel": "vidro",
                    "cores": ["#0b0a0f", "#1a1620", "#c8a25a", "#ffffff", "#8888ff", "#ff8888"],
                    "limite": None if p["cenas"] else "Pasta sem cenas ainda: o estilo não pode ser usado em vídeo.",
                    "rota": "Pacote próprio do MOTOR MORPH (motor HTML, AMF)", "pacote": True,
                    "formato_ideal": p.get("formato_ideal") or "ambos", "uso": uso_do_pacote(p)})
    pt = json.loads((Path(__file__).parent / "estilos_pt.json").read_text(encoding="utf-8"))  # reserva dos estilos antigos (achado T003)
    for x in out:
        x["nome"], x["resumo"] = pt["estilos"].get(x["id"], (x["nome"], x.get("resumo", "")))
        x["familia_nome"] = pt["familias"].get(x["familia"], "Outros")
        if x.get("pacote"):  # o que a própria pasta declara (bloco "tela" do pacote.json) vence a reserva
            estilo_pasta.aplicar(x, pacotes.pacote(x["id"]))
    so = cortes().get("estilos")  # versão distribuída: só os estilos escolhidos, na ordem e no grupo do empacotador
    if so:
        por_id = {x["id"]: x for x in out}
        out = [{**por_id[i], "familia": g, "familia_nome": g} for i, g in so if i in por_id]
    base = {x["id"]: x for x in out}
    for c in copias():  # versões próprias (Criar versão própria): herdam o visual da origem, só as cores mudam
        if c.get("base") in base:
            b = base[c["base"]]
            out.append({**b, "id": c["id"], "nome": c["nome"], "familia": "minhas", "familia_nome": "Minhas versões", "base": b["id"],
                        "origem": f"cópia própria de {b['nome']} ({b['origem']})", "cores": c.get("cores") or b["cores"]})
    return out


ARQ_COPIAS = RAIZ / "biblioteca" / "motion_copias.json"


def copias() -> list[dict]:
    return ler_json(ARQ_COPIAS, []) or []


def usa_navegador(entrada: dict) -> bool:
    """O estilo de motion do projeto roda no motor HTML: o navegador desenha e a captura dos quadros usa parte do
    processador (regra do MOTOR MORPH: avisar antes). Cópia própria conta pela origem."""
    from . import pacotes
    if entrada.get("animado"):  # vídeo 100% animado: o navegador desenha o vídeo inteiro
        return True
    m, base = entrada.get("motion") or {}, {c["id"]: c.get("base") for c in copias()}
    return any(pacotes.existe(base.get(i) or i) for i in {m.get("estilo"), *(m.get("estilos") or [])} if i)


def criar_copia(base_id: str, nome: str, cores: list | None = None) -> dict:
    """Versão própria de um estilo: novo id com referência à origem; o guia original não muda."""
    from ..util import sha
    base = next((x for x in catalogo() if x["id"] == base_id), None)
    if not base:
        raise ValueError("Estilo de origem desconhecido.")
    if base["familia"] == "minhas":
        raise ValueError("Este estilo já se ajusta pela paleta; crie a versão própria a partir de um estilo original.")
    nome = str(nome or "").strip()[:60] or f"{base['nome']} (minha)"
    cores = [c for c in (cores or []) if isinstance(c, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", c)][:6]
    nova = {"id": "meu." + sha(base_id + nome)[:10], "nome": nome, "base": base_id, "cores": cores if len(cores) == 6 else base["cores"]}
    lista = [x for x in copias() if x["id"] != nova["id"]] + [nova]
    ARQ_COPIAS.parent.mkdir(exist_ok=True)
    gravar_json(ARQ_COPIAS, lista)
    return nova


def guia(estilo_id: str) -> str:
    e = next((x for x in catalogo() if x["id"] == estilo_id), None)
    if e and e.get("base"):
        return guia(e["base"])
    if e and e.get("guia_abs"):  # outras bibliotecas: lê o guia original na hora, sem copiar para o MOTOR_MORPH
        return Path(e["guia_abs"]).read_text(encoding="utf-8", errors="replace")
    if not e or not e["guia"]:
        raise FileNotFoundError(estilo_id)
    arq = (pasta() / e["guia"]).resolve()
    if pasta().resolve() not in arq.parents:
        raise FileNotFoundError(estilo_id)
    return arq.read_text(encoding="utf-8")


AMOSTRA = {"modelo": "numero", "valor": "78%", "rotulo": "das cenas com motion neste estilo"}


def previa(m: dict, so_pronta: bool = False) -> Path | None:
    """Clipe de 3 s do estilo com dados de exemplo, renderizado na GPU e guardado em cache pela escolha.
    so_pronta: só devolve se já existe (o miniplayer toca sozinho ao clicar, sem gravar nada); senão None."""
    from ..estilos import ESTILOS
    from ..producao.render import FONTES
    from ..util import RAIZ, ffmpeg_exe, gravar_json, rodar_gpu, sha

    pasta_c = RAIZ / "cache" / "previas"
    pasta_c.mkdir(parents=True, exist_ok=True)
    from . import pacotes
    base_id = next((c["base"] for c in copias() if c["id"] == m.get("estilo")), m.get("estilo"))
    pv = pacotes.previa(str(base_id or ""))
    if not pv and pacotes.existe(str(base_id or "")):  # pacote sem prévia: a prévia é gravada na 1ª vez que pedem e fica no cache
        p = pacotes.pacote(base_id)
        if not p["cenas"]:
            raise ValueError(f"O estilo {base_id} ainda não tem cenas: não dá para gravar a prévia.")
        c = pacotes.cena(base_id, p.get("cena_previa") or p["cenas"][0]["nome"]) or pacotes.cena(base_id, p["cenas"][0]["nome"])
        destino = pasta_c / f"pacote-{sha(base_id + pacotes.assinatura(base_id))[:16]}.mp4"
        if so_pronta and not destino.exists():
            return None
        if not destino.exists():
            from ..util import TravaGPU
            with TravaGPU(f"prévia do estilo {base_id}"):
                r = pacotes._job([{"html": c["html"], "raiz": str(pacotes.PASTA), "quadros": int(float(c.get("dur_s", 5)) * 30),
                                   "dados": pacotes.dados(c.get("exemplo") or {}, 1920, 1080, False), "destino": str(destino)}],
                                 destino.with_suffix(".json"))
            if r[0].get("falhou"):
                raise RuntimeError(f"prévia de {base_id}: {r[0].get('erro')}")
        return destino
    if pv:  # prévia de 5 s gravada pelo validador do pacote
        destino = pasta_c / f"pacote-{sha(str(pv) + str(pv.stat().st_mtime_ns))[:16]}.mp4"
        if not destino.exists():
            import shutil
            shutil.copy(pv, destino)
        return destino
    vis = visual(m)
    if not vis:
        raise ValueError("Estilo de motion inválido.")
    destino = pasta_c / f"{sha(repr(vis))[:16]}.mp4"
    if so_pronta and not destino.exists():
        return None
    if not destino.exists():
        est = next(iter(ESTILOS.values()))
        trab = destino.with_suffix(".json")
        gravar_json(trab, {"ffmpeg": ffmpeg_exe(), "grade": est["grade"], "paleta": est["paleta"], "fontes": FONTES, "legenda": None,
                           "cenas": [{"n": 0, "meio": "motion", "arquivo": None, "motion": AMOSTRA, "quadros": 90, "f0": 0,
                                      "destino": str(destino)}], "mbps": 12, "motion_visual": vis})
        rodar_gpu("render_gpu.py", trab)
    return destino


def visual(m: dict | None) -> dict | None:
    """Visual que vai para a GPU a partir da escolha do projeto (None = visual do estilo editorial do canal)."""
    if not m or not m.get("estilo"):
        return None
    if m["estilo"] in VISUAIS:
        fundo, painel, cores = VISUAIS[m["estilo"]]
    else:
        e = next((x for x in catalogo() if x["id"] == m["estilo"]), None)
        fundo, painel, cores = (e["fundo"], e["painel"], e["cores"]) if e else ("gradiente", "nenhum", None)
    cores = [c for c in (m.get("cores") or cores or []) if isinstance(c, str)][:6]
    if len(cores) < 6:
        return None
    return {"fundo": fundo, "painel": painel, "cores": cores, "cartoes": m.get("cartoes", True)}
