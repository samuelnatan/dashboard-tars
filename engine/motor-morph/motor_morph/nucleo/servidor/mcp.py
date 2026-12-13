# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Servidor MCP do MOTOR MORPH: a porta para uma IA guia (Antigravity, Codex, Claude Code...) assumir a produção.

Uso (a IA liga sozinha pela configuração dela): <.venv>\\Scripts\\python.exe -m motor_morph mcp
Protocolo MCP sobre stdio (JSON-RPC 2.0, uma mensagem por linha), escrito só com a biblioteca padrão.
As ferramentas usam o servidor da interface (http://127.0.0.1:4330) e o ligam se estiver desligado; as instruções
do projeto (AGENTS.md) vão no "instructions" da conexão.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request

from ..credencial import cabecalho  # a API pede a credencial desta instalação (auditoria do amigo)

from .. import ia_guia
from ..opcionais import modulo
from ..util import PROGRAMA

# a versão sem as etapas pagas só faz vídeo longo: a ferramenta nem oferece o 9:16 (o servidor recusaria de qualquer jeito)
_FORMATO = ({"type": "string", "enum": ["16:9", "9:16"], "description": "16:9 vídeo longo; 9:16 Shorts/TikTok/Reels (use ~900 caracteres por minuto)"}
            if modulo("etapas_pagas") else {"type": "string", "enum": ["16:9"], "description": "16:9 vídeo longo"})

BASE = "http://127.0.0.1:4330"
_cliente = {"nome": "IA guia"}
_saida = None  # stdout real: só o protocolo pode sair por ele
_token = [None]  # progressToken do pedido em curso: com ele o cliente mostra o andamento numa linha só, sobrescrita
ESPERA_S, ESPERA_MAX_S = 240, 900  # quanto uma ferramenta segura a resposta de uma etapa longa (padrão e teto)


def _api(caminho: str, corpo: dict | None = None, timeout: float = 60):
    req = urllib.request.Request(BASE + caminho, method="POST" if corpo is not None else "GET",
                                 data=json.dumps(corpo).encode() if corpo is not None else None,
                                 headers={"Content-Type": "application/json", **cabecalho()})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read()).get("erro")
        except Exception:
            msg = None
        raise RuntimeError(msg or f"HTTP {e.code} em {caminho}")


def _servidor_no_ar() -> None:
    try:
        _api("/api/estado", timeout=3)
        return
    except Exception:
        pass
    subprocess.Popen([sys.executable, "-m", "motor_morph", "web", "--sem-navegador"], cwd=str(PROGRAMA),
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                     creationflags=(0x00000008 | 0x08000000) if os.name == "nt" else 0)
    for _ in range(60):
        time.sleep(0.5)
        try:
            _api("/api/estado", timeout=3)
            return
        except Exception:
            continue
    raise RuntimeError("não consegui ligar o servidor do MOTOR MORPH (porta 4330)")


# ---------------------------------------------------------------- ferramentas
def t_instrucoes(**_):
    return (PROGRAMA / "AGENTS.md").read_text(encoding="utf-8")


def t_estado(**_):
    est = _api("/api/estado")
    projs = _api("/api/projetos")
    return {"servidor": "no ar", "ia_guia": ia_guia.estado(), "tarefas_pendentes": ia_guia.pendentes(),
            "estilos": est.get("estilos"), "etapas": est.get("etapas"),
            "projetos_recentes": [{k: p.get(k) for k in ("nome", "titulo", "estado", "etapa_atual", "chars")} for p in projs[:8]]}


def t_listar_projetos(**_):
    return [{k: p.get(k) for k in ("nome", "titulo", "estado", "etapa_atual", "chars", "modo")} for p in _api("/api/projetos")]


def t_ver_projeto(nome: str, **_):
    d = _api(f"/api/projetos/{nome}")
    rot = d.get("roteiro") or {}
    return {"nome": nome, "titulo": d.get("titulo"), "estado": d.get("estado"), "etapa_atual": d.get("etapa_atual"),
            "etapas": d.get("etapas"), "avisos": (d.get("avisos") or [])[-10:], "log": (d.get("log") or [])[-20:],
            "roteiro": {"caracteres": rot.get("caracteres"), "alvo": rot.get("alvo_caracteres"),
                        "pendencias": rot.get("pendencias"), "inicio": (rot.get("texto") or "")[:600]} if rot else None,
            "aprovacoes": d.get("aprovacoes"), "saida": f"projetos/{nome}/saida/",
            "antes_de_produzir": d.get("antes_de_produzir") or [],  # o que vai faltar no vídeo: diga ao dono antes de produzir
            "proximo_passo": _proximo(nome, d, [t for t in ia_guia.pendentes() if t.get("projeto") in (nome, None)])}


