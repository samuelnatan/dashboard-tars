# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Vídeo 100% animado: o vídeo longo inteiro desenhado por um motor de animação por código (pedido de 09/12/2026).

Cada motor é uma pasta em motores/<id>/ (motor.json, motor/, pagina/, guia/). Com o roteiro, a voz e o tempo de cada
palavra prontos, a etapa:
  1. monta o projeto do motor em <projeto>/animado/ (a narração no formato dele, o guia para a IA);
  2. a IA de "Motion por código" escreve as cenas, um trecho da narração por vez (scenes/c01.js, c02.js...);
  3. o programa confere cada trecho na página do motor (erros, falas não achadas, enquadramento) e devolve à IA o que
     precisa de conserto; depois tira um quadro de cada plano e a IA olha o que fez (texto por cima de texto, palavra em
     outra língua, personagem cortado);
  4. o navegador desenha e codifica o vídeo na placa (motor_html/animado.mjs), o som entra por cima e sai
     saida/video_final.mp4.
Nada aqui dá o vídeo como pronto sem o arquivo conferido.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import time
from pathlib import Path

from .. import llm
from ..motion.motor_html import _falha, chrome, node
from ..util import FPS, PROGRAMA, TravaGPU, gravar_json, info_video, ler_json, log, rodar_gpu, run_ffmpeg, sha, sha_arquivo

MOTORES = PROGRAMA / "motores"
PONTE = PROGRAMA / "motor_html" / "animado.mjs"
CAPITULO_S = 70      # a IA escreve um trecho da narração por vez (cerca de 25 a 30 planos)
SOBRA_S = 1.2        # o vídeo segura o último plano depois da última palavra
CONSERTOS = 2        # voltas de conserto por trecho
QUADROS_MAX = 30     # quadros que a IA olha por trecho (um por plano)
ETAPA_IA = "direcao.animado"
FERRAMENTAS = ["Read", "Write", "Edit", "Glob", "Grep"]  # a IA olha os quadros e escreve as cenas: só quem grava arquivos

ESQUEMA = {"type": "object", "required": ["resumo", "planos"], "properties": {
    "resumo": {"type": "string"}, "planos": {"type": "integer"},
    "pendencias": {"type": "array", "items": {"type": "string"}, "description": "what you could not solve"}}}
SISTEMA = ("You build videos in code inside a video studio, following the style's guides exactly. You work unattended in the "
           "project folder, write only the file you are asked for, and answer only with the requested JSON.")

# sons que o motor pede (nomes dele) → sons que o MOTOR MORPH sintetiza na placa (gpu/sons_gpu.py)
SONS = {"whoosh": "whoosh", "swish": "sopro", "wind": "sopro", "pop": "pop", "blip": "pop2", "click": "tique", "tick": "tique",
        "snap": "estalo", "step": "passada", "door": "baque", "thud": "baque", "knock": "baque", "impact": "impacto",
        "hit": "impacto", "boom": "estrondo", "thunder": "trovao", "phone": "sino", "bell": "sino", "ding": "sino",
        "paper": "papel", "type": "digitar", "key": "digitar", "riser": "subida", "static": "estatica", "buzz": "zumbido",
        "hum": "zumbido"}


def estilos() -> list[dict]:
    """Os motores de vídeo animado que esta versão traz (um por pasta com motor.json)."""
    return [{**ler_json(f), "id": f.parent.name} for f in sorted(MOTORES.glob("*/motor.json"))]


def existe(mid) -> bool:
    return bool(mid) and any(e["id"] == mid for e in estilos())  # só o nome de uma pasta de motores/, nunca um caminho


def instalado() -> bool:
    """O instalador põe o motor do navegador em motor_html/node_modules; sem ele a página do motor não abre."""
    return (PROGRAMA / "motor_html" / "node_modules" / "puppeteer-core").is_dir()


def versao(mid) -> str:
    """Entra no hash da etapa: trocar o motor ou atualizar a ficha dele refaz o vídeo."""
    f = MOTORES / str(mid) / "motor.json"
    return sha_arquivo(f) if f.is_file() else ""


