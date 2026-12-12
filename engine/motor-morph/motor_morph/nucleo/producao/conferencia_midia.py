# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Conferência da mídia cena a cena ANTES do render.

Era o que os chats faziam à mão em todo vídeo longo: abrir uma folha com a mídia escolhida de cada cena, ler a frase e
a origem da foto, e trocar a que mostrava outro lugar ou outro assunto (5 cenas num vídeo, 76 em outro). O revisor
visual já fazia isso, mas só depois de gravar e só na produção em blocos; o juiz da busca escolhe quase tudo pela nota
da placa, sem ninguém olhar a escolhida ao lado da frase.

Fluxo (etapa de mídia; no vídeo inteiro e, desde 08/12, em cada bloco): mídia → conferir (folhas de 12 cenas + guia conferencia-midia.md, a IA de
"Olhar imagens") → as recusadas voltam à mídia com o material recusado e o motivo, até MAX_VOLTAS → a que sobrar fica
na reserva final (mapa do lugar ou a frase da fala), nunca na 3.ª tentativa. Os vereditos ficam em
conferencia/midia.json, por cena e por material: a retomada não julga de novo o que já foi visto.
Na CPU fica só o inevitável: abrir as miniaturas e colar a folha (Pillow); o quadro do vídeo sai pela placa (d3d11va).
"""
from __future__ import annotations

import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from ..util import ffmpeg_curto, ffmpeg_exe, gravar_json, ler_json, log, sha

POR_FOLHA, COLUNAS, W, H, TXT = 12, 4, 480, 270, 26
MAX_VOLTAS = 2   # voltas de mídia por cena; depois a cena vai para a reserva final
JUIZES = 3       # folhas julgadas ao mesmo tempo (rede e IA, nada na placa)
PROBLEMAS = ("nenhum", "lugar", "assunto", "pessoa", "marca", "qualidade", "outro")
S = {"type": "object", "properties": {"planos": {"type": "array", "items": {"type": "object", "properties": {
    "n": {"type": "integer"},
    "veredito": {"type": "string", "enum": ["certo", "generico", "errado"]},
    "problema": {"type": "string", "enum": list(PROBLEMAS)},
    "motivo": {"type": "string", "description": "o que se vê e por que não serve; curto"}},
    "required": ["n", "veredito", "problema", "motivo"]}}}, "required": ["planos"]}


def vale(p) -> bool:
    """Liga no vídeo inteiro e em cada bloco (08/12: a mídia do bloco é conferida antes de gravar; o revisor visual
    confere de novo depois) e fora da análise de pintura. `conferencia_midia: false` na entrada do projeto desliga, e o
    bloco herda a entrada. O projeto principal só roda a mídia quando produz inteiro (em blocos, cada bloco faz a sua)."""
    return p.entrada.get("conferencia_midia", True) is not False and not p.entrada.get("obra")


def _chave(m: dict) -> str:
    f = m.get("fonte") or {}
    return f"{f.get('provedor')}:{f.get('id')}" if f.get("id") else sha(str(m.get("arquivo")))[:12]


# a regra vai na linha da cena e não no guia (guia no teto de tamanho): pintura e tapeçaria da época são o material do
# fato de antes da filmagem; "não é foto do presente" recusava a morte do rei na tapeçaria, na cena da morte dele (10/12)
EPOCA = (": pintura, gravura, tapeçaria, iluminura ou mapa antigo DESSE fato (ou do povo, armas e navios da época) é o "
         "material certo, com o letreiro da própria obra; o museu onde ela está não é outro lugar. Obra de OUTRO fato ou "
         "época é errado (assunto); foto de hoje do lugar do fato é generico, de outro lugar é errado")
GERADA = ("IMAGEM GERADA do tipo do lugar (não há foto real dele): não prova o lugar e não precisa; recuse só paisagem "
          "que não existe na região, ponto turístico inventado ou texto na imagem")
# a foto certa só tinha marca d'água e o Flow fez uma imagem nova similar (midia._versao_flow; guia marca-dagua.md)
SIMILAR = ("IMAGEM GERADA similar a uma foto certa da cena que tinha marca d'água: confira como imagem gerada; recuse "
           "texto, logotipo ou marca na imagem, rosto de pessoa real, ou assunto e lugar diferentes da fala")


def _nome_da_fonte(m: dict) -> str:
    """O que a fonte diz da imagem: título, nome do arquivo da página, categorias (é por aqui que o homônimo aparece) e
    o que o programa já provou do lugar. A foto de rua vem pela coordenada do lugar e não traz nome: sem essa linha a
    conferência recusava 19 de 20 por "nada prova o lugar" (prova com a mídia de um vídeo de lugar)."""
    f, o = m.get("fonte") or {}, m.get("origem") or {}
    arq = urllib.parse.unquote(str(f.get("pagina") or "").rsplit("/", 1)[-1]).replace("_", " ") if f.get("provedor") != "mapillary" else ""
    cats = "; ".join(map(str, o.get("categorias") or []))[:120]
    prova = ("LUGAR COMPROVADO: foto de rua tirada na coordenada do lugar pedido" if f.get("provedor") == "mapillary" and m.get("do_lugar") == "lugar"
             else f"LUGAR COMPROVADO: achada pela coordenada ou categoria de {o['perto']}" if o.get("perto")
             else "imagem da REGIÃO (departamento ou província) do lugar pedido, não do lugar exato" if m.get("do_lugar") == "regiao"
             else SIMILAR if m.get("versao_flow") else GERADA if m.get("do_lugar") == "gerada" else "")
    return " | ".join(x for x in (f.get("provedor"), str(f.get("titulo") or "")[:80], arq[:80], str(o.get("sobre") or "")[:80], cats, prova) if x)


def _quadro(arq: Path, tmp: Path) -> Image.Image:
    if arq.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp"):
        return Image.open(arq).convert("RGB")
    ffmpeg_curto([ffmpeg_exe(), "-y", "-v", "error", "-hwaccel", "d3d11va", "-ss", "1", "-i", str(arq), "-frames:v", "1", str(tmp)])
    return Image.open(tmp).convert("RGB")


def folhas(p, itens: list[tuple[dict, dict]], destino: Path) -> list[tuple[Path, list[tuple[dict, dict]]]]:
    """Folhas de POR_FOLHA cenas: a mídia escolhida com 'c<n>' embaixo. `itens` = [(cena, mídia)]."""
    destino.mkdir(parents=True, exist_ok=True)
    try:
        fonte = ImageFont.truetype("segoeui.ttf", 18)
    except OSError:
        fonte = ImageFont.load_default()
    out = []
    for k in range(0, len(itens), POR_FOLHA):
        grupo = itens[k:k + POR_FOLHA]
        fl = Image.new("RGB", (COLUNAS * W, ((len(grupo) + COLUNAS - 1) // COLUNAS) * (H + TXT)), (16, 16, 16))
        d = ImageDraw.Draw(fl)
        for i, (c, m) in enumerate(grupo):
            x, y = (i % COLUNAS) * W, (i // COLUNAS) * (H + TXT)
            try:
                im = _quadro(p.pasta / m["arquivo"], destino / "_q.jpg")
                im.thumbnail((W, H))
                fl.paste(im, (x + (W - im.width) // 2, y + (H - im.height) // 2))
            except Exception:  # noqa: BLE001  arquivo ilegível fica como quadro vazio; a folha não para
                pass
            d.text((x + 6, y + H + 2), f"c{c['n']}", fill=(255, 210, 0), font=fonte)
        arq = destino / f"midia_{k // POR_FOLHA + 1:02d}.jpg"
        fl.save(arq, quality=85)
        out.append((arq, grupo))
    return out


def _modelo_rotina(p) -> str | None:
    """A conferência de rotina usa o modelo menor da família do Diretor. Prova com a mídia
    guardada: Sonnet pegou 73 de 76 (num vídeo) e 28 de 29 (noutro) das trocas à mão; Opus, 75 e 26, por mais que o
    dobro do custo. Outra IA escolhida em "Olhar imagens" vale como está.
    shortcut: só a família Claude tem o par maior/menor aqui; as outras entram quando houver a tabela de famílias."""
    from .revisor_visual import modelo_revisor
    m = modelo_revisor(p)
    return "sonnet" if m in ("opus", "fable") else m


def julgar(p, folha: Path, grupo: list[tuple[dict, dict]], cenas: list[dict], titulo: str) -> list[dict]:
    from ..llm import ErroLLM, perguntar
    idx = {c["n"]: i for i, c in enumerate(cenas)}

    def fala(i):
        return (cenas[i].get("fala") or "")[:160] if 0 <= i < len(cenas) else "(nada)"
    linhas = "\n".join(
        f"- c{c['n']} ({m.get('meio', '?')}) lugar pedido: {c.get('lugar') or 'nenhum'} · frase: \"{(c.get('fala') or '')[:220]}\" "
        # a obra da época (tapeçaria, pintura) é o material certo do fato de antes da filmagem: sem esta marca a conferência
        # recusava como "não é foto do presente" (vídeo de 1066, 10/12)
        f"{(' · cena de época sem filmagem (' + str(c.get('epoca') or '')[:80] + ')' + EPOCA) if c.get('assunto') == 'antigo' else ''} "
        f"[antes: \"{fala(idx[c['n']] - 1)}\" · depois: \"{fala(idx[c['n']] + 1)}\"] · origem: {_nome_da_fonte(m) or 'sem dados'}"
        for c, m in grupo)
    # a narração corrida do trecho (com as cenas de motion, que não estão na folha): é ela que diz de que lugar se fala.
    # Prova de 25/11 com o vídeo A: só com a frase da cena, 10 de 29 trocas à mão passaram (foto de Cabo Polonio numa
    # fala que seguia tratando de El Caracol, com o "lugar pedido" dizendo só o departamento)
    i0, i1 = idx[grupo[0][0]["n"]], idx[grupo[-1][0]["n"]]
    trecho = " ".join(f"[c{c['n']}] {c.get('fala') or ''}" for c in cenas[max(0, i0 - 4):i1 + 2])[:5000]
    try:
        r = perguntar(
            f"Vídeo narrado: '{titulo}'. A imagem é uma folha com a mídia ESCOLHIDA para {len(grupo)} cenas, ainda antes de "
            "gravar; embaixo de cada quadro está 'c<cena>'. Confira cada uma pela frase, pelo lugar pedido e pela origem, "
            "seguindo o guia. Responda um item por cena.\n\nNARRAÇÃO DO TRECHO (diz de que lugar e de que assunto se está "
            f"falando):\n{trecho}\n\nCENAS DESTA FOLHA:\n{linhas}",
            S, imagens=[folha], modelo=_modelo_rotina(p), projeto=p, etapa=f"conferencia_midia.{folha.stem}", timeout=300)
    except ErroLLM as e:
        p.aviso("CONFERENCIA_MIDIA_INDISPONIVEL", f"{folha.name}: {str(e)[:150]}")
        return []
    return r.get("planos") or []


def conferir(p) -> dict:
    """Confere a mídia escolhida. {"aprovado", "refazer": [n], "motivos": {n: "problema: motivo"}, "julgadas": int}."""
    t0 = time.time()
    cenas = ler_json(p.caminho("direcao", "cenas.json")) or []
    midia = {m["n"]: m for m in ler_json(p.caminho("midia", "midia.json"), []) or []}
    arq = p.caminho("conferencia", "midia.json")
    guardado = (ler_json(arq, {}) or {}).get("vereditos") or {}
    itens = [(c, midia[c["n"]]) for c in cenas if c["n"] in midia and midia[c["n"]].get("arquivo")
             and midia[c["n"]].get("tipo") in ("estoque", "ia") and midia[c["n"]].get("do_lugar") != "mapa"
             and (midia[c["n"]].get("juiz") or {}).get("observado") != "mergulho de satélite"  # a reserva não volta ao juiz
             and (p.pasta / midia[c["n"]]["arquivo"]).exists()]
    novos = [(c, m) for c, m in itens if (guardado.get(str(c["n"])) or {}).get("chave") != _chave(m)]
    titulo = (ler_json(p.caminho("roteiro.json"), {}) or {}).get("titulo") or p.entrada.get("titulo", "")
    fls = folhas(p, novos, p.caminho("conferencia", "folhas", "x").parent) if novos else []
    with ThreadPoolExecutor(max_workers=JUIZES) as ex:
        respostas = list(ex.map(lambda fg: julgar(p, fg[0], fg[1], cenas, titulo), fls))
    da_folha = {c["n"]: m for c, m in novos}
    for v in (v for resp in respostas for v in resp):
        if v.get("n") in da_folha:
            guardado[str(v["n"])] = {**v, "chave": _chave(da_folha[v["n"]])}
    vivos = {str(c["n"]): guardado[str(c["n"])] for c, m in itens
             if (guardado.get(str(c["n"])) or {}).get("chave") == _chave(m)}
    # a imagem gerada do tipo do lugar é a reserva de quem não tem foto dele: "genérico" não a devolve à
    # mídia (voltava ao Flow 3 vezes e terminava no mapa); só "errado" (outra paisagem, ponto inventado) volta
    lugar = {c["n"]: bool(c.get("lugar")) and m.get("do_lugar") != "gerada" for c, m in itens}
    # errado sempre volta; "genérico" volta na cena de lugar (material que não prova o lugar não vale: regra do nicho de lugar)
    motivos = {int(n): f"{v['problema']}: {v['motivo']}" for n, v in vivos.items()
               if v["veredito"] == "errado" or (v["veredito"] == "generico" and lugar.get(int(n)))}
    gravar_json(arq, {"vereditos": vivos, "refazer": sorted(motivos)})
    gravar_json(p.caminho("conferencia", "historico.json"), {**_historico(p), **{f"{n}:{v['chave']}": v for n, v in vivos.items()}})
    # cena sem veredito (a IA não respondeu: aviso CONFERENCIA_MIDIA_INDISPONIVEL) não foi conferida e não conta como aprovada (02/12)
    sem = sorted(c["n"] for c, m in novos if str(c["n"]) not in vivos)
    p.custo("conferencia_midia", {"segundos": round(time.time() - t0, 1), "folhas": len(fls), "cenas": len(novos), "tokens": 0})
    log(f"  conferência da mídia: {len(novos) - len(sem)} cena(s) em {len(fls)} folha(s); "
        + (f"{len(motivos)} recusada(s): {sorted(motivos)}" if motivos else "nada recusado" if sem else "tudo aprovado")
        + (f"; {len(sem)} SEM CONFERIR (a IA não respondeu): {sem}" if sem else "") + f" ({time.time() - t0:.0f} s)")
    return {"aprovado": not motivos, "refazer": sorted(motivos), "motivos": motivos, "julgadas": len(novos) - len(sem),
            "sem_conferir": sem}


def _historico(p) -> dict:
    """Todos os vereditos deste vídeo, também os das mídias já trocadas (a lição conta o que foi recusado no caminho)."""
    return ler_json(p.caminho("conferencia", "historico.json"), {}) or {}


D = {"type": "object", "properties": {"decisoes": {"type": "array", "items": {"type": "object", "properties": {
    "n": {"type": "integer"},
    "decisao": {"type": "string", "enum": ["aceitar", "frase", "mapa"]},
    "texto": {"type": "string", "description": "frase: o dado ou a frase para a tela (2 a 5 palavras, números em algarismos); mapa: o nome exato do lugar"},
    "motivo": {"type": "string"}}, "required": ["n", "decisao", "texto", "motivo"]}}}, "required": ["decisoes"]}


def diretor(p, teimosas: list[dict], motivos: dict[int, str], cenas: list[dict], midia: dict[int, dict]) -> dict[int, dict]:
    """O 2.º degrau: o Diretor só entra nas cenas que a conferência de rotina recusou em
    todas as voltas, decide a troca como o diretor humano decidia (aceitar a imagem, o dado ou a frase na tela, ou o
    mapa do lugar certo) e sai. É o modelo maior da família, numa chamada por folha de até POR_FOLHA cenas: a cota alta
    só é gasta quando precisa. Sem resposta, a cena fica com a reserva automática. Devolve {cena: decisão}."""
    from ..llm import ErroLLM, perguntar
    from .revisor_visual import modelo_revisor
    itens = [(c, midia[c["n"]]) for c in teimosas if (midia.get(c["n"]) or {}).get("arquivo") and (p.pasta / midia[c["n"]]["arquivo"]).exists()]
    if not itens:
        return {}
    idx = {c["n"]: i for i, c in enumerate(cenas)}
    titulo = (ler_json(p.caminho("roteiro.json"), {}) or {}).get("titulo") or p.entrada.get("titulo", "")

    def na_tela(i):  # o que a vizinha mostra: texto demais seguido cansa
        if not 0 <= i < len(cenas):
            return "nada"
        m = midia.get(cenas[i]["n"]) or {}
        return "texto/gráfico" if m.get("tipo") == "motion" else "mapa" if m.get("do_lugar") == "mapa" else str(m.get("meio") or "imagem")
    out: dict[int, dict] = {}
    for folha, grupo in folhas(p, itens, p.caminho("conferencia", "diretor", "x").parent):
        linhas = "\n".join(
            f"- c{c['n']} lugar pedido: {c.get('lugar') or 'nenhum'}{' (herdado do trecho)' if c.get('lugar_herdado') else ''} · "
            f"frase: \"{(c.get('fala') or '')[:260]}\" · antes na tela: {na_tela(idx[c['n']] - 1)} · depois: {na_tela(idx[c['n']] + 1)} · "
            f"origem da imagem: {_nome_da_fonte(m) or 'sem dados'} · a conferência recusou por: {motivos.get(c['n'], '')[:200]}"
            for c, m in grupo)
        i0, i1 = idx[grupo[0][0]["n"]], idx[grupo[-1][0]["n"]]
        trecho = " ".join(f"[c{c['n']}] {c.get('fala') or ''}" for c in cenas[max(0, i0 - 4):i1 + 2])[:6000] if i1 - i0 < 40 else ""
        try:
            r = perguntar(
                f"Vídeo narrado: '{titulo}'. Você é o Diretor. A conferência de rotina recusou a imagem destas {len(grupo)} cenas "
                "em todas as tentativas; a folha mostra a ÚLTIMA imagem de cada uma, com 'c<cena>' embaixo. Decida cada cena "
                f"seguindo o guia.\n\n{('NARRAÇÃO DO TRECHO:' + chr(10) + trecho + chr(10) + chr(10)) if trecho else ''}CENAS:\n{linhas}",
                D, imagens=[folha], modelo=modelo_revisor(p), projeto=p, etapa=f"conferencia_midia.diretor_{folha.stem}", timeout=300)
        except ErroLLM as e:
            p.aviso("DIRETOR_DE_TROCA_INDISPONIVEL", f"{folha.name}: {str(e)[:150]}; as cenas ficaram com a reserva automática")
            continue
        validas = {c["n"] for c, _ in grupo}
        out.update({d["n"]: d for d in r.get("decisoes") or [] if d.get("n") in validas})
    if out:
        log("  diretor de troca: " + ", ".join(f"c{n} {d['decisao']}" + (f" «{d['texto'][:30]}»" if d["decisao"] != "aceitar" else "") for n, d in sorted(out.items())))
    return out


def marcar(p, motivos: dict[int, str]) -> list[int]:
    """Marca na direção as cenas recusadas: o material recusado não volta e o motivo vai junto. Depois de MAX_VOLTAS
    quem decide é o Diretor (`diretor`): aceitar a imagem, o dado ou a frase na tela, ou o mapa do lugar; sem ele, a
    reserva automática. Recusa por ASSUNTO refaz a direção do plano na 1.ª vez (trocar só o material repetia a busca
    errada). Devolve as cenas marcadas."""
    from .qualidade import recusado
    cenas = ler_json(p.caminho("direcao", "cenas.json")) or []
    md = {m["n"]: m for m in ler_json(p.caminho("midia", "midia.json"), []) or []}
    fontes = {n: m.get("fonte") or {} for n, m in md.items()}
    teimosas = [c for c in cenas if c["n"] in motivos and int(c.get("conferencia_voltas") or 0) >= MAX_VOLTAS]
    decisoes = diretor(p, teimosas, motivos, cenas, md) if teimosas else {}
    aceitas = {n for n, d in decisoes.items() if d["decisao"] == "aceitar"}
    if aceitas:  # o Diretor passou por cima da rotina: o veredito guardado vira "certo" e a cena fica como está
        arq = p.caminho("conferencia", "midia.json")
        g = ler_json(arq, {}) or {}
        for n in aceitas:
            v = (g.get("vereditos") or {}).get(str(n))
            if v:
                v.update(veredito="certo", problema="nenhum", por="diretor", motivo=str(decisoes[n].get("motivo") or "")[:200])
        gravar_json(arq, {**g, "refazer": [n for n in g.get("refazer") or [] if n not in aceitas]})
        motivos = {n: m for n, m in motivos.items() if n not in aceitas}
    feitas, assunto = [], {}
    for c in cenas:
        mot = motivos.get(c["n"])
        if not mot:
            continue
        f = fontes.get(c["n"]) or {}
        if f.get("id"):
            c["recusados"] = [*c.get("recusados", []), recusado(f.get("provedor", ""), f["id"])]
        c["conferencia_voltas"] = int(c.get("conferencia_voltas") or 0) + 1
        if c["conferencia_voltas"] > MAX_VOLTAS:
            c["so_reserva"] = True
            d = decisoes.get(c["n"])
            if d and str(d.get("texto") or "").strip():  # a troca que o Diretor escolheu (midia._reserva_final cumpre)
                c["reserva"] = {"tipo": d["decisao"], "texto": str(d["texto"]).strip()[:60]}
        else:
            c["revisor_visual"] = mot[:400]
            if mot.startswith("assunto") and c["conferencia_voltas"] == 1:
                assunto[c["n"]] = mot[:400]
        feitas.append(c["n"])
    if assunto:
        from .direcao import redirigir
        log(f"  conferência da mídia: direção refeita de {redirigir(p, cenas, assunto)} (motivo: assunto)")
    from . import licoes  # o recusado não volta nos próximos vídeos (do lugar, ou em nenhum se o defeito é da imagem)
    licoes.recusar([(recusado(fontes[c["n"]].get("provedor", ""), fontes[c["n"]]["id"]), motivos[c["n"]], c.get("lugar"))
                    for c in cenas if c["n"] in motivos and (fontes.get(c["n"]) or {}).get("id")], p.pasta.name, p.entrada.get("canal"))
    if feitas:
        gravar_json(p.caminho("direcao", "cenas.json"), cenas)
        if (p.m.get("etapas") or {}).get("direcao", {}).get("status") == "ok":  # mesma fórmula de revisor_visual.marcar_refazer
            p.m["etapas"]["direcao"]["hash_saida"] = sha(repr((cenas, ler_json(p.caminho("direcao", "sobreposicoes.json"), []) or [])))
            p.salvar()
    return feitas


def etapa_midia_conferida(p) -> str:
    """A etapa de mídia com a conferência cena a cena: quem troca a foto errada é o programa, não o chat."""
    from ..midia.etapa import etapa_midia
    h = etapa_midia(p)
    if not vale(p):
        return h
    for volta in range(MAX_VOLTAS + 2):  # 2 voltas de troca + a que leva as teimosas para a reserva
        try:
            res = conferir(p)
        except Exception as e:  # noqa: BLE001  sem conferência (cota, rede): a mídia segue, com aviso visível
            p.aviso("CONFERENCIA_MIDIA_FALHOU", str(e)[:200])
            break
        if res["aprovado"]:
            break
        feitas = marcar(p, res["motivos"])
        if not feitas:
            break
        log(f"  conferência da mídia, volta {volta + 1}: refazendo {len(feitas)} cena(s)")
        h = etapa_midia(p)
    else:
        p.aviso("CONFERENCIA_MIDIA_PENDENTE", "a conferência ainda recusava cenas depois de todas as voltas; confira antes de publicar")
    from . import licoes
    licoes.da_conferencia(p, _historico(p))
    return h