def t_ler_roteiro(nome: str, **_):
    rot = _api(f"/api/projetos/{nome}").get("roteiro") or {}
    if not rot:
        return "O roteiro ainda não foi gerado."
    return {k: rot.get(k) for k in ("titulo", "texto", "caracteres", "alvo_caracteres", "pendencias", "fontes")}


def t_criar_projeto(titulo: str, ideia: str = "", roteiro: str = "", estilo: str = "documentario", caracteres: int = 10000,
                    voz_perfil: str = "", nicho: str = "", publico: str = "", tom: str = "", ate: str = "roteiro",
                    formato: str = "16:9", esperar_segundos: int = ESPERA_S, **_):
    modo = "roteiro" if roteiro.strip() else ("ideia" if ideia.strip() else "titulo")
    campos = {"titulo": titulo, "modo": modo, "texto": roteiro or ideia, "estilo": estilo, "caracteres": int(caracteres),
              "nicho": nicho, "publico": publico, "tom": tom, "formato": formato, "iniciar": False,
              "aprovar_roteiro": True}  # auditoria 14/11: projeto da IA guia só narra o roteiro aprovado
    if voz_perfil:
        campos["voz_perfil"] = voz_perfil
    nome = _api("/api/projetos", campos)["nome"]
    if not ate:
        return {"nome": nome, "produzindo_ate": None, "proximo_passo": f"produzir com nome='{nome}' e a etapa em 'ate'"}
    _api(f"/api/projetos/{nome}/etapa", {"ate": ate, "refazer": False})
    return {"nome": nome, "produzindo_ate": ate, **_esperar(nome, esperar_segundos)}


def t_configurar_projeto(nome: str, campos: dict, **_):
    _api(f"/api/projetos/{nome}/config", campos)
    return {"ok": True, "campos": list(campos)}


def t_produzir(nome: str, ate: str = "miniatura", refazer: bool = False, esperar_segundos: int = ESPERA_S, **_):
    _api(f"/api/projetos/{nome}/etapa", {"ate": ate, "refazer": bool(refazer)})
    return {"produzindo_ate": ate, **_esperar(nome, esperar_segundos)}


def _andamento(d: dict) -> str:
    """O andamento numa linha só: etapa atual, etapas prontas e a última linha do registro (sem a hora)."""
    etapas = d.get("etapas") or []
    feitas = sum(1 for e in etapas if e.get("status") == "ok")
    ultima = re.sub(r"^\[[\d:]+\]\s*", "", next((l for l in reversed(d.get("log") or []) if l.strip()), "")).strip()
    return f"{d.get('etapa_atual') or d.get('estado')}: {feitas} de {len(etapas)} etapas prontas" + (f" · {ultima[:110]}" if ultima else "")


DEPOIS_DE = {  # o que fazer quando a produção para depois desta etapa
    "roteiro": "ler_roteiro, conferir e aprovar_roteiro (libera a narração); depois produzir com ate='midia'",
    "midia": "ver_mistura: se o material ficou longe da meta que a pessoa escolheu, diga a ela antes de renderizar; depois produzir com ate='miniatura'",
}


def _proximo(nome: str, d: dict, pendentes: list) -> str:
    """O próximo passo pelo estado do projeto: é o que a IA guia lê no fim de cada resposta de etapa."""
    if pendentes:
        return f"há {len(pendentes)} tarefa(s) para você: pegar_tarefa → responder_tarefa; depois aguardar de novo"
    estado = d.get("estado")
    if estado == "rodando":
        return "ainda produzindo: chame aguardar de novo (não chame produzir)"
    if estado == "falhou" and str(d.get("erro") or "").startswith("no bloco "):  # refazer=true refaria a etapa em TODOS os blocos
        return (f"falhou num bloco, em '{d.get('falhou_em')}': leia o campo erro; corrija, se for o caso, e chame produzir com "
                "ate='miniatura' sem refazer (os blocos prontos são reaproveitados e só o que falhou é feito de novo)")
    if estado == "falhou":
        return (f"falhou em '{d.get('falhou_em')}': leia o campo erro; corrija (configurar_projeto, se for o caso) e chame "
                f"produzir com ate='{d.get('falhou_em')}' e refazer=true")
    if estado == "pronto":
        return f"vídeo pronto em projetos/{nome}/saida/: mostre ao dono (ver_mistura mostra de onde veio o material)"
    return DEPOIS_DE.get(d.get("ultima_ok"), f"parado antes de '{d.get('falta')}': produzir com ate='miniatura' faz o resto")


