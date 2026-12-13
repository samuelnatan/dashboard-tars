# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""As placas do Reinado (spec §4.15 a §4.19 e §3.5): o que cada placa mostra, calculado só por leitura.

Placa da rua (agenda do Oráculo, vídeos produzindo, chamados), placar, forja (a placa de vídeo), aviso "um canal por vez",
selo da guarda e a ficha de cada casa. Nada aqui grava e nada olha o relógio por conta própria (`hoje`, `agora` chegam por parâmetro).
"""
from __future__ import annotations

import re
import statistics
import time

from . import casas, estado, leitura, vinculos

STATUS_AGENDA = {"draft": "rascunho", "production": "producao", "scheduled": "agendado", "published": "publicado"}
# a tarefa da placa em português simples (a mesma tabela da lateral "Motor MORPH trabalhando"); tarefa que não está aqui = texto vazio
TAREFAS = {"render": "montando as cenas", "cabecas": "achando as pessoas no vídeo", "whisper": "ouvindo a fala (transcrição)", "imagem": "criando imagens",
           "audio": "mixando o áudio", "estilos": "comparando estilos", "qc": "conferindo as imagens", "revisor": "revisando as cenas",
           "sons": "criando efeitos sonoros", "miniatura": "criando a miniatura"}
_TAREFA = re.compile(r"^(\w+?)(?:_gpu)?(?:\.py)?$", re.I)
AVISO_FALHAS = "Falhas antigas de etapa não ficam gravadas; os números acima são aproximados."


def agenda(canal: dict | None, hoje: str) -> tuple[dict | None, dict | None]:
    """(próximo conteúdo, contagens da agenda). Sem canal ou sem conteúdos: (None, None); a tela escreve "sem data prevista"."""
    posts = (canal or {}).get("posts") or []
    if not posts:
        return None, None
    conta = {n: 0 for n in STATUS_AGENDA.values()}
    for p in posts:
        if p["status"] in STATUS_AGENDA:
            conta[STATUS_AGENDA[p["status"]]] += 1
    conta["atrasados"] = sum(p["status"] != "published" and bool(p["date"]) and p["date"] < hoje for p in posts)
    futuros = [p for p in posts if p["status"] != "published" and p["date"] and p["date"] >= hoje]
    p = min(futuros, key=lambda p: (p["date"], p["time"]), default=None)
    proximo = None if p is None else {"post_id": p["id"], "titulo": p["title"], "data": p["date"], "hora": p["time"], "status": p["status"],
                                      "atrasado": False, "video": None}
    return proximo, conta


def placar(analises: list[dict], agora: float) -> dict:
    ativos = [a for a in analises if estado.ativo(a, agora)]
    cont = lambda *e: sum(a["estado"] in e for a in ativos)  # noqa: E731
    return {"ativos": len(ativos), "trabalhando": cont("processando"), "esperando": cont("esperando_voce"), "erro": cont("erro"),
            "prontos": cont("concluido", "pendencia"),
            "guarda": {k: sum(a["selo_guarda"] == k for a in analises) for k in ("aprovou", "barrou", "ainda_nao")}}  # todos os vídeos da rua, não só os 30 da lista


def placa(rua: dict, analises: list[dict], chamados: list[dict], ligacoes: dict, hoje: str, agora: float) -> dict:
    """A placa da rua (§3.1 `ruas[].placa`)."""
    proximo, conta = agenda(rua.get("canal"), hoje)
    if proximo:
        por_id = {a["id"]: a for a in analises}
        for v, _, p, _ in vinculos.do_canal(ligacoes, rua.get("canal")):
            if p and p["id"] == proximo["post_id"] and v in por_id:  # ligação de vídeo que não existe mais é ignorada
                proximo["video"] = {"id": v, "estado": por_id[v]["estado"], "rotulo": vinculos.rotulo_do_estado(por_id[v]["estado"])}
                break
    meus = [c for c in chamados if c["rua_id"] == rua["id"] and not c["antigo"]]
    return {"videos_produzindo": sum(a["vivo"] for a in analises if estado.ativo(a, agora)),
            "esperando_voce": sum(c["gravidade"] == "media" for c in meus), "algo_errado": sum(c["gravidade"] == "alta" for c in meus),
            "proximo": proximo, "agenda": conta}


def tarefa_texto(tarefa) -> str:
    """"qc_gpu.py" -> "conferindo as imagens". Nunca devolve nome de arquivo: tarefa desconhecida vira texto vazio."""
    m = _TAREFA.match(re.split(r"[\\/]", str(tarefa or ""))[-1].strip())
    return TAREFAS.get(m.group(1).lower(), "") if m else ""


def forja(dono: dict | None, processos, analises: list[dict], agora: float) -> dict:
    """A placa de vídeo, só olhando `dono.json`. Não provado com produção viva: a ligação pid ↔ vídeo (§4.16)."""
    vazio = {"ocupada": False, "tarefa": None, "desde_s": None, "video": None, "suspeita_orfa": False, "tarefa_texto": ""}
    if not dono:
        return vazio
    pid = dono.get("pid")
    video = next((a["id"] for a in analises if a["vivo"] and pid is not None and leitura.ler_pid(leitura.PASTA_PROJETOS / a["id"])[0] == pid), None)
    inicio = dono.get("inicio")
    return {"ocupada": True, "tarefa": dono.get("tarefa"), "desde_s": max(0, int(agora - inicio)) if isinstance(inicio, (int, float)) else None,
            "video": video, "suspeita_orfa": processos is not None and pid is not None and pid not in processos,
            "tarefa_texto": tarefa_texto(dono.get("tarefa"))}


def aviso_canal_por_vez(produzindo: list[str], ligado: bool) -> str | None:
    """Só texto: o Reinado nunca segura nem enfileira nada (§4.17)."""
    if not ligado or len(produzindo) < 2:
        return None
    return (f"Você escolheu um canal por vez, mas {len(produzindo)} canais estão produzindo agora ({', '.join(produzindo)}). "
            "O Reinado só avisa: não segura nem enfileira nada.")


def selo_da_rua(analises: list[dict], agora: float) -> str:
    """O pior selo da guarda entre os vídeos ativos: barrou > ainda_nao > aprovou (§4.15). Sem vídeo ativo: ainda_nao."""
    selos = {a["selo_guarda"] for a in analises if estado.ativo(a, agora)}
    return next((s for s in ("barrou", "ainda_nao", "aprovou") if s in selos), "ainda_nao")


# ---------------- ficha da casa (§3.5) ----------------

def _mediana(valores: list) -> int | None:
    return int(statistics.median(valores)) if valores else None


def _segundos(resumo: dict, etapas: tuple) -> list[tuple[int, bool]]:
    """(segundos, em bloco) de cada etapa da casa que terminou e tem tempo gravado."""
    return [(int(e["segundos"]), bool(e["nos_blocos"])) for n in etapas for e in [resumo["etapas"].get(n) or {}]
            if e.get("status") == "ok" and isinstance(e.get("segundos"), (int, float)) and not isinstance(e.get("segundos"), bool)]


def ficha_da_casa(rod: dict, rua_id, casa) -> dict:
    casa = str(casa or "")
    if casa not in casas.CASAS:
        raise ValueError("Casa desconhecida.")
    rua = next((r for r in rod["L"]["todas"] if r["id"] == str(rua_id or "")), None)
    if rua is None:
        raise ValueError("Rua não encontrada.")
    agora, d = rod["agora"], casas.CASAS[casa]
    videos = sorted((a for a in rod["por_rua"].get(rua["id"], []) if not a["arquivado"]), key=lambda a: a["atividade"], reverse=True)
    linha = next((c for c in estado.casas_da_rua(videos, agora) if c["casa"] == casa), None) or {"estado": "parada"}
    fazendo = [{"video": a["id"], "titulo": a["titulo"], "texto": x["texto"], "bloco": x["bloco"], "ha_s": x["ha_s"], "certeza": x["certeza"],
                "endereco": casas.endereco(casa, a["id"], x["bloco"])} for a in videos if a["estado"] == "processando" for x in a["casas_agora"] if x["casa"] == casa]
    ultimo, vezes, inteiro, por_bloco, avisos, tracebacks, reprovados = None, [], [], [], [], 0, 0
    for a in videos[:40]:
        resumo = leitura.ler_projeto(leitura.PASTA_PROJETOS / a["id"])[0]
        if not resumo:
            continue
        if fazendo and ultimo is None and fazendo[0]["video"] == a["id"] and resumo["ultimo_passo"]:
            ultimo = {"video": a["id"], "passo": resumo["ultimo_passo"]}
        todos = _segundos(resumo, d["etapas"])
        inteiro += [s for s, em_bloco in todos if not em_bloco]
        if todos and len(vezes) < 5:
            vezes.append({"video": a["id"], "titulo": a["titulo"], "segundos": sum(s for s, _ in todos),
                          "dia": time.strftime("%Y-%m-%d", time.localtime(resumo["mtime"]))})
        avisos += [(av, a["id"]) for av in resumo["avisos"] if casas.casa_do_codigo(av["codigo"]) == casa]
        if a["em_blocos"]:
            blocos = leitura.ler_blocos(leitura.PASTA_PROJETOS / a["id"])[0] or []
            if casa == "guarda":
                reprovados += sum(b["decisao"] == "reprovado" for b in blocos)
            for b in blocos:
                if d["etapas"] and b["estado"] == "pronto":
                    filho = leitura.ler_filho(leitura.PASTA_PROJETOS / a["id"], b)[0]
                    por_bloco += [s for s, _ in _segundos(filho, d["etapas"])] if filho else []
        if any(al["casa"] == casa for al in a["alertas"]):
            tracebacks += sum(l.startswith("Traceback") for l in leitura.cauda_do_registro(leitura.PASTA_PROJETOS / a["id"], 80))
    meus = [c for c in rod["chamados"] if c["rua_id"] == rua["id"] and c["casa"] == casa]
    falha = next((c["texto"] for c in meus if c["tipo"] in ("etapa_com_erro", "morreu_no_meio")), None)
    ultimo_aviso = next(({"codigo": av["codigo"], "mensagem": av["mensagem"], "video": v} for av, v in avisos), None)
    return {
        "rua": {"id": rua["id"], "nome": rua["nome"]}, "casa": casa, "nome": d["nome"], "etapa_nome": d["etapa_nome"], "moradora": d["moradora"],
        "folha": d["folha"], "em_obras": d["folha"] is None, "estado": linha["estado"], "fazendo_agora": fazendo, "ultimo_passo": ultimo,
        "ultimas_vezes": vezes,
        "tempo_medio_s": {"video_inteiro": _mediana(inteiro), "bloco": _mediana(por_bloco), "amostras": {"video_inteiro": len(inteiro), "bloco": len(por_bloco)}},
        "falhas": {"atual": falha, "reprovacoes_de_bloco": reprovados, "tracebacks_no_registro": tracebacks, "aviso": AVISO_FALHAS},
        "ultimo_aviso": ultimo_aviso, "chamados": meus, "selo_guarda": selo_da_rua(videos, agora) if casa == "guarda" else None}