def _ponte(proj: Path, *args: str, timeout: int = 900) -> dict:
    """Uma ação na página do motor (motor_html/animado.mjs). O navegador desenha na placa: uma tarefa pesada por vez."""
    with TravaGPU(f"Vídeo animado: {args[0]} de {proj.parent.name}"):
        pr = subprocess.Popen([node(), str(PONTE), str(proj), *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                              text=True, encoding="utf-8", errors="replace")
        try:
            out, err = pr.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:  # o navegador é filho do node: sem isto ele ficaria aberto, usando a placa
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(pr.pid)], capture_output=True)
            pr.communicate()
            raise RuntimeError(f"página do motor ({args[0]}): não respondeu em {timeout} s")
    try:
        d = json.loads((out.strip().splitlines() or [""])[-1])
    except ValueError:
        d = None
    if not isinstance(d, dict) or not d or (pr.returncode and not d.get("falhou")):  # node caiu sem resposta: nunca é sucesso
        d = {"falhou": _falha(err or out) or f"o node saiu com o código {pr.returncode}"}  # diz o pacote que falta e o conserto
    if d.get("falhou"):
        raise RuntimeError(f"página do motor ({args[0]}): {d['falhou']}")
    return d


def preparar(p, mid: str) -> Path:
    motor = MOTORES / mid
    proj = p.caminho("animado", "project.json").parent
    for d in ("scenes", "audio", "out", ".suite"):
        (proj / d).mkdir(exist_ok=True)
    if not (proj / "models.js").exists():  # peças próprias do projeto (o motor traz o modelo)
        shutil.copy2(motor / "motor" / "models.js", proj / "models.js")
    shutil.copytree(motor / "guia", proj / "guia", dirs_exist_ok=True)  # a IA só abre o que está na pasta do projeto
    gravar_json(proj / ".suite" / "local.json", {"chrome": chrome(), "motor": str(motor / "motor"), "pagina": str(motor / "pagina")})
    return proj


def narracao(p, proj: Path) -> tuple[float, list[dict]]:
    """Os tempos do MOTOR MORPH no formato do motor. Devolve o fim do vídeo e as frases ({s, e, text, words})."""
    tempos = ler_json(p.caminho("tempos", "tempos.json"))
    pal = tempos["palavras"]
    linhas = [{"s": round(f["ini"], 3), "e": round(f["fim"], 3), "text": f["texto"],
               "words": [{"w": w["t"], "s": round(w["ini"], 3), "e": round(max(w["fim"], w["ini"] + 0.04), 3)}
                         # travessão ou reticências soltos não são palavra: o motor não acharia a fala que passa por eles
                         for w in pal[f["i0"]:f["i1"] + 1] if re.search(r"\w", w["t"])]}
              for f in tempos["frases"]]
    gravar_json(proj / "audio" / "timeline.json", linhas)
    (proj / "audio" / "script_timed.txt").write_text("".join(f"{x['s']:7.2f}  {x['text']}\n" for x in linhas), encoding="utf-8")
    fim = round(max(float(tempos.get("duracao") or 0), linhas[-1]["e"]) + SOBRA_S, 2)
    pj = ler_json(proj / "project.json", {}) or {}
    from ..idioma_tela import codigo  # 'pt', 'en'...: o motor usa para escrever os números do jeito do idioma
    pj.update({"title": p.entrada.get("titulo", ""), "language": codigo(p.entrada, p.pasta), "end": fim,
               "timeline": "audio/timeline.json", "scenes": pj.get("scenes") or [], "images": pj.get("images") or {},
               "settings": pj.get("settings") or {"format": "landscape", "look": "story"}})
    gravar_json(proj / "project.json", pj)
    return fim, linhas


def capitulos(linhas: list[dict], teto: float = CAPITULO_S) -> list[list[dict]]:
    """Frases seguidas agrupadas em trechos de até `teto` segundos (uma frase nunca é partida)."""
    out, atual = [], []
    for f in linhas:
        if atual and f["e"] - atual[0]["s"] > teto:
            out.append(atual)
            atual = []
        atual.append(f)
    return out + ([atual] if atual else [])