def _esperar(nome: str, max_segundos: int = ESPERA_S) -> dict:
    """Segura a resposta até a etapa terminar, aparecer tarefa para a IA guia ou dar o teto. Antes a IA tinha de chamar
    'aguardar' várias vezes, e cada volta trazia 15 linhas de registro: agora volta uma linha de andamento (e, para o
    cliente que pede, o mesmo andamento ao vivo, sobrescrito, pelo aviso de progresso do protocolo)."""
    ini = time.time()
    teto = max(0, min(int(max_segundos), ESPERA_MAX_S))
    dita = None
    while True:
        d = _api(f"/api/projetos/{nome}")
        linha = _andamento(d)
        if linha != dita:
            _progresso(time.time() - ini, teto, linha)
            dita = linha
        pend = [t for t in ia_guia.pendentes() if t.get("projeto") in (nome, None)]
        if pend or d.get("estado") != "rodando" or time.time() - ini >= teto:
            out = {"estado": d.get("estado"), "etapa_atual": d.get("etapa_atual"), "progresso": linha,
                   "avisos": (d.get("avisos") or [])[-5:], "proximo_passo": _proximo(nome, d, pend)}
            if pend:
                out["tarefas_pendentes"] = pend
            if d.get("estado") == "falhou":  # só na falha vale gastar linhas: o motivo e o fim do registro
                out.update(erro=d.get("erro"), log=(d.get("log") or [])[-5:])
            return out
        time.sleep(5)


def _progresso(feito: float, total: float, linha: str) -> None:
    """Aviso de progresso do protocolo (só se o cliente mandou o progressToken no pedido): uma linha, que ele sobrescreve."""
    if _token[0] is None or _saida is None:
        return
    msg = {"jsonrpc": "2.0", "method": "notifications/progress",
           "params": {"progressToken": _token[0], "progress": round(feito, 1), "total": total, "message": linha}}
    _saida.write((json.dumps(msg, ensure_ascii=False) + "\n").encode("utf-8"))
    _saida.flush()


def t_aguardar(nome: str, max_segundos: int = ESPERA_S, **_):
    """Volta quando a etapa terminar, quando houver tarefa da IA guia para resolver ou no tempo máximo."""
    return _esperar(nome, max(10, int(max_segundos)))


def t_aprovar_roteiro(nome: str, texto: str = "", **_):
    if not texto:
        texto = (_api(f"/api/projetos/{nome}").get("roteiro") or {}).get("texto") or ""
    if not texto:
        raise RuntimeError("Ainda não há roteiro para aprovar.")
    _api(f"/api/projetos/{nome}/roteiro", {"texto": texto})
    return {"ok": True, "caracteres": len(texto)}


def t_listar_vozes(busca: str = "", idioma: str = "pt", **_):
    vs = []  # sem biblioteca de vozes locais (D-03): as vozes são as da conta do provedor
    b = busca.lower()
    achadas = [v for v in vs if v.get("has_reference_audio") and (not idioma or (v.get("language") or "").startswith(idioma))
               and (not b or b in (v.get("name") or "").lower() or b in (v.get("description") or "").lower())]
    fav = set((_api("/api/voz/favoritos") or {}).get("ids") or [])
    achadas.sort(key=lambda v: v["id"] not in fav)
    return [{"voz_perfil": v["id"], "nome": v["name"], "idioma": v.get("language"), "favorita": v["id"] in fav,
             "descricao": (v.get("description") or "")[:120]} for v in achadas[:40]]


def t_ver_mistura(nome: str, **_):
    d = _api(f"/api/mistura/{nome}")
    return {"meta": d["meta"], "medido": d["medido"], "padrao_do_estudio": {k: d["regra"][k] for k in ("real_pct", "motion_pct")}}


def t_aplicar_regra_canal(nome: str, **_):
    _api(f"/api/mistura/{nome}/regra", {})
    return {"ok": True, "padrao_do_estudio": "40% real · resto IA · 20% de motion por cima"}


def t_estimar_creditos(nome: str, **_):
    return _api(f"/api/mistura/{nome}")["estimativa"]


def t_motion_indice(estilo: str = "", **_):
    """Sem estilo: os estilos de motion, uma linha cada. Com estilo: as cenas dele, uma linha cada."""
    from ..motion import pacotes
    if not estilo:
        return "\n".join(f"{e} | {len(pacotes.indice(e))} cenas" for e in pacotes.listar())
    if not pacotes.existe(estilo):
        raise RuntimeError(f"O estilo de motion '{estilo}' não existe. Chame motion_indice sem estilo para ver os que existem.")
    return pacotes.indice_texto(estilo)


