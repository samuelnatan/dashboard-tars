# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Q01 — Conferir qualidade e sentido do vídeo (telas 06 e 22).

Primeiro medidas locais (relatório da montagem, plano de motion, cenas, materiais, legenda, áudio);
depois a IA só olha os quadros das cenas em dúvida, com os guias lidos na hora da pasta de origem.
Resultado em revisao/qualidade.json: achados por cena/tempo com evidência e ação.
"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path

from ..projeto import Projeto
from ..util import FPS, H, RESPIRO_S, TravaGPU, W, ffmpeg_curto, ffmpeg_exe, gravar_json, guia_pacote, info_video, ler_json, log

CATEGORIAS = [("coerencia", "Coerência entre fala e imagem"), ("fontes", "Fontes e direitos de uso"),
              ("cortes", "Cortes e enquadramento"), ("legendas", "Legendas e sincronização"),
              ("audio", "Equilíbrio do áudio"), ("falhas", "Quadros vazios ou falhas")]

# guias de guias/qualidade (vão no pacote: a cópia de fora deixou de ser lida, 04/12)
GUIAS = [("Revisão de legibilidade e entrega", guia_pacote("qualidade/legibilidade.md")),
         ("Detecção de falhas de um quadro", guia_pacote("qualidade/falhas-quadro.md"))]
GUIA_QC = ("Checklist cinematográfico", guia_pacote("qualidade/checklist.md"))
MAX_DUVIDAS = 6  # IA só nos trechos de dúvida; o resto fica nas medidas locais
MAX_CORRECOES = 2  # "corrigir só esta cena": depois disso, troca à mão (não gira em falso)

S = {"type": "object", "properties": {"achados": {"type": "array", "items": {"type": "object", "properties": {
    "cena": {"type": "integer"}, "categoria": {"type": "string", "enum": [k for k, _ in CATEGORIAS]},
    "gravidade": {"type": "string", "enum": ["ok", "atencao", "erro"]},
    "evidencia": {"type": "string"}, "acao": {"type": "string"}},
    "required": ["cena", "categoria", "gravidade", "evidencia", "acao"]}}}, "required": ["achados"]}


def arquivo(pasta: Path) -> Path:
    return pasta / "revisao" / "qualidade.json"


def _achado(cat, grav, evid, acao, cena=None, tempo=None, origem="medida local"):
    return {"categoria": cat, "gravidade": grav, "evidencia": evid, "acao": acao, "cena": cena,
            "tempo": round(tempo, 2) if tempo is not None else None, "origem": origem}


def _srt_fim(srt: Path) -> float:
    fins = re.findall(r"--> (\d+):(\d+):(\d+)[,.](\d+)", srt.read_text(encoding="utf-8", errors="replace"))
    return max((int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000 for h, m, s, ms in fins), default=0.0)


def sincronia(sobre: list[dict], palavras: list[dict]) -> list[dict]:
    """Para cada entrada de motion por cima: a primeira palavra do texto dela dita por perto e quanto o motion entra antes dela.
    antes > 0 = entrou antes da palavra (bom até ~1 s); antes < 0 = entrou atrasado. Sem a palavra por perto, fica de fora."""
    from .ritmo import SINC_ANTES, _norm, chaves_motion
    out = []
    for i, o in enumerate(sobre):
        chaves = chaves_motion(o.get("motion") or {})
        perto =[w for w in palavras if o["ini"] - 4 <= w["ini"] <= o["fim"] and _norm(w["t"]) in chaves]
        if perto:
            w = perto[0]
            out.append({"i": i, "cena": o["cena"], "palavra": w["t"], "antes": round(w["ini"] - o["ini"], 2),
                        "ini_ideal": round(max(0.0, w["ini"] - SINC_ANTES), 3)})
    return out