def pedido(arq: str, n: int, total: int, cap: list[dict], fim: float, idioma: str) -> str:
    ini, ate = cap[0]["s"], cap[-1]["e"]
    falas = "".join(f"{x['s']:7.2f}  {x['text']}\n" for x in cap)
    planos = max(4, round((ate - ini) / 2.3))
    antes = ("Earlier parts are already written (scenes/c01.js ... before this one): read them first and keep the same cast, "
             "outfits, places and running gags.\n" if n > 1 else "")
    return f"""ABOUT THIS VIDEO: a 16:9 (1920x1080) story video in the "stick story" style: black-silhouette stick people with
white eye and mouth shapes and coloured clothes act the narration in flat-vector illustrated sets, with hand close-ups,
phone and computer screens, maps, charts and on-screen labels. The whole video is code: scene files that call the engine.
The narration is already recorded and timed; its language is {idioma}. Every on-screen text you write (labels, pills,
screens, signs) must be in the narration's language.

YOUR TASK: write ONE scene file, scenes/{arq}.js, that pictures part {n} of {total} of the narration, from {ini:.2f} s to
{ate:.2f} s (the video ends at {fim:.2f} s). These are the sentences of this part, with the second each one starts:

{falas}
{antes}STEPS
1. Read guia/engine_api.md (the engine's API), guia/catalog.md (every place, prop, pose, gesture, face, effect and
   graphic that exists: use only names from it), guia/storyboard.md, guia/motion.md, guia/style.md and guia/PITFALLS.md.
   audio/script_timed.txt has the whole narration (read it for the story); audio/timeline.json has every word's time.
2. Plan the pictures: about one picture per clause (about {planos} shots for this part, a new shot every 1.5-3 s; nothing
   static for more than ~5 s unless the camera moves or a graphic grows).
3. Write scenes/{arq}.js. It starts with:  import {{ shot }} from '../engine.js';   (add other names you use from
   '../engine.js'; helpers of your own go in this same file). One shot({{ say: '...', build(S) {{ ... }} }}) per picture, in
   narration order, each one with a title comment  // ---- 3: what the picture shows ----

HARD RULES (the studio checks the file after you finish and sends back what fails)
- say = the first 2-4 words of the clause, copied exactly from the sentences above, in order. If the same words were
  already spoken earlier in the video, use t0 (seconds) instead of say. Never invent words that are not in the narration.
  t0 only with a time you READ in audio/timeline.json (the word's start); never estimate or round a time. Without a
  time read there, use say, also for a second picture inside the same clause (say = the words where it starts).
- S.info('diagram'): x, y and s are PIXELS of the 1920x1080 frame (s from 150 to 400, never 1 to 3). A diagram draws
  outlines only and has NO text: the caption goes in another piece (S.pill / S.label), or choose another graphic.
- Never write times by hand for actions: use S.at('word') (the time that word is spoken) and S.t0; a gesture lands 2-5
  frames before its word (S.at('word') - 3 / 24), a face changes ON the word.
- Every shot is a dressed place (S.place(...) plus props) or a full-frame graphic (S.info / S.hand): never an empty
  background. Neighbouring shots differ in place, framing or subject. A new place opens on a wide shot with S.label.
- People start seated or lying (S.char(id, {{ sit: ... }})) unless the clause is about walking or standing. Carrying,
  dragging and hugging only with the engine's own actions (a.carry / a.drag / a.hug).
- Only dialogue moves a mouth (a.say / a.talk); the narrator never does.
- Every number that is spoken appears on screen in the same shot, on the word (pill, counter or a number graphic).
- Hard cuts by default; trans only 'dissolve' (time or place jump), 'flash' (impact), 'whiteout' (reset), 'black' (end
  of an act). Camera: only the kinds in the catalog; close-ups and inserts stay still; never shake or roll.
- Faces stay readable: no pill, label or HUD over a face; one element per corner; text stays at least 1.5 s.
- Sets and props come with built-in English texts (shop names, the bank, a billboard, a phone's 'calling...', the date
  on a phone's lock screen, a calendar's weekday letters). No word in another language than the narration's may stay on
  screen: whenever a set or prop shows text, pass your own text through its options (catalog.md: names {{ ... }},
  billboard, name, sub, statusText, labels; phone lock / notify: date, time; calendar: weekdays = 7 letters, Monday
  first) or turn that text off.
- Sound: S.sfx(type, time) on visible events only, about one every 3 s. The studio has these types and no others:
  {", ".join(SONS)}. (There is no sound_design.md: this list replaces it.)
- Forbidden: S.stamp and any red stamp / verdict plaque, real brand names, real people's names, Math.random, Date,
  timers, network, any file other than scenes/{arq}.js.
The tools the guides mention (check_preview, check_layout, render_frames, list_shots) belong to the studio: it runs them
after you finish. Do not try to render, export or touch the audio.

Finish with the JSON: resumo (one line on what you pictured), planos (how many shots you wrote) and pendencias: only
what the viewer would see wrong or missing compared with the narration (a place or prop the catalog does not have, an
action you could not show), one short line each, written in {idioma}. Not what you could not test: the studio tests it."""