def t_motion_detalhe(estilo: str, id: str, **_):
    from ..motion import pacotes
    return pacotes.detalhe(estilo, id)


def t_pegar_tarefa(id: str = "", **_):
    t = ia_guia.pegar(id or None)
    return t or {"aviso": "Nenhuma tarefa pendente.", "proximo_passo": "aguardar o projeto que está produzindo (ou motor_morph_estado)"}


def t_responder_tarefa(id: str, resposta, **_):
    r = ia_guia.responder(id, resposta)
    falta = r.get("restantes") or 0
    return {**r, "proximo_passo": f"ainda há {falta} tarefa(s): pegar_tarefa" if falta else "aguardar (a produção segue com a sua resposta)"}


# ---------------------------------------------------------------- linha do tempo (as mesmas operações da tela)
def _linha(nome: str, acao: str, corpo: dict | None = None):
    return _api(f"/api/linha/{nome}/{acao}" if acao else f"/api/linha/{nome}", corpo)


def t_linha_ler(nome: str, **_):
    """Visão curta para a IA (segundos, apelidos de trilha), sem o documento inteiro: menos tokens."""
    e = _linha(nome, "")
    doc, ap = e["documento"], e["apelidos"]
    seq = next(s for s in doc["sequencias"] if s["id"] == doc["aberta"])
    s = lambda q: round(q / doc["qps"], 2)  # noqa: E731
    return {"duracao_s": s(e["duracao"]), "editavel": doc.get("editavel"), "sincronia": doc.get("sincronia"), "avisos": e["avisos"],
            "trilhas": [{"id": t["id"], "apelido": ap[t["id"]], "tipo": t["tipo"], "nome": t["nome"],
                         **{k: True for k in ("escondida", "muda", "trancada") if t[k]}} for t in seq["trilhas"]],
            "clipes": [{"id": c["id"], "trilha": ap.get(c["trilha"]), "inicio_s": s(c["inicio"]), "dur_s": s(c["dur"]), "tipo": c["tipo"],
                        "nome": c.get("nome"), **({"estado": c["estado"]} if c.get("estado") != "pronto" else {}), **({"origem": c["origem"]} if c.get("origem") else {})}
                       for c in sorted(seq["clipes"], key=lambda c: (c["trilha"], c["inicio"]))],
            "proposta_pendente": [i["texto"] for i in (e.get("proposta") or {}).get("itens") or []],
            "quadros_por_segundo": doc["qps"]}


def t_linha_editar(nome: str, op: str, args: dict, **_):
    return _linha(nome, "op", {"op": op, "args": args, "origem": "ia"})


def t_linha_roteiro(nome: str, **_):
    return _linha(nome, "roteiro")["texto"]


def t_linha_aplicar_roteiro(nome: str, texto: str, so_conferir: bool = False, **_):
    return _linha(nome, "op", {"op": "roteiro", "args": {"texto": texto, "so_conferir": bool(so_conferir)}, "origem": "ia"})


def t_linha_achar_frase(nome: str, texto: str, **_):
    return _linha(nome, "achar", {"texto": texto})


def t_linha_cortar_frase(nome: str, texto: str, **_):
    achados = _linha(nome, "achar", {"texto": texto})["achados"]
    if not achados:
        raise RuntimeError("Essa frase não é falada na linha do tempo (ou já foi cortada).")
    return _linha(nome, "op", {"op": "palavras", "args": {"apagar": achados[0]["palavras"]}, "origem": "ia"})


def t_linha_ver_quadros(nome: str, tempos_s: list | None = None, **_):
    r = _linha(nome, "quadros", {"tempos_s": tempos_s or []})
    return {**r, "folha": f"projetos/{nome}/{r['folha']}"} if r.get("folha") else r


def t_linha_desfazer(nome: str, refazer: bool = False, **_):
    return _linha(nome, "refazer" if refazer else "desfazer", {})


def t_linha_versoes(nome: str, salvar: str = "", restaurar: str = "", **_):
    if salvar:
        return _linha(nome, "versoes", {"nome": salvar})
    if restaurar:
        return _linha(nome, f"versoes/{restaurar}/restaurar", {})
    return _linha(nome, "")["versoes"]


def t_linha_gravar(nome: str, esperar_segundos: int = ESPERA_S, **_):
    r = _linha(nome, "gravar", {})
    return {**(r if isinstance(r, dict) else {"resultado": r}), **_esperar(nome, esperar_segundos)}


