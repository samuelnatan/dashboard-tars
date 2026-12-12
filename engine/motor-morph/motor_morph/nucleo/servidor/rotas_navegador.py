# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Geração no navegador (tela 28, decisão 14): as cenas de imagem gerada (tipo "ia") viram pedidos para gerar no site, na
conta do próprio cliente.

Dois caminhos, os dois terminam na pasta temporária do projeto (web.pasta_temp_imagens) e entram nas cenas por
"Importar o que chegou" (web._importar_temp):
- Reserva: o cliente copia o prompt e o nome do arquivo, gera no site e baixa; o vigia da pasta Downloads
  (web.coletar_downloads) pega todo arquivo "motor_morph__<projeto>__cena_NN".
- Extensão própria (pasta extensao/): mostra os pedidos dentro do site, cola o prompt, devolve a imagem nova por
  /api/receber-imagem e PARA se aparecer verificação de robô ou aviso de limite.

- GET  /api/navegador                       estado da tela 28: aceite, pausa, extensão vista, pasta Downloads, pedidos e "flow"
                                            (último login conferido, janela aberta, teto de imagens extras por bloco)
- GET  /api/navegador/pedidos               (só da extensão) os pedidos, se o cliente aceitou o risco; registra o contato
                                            e "navegador" (padrão do Windows e os que aceitam a extensão)
- GET  /api/navegador/extensao-instalada    lê os perfis dos navegadores deste PC: ok, atencao ou falta
- GET  /api/navegador/historico             até 200 fatos da geração no navegador, o mais novo primeiro
- POST /api/navegador/abrir {qual}          "extensao": Explorador com a pasta da extensão selecionada; "extensoes" + "navegador":
                                            abre uma janela daquele navegador (a tela copia o endereço das extensões
                                            para colar); outro valor: a pasta Downloads
- POST /api/navegador/verificacao {tipo}    (só da extensão) o site pediu verificação de robô, acusou atividade incomum ou
                                            avisou de limite: PAUSA a fila na hora e o MOTOR MORPH mostra o aviso (15/11, Beta)