def pedido_conserto(arq: str, problemas: list[str]) -> str:
    return (f"The studio loaded scenes/{arq}.js in the engine and found the problems below. Fix ONLY these, editing "
            f"scenes/{arq}.js (do not rewrite what works, do not touch other files). The API is guia/engine_api.md; every "
            f"valid name is in guia/catalog.md; guia/PITFALLS.md explains the usual causes.\n\n- "
            + "\n- ".join(problemas[:40])
            + "\n\nMeaning: 'say miss' = the words of say are not in the narration after the previous shot (copy the first "
              "words of the clause exactly, or use t0); 'cue miss' = S.at('word') asks for a word that is not spoken near "
              "that shot; 'unknown ...' = a name that is not in the catalog; an error with file:line = the code throws "
              "there; offscreen / cropped / covered / through / floating / dark / empty = the framing check of that "
              "instant.\nAnswer with the JSON: resumo = what you fixed; planos = how many shots the file has now; "
              "pendencias = what is still wrong.")


def pedido_olhar(arq: str, vistos: list[tuple[dict, float, str]], cap: list[dict], idioma: str) -> str:
    lista = "\n".join(f"- {img}  = shot {x.get('n')} at {tq:.1f} s (scenes/{arq}.js:{x.get('linha')})" for x, tq, img in vistos)
    fala = "\n".join(f"{l['s']:.1f}-{l['e']:.1f} s: {l['text']}" for l in cap)
    return (f"You wrote scenes/{arq}.js without seeing it. The studio rendered one frame of each shot, exactly as the video "
            f"shows it. Open EVERY image below with the Read tool and look at it as a viewer would:\n\n{lista}\n\n"
            f"The narration of this part:\n{fala}\n\n"
            f"Then fix in scenes/{arq}.js ONLY what is visibly wrong in a frame:\n"
            "- text over other text, text cut by the edge of the picture or by the black bars, text or a graphic over a face;\n"
            f"- any word on screen that is not in {idioma} (sets and props bring English shop names, signs and phone texts: "
            "pass your own text through the options in guia/catalog.md or turn that text off);\n"
            "- a character cut by the frame, hidden behind a prop, floating, or far too small to read; an empty or dark picture;\n"
            "- a picture that does not show what the narration says at that moment.\n"
            "The black bars at the top and bottom are the style's letterbox: they are correct. Do not restyle or rewrite a "
            "shot that reads well; if every frame is fine, change nothing. Do not touch other files.\n"
            "The studio does NOT draw the frames again after your fix and you cannot draw them: fix with care, and do not "
            "list as a pendencia that you could not look at the frames again.\n"
            "Answer with the JSON: resumo = what you changed (or 'nothing'); planos = how many shots the file has; pendencias "
            f"= what is still visibly wrong and you could not fix, one short line each, written in {idioma}.")