OPS_LINHA = ("mover {clipes:[id], delta|inicio (quadros), trilha?} · aparar {clipe, lado:esq|dir, quadro} · dividir {clipe, quadro} · "
             "apagar {clipes:[id], fechar?} · duplicar {clipe, inicio?} · editar {clipe, volume?, velocidade?, fade_in?, fade_out?, nome?, midia?} · "
             "trilha {acao: criar|renomear|ordem|escondida|muda|trancada|recolhida|papel|apagar, trilha?, tipo?, nome?, posicao?, valor?} · "
             "cortar_trecho {a, b} · palavras {apagar:[índice], devolver:[índice], tudo?} · pausas {depois_de?, ate_ms?, maior_que_ms?, devolver?}")


OBJ = {"type": "object"}
ESPERA = {"type": "integer", "description": f"segura a resposta até a etapa terminar, no máximo este tempo em segundos (padrão {ESPERA_S}, "
                                             f"teto {ESPERA_MAX_S}; 0 = volta na hora)"}
FERRAMENTAS = {
    "motor_morph_instrucoes": (t_instrucoes, "Instruções completas da produção no MOTOR MORPH (leia antes de começar).", {}),
    "motor_morph_estado": (t_estado, "Situação geral: servidor, IA guia, tarefas pendentes, estilos e projetos recentes.", {}),
    "listar_projetos": (t_listar_projetos, "Lista os projetos com estado e etapa atual.", {}),
    "ver_projeto": (t_ver_projeto, "Detalhes de um projeto: etapas, avisos, registro e início do roteiro.",
                    {"nome": {"type": "string"}}, ["nome"]),
    "ler_roteiro": (t_ler_roteiro, "Roteiro completo com fontes e pendências.", {"nome": {"type": "string"}}, ["nome"]),
    "criar_projeto": (t_criar_projeto, "Cria um projeto de vídeo e produz até a etapa 'ate' (padrão: roteiro). Tamanho em "
                      "caracteres com espaços.",
                      {"titulo": {"type": "string"}, "ideia": {"type": "string", "description": "o que o vídeo deve contar"},
                       "roteiro": {"type": "string", "description": "roteiro pronto (é preservado)"},
                       "estilo": {"type": "string", "description": "estilo do canal (veja motor_morph_estado)"},
                       "caracteres": {"type": "integer"}, "voz_perfil": {"type": "string", "description": "id de listar_vozes"},
                       "nicho": {"type": "string"}, "publico": {"type": "string"}, "tom": {"type": "string"},
                       "formato": _FORMATO,
                       "ate": {"type": "string", "description": "roteiro, voz, tempos, direcao, midia, legenda, render_cenas, montagem ou miniatura"},
                       "esperar_segundos": ESPERA},
                      ["titulo"]),
    "configurar_projeto": (t_configurar_projeto, "Muda campos do projeto (os mesmos da interface).",
                           {"nome": {"type": "string"}, "campos": OBJ}, ["nome", "campos"]),
    "produzir": (t_produzir, "Roda o projeto até a etapa 'ate' (refazer=true refaz essa etapa) e já espera: volta quando terminar, "
                 "quando houver tarefa para você ou no tempo máximo.",
                 {"nome": {"type": "string"}, "ate": {"type": "string"}, "refazer": {"type": "boolean"}, "esperar_segundos": ESPERA}, ["nome"]),
    "aguardar": (t_aguardar, "Acompanha a produção; volta quando terminar, quando houver tarefa para você ou no tempo máximo.",
                 {"nome": {"type": "string"}, "max_segundos": {"type": "integer"}}, ["nome"]),
    "aprovar_roteiro": (t_aprovar_roteiro, "Aprova o roteiro (opcionalmente com o texto editado) e libera a narração.",
                        {"nome": {"type": "string"}, "texto": {"type": "string"}}, ["nome"]),
    "listar_vozes": (t_listar_vozes, "Vozes da biblioteca (favoritas primeiro).",
                     {"busca": {"type": "string"}, "idioma": {"type": "string"}}),
    "ver_mistura": (t_ver_mistura, "Mistura do material por tempo de tela: meta × medido (real da internet, IA, motion) e de onde veio o real.",
                    {"nome": {"type": "string"}}, ["nome"]),
    "aplicar_regra_canal": (t_aplicar_regra_canal, "Volta a mistura ao padrão do estúdio (40% real, resto IA, 20% de motion por cima). Só quando a pessoa pedir.",
                            {"nome": {"type": "string"}}, ["nome"]),
    "estimar_creditos": (t_estimar_creditos, "Estimativa de créditos/tokens do projeto (regra de três com as medições).",
                         {"nome": {"type": "string"}}, ["nome"]),
    "linha_ler": (t_linha_ler, "Linha do tempo do projeto: trilhas, clipes (id, início e duração em segundos), estados e a proposta pendente.",
                  {"nome": {"type": "string"}}, ["nome"]),
    "linha_editar": (t_linha_editar, "Edita a linha do tempo com as mesmas operações da tela (tempos em QUADROS, 30 por segundo). No Passo a "
                     "passo vira proposta para o dono aprovar; no 100% automático aplica direto. Operações: " + OPS_LINHA,
                     {"nome": {"type": "string"}, "op": {"type": "string"}, "args": OBJ}, ["nome", "op", "args"]),
    "linha_roteiro": (t_linha_roteiro, "A linha do tempo como texto numerado (clipes e fala palavra#índice): edite o texto em vez de contar quadros.",
                      {"nome": {"type": "string"}}, ["nome"]),
    "linha_aplicar_roteiro": (t_linha_aplicar_roteiro, "Devolve o roteiro montado editado: ~~palavra#i~~ ou palavra sem o #i = apagar; linha de clipe "
                              "apagada = tira o clipe e fecha o buraco. Tudo ou nada. so_conferir=true mostra a diferença sem aplicar.",
                              {"nome": {"type": "string"}, "texto": {"type": "string"}, "so_conferir": {"type": "boolean"}}, ["nome", "texto"]),
    "linha_achar_frase": (t_linha_achar_frase, "Onde uma frase é falada (quadros), respeitando o que já foi cortado.",
                          {"nome": {"type": "string"}, "texto": {"type": "string"}}, ["nome", "texto"]),
    "linha_cortar_frase": (t_linha_cortar_frase, "Apaga a frase falada (apagar texto = apagar vídeo: o resto anda para trás).",
                           {"nome": {"type": "string"}, "texto": {"type": "string"}}, ["nome", "texto"]),
    "linha_ver_quadros": (t_linha_ver_quadros, "Folha com até 8 quadros parados do vídeo editado (tirados na placa), para conferir o que fez.",
                          {"nome": {"type": "string"}, "tempos_s": {"type": "array", "items": {"type": "number"}}}, ["nome"]),
    "linha_desfazer": (t_linha_desfazer, "Desfaz (ou refaz, refazer=true) o último passo da linha do tempo.",
                       {"nome": {"type": "string"}, "refazer": {"type": "boolean"}}, ["nome"]),
    "linha_versoes": (t_linha_versoes, "Lista as versões; salvar='nome' guarda uma; restaurar='id' volta a ela (desfazível).",
                      {"nome": {"type": "string"}, "salvar": {"type": "string"}, "restaurar": {"type": "string"}}, ["nome"]),
    "linha_gravar": (t_linha_gravar, "Monta o vídeo de novo a partir da linha do tempo (motor do MOTOR MORPH na placa) e já espera terminar.",
                     {"nome": {"type": "string"}, "esperar_segundos": ESPERA}, ["nome"]),
    "motion_indice": (t_motion_indice, "Catálogo de motion em índice curto. Sem 'estilo': os estilos, uma linha cada. Com 'estilo': as cenas "
                      "dele, uma linha cada (id | papel, tela | palavras | para que serve | quando não usar).",
                      {"estilo": {"type": "string"}}),
    "motion_detalhe": (t_motion_detalhe, "Ficha inteira de UMA cena de motion (campos, limites de letras, exemplo), pelo id do índice.",
                       {"estilo": {"type": "string"}, "id": {"type": "string"}}, ["estilo", "id"]),
    "pegar_tarefa": (t_pegar_tarefa, "Próxima tarefa de texto que o MOTOR MORPH pediu à IA guia (papel, pedido e formato).",
                     {"id": {"type": "string"}}),
    "responder_tarefa": (t_responder_tarefa, "Entrega a resposta de uma tarefa: um objeto JSON no formato_resposta dela.",
                         {"id": {"type": "string"}, "resposta": OBJ}, ["id", "resposta"]),
}