- POST /api/navegador/continuar             (só da extensão) o "Continuar" do painel dela: tira a pausa que o aviso pôs
- POST /api/navegador/painel                (só da extensão, 0.4.0) o que o painel vê agora: caixa, botão, erro
- POST /api/navegador/fila/adicionar        (só da extensão, 0.4.0) a lista de prompts do painel entra na fila
- POST /api/navegador/recusado {fila}       (só da extensão, 0.7.4) o site recusou o prompt: a cena que espera segue na hora
"""
from __future__ import annotations

import os
import re
import tempfile
import time
from pathlib import Path

from ..util import PROGRAMA, RAIZ, ler_json
from ..midia.geracao import AVISOS_VERIFICACAO, verificacao_pendente  # noqa: F401  o chat e os testes leem daqui
from . import navegador_galeria, navegador_historico, navegador_pc

PASTA_EXTENSAO = PROGRAMA / "extensao"
# Os sites que a extensão atende (um adaptador por site em extensao/adapters.js, AS_SITES). "testado" só depois de um teste de
# verdade no navegador do cliente; "em conferência" = testado, mas parou de entregar; "ainda não" = pedido, mas ainda sem
# adaptador (o endereço precisa ser visto antes).
SITES = [
    # testado em 03/12 no navegador de referência; desde as 20h47 do mesmo dia, 6 pedidos e nenhuma imagem
    {"id": "flow", "nome": "Flow", "endereco": "https://flow.google.com", "estado": "em conferência"},  # testado em 03/12; sem entrega desde 03/12 à noite (extensão 0.7.3 a conferir)
    {"id": "chatgpt", "nome": "ChatGPT", "endereco": "https://chatgpt.com", "estado": "não testado"},
    {"id": "meta", "nome": "Meta AI (e Vibes)", "endereco": "https://www.meta.ai", "estado": "não testado"},
    {"id": "gemini", "nome": "Gemini", "endereco": "https://gemini.google.com", "estado": "não testado"},
    {"id": "grok", "nome": "Grok", "endereco": "https://grok.com", "estado": "não testado"},
    {"id": "dreamina", "nome": "Dreamina (Seedance)", "endereco": "https://dreamina.capcut.com", "estado": "não testado"},
    {"id": "qwen", "nome": "Qwen", "endereco": "https://chat.qwen.ai", "estado": "não testado"},
    {"id": "dola", "nome": "Dola", "endereco": "", "estado": "ainda não"},
    {"id": "vids", "nome": "Google Vids", "endereco": "", "estado": "ainda não"},
    {"id": "canva", "nome": "Canva", "endereco": "", "estado": "ainda não"},
]
_CONTATO: dict = {}  # última vez que a extensão pediu a lista: {"quando": epoch, "site": a aba (ou a origem, extensão < 0.3.6)}


def _temp(projeto: str) -> Path:  # o mesmo lugar de web.pasta_temp_imagens, sem criar pasta para cada projeto
    return Path(tempfile.gettempdir()) / "MOTOR_MORPH_imagens" / projeto


def pedidos_do_projeto(pasta: Path) -> list[dict]:
    """Uma linha por cena de imagem gerada: o prompt, o nome que o arquivo baixado deve ter e se já chegou."""
    cenas = ler_json(pasta / "direcao" / "cenas.json") or []
    chegou = {f.stem: f.name for f in _temp(pasta.name).glob("cena_*.*")} if _temp(pasta.name).is_dir() else {}
    na_cena = {m["n"] for m in ler_json(pasta / "midia" / "midia.json") or [] if (m.get("fonte") or {}).get("provedor") == "geracao_externa"}
    retrato = ((ler_json(pasta / "projeto.json") or {}).get("entrada") or {}).get("formato") == "9:16"  # o mesmo teste de etapa.py
    out = []
    for c in cenas:
        if c.get("tipo") != "ia":
            continue
        n = int(c["n"]) + 1  # numeração da tela, igual a _importar_temp
        cena = f"cena_{n:02d}"
        out.append({"n": n, "fala": str(c.get("fala") or "")[:200], "prompt": c.get("prompt_ia") or c.get("descricao") or "",
                    "arquivo": f"motor_morph__{pasta.name}__{cena}", "cena": cena, "chegou": chegou.get(cena),
                    "na_cena": int(c["n"]) in na_cena, "retrato": retrato})
    return out


def _projetos() -> list[dict]:
    """Projetos com cenas de imagem gerada e montagem ainda não feita, do mais novo ao mais velho."""
    out = []
    for p in sorted((RAIZ / "projetos").glob("*/projeto.json"), reverse=True):
        m = ler_json(p) or {}
        if m.get("arquivado") or ((m.get("etapas") or {}).get("montagem") or {}).get("status") == "ok":
            continue
        ped = pedidos_do_projeto(p.parent)
        if ped:
            out.append({"nome": p.parent.name, "titulo": m.get("nome_exibicao") or (m.get("entrada") or {}).get("titulo") or p.parent.name,
                        "midia_pronta": (p.parent / "midia" / "midia.json").is_file(), "pedidos": ped})
    return out


def estado() -> dict:
    from ..config import cfg
    from .web import PORTA, pasta_downloads
    c = cfg()
    from ..credencial import extensao
    from ..midia import flow_estado
    return {"navegador": navegador_pc.resumo(),  # o navegador padrão deste PC e os que aceitam a extensão
            "porta": PORTA, "codigo_copiar": f"{extensao()}@{PORTA}",  # a extensão guarda o código e a porta de uma vez
            "flow": flow_estado.ler("flow"),  # login conferido no perfil do MOTOR MORPH e teto de imagens extras por bloco
            "aceite": bool(c.get("navegador_aceite")), "pausado": bool(c.get("navegador_pausado")), "verificacao": verificacao_pendente(),
            "codigo_extensao": extensao(),  # colado uma vez no painel da extensão (auditoria do amigo, 17/11)
            "extensao": {"pasta": str(PASTA_EXTENSAO), "vista": _CONTATO.get("quando"), "site": _CONTATO.get("site"),
                         "versao": _CONTATO.get("versao") or "", "sem_codigo": _CONTATO.get("sem_codigo"),
                         "painel": _CONTATO.get("painel"),
                         "versao_pasta": (ler_json(PASTA_EXTENSAO / "manifest.json") or {}).get("version", "")},
            "downloads": str(pasta_downloads()), "projetos": _projetos(), "sites": SITES}


def verificacao(tipo: str) -> dict:
    """A extensão viu verificação, atividade incomum ou limite: pausa a fila (o mesmo que o ⏸ da tela 28), com o motivo."""
    from .web import _salvar_config
    if tipo not in AVISOS_VERIFICACAO:
        raise ValueError("tipo de aviso desconhecido")
    _salvar_config({"navegador_pausado": True, "navegador_verificacao": AVISOS_VERIFICACAO[tipo]})
    navegador_historico.anotar("pausa", site=_CONTATO.get("site") or "", texto=AVISOS_VERIFICACAO[tipo])
    return {"ok": True, "aviso": AVISOS_VERIFICACAO[tipo]}


def recusado(dados: dict) -> dict:
    """A extensão viu o site recusar o prompt (política de conteúdo): a cena que espera este pedido falha na hora, sem os
    5 min, e a recusa não conta como falha do Flow (revisão 11/12)."""
    from ..midia.geracao import FILA_EXTERNA
    fila = str(dados.get("fila") or "")
    if not re.fullmatch(r"[0-9a-f]{16}", fila):
        raise ValueError("pedido da fila inválido")
    if (FILA_EXTERNA / f"{fila}.json").exists():  # a produção ainda espera: o pedido que ela largou não deixa marca
        (FILA_EXTERNA / f"{fila}.recusado").touch()
    return {"ok": True}


def continuar() -> dict:
    """O "Continuar" do painel da extensão só tira a pausa que o aviso do site pôs; a pausa dada à mão no MOTOR MORPH fica."""
    from ..config import cfg
    from .web import _salvar_config
    if not cfg().get("navegador_verificacao"):
        return {"ok": True, "pausado": bool(cfg().get("navegador_pausado"))}
    _salvar_config({"navegador_pausado": False, "navegador_verificacao": ""})
    navegador_historico.anotar("continuou", site=_CONTATO.get("site") or "")
    return {"ok": True, "pausado": False}


def pedidos_externos(origem: str, aba: str = "", versao: str = "") -> dict:
    """O que a extensão recebe. Sem o aceite do risco (tela 28) não vai nada: a extensão mostra o aviso e espera.
    aba: o site da aba onde o painel dela está (0.3.6), para a tela dizer em qual aba ela foi vista."""
    from ..config import cfg
    c = cfg()
    _CONTATO.update(quando=time.time(), site=re.sub(r"[^\w.:-]", "", aba)[:80] or origem, versao=re.sub(r"[^\d.]", "", versao)[:12])
    ops = navegador_galeria.opcoes()  # opções de cada site e site dos pedidos: vão em toda resposta, até na recusa
    if not c.get("navegador_aceite"):
        return {"ok": False, "motivo": "Abra o MOTOR MORPH › Geração no navegador e aceite usar por sua conta e risco."} | ops
    if c.get("navegador_pausado"):
        aviso = verificacao_pendente()
        return {"ok": False, "pausado": True, "verificacao": aviso,
                "motivo": f"Pausado: {aviso}." if aviso else "Pausado no MOTOR MORPH (Geração no navegador › Continuar)."} | ops
    return {"ok": True, "projetos": [{**p, "pedidos": [x for x in p["pedidos"] if not x["chegou"] and not x["na_cena"]]} for p in _projetos()]} | ops


def anotar_envio(tipo: str, projeto: str, arquivo: str, texto: str) -> None:
    navegador_historico.anotar(tipo, site=_CONTATO.get("site") or "", projeto=projeto, arquivo=arquivo, texto=texto)


def recusa_envio(projeto: str, nome: str, fila: str) -> str | None:
    """Envio da extensão (receber-imagem): respeita o aceite, e no envio direto ao projeto só aceita uma cena que ainda
    está pendente nele (nada de gravar arquivo em qualquer projeto). A pausa não recusa: o pedido já existe e a imagem
    pronta não pode ser jogada fora (a extensão geraria de novo e gastaria o limite da conta). None = pode receber."""
    from ..config import cfg
    if not cfg().get("navegador_aceite"):
        return "Falta o aceite do aviso de risco: aceite na tela Geração no navegador do MOTOR MORPH."
    if not fila and not any(x["cena"] == nome and not x["na_cena"] for x in pedidos_do_projeto(RAIZ / "projetos" / projeto)):
        return "essa cena não está pendente no projeto"
    return None


CAMPOS_PAINEL = {"versao": 12, "site": 80, "lote": 5, "caixa": 5, "botao": 80, "fase": 40, "erro": 300, "oculta": 5,
                 "entregues": 6, "falhas": 6, "proporcao": 10, "modelo": 60,
                 "texto": 60, "midias": 6, "grandes": 6, "novas": 6, "maior_nova": 6, "fontes_novas": 130, "via": 80, "rede": 120, "texto_apos": 60}


def painel(dados: dict) -> dict:
    """0.4.0: o que o painel da extensão vê agora (achou a caixa de texto? qual botão? último erro? aba escondida?).
    Aparece em GET /api/navegador (24/11: "vê a fila mas não envia" sem dizer por quê). Fase, erro e hora vão também para
    a pasta da fila (sem ".json": lá todo .json é pedido), porque a produção roda em outro processo (geracao.extensao_parada)."""
    from ..midia.geracao import FILA_EXTERNA
    from ..util import gravar_json
    _CONTATO["painel"] = {k: str(dados.get(k, ""))[:n] for k, n in CAMPOS_PAINEL.items()} | {"quando": time.time()}
    gravar_json(FILA_EXTERNA / "painel", {k: _CONTATO["painel"][k] for k in ("fase", "erro", "quando")})
    return {"ok": True}


def rede(dados: dict) -> dict:
    """0.5.0: o que o gravador da extensão viu na rede do site (método, endereço, situação, tipo e o começo da resposta;
    nunca cabeçalhos nem cookies). Guarda em cache/rede_navegador/<dia>.jsonl, fora do git, para o mapa do Flow."""
    import json
    from datetime import date
    eventos = [e for e in (dados.get("eventos") or []) if isinstance(e, dict)][:500]
    d = RAIZ / "cache" / "rede_navegador"
    d.mkdir(parents=True, exist_ok=True)
    with open(d / f"{date.today().isoformat()}.jsonl", "a", encoding="utf-8") as f:
        for e in eventos:
            f.write(json.dumps({k: str(e.get(k, ""))[:6000] for k in ("quando", "metodo", "url", "tipo", "situacao", "mime", "bytes", "resposta")},
                               ensure_ascii=False) + "\n")
    return {"ok": True, "gravados": len(eventos)}


def _pasta_saida(nome: str) -> str:
    nome = re.sub(r"[^\w \-]", "", str(nome or "")).strip()[:60]
    return nome or "MOTOR MORPH imagens"


def adicionar_lista(dados: dict) -> dict:
    """0.4.0: a lista de prompts escrita no painel (um por parágrafo) entra na fila de imagens, atrás da produção; cada
    imagem vai para Downloads/<pasta de saída>. Respeita aceite e pausa como o resto da geração no navegador."""
    from ..config import cfg
    from ..midia.geracao import FILA_EXTERNA
    from ..util import gravar_json, sha
    if not cfg().get("navegador_aceite"):
        raise ValueError("Aceite primeiro o aviso de risco na tela Geração no navegador.")
    prompts = [str(p).strip()[:4000] for p in (dados.get("prompts") or []) if str(p).strip()][:200]
    if not prompts:
        raise ValueError("Escreva pelo menos um prompt.")
    pasta, retrato, agora = _pasta_saida(dados.get("pasta")), bool(dados.get("retrato")), time.time()
    FILA_EXTERNA.mkdir(parents=True, exist_ok=True)
    for i, p in enumerate(prompts):
        pid = sha(f"lista|{pasta}|{i}|{p}|{agora}")[:16]
        gravar_json(FILA_EXTERNA / f"{pid}.json", {"id": pid, "prompt": p + (" (vertical 9:16)" if retrato else ""), "original": p, "retrato": retrato,
                                                   "video": False, "criado": agora + i / 1000, "pasta": pasta, "ordem": i + 1})
    return {"ok": True, "na_fila": len(prompts), "pasta": pasta}


def salvar_da_lista(pid: str, pasta: str, corpo: bytes, ext: str) -> str:
    """A imagem de um prompt da lista própria: Downloads/<pasta>/<ordem>_<id><ext>; o pedido sai da fila."""
    from ..midia.geracao import FILA_EXTERNA
    from .web import pasta_downloads
    pedido = FILA_EXTERNA / f"{pid}.json"
    d = pasta_downloads() / _pasta_saida(pasta)
    d.mkdir(parents=True, exist_ok=True)
    nome = f"{int((ler_json(pedido) or {}).get('ordem') or 0):03d}_{pid}{ext}"
    (d / nome).write_bytes(corpo)
    pedido.unlink(missing_ok=True)
    return nome


def esperando_aceite() -> int:
    """Pedidos de imagem da produção parados porque falta o aceite (a pessoa não achava a chave)."""
    from ..config import cfg
    from ..midia.geracao import FILA_EXTERNA
    # shortcut: conta só a fila da produção, não os pedidos por cena dos projetos (ler todos a cada atualização pesa)
    return 0 if cfg().get("navegador_aceite") else len(list(FILA_EXTERNA.glob("*.json")))


def fila_externa_lida() -> dict:
    """GET /api/navegador/fila: sem aceite ou em pausa não entrega pedidos nem marca a extensão como viva."""
    from ..config import cfg
    from ..midia.geracao import fila_externa
    c = cfg()
    if not c.get("navegador_aceite") or c.get("navegador_pausado"):
        return {"pedidos": [], "pausado": bool(c.get("navegador_pausado"))}
    return {"pedidos": fila_externa()}


def drenar(arq, tam: int) -> None:
    """Recusa de envio: lê e joga fora o corpo (até 200 MB) para o navegador receber o motivo, não "Failed to fetch"."""
    try:
        tam = min(tam, 200 * 2**20)
        while tam > 0 and (bloco := arq.read(min(tam, 1 << 20))):
            tam -= len(bloco)
    except OSError:
        pass


def registrar_entrega(q: dict, fila: str, projeto: str, nome: str, ext: str, corpo: bytes, pedido: dict) -> None:
    """Toda entrega aceita vai para a tela Geração de IA, com o prompt (lido antes de a fila apagar o pedido), a pasta de
    destino e o caminho final. q = a query do envio; pedido = o .json da fila (vazio no envio direto a uma cena)."""
    from .web import pasta_downloads, pasta_temp_imagens
    ext = ext or Path(nome).suffix
    site = (q.get("site") or [""])[0]
    faltou = (q.get("faltou") or [""])[0]
    try:  # a galeria nunca pode derrubar uma entrega já gravada
        if pasta := pedido.get("pasta"):
            destino, caminho, prompt = f"para a pasta {pasta} em Downloads", pasta_downloads() / _pasta_saida(pasta) / nome, pedido.get("original") or pedido.get("prompt")
        elif fila:
            destino, caminho, prompt = "para a produção", "", pedido.get("original") or pedido.get("prompt")  # o arquivo final é da produção; fica a cópia
        else:
            destino, caminho = f"para a cena {nome[5:].lstrip('0')} do projeto {projeto}", pasta_temp_imagens(projeto) / (nome + ext)
            prompt = next((x["prompt"] for x in pedidos_do_projeto(RAIZ / "projetos" / projeto) if x["cena"] == nome), "")
    except (OSError, ValueError, KeyError):
        return
    navegador_galeria.registrar(site=site if re.fullmatch(r"[a-z0-9_-]{1,20}", site) else _CONTATO.get("site") or "", prompt=prompt or "",
                                destino=destino, caminho=str(caminho), corpo=corpo, ext=ext, projeto="" if fila else projeto,
                                faltou=faltou if re.fullmatch(r"[a-zA-Z0-9_,]{1,120}", faltou) else "")


def pedir(dados: dict) -> dict:
    """Prompts escritos na tela Geração de IA (um por parágrafo): entram na mesma fila da lista do painel da extensão."""
    prompts = dados.get("prompts") or re.split(r"\n\s*\n", str(dados.get("texto") or ""))
    return adicionar_lista({"prompts": prompts, "pasta": dados.get("pasta"), "retrato": dados.get("retrato")})


def GET(partes, dados, h):
    if partes == ["api", "geracao-ia"]:
        return navegador_galeria.tela()
    if partes[:3] == ["api", "geracao-ia", "arquivo"] and len(partes) == 4:
        p = navegador_galeria.arquivo(partes[3])  # só o que o índice conhece; FileNotFoundError vira 404
        h._arquivo(p.parent, p.name)
        return True
    if partes == ["api", "navegador"]:
        return estado()
    if partes == ["api", "navegador", "extensao-instalada"]:
        return navegador_pc.extensao_instalada(PASTA_EXTENSAO)
    if partes == ["api", "navegador", "historico"]:
        return navegador_historico.ler()
    return None


def POST(partes, dados, h):
    if partes == ["api", "geracao-ia", "opcoes"]:
        return navegador_galeria.gravar_opcoes(dados)
    if partes == ["api", "geracao-ia", "pedir"]:
        return pedir(dados)
    if partes == ["api", "geracao-ia", "mostrar"]:
        return navegador_galeria.mostrar(str(dados.get("id") or ""))
    if partes == ["api", "navegador", "abrir"]:
        from .web import pasta_downloads
        qual = dados.get("qual")
        alvo = PASTA_EXTENSAO if qual in ("extensao", "extensoes") else pasta_downloads()
        if not alvo.is_dir():
            raise ValueError(f"Pasta não encontrada: {alvo}")
        if qual == "extensoes":
            return navegador_pc.abrir_extensoes(str(dados.get("navegador") or "")) | {"pasta": str(alvo)}
        if qual == "extensao":
            navegador_pc.mostrar_pasta(alvo)  # abre a pasta-mãe com a da extensão selecionada
        else:
            os.startfile(str(alvo))  # noqa: S606  só abre o Explorador
        return {"ok": True, "pasta": str(alvo)}
    return None
