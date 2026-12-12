# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Etapa RENDER_CENAS: cada cena vira um MP4 1920x1080/30 fps, composto e codificado NA GPU.

O worker gpu/render_gpu.py (PyTorch ROCm + AMD AMF) faz movimento de câmera,
cor do estilo, motion graphics e a legenda palavra por palavra. Quadros são
calculados sobre a timeline global (round(t*fps)), então a soma das cenas
bate exatamente com a narração. Cada clipe é conferido decodificando na GPU.
"""
from __future__ import annotations

import json
import shutil
from pathlib import Path

from . import conferencia_video, leitura
from ..estilos import estilo
from ..motion.motion_estilos import visual
from .ritmo import cobertura
from ..util import ErroGPU, FPS, dimensoes, duracao_midia, ffmpeg_curto, ffmpeg_exe, fonte, gravar_json, ler_json, log, rodar_gpu, sha

# espaço que o render grava por minuto de cena (a cena e a base para refazer o acabamento, medido: 4,6 GB num vídeo de
# 14,5 min) e por minuto de cena só com o acabamento novo (só a cena, 16 Mbps)
GB_MIN_CENA, GB_MIN_ACABAMENTO = 0.35, 0.15

FONTES = {
    "titulo": fonte(["bahnschrift.ttf", "impact.ttf", "arialbd.ttf"]),
    "forte": fonte(["ariblk.ttf", "arialbd.ttf"]),
    "texto": fonte(["segoeui.ttf", "arial.ttf"]),
    "serifa": fonte(["georgiai.ttf", "georgia.ttf", "times.ttf"]),
    "legenda": fonte(["ariblk.ttf", "arialbd.ttf"]),
}


# estilos de motion que desenham cada letra pelo próprio arquivo de fonte (ou bitmap A-Z), sem japonês/chinês/coreano
SEM_CJK = frozenset({"lemo.engraving", "lemo.spy-titles", "mg15.02-line-art", "mg15.05-cel-boil", "mg15.08-morph",
                     "mg15.10-synthwave", "lemo.backrooms"})


def fontes_do(p) -> dict:
    """FONTES no idioma do áudio (regra de 15/11): japonês, chinês e coreano trocam todas pela letra CJK; o resto fica."""
    from ..idioma_tela import do_projeto, fonte as fonte_cjk
    cjk = fonte_cjk(do_projeto(p))
    return {k: cjk for k in FONTES} if cjk else dict(FONTES)


def quadros_da_cena(c: dict) -> tuple[int, int]:
    f0, f1 = round(c["ini"] * FPS), round(c["fim"] * FPS)
    return f0, max(1, f1 - f0)


MOTOR_HTML_VERSAO = "html-16"  # 16: câmera dinâmica própria (_comum/camera.js); 15: Chrome 155+ (content=drawable) e conferência com limite de 15 s (C03/C04 da Beta); 14: ano não conta nem ganha ponto de milhar; 13: número inventado pelo diretor de motion é barrado (04/11); mudar quando o motor_html/render.mjs mudar: refaz só as cenas que usam o motor


def _estilo_pacote(p, estilo: str | None = None) -> tuple[str | None, list | None]:
    """Estilo com pacote de cenas (e as cores da versão própria do usuário, quando for uma cópia).
    `estilo` troca o do projeto (vários estilos revezando por bloco)."""
    from ..motion import pacotes
    from ..motion.motion_estilos import copias
    est = str(estilo or (p.entrada.get("motion") or {}).get("estilo") or "")
    copia = next((c for c in copias() if c["id"] == est), None)
    base = copia["base"] if copia else est
    return (base, copia.get("cores") if copia else None) if pacotes.existe(base) else (None, None)


def _assinatura_pacote(p) -> str:
    from ..motion import pacotes
    pac = _estilo_pacote(p)[0]
    return pacotes.assinatura(pac) if pac else ""


def carimbo_material(p, arquivo) -> tuple | None:
    """(tamanho, data) do arquivo da cena: a mídia trocada no mesmo caminho (volta do revisor) muda a assinatura e a cena é regravada."""
    try:
        st = (p.pasta / arquivo).stat() if arquivo else None
    except OSError:
        return None
    return (st.st_size, st.st_mtime_ns) if st else None


def _usa_html(p) -> bool:
    return _estilo_pacote(p)[0] is not None


def _cenas_html(p, pendentes: list[dict], estilo: str | None = None) -> None:
    """Motion com as cenas dos pacotes do MOTOR MORPH: escolhe o elemento pelo tipo de conteúdo, troca os textos pelos do
    roteiro e renderiza no motor HTML. A cena inteira vira um vídeo que o worker da GPU trata como filmagem (legenda,
    fade e avatar continuam lá); a entrada sobre a filmagem vira PNG com transparência composto na GPU."""
    from . import camera_obra
    from ..motion import motor_html, pacotes
    mcfg = dict(p.entrada["motion"])
    pac, cores_pac = _estilo_pacote(p, estilo)
    if not pac:
        return
    mcfg["estilo"] = pac
    W, H = dimensoes(p.entrada)
    usadas, trabalhos = {}, []
    antes: dict = {}  # destino -> (cena, sobreposição, como a cena era): a cena HTML que falhar volta a ser o que era
    falas = {c["n"]: c.get("fala", "") for c in ler_json(p.caminho("direcao", "cenas.json"))}
    palavras = (ler_json(p.caminho("tempos", "tempos.json")) or {}).get("palavras", [])
    # cada entrada de motion: (cena, índice da sobreposição ou None, fala do trecho)
    itens = []
    for c in pendentes:
        if c["meio"] == "motion" and c.get("motion"):
            itens.append({"c": c, "o": None, "inteira": True, "dur": c["quadros"] / FPS, "fala": falas.get(c["n"], ""), "motion": c["motion"]})
        for o in c.get("sobre") or []:
            t0, t1 = (c["f0"] + o["q0"]) / FPS, (c["f0"] + o["q1"]) / FPS
            fala = " ".join(w["t"] for w in palavras if w["fim"] > t0 - 1.5 and w["ini"] < t1 + 1.5) or falas.get(c["n"], "")
            itens.append({"c": c, "o": o, "inteira": False, "dur": (o["q1"] - o["q0"]) / FPS, "fala": fala, "motion": o["motion"]})
    for i, it in enumerate(itens):
        it["id"] = i
    # diretor: escolhe o elemento pelo sentido da fala e escreve os campos no tamanho certo (resposta guardada por pedido)
    memo_arq = p.caminho("render", "html", "diretor.json")
    memo = ler_json(memo_arq, {}) or {}
    chave = lambda it: sha(repr((mcfg["estilo"], it["inteira"], round(it["dur"], 1), it["fala"], it["motion"])))
    faltam = [it for it in itens if chave(it) not in memo]
    if faltam and pacotes.menu(pac):
        try:
            res = motor_html.dirigir(mcfg["estilo"], [{k: it[k] for k in ("id", "inteira", "dur", "fala", "motion")} for it in faltam], p)
            for it in faltam:
                if it["id"] in res:
                    memo[chave(it)] = {"cena": res[it["id"]]["ficha"]["nome"], "campos": res[it["id"]]["campos"]}
            gravar_json(memo_arq, memo)
        except Exception as e:  # sem diretor: cai na escolha por tipo de conteúdo, avisando
            log(f"  diretor de motion indisponível ({str(e)[:160]}); usando escolha automática por tipo")
    fichas = {f["nome"]: f for f in pacotes.menu(pac)}
    from ..motion import variacoes
    versoes = variacoes.Sessao(p, pac)  # reuso primeiro; cena nova só quando o vídeo já usou todas
    sem_cena: dict = {}  # tipo de motion -> entradas sem cena do estilo que sirva (ficam com o desenho nativo)
    from ..idioma_tela import do_projeto
    cjk = do_projeto(p) in ("ja", "zh", "ko") and pac.split("@")[0] in SEM_CJK
    for it in itens:
        c, o, d = it["c"], it["o"], memo.get(chave(it))
        if cjk and any(ord(ch) >= 0x2E80 for ch in texto_dos_campos((d or {}).get("campos") or it["motion"])):
            # o estilo desenha a letra pelo próprio arquivo de fonte, sem japonês/chinês: só esta entrada fica com o desenho
            # nativo da placa, que usa a letra CJK (regra de 15/11); as outras continuam no estilo
            sem_cena["texto CJK"] = sem_cena.get("texto CJK", 0) + 1
            continue
        if o is not None and o.get("titulo_video"):
            # o título do vídeo inteiro, quebrado em até 3 linhas pelo desenho da placa: as cenas de rótulo do estilo não
            # quebram linha e algumas guardam só 4 palavras (o título saiu cortado)
            sem_cena["título do vídeo"] = sem_cena.get("título do vídeo", 0) + 1
            continue
        if d and (inv := numero_inventado(d.get("campos"), it["fala"], it["motion"])):
            p.aviso("MOTION_NUMERO_INVENTADO", f"cena {c['n'] + 1}: o motion trazia '{inv}', que não está na fala; ficou uma cena só de texto.")
            d = None  # cai na escolha pelo tipo do motion, com os dados conferidos da direção
        if d and (perdido := numero_perdido(d.get("campos"), it["motion"])):
            # a direção (ou a troca à mão) pôs o número exato da fonte e o diretor reescreveu pela fala arredondada
            # ("Casas 1 391" virou "mais de MIL"): fica o texto da direção
            log(f"  motion da cena {c['n']:03d}: o diretor tirou o número {perdido} da direção; ficou o texto da direção")
            d = None
        if d and (orig := origem_no_texto(texto_dos_campos(d.get("campos")))):
            log(f"  motion da cena {c['n']:03d}: o diretor escreveu a origem da informação ('{orig[:60]}'); ficou o texto da direção")
            d = None
        if d and not leitura.cabe(texto_dos_campos(d.get("campos")), it["dur"]):
            # o diretor escreveu mais do que dá para ler na janela: fica o dado da direção, que já foi medido contra ela
            log(f"  motion da cena {c['n']:03d}: o texto do diretor pedia mais que os {it['dur']:.1f} s da fala; ficou o da direção")
            d = None
        # pacote: cena do repositório, com os textos do diretor e no tamanho do vídeo (16:9 ou 9:16)
        # o diretor só vale se a cena serve ao uso (tela inteira x por cima) e vier com os campos obrigatórios cheios
        esc = pacotes.cena(pac, d["cena"]) if d and d["cena"] in fichas and fichas[d["cena"]].get("cobre", True) == it["inteira"] else None
        ok = bool(esc) and pacotes.campos_ok(d["campos"], esc)
        if not ok:
            esc = pacotes.escolher(pac, it["motion"].get("modelo", "palavra_chave"), it["inteira"], usadas, it["motion"])
        if not esc:
            sem_cena[it["motion"].get("modelo")] = sem_cena.get(it["motion"].get("modelo"), 0) + 1
            continue
        campos = d["campos"] if ok else pacotes.campos_do_motion(it["motion"], esc)
        if o is not None and c.get("camera") and esc["nome"].split("_v")[0] in camera_obra.APONTAR:
            campos = camera_obra.para_tela(campos, c["camera"][min(o["q0"], len(c["camera"]) - 1)], *c["img_tam"], W, H)
        if not pacotes.campos_ok(campos, esc):  # nunca gravar enfeite vazio: pula e avisa
            p.aviso("MOTION_SEM_TEXTO", f"Motion de {it['c']['n']:03d} sem texto para a cena {esc['nome']}: entrada pulada.")
            continue
        esc = versoes.versao(chave(it), esc)  # outra versão do mesmo tipo, com os mesmos campos (motor_morph/nucleo/motion/variacoes.py)
        html, nome = esc["html"], esc["nome"]
        # conferir: a mesma conferência do validador, com o texto de verdade (texto cortado pela janela, palavra partida)
        extra = {"raiz": str(pacotes.PASTA), "largura": W, "altura": H, "conferir": True, "cena_n": c["n"],
                 "dados": pacotes.dados(campos, W, H, o is not None, cores_pac)}
        if o is None:
            # câmera por cima da cena inteira (motion.camera: "estatica" padrão, "dinamica" ou "nenhuma"); a sobreposição fica parada
            modo_cam = mcfg.get("camera") or "estatica"  # sem escolha: o estilo sem câmera extra por cima
            if modo_cam != "nenhuma":
                extra["dados"]["camera"] = {"modo": modo_cam, "n": c["n"]}
            destino = p.caminho("render", "html", f"cena{c['n']:03d}.mp4")
            trabalhos.append({"html": html, "quadros": c["quadros"], "destino": str(destino), **extra})
            antes[str(destino)] = (c, None, {k: c[k] for k in ("meio", "arquivo", "inicio", "html") if k in c})
            c.update(meio="video", arquivo=str(destino), inicio=0.0, html=nome)
        else:
            k = c["sobre"].index(o)
            pasta_png = p.caminho("render", "html", f"sob{c['n']:03d}_{k}", "x").parent
            trabalhos.append({"html": html, "quadros": max(1, o["q1"] - o["q0"]), "destino": str(pasta_png), "alpha": True,
                              "video_alfa": True, **extra})  # o render_gpu lê rgba.mp4 (gravação rápida) ou os PNG
            antes[str(pasta_png)] = (c, o, None)
            o.update(png_dir=str(pasta_png), html=nome)
    versoes.fechar()
    if sem_cena:
        log("  motion sem cena do estilo que sirva (ficou o desenho nativo): " + ", ".join(f"{k} {n}" for k, n in sem_cena.items()))
    if trabalhos:
        achados, falhou = {}, {}
        for m in motor_html.renderizar(trabalhos, p.caminho("render", "html", "trabalho_html.json"), problemas=achados, falhas=falhou):
            p.aviso("MOTOR_HTML_LENTO", m)  # C03: o motivo do caminho lento aparece no painel, não só no console
        for destino, erro in falhou.items():  # auditoria 11/12: a cena que o motor HTML não gravou fica com o desenho nativo
            c, o, era = antes[destino]
            if o is None:
                for k in ("meio", "arquivo", "inicio", "html"):
                    c.pop(k, None)
                c.update(era)
                Path(destino).unlink(missing_ok=True)
            else:
                o.pop("png_dir", None)
                o.pop("html", None)
                shutil.rmtree(destino, ignore_errors=True)
            c["reserva_html"] = True  # a assinatura não fica de pronta: Tentar de novo refaz o motion do estilo
            p.aviso("MOTION_CENA_FALHOU", f"cena {c['n'] + 1}: o motion do estilo falhou ({str(erro)[:200]}); ficou o desenho "
                    "nativo da placa. Tentar de novo refaz o do estilo.")
        for t in trabalhos:
            if probs := achados.get(t["destino"]):
                p.aviso("MOTION_TEXTO_CORTADO", f"cena {t['cena_n'] + 1} ({Path(t['html']).stem}): {'; '.join(probs)[:300]}")


def coreografia_conferida(p, n_cena: int, co: dict, n: int, W: int, H: int) -> dict:
    """A coreografia como vai para a placa, conferida por conta: texto ao lado que ficaria sob a foto sai e avisa."""
    from ..motion.coreografia import para_o_render, texto_sob_a_foto
    r = para_o_render(co, n)
    if r.get("texto") and (qs := texto_sob_a_foto(r, W, H)):
        p.aviso("COREOGRAFIA_TEXTO_SOB_FOTO", f"cena {n_cena + 1} ({co['id']}): o texto ao lado ficaria sob a foto em {len(qs)} "
                "quadro(s); a cena ficou sem ele.")
        r["texto"] = None
    return r


def _numeros(texto: str) -> set[str]:
    """Números de um texto, normalizados ('1.399' = '1399'; '50 mil' = '50000'), para comparar fala e motion."""
    import re
    achados = set()
    for m in re.finditer(r"(\d[\d.,]*)(\s*mil\b)?", texto.lower()):
        base = re.sub(r"[.,](?=\d{3}\b)", "", m.group(1)).rstrip(".,")
        achados.add(base)
        if m.group(2):
            try:
                achados.add(str(int(float(base.replace(",", ".")) * 1000)))
            except ValueError:
                pass
    return achados


def texto_dos_campos(campos) -> str:
    """Tudo o que os campos de uma cena de motion põem na tela, numa linha (para medir a leitura)."""
    if isinstance(campos, dict):
        return " ".join(texto_dos_campos(v) for v in campos.values())
    if isinstance(campos, (list, tuple)):
        return " ".join(texto_dos_campos(v) for v in campos)
    return str(campos or "").replace("/", " ")  # a barra é quebra de linha na cena


def numero_inventado(campos, fala: str, motion: dict | None) -> str | None:
    """O primeiro número dos textos do motion que não está na fala nem nos dados conferidos da cena (None = tudo certo).
    Visto em 04/11: 'O método funcionou' virou '533' e depois '1.399', sem número nenhum na fala."""
    permitidos = _numeros(fala + " " + json.dumps(motion or {}, ensure_ascii=False))
    for v in _numeros(json.dumps(campos or {}, ensure_ascii=False)):
        if v not in permitidos:
            return v
    return None


CAMPOS_DADO = ("valor", "valor_b", "texto", "titulo", "rotulo", "rotulo_b", "itens")


def numero_perdido(campos, motion: dict | None) -> str | None:
    """O primeiro número dos dados da direção (valor, texto, rótulo) que sumiu dos campos do diretor (None = nenhum)."""
    import re
    junta = lambda x: re.sub(r"(\d)[\s  ](?=\d{3}\b)", r"\1", json.dumps(x or {}, ensure_ascii=False))  # noqa: E731  "1 391" = "1391"
    tem = _numeros(junta(campos))
    return next((v for v in sorted(_numeros(junta({k: v for k, v in (motion or {}).items() if k in CAMPOS_DADO}))) if v not in tem), None)


def origem_no_texto(texto: str) -> str:
    """O trecho do texto da tela que diz de onde veio a informação (site ou "według…"), vazio se não diz."""
    from .direcao import _ORIGEM_TELA
    m = _ORIGEM_TELA.search(str(texto or ""))
    return m.group(0) if m else ""


def cabecas(p, midia: dict) -> dict:
    """Caixa (0 a 1) que reúne as cabeças de pessoa ou animal de cada mídia, detectadas na GPU (gpu/cabecas_gpu.py) em uma
    passada e guardadas em render/cabecas.json: o corte, o zoom e o motion por cima não cobrem nem cortam cabeça."""
    arq_cache = p.caminho("render", "cabecas.json")
    cache = ler_json(arq_cache, {}) or {}
    faltam = []
    for m in midia.values():
        a = m.get("arquivo")
        if m.get("meio") not in ("foto", "video") or not a or not (p.pasta / a).exists():
            continue
        chave = f"{a}:{(p.pasta / a).stat().st_mtime_ns}"
        if chave in cache:
            continue
        img = p.pasta / a
        if m["meio"] == "video":  # um quadro do meio do trecho basta (decodificado na GPU)
            img = p.caminho("render", "cabecas", f"{m['n']:03d}.jpg")
            img.parent.mkdir(parents=True, exist_ok=True)
            dur = duracao_midia(p.pasta / a) or 2  # só o cabeçalho: info_video decodificava o arquivo inteiro para dar o mesmo número
            ffmpeg_curto([ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-hwaccel", "d3d11va", "-ss", f"{dur / 2:.2f}",
                          "-i", str(p.pasta / a), "-frames:v", "1", "-q:v", "3", str(img)])
        faltam.append((chave, str(img)))
    if faltam:
        ent = p.caminho("render", "cabecas_entrada.json")
        gravar_json(ent, [{"id": k, "imagem": i} for k, (_, i) in enumerate(faltam)])
        try:
            ent.with_name("cabecas_saida.json").unlink(missing_ok=True)  # a resposta de uma passada antiga não vale
            rodar_gpu("cabecas_gpu.py", ent, ent.with_name("cabecas_saida.json"), timeout=1800)
            achados = (ler_json(ent.with_name("cabecas_saida.json")) or {}).get("itens")
            if achados is None:
                raise RuntimeError("o detector não devolveu a lista de cabeças")
        except Exception as e:  # sem detector o vídeo sai, só sem a proteção das cabeças (aviso visível)
            p.aviso("CABECAS_INDISPONIVEL", str(e)[:200])
            achados = None  # nada vai para o cache: a próxima passada detecta de novo (e avisa de novo)
        for k, (chave, img) in enumerate(faltam if achados is not None else []):
            if str(k) not in achados or not Path(img).exists():  # o quadro do vídeo não saiu: fica para a próxima passada
                continue
            cx = sorted(achados[str(k)], key=lambda c: -c[4])[:3]  # as 3 cabeças mais certas
            cache[chave] = [min(c[0] for c in cx), min(c[1] for c in cx), max(c[2] for c in cx), max(c[3] for c in cx)] if cx else None
        if achados is not None:
            gravar_json(arq_cache, cache)
            log(f"  cabeças: {sum(1 for k, _ in faltam if cache.get(k))} de {len(faltam)} mídia(s) com pessoa ou animal")
    return {m["n"]: cache.get(f"{m['arquivo']}:{(p.pasta / m['arquivo']).stat().st_mtime_ns}")
            for m in midia.values() if m.get("arquivo") and m.get("meio") in ("foto", "video") and (p.pasta / m["arquivo"]).exists()}


def _cenas(ns: list[int]) -> str:
    """'cena 3' ou 'cenas 3, 5, 7, 9, 11 e mais 4' (a lista longa empurrava o motivo para fora da tela)."""
    return ("cena " if len(ns) == 1 else "cenas ") + ", ".join(map(str, ns[:5])) + (f" e mais {len(ns) - 5}" if len(ns) > 5 else "")


def _erro_do_render(ruins: dict, proprias: list[int], guardadas: int, lote: bool, de_novo: list[int], erro_geral) -> str:
    """O que fazer vem antes do detalhe (a tela corta a mensagem). "Troque a mídia" só para a cena que falhou de novo
    por ela mesma; o lote em que todas falham é erro do lote (codificador, driver), não da mídia; o trabalhador que
    caiu antes de qualquer cena dá o erro inteiro (na RAM, a lista do que fechar)."""
    um = len(ruins) == 1
    msg = f"{len(ruins)} cena{'' if um else 's'} não {'saiu' if um else 'saíram'} no render" + (
        f"; as outras {guardadas} ficaram guardadas e Retomar, em Fila e pendências, refaz só {'essa' if um else 'essas'}"
        if guardadas else "; use Retomar, em Fila e pendências")
    if lote:
        msg += ". O lote inteiro falhou com o mesmo erro: não é a mídia das cenas"
    elif de_novo:
        msg += (f". {'Falhou' if len(de_novo) == 1 else 'Falharam'} de novo: {_cenas(de_novo)}; troque a mídia "
                f"{'dela' if len(de_novo) == 1 else 'delas'}")
    if erro_geral and not proprias:
        motivo = str(erro_geral)
    else:
        motivo = "; ".join(f"cena {n + 1}: {str(ruins[n])[:120]}" for n in (proprias or sorted(ruins))[:1 if lote else 3])
        if erro_geral and len(proprias) < len(ruins):
            motivo = f"o render parou: {str(erro_geral)[:160]}; {motivo}"
    return f"{msg}. Motivo: {motivo}"


def livre_gb(pasta: Path, pendentes: list[dict]) -> float:
    """O espaço livre em GB contando as cenas antigas que este render regrava: elas saem antes de gravar as novas."""
    sai = sum(Path(c["destino"]).stat().st_size for c in pendentes if Path(c["destino"]).is_file())
    return (shutil.disk_usage(pasta).free + sai) / 2**30


def _gravar_cenas(p, trabalho, job: dict, pendentes: list[dict]) -> tuple[dict, Exception | None]:
    """O lote na placa cena a cena (auditoria 11/12): a cena que falha não derruba as outras e tem mais uma tentativa,
    só dela. Devolve ({cena: erro} das que falharam de novo, o erro do trabalhador inteiro ou None)."""
    from .. import pc_fraco
    lista, falhas = pendentes, {}
    onde = f"no processador, gravando no {pc_fraco.gravador()['nome']}" if pc_fraco.ligado() else "na GPU (AMF)"
    for volta in range(2):  # cena que falhou: mais uma tentativa, só dela
        gravar_json(trabalho, {**job, "cenas": lista})
        log(f"  renderizando {len(lista)} cena(s) {onde}" + (" (nova tentativa das que falharam)" if volta else ""))
        try:
            saida = rodar_gpu("render_gpu.py", trabalho)
        except ErroGPU as e:  # o trabalhador inteiro caiu: as cenas que já saíram ficam guardadas
            return falhas, e
        falhas = {}
        for linha in saida.splitlines():
            if linha.startswith('{"falhou"'):
                d = json.loads(linha)
                falhas[d["falhou"]] = d["erro"]
                log(f"  cena {d['falhou']:03d} falhou no render: {d['erro'][:200]}")
            if linha.startswith('{"cartao"') and (ct := json.loads(linha)["cartao"])["sobre_figura_pct"] > 0:
                p.aviso("CARTAO_SOBRE_FIGURA", f"cena {ct['cena'] + 1}: o cartão '{ct['texto']}' cobre {ct['sobre_figura_pct']}% "
                        "da figura em foco (não havia lugar livre); diminua o texto ou a figura no mapa.")
            if '"vram_pico_mb"' in linha:
                d = json.loads(linha)
                log(f"  {d['gpu']}: pico de {d['vram_pico_mb']} MB de VRAM")
        lista = [c for c in pendentes if c["n"] in falhas]
        if not lista or len(lista) == len(pendentes) > 2:  # todas falharam: o erro é do lote, não da cena; repetir gastaria outra passada
            break
    return falhas, None


def etapa_render(p) -> str:
    from ..idioma_tela import do_projeto
    est = estilo(p.entrada["estilo"])
    vis = visual(p.entrada.get("motion"))  # estilo da Biblioteca de Motion (None = cores do estilo do canal)
    acab = {"movimento": True, "fade": True, "fade_s": 0.8, **(p.entrada.get("acabamento") or {})}  # F11
    av = dict(p.entrada.get("avatar") or {})  # F09: vídeo de avatar importado, no canto, na linha do tempo da narração
    av_arq = next(iter(sorted(p.pasta.joinpath("avatar").glob("avatar.*"))), None) if p.pasta.joinpath("avatar").exists() else None
    av_cenas = {int(x) - 1 for x in str(av.get("cenas") or "").replace(" ", "").split(",") if x.isdigit()}
    usa_av = lambda n: bool(av.get("ligado") and av_arq and (not av_cenas or n in av_cenas))
    cenas = ler_json(p.caminho("direcao", "cenas.json"))
    midia = {m["n"]: m for m in ler_json(p.caminho("midia", "midia.json"))}
    from . import mapa_obra  # figura em foco (análise de pintura): cenas das figuras do roteiro ficam na obra, com foco na região
    fig_seg = mapa_obra.preparar(p, cenas, midia, FPS, *dimensoes(p.entrada))
    leg_bruta = ler_json(p.caminho("legenda", "legenda_gpu.json"))
    from . import linha as linha_tempo  # palavra cortada pela fala na linha do tempo sai da frase gravada na cena
    leg, trechos_cortados = linha_tempo.legenda_sem_cortes(p, leg_bruta)
    caixas = cabecas(p, midia)
    registro = {r["n"]: r for r in (ler_json(p.caminho("render", "render.json"), []) or [])}
    sobre = ler_json(p.caminho("direcao", "sobreposicoes.json"), []) or []
    if p.entrada.get("obra"):  # análise de pintura: o quadro sem seta, contorno, lista ou cartão genérico por cima (lote 2)
        sobre = mapa_obra.sem_motion_generico(sobre)
    from ..motion import sugestao  # vários estilos escolhidos: revezam por bloco do roteiro (só os que têm pacote)
    bloco = sugestao.por_bloco(cenas, (ler_json(p.caminho("roteiro.json")) or {}).get("texto") or "",
                               [s for s in (p.entrada.get("motion") or {}).get("estilos") or [] if _estilo_pacote(p, s)[0]]
                               [:3 if p.entrada.get("formato") != "9:16" else None])  # longo: até 3 (de preferência 1), decisão de 04/11

    W, H = dimensoes(p.entrada)  # 1920x1080 (vídeo longo) ou 1080x1920 (Shorts)
    from ..motion import pacotes
    pac = _estilo_pacote(p)[0]
    ed_cfg = pacotes.config_edicao(pac) if pac else None  # identidade de edição do estilo (docs/MOTION-PACOTES.md)
    cfg_bloco = {s: pacotes.config_edicao(s) for s in dict.fromkeys(bloco.values())}  # vários estilos: cada bloco com a edição dele
    cfg_bloco = {s: v for s, v in cfg_bloco.items() if v}
    if cfg_bloco and not ed_cfg:
        pac = next(iter(cfg_bloco))
        ed_cfg = cfg_bloco[pac]
    trs = pacotes.transicoes(ed_cfg, len(cenas))
    if cfg_bloco:  # o corte de entrada de cada cena segue o estilo do bloco dela
        por_estilo = {s: pacotes.transicoes(v, len(cenas)) for s, v in cfg_bloco.items()}
        trs = [por_estilo[bloco[c["n"]]][i] if bloco.get(c["n"]) in por_estilo else trs[i] for i, c in enumerate(cenas)]
    from ..motion import narrativa
    trs = narrativa.transicoes(trs, cenas, ed_cfg)  # clarão "luz" nas viradas
    # dentro de um bloco do Claude MOTOR MORPH as cenas são pedaços do mesmo vídeo contínuo: corte seco (sem transição nem clarão)
    trs = [None if i and midia[c["n"]].get("tipo") == "claude_motor_morph" and midia[c["n"]].get("arquivo") == midia[cenas[i - 1]["n"]].get("arquivo")
           else t for i, (t, c) in enumerate(zip(trs, cenas))]
    # mesma imagem em seguida com foco marcado (análise de pintura): a viagem da câmera já é a transição
    trs = [None if i and "foco" in c and midia[c["n"]].get("arquivo") == midia[cenas[i - 1]["n"]].get("arquivo") else t
           for i, (t, c) in enumerate(zip(trs, cenas))]
    passado = narrativa.passado(cenas)
    nivel_ed = p.entrada.get("edicao_intensidade") or "media"  # quanto do estilo vai na filmagem (cartão, moldura, cor)
    plano_ed = pacotes.intensidade_planos(cenas, {n: m["meio"] for n, m in midia.items()}, (ler_json(p.caminho("roteiro.json")) or {}).get("texto") or "", nivel_ed) if ed_cfg else {}
    fontes = fontes_do(p)
    leg0 = leg

    def leg_do(estilo_id, cfg, base=None):
        """A legenda segue o estilo, salvo o que o usuário escolheu na tela 25. Devolve (legenda, fonte)."""
        lg, fonte = leg0 if base is None else base, fontes["legenda"]
        if not (cfg and cfg.get("legenda")):
            return lg, fonte
        lc, le = p.entrada.get("legenda_cfg") or {}, cfg["legenda"]
        lg = {**lg, **{k: le[k] for k in ("estilo", "cor", "destaque", "caixa", "margem", "tamanho") if le.get(k) and not lc.get(k)}} if lg else lg
        if le.get("fonte") and not lc.get("estilo"):
            fonte = str(pacotes.pasta_edicao(estilo_id) / le["fonte"])
            lg = {**lg, "fonte_pacote": True} if lg else lg
        if lg and le.get("palavras_por_vez") and not lc.get("estilo") and not p.entrada.get("legenda_edicao"):
            from .legenda import grupos  # quantas palavras o estilo mostra de cada vez (Mímico mede no original)
            lg = {**lg, "grupos": grupos(lg["palavras"], max_pal=int(le["palavras_por_vez"]))}
        return lg, fonte
    leg, fontes["legenda"] = leg_do(pac, ed_cfg)
    legs = {s: leg_do(s, v) for s, v in cfg_bloco.items()}  # vários estilos: cada bloco com a legenda dele
    # a assinatura usa a legenda da produção + os cortes daquela cena: sem corte, a cena não muda (nem as dos outros projetos)
    leg_b = leg_do(pac, ed_cfg, leg_bruta)[0] if trechos_cortados else leg
    legs_b = {s: leg_do(s, v, leg_bruta) for s, v in cfg_bloco.items()} if trechos_cortados else legs
    pendentes, res = [], {}
    # coreografias de imagem (pedido de 11/11): a foto entra, pousa numa moldura e cresce; uma por cena de foto, variando
    from ..motion import coreografia
    falas = [c for c in cenas if c.get("tipo") != "preto"]
    meios_c = {k: v.get("meio") for k, v in midia.items()}
    coreos = coreografia.plano(falas, meios_c, p.pasta.name, p.entrada.get("formato") == "9:16", {o["cena"] for o in sobre}, acab.get("coreografias_so"),
                               (ler_json(p.caminho("render", "networking.json"), {}) or {}).get("fotos")) if acab.get("coreografias") else {}
    entradas = coreografia.entradas_dos_overlays(sobre, p.pasta.name, acab.get("animacoes_so")) if acab.get("coreografias") else []
    entrada_de = {id(o): coreografia.entrada_do_overlay(e["animacao"]) for o, e in zip(sobre, entradas)}
    if acab.get("coreografias"):  # o que foi sorteado para este vídeo (a tela mostra)
        gravar_json(p.caminho("render", "networking.json"), {
            "coreografias": {str(k): v["id"] for k, v in coreos.items()}, "overlays": [{"cena": o["cena"], **e} for o, e in zip(sobre, entradas)],
            "fotos": coreografia.decididas(falas, meios_c, coreos),  # o próximo render deste projeto mantém estas (plano(..., fixas))
            "variacoes": len({v["id"] for v in coreos.values()} | {(e["overlay"], e["animacao"]) for e in entradas})})
    cam_fim = None  # (arquivo, [zoom, cx, cy]) onde a câmera da cena anterior parou
    for i, c in enumerate(cenas):
        m = midia[c["n"]]
        f0, n = quadros_da_cena(c)
        co = coreos.get(c["n"]) if m.get("meio") == "foto" and m.get("tipo") != "claude_motor_morph" else None
        if co and co.get("fundo") == "anterior" and trs[i] in ("fusao", "deslize"):
            co = None  # a transição do estilo já traz a cena anterior
        # motion por cima da filmagem, em quadros relativos à cena (cena já em motion não recebe outro)
        sob = [{"q0": round(o["ini"] * FPS) - f0, "q1": min(n, round(o["fim"] * FPS) - f0), "motion": o["motion"],
                **({"entrada": entrada_de[id(o)]} if id(o) in entrada_de else {}), **({"titulo_video": True} if o.get("titulo_video") else {})}
               for o in sobre if o["cena"] == c["n"] and m["meio"] != "motion" and m.get("tipo") != "claude_motor_morph"]
        destino = p.caminho("render", f"cena{c['n']:03d}.mp4")
        cam, fig_job = None, None
        if "foco" in c and m.get("meio") == "foto" and m.get("arquivo"):  # câmera ao detalhe citado (motor_morph/nucleo/producao/camera_obra.py)
            from PIL import Image
            from . import camera_obra
            with Image.open(p.pasta / m["arquivo"]) as im:
                wi, hi = im.size
            de = cam_fim[1] if cam_fim and cam_fim[0] == m["arquivo"] else None
            if i in fig_seg:  # destaque contínuo: a câmera e a luz do trecho inteiro (várias cenas) vêm prontas e são fatiadas
                s = fig_seg[i]
                cam = s["cam"][s["q_seg"]:s["q_seg"] + n] + [s["cam"][-1]] * max(0, s["q_seg"] + n - len(s["cam"]))
                if s.get("regiao"):
                    fig_job = mapa_obra.para_render(p, s, s["luz"][s["q_seg"]:s["q_seg"] + n], FPS, seg_cam=s["cam"])
                    sob = []  # a figura acesa já aponta: seta ou contorno por cima brigariam com ela
                elif s.get("textos"):  # recorte ou quadro inteiro com data/citação: só o cartão, sem acender nada
                    fig_job = mapa_obra.para_render(p, s, [0.0] * n, FPS, seg_cam=s["cam"])
            else:
                cam = camera_obra.quadros(c.get("foco"), de, n, wi, hi, W, H, float(c.get("foco_s") or camera_obra.FOCO_S))
            if sob:  # motion por cima (seta, contorno): a câmera para quando ele entra, para o alvo não fugir
                camera_obra.segurar(cam, max(0, min(o["q0"] for o in sob)))
            if camera_obra.resolucao_curta(c.get("foco"), wi, W):
                p.aviso("OBRA_ZOOM_ALEM_DA_RESOLUCAO", f"cena {c['n'] + 1}: o zoom {c['foco'].get('zoom')} mostra menos de {W} px da "
                        f"imagem ({wi} px de largura); a imagem vai aparecer borrada. Use a obra em alta ou um zoom menor.")
        cam_fim = (m.get("arquivo"), cam[-1]) if cam else None
        html_cfg = (p.entrada.get("motion") or {}) if _usa_html(p) and (m["meio"] == "motion" or sob) else None
        trans = (trs[i], trs[i + 1] if i + 1 < len(cenas) else None)
        anterior = p.caminho("render", f"cena{cenas[i - 1]['n']:03d}.mp4") if i else None
        edicao_sig = (pacotes.assinatura(bloco.get(c["n"]) if bloco.get(c["n"]) in cfg_bloco else pac), trans, res[cenas[i - 1]["n"]]["base"] if trans[0] in ("fusao", "deslize") else None, c["n"] in passado, nivel_ed, sorted(plano_ed.get(c["n"], {}).items()), p.entrada.get("formato") != "9:16" and "filmagem-limpa-v2") if ed_cfg else None
        leg_c, fonte_c = legs.get(bloco.get(c["n"]), (leg, fontes["legenda"]))
        # duas camadas: a base (imagem, motion, moldura, transição) é cara; o acabamento (legenda, avatar, fade) é leve.
        # Mudou só o acabamento: a GPU lê a base pronta (cenaNNN.limpa.mp4) e refaz só ele.
        base = sha(repr(((m["arquivo"], m.get("inicio")) if m.get("tipo") == "claude_motor_morph" else m.get("arquivo"), carimbo_material(p, m.get("arquivo")), caixas.get(c["n"]), m.get("motion"), n, f0, est["chave"], sob, vis if m["meio"] == "motion" or sob else None, sorted(acab.items()), (sorted(html_cfg.items()), MOTOR_HTML_VERSAO, _assinatura_pacote(p)) if html_cfg else None, "v3-texto-cabe", (W, H), edicao_sig, bloco.get(c["n"]),
                         *([("coreografia-v2", co["id"], tuple(co["texto"]))] if co else []),  # v2: o texto sai antes de a foto crescer
                         *(["foto-deriva-v1"] if m.get("meio") == "foto" else []),  # a foto "parada" passou a derivar: regrava só as fotos
                         # a letra do texto lateral fica na base: trocar o idioma (Arial → letra CJK) refaz a base
                         *([("fonte", fontes["texto"])] if fontes["texto"] != FONTES["texto"] else []),
                         *([("camera-obra-v1", cam[0], cam[-1], len(cam), sha(repr(cam)))] if cam else []),
                         *([("figura-v1", sha(repr(fig_job)))] if fig_job else []))))
        leg_cb = legs_b.get(bloco.get(c["n"]), (leg_b,))[0]
        cortes_c = [t for t in trechos_cortados if t[0] < (f0 + n) / FPS and t[1] > f0 / FPS]
        assinatura = sha(repr((base, sha(repr(leg_cb)), fonte_c, sorted(av.items()) if usa_av(c["n"]) else None,
                               *([("cortes", cortes_c)] if cortes_c else []))))
        limpa = destino.with_suffix(".limpa.mp4")
        velho = registro.get(c["n"])
        res[c["n"]] = {"n": c["n"], "arquivo": str(destino.relative_to(p.pasta)), "quadros": n, "f0": f0,
                       "assinatura": assinatura, "base": base}
        if velho and velho.get("assinatura") == assinatura and destino.exists():
            continue
        if velho and velho.get("base") == base and limpa.exists():
            pendentes.append({"n": c["n"], "meio": "acabamento", "limpa": str(limpa), "quadros": n, "f0": f0, "destino": str(destino),
                              "avatar": usa_av(c["n"]), "estilo": bloco.get(c["n"])})
            continue
        pendentes.append({"n": c["n"], "meio": m["meio"], "arquivo": str(p.pasta / m["arquivo"]) if m.get("arquivo") else None,
                          "motion": m.get("motion"), "quadros": n, "f0": f0, "destino": str(destino), "sobre": sob, "avatar": usa_av(c["n"]),
                          "trans_in": trans[0], "trans_out": trans[1], "anterior_fim": f"{anterior}.fim.npy" if anterior else None,
                          "passado": c["n"] in passado, "estilo": bloco.get(c["n"]), "limpa": str(limpa), "caixa": caixas.get(c["n"]),
                          "coreografia": coreografia_conferida(p, c["n"], co, n, W, H) if co and not cam else None,
                          **({"camera": cam, "img_tam": [wi, hi]} if cam else {}), **({"figura": fig_job} if fig_job else {}),
                          "guardar_fim": i + 1 < len(cenas) and (coreos.get(cenas[i + 1]["n"]) or {}).get("fundo") == "anterior",
                          **plano_ed.get(c["n"], {}),
                          # bloco do Claude MOTOR MORPH: já vem no estilo (sem câmera, moldura nem cor por cima), do ponto do bloco
                          **({"inicio": m.get("inicio", 0.0), "html": "claude_motor_morph"} if m.get("tipo") == "claude_motor_morph" else {})})

    if pendentes and _usa_html(p):  # cenas reais da biblioteca: viram vídeo (cena inteira) ou PNG transparente (sobre a filmagem)
        for estilo_bloco in dict.fromkeys(c["estilo"] for c in pendentes):
            _cenas_html(p, [c for c in pendentes if c["estilo"] == estilo_bloco], estilo_bloco)
        for c in pendentes:
            if c.get("reserva_html"):  # ficou o desenho nativo: a retomada não a toma por pronta e tenta o estilo de novo
                res[c["n"]].update(assinatura=res[c["n"]]["assinatura"] + "-reserva", base=res[c["n"]]["base"] + "-reserva")

    falhas, erro_geral = {}, None

    if pendentes:
        trabalho = p.caminho("render", "trabalho_gpu.json")
        longo = p.entrada.get("formato") != "9:16"

        def suave(ed):
            """Vídeo longo (decisão de 04/11): a filmagem real fica limpa. Sem pixelar, posterizar, retícula, traço nem
            linhas de monitor, grão até 0,03 e movimento em 30 qps; o estilo vai no motion por cima, na moldura, na transição e na legenda."""
            if not (ed and longo):
                return ed
            cor = {k: v for k, v in (ed.get("cor") or {}).items() if k not in ("pixelar", "posterizar", "pontilhado", "contorno", "linhas")}
            cor["grao"] = min(float(cor.get("grao") or 0), 0.03)
            cor["aberracao"] = min(float(cor.get("aberracao") or 0), 1.0)
            mov = {k: v for k, v in (ed.get("movimento") or {}).items() if k != "quadros_por_s"}
            return {**ed, "cor": cor, "movimento": mov}
        n_acab = sum(c["meio"] == "acabamento" for c in pendentes)
        if n_acab:
            log(f"  {n_acab} cena(s) só com o acabamento novo (legenda/avatar/fade sobre a base pronta)")
        if registro and not any((registro.get(n) or {}).get("base") == r["base"] for n, r in res.items()):
            log("  nenhuma cena bate com o render anterior: todas serão regravadas")
        real = any(c["meio"] not in ("motion", "acabamento") and not c.get("html") for c in pendentes)
        usados = {c["estilo"] for c in pendentes}
        job = {"seguir": True, "edicoes": {s: suave(pacotes.edicao(s, W, H, real)) for s in cfg_bloco if s in usados},
                               "legendas": {s: {"legenda": legs[s][0], "fonte": legs[s][1]} for s in legs if s in usados},"ffmpeg": ffmpeg_exe(), "grade": est["grade"], "paleta": est["paleta"],
                               "fontes": fontes, "idioma": do_projeto(p), "legenda": leg, "cenas": pendentes, "mbps": 16, "motion_visual": vis, "largura": W, "altura": H,
                               "edicao": suave(pacotes.edicao(pac, W, H, real)) if ed_cfg else None,
                               "acabamento": acab, "total_quadros": sum(quadros_da_cena(c)[1] for c in cenas),
                               "avatar": {**av, "arquivo": str(av_arq)} if av_arq and av.get("ligado") else None}
        # disco antes de gravar (auditoria 11/12: o disco enchia no meio, depois de horas de produção, com erro sem causa)
        precisa = sum(c["quadros"] * (GB_MIN_ACABAMENTO if c["meio"] == "acabamento" else GB_MIN_CENA) for c in pendentes) / FPS / 60
        livre = livre_gb(p.pasta, pendentes)
        if livre < precisa:
            raise RuntimeError(f"espaço em disco: o render precisa de ~{precisa:.1f} GB livres e há {livre:.1f} GB em {p.pasta.anchor}, "
                               "contando as cenas antigas que ele regrava. "
                               "Libere espaço (Ajustes › Projetos e pastas › Limpar render, nos vídeos prontos) e use Retomar, em "
                               "Fila e pendências.")
        for c in pendentes:  # o arquivo antigo sai antes: o que existir no fim foi gravado agora
            Path(c["destino"]).unlink(missing_ok=True)
        falhas, erro_geral = _gravar_cenas(p, trabalho, job, pendentes)

    refeitas, ruins = {c["n"] for c in pendentes}, {}
    for c in cenas:  # confere as refeitas; a reaproveitada foi conferida quando nasceu (e a montagem confere o vídeo final)
        if c["n"] not in refeitas:
            continue
        r = res[c["n"]]
        if not (p.pasta / r["arquivo"]).exists():
            ruins[c["n"]] = falhas.get(c["n"]) or str(erro_geral or "a cena não foi gravada")
            continue
        info = conferencia_video.medir(p.pasta / r["arquivo"], r["quadros"], p.aviso)
        if not (info["ok"] and info["quadros"] == r["quadros"] and (info["largura"], info["altura"]) == (W, H)):
            ruins[c["n"]] = f"esperado {r['quadros']} quadros {W}x{H}, saiu {info['quadros']} quadros {info['largura']}x{info['altura']}"
    lista = [res[c["n"]] for c in cenas if c["n"] not in ruins]
    gravar_json(p.caminho("render", "render.json"), lista)  # as boas ficam guardadas mesmo com falha (auditoria 11/12)
    falhas_arq = p.caminho("render", "falhas.json")  # as cenas que falharam por elas mesmas na rodada anterior
    proprias = sorted(n for n, e in ruins.items() if n in falhas or str(e).startswith("esperado "))
    lote = len(proprias) == len(pendentes) > 2  # todas falharam juntas: o erro é do lote, não da mídia
    de_novo = [] if lote else [n + 1 for n in proprias if n in set(ler_json(falhas_arq, None) or [])]
    if ruins:
        if proprias and not lote:  # a rodada que caiu inteira não apaga a lembrança da cena que já tinha falhado
            gravar_json(falhas_arq, proprias)
        raise RuntimeError(_erro_do_render(ruins, proprias, len(lista), lote, de_novo, erro_geral))
    falhas_arq.unlink(missing_ok=True)
    plano = ler_json(p.caminho("direcao", "plano_ritmo.json"))
    if plano:  # cobertura efetiva: conta o meio que a cena realmente virou depois da mídia
        plano["efetivo"] = cobertura(cenas, sobre, plano["duracao"], {n: m["meio"] for n, m in midia.items()})
        gravar_json(p.caminho("direcao", "plano_ritmo.json"), plano)
        log(f"  motion: meta {plano['meta']}% · planejado {plano['planejado']}% · efetivo {plano['efetivo']}%")
    log(f"  {len(refeitas)} cena(s) refeita(s) conferida(s); {len(lista) - len(refeitas)} reaproveitada(s)")
    return sha(repr([r["assinatura"] for r in lista]))
