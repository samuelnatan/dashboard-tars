# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Interface local do MOTOR MORPH: servidor HTTP mínimo (só biblioteca padrão) + uma página.

Abre em http://127.0.0.1:4330 (ou na porta livre seguinte, até a 4339). Cada produção roda como subprocesso
(`python -m motor_morph retomar <projeto>`), com log em <projeto>/execucao.log,
então a interface pode fechar e reabrir sem interromper o trabalho.
"""
from __future__ import annotations

import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs as _query, unquote, urlparse

from ..config import cfg, cortes
from ..estilos import ESTILOS
from ..producao.legenda import estilo_legenda
from ..projeto import ORDEM, Projeto, ordem_de, so_o_que_a_versao_faz
from ..producao import edicao
from ..motion import motion_estilos, pacotes
from ..producao.ritmo import validar as validar_ritmo
from .sinal_de_vida import CPU_VISTA, ultimo_sinal  # noqa: F401  moram lá desde 11/12 (teto de linhas deste arquivo)
from ..producao.roteiro import chars_por_minuto, normalizar_skills
from .. import gavetas
from ..util import PROGRAMA, RAIZ, ler_json
from ..execucao import PASTA_PROJETOS, TRAVA_INICIAR as _TRAVA_INICIAR, pid_vivo as _pid_vivo
from ..config_tela import CHAVES, CONFIG_EDITAVEL, MODELOS_IA, salvar as salvar_config_tela

PORTA = 4330
INICIO = time.time()  # o atalho compara com a data do código: servidor mais velho que o código é reiniciado (MOTOR_MORPH.pyw)
PAGINA = PROGRAMA / "motor_morph" / "web" / "index.html"
_cache_vozes: dict = {"t": 0, "dados": []}


# ---------------- dados ----------------



# o vídeo pronto de cada tipo de projeto: o longo e o Short normal montam video_final.mp4; o Short com personagem
# grava short_personagem.mp4 (personagem.py). A Entrega procurava só o primeiro (achado T034 do beta tester).
VIDEOS_FINAIS = ("video_final.mp4", "short_personagem.mp4")


def video_final(pasta: Path) -> Path | None:
    return next((pasta / "saida" / n for n in VIDEOS_FINAIS if (pasta / "saida" / n).is_file()), None)


def _resumo(pasta: Path) -> dict:
    m = ler_json(pasta / "projeto.json", {}) or {}
    etapas = m.get("etapas", {})
    e = m.get("entrada", {})
    ordem = ordem_de(e)
    feitas = sum(1 for x in ordem if etapas.get(x, {}).get("status") == "ok")
    falhou = next((x for x in ordem if etapas.get(x, {}).get("status") == "falhou"), None)
    pid = _pid_vivo(pasta)
    rodando = pid is not None
    atual = next((x for x in ordem if etapas.get(x, {}).get("status") == "rodando"), None) if rodando else None
    video = video_final(pasta)
    pronto = etapas.get(ordem[-1] if e.get("modo") == "cortes" or "montagem" not in ordem else "montagem", {}).get("status") == "ok"
    estado = "rodando" if rodando else ("falhou" if falhou else ("pronto" if pronto else "parado"))
    dur = (ler_json(pasta / "audio" / "voz.json", {}) or {}).get("duracao")  # tempo real da narração, quando já existe (achado T028)
    return {"nome": pasta.name, "titulo": m.get("nome_exibicao") or e.get("titulo", pasta.name), "estilo": e.get("estilo"), "minutos": round(dur / 60, 2) if dur else e.get("duracao_min"),
            "criado": m.get("criado"), "estado": estado, "etapa_atual": atual, "falhou_em": falhou,
            "sem_sinal_min": max(0, int((time.time() - ultimo_sinal(pasta, pid)) // 60)) if rodando else None,
            "progresso": round(feitas / len(ordem), 3), "video": bool(video),
            "video_arquivo": video.relative_to(pasta).as_posix() if video else None, "modo": e.get("modo"),
            "arquivado": bool(m.get("arquivado")), "fechado": m.get("fechado"), "pasta": m.get("pasta"), "atualizado": time.strftime("%Y-%m-%d %H:%M", time.localtime((pasta / "projeto.json").stat().st_mtime)),
            "ultima_ok": next((x for x in reversed(ordem) if etapas.get(x, {}).get("status") == "ok"), None),
            "falta": next((x for x in ordem if etapas.get(x, {}).get("status") != "ok"), None),
            "erro": etapas.get(falhou, {}).get("erro", "")[:400] if falhou else "", "erro_ia": etapas.get(falhou, {}).get("ia") if falhou else None, "erro_inicio": etapas.get(falhou, {}).get("inicio") if falhou else None,
            # beta F04: etapa secundária que não saiu (a capa) e não parou o vídeo: aparece nas pendências com Ver log
            "pendente_em": (pend := next((x for x in ordem if etapas.get(x, {}).get("status") == "pendente"), None)
                            or ("entrega" if (entrega := _entrega_pendente(m)) else None)),
            "pendente_erro": etapas.get(pend, {}).get("erro", "")[:300] if pend in etapas else entrega[:300] if pend else "",
            # o título da pendência quando "não saiu" seria mentira (a capa saiu, falta a conferência) ou etapa sem nome
            "pendente_titulo": ("a capa saiu sem conferência" if pend == "miniatura" and str(etapas[pend].get("erro") or "").startswith("a capa saiu sem a conferência")
                                else "a entrega na pasta do canal não saiu" if pend == "entrega" else None),
            "chars": e.get("chars_alvo"), "voz": (e.get("voz_cfg") or {}).get("modo") or e.get("voz"),
            "estilo_motion": (e.get("motion") or {}).get("estilo"), "motion_pct": (e.get("ritmo") or {}).get("motion_pct")}


def _entrega_pendente(m: dict) -> str:
    """A mensagem da entrega que não saiu (o vídeo está pronto, a pasta do canal não): vira pendência com Tentar de novo."""
    return next((a.get("mensagem") or "" for a in reversed(m.get("avisos") or []) if a.get("codigo") == "ENTREGA_PENDENTE"), "")


def _resumo_seguro(pasta: Path) -> dict:
    """Para a lista: um projeto com o projeto.json estragado aparece como "falhou", com o motivo, em vez de derrubar
    a lista inteira (a tela abria sem nenhum projeto)."""
    try:
        return _resumo(pasta)
    except Exception as e:
        from ..util import sem_chaves
        return {"nome": pasta.name, "titulo": pasta.name, "estilo": None, "minutos": None, "criado": "", "estado": "falhou",
                "etapa_atual": None, "falhou_em": None, "sem_sinal_min": None, "progresso": 0, "video": False, "video_arquivo": None, "modo": None, "arquivado": False, "fechado": None,
                "pasta": None, "atualizado": "", "ultima_ok": None, "falta": None, "erro": sem_chaves(str(e))[:300], "erro_ia": None, "erro_inicio": None,
                "pendente_em": None, "pendente_erro": "", "pendente_titulo": "", "chars": None, "voz": None, "estilo_motion": None,
                "motion_pct": None}


def _detalhe(pasta: Path) -> dict:
    m = ler_json(pasta / "projeto.json", {}) or {}
    d = _resumo(pasta)
    d["etapas"] = [{"nome": e, **{k: v for k, v in m.get("etapas", {}).get(e, {}).items() if k in ("status", "segundos", "erro")}}
                   for e in ordem_de(m.get("entrada", {}))]
    d["avisos"] = m.get("avisos", [])[-30:]
    log = pasta / "execucao.log"
    linhas = log.read_text(encoding="utf-8", errors="replace").splitlines() if log.exists() else []
    d["log"] = [l for l in linhas if l.startswith("[")][-60:]
    saida = pasta / "saida"
    d["arquivos"] = sorted(f.name for f in saida.iterdir()) if saida.exists() else []
    rel = ler_json(saida / "relatorio.json")
    d["relatorio"] = {"criterios": rel.get("criterios"), "duracao": rel.get("video", {}).get("duracao"), "cenas": rel.get("cenas")} if rel else None
    d["entrada"] = m.get("entrada", {})
    d["cpm"] = chars_por_minuto(d["entrada"])  # caracteres por minuto da voz do projeto (a tela estima os minutos)
    rot = ler_json(pasta / "roteiro.json")
    d["roteiro"] = {k: rot.get(k) for k in ("titulo", "texto", "caracteres", "alvo_caracteres", "pendencias", "fontes")} if rot else None
    d["aprovacoes"] = m.get("aprovacoes", {})
    from ..projeto import automatico
    d["automatico"] = automatico(Projeto(pasta))  # a chave "100% automático / Passo a passo"
    from ..motion.motion_estilos import usa_navegador
    d["usa_navegador"] = usa_navegador(d["entrada"])  # motor HTML: as perguntas antes de produzir avisam do processador
    from ..producao.antes_de_produzir import avisos_do_projeto as antes
    # o que vai faltar no vídeo (guias, música, chaves, login): na mesma pergunta. A memória só conta antes de produzir:
    # com o vídeo pronto ou gravando, o aviso aparecia em todo projeto
    d["antes_de_produzir"] = antes(d["entrada"], memoria=d.get("estado") not in ("pronto", "rodando"))
    voz = ler_json(pasta / "audio" / "voz.json")
    d["voz"] = {k: voz.get(k) for k in ("provedor", "perfil", "voz_nome", "duracao", "lufs", "silencio_removido_s")} if voz else None
    d["plano_ritmo"] = ler_json(pasta / "direcao" / "plano_ritmo.json")
    try:  # barra da produção: tempo estimado aprendido neste PC (motor_morph/nucleo/tempo_estimado.py)
        from ..tempo_estimado import estimar
        d["tempo"] = estimar(Projeto(pasta))
    except Exception as e:  # a estimativa nunca derruba a tela
        d["tempo"] = {"erro": str(e)[:120]}
    d["revisao"] = _revisao(m, pasta, d)
    cenas, midia = ler_json(pasta / "direcao" / "cenas.json"), ler_json(pasta / "midia" / "midia.json")
    if cenas:  # storyboard (planejado) e galeria (material resolvido pela mídia)
        mm = {x["n"]: x for x in midia or []}
        d["cenas"] = [{"n": c["n"], "ini": c["ini"], "fim": c["fim"], "fala": c["fala"], "descricao": c.get("descricao", ""),
                       "tipo_planejado": c["tipo"], "material": c.get("material"), "busca": c.get("busca") or [], "prompt_ia": c.get("prompt_ia") or "",
                       "tipo": mm.get(c["n"], {}).get("tipo") or c["tipo"], "meio": mm.get(c["n"], {}).get("meio"),
                       "arquivo": (mm.get(c["n"], {}).get("arquivo") or "").replace("\\", "/") or None,
                       "provedor": (mm.get(c["n"], {}).get("fonte") or {}).get("provedor")} for c in cenas]
    elif (plb := ler_json(pasta / "blocos" / "plano.json")):  # Blocos: cada plano 3D vira uma cena da tela (o vídeo sai inteiro)
        pronto = (pasta / "blocos" / "video_mudo.mp4").exists()
        legs = plb.get("legendas") or []
        # n começa em 0 como nas outras cenas: as telas mostram n + 1 (a Produção dizia "Cena 2" no 1º plano)
        d["cenas"] = [{"n": k, "ini": s0["t0"], "fim": s0["t1"], "tipo": f"plano {s0.get('plano', '')}",
                       "fala": " ".join(" ".join(l["linhas"]) for l in legs if s0["t0"] <= l["t0"] < s0["t1"]),
                       "descricao": f"{s0.get('lugar', '')} · {s0.get('foco', '')}", "arquivo": "animação 3D" if pronto else None}
                      for k, s0 in enumerate(plb.get("planos") or [])]
    # versões do vídeo longo em outros idiomas já gravadas (motor_morph/nucleo/shorts/idiomas.py › versao_longa)
    d["idiomas_prontos"] = [x for x in ("en", "es") if (pasta / "saida" / f"video_final_{x}.mp4").exists()]
    if d["entrada"].get("modo") in ("cortes", "recorte"):
        d["fonte"] = ler_json(pasta / "fonte" / "info.json")
        d["sugestoes"] = ler_json(pasta / "cortes" / "sugestoes.json", [])
        d["cortes_prontos"] = [{**c, "arquivo": Path(c["arquivo"]).name} for c in ler_json(pasta / "saida" / "cortes.json", []) or []]
        if d["entrada"]["modo"] == "recorte":  # pessoa recortada: o Short e a comparação com o original
            d["cortes_prontos"] = [{"arquivo": a, "titulo": t} for a, t in (("short_editado.mp4", "Short editado"), ("lado_a_lado.mp4", "Lado a lado com o original"))
                                   if (pasta / "saida" / a).exists()]
        v = next((f for f in sorted((pasta / "fonte").glob("video.*"))), None) if (pasta / "fonte").exists() else None
        d["video_fonte"] = f"fonte/{v.name}" if v else None
    return d


def _revisao(m: dict, pasta: Path, d: dict) -> list[dict]:
    """Itens da revisão automática (tela 22), calculados do que as etapas registraram."""
    from ...__main__ import PENDENCIAS
    et = m.get("etapas", {})
    av = [a["codigo"] for a in m.get("avisos", [])]
    ok = lambda e: et.get(e, {}).get("status") == "ok"
    conta = lambda *cs: sum(av.count(c) for c in cs)
    rel = d.get("relatorio") or {}
    itens = [
        ("Coerência com a fala", ok("direcao"), conta("MOTION_SEM_EVIDENCIA", "ROTEIRO_PENDENCIA"), "dado sem evidência ou pendência no roteiro"),
        ("Origem dos materiais", ok("midia"), conta("IA_REPROVADA", "DOWNLOAD_FALHOU", "IMAGEM_IA_FALHOU", "BANCO_INDISPONIVEL", "YOUTUBE_FALHOU"), "material trocado ou reprovado"),
        ("Legendas e tempos", ok("legenda") and ok("tempos"), conta("TEMPOS_FRACOS"), "tempos estimados demais"),
        ("Equilíbrio do áudio", ok("voz"), 0 if d.get("voz") and abs((d["voz"].get("lufs") or -14) + 14) <= 1.5 else 1, "volume fora de -14 LUFS"),
        ("Arquivo final", ok("montagem") or bool(d.get("video")), sum(1 for v in (rel.get("criterios") or {}).values() if not v), "critério reprovado"),
    ]
    if (m.get("entrada") or {}).get("animado"):  # vídeo 100% animado: sem direção, mídia nem legenda para conferir
        itens = itens[3:]
    out = [{"item": n, "estado": ("a_verificar" if not pronto else "atencao" if q else "ok"), "detalhe": f"{q} {txt}" if pronto and q else ""}
           for n, pronto, q, txt in itens]
    out.append({"pendencias": [a for a in m.get("avisos", []) if a["codigo"] in PENDENCIAS]})
    return out


def _vozes() -> dict:
    from ..voz.narracao import vozlab_ok, vozlab_perfis

    online = vozlab_ok()
    if online and time.time() - _cache_vozes["t"] > 120:
        try:
            todas = vozlab_perfis()
            _cache_vozes["dados"] = sorted(
                [{"id": v["id"], "nome": v.get("name", "?"), "idioma": v.get("language", "?")} for v in todas],
                key=lambda v: (not v["idioma"].startswith("pt"), not v["nome"].startswith("[Studio]"), v["nome"]))
            _cache_vozes["t"] = time.time()
        except Exception:
            pass
    return {"online": online, "padrao": cfg().get("vozlab_perfil"), "lista": _cache_vozes["dados"]}




def _etapas_validas(pasta: Path) -> list[str]:
    """Etapas que a tela pode pedir: as comuns e as do próprio projeto."""
    return ORDEM + ordem_de((ler_json(pasta / "projeto.json", {}) or {}).get("entrada") or {})


def _etapa_do_projeto(pasta: Path, etapa):
    """Vídeo 100% animado: etapa do vídeo comum que ele não tem (mídia, montagem, miniatura...) vale a dele, que é a última."""
    e = (ler_json(pasta / "projeto.json", {}) or {}).get("entrada") or {}
    return "animado" if etapa and e.get("animado") and etapa in ORDEM and etapa not in ordem_de(e) else etapa


def _iniciar(nome: str, *extra: str, comando: str = "retomar") -> None:
    import psutil

    if not re.fullmatch(r"[\w\-]+", nome) or not (PASTA_PROJETOS / nome / "projeto.json").exists():
        raise ValueError("Projeto inválido.")  # o nome vira caminho e argumento do subprocesso: só projeto que existe
    pasta = PASTA_PROJETOS / nome
    arq = pasta / "execucao.pid"
    with _TRAVA_INICIAR:  # duplo clique ou tela + IA guia ao mesmo tempo: uma produção por projeto
        if _pid_vivo(pasta):
            raise ValueError("Este projeto já está rodando.")
        with open(pasta / "execucao.log", "a", encoding="utf-8") as log:
            log.write(f"\n[{time.strftime('%H:%M:%S')}] ===== início pela interface {' '.join(extra)} =====\n")
            log.flush()
            env = dict(os.environ, PYTHONIOENCODING="utf-8", PYTHONUNBUFFERED="1")
            from ..util import abrir_solto  # a produção continua quando o servidor reinicia ou fecha
            # pasta de trabalho no PROGRAMA: o "-m motor_morph" carrega o pacote que estiver nela (03/12: com os dados em
            # outra pasta, toda produção rodava a cópia antiga do programa que tinha sobrado lá)
            p = abrir_solto([sys.executable, "-m", "motor_morph", comando, nome, *extra], cwd=str(PROGRAMA), stdout=log,
                            stderr=subprocess.STDOUT, env=env)
        try:
            criado = psutil.Process(p.pid).create_time()
        except psutil.Error:
            criado = ""  # já terminou
        arq.write_text(f"{p.pid} {criado}".strip())  # pid + hora de criação (o Windows reaproveita PIDs)

    def fim():
        p.wait()  # evita processo zumbi
        try:
            if arq.read_text().split()[0] == str(p.pid):
                arq.unlink()
        except OSError:
            pass
    threading.Thread(target=fim, daemon=True).start()


def _cancelar(nome: str) -> bool:
    import psutil

    pid = _pid_vivo(PASTA_PROJETOS / nome)
    if not pid:
        return False
    pai = psutil.Process(pid)
    arvore = pai.children(recursive=True) + [pai]
    for f in arvore:  # encerra workers da GPU, FFmpeg e yt-dlp junto
        try:
            f.kill()
        except psutil.Error:
            pass
    from ..util import ler_json, soltar_trava_orfa
    if soltar_trava_orfa({f.pid for f in arvore}):  # o processo morto não solta a trava sozinho (T038)
        threading.Thread(target=_soltar_voz, daemon=True).start()
    # o processo morto não escreve mais nada: a linha fica no registro (caso real, 18/11: parecia que a etapa morreu sozinha)
    etapas = (ler_json(PASTA_PROJETOS / nome / "projeto.json", {}) or {}).get("etapas") or {}
    rodando = ", ".join(k for k, v in etapas.items() if (v or {}).get("status") == "rodando") or "nenhuma etapa marcada"
    try:
        with open(PASTA_PROJETOS / nome / "execucao.log", "a", encoding="utf-8") as f:
            f.write(f"[{time.strftime('%H:%M:%S')}] PRODUÇÃO CANCELADA pela tela (processo {pid}; etapa em andamento: {rodando})\n")
    except OSError:
        pass
    return True


def _soltar_voz() -> None:
    """Pausa no meio da voz: o modelo do OmniVoice ficaria na placa (~2 GB). Só descarrega com a placa livre (ninguém
    mais usando); o motor é o mesmo para todos os chats."""
    from ..voz.omnivoice import motor
    from ..util import TRAVA_GPU
    try:
        if not TRAVA_GPU.exists() and motor.status().get("model_loaded"):
            motor.controle("unload")
    except Exception:
        pass  # motor desligado: nada a soltar


SKILLS = ("planejar", "pesquisar", "motor_morph_nerd")
SKILLS_ANTIGAS = ("conferir", "revisar", "fala_natural")  # projetos antigos: a cópia escolhida nessas chaves continua valendo
TEXTOS = {"titulo": 160, "canal": 60, "texto_capa": 60, "texto": 400_000, "nicho": 120, "publico": 120, "idioma": 40, "tom": 160, "estrutura": 120,
          "instrucoes": 1000}


AJUSTES_OMNI = ("num_step", "guidance_scale", "speed", "duration", "seed", "denoise", "preprocess_prompt", "postprocess_output",
                "t_shift", "position_temperature", "class_temperature", "layer_penalty_factor",
                "audio_chunk_duration", "audio_chunk_threshold")


def _voz_junto(vc: dict | None, perfil: str) -> dict:
    """Só o voz_perfil veio (projeto antigo, rota, MCP): ele vira a voz da produção, que lê voz_cfg.voz_id (achado do
    Chefão 2). Os ajustes e o texto de referência eram da voz velha: saem (a voz nova traz os dela da biblioteca)."""
    vc = {k: v for k, v in (vc or {}).items() if k != "idioma_voz"}  # era o idioma da voz velha: a nova não diz o dela aqui
    if (vc.get("revisao") or {}).get("voz_com_sotaque"):  # nem o sotaque de propósito: quem manda idioma_voz religa
        vc["revisao"] = {**vc["revisao"], "voz_com_sotaque": False}
    return {**vc, "modo": "clone", "origem": "biblioteca", "voz_id": perfil, "ajustes": None, "texto_referencia": None}


def _campos(d: dict, base: dict | None = None) -> dict:
    """Valida os campos editáveis que vieram da tela (fronteira de confiança). `base`: entrada atual do projeto (voz, para os minutos)."""
    base = base or {}
    out = {}
    for k, n in TEXTOS.items():
        if k in d:
            out[k] = str(d[k] or "").strip()[:n]
    if "idioma" in d:  # decisão de 15/11: idioma escolhido vence o que o Whisper ouve; o padrão do projeto novo, não
        from ..idioma_tela import IDIOMA_PADRAO
        # shortcut: o padrão enviado sem mexer conta como não escolhido; quem escolhe português de propósito perde para o áudio
        out["idioma_escolhido"] = out["idioma"].lower() not in ("", IDIOMA_PADRAO.lower())
    if "tipo_video" in d:  # Tipo de vídeo (06/11): a 1ª escolha da criação; os padrões da classe vêm de _padrao_do_tipo
        if d["tipo_video"] not in (None, "", *TIPOS_VIDEO):
            raise ValueError("Tipo de vídeo inválido.")
        out["tipo_video"] = d["tipo_video"] or None
    if "formato" in d:
        if d["formato"] not in ("16:9", "9:16"):
            raise ValueError("Formato inválido.")
        out["formato"] = d["formato"]
    if "modo" in d:
        if d["modo"] not in ("titulo", "ideia", "roteiro", "cortes", "recorte"):
            raise ValueError("Origem do roteiro inválida.")
        out["modo"] = d["modo"]
    if "estilo" in d:
        if d["estilo"] not in ESTILOS:
            raise ValueError("Estilo inválido.")
        out["estilo"] = d["estilo"]
    if "caracteres" in d:
        c = int(d["caracteres"] or 0)
        if not 300 <= c <= 400_000:
            raise ValueError("Tamanho do roteiro entre 300 e 400.000 caracteres.")
        out["chars_alvo"], out["duracao_min"] = c, round(c / chars_por_minuto({**base, **d}), 2)
    if "youtube_modo" in d:
        if d["youtube_modo"] not in ("cc", "fair_use"):
            raise ValueError("Modo do YouTube inválido.")
        out["youtube_modo"] = d["youtube_modo"]
    if "referencias" in d:
        out["referencias"] = [str(r or "")[:120_000] for r in list(d["referencias"])[:3]]  # ~2 h de narração cada
    if "skills" in d:
        out["skills"] = normalizar_skills(d["skills"])
        out["pesquisa"] = out["skills"]["pesquisar"]
    for k in ("cta", "cortar_silencios", "miniatura"):
        if k in d:
            out[k] = bool(d[k])
    if "voz_perfil" in d:
        out["voz_perfil"] = str(d["voz_perfil"] or "")[:64] or None
    if "voz" in d:
        out["voz"] = d["voz"] if d["voz"] in ("edge", "fish", "elevenlabs", "google_tts", "gemini_tts") else "vozlab"
        from ..voz import gemini, narracao  # prazo, chave, modelo e pacote (o Edge fica fora da Beta e da gratuita) conferidos já
        liberada = {"fish": narracao.fish_liberada, "elevenlabs": narracao.eleven_liberada, "google_tts": narracao.google_liberada,
                    "edge": narracao.edge_liberada, "gemini_tts": gemini.liberada}.get(out["voz"])  # na escolha: nunca trocar escondido
        if liberada and (motivo := liberada()):
            raise ValueError(motivo.split(": ", 1)[-1])
    if "voz_eleven" in d:  # a voz da conta da ElevenLabs escolhida no projeto
        ve = dict(d["voz_eleven"] or {})
        if not re.fullmatch(r"[A-Za-z0-9]{1,64}", str(ve.get("id") or "")):
            raise ValueError("Voz da ElevenLabs inválida.")
        out["voz_eleven"] = {"id": ve["id"], "nome": str(ve.get("nome") or "")[:80]}
    if "voz_google" in d:  # a voz do Google escolhida no projeto (nome oficial, ex.: pt-BR-Chirp3-HD-Achernar)
        from ..voz.narracao import GOOGLE_VOZ
        vg = dict(d["voz_google"] or {})
        if not GOOGLE_VOZ.fullmatch(str(vg.get("id") or "")):
            raise ValueError("Voz do Google inválida.")
        out["voz_google"] = {"id": vg["id"], "nome": str(vg.get("nome") or "")[:80]}
    if "voz_gemini" in d:  # uma das 30 vozes prontas do Gemini
        from ..voz.gemini import VOZES
        if (vg := dict(d["voz_gemini"] or {})).get("id") not in VOZES:
            raise ValueError("Voz do Gemini inválida.")
        out["voz_gemini"] = {"id": vg["id"], "nome": vg["id"]}
    if "legenda" in d:
        if d["legenda"] not in ("palavra", "frase", "nenhuma"):
            raise ValueError("Legenda inválida.")
        out["legenda"] = d["legenda"]
    if "voz_cfg" in d:
        v = dict(d["voz_cfg"] or {})
        if v.get("modo", "clone") not in ("clone", "design", "auto") or v.get("origem", "biblioteca") not in ("biblioteca", "catalogo", "arquivo") \
                or v.get("pausas", "padrao") not in ("curtas", "padrao", "longas", "modelo"):
            raise ValueError("Configuração de voz inválida.")
        aj = {k: v["ajustes"][k] for k in AJUSTES_OMNI if isinstance(v.get("ajustes"), dict) and v["ajustes"].get(k) is not None}
        if not all(isinstance(x, (int, float, bool)) for x in aj.values()):
            raise ValueError("Ajustes do OmniVoice inválidos.")
        out["voz_cfg"] = {"modo": v.get("modo", "clone"), "origem": v.get("origem", "biblioteca"),
                          "voz_id": str(v.get("voz_id") or "")[:200] or None, "idioma": str(v.get("idioma") or "pt")[:8],
                          # só entram quando vieram: chave nova num voz_cfg antigo mudaria a assinatura da etapa Voz e refaria o vídeo
                          **{k: str(v[k])[:8] for k in ("idioma_falado", "idioma_voz") if v.get(k)},
                          "texto_referencia": str(v.get("texto_referencia") or "")[:500] or None,
                          "instrucao": str(v.get("instrucao") or "")[:500] or None, "pausas": v.get("pausas", "padrao"),
                          "ajustes": aj or None,
                          "revisao": {k: bool((v.get("revisao") or {}).get(k, k != "voz_com_sotaque")) for k in ("revisar", "refazer_sozinho", "voz_com_sotaque")}}
        vc = out["voz_cfg"]
        if vc["modo"] == "clone" and vc["origem"] == "biblioteca" and vc["voz_id"]:
            out["voz_perfil"] = vc["voz_id"][:64]  # os dois andam juntos: o rótulo nunca fica com a voz antiga
    elif out.get("voz_perfil") and (base or {}).get("voz_cfg"):
        out["voz_cfg"] = _voz_junto(base["voz_cfg"], out["voz_perfil"])
    if "motion" in d:
        m = dict(d["motion"] or {})
        conhecidos = {x["id"] for x in motion_estilos.catalogo()}
        if m.get("estilo") and m["estilo"] not in conhecidos:
            raise ValueError("Estilo de motion desconhecido.")
        estilos = [s for s in dict.fromkeys(m.get("estilos") or []) if s in conhecidos][:10]  # vários: revezam por bloco
        if m.get("estilo") and m["estilo"] not in estilos:  # escolher um estilo avulso (tela 03, biblioteca) volta a ser um só
            estilos = [m["estilo"]]
        cores = [c for c in (m.get("cores") or []) if isinstance(c, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", c)][:6]
        from ..opcionais import so_o_estilo_do_mimico
        estilos = so_o_estilo_do_mimico({"estilo": m.get("estilo"), "estilos": estilos, "misturar": m.get("misturar")})["estilos"]
        out["motion"] = {"estilo": m.get("estilo") or None, "estilos": estilos, "cores": cores if len(cores) == 6 else None,
                         **({"misturar": True} if m.get("misturar") else {}),  # só grava quando ligado: não mexe nos projetos de antes
                         "cartoes": bool(m.get("cartoes", True)), "paleta": re.sub(r"[^\w\-]", "", str(m.get("paleta") or ""))[:40] or None,
                         # câmera por cima das cenas (render.py, capricho.py); quem manda motion sem câmera mantém a do projeto.
                         # Ninguém escolheu = None: cada motor segue a câmera do próprio estilo (não grava "estatica" sozinho)
                         "camera": m.get("camera") or (base.get("motion") or {}).get("camera") or None}
        if out["motion"]["camera"] not in (None, "estatica", "dinamica", "nenhuma"):
            raise ValueError("Câmera inválida.")
    if "capricho" in d:  # guias/diretor_motion/niveis-de-producao.md; o Claude MOTOR MORPH só vale nos Shorts (motor_morph/nucleo/shorts/capricho.py)
        from ..opcionais import caprichos
        if d["capricho"] not in caprichos():
            raise ValueError("Capricho inválido.")
        out["capricho"] = d["capricho"]
    if "motion_direcao" in d:
        m = dict(d["motion_direcao"] or {})
        el = {k: bool((m.get("elementos") or {}).get(k, True)) for k in ("dados", "titulos", "comparacoes")}
        # mapas e citações saíram de "títulos" (conferência com o protótipo t07): sem escolha, seguem o que títulos era
        el.update({k: bool((m.get("elementos") or {}).get(k, el["titulos"])) for k in ("mapas", "citacoes")})
        out["motion_direcao"] = {"elementos": el, "recado": str(m.get("recado") or "")[:400]}
    # ---- telas 14, 16, 18 ----
    if "legenda_edicao" in d:
        segs = d["legenda_edicao"]
        out["legenda_edicao"] = edicao.validar_segmentos(list(segs), None) if segs else None
    if "estilo_arte" in d:
        from ..estilos_arte import catalogo as cat_arte
        v = dict(d["estilo_arte"] or {})
        if v.get("id") and not any(x["id"] == v["id"] for x in cat_arte()):
            raise ValueError("Estilo artístico desconhecido.")
        out["estilo_arte"] = {"id": v.get("id") or None, "tipo": v.get("tipo") if v.get("tipo") in ("imagem", "video", "misto") else "imagem"}
    if "busca" in d:
        b = dict(d["busca"] or {})
        out["busca"] = {"origem": b.get("origem") if b.get("origem") in ("real", "gerada", "combinacao") else "combinacao",
                        "proporcao": "manual" if b.get("proporcao") == "manual" else "auto",
                        "real_pct": max(0, min(100, int(b.get("real_pct", 60)))), "modo": "rapido" if b.get("modo") == "rapido" else "padrao",
                        "o_que_ver": str(b.get("o_que_ver") or "").strip()[:400], "so_cc": bool(b.get("so_cc")),
                        "aceitar_marca": bool(b.get("aceitar_marca"))}
    if "acabamento" in d:
        a = dict(d["acabamento"] or {})
        out["acabamento"] = {"movimento": bool(a.get("movimento", True)), "fade": bool(a.get("fade", True)),
                             "coreografias": bool(a.get("coreografias", True)),
                             # escolhidas a dedo no passo do Motion (vazio = sorteio automático entre todas)
                             # (lista vazia não entra: salvar outro ajuste não muda a assinatura das cenas já gravadas)
                             **{k: v for k in ("coreografias_so", "animacoes_so")
                                if (v := [str(x)[:60] for x in (a.get(k) or []) if isinstance(x, str)][:40])},
                             "fade_s": max(0.2, min(3.0, float(a.get("fade_s", 0.8))))}
    if "edicao_intensidade" in d:  # intensidade do estilo na filmagem (cartão, moldura, cor)
        out["edicao_intensidade"] = d["edicao_intensidade"] if d["edicao_intensidade"] in ("leve", "media", "forte", "total") else "media"
    if "avatar" in d:
        a = dict(d["avatar"] or {})
        out["avatar"] = {"ligado": bool(a.get("ligado")), "posicao": a.get("posicao") if a.get("posicao") in ("inf_dir", "inf_esq", "sup_dir", "sup_esq") else "inf_dir",
                         "tamanho": max(0.15, min(0.45, float(a.get("tamanho", 0.26)))), "cenas": re.sub(r"[^0-9, ]", "", str(a.get("cenas") or ""))[:120]}
    if "skills_versao" in d:
        out["skills_versao"] = {k: str(v)[:20] for k, v in dict(d["skills_versao"] or {}).items() if k in SKILLS + SKILLS_ANTIGAS and v}
    if "guias" in d:  # guias de escrita ligados no projeto (cérebro): só ids conhecidos
        from ..cerebro import guias
        todos = guias()
        out["guias"] = [g for g in dict.fromkeys(d["guias"] or []) if g in todos]
    if "referencia_uso" in d:  # quanto de cada referência a IA lê para planejar
        out["referencia_uso"] = d["referencia_uso"] if d["referencia_uso"] in ("intro", "metade", "inteiro") else "intro"
    if "loop_seg" in d:  # guia "loops": duração de cada laço, 45 s a 5 min
        out["loop_seg"] = max(45, min(300, int(d["loop_seg"] or 120)))
    if "sem_referencias" in d:  # "Seguir sem referências": os anexos ficam guardados e não entram no roteiro
        out["sem_referencias"] = bool(d["sem_referencias"])
    if "molde" in d:
        out["molde"] = int(d["molde"]) if str(d["molde"]).strip().isdigit() else None
    if "modelos" in d:
        from ..llm import FUNCOES  # exceção do projeto por função (tela 29) ou pelas 3 áreas antigas
        out["modelos"] = {k: v for k, v in dict(d["modelos"] or {}).items() if k in ("roteiro", "avaliacao", *FUNCOES) and v in MODELOS_IA}
    if "instrucao_modo" in d:
        out["instrucao_modo"] = "substituir" if d["instrucao_modo"] == "substituir" else "complementar"
    if "camera" in d:
        c = dict(d["camera"] or {})
        out["camera"] = {"variar": bool(c.get("variar", True)), **{k: str(c.get(k) or "").strip()[:400] for k in ("takes", "nunca", "escopo")}}
    if "personagens" in d:
        out["personagens"] = [{"nome": str(x.get("nome") or "").strip()[:40], "descricao": str(x.get("descricao") or "").strip()[:300],
                               "cenas": re.sub(r"[^0-9, ]", "", str(x.get("cenas") or ""))[:600],
                               "obrigatorias": re.sub(r"[^0-9, ]", "", str(x.get("obrigatorias") or ""))[:60],
                               "limite_pct": max(0, min(100, int(x.get("limite_pct") or 0))),
                               "foto": x.get("foto") if re.fullmatch(r"personagens/p\d{1,2}\.(jpg|jpeg|png|webp)", str(x.get("foto") or "")) else None}
                              for x in list(d["personagens"] or [])[:4] if str(x.get("nome") or "").strip()]
    # ---- fase 6: legenda, música, revisão, miniatura ----
    if "legenda_cfg" in d:
        c = dict(d["legenda_cfg"] or {})
        c["estilo"] = estilo_legenda(c.get("estilo"))
        if c["estilo"] not in ESTILOS_LEGENDA or c.get("tamanho", "medio") not in ("menor", "medio", "maior") \
                or c.get("posicao", "inferior") not in ("inferior", "centro", "superior"):
            raise ValueError("Estilo de legenda inválido.")
        cor = lambda x: x if isinstance(x, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", x) else None
        out["legenda_cfg"] = {"mostrar": bool(c.get("mostrar", True)), "estilo": c["estilo"],
                              "tamanho": c.get("tamanho", "medio"), "posicao": c.get("posicao", "inferior"),
                              "margem": max(0.0, min(1.0, float(c.get("margem", 0.5)))), "cor": cor(c.get("cor")),
                              "destaque": cor(c.get("destaque"))}
    if "musica_cfg" in d:
        c = dict(d["musica_cfg"] or {})
        n = lambda k, a, b, pad: max(a, min(b, float(c.get(k, pad))))
        out["musica_cfg"] = {"ligada": bool(c.get("ligada", True)), "voz_db": n("voz_db", -12, 6, 0), "musica_db": n("musica_db", -40, -6, -26),
                             "reduzir_na_fala": bool(c.get("reduzir_na_fala", True)), "sobe_nas_pausas": bool(c.get("sobe_nas_pausas", True)),
                             "primeiro_minuto": bool(c.get("primeiro_minuto", True)), "entrada_s": n("entrada_s", 0, 10, 2), "saida_s": n("saida_s", 0, 10, 2)}
    if "musica" in d:  # só faixas da biblioteca configurada ou importadas (os caminhos vêm do servidor)
        m = str(d["musica"] or "")
        if m and not any(m == f["caminho"] for f in _musicas()):
            raise ValueError("Faixa não encontrada na biblioteca.")
        out["musica"] = m or None
    if "aprovar_roteiro" in d:  # IA guia (MCP): a voz espera o roteiro aprovado mesmo no 100% automático
        out["aprovar_roteiro"] = bool(d["aprovar_roteiro"])
    if "revisao" in d:
        if d["revisao"] not in ("parar", "pendencias", "direto"):
            raise ValueError("Política de revisão inválida.")
        out["revisao"] = d["revisao"]
    if "miniatura_cfg" in d:
        c = dict(d["miniatura_cfg"] or {})
        out["miniatura_cfg"] = {"titulo": str(c.get("titulo") or "")[:120], "briefing": str(c.get("briefing") or "")[:600],
                                "gerador": "propria" if c.get("gerador") == "propria" else "ia"}
    if "idiomas" in d:  # versões do vídeo em outros idiomas (motor_morph/nucleo/shorts/idiomas.py); o português sai sempre
        from ..shorts.idiomas import IDIOMAS
        pedidos = list(dict.fromkeys(str(x) for x in (d["idiomas"] or [])))
        if any(x not in IDIOMAS for x in pedidos):
            raise ValueError(f"Idioma inválido: escolha entre {', '.join(IDIOMAS)}.")
        out["idiomas"] = pedidos if any(x != "pt" for x in pedidos) else None
    if "audio_importado" in d and not d["audio_importado"]:  # a tela só pode desligar; o arquivo vem pelas rotas próprias
        out["audio_importado"] = None
    if "ritmo" in d:
        try:
            out["ritmo"] = validar_ritmo(dict(d["ritmo"] or {}))[0]
        except (TypeError, ValueError):
            raise ValueError("Configuração de motion e ritmo inválida.")
    for m in _extensoes():  # campos novos de cada área (rotas_<area>.py → campos(d, out))
        if hasattr(m, "campos"):
            m.campos(d, out)
    return out


_EXT: dict = {}
_FALHAS: dict = {}  # nome -> (mtime, erro): arquivo de rotas que não carregou; só tenta de novo quando o arquivo muda


def _extensoes() -> list:
    """Módulos rotas_<area>.py do servidor e das gavetas de estúdio (motor_morph/nucleo/gavetas.py): cada área acrescenta rotas e campos sem editar este arquivo.
    Recarregados quando o arquivo muda, para não precisar reiniciar o servidor durante o trabalho.
    Um arquivo quebrado não derruba os outros: fica de fora (ou com a versão antiga) e o erro vai para _FALHAS."""
    import importlib
    mods = []
    for nome, arq in gavetas.rotas():  # as do núcleo e as de cada gaveta de estúdio
        t = arq.stat().st_mtime
        if nome in _EXT and _EXT[nome][0] == t:
            mods.append(_EXT[nome][1])
            continue
        if nome in _FALHAS and _FALHAS[nome][0] == t:
            if nome in _EXT:
                mods.append(_EXT[nome][1])
            continue
        try:
            m = importlib.reload(_EXT[nome][1]) if nome in _EXT else importlib.import_module(nome)
        except Exception as e:  # noqa: BLE001
            _FALHAS[nome] = (t, f"{type(e).__name__}: {e}")
            if nome in _EXT:
                mods.append(_EXT[nome][1])
            continue
        _FALHAS.pop(nome, None)
        _EXT[nome] = (t, m)
        mods.append(m)
    return mods


def _rota_extra(metodo: str, partes: list[str], dados: dict, h) -> bool:
    """Pergunta a cada área se a rota é dela: GET/POST(partes, dados, h) devolve um dict (vira JSON), True (já respondeu)
    ou None (não é dela)."""
    for m in _extensoes():
        fn = getattr(m, metodo, None)
        r = fn(partes, dados, h) if fn else None
        if r is True:
            return True
        if r is not None:
            h._json(r)
            return True
    return False


# Tipo de vídeo: cada classe abre a pré-produção com o seu padrão; a pessoa muda cada campo depois.
# Notícia: material real do assunto com edição por cima, câmera no padrão de hoje. Animação: cenas criadas do zero, câmera dinâmica.
TIPOS_VIDEO = {
    "noticia": {"tipos": {"video_real": 60, "imagem_real": 40}, "busca": {"origem": "real", "proporcao": "manual", "real_pct": 100}},
    "animacao": {"tipos": {"motion_inteiro": 60, "imagem_gerada": 40}, "busca": {"origem": "gerada", "proporcao": "manual", "real_pct": 0},
                 "camera": "dinamica"},
}


def _padrao_do_tipo(e: dict, d: dict) -> dict:
    """Os campos que o tipo escolhido em `d` preenche, por cima da entrada `e` (o que a tela mandou junto vence). Sem tipo: nada."""
    t = TIPOS_VIDEO.get(d.get("tipo_video") or "")
    if not t:
        return {}
    pad = {"busca": {**(e.get("busca") or {}), **t["busca"]}}
    if e.get("formato") != "9:16":  # o painel de material por tipo é do longo; o Short usa a % de motion
        pad["ritmo"] = {**(e.get("ritmo") or {}), "tipos": t["tipos"]}
    # notícia: a câmera de hoje (Short dinâmica, longo estática); só regrava se já havia uma (voltar da animação)
    cam = t.get("camera") or ((e.get("motion") or {}).get("camera") and ("dinamica" if e.get("formato") == "9:16" else "estatica"))
    if cam:
        pad["motion"] = {**(e.get("motion") or {}), "camera": cam}
    return _campos({k: v for k, v in pad.items() if k not in d}, e)


def _novo(d: dict) -> str:
    entrada = {"titulo": "", "modo": "titulo", "formato": "16:9", "texto": "", "estilo": "documentario", "duracao_min": round(10000 / chars_por_minuto(d), 2), "youtube_modo": "cc",
               "chars_alvo": 10000, "voz": "vozlab", "voz_perfil": None, "audio_importado": None, "legenda": "palavra",
               "musica": None, "pesquisa": True, "cortar_silencios": True, "miniatura": True, "idioma": "Português (Brasil)",
               "cta": False, "referencias": [], "skills": {k: True for k in SKILLS},
               # padrão do estúdio (mistura.REGRA_CANAL): 40% material real da internet, o resto IA, 20% de motion por cima
               "busca": {"origem": "combinacao", "proporcao": "manual", "real_pct": 40, "modo": "padrao", "o_que_ver": "",
                         "so_cc": False, "aceitar_marca": False}}
    from ..producao.ritmo import validar as _ritmo
    entrada["ritmo"] = _ritmo({"motion_pct": 20, "modo": "sobre", "cada_s": 10.0, "dur_s": 2.0})[0]
    entrada.update(_campos(d))
    if d.get("animado") and not entrada.get("animado"):  # sem isto nasceria um vídeo longo comum, com busca de mídia
        raise ValueError("O vídeo 100% animado não está disponível nesta instalação.")
    if entrada["formato"] != "9:16" and "ritmo" not in d:  # vídeo longo: painel de montagem com o mesmo padrão
        from ..producao.mistura import ritmo_da_regra  # decisão de 04/11: montagem mais calma nos longos (ritmo lento, abertura 30 s)
        entrada["ritmo"] = ritmo_da_regra({"formato": entrada["formato"]})
    # Shorts feitos pela interface: capricho Padrão (nível 3) e câmera dinâmica; o longo fica no
    # Rápido (os níveis 3 e 4 são só para Shorts). A tela pode mandar outro capricho (Claude MOTOR MORPH) ou câmera.
    curto = entrada["formato"] == "9:16" and entrada["modo"] not in ("cortes", "recorte")
    entrada.setdefault("capricho", "padrao" if curto else "rapido")
    # chave "100% automático" é o padrão: o vídeo sai inteiro; "Passo a passo" manda revisao "parar"
    entrada.setdefault("revisao", "direto")
    if entrada["revisao"] == "parar" and "blocos_ao_vivo" not in entrada:
        entrada["blocos_ao_vivo"] = "manual"
    tem_motion = isinstance(entrada.get("motion"), dict)
    if (curto or tem_motion) and not (d.get("motion") or {}).get("camera"):  # a tela nova cria o Short sem o bloco motion
        entrada["motion"] = {**(entrada["motion"] if tem_motion else _campos({"motion": {}})["motion"]),
                             "camera": "dinamica" if curto else "estatica"}  # padrão do projeto: Short dinâmica, longo estática
    entrada.update(_padrao_do_tipo(entrada, d))
    if not entrada["titulo"]:
        raise ValueError("Informe o tema ou título.")
    from ..opcionais import modulo
    pagas = modulo("etapas_pagas")  # padrões de criação das funções que não vêm em toda versão
    sem_folha = bool(pagas and pagas.padroes_de_criacao(entrada, d, _voz_junto))
    if entrada["modo"] in ("ideia", "roteiro") and not entrada["texto"]:
        raise ValueError("Escreva o que quer contar ou cole o roteiro.")
    from ..voz.idioma_fala import acertar  # a voz escolhida na criação também não decide o idioma falado
    acertar(entrada, entrada["texto"] if entrada["modo"] == "roteiro" else None)
    p = Projeto.criar(entrada)
    if sem_folha:
        p.aviso("SEM_PERSONAGEM", "nenhum personagem importado nesta instalação: o Short sai sem personagem (importe um personagem)")
    if d.get("iniciar", True):
        _iniciar(p.pasta.name)
    return p.pasta.name


def _configurar(pasta: Path, d: dict) -> None:
    if _pid_vivo(pasta):
        raise ValueError("Espere a etapa atual terminar (ou cancele) antes de mudar a configuração.")
    p = Projeto(pasta)
    p.m["entrada"].update(_campos(d, p.m["entrada"]))
    p.m["entrada"].update(_padrao_do_tipo(p.m["entrada"], d))  # trocar o tipo depois refaz o padrão da classe
    so_o_que_a_versao_faz(p.m["entrada"])
    if {"voz_cfg", "voz_perfil", "idioma"} & set(d):  # o idioma falado segue o roteiro, nunca a voz (decisão de 01/12)
        from ..voz.idioma_fala import acertar_projeto
        acertar_projeto(p.m["entrada"], pasta)
    p.salvar()


VOZLAB_PERMITIDO = ("omnivoice/status", "omnivoice/control", "omnivoice/voices", "omnivoice/catalogo",
                    "omnivoice/referencia", "omnivoice/painel/", "omnivoice/gpu/estado", "omnivoice/importar-vozes", "omnivoice/remover-voz", "profiles/",
                    "omnivoice/historico", "omnivoice/pacote")  # 17/11: histórico, blocos e pacote .zip da tela Voz
AUDIO_OK = (".wav", ".mp3", ".flac", ".ogg", ".m4a", ".aac")


def _narrar_arquivo(pasta: Path, arquivo: Path, extra: dict) -> dict:
    """O áudio escolhido vira a narração do projeto: a etapa Voz só normaliza (GPU) e as seguintes refazem."""
    _configurar(pasta, {})
    p = Projeto(pasta)
    p.m["entrada"].update(audio_importado=str(arquivo), **extra)
    p.salvar()
    _iniciar(pasta.name, "--ate", "voz", "--forcar", "voz")
    return {"ok": True}


def _usar_narracao(pasta: Path, d: dict) -> dict:
    import requests
    job = str(d.get("job") or "")
    if not re.fullmatch(r"[\w\-]+", job):
        raise ValueError("Geração inválida.")
    from ..voz.omnivoice import painel
    origem = painel.arquivo(job)
    if not origem:
        raise ValueError("Essa narração não está mais disponível (o painel guarda só as gerações desde que o MOTOR MORPH abriu).")
    destino = pasta / "audio" / f"omnivoice_{job}.wav"
    destino.parent.mkdir(exist_ok=True)
    shutil.copy2(origem, destino)
    return _narrar_arquivo(pasta, destino, {"voz": "vozlab", "voz_cfg": _campos({"voz_cfg": d.get("voz_cfg") or {}}).get("voz_cfg")})


def _importar_audio(pasta: Path, nome: str, conteudo: bytes) -> dict:
    ext = Path(nome).suffix.lower()
    if ext not in AUDIO_OK:
        raise ValueError("Formato de áudio não aceito (WAV, MP3, FLAC, OGG, M4A ou AAC).")
    if not 1000 < len(conteudo) <= 500 * 2**20:
        raise ValueError("Arquivo vazio ou maior que 500 MB.")
    destino = pasta / "audio" / f"importado{ext}"
    destino.parent.mkdir(exist_ok=True)
    destino.write_bytes(conteudo)
    return _narrar_arquivo(pasta, destino, {})


VIDEO_OK = (".mp4", ".mov", ".mkv", ".webm", ".avi", ".m4v")


def origem_externa_ok(origem: str | None) -> bool:
    """Quem pode usar as rotas abertas (pedidos, fila e receber-imagem): só a extensão própria do MOTOR MORPH (pasta extensao/;
    carregada sem compactar, o id muda de um PC para outro). Todos os pedidos dela saem do service worker; os sites de
    geração não falam direto com o MOTOR MORPH (auditoria 14/11)."""
    return bool(origem) and origem.startswith("chrome-extension://")


def leitura_externa_ok(origem: str | None, sec_fetch_site: str | None) -> bool:
    """As duas rotas só de leitura (pedidos e fila). O service worker da extensão não manda Origin no GET (Brave, 13/11):
    sem Origin vale como programa local, desde que o navegador não diga que veio de outro site."""
    return origem_externa_ok(origem) or (origem is None and sec_fetch_site not in ("cross-site", "same-site"))


def _da_extensao(headers) -> bool:
    """O código da extensão (colado no painel dela) ou a credencial de programa local; sem isso a rota aberta some."""
    from .. import credencial
    return credencial.da_extensao(headers) or credencial.da_pagina(headers)


def receber_tipo(corpo: bytes) -> str | None:
    """Tipo do arquivo que a extensão entregou, pela assinatura (nunca pelo nome): imagem ou vídeo (Flow e Meta AI)."""
    if corpo[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if corpo[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if corpo[:4] == b"RIFF" and corpo[8:12] == b"WEBP":
        return ".webp"
    if corpo[4:8] == b"ftyp":
        if corpo[8:12] in (b"avif", b"avis", b"heic", b"heix", b"heim", b"heis", b"mif1", b"msf1"):  # imagem no mesmo contêiner do MP4
            raise ValueError("o site entregou a imagem em AVIF ou HEIC, que o MOTOR MORPH não lê: peça PNG, JPG ou WEBP")
        return ".mp4"
    if corpo[:4] == b"\x1aE\xdf\xa3":
        return ".webm"
    return None


def pasta_temp_imagens(projeto: str) -> Path:
    import tempfile
    d = Path(tempfile.gettempdir()) / "MOTOR_MORPH_imagens" / projeto
    d.mkdir(parents=True, exist_ok=True)
    return d


def _importar_temp(pasta: Path) -> dict:
    """Coloca cada cena_NN.* da pasta temporária na cena NN (numeração da tela, começando em 1)."""
    feitos, erros = [], []
    for f in sorted(pasta_temp_imagens(pasta.name).glob("cena_*.*")):
        try:
            n = int(re.search(r"cena_(\d+)", f.name).group(1)) - 1
            _trocar_cena(pasta, n, f.name, f.read_bytes(), "geracao_externa")
            feitos.append(f.name)
        except (ValueError, AttributeError) as e:
            erros.append(f"{f.name}: {e}")
    return {"importados": feitos, "erros": erros}


def _limpar_temp(pasta: Path) -> dict:
    import shutil
    d = pasta_temp_imagens(pasta.name)
    n = len(list(d.iterdir()))
    shutil.rmtree(d, ignore_errors=True)
    return {"apagados": n}
ESTILOS_LEGENDA = ("classica", "faixa", "grande", "karaoke", "serifa", "unica")
IMAGEM_OK = (".jpg", ".jpeg", ".png", ".webp")


_DURACOES: dict = {}  # caminho -> (mtime, duração): uma entrada por faixa, não cresce a cada versão do arquivo


def _musicas() -> list[dict]:
    """Faixas da pasta de músicas configurada (licenciadas por você) e as importadas nos projetos."""
    from ..producao.montagem import EXT_MUSICA, pasta_musicas
    from ..util import duracao_midia
    pastas = [pasta_musicas()] + list(PASTA_PROJETOS.glob("*/musica"))
    out = []
    for pa in pastas:
        if pa.is_dir():
            for f in sorted(pa.rglob("*")):
                if f.suffix.lower() in EXT_MUSICA:
                    t = f.stat().st_mtime  # medir cada faixa abre o FFmpeg: só uma vez por versão do arquivo
                    if _DURACOES.get(str(f), (None,))[0] != t:
                        _DURACOES[str(f)] = (t, round(duracao_midia(f), 1))
                    out.append({"nome": f.stem, "caminho": str(f), "duracao": _DURACOES[str(f)][1],
                                "origem": f"Importada ({pa.parent.name[16:40]})" if pa.name == "musica" and pa.parent.parent == PASTA_PROJETOS
                                else "Minha biblioteca", "clima": f.parent.name if f.parent != pa else ""})
    return out


def _receber_arquivo(pasta: Path, sub: str, base: str | None, nome: str, conteudo: bytes, extensoes, limite_mb: int) -> Path:
    ext = Path(unquote(nome)).suffix.lower()
    if ext not in extensoes:
        raise ValueError(f"Formato não aceito ({', '.join(extensoes)}).")
    if not 500 < len(conteudo) <= limite_mb * 2**20:
        raise ValueError(f"Arquivo vazio ou maior que {limite_mb} MB.")
    d = pasta / sub
    d.mkdir(parents=True, exist_ok=True)
    if base:
        for velho in d.glob(base + ".*"):
            velho.unlink()
    alvo = d / ((base or re.sub(r"[^\w\-]+", "_", Path(unquote(nome)).stem)[:60]) + ext)
    alvo.write_bytes(conteudo)
    return alvo


def _exportar(pasta: Path, d: dict, video: Path | None = None) -> dict:
    """Copia a entrega (vídeo, SRT, créditos, narração, miniaturas) para a pasta escolhida, com o nome escolhido.
    `video`: outra versão do vídeo (a recodificada da exportação) no lugar do da montagem. Nunca sobrescreve uma entrega
    anterior (vira "nome (2)") e cada arquivo nasce como .parcial e só ganha o nome final inteiro (auditoria 14/11)."""
    import os
    import shutil
    saida = pasta / "saida"
    montado = video_final(pasta)
    if not montado:
        raise ValueError("Monte o vídeo antes de exportar (etapa Revisão).")
    video = video or montado
    # sem escolha: o título do vídeo e a pasta Downloads de Ajustes (achado T040), não o nome interno nem a própria saida
    padrao = pasta_downloads() if pasta_downloads().is_dir() else saida
    destino = Path(str(d.get("pasta") or "").strip().strip('"') or padrao)
    if not destino.is_dir():
        raise ValueError("Pasta de destino não encontrada.")
    m = ler_json(pasta / "projeto.json", {}) or {}
    titulo = d.get("nome") or m.get("nome_exibicao") or (m.get("entrada") or {}).get("titulo") or pasta.name
    nome = " ".join(re.sub(r'[<>:"/\\|?*\x00-\x1f]+', " ", str(titulo)).split())[:120].strip(" .-") or pasta.name
    nome = nome[:-4] if nome.lower().endswith(".mp4") else nome
    pares = [(video, ".mp4")]
    if d.get("srt", True) and (saida / "legendas.srt").exists():
        pares.append((saida / "legendas.srt", ".srt"))
    if d.get("creditos", True) and (saida / "creditos.txt").exists():
        pares.append((saida / "creditos.txt", " - creditos e fontes.md"))
    if d.get("wav") and (pasta / "audio" / "narracao.wav").exists():
        pares.append((pasta / "audio" / "narracao.wav", " - narracao.wav"))
    if d.get("miniaturas", True):
        pares += [(f, f" - {f.name}") for f in sorted(saida.glob("miniatura_*.jpg"))]
    ocupado = lambda base: any((destino / (base + suf)).exists() and (destino / (base + suf)).resolve() != o.resolve()  # noqa: E731
                               for o, suf in pares)
    base, k = nome, 1
    while ocupado(base):
        k += 1
        base = f"{nome} ({k})"
    feitos = []
    for orig, suf in pares:
        alvo = destino / (base + suf)
        if alvo.resolve() != orig.resolve():
            tmp = alvo.with_name(alvo.name + ".parcial")
            try:
                shutil.copy2(orig, tmp)
                os.replace(tmp, alvo)
            except OSError:
                tmp.unlink(missing_ok=True)
                raise
        feitos.append(str(alvo))
    return {"ok": True, "arquivos": feitos, "pasta": str(destino)}




def _testar_servico(nome: str) -> dict:
    """Teste real e barato de cada conexão (tela 27). Nunca devolve a chave; falha mostra a causa."""
    import requests
    c = cfg()
    try:
        if nome == "validar_ias":  # tela 29 "Validar todas": pergunta curtíssima a cada IA, com o login que já está no PC
            from ..llm import validar
            r = validar()
            return {"ok": any(v["ok"] for v in r.values()), "cerebros": r,
                    "msg": " · ".join(f"{k}: {'ok' if v['ok'] else v['msg'][:60]}" for k, v in r.items())}
        if nome == "claude":
            from ..llm import _exe
            r = subprocess.run([_exe(), "--version"], capture_output=True, text=True, timeout=30, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            return {"ok": r.returncode == 0, "msg": (r.stdout or r.stderr).strip()[:120] or "sem resposta"}
        if nome in ("entrar_chatgpt", "entrar_flow"):  # abre o navegador do MOTOR MORPH para a pessoa fazer login (ela digita, nunca o programa)
            from ..midia.geracao import abrir_login
            return {"ok": True, "msg": abrir_login(nome.split("_")[1])}
        if nome in ("flow", "chatgpt"):  # Conferir login: perfil ainda em uso = pede para fechar a janela; livre = confere de verdade
            from ..midia.geracao import conferir_login
            return conferir_login(nome)
        if nome == "vozlab":
            from ..voz.omnivoice import motor
            st = motor.status()
            return {"ok": motor.instalado(), "msg": f"OmniVoice interno: {'ligado' if st['status'] == 'online' else 'pronto (liga ao gerar)'}"
                    if motor.instalado() else st["message"]}
        if nome in ("pixabay_foto", "pixabay_video", "pexels_foto", "pexels_video"):
            from .. import midia
            prov, tipo = nome.split("_")
            res = (midia.bancos._pixabay if prov == "pixabay" else midia.bancos._pexels)("ocean", tipo == "video", 3)
            return {"ok": bool(res), "msg": f"{len(res)} resultado(s) de teste" if res else "sem chave ou sem resultados"}
        if nome == "wikimedia":
            from .. import midia
            res = midia.bancos._wikimedia("lighthouse", 3, guardada=False)  # teste de conexão: a resposta guardada não vale
            return {"ok": bool(res), "msg": f"{len(res)} resultado(s) de teste"}
        if nome in ("openrouter", "local"):  # a chamada mais barata possível: lista de modelos do provedor
            from ..llm import PROVEDORES
            base = PROVEDORES[nome][0] or c.get("local_llm_url") or "http://127.0.0.1:11434/v1"
            chave = c.get("openrouter_chave") if nome == "openrouter" else None
            if nome == "openrouter" and not chave:
                return {"ok": False, "msg": "sem chave"}
            try:
                r = requests.get(base.rstrip("/") + "/models", headers={"Authorization": f"Bearer {chave}"} if chave else {}, timeout=10)
            except requests.exceptions.ConnectionError:  # em português, sem o erro cru da biblioteca (achado T053)
                return {"ok": False, "msg": "o Ollama/LM Studio não está aberto neste PC" if nome == "local" else "sem conexão com o OpenRouter"}
            return {"ok": r.ok, "msg": f"respondeu ({len(r.json().get('data', []))} modelos)" if r.ok else f"recusou: HTTP {r.status_code}"}
        if nome in ("openai", "groq"):
            chave = c.get(f"{nome}_chave")
            if not chave:
                return {"ok": False, "msg": "sem chave"}
            url = "https://api.openai.com/v1/models" if nome == "openai" else "https://api.groq.com/openai/v1/models"
            r = requests.get(url, headers={"Authorization": f"Bearer {chave}"}, timeout=20)
            return {"ok": r.ok, "msg": f"chave aceita ({len(r.json().get('data', []))} modelos)" if r.ok else f"recusada: HTTP {r.status_code}"}
        if nome == "youtube":
            from ..midia.youtube import ytdlp
            r = ytdlp("--version", timeout=30)
            return {"ok": r.returncode == 0, "msg": f"yt-dlp {r.stdout.strip()}" if r.returncode == 0 else r.stderr[-150:]}
        if nome == "opencode":  # abre o motor do OpenCode Desktop e confere se o modelo escolhido existe; não pergunta nada
            from ..llm import OPENCODE_PADRAO, _opencode_exe
            r = subprocess.run([_opencode_exe(), "models"], capture_output=True, text=True, encoding="utf-8", errors="replace",
                               timeout=60, cwd=str(RAIZ), creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            modelos, m = r.stdout.split(), c.get("opencode_modelo") or OPENCODE_PADRAO
            if r.returncode != 0:
                return {"ok": False, "msg": (r.stderr or r.stdout).strip()[-150:] or f"código {r.returncode}"}
            return {"ok": m in modelos, "msg": f"{len(modelos)} modelos; {m} {'disponível' if m in modelos else 'não está na lista (escolha outro)'}"}
        if nome == "antigravity":  # o agy lista os modelos da conta; confere se o escolhido existe, sem perguntar nada
            from ..llm import _antigravity_exe
            r = subprocess.run([_antigravity_exe(), "models"], capture_output=True, text=True, encoding="utf-8", errors="replace",
                               timeout=90, cwd=str(RAIZ), creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            modelos, m = [l.split()[0] for l in r.stdout.splitlines() if l.strip() and "\t" in l], c.get("antigravity_modelo") or ""
            if r.returncode != 0 or not modelos:
                return {"ok": False, "msg": (r.stderr or r.stdout).strip()[-150:] or "o Antigravity não listou modelos (entre na conta)"}
            if not m:
                return {"ok": True, "msg": f"{len(modelos)} modelos; sem modelo escolhido vale o padrão do Antigravity"}
            return {"ok": m in modelos, "msg": f"{len(modelos)} modelos; {m} {'disponível' if m in modelos else 'não está na lista (escolha outro)'}"}
        if nome == "pollinations":  # só a lista de modelos: não gera imagem
            r = requests.get("https://image.pollinations.ai/models", timeout=15)
            return {"ok": r.ok, "msg": "no ar (respondeu sem gerar imagem)" if r.ok else f"recusou: HTTP {r.status_code}"}
        if nome == "gemini":
            chave = c.get("gemini_chave")
            if not chave:
                return {"ok": False, "msg": "sem chave"}
            r = requests.get("https://generativelanguage.googleapis.com/v1beta/models", headers={"x-goog-api-key": chave}, timeout=20)
            return {"ok": r.ok, "msg": f"chave aceita ({len(r.json().get('models', []))} modelos)" if r.ok else f"recusada: HTTP {r.status_code}"}
        if nome == "whisper":  # confere sem transcrever: Python da placa e o modelo já baixado
            from ..util import MODELOS_HUB, python_gpu
            python_gpu()
            modelo = c.get("whisper_modelo") or "openai/whisper-large-v3-turbo"
            ok = (MODELOS_HUB / ("models--" + modelo.replace("/", "--"))).is_dir()
            return {"ok": ok, "msg": f"{modelo} instalado; roda na placa de vídeo" if ok else f"{modelo} ainda não baixado (baixa na primeira transcrição)"}
        if nome == "fish":  # saldo da conta: não narra nada; prazo e modelo conferidos antes
            from ..voz.narracao import fish_liberada
            if motivo := fish_liberada():
                return {"ok": False, "msg": motivo.split(": ", 1)[-1]}
            r = requests.get("https://api.fish.audio/wallet/self/api-credit", headers={"Authorization": f"Bearer {c['fish_chave']}"}, timeout=20)
            if r.status_code == 401:
                return {"ok": False, "msg": "a Fish Audio recusou a chave"}
            credito = (r.json() or {}).get("credit") if r.ok else None
            return {"ok": r.ok, "msg": f"chave aceita · {c['fish_modelo']}" + (f" · saldo {credito}" if credito is not None else "") if r.ok
                    else f"a Fish Audio respondeu HTTP {r.status_code}"}
        if nome == "elevenlabs":  # lista as vozes da conta: não narra nada
            from ..voz.narracao import eleven_liberada, eleven_vozes
            if motivo := eleven_liberada():
                return {"ok": False, "msg": motivo.split(": ", 1)[-1]}
            return {"ok": True, "msg": f"chave aceita · {len(eleven_vozes())} voz(es) na conta · {c['eleven_modelo']}"}
        if nome == "google_tts":  # lista as vozes em português: não narra nada (não gasta cota)
            from ..voz.narracao import google_vozes
            try:
                n = len(google_vozes())
            except ValueError as e:
                return {"ok": False, "msg": str(e)}
            return {"ok": True, "msg": f"chave aceita · {n} vozes em português do Brasil · a cobrança só se confirma na primeira narração"}
        if nome == "edge":  # só confere se o pacote veio nesta versão: não narra nada
            from ..voz.narracao import edge_liberada
            motivo = edge_liberada()
            return {"ok": not motivo, "msg": motivo.split(": ", 1)[-1] if motivo else f"voz da nuvem instalada · {c.get('edge_voz')}"}
        if nome in ("ai33", "heygen"):
            return {"ok": False, "msg": "integração pendente: chave guardada, adaptador ainda não existe"}
    except Exception as e:
        from ..util import sem_chaves  # o erro do requests traz o endereço, e nele a chave (Pixabay ?key=...): nunca vai para a tela
        return {"ok": False, "msg": f"{type(e).__name__}: {sem_chaves(str(e))[:150]}"}
    raise ValueError("Serviço desconhecido.")


def _claude_ok() -> bool:
    from ..llm import _exe
    try:
        return bool(_exe())
    except Exception:
        return False


def _config_publica() -> dict:
    """Configuração para a tela de conexões: chaves nunca voltam inteiras, só se existem."""
    from ..voz.narracao import vozlab_ok
    c = cfg()
    out = {k: (bool(c.get(k)) if k in CHAVES else c.get(k)) for k in CONFIG_EDITAVEL}
    out["pasta_downloads_efetiva"] = str(pasta_downloads())
    out["status"] = {"claude": _claude_ok(), "vozlab": vozlab_ok(),
                     "pixabay": bool(c.get("pixabay_chave")), "pexels": bool(c.get("pexels_chave")),
                     "musicas": bool(c.get("pasta_musicas")) and Path(c["pasta_musicas"]).is_dir(),
                     "estilos_motion": motion_estilos.pasta().is_dir()}
    out["inteligencia"] = _inteligencia()
    from ..memoria_canal import canais
    out["canais"] = canais()  # seletor de canal da ideia do vídeo (memória do canal): as notas "Canal <nome>" do cofre
    return out


def _inteligencia() -> dict:
    """Tela 29: funções com a lista efetiva de IAs e o que cada uma precisa, as predefinições e os programas no PC."""
    from ..llm import (CLAUDE_SO_DO_APP, FUNCOES, PRESETS, SEM_ETAPA, ErroLLM, _antigravity_exe, claude_do_app, _codex_exe, _opencode_exe, cadeia_da_area, selo_cerebro)

    def tem(f):
        try:
            return bool(f())
        except ErroLLM:
            return False
    codex, antigravity = tem(_codex_exe), tem(_antigravity_exe)
    precisa = {"busca": ["web"], "visao": ["imagens"], "mimico": ["imagens", "escrever"]}
    return {"funcoes": [{"id": a, "nome": n, "precisa": precisa.get(a, []), "a_implementar": a in SEM_ETAPA,
                         "efetiva": [] if a in SEM_ETAPA or (a == "diretor" and not cfg().get("ia_diretor")) else cadeia_da_area(a)}
                        for a, n in FUNCOES.items()],
            "presets": PRESETS, "preset": cfg().get("ia_preset") or "",
            "selo": selo_cerebro(),  # o selo "é o cérebro" da abertura e da conversa (o texto sai daqui, testado)
            "programas": {"claude": (claude := _claude_ok()), "codex": codex, "antigravity": antigravity, "opencode": tem(_opencode_exe)},
            # nota (c) de um testador: só o claude.exe do app desktop, que não tem login próprio; a tela explica o que instalar
            "claude_so_do_app": CLAUDE_SO_DO_APP if not claude and claude_do_app() else None}


def _salvar_config(d: dict) -> dict:
    """Rota /api/config: grava as chaves permitidas (config_tela.salvar) e devolve a configuração da tela."""
    salvar_config_tela(d)
    return _config_publica()


def _receber_video(pasta: Path, nome: str, fluxo, tam: int) -> dict:
    ext = Path(unquote(nome)).suffix.lower()
    if ext not in VIDEO_OK:
        raise ValueError("Formato de vídeo não aceito (MP4, MOV, MKV, WEBM, AVI).")
    if not 10_000 < tam <= 20 * 2**30:
        raise ValueError("Arquivo vazio ou maior que 20 GB.")
    if _pid_vivo(pasta):
        raise ValueError("Espere a etapa atual terminar.")
    destino = pasta / "fonte"
    destino.mkdir(exist_ok=True)
    alvo, falta = destino / f"video{ext}.parcial", tam  # o vídeo anterior só sai depois que o novo chegou inteiro
    with open(alvo, "wb") as f:  # em blocos: vídeos de vários GB não passam pela memória
        while falta > 0:
            bloco = fluxo.read(min(8 * 2**20, falta))
            if not bloco:
                break
            f.write(bloco)
            falta -= len(bloco)
    if falta:
        alvo.unlink(missing_ok=True)
        raise ValueError("Envio interrompido.")
    for velho in destino.glob("video.*"):
        if velho != alvo:
            velho.unlink()
    alvo.replace(destino / f"video{ext}")
    _configurar(pasta, {"video_local": None, "video_url": None})
    return {"ok": True}


def _trocar_cena(pasta: Path, n: int, nome: str, conteudo: bytes, provedor: str = "usuario") -> dict:
    """Material próprio no lugar da mídia de uma cena. Só essa cena é renderizada de novo (a assinatura muda)."""
    if _pid_vivo(pasta):
        raise ValueError("Espere a etapa atual terminar.")
    arq = pasta / "midia" / "midia.json"
    midia = ler_json(arq, [])
    alvo = next((x for x in midia if x["n"] == n), None)
    if not alvo:
        raise ValueError("Cena não encontrada.")
    ext = Path(unquote(nome)).suffix.lower()
    meio = "foto" if ext in IMAGEM_OK else "video" if ext in VIDEO_OK else None
    if not meio:
        raise ValueError("Use uma imagem (JPG, PNG, WEBP) ou um vídeo (MP4, MOV...).")
    novo = edicao.pelo_conteudo(_receber_arquivo(pasta, f"midia/{n:03d}", "manual", nome, conteudo, IMAGEM_OK + VIDEO_OK, 500))
    fonte = (fonte_commons(nome) if provedor == "usuario" else None) or {
        "provedor": provedor, "titulo": Path(unquote(nome)).name, "autor": "você",
        "licenca": "material próprio" if provedor == "usuario" else "gerada por IA na sua conta", "pagina": ""}
    edicao.atualizar_midia(pasta, n, {"tipo": "proprio", "meio": meio, "arquivo": str(novo.relative_to(pasta)), "motion": None, "juiz": None,
                                      "fonte": fonte, **({} if provedor == "usuario" else {"do_lugar": "gerada"})})
    return {"ok": True}


def fonte_commons(nome: str) -> dict | None:
    """O arquivo trocado à mão com o nome de um arquivo da Wikimedia Commons ("1920px-<Autor>,_<Obra>.jpg") leva o
    autor e a licença de lá, não "você" (caso real, 18/11: foto de domínio público creditada a você). None = não é de lá."""
    import re
    from ..midia.bancos import _wiki_consulta, _wiki_itens
    titulo = re.sub(r"^\d+px-", "", Path(unquote(nome)).name).replace("_", " ").strip()
    if not re.search(r"\.(jpe?g|png|tiff?|webp)$", titulo, re.I) or len(titulo) < 8:
        return None
    try:
        dados = _wiki_consulta(dict(action="query", titles=f"File:{titulo}", prop="imageinfo", iiprop="url|extmetadata|size|mime",
                                    iiurlwidth=1920), f"arquivo|{titulo}")
        item = next(iter(_wiki_itens(dados or {})), None)
    except Exception:  # sem rede: fica como material próprio
        return None
    return {k: item.get(k) for k in ("provedor", "id", "pagina", "autor", "licenca")} | {"titulo": titulo} if item else None


def _segmentos(pasta: Path) -> dict:
    e = Projeto(pasta).entrada
    voz = ler_json(pasta / "audio" / "voz.json") or {}
    if e.get("legenda_edicao"):
        return {"segmentos": e["legenda_edicao"], "editada": True, "duracao": voz.get("duracao")}
    g = ler_json(pasta / "legenda" / "legenda_gpu.json")
    if not g:
        raise ValueError("Gere as legendas (etapa Áudio e legendas) antes de revisar.")
    pal = g["palavras"]
    return {"segmentos": [{"ini": pal[x[0]]["ini"], "fim": pal[x[-1]]["fim"], "texto": " ".join(pal[i]["t"] for i in x)} for x in g["grupos"]],
            "editada": False, "duracao": voz.get("duracao")}


def _salvar_skill(d: dict) -> dict:
    """Cópia própria de uma skill (tela 01b): ID novo, origem registrada; o original não muda."""
    from ..producao.roteiro import SKILLS_INFO
    from ..util import gravar_json, sha
    base = d.get("base")
    if base not in SKILLS_INFO:
        raise ValueError("Skill de origem desconhecida.")
    texto = str(d.get("instrucao") or "").strip()[:8000]
    if len(texto) < 20:
        raise ValueError("Escreva a instrução da cópia.")
    nome = str(d.get("nome") or SKILLS_INFO[base]["nome"] + " (minha)").strip()[:60]
    nova = {"id": "u" + sha(nome + texto)[:7], "base": base, "nome": nome, "instrucao": texto, "criada": time.strftime("%Y-%m-%d %H:%M")}
    arq = RAIZ / "biblioteca" / "skills.json"
    arq.parent.mkdir(exist_ok=True)
    gravar_json(arq, [x for x in (ler_json(arq, []) or []) if x["id"] != nova["id"]] + [nova])
    return nova


def _endereco_local(host: str) -> bool:
    """localhost, .local, IP privado/loopback, inclusive escrito como número ou hexa (2130706433, 0x7f000001, 127.1)."""
    import ipaddress
    import socket
    if not host or host in ("localhost",) or host.endswith((".local", ".localhost")):
        return True
    try:
        ip = ipaddress.ip_address(host.strip("[]"))
    except ValueError:
        try:
            ip = ipaddress.ip_address(socket.inet_aton(host))  # aceita as formas curtas e numéricas que o navegador também aceita
        except OSError:
            return False  # nome de site comum
    return ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_unspecified or ip.is_reserved


def _salvar_roteiro(pasta: Path, texto: str) -> dict:
    """Texto editado na tela vira o roteiro oficial e fica aprovado; etapas seguintes refazem pelo hash."""
    from ..util import gravar_json, sha
    if _pid_vivo(pasta):
        raise ValueError("Espere a etapa atual terminar antes de aprovar o roteiro.")
    texto = str(texto or "").strip()
    if len(texto) < 50:
        raise ValueError("Roteiro curto demais para narrar.")
    if len(texto) > TEXTOS["texto"]:  # o mesmo limite da etapa Tamanho (achado T011)
        raise ValueError(f"Roteiro com {len(texto):,} caracteres: o máximo é {TEXTOS['texto']:,}.".replace(",", "."))
    p = Projeto(pasta)
    dados = ler_json(pasta / "roteiro.json", {}) or {"titulo": p.entrada["titulo"], "fontes": [], "pendencias": []}
    if dados.get("blocos") and dados.get("texto") != texto:  # as ideias marcadas seguem o texto editado (antes ficavam com o velho, 02/12)
        from ..producao.roteiro import blocos_por_ideia
        novos = blocos_por_ideia(texto, [{"comeca_com": b.get("texto") or "", "ideia": b.get("ideia")} for b in dados["blocos"]])
        if novos:
            dados["blocos"] = novos
        else:
            dados.pop("blocos")  # a edição não deixou dois começos de ideia no lugar: vale a divisão por parágrafos
    dados.update(texto=texto, caracteres=len(texto), editado_na_tela=dados.get("texto") != texto)
    gravar_json(pasta / "roteiro.json", dados)
    (pasta / "roteiro.txt").write_text(texto, encoding="utf-8")
    h = sha(texto)
    reg = p.m["etapas"].setdefault("roteiro", {})
    reg.update(status="ok", hash_saida=h, hash_entrada=p.hash_ate("roteiro"))
    p.m.setdefault("aprovacoes", {})["roteiro"] = {"hash": h, "quando": time.strftime("%Y-%m-%d %H:%M:%S"), "por": "humano"}
    p.salvar()
    return {"caracteres": len(texto), "hash": h}

# ---------------- HTTP ----------------

class Handler(BaseHTTPRequestHandler):
    timeout = 300  # conexão parada 5 min (corpo prometido que nunca chega) é fechada em vez de prender uma linha do servidor

    def log_message(self, *a):  # silencioso
        pass

    def _json(self, dados, status=200):
        corpo = json.dumps(dados, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corpo)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(corpo)

    def _erro(self, msg, status=400):
        from ..util import sem_chaves
        m = re.match(r"(?:invalid literal for int\(\) with base 10|could not convert string to float): (.*)", str(msg))
        if m:  # erro cru do Python vira português (achado T009)
            msg = f"Valor inválido: {m.group(1)} não é um número."
        if self.command == "GET" and "text/html" in (self.headers.get("Accept") or "") and not self.path.startswith("/api/"):  # navegador: página, nunca JSON cru
            from html import escape
            corpo = ("<!doctype html><meta charset=utf-8><title>MOTOR MORPH</title>"
                     "<body style='font:16px system-ui;max-width:32em;margin:15vh auto;padding:0 1em'>"
                     f"<h1>Não deu para abrir esta página</h1><p>{escape(str(sem_chaves(msg)))}</p>"
                     "<p><a href=/nova>Voltar ao MOTOR MORPH</a></p>").encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(corpo)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return self.wfile.write(corpo)
        self._json({"erro": sem_chaves(msg)}, status)

    def _aviso_extensao(self):
        from . import rotas_navegador as nv
        try:
            tam = int(self.headers.get("Content-Length") or 0)
            caminho = urlparse(self.path).path
            if not 0 <= tam <= (4 * 2**20 if caminho.endswith("/rede") else 256 * 1024 if caminho.endswith("/adicionar") else 4096):
                raise ValueError("pedido grande demais")
            dados = json.loads(self.rfile.read(tam) or b"{}") or {}
            if not isinstance(dados, dict):
                raise ValueError("pedido inválido")
            if caminho.endswith("/continuar"):
                r = nv.continuar()
            elif caminho.endswith("/painel"):  # 0.4.0: o painel conta o que vê (caixa de texto, botão, erro) para o diagnóstico
                r = nv.painel(dados)
            elif caminho.endswith("/adicionar"):  # 0.4.0: a lista de prompts própria do painel entra na mesma fila
                r = nv.adicionar_lista(dados)
            elif caminho.endswith("/rede"):  # 0.5.0: o gravador da rede do site, para o mapa do Flow
                r = nv.rede(dados)
            elif caminho.endswith("/recusado"):  # 0.7.4: o site recusou o prompt; a cena não espera os 5 min
                r = nv.recusado(dados)
            else:
                r = nv.verificacao(str(dados.get("tipo") or ""))
            corpo, status = json.dumps(r, ensure_ascii=False).encode("utf-8"), 200
        except Exception as e:  # noqa: BLE001  pedido ruim = 400; o resto (disco, config) responde 500 em JSON, nunca conexão muda
            corpo = json.dumps({"erro": str(e)[:300]}, ensure_ascii=False).encode("utf-8")
            status = 400 if isinstance(e, (ValueError, AttributeError)) else 500
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corpo)))
        self._cors_externo()
        self.end_headers()
        self.wfile.write(corpo)

    def _receber_imagem(self):
        from urllib.parse import parse_qs
        q = parse_qs(urlparse(self.path).query)
        projeto, nome = (q.get("projeto") or [""])[0], (q.get("nome") or [""])[0]
        tam = int(re.sub(r"\D", "", self.headers.get("Content-Length") or "") or 0)
        fila = (q.get("fila") or [""])[0]  # resposta a um pedido da fila de imagens (midia.fila_externa)
        from .rotas_navegador import anotar_envio, drenar, recusa_envio, registrar_entrega
        corpo, ped = None, {}
        try:
            if fila:
                from ..midia.geracao import FILA_EXTERNA
                arq_ped = FILA_EXTERNA / f"{fila}.json"
                if re.fullmatch(r"[0-9a-f]{16}", fila) and not arq_ped.exists():  # a produção desistiu antes: guarda (11/12)
                    arq_ped = FILA_EXTERNA / "atrasadas" / f"{fila}.json"
                if not re.fullmatch(r"[0-9a-f]{16}", fila) or not arq_ped.exists():
                    raise ValueError("pedido da fila inválido")
            elif not re.fullmatch(r"[\w\-]+", projeto) or not (PASTA_PROJETOS / projeto / "projeto.json").exists():
                raise ValueError("projeto inválido")
            if not (fila or re.fullmatch(r"cena_\d{1,4}", nome)) or not 1000 < tam <= 200 * 2**20:
                raise ValueError("nome ou tamanho inválido")
            if motivo := recusa_envio(projeto, nome, fila):
                raise ValueError(motivo)
            corpo = self.rfile.read(tam)
            ext = receber_tipo(corpo)
            if not ext:
                raise ValueError("não é imagem PNG, JPG ou WEBP nem vídeo MP4 ou WEBM")
            if ext in IMAGEM_OK and tam > 30 * 2**20:
                raise ValueError("imagem grande demais (máximo 30 MB)")
            if fila:
                ped = ler_json(arq_ped) or {}  # lido antes de a fila apagar o pedido: o prompt vai para a galeria
                if (ext in IMAGEM_OK) == bool(ped.get("video")):
                    raise ValueError("o pedido da fila esperava " + ("vídeo" if ext in IMAGEM_OK else "imagem"))
                nome = fila
                (FILA_EXTERNA / "entregue").touch()  # a fila andou: o prazo de quem ainda espera conta daqui
                if arq_ped.parent.name == "atrasadas":  # o próximo pedido igual usa esta, sem gastar outra geração
                    from ..midia.geracao import guardar_atrasada
                    nome, ext = guardar_atrasada(fila, corpo, ext), ""
                elif pasta := ped.get("pasta"):  # prompt da lista própria do painel
                    from .rotas_navegador import salvar_da_lista
                    nome, ext = salvar_da_lista(fila, pasta, corpo, ext), ""
                else:
                    (FILA_EXTERNA / f"{fila}.parte").write_bytes(corpo)
                    (FILA_EXTERNA / f"{fila}.parte").replace(FILA_EXTERNA / (fila + ext))  # quem espera só vê a imagem inteira
            else:
                d = pasta_temp_imagens(projeto)
                for velho in d.glob(nome + ".*"):
                    velho.unlink()
                (d / (nome + ext)).write_bytes(corpo)
            registrar_entrega(q, fila, projeto, nome, ext, corpo, ped)
            anotar_envio("entregue", "" if fila else projeto, nome + ext,
                         ("para a pasta " + pasta + " em Downloads" if pasta else "para a produção") if fila else "para a cena")
            corpo_r, status = json.dumps({"ok": True, "arquivo": nome + ext}).encode(), 200
        except ValueError as e:
            if corpo is None:
                drenar(self.rfile, tam)
            anotar_envio("recusada", projeto, nome, str(e))
            corpo_r, status = json.dumps({"erro": str(e)}).encode(), 400
        self.send_response(status)
        self._cors_externo()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(corpo_r)))
        self.end_headers()
        self.wfile.write(corpo_r)

    def _vozlab(self, metodo: str, resto: list[str], corpo: bytes | None):
        """OmniVoice interno: motor, biblioteca de vozes e painel do próprio MOTOR MORPH (sem precisar do VozLab aberto)."""
        from ..voz.omnivoice.rotas import atender
        caminho = "/".join(resto)
        if not caminho.startswith(VOZLAB_PERMITIDO) or ".." in caminho:
            return self._erro("rota do OmniVoice não permitida", 403)
        try:
            return atender(self, metodo, resto, corpo)
        except RuntimeError as e:  # motor que não liga, falha na placa: a tela mostra o motivo
            return self._erro(str(e), 503)
        except ValueError as e:  # pedido recusado (sem autorização, voz que não existe, VozLab ausente)
            return self._erro(str(e), 400)

    def _projeto(self, nome: str) -> Path:
        if not re.fullmatch(r"[\w\-]+", nome):
            raise ValueError("Projeto inválido.")
        pasta = PASTA_PROJETOS / nome
        if not (pasta / "projeto.json").exists():
            raise FileNotFoundError(nome)
        return pasta

    def _bloqueado(self, caminho: str) -> bool:
        """Barra pedido que não veio da própria página do MOTOR MORPH (B06/S01 do relatório da Beta).
        Host errado = outro domínio apontando para 127.0.0.1 (DNS rebinding); Sec-Fetch-Site cross/same-site = outro site
        ou outra porta do localhost tentando acionar a API por <img>, <form> ou fetch. Programas locais sem navegador
        (atalho, MCP) não mandam esses cabeçalhos e continuam passando, como antes."""
        if (self.headers.get("Host") or "").lower() not in (f"127.0.0.1:{PORTA}", f"localhost:{PORTA}"):
            self._erro("endereço não permitido", 403)
            return True
        if caminho.startswith("/api/") and self.headers.get("Sec-Fetch-Site") in ("cross-site", "same-site"):
            self._erro("pedido de outro site bloqueado", 403)
            return True
        fora = cortes().get("fora") or ()  # versão distribuída sem uma área: as rotas dela e a tela clássica saem junto
        if fora and (caminho.strip("/") == "antigo" or (caminho.startswith("/api/") and caminho.split("/")[2:3] and caminho.split("/")[2] in fora)):
            self._erro("Esta função não faz parte desta versão.", 404)
            return True
        from .. import credencial  # auditoria do amigo: a API só com a credencial desta instalação
        if caminho.startswith("/api/") and not credencial.da_pagina(self.headers):
            self._erro("Pedido sem a credencial do MOTOR MORPH: abra o estúdio pelo atalho (a página traz a credencial).", 401)
            return True
        from ..opcionais import modulo  # login por assinatura
        lic = modulo("licenca")  # só a versão paga traz o login; sem a pasta (ou com a porta desligada) nada muda
        if lic and not lic.liberado(caminho):
            if caminho in ("/", "/chat", "/antigo", "/nova"):
                self.send_response(302)
                self.send_header("Location", "/conta")
                self.send_header("Content-Length", "0")
                self.end_headers()
            else:
                self._erro("Assinatura não conferida: abra http://127.0.0.1:%d/conta para entrar com a assinatura." % PORTA, 402)
            return True
        return False

    def do_GET(self):
        url = urlparse(self.path)
        origem = self.headers.get("Origin")
        if url.path in ("/api/navegador/pedidos", "/api/navegador/fila") and leitura_externa_ok(origem, self.headers.get("Sec-Fetch-Site")) and \
                _da_extensao(self.headers) and                (self.headers.get("Host") or "").lower() in (f"127.0.0.1:{PORTA}", f"localhost:{PORTA}"):  # a outra rota aberta: só lê
            from .rotas_navegador import pedidos_externos
            if url.path.endswith("/fila"):  # fila de imagens da produção em andamento (provedor "externo")
                from .rotas_navegador import fila_externa_lida
                corpo = json.dumps(fila_externa_lida(), ensure_ascii=False).encode("utf-8")
            else:
                q = _query(url.query)
                corpo = json.dumps(pedidos_externos(origem, (q.get("site") or [""])[0], (q.get("v") or [""])[0]), ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(corpo)))
            self.send_header("Cache-Control", "no-store")
            self._cors_externo()
            self.end_headers()
            return self.wfile.write(corpo)
        if url.path in ("/api/navegador/pedidos", "/api/navegador/fila") and leitura_externa_ok(origem, self.headers.get("Sec-Fetch-Site")):
            from .rotas_navegador import _CONTATO  # achado 1.2: a extensão bateu sem o código (versão velha ou código não colado)
            _CONTATO["sem_codigo"] = time.time()
        if self._bloqueado(url.path):
            return
        partes = [unquote(p) for p in url.path.strip("/").split("/") if p]
        try:
            if not _despachar(_ROTAS_GET, partes, self, url) and not _rota_extra("GET", partes, {k: v[-1] for k, v in _query(url.query).items()}, self):
                self._erro("não encontrado", 404)
        except FileNotFoundError:
            self._erro("não encontrado", 404)
        except ValueError as e:
            self._erro(str(e))
        except (ConnectionError, BrokenPipeError):
            pass
        except Exception as e:  # erro inesperado de uma área: a tela mostra o motivo em vez de "Failed to fetch"
            self._erro(f"{type(e).__name__}: {str(e)[:500]}", 500)

    def _cors_externo(self):
        origem = self.headers.get("Origin")
        if origem_externa_ok(origem):
            self.send_header("Access-Control-Allow-Origin", origem)
            self.send_header("Access-Control-Allow-Methods", "GET, POST")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Motor_MORPH-Extensao")
            self.send_header("Access-Control-Allow-Private-Network", "true")

    def do_OPTIONS(self):  # pré-autorização do navegador para o envio de imagens do ChatGPT/Flow
        self.send_response(204 if origem_externa_ok(self.headers.get("Origin")) else 403)
        self._cors_externo()
        self.end_headers()

    def do_POST(self):
        origem = self.headers.get("Origin")
        if urlparse(self.path).path == "/api/receber-imagem" and origem_externa_ok(origem) and _da_extensao(self.headers) and                 (self.headers.get("Host") or "").lower() in (f"127.0.0.1:{PORTA}", f"localhost:{PORTA}"):
            return self._receber_imagem()  # única rota aberta a sites externos: só grava imagem na pasta temporária
        if urlparse(self.path).path in ("/api/navegador/verificacao", "/api/navegador/continuar", "/api/navegador/painel",
                                        "/api/navegador/fila/adicionar", "/api/navegador/rede", "/api/navegador/recusado") and \
                origem_externa_ok(origem) and \
                _da_extensao(self.headers) and \
                (self.headers.get("Host") or "").lower() in (f"127.0.0.1:{PORTA}", f"localhost:{PORTA}"):
            return self._aviso_extensao()  # a extensão só pausa (aviso do site) ou tira a pausa que esse aviso pôs
        if self._bloqueado(urlparse(self.path).path):
            return
        # só aceita pedidos da própria página (bloqueia outros sites tentando mandar comandos)
        if origem and origem not in (f"http://127.0.0.1:{PORTA}", f"http://localhost:{PORTA}"):
            return self._erro("origem não permitida", 403)
        try:
            tam = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            tam = -1
        if tam < 0:
            return self._erro("tamanho do pedido inválido")
        partes = [unquote(p) for p in urlparse(self.path).path.strip("/").split("/") if p]
        if _despachar(_ROTAS_POST_CRU, partes, self, tam):
            return
        if tam > 20 * 2**20:  # pedido comum é JSON pequeno; arquivo grande só pelas rotas de envio (_ROTAS_POST_CRU)
            return self._erro("pedido grande demais", 413)
        try:
            dados = json.loads(self.rfile.read(tam) or b"{}")
        except ValueError:  # JSON quebrado ou texto fora de UTF-8: responde com erro em vez de derrubar o pedido
            return self._erro("JSON inválido")
        try:
            if not _despachar(_ROTAS_POST, partes, self, dados) and not _rota_extra("POST", partes, dados, self):
                self._erro("não encontrado", 404)
        except FileNotFoundError:
            self._erro("projeto não encontrado", 404)
        except ValueError as e:
            self._erro(str(e))
        except Exception as e:  # falha de serviço (GPU, VozLab): a tela mostra o motivo em vez de ficar sem resposta
            self._erro(f"{type(e).__name__}: {str(e)[:500]}", 500)

    def _arquivo(self, pasta: Path, rel: str):
        alvo = (pasta / rel).resolve()
        if pasta.resolve() not in alvo.parents or not alvo.is_file():
            return self._erro("não encontrado", 404)
        tamanho = alvo.stat().st_size
        tipo = mimetypes.guess_type(alvo.name)[0] or "application/octet-stream"
        if alvo.suffix in (".srt", ".txt", ".json"):
            tipo += "; charset=utf-8"
        ini, fim = 0, tamanho - 1
        faixa = re.match(r"bytes=(\d*)-(\d*)", self.headers.get("Range") or "")
        if faixa:  # o player de vídeo pede pedaços (para poder avançar e voltar)
            if faixa.group(1):
                ini = int(faixa.group(1))
                fim = int(faixa.group(2)) if faixa.group(2) else tamanho - 1
            else:
                ini = max(0, tamanho - int(faixa.group(2)))
            fim = min(fim, tamanho - 1)
            self.send_response(HTTPStatus.PARTIAL_CONTENT)
            self.send_header("Content-Range", f"bytes {ini}-{fim}/{tamanho}")
        else:
            self.send_response(200)
        self.send_header("Content-Type", tipo)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(fim - ini + 1))
        if "baixar" in (urlparse(self.path).query or ""):
            self.send_header("Content-Disposition", f'attachment; filename="{alvo.name}"')
        self.end_headers()
        with open(alvo, "rb") as f:
            f.seek(ini)
            resta = fim - ini + 1
            while resta > 0:
                bloco = f.read(min(1 << 20, resta))
                if not bloco:
                    break
                self.wfile.write(bloco)
                resta -= len(bloco)


# ---------------- tabelas de rotas (a primeira linha que casa atende; a ordem é a de antes) ----------------

def _casa(padrao: str, partes: list[str]) -> bool:
    """Padrão "a/*/b": segmento fixo ou "*" (qualquer um); "**" no fim aceita zero ou mais segmentos a mais."""
    seg = padrao.split("/") if padrao else []
    if seg[-1:] == ["**"]:
        seg = seg[:-1]
        if len(partes) < len(seg):
            return False
    elif len(partes) != len(seg):
        return False
    return all(s == "*" or s == p for s, p in zip(seg, partes))


def _despachar(tabela: list, partes: list[str], h, extra) -> bool:
    """Chama a função da primeira linha (padrão, função, *condições extras) que casa; False se nenhuma casou."""
    for padrao, fn, *condicoes in tabela:
        if _casa(padrao, partes) and all(c(partes) for c in condicoes):
            fn(h, partes, extra)
            return True
    return False


# GET: fn(h, partes, url)
def _get_raiz(h, partes, url):  # abre a interface nova (/nova); sem ela compilada, a anterior (/chat). A antiga continua em /antigo
    from .rotas_chat import NOVA
    h.send_response(302)
    h.send_header("Location", "/nova" if (NOVA / "index.html").is_file() else "/chat")
    h.send_header("Content-Length", "0")
    h.end_headers()


def _get_web(h, partes, url):
    corpo = (PAGINA.parent / partes[1]).read_bytes()  # logo e imagens da interface
    h.send_response(200)
    h.send_header("Content-Type", mimetypes.guess_type(partes[1])[0] or "application/octet-stream")
    h.send_header("Content-Length", str(len(corpo)))
    h.send_header("Cache-Control", "no-cache")  # telas em construção: sempre a versão nova
    h.end_headers()
    h.wfile.write(corpo)


def _get_estado(h, partes, url):
    h._json({"estilos": {k: v["nome"] for k, v in ESTILOS.items()}, "vozes": _vozes(), "etapas": ORDEM,
             "pixabay": bool(cfg().get("pixabay_chave")), "youtube": cfg().get("youtube_modo") if cfg().get("youtube") else None,
             "cfg_musicas": bool(cfg().get("pasta_musicas")) and Path(cfg()["pasta_musicas"]).is_dir(),
             "cfg": {"imagem_ia": cfg().get("imagem_ia")}})


def _get_projetos(h, partes, url):
    pastas = sorted((p for p in PASTA_PROJETOS.glob("*") if (p / "projeto.json").exists()), reverse=True)
    h._json([_resumo_seguro(p) for p in pastas])


def _get_motores_pessoais(h, partes, url):
    from ..opcionais import motores_pessoais as motores
    h._json(motores())


def _get_estilos_arte(h, partes, url):
    from ..estilos_arte import catalogo as cat_arte
    h._json(cat_arte())


def _get_skills(h, partes, url):
    from ..cerebro import catalogo
    copias = ler_json(RAIZ / "biblioteca" / "skills.json", []) or []
    h._json({**catalogo(), "copias": [{**c, "base": "motor_morph_nerd"} if c["base"] == "conferir" else c for c in copias]})


def _get_temp(h, partes, url):
    pasta = h._projeto(partes[2])
    d = pasta_temp_imagens(pasta.name)
    h._json({"pasta": str(d), "arquivos": sorted(f.name for f in d.iterdir())})


def _get_material(h, partes, url):
    q = _query(url.query)
    h._json(edicao.buscar_material((q.get("provedor") or [""])[0], (q.get("q") or [""])[0], (q.get("video") or ["0"])[0] == "1"))


def _get_musica(h, partes, url):
    c = (_query(url.query).get("caminho") or [""])[0]
    f = next((Path(m["caminho"]) for m in _musicas() if m["caminho"] == c), None)
    if not f:
        return h._erro("não encontrado", 404)
    h._arquivo(f.parent, f.name)


def _get_personagens(h, partes, url):  # Shorts: personagens importados e o padrão desta instalação
    from ..opcionais import personagem_padrao, personagens
    h._json({"personagens": personagens(), "padrao": personagem_padrao(), "disponivel": bool(personagens())})


def _get_motion_poster(h, partes, url):
    e = next((x for x in motion_estilos.catalogo() if x["id"] == partes[3] and x.get("poster")), None)
    if not e:
        return h._erro("não encontrado", 404)
    h._arquivo(Path(e["poster"]).parent, Path(e["poster"]).name)


_ROTAS_GET = [
    ("", _get_raiz),
    ("web/*", _get_web, lambda p: re.fullmatch(r"[\w\-]+\.[a-z0-9]+", p[1]) and (PAGINA.parent / p[1]).is_file()),
    ("api/estado", _get_estado),
    ("api/projetos", _get_projetos),
    ("api/projetos/*", lambda h, p, u: h._json(_detalhe(h._projeto(p[2])))),
    ("api/vozlab/**", lambda h, p, u: h._vozlab("GET", p[2:], None)),
    ("api/motores-pessoais", _get_motores_pessoais),
    ("api/estilos-arte", _get_estilos_arte),
    ("api/skills", _get_skills),
    ("api/projetos/*/registro", lambda h, p, u: h._json(edicao.registro_tecnico(h._projeto(p[2])))),
    ("api/projetos/*/historico-voz", lambda h, p, u: h._json(ler_json(h._projeto(p[2]) / "audio" / "historico.json", []) or [])),
    ("api/predefinicoes", lambda h, p, u: h._json(edicao.predefinicoes())),
    ("api/instrucoes", lambda h, p, u: h._json(edicao.instrucoes_salvas())),
    ("api/projetos/*/temp", _get_temp),
    ("api/projetos/*/historico", lambda h, p, u: h._json(edicao.historico(h._projeto(p[2])))),
    ("api/projetos/*/segmentos", lambda h, p, u: h._json(_segmentos(h._projeto(p[2])))),
    ("api/material", _get_material),
    ("api/musicas", lambda h, p, u: h._json(_musicas())),
    ("api/musica", _get_musica),
    ("api/config", lambda h, p, u: h._json(_config_publica())),
    ("api/versao", lambda h, p, u: h._json({"inicio": INICIO, "programa": str(PROGRAMA)})),
    ("api/personagens", _get_personagens),
    ("api/motion/estilos", lambda h, p, u: h._json(motion_estilos.catalogo())),
    ("api/motion/poster/*", _get_motion_poster),
    ("api/motion/guia/*", lambda h, p, u: h._json({"texto": motion_estilos.guia(p[3])})),
    # demonstração das funções da versão Pro (vídeo e imagens) e o diagrama animado do programa: arquivos do próprio programa
    ("vitrine/*/**", lambda h, p, u: h._arquivo(PROGRAMA / "motor_morph" / "web" / "vitrine", "/".join(p[1:]))),  # e vitrine/motores/
    ("arquitetura", lambda h, p, u: h._arquivo(PROGRAMA / "motor_morph" / "web" / "arquitetura", "index.html")),
    ("previa/*", lambda h, p, u: h._arquivo(RAIZ / "cache" / "previas", p[1]),  # pacote-: vitrine dos pacotes de motion
     lambda p: re.fullmatch(r"(leg_|pacote-)?[0-9a-f]{16}\.mp4", p[1])),
    ("arquivo/*/*/**", lambda h, p, u: h._arquivo(h._projeto(p[1]), "/".join(p[2:]))),
]


# POST com corpo cru (antes de ler o JSON): fn(h, partes, tam)
def _post_vozlab(h, partes, tam):  # corpo cru (JSON ou upload multipart) vai direto ao VozLab
    if tam > 310 * 1024 * 1024:  # o maior envio aceito é o pacote de vozes (300 MB): recusa antes de ler para a memória
        return h._erro("arquivo grande demais (máximo 300 MB)")
    h._vozlab("POST", partes[2:], h.rfile.read(tam))


def _post_mimico(h, partes, tam):  # vídeo de referência do Mímico: corpo cru, gravado em blocos
    from ..opcionais import exigir
    try:
        rotas = exigir("rotas_mimico")
    except RuntimeError as e:  # versão sem o Mímico: responde "não existe" (antes o erro derrubava o pedido sem resposta nenhuma)
        return h._erro(str(e), 404)
    try:
        h._json(rotas.receber(unquote(h.headers.get("X-Nome", "video.mp4")), h.rfile, tam))
    except ValueError as e:
        h._erro(str(e))


def _post_enviar_video(h, partes, tam):
    try:
        h._json(_receber_video(h._projeto(partes[2]), h.headers.get("X-Nome", "video.mp4"), h.rfile, tam))
    except (ValueError, FileNotFoundError) as e:
        h._erro(str(e))


def _post_trocar_cena(h, partes, tam):
    try:
        h._json(_trocar_cena(h._projeto(partes[2]), int(partes[4]), h.headers.get("X-Nome", "arquivo"), h.rfile.read(tam)))
    except (ValueError, FileNotFoundError) as e:
        h._erro(str(e))


def _post_avatar_personagem(h, partes, tam):
    try:
        pasta = h._projeto(partes[2])
        nome, corpo = h.headers.get("X-Nome", "arquivo"), h.rfile.read(tam)
        if partes[3] == "importar-avatar":
            alvo = _receber_arquivo(pasta, "avatar", "avatar", nome, corpo, VIDEO_OK, 2000)
            return h._json({"ok": True, "arquivo": f"avatar/{alvo.name}"})
        idx = re.sub(r"\D", "", h.headers.get("X-Indice", "0"))[:2] or "0"
        alvo = _receber_arquivo(pasta, "personagens", f"p{idx}", nome, corpo, IMAGEM_OK, 20)
        h._json({"ok": True, "arquivo": f"personagens/{alvo.name}"})
    except (ValueError, FileNotFoundError) as e:
        h._erro(str(e))


def _post_musica_miniatura(h, partes, tam):
    try:
        pasta = h._projeto(partes[2])
        nome, corpo = h.headers.get("X-Nome", "arquivo"), h.rfile.read(tam)
        if partes[3] == "importar-musica":
            from ..producao.montagem import EXT_MUSICA
            alvo = _receber_arquivo(pasta, "musica", None, nome, corpo, tuple(EXT_MUSICA), 100)
            _configurar(pasta, {"musica": str(alvo)})
            return h._json({"ok": True, "caminho": str(alvo)})
        alvo = _receber_arquivo(pasta, "miniatura", "propria", nome, corpo, IMAGEM_OK, 30)
        h._json({"ok": True, "arquivo": f"miniatura/{alvo.name}"})
    except (ValueError, FileNotFoundError) as e:
        h._erro(str(e))


def _post_importar_audio(h, partes, tam):
    try:
        h._json(_importar_audio(h._projeto(partes[2]), h.headers.get("X-Nome", "audio.wav"), h.rfile.read(tam)))
    except (ValueError, FileNotFoundError) as e:
        h._erro(str(e))


def _post_estilo_zip(h, partes, tam):  # Trazer estilo novo: .zip ou pasta (rotas_estilo_novo.py)
    from .rotas_estilo_novo import receber
    receber(h, tam)


_ROTAS_POST_CRU = [
    ("api/estilos/importar", _post_estilo_zip),
    ("api/vozlab/**", _post_vozlab),
    ("api/mimico/enviar", _post_mimico),
    ("api/projetos/*/enviar-video", _post_enviar_video),
    ("api/projetos/*/trocar-cena/*", _post_trocar_cena),
    ("api/projetos/*/importar-avatar", _post_avatar_personagem),
    ("api/projetos/*/foto-personagem", _post_avatar_personagem),
    ("api/projetos/*/importar-musica", _post_musica_miniatura),
    ("api/projetos/*/importar-miniatura", _post_musica_miniatura),
    ("api/projetos/*/importar-audio", _post_importar_audio),
]


# POST com JSON: fn(h, partes, dados)
def _post_retomar(h, partes, dados):
    forcar = _etapa_do_projeto(h._projeto(partes[2]), dados.get("forcar"))
    if forcar and forcar not in _etapas_validas(h._projeto(partes[2])):
        return h._erro("etapa inválida")
    _iniciar(partes[2], *(["--forcar", forcar] if forcar else []))
    h._json({"ok": True})


def _post_etapa(h, partes, dados):
    validas = _etapas_validas(h._projeto(partes[2]))
    ate = _etapa_do_projeto(h._projeto(partes[2]), dados.get("ate"))
    forcar = _etapa_do_projeto(h._projeto(partes[2]), dados.get("forcar")) or ate  # refazer desde esta etapa e seguir até "ate" (Narrar de novo no automático)
    if ate not in validas or forcar not in validas:
        return h._erro("etapa inválida")
    _iniciar(partes[2], "--ate", ate, *(["--forcar", forcar] if dados.get("refazer") else []))
    h._json({"ok": True})


def _post_config_projeto(h, partes, dados):
    _configurar(h._projeto(partes[2]), dados)
    h._json({"ok": True})


def _post_cancelar(h, partes, dados):
    h._projeto(partes[2])
    h._json({"ok": _cancelar(partes[2])})


def _post_motion_previa(h, partes, dados):
    arq = motion_estilos.previa(_campos({"motion": dados})["motion"], bool(dados.get("so_pronta")))
    h._json({"url": f"/previa/{arq.name}" if arq else None})


def _post_miniatura(h, partes, dados):
    pasta = h._projeto(partes[2])
    if ((ler_json(pasta / "projeto.json", {}) or {}).get("entrada") or {}).get("animado"):
        return h._erro("O vídeo 100% animado ainda não tem miniatura.")
    _configurar(pasta, {"miniatura_cfg": dados.get("miniatura_cfg") or {}})
    _iniciar(partes[2], "--so", "miniatura")
    h._json({"ok": True})


def _post_desligar(h, partes, dados):  # só o atalho usa, para trocar um servidor com código antigo
    h._json({"ok": True})
    threading.Timer(0.3, lambda: os._exit(0)).start()


def _post_config_modelos(h, partes, dados):  # só os modelos que o plano da conta tem hoje (a tela não mostra outro)
    from ..llm import modelos_da_conta
    h._json({"modelos": modelos_da_conta(str(dados.get("servico") or ""), novo=True)})


def _post_editar_cena(h, partes, dados, f):
    pasta = h._projeto(partes[2])
    if _pid_vivo(pasta):
        return h._erro("Espere a etapa atual terminar.")
    h._json(f(pasta, int(partes[4]), dados))


def _post_abrir_temp(h, partes, dados):
    pasta = h._projeto(partes[2])
    os.startfile(str(pasta_temp_imagens(pasta.name)))
    h._json({"ok": True})


def _post_instrucoes_externas(h, partes, dados):
    arq = edicao.instrucoes_externas(h._projeto(partes[2]), dados)
    h._json({"arquivo": f"saida/{arq.name}"})


def _post_estilos_arte_copia(h, partes, dados):
    from ..estilos_arte import salvar_copia
    h._json(salvar_copia(dados))


def _post_legenda_previa(h, partes, dados):
    arq = edicao.previa_legenda(_campos({"legenda_cfg": dados})["legenda_cfg"])
    h._json({"url": f"/previa/{arq.name}"})


def _post_previa_mixagem(h, partes, dados):
    arq = edicao.previa_mixagem(h._projeto(partes[2]))
    h._json({"url": f"/arquivo/{partes[2]}/montagem/{arq.name}?t={int(time.time())}"})


def _post_ritmo(h, partes, dados):  # prévia: normaliza e devolve avisos de combinação impossível
    try:
        c, avisos = validar_ritmo(dict(dados or {}))
    except (TypeError, ValueError):
        return h._erro("Configuração de motion e ritmo inválida.")
    h._json({"ritmo": c, "avisos": avisos})


def _post_abrir_pasta(h, partes, dados):
    pasta = h._projeto(dados.get("nome", "")) / "saida"
    os.startfile(str(pasta)) if pasta.exists() else None
    h._json({"ok": pasta.exists()})


_ROTAS_POST = [
    ("api/projetos", lambda h, p, d: h._json({"nome": _novo(d)}, 201)),
    ("api/projetos/*/retomar", _post_retomar),
    ("api/projetos/*/etapa", _post_etapa),
    ("api/projetos/*/config", _post_config_projeto),
    ("api/projetos/*/usar-narracao", lambda h, p, d: h._json(_usar_narracao(h._projeto(p[2]), d))),
    ("api/projetos/*/roteiro", lambda h, p, d: h._json(_salvar_roteiro(h._projeto(p[2]), d.get("texto")))),
    ("api/projetos/*/cancelar", _post_cancelar),
    ("api/motion/previa", _post_motion_previa),
    ("api/projetos/*/miniatura", _post_miniatura),
    ("api/projetos/*/exportar", lambda h, p, d: h._json(_exportar(h._projeto(p[2]), d))),
    ("api/config", lambda h, p, d: h._json(_salvar_config(d))),
    ("api/desligar", _post_desligar),
    ("api/config/testar", lambda h, p, d: h._json(_testar_servico(str(d.get("servico") or "")))),
    ("api/config/modelos", _post_config_modelos),
    ("api/projetos/*/cena/*", lambda h, p, d: _post_editar_cena(h, p, d, edicao.salvar_cena)),
    ("api/projetos/*/usar-material/*", lambda h, p, d: _post_editar_cena(h, p, d, edicao.usar_material)),
    ("api/projetos/*/importar-temp", lambda h, p, d: h._json(_importar_temp(h._projeto(p[2])))),
    ("api/projetos/*/limpar-temp", lambda h, p, d: h._json(_limpar_temp(h._projeto(p[2])))),
    ("api/projetos/*/abrir-temp", _post_abrir_temp),
    ("api/projetos/*/aprovar-storyboard", lambda h, p, d: h._json(edicao.aprovar_storyboard(h._projeto(p[2])))),
    ("api/projetos/*/instrucoes-externas", _post_instrucoes_externas),
    ("api/projetos/*/renomear", lambda h, p, d: h._json(edicao.renomear(h._projeto(p[2]), d.get("titulo")))),
    ("api/projetos/*/duplicar", lambda h, p, d: h._json({"nome": edicao.duplicar(h._projeto(p[2]))})),
    ("api/projetos/*/arquivar", lambda h, p, d: h._json(edicao.arquivar(h._projeto(p[2]), d.get("arquivar", True)))),
    ("api/projetos/*/salvar-predefinicao", lambda h, p, d: h._json(edicao.salvar_predefinicao(d, Projeto(h._projeto(p[2])).entrada))),
    ("api/predefinicoes/remover", lambda h, p, d: h._json(edicao.remover_predefinicao(str(d.get("id") or "")))),
    ("api/instrucoes", lambda h, p, d: h._json(edicao.salvar_instrucao(d))),
    ("api/instrucoes/remover", lambda h, p, d: h._json(edicao.remover_instrucao(str(d.get("nome") or "")))),
    ("api/sugerir-tom", lambda h, p, d: h._json(edicao.sugerir_tom([str(x) for x in (d.get("referencias") or [])], str(d.get("briefing") or "")))),
    ("api/ler-srt", lambda h, p, d: h._json(edicao.ler_srt(str(d.get("texto") or "")[:2_000_000]))),
    ("api/estilos-arte/copia", _post_estilos_arte_copia),
    ("api/skills/copia", lambda h, p, d: h._json(_salvar_skill(d))),
    ("api/legenda/previa", _post_legenda_previa),
    ("api/projetos/*/previa-mixagem", _post_previa_mixagem),
    ("api/ritmo", _post_ritmo),
    ("api/abrir-pasta", _post_abrir_pasta),
]


def pasta_downloads() -> Path:
    """Pasta Downloads real do Windows (pode ter sido movida para outro disco)."""
    if cfg().get("pasta_downloads"):
        return Path(cfg()["pasta_downloads"])
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Explorer\Shell Folders") as k:
            return Path(winreg.QueryValueEx(k, "{374DE290-123F-4565-9164-39C4925E467B}")[0])
    except OSError:
        return Path.home() / "Downloads"


RE_BAIXADA = re.compile(r"motor_morph__([\w\-]+)__(cena_\d{1,4})(?: \(\d+\))?\.(png|jpe?g|webp|mp4|webm|mov)$", re.I)  # vídeo do Flow também


def coletar_downloads() -> int:
    """Move imagens baixadas do ChatGPT/Flow (nome motor_morph__<projeto>__cena_NN) para a pasta temporária do projeto."""
    import shutil
    movidas = 0
    try:
        arquivos = list(pasta_downloads().glob("motor_morph__*"))
    except OSError:
        return 0
    for f in arquivos:
        m = RE_BAIXADA.match(f.name)
        if not m or not (PASTA_PROJETOS / m.group(1) / "projeto.json").exists():
            continue
        try:
            if time.time() - f.stat().st_mtime < 1.5:  # ainda sendo gravado
                continue
            d = pasta_temp_imagens(m.group(1))
            for velho in d.glob(m.group(2) + ".*"):
                velho.unlink()
            shutil.move(str(f), str(d / f"{m.group(2)}.{m.group(3).lower().replace('jpeg', 'jpg')}"))  # move entre discos (D: → C:)
            movidas += 1
        except OSError:
            pass  # arquivo preso pelo navegador: tenta na próxima volta
    return movidas


def _vigiar_downloads() -> None:
    while True:
        coletar_downloads()
        time.sleep(2)


NAVEGADORES_APP = (r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe",
                   r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                   r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
                   r"C:\Program Files\Google\Chrome\Application\chrome.exe")


def tamanho_da_janela(largura_tela: int, altura_tela: int) -> tuple[int, int]:
    """Tamanho da janela que cabe na tela (sobra para a barra de tarefas), entre 800x600 e 1500x1080."""
    return max(800, min(1500, largura_tela - 40)), max(600, min(1080, altura_tela - 80))


def abrir_janela(url: str) -> None:
    """Janela própria do MOTOR MORPH: modo aplicativo do Chromium (sem barra de endereço nem abas), com perfil separado
    para não se misturar com o navegador do dia a dia. Sem nenhum Chromium instalado, abre no navegador padrão."""
    candidatos = [cfg().get("janela_navegador"), os.path.join(os.environ.get("LOCALAPPDATA", ""),
                  r"BraveSoftware\Brave-Browser\Application\brave.exe"), *NAVEGADORES_APP]
    exe = next((c for c in candidatos if c and Path(c).is_file()), None)
    if not exe:
        webbrowser.open(url)
        return
    perfil = RAIZ / "cache" / "janela"
    try:  # notebook: a janela fixa de 1500x1080 ficava cortada
        import ctypes
        largura, altura = tamanho_da_janela(ctypes.windll.user32.GetSystemMetrics(0), ctypes.windll.user32.GetSystemMetrics(1))
    except Exception:
        largura, altura = 1500, 1080
    subprocess.Popen([exe, f"--app={url}", f"--user-data-dir={perfil}", f"--window-size={largura},{altura}", "--no-first-run",
                      "--no-default-browser-check", "--disable-features=Translate"], close_fds=True)


def _servidor_antigo() -> bool:
    """O servidor ligado é mais velho que o código: seguraria o código antigo na memória (ImportError depois de atualizar)."""
    import urllib.error
    import urllib.request
    try:
        from ..credencial import cabecalho
        inicio = json.load(urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{PORTA}/api/versao", headers=cabecalho()),
                                                  timeout=10))["inicio"]
    except urllib.error.HTTPError as e:  # só o 404 prova servidor de antes desta verificação; servidor ocupado (timeout) não é derrubado
        return e.code == 404
    except Exception:  # noqa: BLE001
        return False
    return any(f.stat().st_mtime > inicio for p in (PROGRAMA / "motor_morph", PROGRAMA / "gpu", PROGRAMA / "motor_html") for f in p.rglob("*")
               if f.suffix in (".py", ".pyc", ".pyd", ".mjs", ".js", ".html") and not {"node_modules", "__pycache__"} & set(f.parts))


def _cabecalho_local() -> dict:
    from ..credencial import cabecalho
    return cabecalho()


def _desligar_servidor() -> bool:
    """Pede ao servidor antigo para sair (produção em andamento roda em processo próprio e continua). True se a porta liberou."""
    import socket
    import urllib.request
    try:
        urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{PORTA}/api/desligar", data=b"{}", method="POST",
                                                      headers={"Content-Type": "application/json", **_cabecalho_local()}), timeout=3)
    except Exception:
        pass
    for _ in range(20):
        time.sleep(0.5)
        with socket.socket() as s:
            if s.connect_ex(("127.0.0.1", PORTA)) != 0:
                return True
    return False


def _fechar_vencidos_sempre() -> None:
    """De hora em hora: projeto com vídeo pronto há 3 dias sem o OK fecha sozinho (rotas_pastas.fechar_vencidos)."""
    import time
    from .rotas_pastas import fechar_vencidos
    while True:
        try:
            for nome in fechar_vencidos():
                print(f"MOTOR MORPH: {nome} estava pronto havia 3 dias sem o OK e foi fechado (ficou só a exportação).", flush=True)
        except Exception as e:  # noqa: BLE001
            print(f"MOTOR MORPH: o fechamento automático falhou nesta volta: {e}", flush=True)
        time.sleep(3600)


def main(abrir: bool = True) -> None:
    import socket
    global PORTA
    from . import porta as _porta
    PASTA_PROJETOS.mkdir(exist_ok=True)
    base = PORTA

    def livre(p):
        with socket.socket() as s:
            s.settimeout(0.3)  # porta fechada leva 2 s para recusar no Windows; quem escuta responde na hora
            return s.connect_ex(("127.0.0.1", p)) != 0
    PORTA, estado = _porta.escolher(base, livre, lambda p: _porta.e_minha(p, PROGRAMA))  # PORTA vale antes de qualquer chamada abaixo
    if estado is None:
        raise SystemExit(f"MOTOR MORPH: as portas {base} a {base + _porta.TENTATIVAS - 1} estão ocupadas; feche um dos programas e tente de novo.")
    url = f"http://127.0.0.1:{PORTA}/"
    if PORTA != base:
        print(f"A porta {base} já está com outra instalação do MOTOR MORPH (ou outro programa). Abrindo esta em {url} e deixando a outra como está.", flush=True)
    ligado = estado == "minha"
    if ligado and _servidor_antigo():  # código atualizado depois que o servidor ligou: troca (ABRIR_ESTUDIO.bat e atalho da Beta)
        ligado = not _desligar_servidor()
    if ligado:  # o MOTOR MORPH já está rodando: só abre a janela
        print(f"MOTOR MORPH já está ligado em {url}; abrindo a janela.", flush=True)
        if abrir:
            abrir_janela(url)  # a raiz leva à interface nova (/nova), decisão de 01/12; a anterior segue em /chat
        return
    from ..util import limitar_recursos
    if (lim := limitar_recursos()):
        print(f"MOTOR MORPH: {lim}.", flush=True)
    srv = ThreadingHTTPServer(("127.0.0.1", PORTA), Handler)
    threading.Thread(target=_vigiar_downloads, daemon=True).start()
    threading.Thread(target=_fechar_vencidos_sempre, daemon=True).start()
    print(f"MOTOR MORPH aberto em {url}  (feche esta janela para desligar)", flush=True)
    if abrir:
        threading.Timer(0.8, lambda: abrir_janela(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