def medir(pasta: Path) -> tuple[list[dict], dict, list[int]]:
    """Medidas locais. Devolve achados, medidas e as cenas em dúvida (para a IA)."""
    p = Projeto(pasta)
    e, avisos = p.entrada, [a["codigo"] for a in p.m.get("avisos", [])]
    ach, duvidas = [], []
    from ..servidor.web import video_final
    video = video_final(pasta) or pasta / "saida" / "video_final.mp4"  # Short com personagem: short_personagem.mp4 (T034)
    voz = ler_json(pasta / "audio" / "voz.json") or {}
    cenas = ler_json(pasta / "direcao" / "cenas.json") or []
    midia = {m["n"]: m for m in ler_json(pasta / "midia" / "midia.json") or []}
    render = {r["n"]: r for r in ler_json(pasta / "render" / "render.json") or []}
    plano = ler_json(pasta / "direcao" / "plano_ritmo.json") or {}
    med = {"video": None, "narracao_s": voz.get("duracao"), "lufs": voz.get("lufs"), "motion": plano or None, "cenas": len(cenas)}

    # arquivo final: o relatório da montagem já decodificou o vídeo inteiro na GPU; só mede de novo se o vídeo mudou depois
    if not video.exists():
        ach.append(_achado("falhas", "erro", "O vídeo final ainda não existe.", "Monte o vídeo (botão Montar na Revisão)."))
    else:
        rel = ler_json(pasta / "saida" / "relatorio.json")
        if rel and (pasta / "saida" / "relatorio.json").stat().st_mtime >= video.stat().st_mtime:
            info = rel["video"]
        else:
            with TravaGPU("revisão: decodificar vídeo final"):
                info = info_video(video)
        med["video"] = {k: info.get(k) for k in ("ok", "duracao", "quadros", "largura", "altura", "fps", "tem_audio")}
        if not info.get("ok"):
            ach.append(_achado("falhas", "erro", f"O arquivo não decodifica inteiro: {str(info.get('erros'))[-200:]}", "Monte o vídeo de novo."))
        if (info.get("largura"), info.get("altura")) != (W, H):
            ach.append(_achado("cortes", "erro", f"Resolução {info.get('largura')}×{info.get('altura')}, esperado {W}×{H}.", "Monte o vídeo de novo."))
        if not info.get("tem_audio"):
            ach.append(_achado("audio", "erro", "O vídeo não tem trilha de áudio.", "Confira a narração e monte de novo."))
        if voz.get("duracao") and min(abs(info.get("duracao", 0) - voz["duracao"] - r) for r in (0.0, RESPIRO_S)) > 0.1:
            ach.append(_achado("falhas", "erro", f"Vídeo com {info.get('duracao', 0):.2f} s e narração com {voz['duracao']:.2f} s.",
                               "Refaça a montagem; se persistir, refaça as cenas."))

    # cenas: render presente, quadros conferem com o tempo planejado, cena curta/parada demais
    rit = e.get("ritmo") or {}
    for c in cenas:
        n, r = c["n"], render.get(c["n"])
        if render and not r:
            ach.append(_achado("falhas", "erro", "Cena sem render.", "Refaça as cenas.", n, c["ini"]))
        elif r and abs(r["quadros"] - c["dur"] * FPS) > 2:
            ach.append(_achado("cortes", "atencao", f"Render com {r['quadros']} quadros; o tempo pede {round(c['dur'] * FPS)}.",
                               "Refaça a cena para alinhar com a fala.", n, c["ini"]))
        if c["dur"] < 1.0:
            ach.append(_achado("cortes", "atencao", f"Cena de {c['dur']:.2f} s: curta demais para o olho ler.", "Junte com a vizinha na Direção visual.", n, c["ini"]))
        elif rit.get("max_s") and c["dur"] > rit["max_s"] + 2:
            ach.append(_achado("cortes", "atencao", f"Mesma imagem por {c['dur']:.1f} s (máximo pedido {rit['max_s']} s).",
                               "Divida a cena ou ligue o movimento nas imagens.", n, c["ini"]))
        m = midia.get(n)
        if not m:
            continue
        if m.get("tipo_pedido") and m["tipo"] not in (m["tipo_pedido"], "proprio"):
            ach.append(_achado("coerencia", "atencao", f"Pedido '{m['tipo_pedido']}', saiu '{m['tipo']}' ({m.get('meio')}).",
                               "Confira se a imagem ainda representa a fala; troque o material se não.", n, c["ini"]))
            duvidas.append(n)
        juiz = m.get("juiz") or {}
        if isinstance(juiz, dict) and (juiz.get("encaixe") == "errado" or juiz.get("problemas")):
            ach.append(_achado("coerencia", "atencao", f"Juiz de material: encaixe {juiz.get('encaixe')}; "
                               f"{'; '.join(map(str, juiz.get('problemas') or []))[:160] or juiz.get('observado', '')[:160]}",
                               "Troque o material desta cena.", n, c["ini"]))
            duvidas.append(n)
        elif isinstance(juiz, dict) and juiz.get("encaixe") == "generico" and juiz.get("observado") != "juiz desligado":
            duvidas.append(n)  # genérico: a IA confere o quadro
        f = m.get("fonte") or {}
        if m["tipo"] == "estoque" and not (f.get("licenca") and f.get("pagina")):
            ach.append(_achado("fontes", "atencao", f"Material de {f.get('provedor') or 'banco'} sem licença ou página registrada.",
                               "Troque por material com origem conferida.", n, c["ini"]))

    # motion: meta × planejado × efetivo (união temporal medida pela direção e pelo render)
    if plano.get("meta") is not None and plano.get("efetivo") is not None:
        dif = plano["efetivo"] - plano["meta"]
        if abs(dif) > 10:
            ach.append(_achado("cortes", "atencao", f"Motion pedido {plano['meta']}%, planejado {plano['planejado']}%, efetivo {plano['efetivo']}%.",
                               "Ajuste o ritmo em Cenas › Montagem ou troque materiais por motion."))
    for a in plano.get("avisos") or []:
        ach.append(_achado("cortes", "atencao", f"Plano de ritmo: {a}", "Revise a combinação de porcentagem, frequência e duração."))

    # sincronia motion × palavra: conta com os tempos que já existem, sem IA
    sobre = ler_json(pasta / "direcao" / "sobreposicoes.json", []) or []
    sinc = sincronia(sobre, (ler_json(pasta / "tempos" / "tempos.json") or {}).get("palavras") or [])
    med["sincronia"] = {"medidas": len(sinc), "no_ponto": sum(0 <= s["antes"] <= 1.0 for s in sinc)}
    for s in sinc:
        if not 0 <= s["antes"] <= 1.0:
            quando = f"{abs(s['antes']):.1f}".replace(".", ",") + (" s depois de" if s["antes"] < 0 else " s antes de")
            a = _achado("legendas", "atencao", f"Motion entra {quando} “{s['palavra']}”.",
                        "Corrigir só esta cena: o motion passa a entrar 0,4 s antes da palavra.", s["cena"], sobre[s["i"]]["ini"])
            ach.append({**a, "corrigir": {"tipo": "sincronia", "i": s["i"], "ini": s["ini_ideal"]}})

    # fontes do roteiro e créditos
    if avisos.count("ROTEIRO_PENDENCIA") or avisos.count("MOTION_SEM_EVIDENCIA"):
        ach.append(_achado("coerencia", "atencao", f"{avisos.count('ROTEIRO_PENDENCIA')} pendência(s) no roteiro, "
                           f"{avisos.count('MOTION_SEM_EVIDENCIA')} dado(s) de motion sem evidência.", "Confira as pendências no Roteiro."))
    if video.exists() and not (pasta / "saida" / "creditos.txt").exists():
        ach.append(_achado("fontes", "atencao", "Arquivo de créditos ausente.", "Monte de novo para gerar os créditos."))

    # legendas: arquivo e fim alinhado com a narração
    srt = pasta / "saida" / "legendas.srt"
    if e.get("legenda", "palavra") != "nenhuma":
        if not srt.exists():
            ach.append(_achado("legendas", "atencao" if video.exists() else "erro", "Arquivo de legendas ausente.", "Gere as legendas em Áudio e legendas."))
        elif voz.get("duracao"):
            fim = _srt_fim(srt)
            if fim > voz["duracao"] + 0.5 or fim < voz["duracao"] - 6:
                ach.append(_achado("legendas", "atencao", f"Última legenda termina em {fim:.1f} s; narração tem {voz['duracao']:.1f} s.",
                                   "Refaça as legendas.", tempo=fim))
    if "TEMPOS_FRACOS" in avisos:
        ach.append(_achado("legendas", "atencao", "Tempos de palavra estimados demais (alinhamento fraco).", "Refaça os tempos na etapa Voz."))

    # áudio
    if voz.get("lufs") is not None and abs(voz["lufs"] + 14) > 1.5:
        ach.append(_achado("audio", "atencao", f"Narração em {voz['lufs']} LUFS (alvo -14).", "Refaça a voz ou ajuste o volume."))
    elif voz and voz.get("lufs") is None:
        ach.append(_achado("audio", "atencao", "Volume da narração não medido.", "Refaça a etapa Voz para medir."))
    return ach, med, list(dict.fromkeys(duvidas))