# Próximo passo e armadilhas conhecidas de cada ferramenta. Vão no fim de TODA resposta, a de erro também: a IA barata
# perde o fio entre uma chamada e outra e repete o que já fez (um 2.º criar_projeto faz outro vídeo). Com o trilho na
# própria resposta ela não depende de reler as instruções. A ferramenta que sabe o estado devolve o passo em 'proximo_passo'.
REENVIO = "não reenvie a mesma chamada sem mudar nada: releia o erro e corrija o argumento que ele aponta"
TRILHO = {  # ferramenta: (próximo passo, armadilhas)
    "motor_morph_instrucoes": ("motor_morph_estado", ()),
    "motor_morph_estado": ("tarefa pendente: pegar_tarefa; vídeo novo: criar_projeto; projeto que já existe: ver_projeto",
                       ("projeto com estado 'rodando' já está produzindo: use aguardar, não produzir",)),
    "listar_projetos": ("ver_projeto com o nome escolhido", ()),
    "ver_projeto": ("estado 'rodando': aguardar; 'falhou': corrigir e produzir com refazer=true; 'parado': produzir; 'pronto': o vídeo está em saida/",
                    ("o registro traz só o fim: decida pelo campo estado",)),
    "ler_roteiro": ("conferido (fatos com fonte, tamanho perto do alvo): aprovar_roteiro; para mudar, mande o texto editado nele",
                    ("tamanho é em caracteres com espaços, nunca em minutos", "o que não tem fonte é pendência do dono: não invente")),
    "criar_projeto": ("aguardar",
                      ("não chame de novo se demorar ou der erro de tempo: cada chamada cria OUTRO projeto; confira com listar_projetos",
                       "tamanho em caracteres com espaços, nunca em minutos")),
    "configurar_projeto": ("produzir com refazer=true na etapa que o campo muda", ("mudar o campo não refaz nada sozinho",)),
    "produzir": ("aguardar", ("não reenvie com o estado 'rodando': o servidor recusa; use aguardar",
                              "refazer=true refaz a etapa pedida e as que dependem dela: gasta tempo e placa de vídeo")),
    "aguardar": ("produzir a etapa que falta", ("voltou no tempo máximo com o estado 'rodando': chame aguardar de novo, não produzir",
                                                "tarefa pendente segura a produção até você responder")),
    "aprovar_roteiro": ("produzir com ate='midia' (voz, tempos, direção e mídia); depois ver_mistura e produzir com ate='miniatura'",
                        ("aprovar libera a narração (minutos de placa de vídeo): só com o roteiro conferido",
                         "sem o campo texto, vale o roteiro como está")),
    "listar_vozes": ("use o voz_perfil escolhido em criar_projeto ou em configurar_projeto", ()),
    "ver_mistura": ("longe da meta que a pessoa escolheu: diga quantas cenas caíram na reserva e pergunte se busca de novo", ()),
    "aplicar_regra_canal": ("ver_mistura para conferir", ()),
    "estimar_creditos": ("mostre a estimativa ao dono antes de gastar", ()),
    "linha_ler": ("linha_editar ou linha_aplicar_roteiro; confira com linha_ver_quadros",
                  ("linha_ler mostra segundos; linha_editar pede QUADROS (30 por segundo)",)),
    "linha_editar": ("linha_ler para conferir; linha_gravar quando terminar de editar",
                     ("tempos em quadros, não em segundos", "no Passo a passo a operação vira proposta para o dono aprovar: não repita esperando efeito",
                      "errou: linha_desfazer")),
    "linha_roteiro": ("edite o texto e devolva com linha_aplicar_roteiro, primeiro com so_conferir=true", ()),
    "linha_aplicar_roteiro": ("so_conferir=true mostrou só a diferença: chame de novo sem ele para aplicar; depois linha_gravar",
                              ("tudo ou nada: um erro no texto recusa a edição inteira", "palavra sem o #índice conta como apagada")),
    "linha_achar_frase": ("linha_cortar_frase, ou linha_editar com os quadros achados", ()),
    "linha_cortar_frase": ("linha_ver_quadros para conferir; linha_gravar quando terminar de editar",
                           ("não reenvie: a frase já saiu, e a 2.ª chamada dá erro ou corta outra frase igual", "linha_desfazer devolve o corte")),
    "linha_ver_quadros": ("abra a folha de quadros (campo folha) para conferir o que mudou", ()),
    "linha_desfazer": ("linha_ler para conferir", ("cada chamada desfaz mais um passo",)),
    "linha_versoes": ("linha_ler para conferir", ("restaurar troca a linha do tempo inteira (dá para desfazer)",)),
    "linha_gravar": ("aguardar", ("não reenvie: a montagem já começou",)),
    "motion_indice": ("sem estilo: chame de novo com o estilo escolhido; com estilo: motion_detalhe com o id da cena",
                      ("o índice é só para escolher: os campos e os limites de letras estão em motion_detalhe",)),
    "motion_detalhe": ("escreva os campos da cena dentro dos limites de letras da ficha",
                       ("id que não está no índice é recusado: copie o id do índice, não invente",)),
    "pegar_tarefa": ("responder_tarefa com o mesmo id e um objeto JSON no formato_resposta", ()),  # as armadilhas vão na própria tarefa
    "responder_tarefa": ("aguardar", ("não reenvie a mesma resposta: vale a primeira",)),
}


