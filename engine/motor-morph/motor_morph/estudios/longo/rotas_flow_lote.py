# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Lote de prompts para o Flow: o painel copia de uma vez os prompts dos planos que valem o
Flow, ele cola numa extensão de lote do navegador dele, e as imagens que ela baixar voltam para o plano certo.

Integração só pelo texto copiado (um prompt por parágrafo, separados por linha em branco): nada da extensão de lote entra
no MOTOR MORPH. A extensão do produto continua sendo a da pasta extensao/.

Quais planos: em cada bloco, as FLOW_POR_ETAPA imagens geradas que ficam mais tempo na tela, e as miniaturas.
Ligação imagem → plano: pelo NOME do arquivo quando ele traz as palavras do prompt (muitas extensões de lote nomeiam assim);
senão pela ORDEM de chegada na pasta Downloads (a extensão gera na ordem da lista) e o item fica "a conferir": um prompt
que falha no site empurra as seguintes uma casa. Um código no fim do prompt poderia sair desenhado na imagem.
A imagem entra pela mesma troca da Revisão (web._trocar_cena): só aquela cena é renderizada de novo no "Retomar".

- GET  /api/flow-lote/<projeto>                    estado do lote (recolhe o que chegou na pasta Downloads)
- POST /api/flow-lote/<projeto> {acao: "copiar", por_prompt}   cria o lote com o que falta e devolve o texto
- POST /api/flow-lote/<projeto> {acao: "tirar", k}             tira a imagem de um item (ligação errada)
- POST /api/flow-lote/<projeto> {acao: "aplicar"}              põe as imagens nas cenas e nas miniaturas
"""
from __future__ import annotations

import re
import shutil
import time
from pathlib import Path

from ...nucleo.util import gravar_json, ler_json

IMAGENS = (".png", ".jpg", ".jpeg", ".webp")
INTERVALO_S = 60  # intervalo sugerido entre prompts na extensão de lote (a nossa vem com 45 s de fábrica)
MAX_POR_VEZ = 30  # 12/11: o Flow acusou "atividade incomum" numa conta depois de 63 imagens seguidas
VALE_H = 12       # depois disso o lote não recolhe mais nada da pasta Downloads
PASTAS_EXTENSAO = ("MOTOR MORPH Hub", "MOTOR MORPH Hub_*")  # limparPasta do extensao/background.js troca "/" por "_": "MOTOR MORPH Hub/flow" vira "MOTOR MORPH Hub_flow"
NOME_EXTENSAO = re.compile(r"\d{13}-[0-9a-z]+(?:-\d+)?")  # nome que baixar() do background.js dá: <Date.now()>-<uid>[-n]


def _arq(pasta: Path) -> Path:
    return pasta / "navegador" / "lote_flow.json"


def _sufixo(pasta: Path) -> str:
    """O mesmo fim de prompt que a etapa de mídia manda ao gerador: o estilo visual do projeto."""
    from ...nucleo.estilos import estilo
    from ...nucleo.estilos_arte import texto_imagem
    from ...nucleo.projeto import Projeto
    p = Projeto(pasta)
    return texto_imagem(p.entrada, p) or estilo(p.entrada["estilo"])["prompt_ia"]


def _linha(texto: str) -> str:
    return re.sub(r"\s+", " ", str(texto or "")).strip()  # um prompt = um parágrafo: quebra de linha separaria em dois


def planos(pasta: Path) -> list[dict]:
    """Os planos que valem o Flow, na ordem do vídeo: por bloco, as imagens geradas mais longas; depois as miniaturas."""
    from ...nucleo.midia.geracao import FLOW_POR_ETAPA
    cenas = ler_json(pasta / "direcao" / "cenas.json", []) or []
    midia = {m["n"]: m for m in ler_json(pasta / "midia" / "midia.json", []) or []}
    suf = _sufixo(pasta) if cenas else ""
    por_bloco: dict = {}
    for c in cenas:
        if (midia.get(c["n"]) or {}).get("tipo") == "ia" and (c.get("prompt_ia") or c.get("descricao")):
            por_bloco.setdefault(c.get("pasta_bloco") or "", []).append(c)
    escolhidas = sorted((c for lista in por_bloco.values() for c in sorted(lista, key=lambda c: -float(c.get("dur") or 0))[:FLOW_POR_ETAPA]),
                        key=lambda c: c["n"])
    itens = [{"tipo": "cena", "n": c["n"], "rotulo": f"cena {c['n'] + 1}", "fala": _linha(c.get("fala"))[:120],
              "prompt": _linha(f"{c.get('prompt_ia') or c['descricao']}, {suf}, no text, no watermark")} for c in escolhidas]
    for m in ler_json(pasta / "miniatura" / "miniaturas.json", []) or []:
        i = re.search(r"miniatura_(\d+)\.jpg$", str(m.get("arquivo") or ""))
        if i and m.get("prompt_ia"):
            itens.append({"tipo": "miniatura", "i": int(i.group(1)), "rotulo": f"miniatura {i.group(1)}", "fala": _linha(m.get("texto"))[:120],
                          "texto": m.get("texto") or "",
                          "prompt": _linha(f"{m['prompt_ia']}, subject on the right side, empty left side, {suf}, no text, no watermark")})
    return itens


def _chave(it: dict) -> tuple:
    return (it["tipo"], it.get("n"), it.get("i"))


def copiar(pasta: Path, por_prompt: int = 1) -> dict:
    """Cria o lote com os planos que ainda não têm imagem do Flow e devolve o texto para colar na extensão de lote."""
    velho = ler_json(_arq(pasta), {}) or {}
    feitos = {_chave(it): it for it in velho.get("itens") or [] if it.get("arquivo")}  # o que já chegou continua valendo
    todos = planos(pasta)
    if not todos:
        raise ValueError("Este vídeo ainda não tem imagem gerada nem miniatura para mandar ao Flow.")
    itens = [{**it, **{k: feitos[_chave(it)][k] for k in ("arquivo", "aplicado", "conferir") if k in feitos.get(_chave(it), {})}} for it in todos]
    faltam = [k for k, it in enumerate(itens) if not it.get("arquivo")]
    if not faltam:
        raise ValueError("Todas as imagens deste lote já chegaram: clique em Aplicar no vídeo.")
    agora = faltam[:MAX_POR_VEZ]
    por_prompt = por_prompt if por_prompt in (1, 2, 3, 4) else 1
    gravar_json(_arq(pasta), {"criado": time.time(), "por_prompt": por_prompt, "ordem": agora, "vistos": [], "itens": itens})
    return {"texto": "\n\n".join(itens[k]["prompt"] for k in agora), "n": len(agora), "ficaram": len(faltam) - len(agora)}


def _novas(lote: dict) -> list[Path]:
    """Imagens que chegaram depois da cópia, da mais antiga para a mais nova: as da pasta da extensão do MOTOR MORPH dentro da
    Downloads (e das pastas dentro dela) e, na raiz da Downloads, só as com o nome que a extensão gera."""
    from ...nucleo.servidor.web import pasta_downloads
    raiz, vistos, agora = pasta_downloads(), set(lote.get("vistos") or []), time.time()
    padroes = ("*",) + tuple(f"{p}{s}" for p in PASTAS_EXTENSAO for s in ("/*", "/*/*"))
    try:
        # arquivo qualquer na raiz da Downloads é da pessoa: só entra se tiver o nome que a extensão gera
        achados = [f for padrao in padroes for f in raiz.glob(padrao) if f.suffix.lower() in IMAGENS and f.is_file()
                   and (f.parent != raiz or NOME_EXTENSAO.fullmatch(f.stem))]
    except OSError:
        return []
    out = []
    for f in achados:
        try:
            t = f.stat().st_mtime
        except OSError:
            continue
        # "motor_morph__..." é do vigia antigo (web.coletar_downloads); arquivo mexido há menos de 1,5 s ainda está sendo gravado
        if t > lote["criado"] and agora - t >= 1.5 and not f.name.startswith("motor_morph__") and str(f) not in vistos:
            out.append((t, f))
    return [f for _, f in sorted(out)]


def _palavras(texto: str) -> set[str]:
    return {w for w in re.split(r"[^0-9a-zà-ÿ]+", str(texto).lower()) if len(w) >= 3}


def _pelo_nome(lote: dict, f: Path) -> int | None:
    """O item pedido cujo começo do prompt aparece no nome do arquivo (3 palavras ou mais, e só um com o melhor placar)."""
    nome = _palavras(f.stem)
    placar = []
    for k in lote["ordem"]:
        it = lote["itens"][k]
        if it.get("arquivo") and not it.get("conferir"):
            continue  # já tem imagem confirmada pelo nome
        placar.append((len(nome & _palavras(it["prompt"].split(",")[0])), k))
    placar.sort(reverse=True)
    if placar and placar[0][0] >= 3 and (len(placar) == 1 or placar[1][0] < placar[0][0]):
        return placar[0][1]
    return None


def recolher(pasta: Path) -> dict:
    """Liga cada imagem nova ao plano dela: pelo nome do arquivo quando ele traz o prompt; senão pela ordem (a extensão gera
    na ordem da lista copiada, `por_prompt` imagens por prompt, fica a primeira de cada) e o item fica "a conferir".
    Copia para a pasta do projeto; o arquivo baixado continua onde está."""
    lote = ler_json(_arq(pasta), {}) or {}
    if not lote.get("ordem") or time.time() - lote.get("criado", 0) > VALE_H * 3600:
        return lote
    mudou = False
    for f in _novas(lote):
        j = len(lote["vistos"])
        lote["vistos"].append(str(f))
        mudou = True
        k = _pelo_nome(lote, f)
        pela_ordem = k is None
        if pela_ordem:
            if j % lote["por_prompt"] or j // lote["por_prompt"] >= len(lote["ordem"]):
                continue  # outra versão do mesmo prompt, ou imagem que chegou depois do fim da lista
            k = lote["ordem"][j // lote["por_prompt"]]
            if lote["itens"][k].get("arquivo") and not lote["itens"][k].get("conferir"):
                continue  # este plano já recebeu a imagem dele pelo nome
        it = lote["itens"][k]  # nome pelo plano, não pela posição: a lista muda de um lote para o outro
        destino = pasta / "navegador" / "lote_flow" / f"{it['tipo']}_{it.get('n', it.get('i')):04d}{f.suffix.lower()}"
        destino.parent.mkdir(parents=True, exist_ok=True)
        try:
            shutil.copy(f, destino)
        except OSError:
            lote["vistos"].pop()  # arquivo preso pelo navegador: tenta na próxima volta, na mesma posição
            break
        it.update(arquivo=destino.relative_to(pasta).as_posix(), aplicado=False, conferir=pela_ordem)
    if mudou:
        gravar_json(_arq(pasta), lote)
    return lote


def estado(pasta: Path) -> dict:
    lote = recolher(pasta)
    itens = lote.get("itens") or []
    return {"planos": len(planos(pasta)), "intervalo_s": INTERVALO_S, "max_por_vez": MAX_POR_VEZ,
            "lote": bool(itens), "por_prompt": lote.get("por_prompt", 1), "pedidos": len(lote.get("ordem") or []),
            "chegaram": sum(1 for it in itens if it.get("arquivo")), "a_aplicar": sum(1 for it in itens if it.get("arquivo") and not it.get("aplicado")),
            "a_conferir": sum(1 for it in itens if it.get("arquivo") and it.get("conferir")),
            "itens": [{"k": k, "rotulo": it["rotulo"], "fala": it.get("fala", ""), "arquivo": it.get("arquivo"), "aplicado": bool(it.get("aplicado")),
                       "conferir": bool(it.get("arquivo") and it.get("conferir")), "pedido": k in (lote.get("ordem") or [])} for k, it in enumerate(itens)]}


def tirar(pasta: Path, k: int) -> dict:
    """Ligação errada (um prompt falhou no meio e as imagens andaram uma casa): tira a imagem deste item. Os outros ficam."""
    lote = ler_json(_arq(pasta), {}) or {}
    if not 0 <= k < len(lote.get("itens") or []):
        raise ValueError("Item não encontrado: atualize a tela.")
    lote["itens"][k].pop("arquivo", None)
    lote["itens"][k].pop("aplicado", None)
    lote["itens"][k].pop("conferir", None)
    gravar_json(_arq(pasta), lote)
    return {"ok": True}


def _miniaturas(t, pasta: Path, lista: list[tuple[int, str]]):
    from ...nucleo.producao.miniatura import recompor
    from ...nucleo.projeto import Projeto
    for n, (i, texto) in enumerate(lista, 1):
        t["mensagem"] = f"Compondo a miniatura {n} de {len(lista)} na placa de vídeo…"
        recompor(Projeto(pasta), i, texto)


def aplicar(nome: str, pasta: Path) -> dict:
    """Põe as imagens que chegaram no lugar das imagens do vídeo. Cena: a troca da Revisão (só ela renderiza de novo no
    "Retomar"). Miniatura: vira a imagem de base e o texto é composto de novo na placa de vídeo."""
    from PIL import Image

    from ...nucleo.servidor import web
    if web._pid_vivo(pasta):
        raise ValueError("O projeto está produzindo agora; aplique quando a etapa terminar.")
    lote = ler_json(_arq(pasta), {}) or {}
    cenas, minis, erros = 0, [], []
    for it in lote.get("itens") or []:
        if not it.get("arquivo") or it.get("aplicado"):
            continue
        arq = pasta / it["arquivo"]
        try:
            if it["tipo"] == "cena":
                web._trocar_cena(pasta, it["n"], f"flow_{arq.name}", arq.read_bytes(), "geracao_externa")
                cenas += 1
            else:
                base = pasta / "miniatura" / f"base{it['i']}.jpg"
                with Image.open(arq) as im:
                    im.convert("RGB").save(base, quality=95)
                minis.append((it["i"], it.get("texto") or ""))
            it["aplicado"] = True
        except Exception as e:  # uma imagem com defeito não segura as outras
            erros.append(f"{it['rotulo']}: {str(e)[:160]}")
    gravar_json(_arq(pasta), lote)
    if minis:
        from ...nucleo.servidor.rotas_entrega import _tarefa
        try:
            _tarefa(nome, "miniatura", _miniaturas, pasta, minis)
        except ValueError as e:
            erros.append(f"miniaturas: {e}")
    return {"cenas": cenas, "miniaturas": len(minis), "erros": erros}


def GET(partes, dados, h):
    if len(partes) == 3 and partes[:2] == ["api", "flow-lote"]:
        return estado(h._projeto(partes[2]))
    return None


def POST(partes, dados, h):
    if len(partes) != 3 or partes[:2] != ["api", "flow-lote"]:
        return None
    pasta, acao = h._projeto(partes[2]), dados.get("acao")
    if acao == "copiar":
        return copiar(pasta, int(dados.get("por_prompt") or 1))
    if acao == "tirar":
        return tirar(pasta, int(dados.get("k", -1)))
    if acao == "aplicar":
        return aplicar(partes[2], pasta)
    raise ValueError("Ação desconhecida.")