def _quadro(pasta: Path, n: int, t: float) -> Path | None:
    """Um quadro da cena renderizada (decodificação na GPU, d3d11va). Só para a IA olhar o trecho em dúvida."""
    cena = pasta / "render" / f"cena{n:03d}.mp4"
    if not cena.exists():
        return None
    saida = pasta / "revisao" / f"quadro_{n:03d}.jpg"
    ffmpeg_curto([ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-hwaccel", "d3d11va", "-ss", f"{t:.2f}",
                  "-i", str(cena), "-frames:v", "1", "-q:v", "3", str(saida)])
    return saida if saida.exists() else None


def _guias(qc: bool) -> tuple[str, list[str]]:
    texto, usados = "", []
    for nome, arq in GUIAS + ([GUIA_QC] if qc else []):
        if arq.is_file():
            texto += f"\n\nGUIA — {nome} (aplique no que couber; não copie exemplos):\n{arq.read_text(encoding='utf-8', errors='replace')[:7000]}"
            usados.append(nome)
    return texto, usados


class _Fresco:
    """Projeto relido a cada gravação: a revisão corre no servidor enquanto o usuário salva escolhas no mesmo projeto.json."""

    def __init__(self, pasta: Path):
        self.pasta = pasta

    @property
    def entrada(self) -> dict:
        return Projeto(self.pasta).entrada

    def custo(self, etapa: str, dados: dict) -> None:
        Projeto(self.pasta).custo(etapa, dados)

    def aviso(self, codigo: str, mensagem: str) -> None:
        Projeto(self.pasta).aviso(codigo, mensagem)