def olhar(p, proj: Path, mid: str, arq: str, cap: list[dict], idioma: str, modelo) -> dict | None:
    """A IA olha um quadro de cada plano do trecho que escreveu e conserta o que só se vê na imagem. None = nada a olhar."""
    meu = f"scenes/{arq}.js"
    pl = [x for x in _ponte(proj, "info").get("planos") or [] if x.get("arquivo") == meu]
    if len(pl) > QUADROS_MAX:  # trecho com planos demais: uma amostra espalhada por ele
        pl = [pl[round(k * (len(pl) - 1) / (QUADROS_MAX - 1))] for k in range(QUADROS_MAX)]
    ts = [round(x["t0"] + min((x["t1"] - x["t0"]) / 2, 2.0), 2) for x in pl]  # letreiro e título já na tela
    if not ts:
        return None
    qs = _ponte(proj, "quadros", ",".join(f"{x:.2f}" for x in ts), "0.4").get("quadros") or []
    vistos = [(x, tq, q["arquivo"]) for x, tq, q in zip(pl, ts, qs) if q.get("arquivo")]
    if not vistos:
        return None
    return _perguntar(p, proj, mid, arq, pedido_olhar(arq, vistos, cap, idioma), modelo, 1500)


def problemas_do(proj: Path, arq: str, ini: float, ate: float, herdados=frozenset()) -> tuple[list[str], list[str]]:
    """(graves, leves) do trecho: grave = a cena não carrega ou um plano dá erro ao desenhar (o vídeo não grava assim).
    `herdados` = avisos sem nome de arquivo que os trechos anteriores deixaram (não são deste)."""
    c = _ponte(proj, "conferir", f"{max(0.0, ini - 5):.2f}", f"{ate + 2:.2f}")
    meu = f"scenes/{arq}.js"
    avisos = c.get("avisos") or []
    # fala não achada: o plano entra 2 s depois do anterior em vez de na fala, e o vídeo sai fora de sincronia
    fora = [a for a in avisos if a.startswith("warn") and "say miss" in a and meu in a]
    graves = fora + [a for a in avisos if a.startswith("error") and (meu in a or "scenes/" not in a)]
    graves += [f"{e.get('arquivo')}:{e.get('linha')} (shot {e.get('plano')}, {e.get('t')} s): {e.get('erro')}"
               for e in (c.get("varredura") or {}).get("erros") or [] if e.get("arquivo") in (meu, None)]
    leves = [a for a in avisos if a.startswith("warn") and a not in fora and (meu in a or "(scenes/" not in a) and a not in herdados]
    if not graves:
        q = _ponte(proj, "enquadramento", f"{ini:.2f}", f"{ate:.2f}").get("enquadramento") or []
        vistos = set()
        for x in q:  # o mesmo defeito aparece em vários instantes do plano: uma linha por defeito e por plano
            onde = re.search(r"\(([^()]*:\d+)\)\s*$", str(x.get("detail") or ""))
            k = (x.get("type"), x.get("what"), x.get("other"), onde.group(1) if onde else None)
            if k not in vistos:
                vistos.add(k)
                leves.append(f"{x.get('t')} s: {x.get('type')} {x.get('what') or ''} {x.get('detail') or ''}".strip())
    return graves, leves


def _intocaveis(proj: Path, arq: str) -> dict:
    """O que a IA não pode mexer enquanto escreve o trecho `arq`: tudo do projeto menos a cena dela."""
    arqs = [proj / "project.json", proj / "models.js", proj / "audio" / "timeline.json",
            *(f for f in sorted((proj / "scenes").glob("*.js")) if f.stem != arq)]
    return {f: f.read_bytes() for f in arqs if f.is_file()}


def _assinatura(pasta: Path) -> str:
    return sha("".join(f"{f.relative_to(pasta)}:{f.stat().st_size}:{f.stat().st_mtime_ns}|" for f in sorted(pasta.rglob("*")) if f.is_file()))


