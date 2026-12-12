# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Os chamados do Reinado: o que pede a atenção do dono (spec §4.10 a §4.14).

Chamados são CALCULADOS a cada leitura e existem enquanto a condição for verdadeira: quando deixa de valer, o chamado some
(é o "fechar"). Só `chamados.json` guarda a primeira vez que cada um foi visto e quando fechou; a lista nunca depende dele
(sem o arquivo, ou com ele estragado, a lista continua certa). A primeira rodada nasce em silêncio (`baseline`).
Vídeo parado há mais de 7 dias vai para os "esquecidos" e não conta no selo "algo errado".
"""
from __future__ import annotations

import hashlib
import re
import time

from . import casas, dados, leitura

ARQ = "chamados.json"
PADRAO = {"versao": 1, "iniciado": None, "ids": {}}
JANELA_DIAS = 7
NOVO_S = 600
GUARDAR = 500  # histórico de chamados fechados que fica no arquivo
ORDEM_GRAVIDADE = {"alta": 0, "media": 1, "baixa": 2}


def _fmt(ts: float) -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ts))


def _epoch(texto) -> float | None:
    try:
        return time.mktime(time.strptime(str(texto), "%Y-%m-%d %H:%M:%S"))
    except ValueError:
        return None


def _plural(n: int, um: str, varios: str) -> str:
    return f"{n} {um if n == 1 else varios}"


def _id(tipo, video, bloco, etapa, evidencia) -> str:
    return hashlib.sha1("|".join([tipo, video or "", str(bloco), etapa or "", str(evidencia)]).encode("utf-8")).hexdigest()[:10]


NOMES_AVISO = {
    "ROTEIRO_PENDENCIA": "o roteiro tem pendências", "IA_REPROVADA": "uma IA reprovou o resultado", "TEMPOS_FRACOS": "os tempos da narração ficaram fracos",
    "VOZLAB_DESLIGADO": "o serviço de voz está desligado", "VOZLAB_SEM_PERFIL": "falta o perfil de voz", "JUIZ_INDISPONIVEL": "o juiz de qualidade não estava disponível",
    "BANCO_INDISPONIVEL": "o banco de imagens não estava disponível", "REVISOR_VISUAL_FALHOU": "o revisor visual falhou",
    "REVISOR_VISUAL_PENDENTE": "o revisor visual ainda não conferiu", "REVISOR_VISUAL_SEM_RESPOSTA": "o revisor visual não respondeu",
    "VOZ_OUVIR": "vale ouvir a narração", "MINIATURA_PENDENTE": "a miniatura ficou pendente", "ENTREGA_PENDENTE": "a entrega ficou pendente"}


def _aviso(texto) -> str:
    """"REVISOR_VISUAL_PENDENTE (3)" vira "o revisor visual ainda não conferiu (3)": código solto não é para o dono."""
    codigo, sep, resto = str(texto).partition(" (")
    return NOMES_AVISO.get(codigo, codigo) + sep + resto


def _erro_legivel(texto) -> str:
    """Tira o nome da classe do erro e o dicionário do Python que vem junto ("RuntimeError: cena 4 ..., obtido {'ok': ...")."""
    t = re.sub(r"^\w+(Error|Exception):\s*", "", str(texto).strip())
    t = re.sub(r"[,:;]?\s*\w*\s*[{\[].*$", "", t).strip(" ,:;")
    return t or str(texto).strip()


# o que cada moradora faz, para a frase do erro ("O Ferreiro não terminou de montar as cenas do bloco 1")
OBJETO = {"escriba": "o roteiro", "barda": "a voz e os tempos", "professora": "a direção das cenas", "pintora": "as mídias", "copista": "a legenda",
          "ferreiro": "de montar as cenas", "cozinha": "a montagem", "cartazista": "a miniatura", "guarda": "a revisão"}
MASCULINAS = {"ferreiro", "guarda"}


def _erro_da_moradora(al: dict) -> str:
    bloco = f" do bloco {al['bloco']}" if al.get("bloco") else ""
    casa = al.get("casa")
    if casa not in OBJETO:
        return "Uma parte da produção não terminou" + (f" (bloco {al['bloco']})." if al.get("bloco") else ".")
    return f"{'O' if casa in MASCULINAS else 'A'} {casas.CASAS[casa]['moradora']} não terminou {OBJETO[casa]}{bloco}."


def _detalhe(tipo: str, al: dict):
    """O texto técnico (quadros, resolução...) fica no `detalhe` do chamado, longe da frase do dono."""
    return _erro_legivel(al["detalhe"]) if tipo == "etapa_com_erro" and al.get("detalhe") else al["detalhe"]


def _texto(tipo: str, al: dict) -> str:
    """A frase do chamado para o dono (nunca caminho de disco)."""
    casa = casas.CASAS.get(al.get("casa") or "")
    onde = ", ".join(([f"etapa de {casa['etapa_nome'].lower()}"] if casa else []) + ([f"bloco {al['bloco']}"] if al.get("bloco") else []))
    n = al.get("contagem") or 1
    frases = {
        "aprovar_roteiro": "O roteiro está pronto e espera a sua aprovação para a voz começar.",
        "decidir_bloco": f"Blocos esperando a sua decisão (aprovar ou refazer): {al.get('detalhe') or ''}.",
        "conferir_antes_de_montar": "A produção parou antes da montagem para você conferir o que foi feito.",
        "etapa_com_erro": _erro_da_moradora(al),
        "morreu_no_meio": f"A produção deste vídeo parou no meio{f' ({onde})' if onde else ''}. Abra o vídeo e clique em Continuar a produção.",
        "pendencia_capa": "O vídeo está pronto, mas a miniatura ficou pendente.",
        "pendencia_aviso": f"O programa deixou {_plural(n, 'aviso', 'avisos')} para você conferir ({_aviso(al.get('detalhe'))}).",
        "arquivo_estragado": "O arquivo deste vídeo está estragado e não pôde ser lido.",
    }
    texto = frases[tipo]
    if al.get("avisos"):
        texto += "\nO programa também deixou um aviso: " + ", ".join(_aviso(x) for x in al["avisos"]) + "."
    return texto


def de_videos(analises: list[dict], donos: dict, agora: float) -> list[dict]:
    """Os chamados dos vídeos. `donos` = {video: (rua_id, rua_nome, rua_guardada)}. Pura: não grava nada."""
    saida = []
    for a in analises:
        rua_id, rua_nome, guardada = donos.get(a["id"]) or (None, None, False)
        for al in a["alertas"]:
            tipo = al["tipo"]
            antigo = bool(guardada) or agora - a["atividade"] > JANELA_DIAS * 86400
            saida.append({
                "id": _id(tipo, a["id"], al["bloco"], al["etapa"], al["evidencia"]), "tipo": tipo, "detalhe": _detalhe(tipo, al), "gravidade": al["gravidade"],
                "rotulo": casas.ROTULOS_CHAMADO[tipo][0], "rua_id": rua_id, "rua_nome": rua_nome, "video": a["id"], "video_titulo": a["titulo"],
                "casa": al["casa"], "etapa": al["etapa"], "bloco": al["bloco"], "texto": _texto(tipo, al),
                "desde": _fmt(a["sinal_de_vida"] or a["atividade"]) if (a["sinal_de_vida"] or a["atividade"]) else None,
                "novo": False, "antigo": antigo, "endereco": casas.endereco_do_chamado(tipo, al["casa"], a["id"], al["bloco"])})
    return saida


def _navegador():
    """"aceite" (pedidos de imagem parados sem o aceite) ou "pausado" (o navegador pediu uma verificação), ou None."""
    from ..config import cfg
    c = cfg()
    if c.get("navegador_pausado") and c.get("navegador_verificacao"):
        return "pausado"
    if not c.get("navegador_aceite"):
        from ..midia.geracao import FILA_EXTERNA
        if any(FILA_EXTERNA.glob("*.json")):
            return "aceite"
    return None


def _global(tipo: str, detalhe, evidencia, texto: str) -> dict:
    return {"id": _id(tipo, None, None, None, evidencia), "tipo": tipo, "detalhe": detalhe, "gravidade": "media", "rotulo": casas.ROTULOS_CHAMADO[tipo][0],
            "rua_id": None, "rua_nome": None, "video": None, "video_titulo": None, "casa": None, "etapa": None, "bloco": None, "texto": texto,
            "desde": None, "novo": False, "antigo": False, "endereco": casas.endereco_do_chamado(tipo, None, None)}


def globais() -> list[dict]:
    """Chamados do programa todo. Cada leitura num `try`: erro de leitura nunca abre chamado."""
    saida = []
    try:
        achado = _navegador()
        if achado == "pausado":
            saida.append(_global("aceite_navegador", None, "pausado", "O navegador pediu uma verificação sua e está pausado."))
        elif achado == "aceite":
            saida.append(_global("aceite_navegador", None, "aceite", "Há pedidos de imagem esperando o seu aceite do navegador."))
    except Exception:  # noqa: BLE001
        pass
    try:
        for ia in leitura.logins_vencidos_lidos() or []:
            saida.append(_global("login_vencido", ia, ia, f"O login de {ia} venceu: entre de novo em Conexões, IAs conectadas."))
    except Exception:  # noqa: BLE001
        pass
    return saida


def sincronizar(chamados: list[dict], agora: float) -> dict:
    """Atualiza `chamados.json` (só quando algo mudou) e devolve {id: entrada} dos chamados de agora. A gravação passa por
    `dados.atualizar` (relê dentro da trava); falha de gravação é engolida e a leitura continua."""
    quando = _fmt(agora)
    atuais = {c["id"]: c for c in chamados}

    def f(d):
        d = d if isinstance(d, dict) else {}
        ids = {i: e for i, e in (d.get("ids") if isinstance(d.get("ids"), dict) else {}).items() if isinstance(e, dict)}
        primeira = not d.get("iniciado")
        for i, c in atuais.items():
            e = ids.get(i)
            if e is None:
                ids[i] = {"primeiro_visto": quando, "fechado_em": None, "baseline": primeira, "tipo": c["tipo"], "texto": c["texto"], "rua": c["rua_nome"],
                          "rua_id": c["rua_id"], "video": c["video"]}
            else:
                e.setdefault("rua_id", c["rua_id"])  # o Diário acha a rua pela mesma chave dos Chamados, não pelo nome gravado
                e.setdefault("video", c["video"])
                if e.get("fechado_em"):
                    e["fechado_em"] = None
        for i, e in ids.items():
            if i not in atuais and not e.get("fechado_em"):
                e["fechado_em"] = quando
        if len(ids) > GUARDAR:  # os abertos ficam; dos fechados ficam os mais recentes
            fechados = sorted((i for i, e in ids.items() if e.get("fechado_em")), key=lambda i: ids[i]["fechado_em"], reverse=True)
            for i in fechados[max(GUARDAR - len(atuais), 0):]:
                del ids[i]
        return {"versao": 1, "iniciado": d.get("iniciado") or quando, "ids": ids}
    try:
        ids = dados.atualizar(ARQ, PADRAO, f)["ids"]
    except ValueError:
        d = dados.ler(ARQ, PADRAO)
        ids = d.get("ids") if isinstance(d, dict) and isinstance(d.get("ids"), dict) else {}
    return {i: ids[i] for i in atuais if isinstance(ids.get(i), dict)}


def montar(analises: list[dict], donos: dict, agora: float) -> tuple[list[dict], list[dict]]:
    """(chamados, esquecidos), já ordenados (gravidade, depois o mais novo primeiro). `novo` = visto há menos de 10 min e fora da baseline."""
    todos = de_videos(analises, donos, agora) + globais()
    historico = sincronizar(todos, agora)
    for c in todos:
        e = historico.get(c["id"])
        visto = _epoch(e.get("primeiro_visto")) if e else None
        c["novo"] = bool(e) and not e.get("baseline") and visto is not None and agora - visto < NOVO_S
        if c["desde"] is None and e:
            c["desde"] = e.get("primeiro_visto")
    todos.sort(key=lambda c: (ORDEM_GRAVIDADE[c["gravidade"]], -(_epoch(c["desde"]) or 0)))
    return [c for c in todos if not c["antigo"]], [c for c in todos if c["antigo"]]


def sinal(chamados: list[dict], esquecidos: list[dict]) -> dict:
    """O selo "algo errado" (§4.14): só chamados não antigos de gravidade alta ou média contam."""
    errado = sum(c["gravidade"] == "alta" for c in chamados)
    espera = sum(c["gravidade"] == "media" for c in chamados)
    partes = ([_plural(errado, "coisa errada", "coisas erradas")] if errado else []) + ([f"{espera} esperando você"] if espera else [])
    return {"algo_errado": errado, "esperando_voce": espera, "esquecidos": len(esquecidos), "texto": " e ".join(partes) or "Tudo em ordem"}


def contagens(chamados: list[dict], rua_id: str) -> tuple[int, int]:
    """(esperando você, algo errado) de uma rua, sem os antigos."""
    meus = [c for c in chamados if c["rua_id"] == rua_id and not c["antigo"]]
    return sum(c["gravidade"] == "media" for c in meus), sum(c["gravidade"] == "alta" for c in meus)