def olhar(pasta: Path, duvidas: list[int], qc: bool = False) -> tuple[list[dict], list[str], str]:
    """IA olha só os quadros em dúvida. Devolve achados, guias lidos e o estado ("feita" ou o motivo da pendência)."""
    from ..llm import perguntar
    p = _Fresco(pasta)
    cenas = {c["n"]: c for c in ler_json(pasta / "direcao" / "cenas.json") or []}
    alvo = []
    for n in duvidas[:MAX_DUVIDAS]:
        c = cenas.get(n)
        q = c and _quadro(pasta, n, c["dur"] / 2)
        if q:
            alvo.append((n, c, q))
    if not alvo:
        return [], [], "sem quadros em dúvida"
    guias, usados = _guias(qc)
    lista = "\n".join(f"- cena {n} ({c['ini']:.1f}–{c['fim']:.1f} s): quadro em {q.relative_to(pasta).as_posix()} · fala: “{c['fala'][:300]}”"
                      for n, c, q in alvo)
    try:
        r = perguntar(
            "Você revisa um vídeo narrado antes da entrega. Abra cada quadro com a ferramenta Read e confira: a imagem representa a fala? "
            "o texto na tela é legível e sem erro? há quadro vazio, preto, cortado, distorcido ou com marca d'água?\n"
            "Responda um achado por cena com evidência concreta do que se vê e uma ação curta. Gravidade 'ok' quando nada a corrigir."
            f"\n\nQUADROS EM DÚVIDA:\n{lista}{guias}", S, ferramentas=["Read"], pasta=pasta, projeto=p, etapa="midia.revisao", timeout=600)
    except Exception as e:  # IA ausente ou sem leitura de imagem: vira pendência visível
        return [], usados, f"pendente: {str(e)[:200]}"
    tempos = {n: c["ini"] for n, c, _ in alvo}
    return [_achado(a["categoria"], a["gravidade"], a["evidencia"], a["acao"], a["cena"], tempos.get(a["cena"]), "IA (quadro)")
            for a in r.get("achados", []) if a.get("cena") in tempos], usados, "feita"