def _perguntar(p, proj: Path, mid: str, arq: str, texto: str, modelo, timeout: int) -> dict:
    """A IA escreve com Write/Edit, sem cerca de pasta: o que ela mexer fora da cena pedida volta ao que era."""
    antes, motor = _intocaveis(proj, arq), _assinatura(MOTORES / mid)
    r = llm.perguntar(texto, ESQUEMA, sistema=SISTEMA, modelo=modelo, ferramentas=FERRAMENTAS,
                      pasta=proj, projeto=p, etapa=ETAPA_IA, timeout=timeout, tentativas=2)
    for f, dado in antes.items():
        if not f.is_file() or f.read_bytes() != dado:
            f.write_bytes(dado)
            log(f"  a IA mexeu em {f.relative_to(proj).as_posix()}, fora do pedido: desfeito")
    if _assinatura(MOTORES / mid) != motor:
        raise RuntimeError(f"a IA alterou os arquivos do motor (motores/{mid}), o que vale para todos os vídeos: produção parada. "
                           "Restaure a pasta do motor (reinstale ou atualize o MOTOR MORPH) antes de continuar.")
    return r


def _consertar(p, proj: Path, mid: str, arq: str, cap: list[dict], herdados, modelo, r: dict, n: int) -> tuple[list, list, dict]:
    """Confere o trecho na página do motor e devolve à IA o que falhou, até CONSERTOS voltas."""
    graves, leves = problemas_do(proj, arq, cap[0]["s"], cap[-1]["e"], herdados)
    for volta in range(CONSERTOS):
        if not graves and (volta or not leves):  # os leves ganham uma volta só
            break
        log(f"  trecho {n}: {len(graves)} erro(s) e {len(leves)} ajuste(s) devolvidos à IA (volta {volta + 1})")
        r = _perguntar(p, proj, mid, arq, pedido_conserto(arq, graves + leves), modelo, 1500)
        graves, leves = problemas_do(proj, arq, cap[0]["s"], cap[-1]["e"], herdados)
    return graves, leves, r


