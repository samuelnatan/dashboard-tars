# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Rotas da área Revisão e entrega (telas 06, 07, 15, 22 e 24): /api/entrega/...

Tarefas demoradas (conferência Q01, exportação com verificação Q02, ajuste de texto da miniatura) rodam em
uma linha de execução do servidor; o estado fica em arquivo do projeto e aparece também na Fila (N04).
Trabalho de GPU passa pela trava compartilhada (uma tarefa pesada por vez).
"""
from __future__ import annotations

import base64
import re
import shutil
import subprocess
import threading
import time
from pathlib import Path

from ..util import (PLACAS, TRAVA_GPU, TravaGPU, matar_arvore, codificador, exigir_placa, ffmpeg_exe, gravar_json, info_video,
                    ler_json, prazo_video)
from .. import pc_fraco

QUALIDADES = {"rascunho": "8M", "recomendada": None, "alta": "24M"}  # recomendada = o arquivo da montagem, sem recodificar
_TAREFAS: dict = {}  # (projeto, tipo) -> {"estado", "mensagem", "progresso", "proc"?}
_LOCK = threading.Lock()


# ---------------- campos do projeto (validação na fronteira) ----------------

def campos(d: dict, out: dict) -> None:
    if "revisao_obs" in d:
        out["revisao_obs"] = str(d["revisao_obs"] or "")[:1000]
    if "revisao_aprovada" in d:  # versão aprovada = sha do vídeo montado; outro vídeo exige nova aprovação
        v = str(d["revisao_aprovada"] or "")
        if v and not re.fullmatch(r"[0-9a-f]{8,64}", v):
            raise ValueError("Versão aprovada inválida.")
        out["revisao_aprovada"] = v or None
    if "exportacao" in d:
        x = dict(d["exportacao"] or {})
        if (x.get("qualidade") or "recomendada") not in QUALIDADES or (x.get("codec") or "h264") not in ("h264", "hevc"):
            raise ValueError("Qualidade ou codificação inválida.")
        out["exportacao"] = {"nome": str(x.get("nome") or "")[:120], "pasta": str(x.get("pasta") or "").strip().strip('"')[:400],
                             "qualidade": x.get("qualidade") or "recomendada", "codec": x.get("codec") or "h264",
                             **{k: bool(x.get(k, k != "wav")) for k in ("srt", "creditos", "wav", "preservar", "miniaturas")}}


# ---------------- tarefas em segundo plano ----------------

def _tarefa(nome: str, tipo: str, fn, *args) -> dict:
    with _LOCK:
        t = _TAREFAS.get((nome, tipo))
        if t and t["estado"] == "rodando":
            raise ValueError("Esta tarefa já está em andamento.")
        t = _TAREFAS[(nome, tipo)] = {"estado": "rodando", "mensagem": "Na fila da placa de vídeo…", "progresso": 0, "inicio": time.time()}

    def correr():
        try:
            r = fn(t, *args)
            t.update(estado="pronto", progresso=100, resultado=r, mensagem=t.get("fim") or "Concluído.")
        except Exception as e:
            t.update(estado="cancelado" if t.get("cancelar") else "falhou", mensagem=f"{str(e)[:300]}")
    threading.Thread(target=correr, daemon=True).start()
    return {"ok": True}


def _publico(t: dict | None) -> dict | None:
    return {k: v for k, v in t.items() if k != "proc"} if t else None


# ---------------- Q01: revisão ----------------

def _revisar(t, pasta: Path, ia: bool, qc: bool):
    from ..producao.qualidade import conferir
    t["mensagem"] = "Conferindo medidas locais e quadros em dúvida…"
    r = conferir(pasta, ia=ia, qc=qc)
    if r["estado"] != "pronto":
        raise RuntimeError(r.get("erro") or "a conferência falhou")
    t["fim"] = f"{len(r['achados'])} achado(s)."


def _estado_revisao(nome: str, pasta: Path) -> dict:
    from ..producao.qualidade import CATEGORIAS, arquivo
    q = ler_json(arquivo(pasta)) or {}
    rel = ler_json(pasta / "saida" / "relatorio.json") or {}
    if q.get("video_sha") and rel.get("sha") and q["video_sha"] != rel["sha"]:
        q["desatualizada"] = True  # vídeo mudou depois da conferência
    return {**q, "rotulos": dict(CATEGORIAS), "video_sha": rel.get("sha"), "tarefa": _publico(_TAREFAS.get((nome, "revisao")))}


# ---------------- Q02: exportar e verificar ----------------

def _exportar(t, pasta: Path, d: dict):
    from .web import _exportar as copiar, video_final
    saida = pasta / "saida"
    video = video_final(pasta) or saida / "video_final.mp4"  # o Short com personagem grava short_personagem.mp4 (T034)
    x = {"qualidade": "recomendada", "codec": "h264", **d}
    origem = video
    if x["qualidade"] != "recomendada" or x["codec"] != "h264":  # recodifica só quando o pedido muda o arquivo, sempre na placa (AMF/NVENC)
        origem = pasta / "exportacao" / f"video_{x['qualidade']}_{x['codec']}.mp4"
        origem.parent.mkdir(exist_ok=True)
        taxa = QUALIDADES[x["qualidade"]] or "16M"
        with TravaGPU("exportação: codificar na placa"):
            fraco = pc_fraco.ligado()  # modo PC fraco: o chip de vídeo do PC ou o processador, com o quadro na memória comum
            t["mensagem"] = f"Codificando no {pc_fraco.gravador(x['codec'])['nome']}…" if fraco else f"Codificando na placa de vídeo ({PLACAS[exigir_placa()]['nome']})…"
            cmd = [ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-hwaccel", "d3d11va", *([] if fraco else ["-hwaccel_output_format", "d3d11"]),
                   "-i", str(video), *codificador(x["codec"]), "-b:v", taxa, "-maxrate", taxa, "-c:a", "copy",
                   "-movflags", "+faststart", str(origem)]
            t["proc"] = p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            try:  # prazo (auditoria 11/12): o codificador pendurado segurava a placa sem fim
                err = p.communicate(timeout=prazo_video(video, vezes=3, minimo=600))[1]
            except subprocess.TimeoutExpired:
                matar_arvore(p)
                raise RuntimeError("O codificador da placa parou de responder e foi encerrado: tente exportar de novo; "
                                   "se repetir, reinicie o PC (o driver da placa de vídeo pode ter travado).") from None
            if t.get("cancelar"):
                raise RuntimeError("Exportação cancelada.")
            if p.returncode:
                raise RuntimeError(f"codificador da placa falhou: {err.decode('utf-8', 'replace')[-300:]}")
        t["progresso"] = 50
    t["mensagem"] = "Copiando arquivos…"
    r = copiar(pasta, x, video=origem)  # a versão recodificada vai no lugar do vídeo da montagem, sem sobrescrever nada
    destino = Path(r["arquivos"][0])
    if x.get("preservar"):  # manifesto do projeto junto da entrega (os arquivos de mídia continuam na pasta do projeto)
        alvo = destino.with_name(destino.stem + " - projeto.json")
        shutil.copy2(pasta / "projeto.json", alvo)
        r["arquivos"].append(str(alvo))
    t.update(progresso=75, mensagem="Conferindo o arquivo exportado (decodificação na GPU)…")
    with TravaGPU("exportação: conferir MP4"):
        info = info_video(destino)
    rel = ler_json(saida / "relatorio.json") or {}
    esperado = (rel.get("video") or {}).get("duracao") or 0
    verif = {"decodifica": info["ok"] and not info.get("sem_decodificar"), "duracao_ok": abs(info["duracao"] - esperado) <= 0.1,
             "resolucao_ok": (info["largura"], info["altura"]) in ((1920, 1080), (1080, 1920)), "tem_audio": info["tem_audio"],
             "creditos": any(a.endswith("creditos e fontes.md") for a in r["arquivos"]) or not x.get("creditos")}
    res = {**r, "verificacao": verif, "info": {k: info[k] for k in ("duracao", "largura", "altura", "fps")}, "quando": time.strftime("%Y-%m-%d %H:%M")}
    gravar_json(pasta / "exportacao" / "ultima.json", res)
    if not all(verif.values()):
        raise RuntimeError("Exportado, mas reprovado na conferência: " + ", ".join(k for k, v in verif.items() if not v))
    t["fim"] = f"Exportado e conferido em {r['pasta']}"
    return res


# ---------------- Q03: miniatura ----------------

def _ajustar_texto(t, pasta: Path, i: int, texto: str):
    from ..producao.miniatura import recompor
    from ..projeto import Projeto
    t["mensagem"] = "Compondo na placa de vídeo…"
    return recompor(Projeto(pasta), i, texto)


def _referencia(pasta: Path, d: dict) -> dict:
    from .web import IMAGEM_OK, _receber_arquivo
    m = re.match(r"data:[^;]+;base64,(.*)", str(d.get("dados") or ""), re.S)
    if not m:
        raise ValueError("Imagem de referência inválida.")
    for velho in (pasta / "miniatura").glob("referencia.*") if (pasta / "miniatura").exists() else []:
        velho.unlink()
    alvo = _receber_arquivo(pasta, "miniatura", "referencia", str(d.get("arquivo") or "ref.jpg"), base64.b64decode(m.group(1)), IMAGEM_OK, 15)
    return {"ok": True, "arquivo": f"miniatura/{alvo.name}"}


def _miniaturas(nome: str, pasta: Path) -> dict:
    from ..config import cfg
    ref = next(iter(sorted((pasta / "miniatura").glob("referencia.*"))), None) if (pasta / "miniatura").exists() else None
    propria = next(iter(sorted((pasta / "miniatura").glob("propria.*"))), None) if (pasta / "miniatura").exists() else None
    return {"propostas": ler_json(pasta / "miniatura" / "miniaturas.json", []) or [], "referencia": f"miniatura/{ref.name}" if ref else None,
            "propria": f"miniatura/{propria.name}" if propria else None, "gerador": cfg().get("imagem_ia") or "pollinations",
            "tarefa": _publico(_TAREFAS.get((nome, "miniatura")))}


# ---------------- N04: fila ----------------

def _fila() -> dict:
    from .web import PASTA_PROJETOS, _resumo
    ps = [_resumo(p) for p in sorted(PASTA_PROJETOS.iterdir()) if (p / "projeto.json").exists()] if PASTA_PROJETOS.exists() else []
    ps = [p for p in ps if not p["arquivado"]]
    tarefas = [{"projeto": n, "tipo": tp, **_publico(t)} for (n, tp), t in _TAREFAS.items() if t["estado"] == "rodando"]
    from ..util import soltar_trava_orfa
    soltar_trava_orfa()  # dono morto = placa livre (T038)
    dono = ler_json(TRAVA_GPU / "dono.json") if TRAVA_GPU.exists() else None
    from ..pc_fraco import ligado
    from ..requisitos import aviso_placa, placa_ok
    return {"projetos": ps, "tarefas": tarefas,
            "gpu": {"fora_do_minimo": not placa_ok() and not ligado(), "pc_fraco": ligado(), "aviso": None if placa_ok() else aviso_placa(), "ocupada": bool(dono), "tarefa": (dono or {}).get("tarefa"), "quem": (dono or {}).get("projeto"),
                    "desde_s": round(time.time() - float(dono.get("inicio") or time.time())) if dono else None}}


# ---------------- roteamento ----------------

def GET(partes, dados, h):
    if partes[:2] != ["api", "entrega"] or len(partes) < 3:
        return None
    if partes[2] == "fila":
        return _fila()
    if len(partes) == 4 and partes[2] == "revisao":
        return _estado_revisao(partes[3], h._projeto(partes[3]))
    if len(partes) == 4 and partes[2] == "exportacao":
        pasta = h._projeto(partes[3])
        return {"ultima": ler_json(pasta / "exportacao" / "ultima.json"), "tarefa": _publico(_TAREFAS.get((partes[3], "exportacao")))}
    if len(partes) == 4 and partes[2] == "miniaturas":
        return _miniaturas(partes[3], h._projeto(partes[3]))
    if partes[2] == "variacoes":  # o que dá para escolher a dedo no passo do Motion
        from ..motion import coreografia
        return {"coreografias": list(coreografia.repertorio()), "animacoes": coreografia.desenhaveis()}
    if len(partes) == 4 and partes[2] == "sorteio":  # coreografias e animações de overlay sorteadas para este vídeo
        from ..motion.coreografia import sorteio_do_video
        return sorteio_do_video(h._projeto(partes[3]))
    return None


def idiomas_do_video(pasta, pedidos) -> dict:
    """Entrega › Outros idiomas: grava a escolha no projeto e começa `motor_morph idiomas <projeto>` (voz, legenda e textos
    do motion no idioma; a mídia é a mesma). Só para vídeo longo produzido em blocos e já montado."""
    from ..producao import blocos
    from ..shorts.idiomas import IDIOMAS
    from ..projeto import Projeto
    from .web import _configurar, _iniciar
    pedidos = [str(x) for x in (pedidos or []) if x != "pt"]
    if not pedidos or any(x not in IDIOMAS for x in pedidos):
        raise ValueError("Escolha inglês ou espanhol.")
    p = Projeto(pasta)
    if p.entrada.get("formato") == "9:16" or p.entrada.get("modo") in ("cortes", "recorte"):
        raise ValueError("Aqui é só para vídeo longo. No Short com personagem os idiomas ficam na tela do Short.")
    bs = blocos.ler(p)
    if not bs or any(b.get("estado") != "pronto" for b in bs) or not (pasta / "saida" / "video_final.mp4").exists():
        raise ValueError("Termine o vídeo em português primeiro (produção em blocos, vídeo montado).")
    _configurar(pasta, {"idiomas": ["pt", *pedidos]})
    _iniciar(pasta.name, "--idiomas", ",".join(pedidos), comando="idiomas")
    return {"ok": True, "idiomas": pedidos}


def POST(partes, dados, h):
    if partes[:2] != ["api", "entrega"] or len(partes) != 3:
        return None
    acao = partes[2]
    if acao == "escolher-pasta":  # janela nativa do Windows para escolher a pasta (a página não acessa o disco). Não depende
        import tkinter as tk      # de projeto: Ajustes escolhe a pasta de músicas e a Downloads mesmo sem nenhum (auditoria)
        from tkinter import filedialog
        raiz = tk.Tk()
        raiz.withdraw()
        raiz.attributes("-topmost", True)
        escolhida = filedialog.askdirectory(parent=raiz, title=str(dados.get("titulo") or "Pasta de destino do vídeo")[:80])
        raiz.destroy()
        return {"pasta": str(Path(escolhida)) if escolhida else ""}
    nome = str(dados.get("nome") or "")
    pasta = h._projeto(nome)
    if acao == "idiomas":  # vídeo longo pronto em outro idioma: roda ao lado, com a mesma fila da placa
        return idiomas_do_video(pasta, dados.get("idiomas"))
    if acao == "revisar":
        from .web import _pid_vivo
        if _pid_vivo(pasta):  # a produção grava o mesmo projeto: conferir só com ela parada
            raise ValueError("O projeto está produzindo agora; confira quando terminar.")
        if ((ler_json(pasta / "projeto.json", {}) or {}).get("entrada") or {}).get("animado"):
            raise ValueError("A conferência por cena não vale para o vídeo 100% animado.")
        if not (pasta / "direcao" / "cenas.json").exists():
            raise ValueError("Ainda não há cenas para conferir: gere a direção visual e as cenas primeiro.")
        return _tarefa(nome, "revisao", _revisar, pasta, bool(dados.get("ia", True)), bool(dados.get("qc")))
    if acao == "corrigir-cena":  # Q01 → correção: muda só esta cena e retoma até a montagem (o resto é reaproveitado)
        from ..producao.qualidade import corrigir
        from .web import _iniciar, _pid_vivo
        if _pid_vivo(pasta):
            raise ValueError("O projeto está produzindo agora; corrija quando terminar.")
        feito = corrigir(pasta, int(dados.get("cena")), dict(dados.get("corrigir") or {}))
        _iniciar(nome, "--ate", "montagem")
        return {"ok": True, "feito": feito}
    if acao == "exportar":
        from .web import video_final
        if not video_final(pasta):
            raise ValueError("Monte o vídeo antes de exportar (etapa Revisão).")
        x = {}
        # "nome" aqui é o id do projeto; o nome do arquivo vem só de "arquivo" (sem ele: o título do vídeo; achado T040)
        campos({"exportacao": {**dados, "nome": dados.get("arquivo") or ""}}, x)
        return _tarefa(nome, "exportacao", _exportar, pasta, x["exportacao"])
    if acao == "cancelar":
        t = _TAREFAS.get((nome, str(dados.get("tipo") or "")))
        if not t or t["estado"] != "rodando":
            return {"ok": False}
        t["cancelar"] = True
        if t.get("proc") and t["proc"].poll() is None:
            t["proc"].kill()
        return {"ok": True}
    if acao == "miniatura-texto":
        texto = re.sub(r"\s+", " ", str(dados.get("texto") or "")).strip()[:40]
        if not texto:
            raise ValueError("Escreva o texto da miniatura.")
        return _tarefa(nome, "miniatura", _ajustar_texto, pasta, int(dados.get("i") or 0), texto)
    if acao == "referencia":
        return _referencia(pasta, dados)
    if acao == "abrir-exportacao":  # abre a pasta da última exportação no Explorador
        import os
        u = ler_json(pasta / "exportacao" / "ultima.json") or {}
        alvo = Path(u.get("pasta") or pasta / "saida")
        if alvo.is_dir():
            os.startfile(str(Path(u["arquivos"][0]) if dados.get("video") and u.get("arquivos") else alvo))
        return {"ok": alvo.is_dir()}
    return None