def _diretor_final(pasta: Path, res: dict) -> None:
    """Ponto 4 do diretor (tela 29): olha o resumo da revisão e os avisos. Reprovação vira aviso visível (não refaz o vídeo)."""
    from . import diretor
    if not diretor.ligado():
        return
    from ..llm import perguntar
    pj = Projeto(pasta)
    resumo = json.dumps({"categorias": res["categorias"], "achados": res["achados"][:40],
                         "avisos": [f"{a['codigo']}: {a['mensagem']}" for a in pj.m.get("avisos", [])[-40:]]}, ensure_ascii=False)
    diretor.conferir(_Fresco(pasta), "final", f"Título: {pj.entrada.get('titulo', '')}\nPedido: {str(pj.entrada.get('texto') or '')[:2000]}",
                     resumo, None, perguntar)


def conferir(pasta: Path, ia: bool = True, qc: bool = False) -> dict:
    """Roda a conferência completa e grava revisao/qualidade.json."""
    arq = arquivo(pasta)
    gravar_json(arq, {**(ler_json(arq) or {}), "estado": "rodando", "inicio": time.strftime("%H:%M:%S")})
    try:
        ach, med, duvidas = medir(pasta)
        achados_ia, guias, est_ia = olhar(pasta, duvidas, qc) if ia and duvidas else ([], [], "desligada" if not ia else "sem quadros em dúvida")
        ach += achados_ia
        from ..midia.julgamento import GRAVES
        midia = {m["n"]: m for m in ler_json(pasta / "midia" / "midia.json") or []}
        for a in ach:  # material errado ou com problema grave: o botão recusa este e a mídia busca outro só para esta cena
            m = midia.get(a["cena"]) or {}
            j = m.get("juiz") if isinstance(m.get("juiz"), dict) else {}
            ruim = (j.get("encaixe") == "errado" or any(g in str(pr).lower() for pr in j.get("problemas") or [] for g in GRAVES)
                    or (a["origem"] == "IA (quadro)" and a["categoria"] == "coerencia"))
            if ruim and a["categoria"] in ("coerencia", "fontes") and "corrigir" not in a and m.get("tipo") == "estoque" and (m.get("fonte") or {}).get("id"):
                a["corrigir"] = {"tipo": "material"}
        cats ={k: ("erro" if any(a["gravidade"] == "erro" for a in ach if a["categoria"] == k) else
                    "atencao" if any(a["gravidade"] == "atencao" for a in ach if a["categoria"] == k) else "ok") for k, _ in CATEGORIAS}
        rel = ler_json(pasta / "saida" / "relatorio.json") or {}
        res = {"estado": "pronto", "quando": time.strftime("%Y-%m-%d %H:%M"), "video_sha": rel.get("sha"), "categorias": cats,
               "achados": [a for a in ach if a["gravidade"] != "ok"], "medidas": med, "duvidas": duvidas, "ia": est_ia, "guias": guias}
        if ia:  # a conferência do fim (só medidas, fim_do_video.py) não chama a IA do diretor
            _diretor_final(pasta, res)
    except Exception as e:
        res = {"estado": "falhou", "erro": f"{type(e).__name__}: {str(e)[:300]}", "quando": time.strftime("%Y-%m-%d %H:%M")}
    gravar_json(arq, res)
    log(f"  revisão: {res['estado']} · {len(res.get('achados', []))} achado(s)")
    return res


def recusado(provedor: str, ident) -> str:
    """Chave do material recusado; do YouTube recusa o vídeo inteiro (o id traz '@segundo')."""
    return f"{provedor}:{str(ident).split('@')[0] if provedor == 'youtube' else ident}"


