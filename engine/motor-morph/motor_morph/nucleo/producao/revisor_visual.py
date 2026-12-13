# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Revisor visual por bloco: olha o bloco GRAVADO como ele olharia.

Tira quadros do vídeo do bloco (decodificação na placa, d3d11va), mede sem IA o que dá para medir (foto parada, plano
longo, tela preta, vídeo congelado), monta uma folha por minuto com a frase embaixo de cada quadro e pede ao juiz um
veredito por plano (o sentido da frase inteira, jogo fora do tema). Devolve as cenas a refazer; folha que a IA não respondeu vira cenas "sem_conferir" (nunca aprovadas).

Quem chama é a produção em blocos (motor_morph/nucleo/producao/blocos.py): revisar_bloco → marcar_refazer → refaz o bloco desde a mídia.
Na CPU fica só o inevitável: ler os JPEGs pequenos (320 px), a diferença entre dois quadros e colar a folha (Pillow).
"""
from __future__ import annotations

import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from ..util import ffmpeg_curto, ffmpeg_exe, gravar_json, ler_json, log, prazo_video, sha

QPS = 2               # quadros por segundo tirados do bloco (um par a 1 s de distância cabe em qualquer plano)
FOLHA_S = 3.5         # um quadro na folha a cada 3,5 s (~17 por minuto)
LIM_PARADA = 1.2      # diferença média (0–255) entre quadros a 1 s: abaixo disso a foto não está mexendo
LIM_CONGELADO = 1.5   # percentil 75 da diferença a 0,5 s: abaixo disso é só ruído de compressão (medido em 10/11)
LIM_PRETA = 10        # brilho médio abaixo disso = tela preta (fora da tela preta de fim)
JUIZES = 3            # folhas julgadas ao mesmo tempo (rede e IA, nada na placa)
MAX_TENTATIVAS = 2    # depois disso a cena vira pendência visível na Revisão
REFAZ_MIDIA = {"sentido", "jogo", "preta", "congelado"}  # o que outra mídia resolve; foto parada e plano longo são do render/ritmo

S = {"type": "object", "properties": {"planos": {"type": "array", "items": {"type": "object", "properties": {
    "n": {"type": "integer"},
    "veredito": {"type": "string", "enum": ["certo", "generico", "errado"]},
    "problema": {"type": "string", "enum": ["nenhum", "sentido", "jogo", "outro"]},
    "motivo": {"type": "string", "description": "o que se vê e por que não casa com a frase; curto"}},
    "required": ["n", "veredito", "problema", "motivo"]}}}, "required": ["planos"]}


def _pasta_bloco(p, n: int) -> Path:
    from .blocos import ler
    bs = ler(p)
    return p.pasta / bs[n]["pasta"] if bs else p.pasta  # projeto sem blocos: revisa o vídeo inteiro


def _quadros(video: Path, destino: Path) -> list[Path]:
    destino.mkdir(parents=True, exist_ok=True)
    for q in destino.glob("*.jpg"):
        q.unlink()
    ffmpeg_curto([ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-hwaccel", "d3d11va", "-i", str(video), "-an",
                  "-vf", f"fps={QPS},scale=320:-2", "-q:v", "5", str(destino / "%05d.jpg")], prazo=prazo_video(video), check=True)
    return sorted(destino.glob("*.jpg"))


def _cinza(q: Path) -> np.ndarray:
    return np.asarray(Image.open(q).convert("L"), dtype=np.float32)


def _trava(qs: list[Path], ini: float, fim: float) -> bool:
    """Plano que para do nada (o "trava e fica esquisito" de 10/11: fotos e motion parados ~1 s antes do corte):
    1 s ou mais sem mudar em ponto nenhum do plano. Vale o percentil 75 da diferença: a legenda trocando de palavra não esconde a trava."""
    ks = range(max(0, round(ini * QPS)), min(len(qs) - 1, round(fim * QPS)))
    seguidos = 0
    for k in ks:
        parado = float(np.percentile(np.abs(_cinza(qs[k]) - _cinza(qs[k + 1])), 75)) < LIM_CONGELADO
        seguidos = seguidos + 1 if parado else 0
        if seguidos * 1 / QPS >= 1.0:
            return True
    return False


def medir(cenas: list[dict], meios: dict, qs: list[Path]) -> dict[int, list[str]]:
    """Problemas que se medem sem IA, por cena: foto parada, vídeo congelado, tela preta, plano longo."""
    from .ritmo import TETO_PLANO_S, TETO_VIDEO_S
    em = lambda t: qs[min(len(qs) - 1, max(0, round(t * QPS)))]  # noqa: E731
    out: dict[int, list[str]] = {}
    for c in cenas:
        if c.get("tipo") in ("preto", "motion") or not qs:
            continue
        pr, meio, dur = [], meios.get(c["n"], "foto"), c["fim"] - c["ini"]
        meio_t = (c["ini"] + c["fim"]) / 2
        if _cinza(em(meio_t)).mean() < LIM_PRETA:
            pr.append("preta")
        if dur >= 1.8:
            t1 = max(c["ini"] + 0.3, meio_t - 0.5)
            dif = float(np.abs(_cinza(em(t1)) - _cinza(em(t1 + 1.0))).mean())
            if meio == "foto" and (dif < LIM_PARADA or _trava(qs, c["ini"] + 1.2, c["fim"] - 0.3)):  # 1,2 s: entrada do cartão
                pr.append("parada")
            elif meio == "video" and _trava(qs, c["ini"] + 0.3, c["fim"] - 0.3):
                pr.append("congelado")
        # o teto vale pelo que saiu na tela: plano pensado para vídeo que acabou em foto segue o teto da foto
        teto = TETO_PLANO_S["imagem_real"] if meio == "foto" else TETO_PLANO_S.get(c.get("material"), TETO_VIDEO_S)
        if dur > teto + 0.5:
            pr.append("longo")
        if pr:
            out[c["n"]] = pr
    return out


def folhas(cenas: list[dict], qs: list[Path], duracao: float, destino: Path, nome: str) -> list[tuple[Path, list[dict]]]:
    """Uma folha por minuto: quadro a cada FOLHA_S com 'cena · tempo' e a frase embaixo. Devolve (folha, cenas do minuto)."""
    try:
        fonte = ImageFont.truetype("segoeui.ttf", 15)
    except OSError:
        fonte = ImageFont.load_default()
    w, h, cols, txt = 320, 180, 4, 38
    out = []
    for m in range(int(duracao // 60) + (1 if duracao % 60 > 5 else 0)):
        ts = [t for t in np.arange(m * 60 + FOLHA_S / 2, min((m + 1) * 60, duracao), FOLHA_S)]
        if not ts:
            continue
        fl = Image.new("RGB", (w * cols, ((len(ts) + cols - 1) // cols) * (h + txt)), (16, 16, 16))
        d = ImageDraw.Draw(fl)
        vistas = []
        for k, t in enumerate(ts):
            c = next((c for c in cenas if c["ini"] <= t < c["fim"]), cenas[-1])
            if c["fim"] - c["ini"] > 1.2:  # longe do corte: a transição (papel, clarão) não é defeito do plano
                t = min(max(t, c["ini"] + 0.5), c["fim"] - 0.5)
            if c not in vistas:
                vistas.append(c)
            x, y = (k % cols) * w, (k // cols) * (h + txt)
            fl.paste(Image.open(qs[min(len(qs) - 1, round(t * QPS))]).convert("RGB").resize((w, h)), (x, y))
            d.text((x + 4, y + h + 1), f"c{c['n']} · {int(t // 60)}:{int(t % 60):02d}", fill=(255, 210, 0), font=fonte)
            d.text((x + 4, y + h + 19), (c.get("fala") or "")[:44], fill=(230, 230, 230), font=fonte)
        arq = destino / f"{nome}_min{m + 1}.jpg"
        fl.save(arq, quality=85)
        out.append((arq, vistas))
    return out


def _curto(t: str, n: int) -> str:
    """Corta numa palavra inteira, com "…" (beta T043: o motivo chegava cortado no meio da palavra)."""
    t = " ".join(str(t).split())
    return t if len(t) <= n else t[:n - 1].rsplit(" ", 1)[0].rstrip(",;:") + "…"


def modelo_revisor(p) -> str | None:
    """Padrão: Opus (pegou 5 de 5 erros de sentido na prova; o Sonnet 2 de 5, por +US$ 0,05 por minuto; decisão do diretor
    geral, 10/11). Se a pessoa escolheu outra IA para "Olhar imagens" (tela Inteligência ou o projeto), vale a escolha dela.
    Sem o Claude servindo neste PC (não instalado ou falhando), também vale a IA de "Olhar imagens" (11/12)."""
    from .. import cadeia_validada
    from ..llm import ANTIGAS, _lista, cfg
    # 14/11: só a escolha padrão ("Claude" ou nada) vira Opus; "Claude Sonnet" escolhido na tela continua Sonnet
    proj = (p.entrada.get("modelos") or {}) if p is not None else {}
    escolha = proj.get("visao") or proj.get(ANTIGAS["visao"]) or         (_lista(cfg().get("ia_visao")) or _lista(cfg().get("modelo_" + ANTIGAS["visao"])) or ["claude"])[0]
    return "opus" if escolha == "claude" and cadeia_validada.serve("opus") else None


def texto_motion(c: dict) -> str:
    """O que o motion da cena escreve na tela, tirado do plano (12/11: o revisor leu "53" num "57" da folha pequena e
    mandou refazer uma imagem boa; letra e número ele recebe por escrito, não lê da miniatura)."""
    m = c.get("motion") or {}
    partes = [m.get(k) for k in ("titulo", "texto", "valor", "rotulo", "valor_b", "rotulo_b", "autor")] + list(m.get("itens") or [])
    return " · ".join(str(x) for x in partes if x)


def julgar(p, folha: Path, vistas: list[dict], cenas: list[dict], meios: dict, titulo: str, modelo: str | None = None) -> list[dict] | None:
    """Vereditos da folha, ou None se a IA não respondeu (perguntar já tentou 3 vezes): quem chama marca as cenas como não conferidas."""
    from ..llm import ErroLLM, perguntar
    idx = {c["n"]: i for i, c in enumerate(cenas)}

    def fala(i):
        return (cenas[i].get("fala") or "")[:200] if 0 <= i < len(cenas) else "(nada)"
    linhas = "\n".join(f"- c{c['n']} ({meios.get(c['n'], '?')}, {c['ini']:.0f}–{c['fim']:.0f} s): \"{c.get('fala', '')}\" "
                       f"[antes: \"{fala(idx[c['n']] - 1)}\" · depois: \"{fala(idx[c['n']] + 1)}\"] · pedido: {c.get('descricao', '')}"
                       + (f" · motion na tela (texto exato): «{texto_motion(c)}»" if texto_motion(c) else "")
                       for c in vistas if c.get("tipo") not in ("preto",))
    try:
        r = perguntar(
            f"Você é o revisor visual de um vídeo narrado ('{titulo}'). A imagem é a folha de UM minuto: cada quadro tem "
            "embaixo 'c<cena> · tempo' e o começo da frase. Julgue cada plano (cena) pela FRASE INTEIRA abaixo, com a de "
            "antes e a de depois como contexto:\n"
            "- 'certo' = mostra o que a frase diz; 'generico' = combina com o clima mas não é o assunto; 'errado' = outro "
            "assunto, época errada, ou a frase liga duas coisas (X é Y) e só uma aparece.\n"
            "- problema 'jogo' = jogo, desenho animado ou brinquedo quando o assunto não é isso (sempre 'errado').\n"
            "- Motion (texto/gráfico na tela): o texto exato vem na lista ('motion na tela'). A folha é pequena demais "
            "para ler letra e número: NÃO os leia da imagem nem reprove a imagem por causa deles. Só se o texto da lista "
            "não tiver a ver com a frase = 'errado', problema 'outro'.\n"
            f"Responda um item por cena.\n\nCENAS DESTE MINUTO:\n{linhas}",
            S, imagens=[folha], modelo=modelo or modelo_revisor(p), projeto=p, etapa=f"revisor_visual.{folha.stem}", timeout=300)
    except ErroLLM as e:
        p.aviso("REVISOR_VISUAL_INDISPONIVEL", f"{folha.name}: {str(e)[:150]}")
        return None
    return r.get("planos") or []


def revisar_bloco(p, n: int, ia: bool = True, modelo: str | None = None, so: set | None = None) -> dict:
    """Revisa o bloco n já gravado. {"aprovado", "refazer": [cenas], "motivos": {cena: [problemas]}, "folhas": [caminhos]}.
    `so` = planos refeitos desde a última revisão: o juiz só olha esses e o veredito dos outros vem da revisão anterior.
    Antes cada volta rejulgava o bloco inteiro (12/11, vídeo de 30 min: 52 folhas no Opus, 507 mil tokens) e em 3 de 5
    blocos reprovou plano que já tinha aprovado, o que puxava mais uma volta de mídia + render + montagem."""
    t0 = time.time()
    pasta = _pasta_bloco(p, n)
    video = pasta / "saida" / "video_final.mp4"
    cenas = ler_json(pasta / "direcao" / "cenas.json") or []
    meios = {m["n"]: m.get("meio") for m in ler_json(pasta / "midia" / "midia.json", []) or []}
    if not video.exists() or not cenas:
        p.aviso("REVISOR_VISUAL_SEM_VIDEO", f"bloco {n + 1}: sem vídeo gravado ou sem cenas para revisar")
        return {"aprovado": False, "refazer": [], "motivos": {}, "folhas": []}
    destino = p.pasta / "saida" / "revisao"
    destino.mkdir(parents=True, exist_ok=True)
    qs = _quadros(video, pasta / "revisao" / "quadros")
    motivos = medir(cenas, meios, qs)
    duracao = len(qs) / QPS
    fls = folhas(cenas, qs, duracao, destino, f"bloco{n + 1:02d}")
    titulo = (ler_json(p.caminho("roteiro.json"), {}) or {}).get("titulo") or p.entrada.get("titulo", "")
    julgadas, antigos = fls, []
    if so:  # só as folhas com plano refeito, e nelas só esses planos; os outros guardam o veredito da revisão anterior
        julgadas = [fv for fv in ((f, [c for c in vistas if c["n"] in so]) for f, vistas in fls) if fv[1]]
        antigos = [v for v in (ler_json(destino / f"bloco{n + 1:02d}.json", {}) or {}).get("vereditos") or [] if v["n"] not in so]
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=JUIZES) as ex:  # 30 min de vídeo = 30 folhas: 3 de cada vez
        respostas = list(ex.map(lambda fv: julgar(p, fv[0], fv[1], cenas, meios, titulo, modelo), julgadas if ia else []))
    vereditos = antigos + [v for resp in respostas for v in resp or [] if not so or v["n"] in so]
    # cena que foi ao juiz e voltou sem veredito (a IA não respondeu a folha, ou respondeu sem essa cena) fica "não conferida": nem
    # aprovada nem reprovada; no que não foi rejulgado vale o que já estava. O veredito pode vir de outra folha (virada do minuto)
    sem_conferir = sorted(({c["n"] for _, vistas in (julgadas if ia else []) for c in vistas if c.get("tipo") != "preto"}
                           | {k for k in (ler_json(destino / f"bloco{n + 1:02d}.json", {}) or {}).get("sem_conferir") or [] if so and k not in so})
                          - {v["n"] for v in vereditos})  # o aviso REVISOR_VISUAL_SEM_RESPOSTA sai uma vez por bloco, em blocos._revisar
    for v in vereditos:
        if v["veredito"] == "errado":
            motivos.setdefault(v["n"], []).append(("jogo" if v["problema"] == "jogo" else "sentido") + f": {_curto(v['motivo'], 240)}")
    refazer = sorted(motivos)
    res = {"aprovado": not refazer and not sem_conferir, "refazer": refazer, "sem_conferir": sem_conferir,
           "motivos": {str(k): v for k, v in motivos.items()}, "folhas": [str(f) for f, _ in fls], "vereditos": vereditos,
           "medidas": {"planos": len(cenas), "segundos": round(time.time() - t0, 1), "duracao_s": duracao}}
    gravar_json(destino / f"bloco{n + 1:02d}.json", res)
    p.custo("revisor_visual", {"bloco": n + 1, "segundos": res["medidas"]["segundos"], "folhas": len(julgadas), "tokens": 0})
    log(f"  revisor visual, bloco {n + 1}: {f'refazer {len(refazer)} plano(s): {refazer}' if refazer else f'{len(sem_conferir)} plano(s) SEM CONFERIR' if sem_conferir else 'aprovado'}"
        f" ({res['medidas']['segundos']:.0f} s, {len(julgadas)} folha(s)" + (f", {len(sem_conferir)} sem veredito" if refazer and sem_conferir else "") + (f", só os planos refeitos {sorted(so)}" if so else "") + ")")
    return res


def marcar_refazer(p, n: int, res: dict) -> list[int]:
    """Marca na direção do bloco as cenas que outra mídia resolve (até MAX_TENTATIVAS); o resto vira pendência visível.
    A mídia retomada refaz só elas: a cena muda de assinatura, o material recusado não volta e o motivo vai ao gerador."""
    from ..projeto import Projeto
    from .qualidade import recusado
    pasta = _pasta_bloco(p, n)
    cenas = ler_json(pasta / "direcao" / "cenas.json") or []
    fontes = {m["n"]: m.get("fonte") or {} for m in ler_json(pasta / "midia" / "midia.json", []) or []}
    feitas = []
    for c in cenas:
        mot = res["motivos"].get(str(c["n"])) or []
        if not mot:
            continue
        resolve = [m for m in mot if m.split(":")[0] in REFAZ_MIDIA]
        if not resolve or int(c.get("revisor_tentativas") or 0) >= MAX_TENTATIVAS:
            msg = f"bloco {n + 1}, cena {c['n']}: {_curto('; '.join(mot), 300)}"
            if not any(a.get("codigo") == "REVISOR_VISUAL_PENDENTE" and a.get("mensagem") == msg for a in p.m["avisos"]):  # uma vez só por cena
                p.aviso("REVISOR_VISUAL_PENDENTE", msg)
            continue
        f = fontes.get(c["n"]) or {}
        if f.get("id"):
            c["recusados"] = [*c.get("recusados", []), recusado(f.get("provedor", ""), f["id"])]
        c["revisor_visual"] = _curto("; ".join(resolve), 400)
        c["revisor_tentativas"] = int(c.get("revisor_tentativas") or 0) + 1
        feitas.append(c["n"])
    sentido = {c["n"]: c["revisor_visual"] for c in cenas if c["n"] in feitas and "sentido" in c["revisor_visual"]}
    if sentido:  # a imagem não casa com a fala: trocar só o material repete o erro; a direção do plano é refeita com o motivo
        from .direcao import redirigir
        log(f"  revisor visual, bloco {n + 1}: direção refeita de {redirigir(p, cenas, sentido)} (motivo: sentido)")
    if feitas:
        gravar_json(pasta / "direcao" / "cenas.json", cenas)
        f = Projeto(pasta)
        if (f.m.get("etapas") or {}).get("direcao", {}).get("status") == "ok":  # mesma fórmula de qualidade.corrigir
            f.m["etapas"]["direcao"]["hash_saida"] = sha(repr((cenas, ler_json(pasta / "direcao" / "sobreposicoes.json", []) or [])))
            f.salvar()
    return feitas
