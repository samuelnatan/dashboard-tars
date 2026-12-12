# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""O estado de cada vídeo e de cada casa, só por leitura dos arquivos (spec §4.1 a §4.9).

Funções puras: `agora` (epoch) e `processos` (o retorno de `leitura.processos()`, ou None se falhou) chegam por parâmetro;
nada aqui olha o relógio nem o psutil por conta própria e nada grava. `analisar_video` devolve tudo de um vídeo: estado,
marca, casas que trabalham agora, onde parou, avisos que viram chamado (`alertas`, que o `chamados.py` transforma em
chamados) e o estado de cada casa para aquele vídeo. `casas_da_rua` junta os vídeos de uma rua nas nove casas.
"""
from __future__ import annotations

import re
import time
from pathlib import Path

from . import casas, chamados, leitura

VIVO_S = 120  # pid sem hora só vale vivo com sinal de vida mais novo que isto
MORTO_SEM_PID_S = 1500  # teto de espera de uma etapa (900 s) mais 600 s de margem: sem pid, só depois disto
PARADO_NA_FILA_S = 60
DIAS_CONCLUIDO = 3  # vídeo pronto há mais que isto sai das casas da rua
DENTRO = ("voz", "tempos", "direcao", "midia", "legenda", "render_cenas", "montagem")  # as 7 etapas internas de um bloco
GRAVIDADE = {"aprovar_roteiro": "media", "decidir_bloco": "media", "conferir_antes_de_montar": "media", "etapa_com_erro": "alta",
             "morreu_no_meio": "alta", "pendencia_capa": "baixa", "pendencia_aviso": "baixa", "arquivo_estragado": "alta"}
_ESTADO_CASA = {"etapa_com_erro": "erro", "morreu_no_meio": "erro", "aprovar_roteiro": "esperando", "decidir_bloco": "esperando",
                "conferir_antes_de_montar": "esperando", "pendencia_capa": "pendencia", "pendencia_aviso": "pendencia"}
_HORA = re.compile(r"^\[\d{2}:\d{2}:\d{2}\]")  # \d{2}, não \d\d: a conferência de caminhos da gratuita confunde "d", dois-pontos e barra com uma unidade de disco
_CAMINHO = re.compile(r"[A-Za-z]:[\\/][^'\"<>|*?\r\n]*?\.\w{1,5}\b|[A-Za-z]:[\\/][^\s'\"]*")  # caminho com espaço termina na extensão
_TERMINAL = re.compile(r"\b(retomar|entregar|idiomas)\b")
SO_SERVE = re.compile(r"-m motor_morph\s+(web|mcp)\b")  # o servidor e a ponte não produzem; qualquer outro comando de terminal pode produzir dentro do próprio processo
_INTERROMPIDO = re.compile(r"^(KeyboardInterrupt|SystemExit)\b")


# ---------------- tempo e texto ----------------

def _fmt(ts: float) -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ts))


def _desde(inicio, arquivo_mtime: float):
    """`inicio` é só HH:MM:SS. O arquivo é gravado logo DEPOIS de marcar "rodando": a data é a do arquivo; se a hora é maior
    que a do arquivo, é do dia anterior. Devolve epoch ou None."""
    try:
        h, m, s = (int(x) for x in str(inicio).split(":"))
        lt = time.localtime(arquivo_mtime)
        base = time.mktime((lt.tm_year, lt.tm_mon, lt.tm_mday, h, m, s, 0, 0, -1))
    except (ValueError, OverflowError, OSError):
        return None
    return base if base <= arquivo_mtime + 2 else base - 86400


def _duracao(s: float) -> str:
    return "menos de 1 min" if s < 60 else f"{int(s // 60)} min" if s < 7200 else f"{int(s // 3600)} h"


def _texto(base: str, bloco, total, ha_s, incerta: bool, sem_confirmacao: bool) -> str:
    t = base
    if bloco:
        t += f" do bloco {bloco} de {total}" if total else f" do bloco {bloco}"
    if ha_s is not None:
        t += f", há {_duracao(ha_s)}"
    elif incerta:
        t += ", há mais de um dia (data incerta)"
    return t + (" (sem confirmação)" if sem_confirmacao else "")


def _limpar(texto: str) -> str:
    """Texto do registro para a tela: nunca caminho de disco."""
    texto = _CAMINHO.sub("<pasta>", texto).strip()
    return texto if len(texto) <= 160 else texto[:159].rstrip() + "…"


def _rotulo_etapa(etapa: str | None) -> str:
    casa = casas.casa_da_etapa(etapa) if etapa else None
    return casas.CASAS[casa]["etapa_nome"].lower() if casa else (etapa or "")


def _data_da_pasta(nome: str, criado) -> float:
    for texto, formato in ((nome[:15], "%Y%m%d-%H%M%S"), (str(criado or ""), "%Y-%m-%d %H:%M:%S")):
        try:
            return time.mktime(time.strptime(texto, formato))
        except ValueError:
            continue
    return 0.0


def _numero(b: dict, i: int) -> int:
    return b["k"] + 1 if isinstance(b.get("k"), int) else i + 1


# ---------------- o que está sendo feito agora ----------------

def _item(casa, etapa, bloco, desde, agora, total, certeza="gravado", base=None, sem_confirmacao=False) -> dict:
    ha_s = None if desde is None else max(0.0, agora - desde)
    incerta = ha_s is not None and ha_s > 86400
    if incerta:
        ha_s = None
    return {"casa": casa, "etapa": etapa, "bloco": bloco, "desde": None if desde is None else _fmt(desde), "ha_s": ha_s, "certeza": certeza,
            "texto": _texto(base or casas.TEXTOS[casa]["trabalhando"], bloco, total, ha_s, incerta, sem_confirmacao), "_desde": desde or 0.0}


def _rodando(pasta: Path, resumo: dict, blocos: list, filhos: dict, agora: float, certeza: str, sem_confirmacao: bool):
    """(itens de etapa "rodando" gravada, números dos blocos 'produzindo' sem etapa rodando nem mais nada)."""
    itens, sem_etapa = [], []
    total = len(blocos) or None
    for n, e in resumo["etapas"].items():
        if e["status"] == "rodando":
            itens.append(_item(casas.casa_da_etapa(n), n, None, _desde(e["inicio"], resumo["mtime"]), agora, None, certeza,
                               None if casas.casa_da_etapa(n) else "Trabalhando", sem_confirmacao))
    for i, b in enumerate(blocos):
        filho = filhos.get(i)
        if b["estado"] == "falhou" or (b["estado"] == "pronto" and b["decisao"] != "reprovado") or not filho:
            continue
        achou = False
        for n, e in filho["etapas"].items():
            if e["status"] == "rodando":
                achou = True
                itens.append(_item(casas.casa_da_etapa(n), n, _numero(b, i), _desde(e["inicio"], filho["mtime"]), agora, total, certeza,
                                   None if casas.casa_da_etapa(n) else "Trabalhando", sem_confirmacao))
        if not achou and b["estado"] == "produzindo":
            sem_etapa.append(i)
    return itens, sem_etapa


def _fim_do_registro(cauda: list[str]):
    """("cancelado" | "erro" | None, texto) a partir do fim de `execucao.log`."""
    if not cauda:
        return None, ""
    if "PRODUÇÃO CANCELADA" in cauda[-1]:
        return "cancelado", "cancelado por você"
    corrida = []
    for linha in reversed(cauda):
        if _HORA.match(linha):
            break
        corrida.append(linha)
    corrida.reverse()
    if not any(l.startswith("Traceback") for l in corrida):
        return None, ""
    ultima = corrida[-1].strip()
    if _INTERROMPIDO.match(ultima):
        return "cancelado", "interrompido por você"
    return "erro", _limpar(ultima)


def _da_interface(pasta: Path) -> bool:
    """O último cabeçalho "=====" do registro diz que a produção foi iniciada pela interface (que apaga o pid ao terminar)."""
    for linha in reversed(leitura.cauda_do_registro(pasta, 2000)):
        if "===== início pel" in linha:
            return "início pela interface" in linha
    return False


def _na_fila(dono, pid, processos, cauda, silencio) -> bool:
    """Não provado com produção viva. Vivo, outro dono da placa ainda vivo, a última coisa do registro é a espera e nada se mexe."""
    try:
        outro = int(dono["pid"])
    except (TypeError, ValueError, KeyError):
        return False
    if outro == pid or outro not in (processos or {}) or silencio <= PARADO_NA_FILA_S:
        return False
    for linha in reversed(cauda[-80:]):
        if "aguardando a vez" in linha:
            return True
        if "✔" in linha or "▶" in linha:
            return False
    return False


# ---------------- selo da guarda e progresso ----------------

def selo_da_guarda(resumo: dict, blocos: list) -> str:
    """"aprovou", "barrou" ou "ainda_nao" (§4.15). Não provado com dado vivo."""
    if not blocos:
        return "aprovou" if resumo["revisao_aprovada"] else "ainda_nao"
    prontos = [b for b in blocos if b["estado"] == "pronto"]
    if any(b["revisao"] and (b["revisao"]["aprovado"] is False or b["revisao"]["refazer"]) for b in prontos):
        return "barrou"
    return "aprovou" if prontos and all(b["revisao"] and b["revisao"]["aprovado"] is True for b in prontos) else "ainda_nao"


def _fracao(filho, nomes=DENTRO) -> float:
    return sum((filho["etapas"].get(n) or {}).get("status") == "ok" for n in nomes) / 7 if filho else 0.0


def _progresso(resumo, ordem, blocos, filhos) -> float:
    if blocos:
        soma = sum(1.0 if b["estado"] == "pronto" and b["decisao"] != "reprovado" else
                   _fracao(filhos.get(i), DENTRO if b["estado"] in ("produzindo", "falhou") else ("voz", "tempos")) for i, b in enumerate(blocos))
        return round(min(soma / len(blocos), 0.99), 3)
    return round(sum(resumo["etapas"].get(n, {}).get("status") == "ok" for n in ordem) / max(len(ordem), 1), 3)


# ---------------- alertas (a base dos chamados) ----------------

def _alerta(tipo, casa, etapa=None, bloco=None, detalhe=None, evidencia="", contagem=None) -> dict:
    return {"tipo": tipo, "casa": casa, "etapa": etapa, "bloco": bloco, "detalhe": detalhe, "gravidade": GRAVIDADE[tipo],
            "evidencia": str(evidencia), "contagem": contagem}


def _alertas_de_erro(resumo, blocos, filhos) -> list[dict]:
    saida = []
    for n, e in resumo["etapas"].items():
        if e["status"] == "falhou":
            saida.append(_alerta("etapa_com_erro", casas.casa_da_etapa(n), n, None, _limpar(e["erro"]) or None, f"{e['inicio']}{e['erro'][:120]}"))
    for i, b in enumerate(blocos):
        if b["estado"] != "falhou":
            continue
        falhas = [(n, e) for n, e in (filhos.get(i) or {"etapas": {}})["etapas"].items() if e["status"] == "falhou"] or [(None, None)]
        for n, e in falhas:
            erro = (e or {}).get("erro") or b["erro"]
            saida.append(_alerta("etapa_com_erro", casas.casa_da_etapa(n) if n else None, n, _numero(b, i), _limpar(erro) or None,
                                 f"{(e or {}).get('inicio')}{erro[:120]}"))
    return saida


def _alertas_de_avisos(resumo) -> list[dict]:
    contagem: dict = {}
    for a in resumo["avisos"]:
        if a["codigo"] in casas.CODIGOS_PENDENCIA:
            contagem[a["codigo"]] = contagem.get(a["codigo"], 0) + 1
    return [_alerta("pendencia_aviso", casas.casa_do_codigo(c), None, None, c, c, n) for c, n in sorted(contagem.items())]


def _portas(resumo, ordem, blocos, chave) -> list[dict]:
    """G1, G2 e G3: o vídeo espera por você."""
    e, ent = resumo["etapas"], resumo["entrada"]
    st = lambda n: (e.get(n) or {}).get("status")  # noqa: E731
    automatico = chave if chave is not None else ent.get("revisao") == "direto"
    saida = []
    if (st("roteiro") == "ok" and st("voz") != "ok" and not (automatico and not ent.get("aprovar_roteiro")) and not ent.get("audio_importado")
            and resumo["aprovacao_roteiro"] != e["roteiro"]["hash_saida"]):
        saida.append(_alerta("aprovar_roteiro", "escriba", "roteiro", None, None, e["roteiro"]["hash_saida"]))
    abertos = [(i, b) for i, b in enumerate(blocos) if b["estado"] == "pronto" and b["decisao"] is None]
    if abertos:
        saida.append(_alerta("decidir_bloco", "guarda", None, None, ", ".join(str(_numero(b, i)) for i, b in abertos),
                             "".join(f"{b['texto_sha']}{b['tentativas']}" for _, b in abertos)))
    parar = chave is False or (chave is None and ent.get("revisao") == "parar")  # igual a __main__._parar_para_revisao: a chave manda
    if st("render_cenas") == "ok" and st("montagem") != "ok" and (parar or (not automatico and any(a["codigo"] in casas.CODIGOS_PENDENCIA for a in resumo["avisos"]))):
        saida.append(_alerta("conferir_antes_de_montar", "guarda", "montagem", None, None, e["render_cenas"]["inicio"]))
    return saida


def _capa_pendente(resumo) -> bool:
    capa = (resumo["etapas"].get("miniatura") or {}).get("status")
    return capa == "pendente" or (capa != "ok" and any(a["codigo"] in ("MINIATURA_PENDENTE", "ENTREGA_PENDENTE") for a in resumo["avisos"]))


# ---------------- o vídeo ----------------

def _vazio(pasta: Path) -> dict:
    return {"id": pasta.name, "titulo": pasta.name, "canal_texto": "", "tipo": "outro", "em_blocos": False, "blocos_total": None, "arquivado": False,
            "fechado": False, "estado": "ocioso", "marca": None, "subestado": "", "certeza": "gravado", "vivo": False, "pid_status": "sem_pid",
            "silencio_s": None, "progresso": 0.0, "narracao": None, "casas_agora": [], "parado_em": None, "alertas": [], "casas": {}, "praca": None,
            "selo_guarda": "ainda_nao", "atividade": 0.0, "sinal_de_vida": 0.0, "pendencias": []}


def _sinais(pasta, resumo, blocos, pastas_blocos, lote, filtrar_lote):
    """(sinal de vida, atividade): o mais novo entre registro, projeto, blocos.json e os arquivos dos blocos.
    Data de lote (mais de 10 arquivos no mesmo minuto) não conta como atividade do `projeto.json` de vídeo que não está vivo."""
    proj = 0.0 if filtrar_lote and int(resumo["mtime"] // 60) in lote else resumo["mtime"]
    base = [leitura.mtime(pasta, "execucao.log"), leitura.mtime(pasta / "blocos", "blocos.json"), proj]
    ativos = [leitura.mtime(p, "projeto.json") for b, p in zip(blocos, pastas_blocos) if p and b["estado"] not in ("pronto", "falhou")]
    ativos += [leitura.mtime(p, "execucao.log") for b, p in zip(blocos, pastas_blocos) if p and b["estado"] not in ("pronto", "falhou")]
    todos = [leitura.mtime(p, n) for p in pastas_blocos if p for n in ("projeto.json", "execucao.log")]
    return max(base + ativos), max(base + todos)


def analisar_video(pasta, agora: float, processos, dono=None, lote=frozenset()) -> dict:
    """Tudo de um vídeo (§4.2 a §4.9). `processos` é o retorno de `leitura.processos()` (None = o psutil falhou: a cidade
    não consegue provar morte e nunca abre `morreu_no_meio`)."""
    pasta = Path(pasta)
    a = _vazio(pasta)
    resumo, pend = leitura.ler_projeto(pasta)
    if pend:
        a["pendencias"].append(pend)
    if resumo is None:
        a["atividade"] = _data_da_pasta(pasta.name, None)
        if pend and pend["texto"] == leitura.FRASE_ESTRAGADO:
            a.update(estado="erro", subestado="arquivo do vídeo estragado")
            a["alertas"] = [_alerta("arquivo_estragado", None, evidencia="projeto")]
        else:  # preso pelo Windows ou sumido agora: lê de novo na próxima rodada, sem alarme
            a.update(estado="ocioso", subestado="lendo de novo")
        return a
    ent, ordem, etapas = resumo["entrada"], resumo["ordem"], resumo["etapas"]
    a.update(titulo=ent.get("titulo") or pasta.name, canal_texto=str(ent.get("canal") or "").strip(), arquivado=resumo["arquivado"],
             fechado=bool(resumo["fechado"]), tipo="longo" if len(ordem) in (10, 11) and "montagem" in ordem else "outro")
    a["atividade"] = leitura.mtime(pasta, "execucao.log") or (0.0 if int(resumo["mtime"] // 60) in lote else resumo["mtime"]) or _data_da_pasta(pasta.name, resumo["criado"])
    if a["arquivado"]:
        a["subestado"] = "guardado"
        return a
    blocos, pend = leitura.ler_blocos(pasta)
    if blocos is None:
        a["pendencias"].append(pend)
        if pend["texto"] == leitura.FRASE_BLOCOS:
            a.update(estado="erro", subestado="arquivo dos blocos estragado")
            a["alertas"] = [_alerta("arquivo_estragado", None, evidencia="blocos")]
        else:
            a.update(estado="ocioso", subestado="lendo de novo")
        return a
    a.update(em_blocos=bool(blocos), blocos_total=len(blocos) or None)
    pastas_blocos = [leitura.pasta_do_bloco(pasta, b) for b in blocos]
    filhos = {}
    for i, b in enumerate(blocos):
        if pastas_blocos[i] and not (b["estado"] == "pronto" and b["decisao"] != "reprovado"):
            filhos[i], p = leitura.ler_filho(pasta, b)
            if p:
                a["pendencias"].append(p)
    concluido = (etapas.get("montagem" if a["tipo"] == "longo" else ordem[-1], {}).get("status") == "ok") or (pasta / "saida" / "video_final.mp4").is_file()

    if a["fechado"]:
        a.update(estado="concluido", subestado="pasta limpa depois de pronto", progresso=1.0, selo_guarda=selo_da_guarda(resumo, blocos))
        a["casas"] = _casas_do_video(a, resumo, ordem, concluido=True)
        return a

    # ---- o processo está vivo? (§4.3)
    pid, hora = leitura.ler_pid(pasta)
    sinal_morto, atividade = _sinais(pasta, resumo, blocos, pastas_blocos, lote, True)
    a["atividade"] = atividade or a["atividade"]
    silencio = agora - (sinal_morto or a["atividade"])
    status, pid_vivo = "sem_pid", pid
    if processos is None:
        status = "desconhecido"
    elif pid is not None:
        proc = processos.get(pid)
        status = "morto" if proc is None else ("vivo" if abs(proc["criado"] - hora) < 2 else "morto") if hora is not None else "talvez"
        if status == "talvez":
            status = "vivo" if silencio < VIVO_S else "sem_pid"
    terminal_possivel = da_interface = False
    if processos is not None and status != "vivo":
        achou = [p for p, v in processos.items() if "-m motor_morph" in v["cmd"] and _TERMINAL.search(v["cmd"]) and pasta.name in v["cmd"]]
        if achou:  # NÃO PROVADO (nenhuma produção de terminal viva para testar): vale também sobre um execucao.pid velho
            status, pid_vivo = "vivo", achou[0]
        elif status == "sem_pid":
            da_interface = _da_interface(pasta)  # a interface apaga o pid ao terminar: sem pid é prova, não dúvida
            terminal_possivel = not da_interface and any("-m motor_morph" in v["cmd"] and not SO_SERVE.search(v["cmd"]) for v in processos.values())
    vivo = status == "vivo"
    if vivo:
        sinal_vivo, _ = _sinais(pasta, resumo, blocos, pastas_blocos, lote, False)
        silencio = agora - (sinal_vivo or a["atividade"])
    a.update(vivo=vivo, pid_status=status, silencio_s=max(0.0, silencio), sinal_de_vida=sinal_morto)
    a["selo_guarda"] = selo_da_guarda(resumo, blocos)
    a["progresso"] = 1.0 if concluido else _progresso(resumo, ordem, blocos, filhos)
    if blocos:
        feitas = sum(b["estado"] == "pronto" or _fracao(filhos.get(i), ("voz", "tempos")) == 2 / 7 for i, b in enumerate(blocos))
        a["narracao"] = {"feitas": feitas, "total": len(blocos)}

    # ---- o que está rodando e o estado (§4.4 e §4.5)
    itens, sem_etapa = _rodando(pasta, resumo, blocos, filhos, agora, "gravado", False)
    alertas: list[dict] = []
    if vivo:
        a["estado"] = "processando"
        a["subestado"] = "produzindo agora"
        total = len(blocos) or None
        for i in sem_etapa:  # bloco "produzindo" sem etapa rodando: ou conferindo, ou passando de uma etapa para outra
            ok = ((filhos.get(i) or {}).get("etapas", {}).get("montagem") or {}).get("status") == "ok"
            itens.append(_item("guarda" if ok else None, None, _numero(blocos[i], i), None, agora, total, "inferido",
                               None if ok else "Passando de uma etapa para outra"))
        if not itens:
            if (etapas.get("montagem") or {}).get("status") == "ok":
                itens.append(_item("guarda", None, None, None, agora, None, "inferido", "Conferindo o fim do vídeo, o placar e a entrega"))
            else:
                itens.append(_item(None, None, None, None, agora, None, "inferido", "Começando"))
        a["casas_agora"] = itens
        alertas += [x for x in _portas(resumo, ordem, blocos, leitura.ler_chave(pasta)) if x["tipo"] == "decidir_bloco"]  # o bloco pronto espera enquanto a voz do próximo corre
        if dono and _na_fila(dono, pid_vivo, processos, leitura.cauda_do_registro(pasta, 80), silencio):
            a["marca"] = "na_fila"
    elif itens or sem_etapa:
        fim, texto = _fim_do_registro(leitura.cauda_do_registro(pasta, 80))
        foco = max(itens, key=lambda x: x["_desde"]) if itens else None
        onde = {"etapa": foco["etapa"], "bloco": foco["bloco"], "casa": foco["casa"], "desde": foco["desde"]} if foco else \
               {"etapa": None, "bloco": _numero(blocos[sem_etapa[0]], sem_etapa[0]), "casa": None, "desde": None}
        if fim == "cancelado":
            a.update(estado="ocioso", subestado=texto)
        elif fim == "erro":
            a.update(estado="erro", subestado=f"caiu com erro: {texto}", parado_em=onde)
            alertas.append(_alerta("etapa_com_erro", onde["casa"], onde["etapa"], onde["bloco"], texto, f"{(onde['desde'] or '')[11:]}{texto[:120]}"))  # só a hora: regravar o projeto.json não muda o chamado
        elif processos is not None and ((status == "morto" and silencio >= VIVO_S) or (status == "sem_pid" and not terminal_possivel and silencio >= (VIVO_S if da_interface else MORTO_SEM_PID_S))):
            lugar = f"{casas.CASAS[onde['casa']]['nome']}" if onde["casa"] else "uma etapa"
            a.update(estado="erro", marca="morreu_no_meio", parado_em=onde,
                     subestado=f"parou no meio ({lugar.lower()}{', bloco ' + str(onde['bloco']) if onde['bloco'] else ''})")
            alertas.append(_alerta("morreu_no_meio", onde["casa"], onde["etapa"], onde["bloco"], None, (onde['desde'] or '')[11:]))
        else:  # prova de morte NÃO cumprida: nunca alarme falso
            a.update(estado="processando", certeza="inferido", subestado=f"sem sinal há {_duracao(max(0.0, silencio))}, ainda esperando")
            a["casas_agora"] = _rodando(pasta, resumo, blocos, filhos, agora, "inferido", True)[0]
    elif any(e["status"] == "falhou" for e in etapas.values()) or any(b["estado"] == "falhou" for b in blocos):
        alertas += _alertas_de_erro(resumo, blocos, filhos)
        a.update(estado="erro", subestado="uma etapa deu erro", parado_em=_onde(alertas[0]) if alertas else None)
    elif concluido:
        pendente = _capa_pendente(resumo)
        a.update(estado="pendencia" if pendente else "concluido", subestado="capa pendente" if pendente else "pronto", progresso=1.0)
        if pendente:
            alertas.append(_alerta("pendencia_capa", "cartazista", "miniatura", None, None, (etapas.get("miniatura") or {}).get("inicio")))
    else:
        fim, texto = _fim_do_registro(leitura.cauda_do_registro(pasta, 80))
        if fim == "erro" and leitura.mtime(pasta, "execucao.log") >= resumo["mtime"]:  # caiu fora de qualquer etapa
            a.update(estado="erro", subestado=f"caiu com erro: {texto}")
            alertas.append(_alerta("etapa_com_erro", None, None, None, texto, texto[:120]))
        if a["estado"] != "erro":
            alertas += _portas(resumo, ordem, blocos, leitura.ler_chave(pasta))
            if alertas:
                a.update(estado="esperando_voce", subestado="esperando você")
            elif not etapas:
                a["subestado"] = "ainda não começou"
            else:
                ultima = [n for n in ordem if (etapas.get(n) or {}).get("status") == "ok"]
                a["subestado"] = f"parado depois de {_rotulo_etapa(ultima[-1])}" if ultima else "parado"
        if fim == "cancelado" and a["estado"] == "ocioso":
            a["subestado"] = texto
    if not vivo and not concluido and not (a["estado"] == "processando" and a["certeza"] == "inferido"):
        alertas += _alertas_de_avisos(resumo)
    if a["estado"] == "processando":
        alertas = [x for x in alertas if vivo and x["tipo"] == "decidir_bloco"]  # o programa cuida de tudo, menos de esperar a decisão dele
    if any(x["tipo"] in ("etapa_com_erro", "morreu_no_meio") for x in alertas):  # os avisos viram detalhe do mesmo chamado
        principal = next(x for x in alertas if x["tipo"] in ("etapa_com_erro", "morreu_no_meio"))
        principal["avisos"] = [f"{x['detalhe']} ({x['contagem']})" for x in alertas if x["tipo"] == "pendencia_aviso"]
        alertas = [x for x in alertas if x["tipo"] != "pendencia_aviso"]
    a["alertas"] = alertas
    for x in a["casas_agora"]:
        x.pop("_desde", None)
    a["casas"] = _casas_do_video(a, resumo, ordem, concluido=a["estado"] in ("concluido", "pendencia"))
    a["praca"] = _praca(a, resumo, ordem)
    return a


def _onde(alerta: dict) -> dict:
    return {"etapa": alerta["etapa"], "bloco": alerta["bloco"], "casa": alerta["casa"], "desde": None}


# ---------------- casas ----------------

def _casas_do_video(a: dict, resumo: dict, ordem: list, concluido: bool) -> dict:
    """Estado de cada uma das nove casas para ESTE vídeo (§4.7): o maior pela ordem erro > esperando > trabalhando > pendencia > concluida > parada."""
    saida = {}
    for casa, d in casas.CASAS.items():
        candidatos = []
        for x in a["casas_agora"]:
            if x["casa"] == casa:
                candidatos.append(("trabalhando", x["texto"], x["ha_s"], x["bloco"], x["certeza"]))
        for x in a["alertas"]:
            if x["casa"] == casa and x["tipo"] in _ESTADO_CASA:
                est = _ESTADO_CASA[x["tipo"]]
                candidatos.append((est, casas.TEXTOS[casa][est] + (f" no bloco {x['bloco']}" if x["bloco"] else ""), None, x["bloco"], "gravado"))
        proprias = [e for e in d["etapas"] if e in ordem]
        if casa == "guarda":
            feito = a["selo_guarda"] == "aprovou"
        else:
            feito = bool(proprias) and (a["fechado"] or concluido or all((resumo["etapas"].get(e) or {}).get("status") == "ok" for e in proprias))
        if feito:
            candidatos.append(("concluida", casas.TEXTOS[casa]["concluida"], None, None, "inferido" if casa == "guarda" else "gravado"))
        if not candidatos:
            candidatos.append(("parada", casas.TEXTOS[casa]["parada"], None, None, "gravado"))
        melhor = min(candidatos, key=lambda c: casas.PRIORIDADE.index(c[0]))
        saida[casa] = {"estado": melhor[0], "texto": melhor[1], "ha_s": melhor[2], "bloco": melhor[3], "blocos_total": a["blocos_total"], "certeza": melhor[4]}
    return saida


def _praca(a: dict, resumo: dict, ordem: list) -> dict | None:
    """Vídeo cuja etapa de foco não tem casa (§4.8): aparece na praça da rua com a etapa e o estado."""
    if a["estado"] in ("concluido", "pendencia") or a["arquivado"] or a["fechado"]:
        return None
    foco = next((x for x in a["casas_agora"] if x["casa"] is None and x["etapa"]), None)
    etapa = foco["etapa"] if foco else (a["parado_em"] or {}).get("etapa")
    if not etapa and not a["casas_agora"]:
        ok = [n for n in ordem if (resumo["etapas"].get(n) or {}).get("status") == "ok"]
        etapa = ok[-1] if ok else None
    if etapa and casas.casa_da_etapa(etapa) is None:
        return {"video": a["id"], "titulo": a["titulo"], "etapa": etapa, "estado": a["estado"]}
    return None


def ativo(a: dict, agora: float) -> bool:
    """O vídeo conta nas casas da rua: não arquivado, não fechado e não pronto há mais de 3 dias."""
    if a["arquivado"] or a["fechado"]:
        return False
    if not a["vivo"] and a["estado"] != "processando" and agora - a["atividade"] > chamados.JANELA_DIAS * 86400:
        return False  # parado há mais de uma semana: a casa, o placar e o selo concordam (o chamado já é "esquecido")
    return not (a["estado"] in ("concluido", "pendencia") and agora - a["atividade"] > DIAS_CONCLUIDO * 86400)


def resumo_do_video(a: dict) -> dict:
    """A linha do vídeo em `ruas[].videos` (contrato §3.1)."""
    return {"id": a["id"], "titulo": a["titulo"], "estado": a["estado"], "marca": a["marca"], "subestado": a["subestado"], "progresso": a["progresso"],
            "em_blocos": a["em_blocos"], "vivo": a["vivo"], "chamados": len(a["alertas"]), "guarda": a["selo_guarda"]}


def casas_da_rua(analises: list[dict], agora: float) -> list[dict]:
    """As nove casas de uma rua a partir dos vídeos dela (§4.7). Vídeo mais recente primeiro; a lista de cada casa tem até 5."""
    vivos = sorted((a for a in analises if ativo(a, agora)), key=lambda a: a["atividade"], reverse=True)
    saida = []
    for casa, d in casas.CASAS.items():
        linhas = [(a, a["casas"][casa]) for a in vivos if casa in a["casas"]]
        if linhas:
            melhor = min(casas.PRIORIDADE.index(c["estado"]) for _, c in linhas)
            iguais = [(a, c) for a, c in linhas if casas.PRIORIDADE.index(c["estado"]) == melhor]
            decide, c = iguais[0]
            estado = c["estado"]
            texto = c["texto"] + (f" (+{len(iguais) - 1} vídeo{'s' if len(iguais) > 2 else ''})" if len(iguais) > 1 else "")
            video = decide["id"]
        else:
            estado, texto, c, video = "parada", casas.TEXTOS[casa]["parada"], {"ha_s": None}, None
        saida.append({
            "casa": casa, "nome": d["nome"], "etapa_nome": d["etapa_nome"], "moradora": d["moradora"], "folha": d["folha"], "estado": estado, "texto": texto,
            "ha_s": c["ha_s"], "endereco": casas.endereco(casa, video, c.get("bloco")),
            "videos": [{"id": a["id"], "titulo": a["titulo"], "estado": x["estado"], "bloco": x["bloco"], "blocos_total": x["blocos_total"],
                        "ha_s": x["ha_s"], "certeza": x["certeza"]}
                       for a, x in sorted(linhas, key=lambda l: casas.PRIORIDADE.index(l[1]["estado"]))[:5]]})
    return saida