def escrever(p, proj: Path, linhas: list[dict], fim: float, mid: str) -> int:
    """A IA escreve as cenas, um trecho por vez; o que já foi escrito para esta narração é reaproveitado."""
    caps = capitulos(linhas)
    idioma = p.entrada.get("idioma") or "Português (Brasil)"
    feito =ler_json(proj / ".suite" / "escrito.json", {}) or {}
    modelo = llm.modelo_da_area(ETAPA_IA, p, llm.precisa_de(FERRAMENTAS, None))  # 11/12: o motion aceita IA que não grava
    total_planos, herdados = 0, set()
    for n, cap in enumerate(caps, 1):
        arq = f"c{n:02d}"
        cena = proj / "scenes" / f"{arq}.js"
        texto = pedido(arq, n, len(caps), cap, fim, idioma)
        marca = sha(texto + versao(mid))
        pj = ler_json(proj / "project.json")
        pj["scenes"] = [f"c{k:02d}" for k in range(1, n + 1)]  # a página carrega só até o trecho que está sendo feito
        gravar_json(proj / "project.json", pj)
        if (feito.get(arq) or {}).get("marca") == marca and cena.is_file():
            total_planos += feito[arq].get("planos") or 0
            log(f"  trecho {n}/{len(caps)}: cenas já escritas para esta narração, reaproveitadas")
            continue
        t0 = time.time()
        cena.unlink(missing_ok=True)  # cena de outra narração (ou que ficou com erro): não pode passar por nova
        log(f"  trecho {n}/{len(caps)} ({cap[0]['s']:.0f}-{cap[-1]['e']:.0f} s): a IA escreve as cenas")
        r = _perguntar(p, proj, mid, arq, texto, modelo, 2400)
        if not cena.is_file() or "shot(" not in cena.read_text(encoding="utf-8", errors="ignore"):
            raise RuntimeError(f"a IA terminou o trecho {n} sem gravar as cenas (scenes/{arq}.js)")
        graves, leves, r = _consertar(p, proj, mid, arq, cap, herdados, modelo, r, n)
        if not graves:  # a cena roda: agora a IA olha os quadros (até aqui ela escreveu sem ver)
            boa = cena.read_bytes()
            try:
                v = olhar(p, proj, mid, arq, cap, idioma, modelo)
            except llm.ErroLLM as e:
                v = None
                p.aviso("ANIMADO_AJUSTES", f"trecho {n}: a IA não conseguiu olhar os quadros ({str(e)[:140]}); o trecho seguiu sem essa conferência")
            if v is not None:
                mudou = not cena.is_file() or cena.read_bytes() != boa
                log(f"  trecho {n}: a IA olhou os quadros e {'ajustou as cenas' if mudou else 'não mudou nada'}")
                g2, l2, r2 = _consertar(p, proj, mid, arq, cap, herdados, modelo, v, n) if mudou and cena.is_file() else ([] if not mudou else ["a cena sumiu"], leves, v)
                if g2:  # o ajuste pelos quadros estragou a cena: vale a que já rodava
                    cena.write_bytes(boa)
                    log(f"  trecho {n}: o ajuste pelos quadros deu erro; fica a versão anterior")
                else:
                    leves, r = l2, {**r2, "planos": r2.get("planos") or r.get("planos"), "pendencias": v.get("pendencias") or []}
        herdados |= set(leves)
        if graves:
            raise RuntimeError(f"as cenas do trecho {n} continuam com erro depois de {CONSERTOS} consertos: " + " | ".join(graves[:3]))
        if leves:
            p.aviso("ANIMADO_AJUSTES", f"trecho {n}: {len(leves)} ponto(s) de fala ou enquadramento ficaram sem conserto ({leves[0][:140]})")
        for x in r.get("pendencias") or []:
            p.aviso("ANIMADO_PENDENTE", f"trecho {n}: {str(x)[:260]}")
        feito[arq] = {"marca": marca, "planos": r.get("planos") or 0, "minutos": round((time.time() - t0) / 60, 1)}
        gravar_json(proj / ".suite" / "escrito.json", feito)
        total_planos += feito[arq]["planos"]
    # o vídeo inteiro, com a duração final de cada plano, antes de gastar a gravação: nenhum quadro pode dar erro
    c = _ponte(proj, "conferir", timeout=3600)
    erros = [a for a in c.get("avisos") or [] if a.startswith("error")]
    erros += [f"{e.get('arquivo')}:{e.get('linha')} ({e.get('t')} s): {e.get('erro')}" for e in (c.get("varredura") or {}).get("erros") or []]
    if erros:
        raise RuntimeError("as cenas dão erro com o vídeo inteiro montado: " + " | ".join(erros[:3]))
    return total_planos


def efeitos_de(ev: dict) -> list[dict]:
    """Os sons que as cenas pedem, com os nomes do banco do MOTOR MORPH (o que não tem par fica de fora)."""
    lista = []
    for e in ev.get("sfx") or []:
        tipo = str(e.get("type") or "").lower()
        nome = SONS.get(tipo) or next((v for k, v in SONS.items() if k in tipo), None)
        if nome:
            lista.append({"t": round(float(e["t"]), 3), "som": nome, "ganho_db": -10.0})
    return lista


