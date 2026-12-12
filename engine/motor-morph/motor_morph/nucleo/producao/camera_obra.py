# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Câmera que vai ao detalhe que a narração cita (estilo "Análise de pintura", spec do Mímico de Arte, 17/11).

A direção marca na cena `foco: {x, y, zoom}` (x, y de 0 a 1 sobre a IMAGEM; zoom 1 = o quadro inteiro na tela, com parede escura
dos lados se ele for mais alto que a tela; 2 = metade disso) e, opcional, `foco_s` (segundos até chegar; padrão 2,5). A câmera VIAJA do enquadramento em que a cena anterior
terminou (mesma imagem) ou do plano geral (imagem nova) até o detalhe, e depois segue a deriva de 1,5%/s. `foco: {}` =
volta ao plano geral. Aqui só há conta, sem placa: o render da placa recebe [zoom, cx, cy] de cada quadro e só desenha
(gpu/render_gpu.py, vista()). Os alvos dos motions de apontar (seta, contorno, brilho) vêm em % da IMAGEM e são
convertidos para a tela com a câmera parada no quadro em que o motion entra (`para_tela`).
"""
from __future__ import annotations

import math

FOCO_S = 2.5
DERIVA = 0.015  # o mesmo DERIVA_POS_FOCO da placa
APONTAR = ("seta", "contorno", "brilho")


def _corte(w: int, h: int, W: int, H: int) -> tuple:
    """A tela do plano geral em coordenadas da imagem: o quadro INTEIRO cabe na proporção do vídeo, com parede escura dos
    lados (ou em cima e embaixo); o mesmo de render_gpu.carregar_obra. x0/y0 negativos = a parede. Antes era o corte
    central, que tirava o alto e a base de quadro mais alto que a tela (a cabeça da Liberdade, de Delacroix)."""
    cw, ch = (int(round(h * W / H)), h) if w / h < W / H else (w, int(round(w * H / W)))
    return (w - cw) // 2, (h - ch) // 2, cw, ch


def _suave(k: float) -> float:
    k = min(1.0, max(0.0, k))
    return 0.5 - 0.5 * math.cos(math.pi * k)


def _limitar(z: float, cx: float, cy: float, w: int, h: int, W: int, H: int) -> list[float]:
    """Centro da câmera (-1 a 1 na tela do quadro inteiro) sem mostrar a parede: onde a janela cabe dentro do quadro, ela
    não passa da borda dele; onde não cabe (zoom baixo num quadro mais alto que a tela), fica no meio."""
    _, _, cw, ch = _corte(w, h, W, H)
    out = []
    for c, meia in ((cx, w / cw), (cy, h / ch)):
        lim = meia - 1 / z
        out.append(round(max(-lim, min(lim, c)) if lim >= 0 else 0.0, 5))
    return [round(z, 5), *out]


def estado(foco: dict | None, w: int, h: int, W: int, H: int) -> tuple:
    """(zoom, cx, cy) da placa para um foco na imagem. Vazio = plano geral."""
    if not foco:
        return 1.0, 0.0, 0.0
    x0, y0, cw, ch = _corte(w, h, W, H)
    z = max(1.0, float(foco.get("zoom") or 1.0))  # zoom 1 = o quadro inteiro na tela
    cx = (float(foco.get("x", 0.5)) * w - x0) / cw * 2 - 1
    cy = (float(foco.get("y", 0.5)) * h - y0) / ch * 2 - 1
    return tuple(_limitar(z, cx, cy, w, h, W, H))


def quadros(foco: dict | None, de: tuple | None, n: int, w: int, h: int, W: int, H: int, foco_s: float = FOCO_S, fps: int = 30) -> list[list[float]]:
    """[zoom, cx, cy] de cada quadro: viagem de `de` (onde a cena anterior parou; None = plano geral) até o foco."""
    z1, cx1, cy1 = estado(foco, w, h, W, H)
    z0, cx0, cy0 = de or (1.0, 0.0, 0.0)
    out = []
    for q in range(n):
        t = q / fps
        e = _suave(t / foco_s) if foco_s > 0 else 1.0
        z = z0 + (z1 - z0) * e
        if t > foco_s:
            z *= 1 + DERIVA * (t - foco_s)
        out.append(_limitar(z, cx0 + (cx1 - cx0) * e, cy0 + (cy1 - cy0) * e, w, h, W, H))
    return out


def segurar(cam: list[list[float]], q0: int) -> None:
    """Câmera parada desde o quadro q0 (o motion de apontar entrou): a seta não pode ficar no lugar errado."""
    if 0 <= q0 < len(cam):
        cam[q0:] = [list(cam[q0]) for _ in cam[q0:]]


def para_tela(campos: dict, cam_q: list[float], w: int, h: int, W: int, H: int) -> dict:
    """x, y (e larg, alt, raio) de um motion de apontar: de % da IMAGEM para % da TELA, com a câmera do quadro."""
    z, cx, cy = cam_q
    x0, y0, cw, ch = _corte(w, h, W, H)
    out = dict(campos)

    def num(k):
        try:
            return float(str(campos[k]).replace(",", "."))
        except (KeyError, ValueError):
            return None
    if (x := num("x")) is not None:
        out["x"] = f"{((((x / 100 * w - x0) / cw * 2 - 1) - cx) * z + 1) / 2 * 100:.1f}"
    if (y := num("y")) is not None:
        out["y"] = f"{((((y / 100 * h - y0) / ch * 2 - 1) - cy) * z + 1) / 2 * 100:.1f}"
    for k, base in (("larg", w / cw), ("alt", h / ch), ("raio", w / cw)):
        if (v := num(k)) is not None:
            out[k] = f"{v * base * z:.1f}"
    return out


def resolucao_curta(foco: dict | None, w: int, W: int) -> bool:
    """O zoom pede mais pixels do que a imagem tem: o recorte mostrado (w / zoom) é mais estreito que a tela."""
    return bool(foco) and w / max(1.0, float(foco.get("zoom") or 1.0)) < W


# ---- figura em foco (mapa da obra, motor_morph/nucleo/producao/mapa_obra.py; lote 2) ----
# Ordem de cada figura: o quadro em TELA CHEIA parado → zoom lento até a figura → o resto escurece → o balão com o
# comentário → a luz volta → a câmera volta à tela cheia → a próxima figura. O zoom é o efeito principal: sem salto.
# Lote 3: zoom e velocidade SUTIS e proporcionais ao passeio (mais longo = viagem mais lenta e um pouco mais perto).
# Os mesmos valores estão em guias/producao/figuras-obra.md ("Câmera"): mudar lá e aqui juntos.
PASSEIO_S = (6.0, 14.0)  # régua: passeio curto → longo (segundos da figura)
ZOOM_REL = (1.12, 1.25)  # zoom final sobre a tela cheia, na mesma régua
ZOOM_S = (3.0, 5.5)      # duração da viagem até a figura, na mesma régua
DERIVA_FIG = 0.006       # depois de chegar, a câmera ainda se aproxima 0,6% por segundo
SEGURA_S = 0.8      # tela cheia parada antes do zoom (a narração começa)
LUZ_ENTRA_S = 0.8   # o resto escurece só DEPOIS que a câmera chegou
LUZ_SAI_S = 0.6     # a luz normal volta antes de a câmera recuar
VOLTA_S = 1.4       # a câmera volta à tela cheia
ESCURO = 0.58       # quanto o resto do quadro escurece no máximo (nunca apagão)


def regua(dur_s: float, par: tuple) -> float:
    """O valor de `par` (curto, longo) para um passeio de dur_s segundos, em linha reta entre as pontas de PASSEIO_S."""
    k = min(1.0, max(0.0, (dur_s - PASSEIO_S[0]) / (PASSEIO_S[1] - PASSEIO_S[0])))
    return par[0] + (par[1] - par[0]) * k


def cheia(w: int, h: int, W: int, H: int) -> tuple:
    """O quadro enchendo a tela (sem parede), centrado: o ponto de partida e de volta de cada figura."""
    _, _, cw, ch = _corte(w, h, W, H)
    return estado({"x": 0.5, "y": 0.5, "zoom": max(cw / w, ch / h)}, w, h, W, H)


def _fases(n: int, fps: int) -> tuple[int, int, int, int]:
    """(fim da tela cheia parada, chegada na figura, começo da volta, n) em quadros; passeio curto encolhe proporcional."""
    zs = regua(n / fps, ZOOM_S)
    k = min(1.0, n / ((SEGURA_S + zs + LUZ_ENTRA_S + 2.0 + LUZ_SAI_S + VOLTA_S) * fps))
    a = round(SEGURA_S * fps * k)
    b = a + round(zs * fps * k)
    v = n - round(VOLTA_S * fps * k)
    return a, b, max(b, v), n


def figura(foco: dict, de: tuple | None, n: int, w: int, h: int, W: int, H: int, fps: int = 30) -> list[list[float]]:
    """[zoom, cx, cy] do passeio inteiro de uma figura (pode cobrir várias cenas)."""
    g = list(cheia(w, h, W, H))
    s0 = list(de) if de else g
    z1, cx1, cy1 = estado(foco, w, h, W, H)
    a, b, v, _ = _fases(n, fps)
    out = []
    for q in range(n):
        if q < a:
            z, cx, cy = s0
        elif q < b:
            e = _suave((q - a) / max(1, b - a))
            z, cx, cy = s0[0] + (z1 - s0[0]) * e, s0[1] + (cx1 - s0[1]) * e, s0[2] + (cy1 - s0[2]) * e
        else:
            z, cx, cy = z1 * (1 + DERIVA_FIG * (min(q, v) - b) / fps), cx1, cy1
            if q >= v:  # volta de onde a deriva parou até a tela cheia
                e = _suave((q - v + 1) / max(1, n - v))
                z, cx, cy = z + (g[0] - z) * e, cx + (g[1] - cx) * e, cy + (g[2] - cy) * e
        out.append(_limitar(z, cx, cy, w, h, W, H))
    return out


def luz(n: int, fps: int = 30) -> list[float]:
    """0 = luz normal, 1 = resto escurecido: só sobe depois que a câmera chegou e desce antes de ela voltar."""
    _, b, v, _ = _fases(n, fps)
    ne, ns = max(1, round(LUZ_ENTRA_S * fps)), max(1, round(LUZ_SAI_S * fps))
    return [round(min(_suave((q - b) / ne), _suave((v - 1 - q) / ns)), 4) for q in range(n)]


def janela_cartao(n: int, fps: int = 30) -> tuple[int, int] | None:
    """Quadros (do passeio) do balão: com o resto já escurecido e antes de a luz voltar. Curto demais = sem balão."""
    _, b, v, _ = _fases(n, fps)
    q0, q1 = b + round((LUZ_ENTRA_S + 0.2) * fps), v - round((LUZ_SAI_S + 0.1) * fps)
    return (q0, q1) if q1 - q0 >= 2 * fps else None


# ---- destaque contínuo (o destaque fica enquanto se fala daquilo; zoom in e zoom out o tempo todo) ----
# Um TRECHO = cenas seguidas do próprio quadro com o mesmo assunto (a mesma região, ou o quadro inteiro). A câmera faz UMA
# viagem lenta até o alvo do trecho e fica lá (só a deriva lenta); de uma região para a outra vai direto, sem passar pela
# tela cheia, e a luz acompanha (a máscara troca durante a viagem). O quadro inteiro: volta devagar e fica parado.
DERIVA_MAX = 1.08   # a deriva de um trecho longo para em +8% (um trecho de 30 s não vira zoom forte)
VIAGEM_MAX = 0.45   # a viagem ocupa no máximo 45% do trecho (trecho curto: chega antes do meio)
CARTAO_S = 5.0      # cada comentário do cartão fica até 5 s (o trecho pode durar 30 s; o cartão não)


def viagem(de: tuple | None, alvo: tuple, n: int, fps: int = 30) -> int:
    """Quadros da viagem do trecho: 3 a 5,5 s pela régua (no máximo 45% do trecho); 0 se a câmera já está no alvo."""
    s0 = de or alvo
    if max(abs(s0[0] / alvo[0] - 1), abs(s0[1] - alvo[1]), abs(s0[2] - alvo[2])) < 0.01:
        return 0
    return max(1, min(round(regua(n / fps, ZOOM_S) * fps), round(VIAGEM_MAX * n)))


def trecho(foco: dict, de: tuple | None, n: int, w: int, h: int, W: int, H: int, fps: int = 30, parada: bool = False,
           ate: dict | None = None) -> tuple[list, int]:
    """([zoom, cx, cy] de cada quadro do trecho, quadro da chegada). `de` = onde o trecho anterior parou (None = tela
    cheia, depois de um contexto). parada=True (o quadro inteiro): sem deriva, a câmera fica parada lá. `ate` = passeio
    por dentro da figura: depois de chegar em `foco`, a câmera desliza devagar até `ate`, um passeio só
    no ritmo do trecho (mesmo zoom, sem vai e volta); sem `ate`, fica com a deriva lenta."""
    alvo = estado(foco, w, h, W, H)
    fim = estado(ate, w, h, W, H) if ate else None
    s0 = list(de) if de else list(cheia(w, h, W, H))
    b = viagem(tuple(s0), alvo, n, fps)
    out = []
    for q in range(n):
        if q < b:
            e = _suave(q / b)
            z, cx, cy = (s0[k] + (alvo[k] - s0[k]) * e for k in range(3))
        elif fim:
            e = _suave((q - b) / max(1, n - 1 - b))
            z, cx, cy = (alvo[k] + (fim[k] - alvo[k]) * e for k in range(3))
        else:
            z, cx, cy = alvo[0] * (1.0 if parada else min(DERIVA_MAX, 1 + DERIVA_FIG * (q - b) / fps)), alvo[1], alvo[2]
        out.append(_limitar(z, cx, cy, w, h, W, H))
    return out, b


def luz_trecho(n: int, b: int, acesa: bool, apaga: bool, fps: int = 30) -> tuple[list[float], list[float] | None]:
    """(luz, troca) de um trecho de região. acesa = o trecho anterior já era de outra região: o resto segue escuro e a
    máscara da anterior passa para esta durante a viagem (troca 0→1). Senão a luz sobe na 2ª metade da viagem.
    apaga = o próximo trecho não é de região: a luz volta ao normal no fim (LUZ_SAI_S)."""
    ne, ns = max(1, round(LUZ_ENTRA_S * fps)), max(1, round(LUZ_SAI_S * fps))
    q0 = b // 2  # a luz sobe na 2ª metade da viagem: chega acesa junto com a câmera (o destaque dura o trecho quase todo)
    ne = max(ne, b - q0)
    luz = [1.0 if acesa else _suave((q - q0) / ne) for q in range(n)]
    if apaga:
        luz = [min(l, _suave((n - 1 - q) / ns)) for q, l in enumerate(luz)]
    troca = [round(_suave(q / b), 4) if b else 1.0 for q in range(n)] if acesa else None
    return [round(l, 4) for l in luz], troca


def janela_trecho(n: int, b: int, q_fig: int, n_textos: int, apaga: bool, fps: int = 30) -> tuple[int, int] | None:
    """Quadros (do trecho) do cartão da figura que começa no quadro q_fig: depois de a câmera chegar e a luz subir, até
    CARTAO_S por comentário, antes de a luz voltar. Curto demais = sem cartão."""
    q0 = max(q_fig, b + round((LUZ_ENTRA_S + 0.2) * fps))
    q1 = min(n - round(((LUZ_SAI_S + 0.1) if apaga else 0.3) * fps), q0 + round(CARTAO_S * fps) * max(1, n_textos))
    return (q0, q1) if q1 - q0 >= 2 * fps else None