def _trilho(nome: str, r=None, erro: str | None = None) -> str:
    """As duas linhas do fim de toda resposta: PRÓXIMO PASSO (o da ferramenta, ou o que ela mesma calculou pelo estado)
    e ARMADILHAS. No erro, o passo é corrigir e a 1.ª armadilha é não reenviar igual."""
    passo, armadilhas = TRILHO.get(nome, ("motor_morph_estado", ()))
    if erro is not None:
        rodando = "já está rodando" in erro
        passo = "o projeto já está produzindo: aguardar" if rodando else "corrija o que o erro diz e chame de novo"
        armadilhas = armadilhas if rodando else (REENVIO, *armadilhas)
    elif isinstance(r, dict) and r.get("proximo_passo"):
        passo = r["proximo_passo"]
    return f"\n\nPRÓXIMO PASSO: {passo}" + (f"\nARMADILHAS: {'; '.join(armadilhas)}" if armadilhas else "")


def _lista():
    out = []
    for nome, (fn, desc, props, *req) in FERRAMENTAS.items():
        out.append({"name": nome, "description": desc,
                    "inputSchema": {"type": "object", "properties": props, "required": req[0] if req else []}})
    return out


def _responder(mid, resultado=None, erro=None):
    msg = {"jsonrpc": "2.0", "id": mid}
    msg.update({"error": erro} if erro else {"result": resultado})
    _saida.write((json.dumps(msg, ensure_ascii=False) + "\n").encode("utf-8"))
    _saida.flush()