def som(p, proj: Path) -> tuple[Path, Path | None]:
    """A narração com a música de fundo do projeto (a mesma escolha do vídeo longo) e os efeitos sonoros das cenas,
    mixados na placa. O que não entrar vira aviso: o vídeo sai com a voz, nunca se perde por causa do som."""
    from .montagem import escolher_musica, passo_mixar
    voz = audio = p.caminho("audio", "narracao.wav")
    passos, musica = [], None
    try:
        musica = escolher_musica(p)
        if musica:
            mus_wav = proj / "audio" / "musica.wav"
            run_ffmpeg(["-i", str(musica), "-vn", "-c:a", "pcm_s16le", str(mus_wav)])  # só decodifica
            com_musica = proj / "audio" / "mix_musica.wav"
            passos.append(passo_mixar(p, audio, mus_wav, com_musica))
            audio = com_musica
        ev = _ponte(proj, "eventos").get("eventos") or {}
        gravar_json(proj / "audio" / "events.json", ev)
        lista = efeitos_de(ev)
        if lista:
            gravar_json(proj / "audio" / "efeitos.json", lista)
            mix = proj / "audio" / "mix.wav"
            passos.append(["efeitos", str(audio), str(proj / "audio" / "efeitos.json"), str(mix)])
            audio = mix
        if passos:
            gravar_json(proj / "audio" / "passos_audio.json", passos)
            rodar_gpu("audio_gpu.py", "lote", proj / "audio" / "passos_audio.json")
            log(f"  som: {'música de fundo, ' if musica else ''}{len(lista)} efeito(s), mixados na placa")
    except Exception as e:  # noqa: BLE001
        p.aviso("ANIMADO_SEM_SOM", f"a música e os efeitos não entraram ({str(e)[:160]}); o vídeo saiu só com a narração")
        return voz, None
    return (audio, musica) if audio.is_file() else (voz, None)


def gravar(p, proj: Path) -> Path:
    bruto = proj / "out" / "video.h264"
    bruto.unlink(missing_ok=True)
    t0 = time.time()
    r = _ponte(proj, "gravar", str(bruto), str(FPS), timeout=6 * 3600)
    log(f"  gravado na placa: {r.get('frames')} quadros em {time.time() - t0:.0f} s ({str(r.get('placa', ''))[:48]})")
    return bruto


def juntar(p, bruto: Path, trilha: Path, fim: float) -> Path:
    """Vídeo gravado + som. A tentativa só toma o lugar do vídeo entregue depois de conferida (o anterior vai para saida/versoes)."""
    from .montagem import promover
    final = p.caminho("saida", "video_final.mp4")
    novo = final.with_name("video_final.novo.mp4")
    run_ffmpeg(["-r", str(FPS), "-i", str(bruto), "-i", str(trilha), "-map", "0:v", "-map", "1:a",
                "-af", f"apad,afade=t=out:st={max(0.0, fim - 0.8):.2f}:d=0.8", "-c:v", "copy",
                "-bsf:v", "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0",
                "-c:a", "aac", "-b:a", "192k", "-t", f"{fim}", "-movflags", "+faststart", str(novo)])
    info = info_video(novo)
    criterios = {"decodifica": info["ok"], "resolucao": (info["largura"], info["altura"]) == (1920, 1080), "tem_audio": info["tem_audio"],
                 "duracao": abs(info["duracao"] - fim) <= 0.15, "quadros": abs(info["quadros"] - round(fim * FPS)) <= 2}
    promover(p, novo, final, criterios, {"video": info, "esperado_s": fim})
    gravar_json(p.caminho("saida", "relatorio.json"), {"video": info, "criterios": criterios, "animado": p.entrada.get("animado")})
    return final


def etapa_animado(p) -> str:
    mid = p.entrada.get("animado")
    if not existe(mid):
        raise RuntimeError(f"O estilo de vídeo animado '{mid}' não está nesta instalação.")
    proj = preparar(p, mid)
    fim, linhas = narracao(p, proj)
    planos = escrever(p, proj, linhas, fim, mid)
    trilha, musica = som(p, proj)
    bruto = gravar(p, proj)
    final = juntar(p, bruto, trilha, fim)
    bruto.unlink(missing_ok=True)  # ~120 MB por minuto; as cenas (o que importa para regravar) ficam
    from .montagem import credito
    rot = ler_json(p.caminho("roteiro.json"), {}) or {}
    p.caminho("saida", "creditos.txt").write_text(
        "Fontes do roteiro:\n" + "\n".join(f"- {f['afirmacao']} ({f['fonte']})" for f in rot.get("fontes", [])) +
        (f"\n\nTrilha: {credito(musica) or musica.name}" if musica else "") + "\n", encoding="utf-8")
    log(f"  vídeo animado pronto: {planos} planos, {info_video(final)['duracao']:.1f} s")
    return sha("".join(sha_arquivo(f) for f in sorted((proj / "scenes").glob("c*.js"))) + sha_arquivo(trilha))
