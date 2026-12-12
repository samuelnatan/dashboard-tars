# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Mapa da obra (estilo "Análise de pintura", arquitetura de 17/11): o quadro é mapeado ANTES do roteiro.

Etapa `mapa_obra` (só nos projetos com `obra` na entrada; ordem em projeto.ORDEM_OBRA): na placa, 0 token, o detector e o
SAM 2 (gpu/mapa_obra_gpu.py) acham as figuras e os objetos e cada um vira uma região numerada R1, R2… com máscara exata,
caixa e rótulo curto. Fica em projetos/<p>/obra/: obra.jpg, mapa.json, mascaras/R<n>.png e mapa_numerado.jpg.
O roteiro recebe o mapa e só pode analisar regiões que existem (`conferir_figuras`, por CÓDIGO; refaz uma vez).
O render usa a máscara da região: escurece o resto, zoom na caixa, cartão de curiosidade, volta (`segmentos`).
A conferência humana (botão "Conferir mapa") troca rótulo, apaga região ou manda uma caixa desenhada à mão ao SAM.
"""
from __future__ import annotations

import json
import shutil
import unicodedata
from pathlib import Path

from ..util import RAIZ, gravar_json, ler_json, log, rodar_gpu, sha

PASTA = "obra"
GRADE_X = ("à gauche", "au centre", "à droite")
GRADE_Y = ("en haut", "au milieu", "en bas")
LUGAR_X = ("à esquerda", "no centro", "à direita")
LUGAR_Y = ("em cima", "no meio", "embaixo")
TITULO_MAX, CURIOSIDADE_MAX = 40, 70  # letras na tela: o balão é pequeno (título miúdo + um comentário de até 2 linhas)
FIGURA_MAX_S = 14.0  # um passeio de figura dura até a próxima figura, no máximo isto
LADO_PREVIA = 1600


def arquivo(p, *partes: str) -> Path:
    return p.pasta / PASTA / Path(*partes)


def ler(p) -> dict | None:
    return ler_json(arquivo(p, "mapa.json"), None)


def _posicao(caixa) -> tuple[str, str]:
    """Grade de 9 do roteiro (francês) e o lugar em português, pelo centro da caixa."""
    cx, cy = (caixa[0] + caixa[2]) / 2, (caixa[1] + caixa[3]) / 2
    i, j = min(2, int(cx * 3)), min(2, int(cy * 3))
    return f"{GRADE_Y[j]} {GRADE_X[i]}", (LUGAR_X[i] if j == 1 else f"{LUGAR_Y[j]} {LUGAR_X[i]}")


def numerar(brutas: list[dict], pasta: Path, ja: list[dict] | None = None) -> list[dict]:
    """Regiões do worker da placa → R<n> (continua a numeração de `ja`), máscara renomeada e rótulo sem repetição."""
    regs = list(ja or [])
    n = max((int(r["id"][1:]) for r in regs), default=0)
    for b in brutas:
        n += 1
        rid = f"R{n}"
        destino = pasta / "mascaras" / f"{rid}.png"
        shutil.move(b["mascara"], destino)
        grade, lugar = _posicao(b["caixa"])
        regs.append({"id": rid, "rotulo": b["rotulo"], "classe": b["classe"], "caixa": [round(v, 4) for v in b["caixa"]],
                     "area": b.get("area"), "posicao": grade, "lugar": lugar, "pontuacao": b.get("pontuacao"),
                     "mascara": f"{PASTA}/mascaras/{rid}.png", "origem": "manual" if b["classe"] == "manual" else "detector"})
    contagem: dict[str, int] = {}
    for r in regs:
        contagem[r["rotulo"]] = contagem.get(r["rotulo"], 0) + 1
    vistos: dict[str, int] = {}
    for r in regs:  # "homem" ×6 não serve para a IA nem para quem confere: o lugar entra no rótulo (e um número, se repetir)
        if contagem[r["rotulo"]] > 1 and r["origem"] == "detector" and not r.get("editado"):
            r["rotulo"] = f"{r['rotulo']} {r['lugar']}"
        vistos[r["rotulo"]] = vistos.get(r["rotulo"], 0) + 1
        if vistos[r["rotulo"]] > 1 and not r.get("editado"):
            r["rotulo"] = f"{r['rotulo']} {vistos[r['rotulo']]}"
    return regs


def desenhar(p, mapa: dict) -> None:
    """mapa_numerado.jpg: a obra reduzida com a caixa e o número de cada região (para a IA, quem usa e a conferência).
    Só desenho de linhas e números numa cópia de 1600 px (milissegundos); o recorte pesado é todo na placa."""
    from PIL import Image, ImageDraw, ImageFont
    im = Image.open(arquivo(p, "obra.jpg")).convert("RGB")
    im.thumbnail((LADO_PREVIA, LADO_PREVIA))
    w, h = im.size
    d = ImageDraw.Draw(im)
    try:
        f = ImageFont.truetype("arialbd.ttf", max(18, w // 45))
    except OSError:
        f = ImageFont.load_default()
    for r in mapa["regioes"]:
        x0, y0, x1, y1 = r["caixa"][0] * w, r["caixa"][1] * h, r["caixa"][2] * w, r["caixa"][3] * h
        d.rectangle([x0, y0, x1, y1], outline=(255, 214, 90), width=3)
        tx, ty = x0 + 6, y0 + 6
        caixa = d.textbbox((tx, ty), r["id"], font=f)
        d.rectangle([caixa[0] - 5, caixa[1] - 4, caixa[2] + 5, caixa[3] + 4], fill=(20, 16, 10))
        d.text((tx, ty), r["id"], font=f, fill=(255, 214, 90))
    im.save(arquivo(p, "mapa_numerado.jpg"), quality=88)


def gravar(p, mapa: dict) -> str:
    """Grava o mapa, redesenha a imagem numerada e devolve o hash (o roteiro refaz quando o mapa muda)."""
    gravar_json(arquivo(p, "mapa.json"), mapa)
    desenhar(p, mapa)
    return sha(json.dumps([(r["id"], r["rotulo"], r["caixa"]) for r in mapa["regioes"]], ensure_ascii=False))


def _obter_obra(p, obra: dict) -> Path:
    destino = arquivo(p, "obra.jpg")
    if destino.exists():
        return destino
    destino.parent.mkdir(parents=True, exist_ok=True)
    if obra.get("arquivo"):
        org = Path(obra["arquivo"])
        org = org if org.is_absolute() else p.pasta / org
        if not org.is_file():
            raise FileNotFoundError(f"a obra não foi encontrada em {org}")
        from PIL import Image
        Image.open(org).convert("RGB").save(destino, quality=95)
        return destino
    if obra.get("url"):  # shortcut: baixa direto; o baixador com cache, Retry-After e 1 req/s (item 8) entra aqui
        import urllib.request
        from ..midia.bancos import _ua_wiki  # a Wikimedia identificada com o contato do config (decisão de 14/11)
        req = urllib.request.Request(obra["url"], headers=_ua_wiki())
        with urllib.request.urlopen(req, timeout=120) as r, open(destino, "wb") as f:
            shutil.copyfileobj(r, f)
        return destino
    raise ValueError("a entrada 'obra' precisa de 'arquivo' ou 'url'")


# objetos que a IDEIA do vídeo cita (francês ou português) → a palavra que o detector entende e o rótulo do mapa.
# 18/11: o crânio do título, o crucifixo, o caixão, o coroinha e as falésias não saíram sozinhos.
IDEIA = {"crane": ("skull", "crânio"), "cranio": ("skull", "crânio"), "crucifix": ("crucifix", "crucifixo"),
         "crucifixo": ("crucifix", "crucifixo"), "cercueil": ("coffin", "caixão"), "caixao": ("coffin", "caixão"),
         "falaise": ("cliff", "falésia"), "falaises": ("cliff", "falésia"), "falesia": ("cliff", "falésia"),
         "falesias": ("cliff", "falésia"), "coroinha": ("altar boy", "coroinha"), "enfant de choeur": ("altar boy", "coroinha"),
         "fossoyeur": ("gravedigger", "coveiro"), "coveiro": ("gravedigger", "coveiro"), "tombe": ("grave", "cova"),
         "fosse": ("grave", "cova"), "cova": ("grave", "cova"), "cure": ("priest", "padre"), "pretre": ("priest", "padre"),
         "padre": ("priest", "padre"), "coupe": ("cup", "taça"), "taca": ("cup", "taça"), "cigue": ("cup", "taça"),
         "chaines": ("chains", "correntes"), "correntes": ("chains", "correntes"), "radeau": ("raft", "jangada"),
         "jangada": ("raft", "jangada"), "voile": ("sail", "vela"), "lettre": ("letter", "carta"), "carta": ("letter", "carta"),
         "miroir": ("mirror", "espelho"), "espelho": ("mirror", "espelho"), "horloge": ("clock", "relógio"),
         "relogio": ("clock", "relógio"), "pomme": ("apple", "maçã"), "maca": ("apple", "maçã"), "bougie": ("candle", "vela")}


def vocab_da_ideia(texto: str) -> list[list[str]]:
    """[[palavra do detector, rótulo], ...] dos objetos que o texto do projeto (ideia, título) cita, sem repetir."""
    t = " ".join(unicodedata.normalize("NFKD", (texto or "").lower().replace("œ", "oe")).encode("ascii", "ignore").decode()
                 .replace("-", " ").split())
    t = f" {''.join(ch if ch.isalnum() or ch == ' ' else ' ' for ch in t)} "
    achados = {IDEIA[k][0]: IDEIA[k][1] for k in IDEIA if f" {k} " in t}
    return [[en, r] for en, r in achados.items()]


S_OBJETOS = {"type": "object", "properties": {"objetos": {"type": "array", "items": {"type": "object", "properties": {
    "en": {"type": "string", "description": "1 a 3 palavras em inglês para o detector, como se descreve uma foto"},
    "rotulo": {"type": "string", "description": "nome curto no idioma do vídeo, até 40 letras"}},
    "required": ["en", "rotulo"]}}}, "required": ["objetos"]}
S_TRADUCOES = {"type": "object", "properties": {"traducoes": {"type": "array", "items": {"type": "string"}}},
               "required": ["traducoes"]}


def objetos_da_ideia(p) -> list[list[str]]:
    """[[palavra do detector, rótulo no idioma do vídeo], ...] dos objetos que ESTE quadro e esta ideia tornam assunto
    (18/11: o vocabulário fixo IDEIA só tinha crânio, crucifixo, jangada… e o sol, as barcas e o porto ficaram de
    fora). Uma IA pequena lê título, pintor, ano e ideia (guias/producao/objetos-obra.md); sem IA, vale o vocabulário fixo."""
    e, o = p.entrada, p.entrada.get("obra") or {}
    texto = f"{e.get('titulo') or ''} {e.get('texto') or ''}"
    try:
        from ..idioma_tela import do_projeto
        from ..llm import perguntar
        pedido = (f"Quadro: {o.get('titulo') or '?'}, de {o.get('pintor') or '?'} ({o.get('ano') or '?'}).\n"
                  f"Idioma do vídeo: {do_projeto(p)}.\nIDEIA DO VÍDEO:\n{texto[:3000]}\n\nListe os 'objetos' a procurar no quadro.")
        r = perguntar(pedido, S_OBJETOS, projeto=p, etapa="mapa_obra.objetos", timeout=300)["objetos"]
        vistos, out = set(), []
        for x in r:
            ws = str(x.get("en") or "").lower().split()[:4]
            while ws and ws[-1] in ("on", "in", "of", "the", "at", "a", "with", "and"):  # "sun reflection on" não serve
                ws.pop()
            en, rot = " ".join(ws), str(x.get("rotulo") or "").strip()[:40]
            if en and rot and en not in vistos and en.replace(" ", "").isascii():
                vistos.add(en)
                out.append([en, rot])
        if out:
            return out[:12]
    except Exception as ex:  # IA ausente: o mapa sai com o vocabulário fixo e a conferência à mão completa
        p.aviso("MAPA_OBJETOS_SEM_IA", f"A lista de objetos do quadro não veio da IA ({str(ex)[:120]}): o mapa usa só o "
                                       "vocabulário fixo; confira o mapa e desenhe as caixas que faltarem.")
    return vocab_da_ideia(texto)


def sem_duplicadas(brutas: list[dict], dentro: float = 0.8) -> list[dict]:
    """Tira a região repetida (18/11: a mesma barca duas vezes, uma caixa dentro da outra): caixa com 80% ou mais
    da área dentro de outra do mesmo objeto (classe ou rótulo) sai; fica a de maior confiança. A máscara dela é apagada."""
    area = lambda c: max(1e-9, (c[2] - c[0]) * (c[3] - c[1]))  # noqa: E731

    def contida(a, b):
        ix, iy = max(0.0, min(a[2], b[2]) - max(a[0], b[0])), max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
        return ix * iy / min(area(a), area(b)) >= dentro
    ficam = []
    for b in sorted(brutas, key=lambda b: -(b.get("pontuacao") or 0)):
        if any((b["classe"] == f["classe"] or b["rotulo"] == f["rotulo"]) and contida(b["caixa"], f["caixa"]) for f in ficam):
            Path(b["mascara"]).unlink(missing_ok=True)
        else:
            ficam.append(b)
    return [b for b in brutas if b in ficam]


def no_idioma(p, regs: list[dict]) -> list[dict]:
    """Os rótulos do detector (português, com o lugar quando repetem) no idioma do vídeo, numa chamada só (os que vieram
    da ideia já estão nele e voltam iguais)."""
    from ..idioma_tela import do_projeto
    idioma = do_projeto(p)
    faltam = [r for r in regs if r["origem"] == "detector" and not r.get("editado")]
    if idioma == "pt" or not faltam:
        return regs
    try:
        from ..llm import perguntar
        pedido = (f"Idioma do vídeo: {idioma}. Devolva em 'traducoes' cada rótulo abaixo traduzido, na mesma ordem:\n"
                  + "\n".join(f"- {r['rotulo']}" for r in faltam))
        tr = perguntar(pedido, S_TRADUCOES, projeto=p, etapa="mapa_obra.rotulos", timeout=300)["traducoes"]
        if len(tr) == len(faltam):
            for r, t in zip(faltam, tr):
                if str(t).strip():
                    r["rotulo"] = str(t).strip()[:60]
    except Exception as ex:
        p.aviso("MAPA_ROTULO_PT", f"Os rótulos do mapa ficaram em português ({str(ex)[:120]}); corrija em Conferir mapa.")
    return regs


def _rodar(p, caixas: list | None = None, ideia: list | None = None) -> list[dict]:
    trab = arquivo(p, "trabalho_mapa.json")
    gravar_json(trab, {"imagem": str(arquivo(p, "obra.jpg")), "pasta": str(arquivo(p)), **({"caixas": caixas} if caixas else {}),
                       **({"ideia": ideia} if ideia and not caixas else {})})
    saida = rodar_gpu("mapa_obra_gpu.py", str(trab), timeout=1800, tentativas=3)
    fim = next((json.loads(l) for l in reversed(saida.splitlines()) if l.startswith('{"regioes"')), None)
    if fim is None:
        raise RuntimeError("o mapa da obra não devolveu regiões (gpu/mapa_obra_gpu.py)")
    return fim["regioes"]


def etapa_mapa_obra(p) -> str:
    obra = p.entrada.get("obra") or {}
    _obter_obra(p, obra)
    mapa = ler(p)
    if mapa and mapa.get("conferido"):  # a pessoa conferiu: nunca apagar o que ela corrigiu
        log(f"  mapa da obra conferido à mão: {len(mapa['regioes'])} regiões")
        return gravar(p, mapa)
    log("  mapa da obra: achando figuras e objetos na placa")
    (arquivo(p, "mascaras")).mkdir(parents=True, exist_ok=True)
    regs = no_idioma(p, numerar(sem_duplicadas(_rodar(p, ideia=objetos_da_ideia(p))), arquivo(p)))
    if not regs:
        p.aviso("MAPA_OBRA_VAZIO", "Nenhuma figura achada no quadro: desenhe as caixas em Conferir mapa ou o roteiro "
                                   "fica sem figura em foco.")
    mapa = {"obra": {k: v for k, v in obra.items() if k in ("titulo", "pintor", "ano", "museu", "url")},
            "regioes": regs, "conferido": False}
    log(f"  mapa da obra: {len(regs)} regiões ({', '.join(r['id'] + ' ' + r['rotulo'] for r in regs)[:200]})")
    return gravar(p, mapa)


# ------------------------------- conferência humana (botão "Conferir mapa") -------------------------------

def _depois_de_editar(p, mapa: dict) -> dict:
    """Grava a conferência. Antes do roteiro: o roteiro pega o mapa novo na próxima rodada (hash novo). Com o roteiro já
    pronto (18/11): o hash fica, senão o roteiro E a voz seriam refeitos inteiros; as figuras do roteiro ficam
    marcadas como do mapa velho e se refazem sozinhas com refazer_figuras (rota POST .../figuras {"refazer": true})."""
    mapa["conferido"] = True
    h = gravar(p, mapa)
    et, rot = p.m.get("etapas", {}).get("mapa_obra"), p.m.get("etapas", {}).get("roteiro")
    if et and et.get("status") == "ok":
        if rot and rot.get("status") == "ok":
            et["mapa_depois_do_roteiro"] = h
        else:
            et["hash_saida"] = h
        p.salvar()
    return mapa


def refazer_figuras(p) -> list[dict]:
    """Só as figuras do roteiro (o trecho de cada região e o cartão) de novo, com o mapa de agora, sem mexer no texto nem
    na voz: a mesma micro-skill do roteiro (roteiro._figuras, conferida por código). O render refaz as cenas das figuras."""
    from .roteiro import _figuras
    arq = p.caminho("roteiro.json")
    rot = ler_json(arq, {}) or {}
    if not rot.get("texto"):
        raise ValueError("o roteiro ainda não existe: as figuras saem junto com ele")
    rot["figuras"] = _figuras(p, rot["texto"], ler(p))
    gravar_json(arq, rot)
    et = p.m.get("etapas", {}).get("mapa_obra") or {}
    if et.pop("mapa_depois_do_roteiro", None):
        p.salvar()
    return rot["figuras"]


def editar(p, rid: str, rotulo: str | None = None, apagar: bool = False) -> dict:
    mapa = ler(p) or {"regioes": []}
    reg = next((r for r in mapa["regioes"] if r["id"] == rid), None)
    if reg is None:
        raise ValueError(f"região {rid} não existe no mapa")
    if apagar:
        mapa["regioes"].remove(reg)
        arquivo(p, "mascaras", f"{rid}.png").unlink(missing_ok=True)
    elif rotulo is not None and rotulo.strip():
        reg["rotulo"], reg["editado"] = rotulo.strip()[:60], True
    return _depois_de_editar(p, mapa)


def adicionar_caixa(p, caixa: list[float], rotulo: str) -> dict:
    """Caixa desenhada à mão (0 a 1 na imagem) → o SAM recorta a figura dentro dela → região nova."""
    x0, y0, x1, y1 = (max(0.0, min(1.0, float(v))) for v in caixa)
    if x1 - x0 < 0.01 or y1 - y0 < 0.01:
        raise ValueError("caixa pequena demais")
    mapa = ler(p) or {"regioes": []}
    novas = _rodar(p, [{"caixa": [x0, y0, x1, y1], "rotulo": (rotulo or "").strip()[:60] or "região marcada"}])
    mapa["regioes"] = numerar(novas, arquivo(p), mapa["regioes"])
    mapa["regioes"][-1]["editado"] = True
    return _depois_de_editar(p, mapa)


# ------------------------------------------- roteiro -------------------------------------------

def para_roteiro(mapa: dict | None) -> str:
    """O mapa como a IA do roteiro lê (curto: só id, rótulo, lugar na grade e tamanho)."""
    if not mapa or not mapa.get("regioes"):
        return ""
    linhas = [f"- {r['id']}: {r['rotulo']} ({r['posicao']}; {round((r.get('area') or 0) * 100)}% do quadro)" for r in mapa["regioes"]]
    return ("\n\nMAPA DA OBRA (as ÚNICAS regiões que existem; analise só estas, nunca invente figura ou objeto fora daqui; "
            "a ordem de lugar na fala usa a posição indicada):\n" + "\n".join(linhas))


S_FIGURAS = {
    "type": "object",
    "properties": {"figuras": {"type": "array", "items": {"type": "object", "properties": {
        "regiao": {"type": "string", "description": "id da região do mapa, como R2"},
        "comeca_com": {"type": "string", "description": "as 6 primeiras palavras do trecho que analisa a região, copiadas do roteiro"},
        "titulo": {"type": "string", "description": f"nome curto da figura no idioma da narração, até {TITULO_MAX} letras"},
        "curiosidades": {"type": "array", "items": {"type": "string"},
                         "description": f"1 ou 2 curiosidades curtas (pigmento, ano, pincel, contexto), até {CURIOSIDADE_MAX} letras cada"}},
        "required": ["regiao", "comeca_com", "titulo", "curiosidades"]}}},
    "required": ["figuras"],
}


def pedido_figuras(mapa: dict, texto: str, motivos: list[str]) -> str:
    refazer = f"\nA LISTA ANTERIOR FOI REPROVADA. Corrija: {'; '.join(motivos)}\n" if motivos else ""
    return (f"Leia o roteiro e liste, na ordem da fala, cada trecho que analisa uma região do mapa da obra.{refazer}\n"
            "Regras: 'regiao' é um id que EXISTE no mapa; 'comeca_com' são as 6 primeiras palavras do trecho, copiadas "
            f"letra por letra do roteiro; 'titulo' até {TITULO_MAX} letras; 'curiosidades' 1 ou 2, cada uma até "
            f"{CURIOSIDADE_MAX} letras, no idioma da narração, só com fatos que o roteiro ou a pesquisa trazem (pigmento, "
            "ano, pincel, contexto). De 2 a 8 figuras; a mesma região só volta se o roteiro voltar a ela."
            f"{para_roteiro(mapa)}\n\nROTEIRO:\n{texto}")


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKC", s or "").lower().replace("’", "'")
    return " ".join("".join(ch if ch.isalnum() or ch in "' " else " " for ch in s).split())


def conferir_figuras(figuras: list[dict], mapa: dict, texto: str) -> list[str]:
    """Motivos de reprovação (vazio = passou), por código: região que não existe, trecho que não está no roteiro, cartão
    comprido ou sem curiosidade."""
    ids = {r["id"] for r in (mapa or {}).get("regioes") or []}
    t = _norm(texto)
    motivos = []
    for f in figuras or []:
        rid = str(f.get("regiao") or "").strip().upper()
        if rid not in ids:
            motivos.append(f"a região {rid or '(vazia)'} não existe no mapa (existem: {', '.join(sorted(ids)) or 'nenhuma'})")
        if not _norm(f.get("comeca_com")) or _norm(f.get("comeca_com")) not in t:
            motivos.append(f"'{str(f.get('comeca_com'))[:50]}' não está no roteiro")
        if not f.get("titulo") or len(f["titulo"]) > TITULO_MAX:
            motivos.append(f"título de {rid} vazio ou com mais de {TITULO_MAX} letras")
        cur = f.get("curiosidades") or []
        if not 1 <= len(cur) <= 2 or any(not c or len(c) > CURIOSIDADE_MAX for c in cur):
            motivos.append(f"{rid}: 1 ou 2 curiosidades de até {CURIOSIDADE_MAX} letras")
    return motivos


def corrigir_figura(p, i, titulo, curiosidades) -> list[dict]:
    """Corrige o cartão de UMA figura depois do roteiro (18/11: "segundo as fontes da época" sem fonte). A mesma
    conferência do roteiro vale aqui; o render refaz só as cenas dessa figura (o cartão entra na assinatura da cena)."""
    arq = p.caminho("roteiro.json")
    rot = ler_json(arq, {}) or {}
    figs = rot.get("figuras") or []
    if not isinstance(i, int) or not 0 <= i < len(figs):
        raise ValueError("figura inválida")
    nova = {**figs[i], **({"titulo": str(titulo).strip()} if titulo is not None else {}),
            **({"curiosidades": [str(c).strip() for c in curiosidades if str(c).strip()]} if isinstance(curiosidades, list) else {})}
    if motivos := conferir_figuras([nova], ler(p), rot.get("texto") or ""):
        raise ValueError("; ".join(motivos))
    figs[i] = nova
    gravar_json(arq, rot)
    return figs


def figuras_validas(figuras: list[dict], mapa: dict, texto: str) -> list[dict]:
    """Só as figuras que passam sozinhas: a que sobrou reprovada sai (vira aviso em quem chama), nunca entra inventada."""
    return [dict(f, regiao=str(f["regiao"]).strip().upper()) for f in figuras or [] if not conferir_figuras([f], mapa, texto)]


# ------------------------------------------- render -------------------------------------------

def foco_da_regiao(reg: dict, w: int, h: int, W: int, H: int, dur_s: float = 10.0) -> dict:
    """`foco` de camera_obra para a caixa: zoom sutil sobre a tela cheia (camera_obra.ZOOM_REL, pela duração do passeio;
    até onde a obra tem pixels) e, se a figura é mais alta que a janela, a câmera mira a parte de cima dela (o rosto)."""
    from .camera_obra import ZOOM_REL, _corte, regua
    x0, y0, x1, y1 = reg["caixa"]
    bh = max(0.02, y1 - y0)
    _, _, cw, ch = _corte(w, h, W, H)  # zoom z mostra cw/z × ch/z pixels da tela do quadro inteiro
    enche = max(cw / w, ch / h)  # o quadro enchendo a tela
    teto = max(enche * 1.05, min(4.0, cw / (0.85 * W)))  # além disso a obra aparece borrada
    z = min(enche * regua(dur_s, ZOOM_REL), teto)
    vis_h = ch / (z * h)  # fração da altura do quadro que a janela mostra
    cy = (y0 + y1) / 2 if bh <= vis_h * 0.9 else y0 + vis_h * 0.45
    return {"x": round((x0 + x1) / 2, 4), "y": round(cy, 4), "zoom": round(z, 3)}


PERTO_MAX = 2.4      # de perto: no máximo 2,4× o quadro enchendo a tela (e nunca além dos pixels da obra)
PASSEIO_MIN_S = 4.0  # passeio por dentro da figura só com pelo menos 4 s depois da chegada (senão fica parada com a deriva)


def passeio_da_regiao(reg: dict, w: int, h: int, W: int, H: int, dur_s: float) -> tuple[dict, dict | None]:
    """(foco do começo, foco do fim ou None) do passeio por dentro da figura (passeio da esquerda para a
    direita ou de cima para baixo, mostrando os detalhes): o zoom faz o lado curto da região encher a janela (com folga) e a
    câmera percorre o lado comprido, de cima para baixo (figura alta) ou da esquerda para a direita (grupo largo).
    Região que já cabe inteira de perto: (ela inteira de perto, None), parada com a deriva. Trecho curto: (o foco sutil
    de sempre, None)."""
    from .camera_obra import ZOOM_S, _corte, regua
    base = foco_da_regiao(reg, w, h, W, H, dur_s)
    if dur_s - regua(dur_s, ZOOM_S) < PASSEIO_MIN_S:
        return base, None
    x0, y0, x1, y1 = reg["caixa"]
    bw, bh = max(0.02, x1 - x0), max(0.02, y1 - y0)
    _, _, cw, ch = _corte(w, h, W, H)
    enche = max(cw / w, ch / h)
    teto = max(base["zoom"], min(enche * PERTO_MAX, max(enche * 1.05, min(4.0, cw / (0.85 * W)))))
    alta = bh * h / (bw * w) > H / W
    z = min(teto, max(base["zoom"], (cw / (w * bw * 1.3)) if alta else (ch / (h * bh * 1.3))))
    vis = ch / (z * h) if alta else cw / (z * w)  # o lado comprido da janela, em fração do quadro
    a0, a1 = (y0, y1) if alta else (x0, x1)
    if a1 - a0 <= vis * 1.1:
        zf = min(teto, max(base["zoom"], min(cw / (w * bw * 1.3), ch / (h * bh * 1.3))))  # ela inteira, com folga
        return {"x": round((x0 + x1) / 2, 4), "y": round((y0 + y1) / 2, 4), "zoom": round(zf, 3)}, None
    meio = round((x0 + x1) / 2 if alta else (y0 + y1) / 2, 4)
    ini, fim = round(a0 + vis * 0.45, 4), round(a1 - vis * 0.45, 4)
    f = (lambda v: {"x": meio, "y": v, "zoom": round(z, 3)}) if alta else (lambda v: {"x": v, "y": meio, "zoom": round(z, 3)})  # noqa: E731
    return f(ini), f(fim)


def segmentos(cenas: list[dict], figuras: list[dict], fps: int) -> dict[int, dict]:
    """Cena (índice) → {fig, idx, k, q_seg, n_seg}: cada figura começa na cena cuja fala tem o 'comeca_com' e segue nas
    cenas seguintes até a próxima figura ou FIGURA_MAX_S. Uma figura não toma cena de outra."""
    inicio = {}
    falas = [_norm(c.get("fala")) for c in cenas]
    for f in figuras:
        alvo = _norm(f["comeca_com"])[:40]
        # fala vazia (tela preta do fim) não casa com nada; fala curta demais ("il crie") só casa se contiver o começo
        i = next((i for i, fa in enumerate(falas) if alvo and fa and (alvo in fa or (len(fa) >= 12 and fa[:40] in alvo))), None)
        if i is not None and i in inicio:  # duas figuras começam na mesma cena: a 2ª fica com a cena seguinte
            i = i + 1 if i + 1 < len(cenas) and falas[i + 1] and i + 1 not in inicio else None
        if i is not None:
            inicio[i] = f
    seg, ordem = {}, sorted(inicio)
    for a, i in enumerate(ordem):
        fim_lim = ordem[a + 1] if a + 1 < len(ordem) else len(cenas)
        grupo, dur = [], 0.0
        for j in range(i, fim_lim):
            d = float(cenas[j]["fim"]) - float(cenas[j]["ini"])
            outra = str(cenas[j].get("obra") or "").upper() not in ("", "INTEIRA", str(inicio[i]["regiao"]).upper())
            if grupo and (dur + d > FIGURA_MAX_S or outra):  # a cena já fala de outra região ou é de contexto (18/11)
                break
            grupo.append(j)
            dur += d
        q, tot = 0, sum(max(1, round(float(cenas[j]["fim"]) * fps) - round(float(cenas[j]["ini"]) * fps)) for j in grupo)
        for k, j in enumerate(grupo):
            seg[j] = {"fig": inicio[i], "idx": a, "k": k, "q_seg": q, "n_seg": tot}
            q += max(1, round(float(cenas[j]["fim"]) * fps) - round(float(cenas[j]["ini"]) * fps))
    return seg


_PAC = RAIZ / "motion_pacotes"
# O cartão do comentário (campo `figura_texto`): cada modelo leva as letras e as cores de um estilo da biblioteca.
# Os nomes e o "quando usar" estão em guias/producao/figuras-obra.md, para a IA escolher.
MODELOS = {
    "balao": {"nome": "Balão", "pacote": "mimico.galeria-sombria",
              "fontes": ("Cinzel-600.ttf", "CormorantGaramond-500.ttf")},
    "maquina": {"nome": "Máquina de escrever", "pacote": "mimico.galeria-sombria",
                "fontes": ("Cinzel-600.ttf", "LibreBaskerville-400.ttf")},
    "galeria": {"nome": "Galeria sombria", "pacote": "mimico.galeria-sombria",
                "fontes": ("Cinzel-600.ttf", "LibreBaskerville-400.ttf")},
    "cinematico": {"nome": "Cinematográfico", "pacote": "code2mp4.cinematic", "fontes": ("Cormorant-600.ttf", "Inter-300.ttf")},
    "impasto": {"nome": "Impasto (tinta a óleo)", "pacote": "lemo.impasto",
                "fontes": ("CormorantSC-500.ttf", "CormorantGaramond-600i.ttf")},
    "cinejornal": {"nome": "Cinejornal", "pacote": "lemo.newsreel", "fontes": ("Oswald-600.ttf", "OldStandardTT-400.ttf")},
}
TEXTOS = tuple(MODELOS)
TITULOS = ("titulo", "capitulo")  # o único motion que fica no modo figura em foco (padrão do estúdio)


def fontes_do_modelo(modelo: str) -> dict:
    m = MODELOS[modelo]
    return {k: str(_PAC / m["pacote"] / "assets" / a) for k, a in zip(("rotulo", "texto"), m["fontes"])}


def modelo_valido(modelo) -> str:
    """O modelo pedido, se as letras dele vieram nesta versão (cada modelo usa as de um estilo da biblioteca); senão o
    primeiro que veio. Em toda versão completa é o balão."""
    tem = [m for m in MODELOS if all(Path(x).is_file() for x in fontes_do_modelo(m).values())]
    return modelo if modelo in tem else (tem[0] if tem else "balao")


def credito(obra: dict | None) -> str:
    """A obra nos créditos e na descrição: título, pintor, ano, museu, licença e endereço (só o que o projeto tem)."""
    o = obra or {}
    quem = ", ".join(str(o[k]) for k in ("pintor", "ano") if o.get(k))
    return " — ".join(str(x) for x in (f"“{o['titulo']}”" if o.get("titulo") else "", quem, o.get("museu"), o.get("licenca"),
                                        o.get("url")) if x)


def para_direcao(p) -> str:
    """O pedaço do pedido da direção no vídeo de análise de UM quadro: o mapa e o campo 'obra' de cada cena."""
    mapa = ler(p) if p.entrada.get("obra") else None
    if not mapa:
        return ""
    regs = "\n".join(f"  {r['id']}: {r['rotulo']} ({r.get('lugar') or r.get('posicao', '')})" for r in mapa["regioes"])
    return ("- ANÁLISE DE UM QUADRO: em TODA cena preencha 'obra' com o id da região do MAPA DA OBRA de que a fala trata "
            "(ex.: 'R3'), 'inteira' quando a fala é do quadro todo, ou 'contexto' SÓ quando a fala cita OUTRA coisa (o pintor, "
            "o museu, outra obra, um documento, um lugar). Na dúvida, 'inteira'. Marque a região em TODAS as cenas seguidas "
            "em que a fala continua nela (a figura fica acesa enquanto a região está marcada); contexto é raro (no máximo 12% "
            "do vídeo), nunca no meio do trecho de uma região. Cena que não é 'contexto' mostra o próprio "
            f"quadro: não busque outra pintura nem outra versão dele.\nMAPA DA OBRA:\n{regs}\n")


def _nomes_do_contexto(cena: dict) -> list[str]:
    """O que a cena de contexto cita pelo nome: a pessoa (sobrenome), o lugar e os anos de 4 algarismos da 1ª busca."""
    import re
    nomes = [n.split()[-1] for n in (cena.get("pessoa"), cena.get("lugar")) if n and str(n).strip()]
    return [_norm(n) for n in nomes if len(_norm(n)) >= 3] + re.findall(r"\b1[0-9]{3}\b", " ".join((cena.get("busca") or [])[:1]))


RETRATO = ("portrait", "autoportrait", "self portrait", "retrato", "photo", "photograph", "nadar")


def contexto_nomeado(cena: dict, res: dict, pintor: str | None = None) -> bool:
    """Regra do contexto no vídeo de arte (18/11: 9 de 20 contextos ruins): só vale material cuja fonte (título,
    página, autor) cita o que a cena nomeia. Cena sem nome nenhum, imagem gerada ou fonte sem o nome = volta para a obra.
    2ª volta: o nome do pintor casava com QUALQUER quadro dele (L'Atelier, uma paisagem): obra do próprio pintor
    só vale se for retrato dele. shortcut: outro quadro do pintor citado pela fala volta para a obra; liberar quando a
    direção tiver um campo com o título da outra obra."""
    from urllib.parse import unquote
    nomes, f = _nomes_do_contexto(cena), res.get("fonte") or {}
    fonte = _norm(unquote(" ".join(str(f.get(k) or "") for k in ("titulo", "pagina", "autor"))).replace("_", " "))
    if res.get("tipo") == "motion":
        return True
    sobrenome = _norm(str(pintor or "").split()[-1]) if str(pintor or "").strip() else ""
    if sobrenome and len(sobrenome) >= 3 and sobrenome in fonte and not any(r in fonte for r in RETRATO):
        return False
    pessoa = str(cena.get("pessoa") or "").strip()
    if pessoa:  # 4ª volta: "Edmond Renoir" casava com o retrato de Madame Edmond Renoir e com qualquer Renoir
        cita = _cita_pessoa(pessoa, _ascii(fonte), bool(sobrenome) and _ascii(pessoa).split()[-1:] == [_ascii(sobrenome)])
        if cita is not None:
            return cita
        nomes = _nomes_do_contexto({**cena, "pessoa": None})  # a pessoa não está na fonte: valem o lugar e o ano
    return any(n in fonte for n in nomes)


PARENTE = set("""madame mme mrs miss mademoiselle mlle wife epouse femme veuve widow fils son daughter fille frere brother soeur
sister pere father mere mother jr junior senhora esposa filho filha irmao irma""".split())


def _ascii(s: str) -> str:
    return " ".join(unicodedata.normalize("NFKD", _norm(s)).encode("ascii", "ignore").decode().replace("'", " ").split())


def _cita_pessoa(pessoa: str, fonte: str, e_o_pintor: bool = False) -> bool | None:
    """A fonte (já em _ascii) é DESTA pessoa? False = o sobrenome dela vem colado a um parente ("Madame Edmond Renoir",
    "Edmond Renoir Jr"): é outra pessoa. True = todas as palavras do nome estão lá ("Jules Adeline - Champfleury" vale
    para Jules Champfleury; o pintor: o sobrenome num retrato basta). None = a fonte não cita a pessoa."""
    ws = _ascii(pessoa).split()
    toks = fonte.split()
    if not ws or len(ws[-1]) < 3 or ws[-1] not in toks:
        return None
    for k, t in enumerate(toks):
        if t == ws[-1] and PARENTE & {*toks[max(0, k - len(ws) - 1):k], *toks[k + 1:k + 2]}:
            return False
    if all(x in toks for x in ws if len(x) >= 3) or (e_o_pintor and any(r in fonte for r in RETRATO)):
        return True
    return None


CONTEXTO_TETO = 0.12  # no vídeo de arte o padrão é o quadro: contexto real cobre no máximo 12% do tempo (num teste: 25%)


def _contexto_no_quadro(cenas: list[dict], pintor: str | None = None) -> None:
    """Contexto no meio do trecho de uma região (a cena de antes e a de depois falam da mesma região) vira essa região;
    acima de CONTEXTO_TETO do tempo, voltam ao quadro inteiro primeiro os sem nome (pessoa ou lugar), depois os que só
    citam o pintor (costumam trazer outro quadro dele), e em cada grupo os mais longos. Os de motion (título, capítulo) não contam: no modo figura em foco viram o quadro em tela cheia."""
    dur = lambda c: float(c.get("fim", 0) or 0) - float(c.get("ini", 0) or 0)  # noqa: E731
    ctx = [i for i, c in enumerate(cenas) if c.get("obra") == "contexto" and c.get("tipo") not in ("motion", "preto")]
    for i in ctx:
        a, d = cenas[i - 1] if i else {}, cenas[i + 1] if i + 1 < len(cenas) else {}
        if a.get("tipo") == d.get("tipo") == "obra" and a.get("obra") == d.get("obra") not in (None, "inteira"):
            cenas[i]["tipo"], cenas[i]["obra"] = "obra", a["obra"]
    ctx = [i for i in ctx if cenas[i]["obra"] == "contexto"]
    teto = CONTEXTO_TETO * sum(dur(c) for c in cenas)
    so_pintor = lambda c: bool(pintor) and _norm(str(c.get("pessoa") or "")) in _norm(pintor) and not c.get("lugar")  # noqa: E731
    ordem = sorted(ctx, key=lambda i: (2 if not (cenas[i].get("pessoa") or cenas[i].get("lugar")) else 1 if so_pintor(cenas[i]) else 0,
                                       dur(cenas[i])))
    usado = 0.0
    for i in ordem:
        if usado + dur(cenas[i]) <= teto:
            usado += dur(cenas[i])
        else:
            cenas[i]["tipo"], cenas[i]["obra"] = "obra", "inteira"


def na_obra(p, cenas: list[dict]) -> list[dict]:
    """Por CÓDIGO, depois da direção: cena de imagem cujo 'obra' não é 'contexto' vira tipo 'obra' (mídia fixa, sem busca nem
    juiz); região que não existe no mapa = o quadro inteiro. Na dúvida (campo vazio) vale a obra."""
    mapa = ler(p) if p.entrada.get("obra") else None
    if not mapa:
        return cenas
    ids = {r["id"] for r in mapa["regioes"]}
    for c in cenas:
        v = str(c.get("obra") or "").strip()
        if c.get("tipo") in ("motion", "preto") or v.lower() == "contexto":
            continue
        c["tipo"], c["obra"] = "obra", v.upper() if v.upper() in ids else "inteira"
    _contexto_no_quadro(cenas, (p.entrada.get("obra") or {}).get("pintor"))
    n = sum(c.get("tipo") == "obra" for c in cenas)
    log(f"  análise de pintura: {n} cena(s) no próprio quadro, {sum(c.get('obra') == 'contexto' for c in cenas)} de contexto")
    return cenas


def sem_motion_generico(sobre: list[dict]) -> list[dict]:
    """Modo figura em foco: nada de seta, contorno, destaque, lista ou cartão genérico por cima do quadro; só o título."""
    return [o for o in sobre if (o.get("motion") or {}).get("modelo") in TITULOS]


def preparar(p, cenas: list[dict], midia: dict, fps: int, W: int, H: int) -> dict[int, dict]:
    """Antes do render: as cenas de cada figura do roteiro ficam na obra (mídia fixa) com `foco` na caixa da região, e as
    cenas de motion genérico (lista, número, destaque…) viram o quadro em tela cheia, e as cenas do próprio quadro (tipo
    'obra' da mídia) ganham a câmera na região que a direção marcou. Devolve os passeios por índice de cena."""
    obra = arquivo(p, "obra.jpg")
    mapa = ler(p) if p.entrada.get("obra") else None
    if not mapa or not obra.exists():
        return {}
    figs = (ler_json(p.caminho("roteiro.json"), {}) or {}).get("figuras") or []
    regs = {r["id"]: r for r in mapa["regioes"]}
    sumiram = [f["regiao"] for f in figs if f.get("regiao") not in regs]
    if sumiram:  # apagada na conferência depois do roteiro: a figura sai, nunca aponta para o lugar errado
        p.aviso("MAPA_FIGURA_SUMIU", f"Regiões {', '.join(sumiram)} saíram do mapa depois do roteiro: essas figuras ficam sem foco.")
    if ((getattr(p, "m", None) or {}).get("etapas", {}).get("mapa_obra") or {}).get("mapa_depois_do_roteiro"):
        p.aviso("MAPA_FIGURAS_VELHAS", "O mapa mudou depois do roteiro e as figuras são do mapa velho: use 'Refazer figuras' "
                                       "(POST /api/projetos/<p>/figuras {\"refazer\": true}); texto e voz ficam.")
    validas = [f for f in figs if f.get("regiao") in regs]
    seg = segmentos(cenas, validas, fps)
    if len({id(s["fig"]) for s in seg.values()}) < len(validas):
        p.aviso("MAPA_FIGURA_SEM_CENA", "Alguma figura do roteiro não achou a cena dela (fala diferente ou duas figuras na mesma "
                                        "cena e na seguinte): ficou sem foco, em vez de cair numa cena sem relação.")
    from PIL import Image
    from .camera_obra import _corte
    with Image.open(obra) as im:
        w, h = im.size
    _, _, cw, ch = _corte(w, h, W, H)
    fixa = lambda n: {"n": n, "meio": "foto", "arquivo": f"{PASTA}/obra.jpg", "tipo": "obra"}  # noqa: E731
    cheia = {"x": 0.5, "y": 0.5, "zoom": round(max(cw / w, ch / h), 3)}  # o quadro em tela cheia
    textos: dict[int, list] = {}  # cena (índice) → [(q0, q1, nome, texto)] nos quadros da cena: vão no cartão (4ª volta)
    por_n = {c["n"]: i for i, c in enumerate(cenas)}
    for i, c in enumerate(cenas):
        m = midia.get(c["n"]) or {}
        if m.get("tipo") == "obra":  # a fala trata do próprio quadro (na_obra): câmera na região dela, sem cartão nem escurecer
            reg = regs.get(c.get("obra"))
            c["foco"] = foco_da_regiao(reg, w, h, W, H, float(c["fim"]) - float(c["ini"])) if reg else dict(cheia)
        elif m.get("meio") == "motion" and (m.get("motion") or {}).get("modelo") not in TITULOS:
            midia[c["n"]] = fixa(c["n"])  # data, citação, lista: no modo figura em foco vira um recorte, o texto vai no cartão
            c["foco"], c["_era_motion"] = dict(cheia), True
            if t := texto_do_motion(m.get("motion")):
                textos[i] = [(0, round(float(c["fim"]) * fps) - round(float(c["ini"]) * fps), *t)]
    for o in ler_json(p.caminho("direcao", "sobreposicoes.json"), []) or []:  # o motion por cima que sem_motion_generico tira
        if (i := por_n.get(o.get("cena"))) is not None and (t := texto_do_motion(o.get("motion"))):
            f0 = round(float(cenas[i]["ini"]) * fps)
            textos.setdefault(i, []).append((round(float(o["ini"]) * fps) - f0, round(float(o["fim"]) * fps) - f0, *t))
    for i, s in seg.items():
        c = cenas[i]
        midia[c["n"]] = fixa(c["n"])
        c["foco"] = foco_da_regiao(regs[s["fig"]["regiao"]], w, h, W, H, s["n_seg"] / fps)
    recortes(cenas, midia, seg, regs, str((p.entrada.get("obra") or {}).get("titulo") or ""))
    return trechos(cenas, midia, seg, regs, fps, w, h, W, H, textos)


def texto_do_motion(mo: dict | None) -> tuple[str, str] | None:
    """(nome, comentário) do cartão para o texto de um motion de data, número, citação, lugar, lista ou palavra-chave: no
    modo figura em foco o motion não vai por cima do quadro (lote 2) e o texto sumia da tela (num vídeo refeito: 0%)."""
    mo = mo or {}
    if mo.get("modelo") in TITULOS:
        return None
    v = lambda k: str(mo.get(k) or "").strip()  # noqa: E731
    if mo.get("itens"):
        nome, texto = v("rotulo") or v("titulo"), " · ".join(str(x).strip() for x in mo["itens"] if str(x).strip())
    elif v("valor"):
        nome, texto = v("valor"), v("rotulo")
    elif mo.get("modelo") == "citacao":
        nome, texto = v("autor"), v("texto") if v("texto")[:1] in "«“\"" or not v("texto") else f"“{v('texto')}”"
    else:
        nome, texto = v("rotulo"), v("texto")
    if not texto:
        nome, texto = "", nome
    return (nome[:TITULO_MAX], texto) if texto else None


_VAZIAS = set("""le la les l un une des du de d au aux et en sur sous dans avec par pour son sa ses leur cette ce ces qui que
o a os as um uma uns umas do da dos das no na nos nas em com por para seu sua e the an of on in at with and his her its el
los las del con figure figura figures region regiao marcada gauche droite centre milieu haut bas premier plan fond esquerda
direita centro meio cima embaixo left right center middle top bottom deuxieme segunda second autre outra""".split())


def _palavras(s: str) -> list[str]:
    t = unicodedata.normalize("NFKD", (s or "").lower()).encode("ascii", "ignore").decode()
    ws = "".join(ch if ch.isalnum() else " " for ch in t).split()
    return [w[:5] for w in ws if len(w) >= 4 and w not in _VAZIAS and not w.isdigit()]


def _raizes(s: str) -> set[str]:
    return set(_palavras(s))


def regiao_da_fala(fala: str, regs: dict, titulo: str = "") -> str | None:
    """A região cujo nome a fala cita ("le soleil" → o sol): a de maior parte do rótulo na fala; empate = a de mais
    palavras, depois a citada primeiro, depois a menor. O título da obra DITO na fala não conta (ex.: "Impression,
    soleil levant" acendia o sol a cada vez que o título vinha); a mesma palavra fora do título conta (4ª volta: tirar
    as palavras do título da fala inteira apagava "le soleil orangé", e "les barques des passeurs" ia à 2ª barca)."""
    f = _norm(fala)
    if _norm(titulo):
        f = f.replace(_norm(titulo), " ")
    pal = _palavras(f)
    rf = set(pal)

    def nota(rid):
        rot = _raizes(regs[rid]["rotulo"])
        ach = rot & rf
        return len(ach) / max(1, len(rot)), len(ach), -min((pal.index(w) for w in ach), default=0), -(regs[rid].get("area") or 1)
    melhor = max(regs, key=nota, default=None)
    return melhor if melhor and nota(melhor)[0] > 0 else None


ACENDE_MIN_S = 12.0  # cena sem região que cita uma região só acende sozinha se dura isto (ou se a vizinha já está nela)
RECORTE_MIN_S = 16.0  # bloco sem região entre cenas do quadro inteiro: só vira recorte se dura isto (senão fica o inteiro)
RECORTE_MAX_S = 15.0  # um recorte segue por cenas seguidas até isto; depois, o próximo (alvo novo nunca por cena)
INTEIRA_MAX_S = 45.0  # o mesmo, no recorte da fala do quadro todo (passo 3 de recortes)


def recortes(cenas: list[dict], midia: dict, seg: dict, regs: dict, titulo: str = "") -> None:
    """Cena do quadro sem região (18/11: 46 de 77 cenas no mesmo quadro inteiro parado) ganha um recorte, com a
    câmera calma (2ª volta: o recorte por cena dobrou o vai e volta do zoom):
    - a região que a fala cita acende só se a cena dura ACENDE_MIN_S ou se a vizinha já está nessa região (junta com ela);
    - cenas seguidas que caíram na obra por falta de contexto ou eram motion de texto viram UM bloco: o recorte é a
      região de onde a câmera já está (a vizinha de antes, ou a de depois), sem acender ('~'); longe de qualquer região,
      só se o bloco dura RECORTE_MIN_S, com a região menos mostrada; alvo novo a cada RECORTE_MAX_S, nunca por cena.
    - 4ª volta (vídeo refeito: 38 de 69 cenas no quadro inteiro): o que sobrou no quadro inteiro (a 'inteira' também) em
      cenas seguidas que somam RECORTE_MIN_S ou mais vira recorte sem acender ('~', nunca acende pela vizinha), com a
      região que uma fala dele cita, senão a menos mostrada; alvo novo a cada INTEIRA_MAX_S. Na câmera é sutil, perto do
      quadro inteiro (trechos()), para não somar vai e volta de zoom. Grava c['obra_auto']."""
    obra = f"{PASTA}/obra.jpg"
    dur = [float(c["fim"]) - float(c["ini"]) for c in cenas]
    no_quadro = [(midia.get(c["n"]) or {}).get("arquivo") == obra and "foco" in c for c in cenas]
    chave = [(seg[i]["fig"]["regiao"] if i in seg else c.get("obra") if c.get("obra") in regs else None) if no_quadro[i] else "fora"
             for i, c in enumerate(cenas)]
    cita = [regiao_da_fala(c.get("fala") or "", regs, titulo) if chave[i] is None else None for i, c in enumerate(cenas)]
    for i, c in enumerate(cenas):  # 1) a fala cita uma região
        if rid := cita[i]:
            viz = rid in (chave[i - 1] if i else None, chave[i + 1] if i + 1 < len(cenas) else None)
            if dur[i] >= ACENDE_MIN_S or viz:
                chave[i] = c["obra_auto"] = rid
    mostrado = {rid: sum(d for d, k in zip(dur, chave) if k == rid) for rid in regs}
    caiu = [chave[i] is None and (c.get("obra") == "contexto" or bool(c.get("_era_motion"))) for i, c in enumerate(cenas)]
    for passo in (2, 3):  # 2) blocos de cenas que caíram na obra; 3) o que sobrou no quadro inteiro, se longo
        if passo == 3:
            caiu = [k is None for k in chave]
        i = 0
        while i < len(cenas):
            if not caiu[i]:
                i += 1
                continue
            j = i
            while j + 1 < len(cenas) and caiu[j + 1]:
                j += 1
            antes = (chave[i - 1] or "").rstrip("~") if i else ""
            depois = (chave[j + 1] or "").rstrip("~") if j + 1 < len(cenas) else ""
            # no passo 3 o recorte é sutil (trechos(): perto do quadro inteiro): não precisa seguir na região vizinha
            alvo = None if passo == 3 else antes if antes in regs else depois if depois in regs else None
            if alvo is None and sum(dur[i:j + 1]) < RECORTE_MIN_S:
                i = j + 1
                continue
            acum, junto = 0.0, alvo is not None and passo == 2  # vizinha numa região: continua nela (sem ir e voltar)
            lim = RECORTE_MAX_S if passo == 2 else INTEIRA_MAX_S
            for k in range(i, j + 1):
                if alvo is None or acum >= lim:
                    # alvo novo: a menos mostrada; no quadro todo, antes a região que uma fala deste recorte cita
                    jan = [x for x in range(k, j + 1) if sum(dur[k:x]) < lim]
                    cit = next((cita[x] for x in jan if cita[x] and cita[x] != alvo), None) if passo == 3 else None
                    alvo = cit or min((r for r in regs if r != alvo) or regs, key=lambda r: mostrado[r])
                    acum, junto = 0.0, False
                chave[k] = cenas[k]["obra_auto"] = alvo if junto else alvo + "~"
                mostrado[alvo] += dur[k]
                acum += dur[k]
            i = j + 1


def _chave(i: int, c: dict, m: dict, seg: dict, regs: dict) -> str | None:
    """O assunto da cena no quadro: a região (da figura do roteiro ou do campo 'obra'), 'inteira', ou None (não é o quadro)."""
    if "foco" not in c or m.get("arquivo") != f"{PASTA}/obra.jpg":
        return None
    if i in seg:
        return seg[i]["fig"]["regiao"]
    return c.get("obra") if c.get("obra") in regs else c.get("obra_auto") or "inteira"


def trechos(cenas: list[dict], midia: dict, seg: dict, regs: dict, fps: int, w: int, h: int, W: int, H: int,
            textos: dict | None = None) -> dict[int, dict]:
    """Destaque contínuo (18/11): cenas seguidas do quadro com o mesmo assunto = UM trecho, com uma câmera só (camera_obra.
    trecho) e, se é região, a figura acesa o trecho TODO (o cartão só onde o roteiro tem a figura). Cena (índice) →
    {regiao, fig, cam, luz, troca, janela, textos, evitar, q_seg, n_seg, k, idx}; o render fatia cam e luz pela cena.
    `textos` (preparar): data, citação… em quadros da cena; no trecho viram [q0, q1, nome, texto] (até 2 × CARTAO_S: a
    data que era a cena inteira fica a cena; o motion por cima já traz o tempo dele)
    para o mesmo cartão, que fica longe da figura acesa ou, sem figura, de todas as regiões (`evitar`)."""
    from . import camera_obra
    quadros = [max(1, round(float(c["fim"]) * fps) - round(float(c["ini"]) * fps)) for c in cenas]
    chaves = [_chave(i, c, midia.get(c["n"]) or {}, seg, regs) for i, c in enumerate(cenas)]
    grupos: list[list[int]] = []
    for i, k in enumerate(chaves):
        if k is None:
            continue
        if grupos and chaves[grupos[-1][-1]] == k and grupos[-1][-1] == i - 1:
            grupos[-1].append(i)
        else:
            grupos.append([i])
    out, fim = {}, None
    for a, g in enumerate(grupos):
        k, n = chaves[g[0]], sum(quadros[j] for j in g)
        reg, alvo = regs.get(k), regs.get(k.rstrip("~"))  # 'R3~' = recorte sem acender (recortes())
        de = fim if fim and fim[0] == g[0] - 1 else None  # contexto no meio: a câmera recomeça da tela cheia
        # recorte da fala do quadro todo (recortes, passo 3): o zoom sutil de foco_da_regiao, perto do quadro inteiro, e um
        # passeio lento rumo ao meio do quadro no mesmo zoom, para ir de um recorte ao outro sem entrar e sair (num teste o
        # passeio de perto e a deriva dobravam o vai e volta do zoom)
        suave = alvo and not reg and any(cenas[j].get("obra") == "inteira" and not cenas[j].get("_era_motion") for j in g)
        if suave:
            foco = foco_da_regiao(alvo, w, h, W, H, n / fps)
            ate = {**foco, "x": round(foco["x"] + (0.5 - foco["x"]) * 0.25, 4), "y": round(foco["y"] + (0.5 - foco["y"]) * 0.25, 4)}
        else:
            foco, ate = passeio_da_regiao(alvo, w, h, W, H, n / fps) if alvo else (cenas[g[0]]["foco"], None)
        cam, b = camera_obra.trecho(foco, de and de[1], n, w, h, W, H, fps, parada=alvo is None, ate=ate)
        fim = (g[-1], cam[-1])
        base = {"regiao": reg, "recorte": alvo and alvo["id"], "fig": None, "cam": cam, "n_seg": n, "idx": a,
                "passeio": ate and ("cima-baixo" if ate["x"] == foco["x"] else "esquerda-direita")}
        q_ini, cap = {j: sum(quadros[x] for x in g if x < j) for j in g}, round(2 * camera_obra.CARTAO_S * fps)
        tx = [[q_ini[j] + max(0, q0), q_ini[j] + min(quadros[j], q1, max(0, q0) + cap), nome, t]
              for j in g for q0, q1, nome, t in (textos or {}).get(j, []) if regs]
        if tx := [x for x in tx if x[1] - x[0] >= round(1.5 * fps)]:  # menos de 1,5 s não se lê
            base["textos"] = tx
            if not reg:
                base["evitar"] = [r["mascara"] for r in regs.values()]
        if reg:
            ant = grupos[a - 1] if a else None
            prox = grupos[a + 1] if a + 1 < len(grupos) else None
            acesa = bool(ant and ant[-1] == g[0] - 1 and chaves[ant[0]] in regs)
            apaga = not (prox and prox[0] == g[-1] + 1 and chaves[prox[0]] in regs)
            base["luz"], base["troca"] = camera_obra.luz_trecho(n, b, acesa, apaga, fps)
            base["de_regiao"] = regs[chaves[ant[0]]] if acesa else None
            j = next((j for j in g if j in seg and seg[j]["k"] == 0), None)  # a figura do roteiro que abre neste trecho
            if j is not None:
                q_fig = sum(quadros[x] for x in g if x < j)
                base["fig"] = seg[j]["fig"]
                base["janela"] = camera_obra.janela_trecho(n, b, q_fig, len(seg[j]["fig"].get("curiosidades") or []), apaga, fps)
        q = 0
        for kk, j in enumerate(g):
            out[j] = {**base, "k": kk, "q_seg": q}
            q += quadros[j]
    return out


def para_render(p, s: dict, luz: list[float], fps: int, estilo: str | None = None, seg_cam: list | None = None) -> dict:
    """O pedaço do trabalho da placa de uma cena de figura: máscara, luz de cada quadro e o cartão (no tempo do passeio).
    Cada comentário pede uns 3 s (o que não cabe fica de fora) e leva a câmera do começo e do fim dele: a placa põe o
    cartão no lugar livre mais longe da figura nesses dois enquadramentos (gpu/lugar_cartao.py)."""
    from . import camera_obra
    estilo = modelo_valido(estilo if estilo in TEXTOS else p.entrada.get("figura_texto"))
    f = s.get("fig")
    jan = s["janela"] if "janela" in s else camera_obra.janela_cartao(s["n_seg"], fps)  # trecho (render) ou passeio (prova)
    balao, itens = None, []
    if jan and f:
        textos = list(f["curiosidades"])[:2]
        cabem = max(1, min(len(textos), (jan[1] - jan[0]) // round(3.0 * fps)))
        dur, pausa = (jan[1] - jan[0]) // cabem, round(0.3 * fps)
        itens = [[jan[0] + k * dur, jan[0] + (k + 1) * dur - (pausa if k < cabem - 1 else 0), textos[k], f["titulo"]] for k in range(cabem)]
    for q0, q1, nome, t in s.get("textos") or []:  # data, citação: o texto que era motion, no mesmo cartão (nunca dois juntos)
        for it in sorted(itens):  # quem já está fica; o texto encolhe para o lado livre maior
            if q0 < it[1] and q1 > it[0]:
                q0, q1 = (q0, it[0]) if it[0] - q0 >= q1 - it[1] else (it[1], q1)
        if q1 - q0 >= round(1.5 * fps) and all(q1 <= it[0] or q0 >= it[1] for it in itens):
            itens.append([q0, q1, t, nome])
    if itens:
        cam = seg_cam or [[1.0, 0.0, 0.0]]
        # a câmera no começo e no fim do comentário (a deriva aproxima um pouco); o nome de cada um vai por último
        itens = [[a, b, t, cam[min(a, len(cam) - 1)], cam[min(b - 1, len(cam) - 1)], nome] for a, b, t, nome in sorted(itens)]
        balao = {"estilo": estilo, "titulo": f["titulo"] if f else "", "itens": itens, "fontes": fontes_do_modelo(estilo)}
    masc = str(p.pasta / s["regiao"]["mascara"]) if s.get("regiao") else [str(p.pasta / m) for m in s.get("evitar") or []]
    out = {"mascara": masc, "luz": luz, "escuro": camera_obra.ESCURO, "q_seg": s["q_seg"], "balao": balao}
    troca = (s.get("troca") or [])[s["q_seg"]:s["q_seg"] + len(luz)]
    if s.get("de_regiao") and troca and min(troca) < 1:  # vem de outra região: a luz passa de uma máscara à outra na viagem
        out["mascara_de"], out["troca"] = str(p.pasta / s["de_regiao"]["mascara"]), troca
    return out