def _tratar(msg: dict):
    metodo, mid, par = msg.get("method"), msg.get("id"), msg.get("params") or {}
    if mid is None:  # notificação (ex.: notifications/initialized): não tem resposta
        return
    if metodo == "initialize":
        _cliente["nome"] = ((par.get("clientInfo") or {}).get("name") or "IA guia")
        ia_guia.registrar_conexao(_cliente["nome"])
        return _responder(mid, {"protocolVersion": par.get("protocolVersion") or "2025-06-18",
                                "capabilities": {"tools": {"listChanged": False}},
                                "serverInfo": {"name": "motor_morph", "version": "2.0"},
                                "instructions": t_instrucoes()})
    if metodo == "ping":
        return _responder(mid, {})
    if metodo == "tools/list":
        return _responder(mid, {"tools": _lista()})
    if metodo == "tools/call":
        ia_guia.registrar_conexao(_cliente["nome"])
        nome, args = par.get("name"), par.get("arguments") or {}
        if nome not in FERRAMENTAS:
            return _responder(mid, erro={"code": -32602, "message": f"ferramenta desconhecida: {nome}. As que existem: {', '.join(FERRAMENTAS)}"})
        _token[0] = (par.get("_meta") or {}).get("progressToken")
        try:
            if nome not in ("motor_morph_instrucoes", "pegar_tarefa", "responder_tarefa", "motion_indice", "motion_detalhe"):
                _servidor_no_ar()
            r = FERRAMENTAS[nome][0](**args)
            trilho = _trilho(nome, r)
            if isinstance(r, dict):
                r = {k: v for k, v in r.items() if k != "proximo_passo"}  # sai no fim, uma vez só
            texto = r if isinstance(r, str) else json.dumps(r, ensure_ascii=False, indent=1)
            return _responder(mid, {"content": [{"type": "text", "text": texto + trilho}], "isError": False})
        except Exception as e:  # erro da ferramenta volta como resultado, para a IA ler o motivo e corrigir
            return _responder(mid, {"content": [{"type": "text", "text": f"Erro: {e}" + _trilho(nome, erro=str(e))}], "isError": True})
        finally:
            _token[0] = None
    return _responder(mid, erro={"code": -32601, "message": f"método não suportado: {metodo}"})


def main() -> int:
    global _saida
    _saida = sys.stdout.buffer
    sys.stdout = sys.stderr  # qualquer print do MOTOR MORPH vai para o stderr e não quebra o protocolo
    for linha in sys.stdin.buffer:
        if not linha.strip():
            continue
        try:
            msg = json.loads(linha)
        except ValueError:
            continue
        _tratar(msg)
    return 0