def _corrigir_sincronia(pasta, n, corr, c, cenas, sobre) -> str:
    i = int(corr.get("i", -1))
    if not (0 <= i < len(sobre)) or sobre[i]["cena"] != n:
        raise ValueError("Esta entrada de motion mudou: execute a revisão de novo.")
    o = sobre[i]
    if o.get("correcoes", 0) >= MAX_CORRECOES:
        raise ValueError("Este motion já foi corrigido 2 vezes: ajuste à mão.")
    dur, ini = o["fim"] - o["ini"], max(float(corr["ini"]), c["ini"])  # não sai da cena dele
    prox = next((x["ini"] for x in sobre[i + 1:]), None)
    o.update(ini=round(ini, 3), fim=round(min(ini + dur, prox) if prox else ini + dur, 3), correcoes=o.get("correcoes", 0) + 1)
    return f"motion da cena {n + 1} entra em {ini:.2f} s"


def _corrigir_material(pasta, n, corr, c, cenas, sobre) -> str:
    if c.get("correcoes", 0) >= MAX_CORRECOES:
        raise ValueError("Esta cena já foi corrigida 2 vezes: troque o material à mão.")
    f = (next((m for m in ler_json(pasta / "midia" / "midia.json") or [] if m["n"] == n), {}) or {}).get("fonte") or {}
    if not f.get("id"):
        raise ValueError("Esta cena não tem material de banco para recusar.")
    c["recusados"] = [*c.get("recusados", []), recusado(f.get("provedor", ""), f["id"])]
    c["correcoes"] = c.get("correcoes", 0) + 1
    return f"material da cena {n + 1} recusado; a mídia busca outro"


_CORRECOES = {"sincronia": _corrigir_sincronia, "material": _corrigir_material}


def corrigir(pasta: Path, n: int, corr: dict) -> str:
    """Corrige só a cena n e devolve o que mudou. Grava a direção; a produção retomada refaz só o que mudou
    (mídia: cena com assinatura nova; render: cena com material ou motion novo; depois a montagem)."""
    from .blocos import alvo
    from ..util import sha
    pasta, n = alvo(pasta, n)
    cenas = ler_json(pasta / "direcao" / "cenas.json") or []
    sobre = ler_json(pasta / "direcao" / "sobreposicoes.json", []) or []
    c = next((x for x in cenas if x["n"] == n), None)
    if not c:
        raise ValueError("Cena não encontrada.")
    tipo = corr.get("tipo")
    corrige = _CORRECOES.get(tipo) if isinstance(tipo, str) else None  # lista ou objeto vindo do pedido: "desconhecida", não TypeError
    if corrige is None:
        raise ValueError("Correção desconhecida.")
    feito = corrige(pasta, n, corr, c, cenas, sobre)
    gravar_json(pasta / "direcao" / "cenas.json", cenas)
    gravar_json(pasta / "direcao" / "sobreposicoes.json", sobre)
    p = Projeto(pasta)
    if p.m["etapas"].get("direcao", {}).get("status") == "ok":
        p.m["etapas"]["direcao"]["hash_saida"] = sha(repr((cenas, sobre)))  # mesma fórmula de edicao.salvar_cena
    p.m.setdefault("historico", []).append({"quando": time.strftime("%Y-%m-%d %H:%M"), "o_que": f"revisão: {feito}"})
    p.salvar()
    return feito


def _teste() -> None:
    """Autoconferência rápida do leitor de SRT e da regra de categorias."""
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        s = Path(d) / "a.srt"
        s.write_text("1\n00:00:01,000 --> 00:00:02,500\nOi\n\n2\n00:01:03,250 --> 00:01:04,000\nFim\n", encoding="utf-8")
        assert abs(_srt_fim(s) - 64.0) < 1e-6
    pal = [{"t": "Em", "ini": 0.0}, {"t": "1899,", "ini": 0.5}, {"t": "um", "ini": 2.4}, {"t": "capitão", "ini": 6.8}]
    s = sincronia([{"cena": 1, "ini": 6.0, "fim": 10.0, "motion": {"texto": "capitão de cavalaria"}},
                   {"cena": 0, "ini": 1.2, "fim": 3.0, "motion": {"valor": "1899"}}], pal)
    assert s[0]["antes"] == 0.8 and s[1]["antes"] == -0.7 and s[1]["ini_ideal"] == 0.1, s
    assert recusado("youtube", "abc@42") == "youtube:abc" and recusado("pexels", 7) == "pexels:7"


if __name__ == "__main__":
    _teste()
    print("ok")
