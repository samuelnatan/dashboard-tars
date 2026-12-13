# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Etapa LEGENDA: dados para a legenda desenhada na GPU + ASS (para editores) + SRT por frase.

Usa os tempos reais da etapa TEMPOS. Grupos curtos (até 4 palavras / 1,8 s),
quebrados em pontuação, para leitura confortável em vídeo faceless.
"""
from __future__ import annotations

from ..estilos import estilo
from ..util import dimensoes, gravar_json, ler_json, sha

def estilo_legenda(nome: str | None) -> str:
    return nome or "classica"


def _ass_cor(hexa: str) -> str:
    h = hexa.lstrip("#")
    return f"&H00{h[4:6]}{h[2:4]}{h[0:2]}".upper()


def _t(s: float) -> str:
    cs = int(round(s * 100))
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def _srt_t(s: float) -> str:
    ms = int(round(s * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def grupos(palavras: list[dict], max_pal=4, max_s=1.8) -> list[list[int]]:
    out, atual = [], []
    for i, w in enumerate(palavras):
        atual.append(i)
        dur = w["fim"] - palavras[atual[0]]["ini"]
        if len(atual) >= max_pal or dur >= max_s or w["t"][-1:] in ".,!?;:…、。！？":  # japonês: um grupo por oração
            out.append(atual)
            atual = []
    if atual:
        out.append(atual)
    return out


def etapa_legenda(p) -> str:
    modo = p.entrada.get("legenda", "palavra")
    tempos = ler_json(p.caminho("tempos", "tempos.json"))
    pal = tempos["palavras"]
    est = estilo(p.entrada["estilo"])
    from ..idioma_tela import do_projeto
    from ..voz.tempos import sem_espaco
    junta = "" if sem_espaco(do_projeto(p)) else " "  # japonês e chinês: os trechos se juntam sem espaço
    cor, dest = _ass_cor(est["legenda"]["cor"]), _ass_cor(est["legenda"]["destaque"])
    editada = p.entrada.get("legenda_edicao")  # tela 14: segmentos revisados à mão substituem os automáticos
    if editada:
        from .edicao import palavras_de_segmentos
        pal, grupos_ed = palavras_de_segmentos(editada)
        frases = editada
    else:  # o roteiro é por extenso para a voz; na tela o número vai em algarismo (a legenda editada à mão fica como está)
        from ..numeros import algarismos, algarismos_palavras
        pal = algarismos_palavras(pal, do_projeto(p))
        grupos_ed, frases = None, [{**f, "texto": algarismos(f["texto"], do_projeto(p))} for f in tempos["frases"]]
        n_est = sum(1 for w in pal if w.get("origem") == "estimada")
        if modo == "palavra" and pal and n_est / len(pal) > 0.3:  # A03: destaque por palavra exige alinhamento por palavra
            p.aviso("DESTAQUE_SEM_ALINHAMENTO", f"{n_est} de {len(pal)} palavras têm tempo estimado: o destaque pode "
                    "não acompanhar a fala. Revise os tempos ou use legenda por frase.")

    # SRT por frase (sempre gerado, útil para upload no YouTube); conferido por código antes (micro_entrega.legenda)
    from .micro_entrega import legenda as conferir_srt
    frases = conferir_srt(p, frases, do_projeto(p))
    srt = []
    for k, f in enumerate(frases, 1):
        srt.append(f"{k}\n{_srt_t(f['ini'])} --> {_srt_t(f['fim'])}\n{f['texto']}\n")
    p.caminho("legenda", "legenda.srt").write_text("\n".join(srt), encoding="utf-8")

    cab = (
        "[Script Info]\nScriptType: v4.00+\nPlayResX: %d\nPlayResY: %d\nWrapStyle: 2\n\n" % dimensoes(p.entrada) +
        "[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
        "Alignment, MarginL, MarginR, MarginV, Encoding\n"
        f"Style: Base,Arial Black,64,{cor},{cor},&H00000000,&H96000000,0,0,0,0,100,100,1,0,1,5,2,2,120,120,110,1\n\n"
        "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )
    linhas = []
    if modo != "nenhuma":
        for g in (grupos_ed or grupos(pal)):
            ini, fim = pal[g[0]]["ini"], pal[g[-1]]["fim"]
            if modo == "frase":
                linhas.append(f"Dialogue: 0,{_t(ini)},{_t(fim)},Base,,0,0,0,,{junta.join(pal[i]['t'] for i in g)}")
                continue
            # um evento por palavra falada: o grupo inteiro na tela, a palavra atual destacada e maior
            for j, i in enumerate(g):
                a = pal[i]["ini"] if j else ini
                b = pal[g[j + 1]]["ini"] if j + 1 < len(g) else fim
                partes = []
                for k in g:
                    t = pal[k]["t"].replace("{", "(").replace("}", ")")
                    partes.append(f"{{\\c{dest}\\fscx108\\fscy108}}{t}{{\\c{cor}\\fscx100\\fscy100}}" if k == i else t)
                linhas.append(f"Dialogue: 0,{_t(a)},{_t(max(b, a + 0.05))},Base,,0,0,0,,{junta.join(partes)}")
    ass = cab + "\n".join(linhas) + "\n"
    p.caminho("legenda", "legenda.ass").write_text(ass, encoding="utf-8-sig")
    gravar_json(p.caminho("legenda", "legenda.json"), {"modo": modo, "eventos": len(linhas)})
    # dados para o compositor da GPU, que desenha a legenda dentro de cada cena
    lc = p.entrada.get("legenda_cfg") or {}  # tela 25: estilo, tamanho, posição, margem e cores
    gpu = {"modo": modo if lc.get("mostrar", True) else "nenhuma", "cor": lc.get("cor") or est["legenda"]["cor"],
           "destaque": lc.get("destaque") or est["legenda"]["destaque"], "estilo": estilo_legenda(lc.get("estilo")),
           "tamanho": lc.get("tamanho", "medio"), "posicao": lc.get("posicao", "inferior"), "margem": lc.get("margem", 0.5),
           "palavras": [{"t": w["t"], "ini": w["ini"], "fim": w["fim"]} for w in pal], "grupos": grupos_ed or grupos(pal), **({"sem_espaco": True} if not junta else {})}
    gravar_json(p.caminho("legenda", "legenda_gpu.json"), gpu)
    return sha(ass + modo + repr(sorted(lc.items())))
