# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Produção em blocos ao vivo (vídeo longo): o roteiro vira trechos e cada trecho segue sozinho por voz → tempos →
direção → mídia → legenda → render → prévia, em vez de esperar a narração inteira.

Cada trecho é um subprojeto em <projeto>/blocos/NN que usa as MESMAS etapas do MOTOR MORPH (nada de motor paralelo).
O estado de cada bloco (pronto, aprovado, reprovado, automático) fica em <projeto>/blocos/blocos.json:
- modo "manual": a produção pausa depois de cada bloco até o usuário aprovar ou reprovar (rotas_blocos.py);
- modo "automatico": cada bloco pronto é aprovado sozinho e o próximo começa na hora.
Reprovar refaz só aquele bloco (a voz sai com outra semente). Com todos aprovados, o projeto principal junta os
blocos (sem recodificar o vídeo) e a montagem normal põe trilha, efeitos e o fade do começo e do fim.
"""
from __future__ import annotations

import re
import time
from pathlib import Path

from ..projeto import Projeto
from ..util import FPS, gravar_json, ler_json, log, sha, trava_arquivo
from . import falha_de_bloco

MODOS = ("manual", "automatico")
DENTRO = ("voz", "tempos", "direcao", "cenas_claude", "midia", "legenda", "render_cenas")  # etapas que cada bloco faz por conta própria
# de onde o "reprovar" refaz; "so_voz" = regerar só a voz (outra semente), mantendo a direção e a mídia do bloco
DESDE = ("voz", "so_voz", "tempos", "direcao", "midia", "legenda", "render_cenas", "montagem")
CHARS_MIN = 1200  # ~1 min de fala por bloco: a 1ª prévia sai cedo
BLOCOS_MAX = 8    # cada bloco paga a carga dos modelos e uma chamada da direção: vídeo grande vai em blocos maiores
SALTO_SEMENTE = 7919  # voz reprovada: semente nova (primo, para não repetir a de outro bloco)


def modo(p) -> str | None:
    """Automático é o padrão (decisão de 10/11); "manual" é opção e null desliga. Projeto antigo que já narrou inteiro
    (sem o campo) continua inteiro: trocar para blocos refaria tudo."""
    from ..projeto import automatico, tem_chave
    e = p.entrada
    # voz "feita nos blocos" (marcar_etapas) ou a marca de falha de um bloco (falha_de_bloco) não é projeto antigo narrado inteiro
    voz = p.m["etapas"].get("voz")
    m = e["blocos_ao_vivo"] if "blocos_ao_vivo" in e else (None if voz and not (voz.get("nos_blocos") or voz.get("bloco")) else "automatico")
    if m in MODOS and tem_chave(p):  # a chave da tela manda (vale no próximo bloco); produção inteira continua inteira
        m = "automatico" if automatico(p) else "manual"
    return m


def narrado_inteiro(p) -> bool:
    """Narração inteira já feita para o roteiro de agora, na tela da Voz (02/12): a produção segue inteira com ela.
    Antes, no Passo a passo, cada bloco narrava de novo: jogava fora a voz que a pessoa ouviu e gastava a placa outra vez."""
    v = p.m["etapas"].get("voz") or {}
    return v.get("status") == "ok" and not v.get("nos_blocos") and v.get("hash_entrada") == p.hash_ate("voz")


def ligado(p, ate: str | None = None) -> bool:
    e = p.entrada
    # Shorts e narração importada seguem inteiros (o áudio pronto não se divide pelo texto)
    # vídeo 100% animado: o motor desenha o vídeo inteiro de uma vez, não há blocos de mídia para aprovar
    return (modo(p) in MODOS and e.get("formato") != "9:16" and e.get("modo") not in ("cortes", "recorte") and not e.get("animado")
            and not e.get("audio_importado") and ate in (None, "montagem", "miniatura") and not narrado_inteiro(p))


def trechos(texto: str) -> list[str]:
    """Reserva quando a direção não marca as ideias: parágrafos INTEIROS (no roteiro, um parágrafo é uma ideia) juntados
    até o tamanho-alvo. A narração nunca quebra no meio de um parágrafo, por maior que ele seja."""
    alvo = max(CHARS_MIN, len(texto) // BLOCOS_MAX + 1)
    partes = []
    for par in (x.strip() for x in re.split(r"\n\s*\n", texto) if x.strip()):
        if partes and len(partes[-1]) + len(par) + 2 <= alvo:
            partes[-1] += "\n\n" + par
        else:
            partes.append(par)
    return partes


def _ideia(texto: str) -> str:
    """Rótulo curto do bloco sem marcação: a primeira frase, até 60 caracteres."""
    frase = re.split(r"(?<=[.!?…])\s", texto.strip(), maxsplit=1)[0]
    return frase if len(frase) <= 60 else frase[:57].rsplit(" ", 1)[0] + "…"


def divisao(p, texto: str) -> list[dict]:
    """Blocos por IDEIA: vale a divisão que a direção marcar no roteiro (roteiro.json ->
    "blocos": [{"ideia", "texto"}], somando o roteiro inteiro); sem ela, a reserva por parágrafos. Projeto que já começou
    com a divisão antiga continua nela (trocar refaria a voz dos blocos prontos)."""
    marcados = (ler_json(p.caminho("roteiro.json"), {}) or {}).get("blocos") or []
    sem_espacos = lambda t: "".join(t.split())
    if (marcados and all(str(b.get("texto") or "").strip() for b in marcados)
            and sem_espacos("".join(b["texto"] for b in marcados)) == sem_espacos(texto)):  # nada do roteiro se perde
        # ideias vizinhas pequenas viram um bloco só (cada bloco paga as cargas fixas da placa); nenhuma ideia é partida
        alvo, out = max(CHARS_MIN, len(texto) // BLOCOS_MAX + 1), []
        for m in marcados:
            t, rotulo = m["texto"].strip(), str(m.get("ideia") or "").strip() or _ideia(m["texto"])
            if out and len(out[-1]["texto"]) + len(t) + 2 <= alvo:
                out[-1] = {"texto": out[-1]["texto"] + "\n\n" + t, "ideia": f"{out[-1]['ideia']} · {rotulo}"}
            else:
                out.append({"texto": t, "ideia": rotulo})
        return [{**x, "ideia": x["ideia"][:120]} for x in out]
    from ..voz.narracao import partes_do_texto
    antiga = partes_do_texto(texto, max(CHARS_MIN, len(texto) // BLOCOS_MAX + 1))
    if ler(p) and [b["texto_sha"] for b in ler(p)] == [sha(t) for t in antiga]:
        return [{"texto": t, "ideia": _ideia(t)} for t in antiga]
    return [{"texto": t, "ideia": _ideia(t)} for t in trechos(texto)]


def _arq(p) -> Path:
    return p.caminho("blocos", "blocos.json")


def ler(p) -> list[dict]:
    return (ler_json(_arq(p), {}) or {}).get("blocos") or []


def mexer(p, k: int, **campos) -> dict:
    """Lê, muda um bloco e grava na hora (a tela e a produção escrevem no mesmo arquivo, sob trava entre processos)."""
    with trava_arquivo(_arq(p)):
        bs = ler(p)
        if not 0 <= k < len(bs):
            raise ValueError(f"Bloco {k + 1} não existe.")
        bs[k].update(campos, atualizado=time.strftime("%H:%M:%S"))
        gravar_json(_arq(p), {"blocos": bs})
        return bs[k]


def _sincronizar(p, partes: list[str], ideias: list[str] | None = None) -> list[dict]:
    """Bloco cujo texto mudou volta a pendente (e perde a decisão); os outros mantêm o que já foi visto."""
    with trava_arquivo(_arq(p)):
        return _sincronizar_sem_trava(p, partes, ideias)


def _sincronizar_sem_trava(p, partes: list[str], ideias: list[str] | None) -> list[dict]:
    velhos: dict = {}
    for b in ler(p):  # por texto, na ordem: parágrafo inserido no meio não apaga os blocos seguintes; repetido não se mistura
        velhos.setdefault(b["texto_sha"], []).append(b)
    bs = []
    for k, t in enumerate(partes):
        h = sha(t)
        b = (velhos.get(h) or [None]).pop(0) or {"estado": "pendente", "decisao": None, "voz_extra": 0, "tentativas": 0}
        # a pasta acompanha o texto (bloco que mudou de posição reaproveita a voz já feita)
        bs.append({**b, "k": k, "texto_sha": h, "caracteres": len(t), "ideia": (ideias or [""] * len(partes))[k],
                   "pasta": b.get("pasta") or f"blocos/{k + 1:02d}-{h[:8]}"})
    gravar_json(_arq(p), {"blocos": bs})
    return bs


# tempo de um bloco, medido em 9 blocos (4 vídeos de teste; 11/11): o 1º paga as cargas
# iniciais (voz, processos da placa, 1ª busca); os seguintes já recebem a voz adiantada
PRIMEIRO_S, PRIMEIRO_POR_CAR = 370, 0.55
SEGUINTE_S, SEGUINTE_POR_CAR = 120, 0.40


def _estimado(k: int, caracteres: int) -> float:
    return (PRIMEIRO_S + PRIMEIRO_POR_CAR * caracteres) if k == 0 else (SEGUINTE_S + SEGUINTE_POR_CAR * caracteres)


def previsao(bs: list[dict]) -> float | None:
    """Minutos que faltam. A conta medida (1º bloco × seguintes), corrigida pelo ritmo real dos blocos já feitos neste
    projeto. Grava 'previsao_min' em cada bloco que falta, para a tela mostrar (achados T042: ~50% curta no 1º bloco)."""
    feitos = [(k, b) for k, b in enumerate(bs) if b.get("estado") == "pronto" and b.get("segundos") and b.get("caracteres")]
    fator = (sum(b["segundos"] for _, b in feitos) / sum(_estimado(k, b["caracteres"]) for k, b in feitos)) if feitos else 1.0
    falta = None
    for k, b in enumerate(bs):
        if b.get("estado") != "pronto":
            b["previsao_min"] = round(_estimado(k, b.get("caracteres") or 0) * fator / 60, 1)
            falta = round((falta or 0) + b["previsao_min"], 1)
    return falta


def entrada_do_bloco(e: dict, texto: str, k: int, total: int, b: dict) -> dict:
    """O bloco herda tudo do projeto, menos o que só faz sentido no vídeo inteiro."""
    ult = k == total - 1
    f = {**e, "texto": texto, "modo": "roteiro", "miniatura": False, "aprovar_roteiro": False,
         "revisao": "direto", "blocos_ao_vivo": None,  # a aprovação do roteiro é do vídeo, não do bloco
         "musica_cfg": {**(e.get("musica_cfg") or {}), "ligada": False},  # a trilha entra uma vez só, na junção
         # fade só na entrada do 1º e na saída do último (no meio, a saída cai na tela preta que a junção tira)
         "acabamento": {**(e.get("acabamento") or {}), "fade_entrada": k == 0, "fade_saida": ult}}
    if k:  # gancho, título e abertura animada são do começo do vídeo
        f["abertura"] = {**(e.get("abertura") or {}), "montada": False}
        f["ritmo"] = {**(e.get("ritmo") or {}), "abertura_s": 0}
    if b.get("voz_extra"):
        f["voz_cfg"] = {**(e.get("voz_cfg") or {}), "semente_extra": b["voz_extra"]}
    return f


def _filho(p, b: dict, entrada: dict) -> Projeto:
    f = Projeto(p.pasta / b["pasta"])
    if not f.m:
        f.m = {"versao_esquema": 1, "criado": time.strftime("%Y-%m-%d %H:%M:%S"), "etapas": {}, "avisos": [], "custos": []}
    f.m["entrada"] = entrada
    f.salvar()
    return f


def _adiantar_voz(p, partes: list[str], j: int, executar, liberar=None):
    """Voz e tempos do bloco j numa linha ao lado, enquanto o anterior faz direção → montagem: a placa segue com uma
    tarefa pesada por vez (TravaGPU), mas a mídia (rede e IA) do anterior anda junto com a voz deste.
    Com `liberar` (produção automática): a DIREÇÃO e a MÍDIA do bloco j também andam adiantadas, enquanto o anterior
    renderiza e monta (meta: 30 min de vídeo em 1 hora; antes cada bloco só começava a preparar
    quando o anterior acabava). A mídia espera `liberar`: só busca depois que a do anterior fechou, para não repetir material."""
    import threading
    if j >= len(partes) or ler(p)[j].get("decisao") == "reprovado":  # reprovado ganha semente nova na vez dele
        return None
    b = ler(p)[j]
    f = _filho(p, b, entrada_do_bloco(p.entrada, partes[j], j, len(partes), b))

    def rodar():
        try:
            executar(f, ate="tempos")
        except Exception as e:  # na vez dele a voz é feita de novo e o erro aparece de verdade
            log(f"  voz adiantada do bloco {j + 1} falhou ({str(e)[:160]}); ela é feita na vez dele")
            return
        if liberar is None:
            return
        try:
            executar(f, ate="direcao")
            liberar.wait()
            executar(f, ate="midia")
        except Exception as e:  # na vez dele a etapa roda de novo e o erro aparece de verdade
            log(f"  preparação adiantada do bloco {j + 1} falhou ({str(e)[:160]}); ela é feita na vez dele")
    t = threading.Thread(target=rodar, name=f"voz_bloco{j + 1}")
    t.start()
    return t


def _so_voz(f, velhas: list[dict]) -> None:
    """Regerar só a voz: o texto é o mesmo, então cada cena guarda as palavras dela (i0, i1).
    Os tempos das cenas, do motion por cima e do fim do gancho vão para a voz nova; a direção e a mídia ficam como estavam
    (sem chamada de IA nem imagem nova) e a produção segue da legenda em diante."""
    from .ritmo import CAUDA_S, PRETO_MAX_S, PRETO_MIN_S
    from ..util import RESPIRO_S
    t = ler_json(f.caminho("tempos", "tempos.json"))
    novas, total = t["palavras"], t["duracao"] + RESPIRO_S
    if len(novas) != len(velhas) or not novas:
        raise RuntimeError("regerar só a voz: as palavras da voz nova não batem com as da antiga")

    def novo(tv: float) -> float:  # instante da voz antiga -> voz nova, pela palavra mais perto (mesmo índice nas duas)
        j = min(range(len(velhas)), key=lambda i: abs(velhas[i]["ini"] - tv))
        return round(max(0.0, novas[j]["ini"] + tv - velhas[j]["ini"]), 3)
    cenas = ler_json(f.caminho("direcao", "cenas.json"))
    fala = [c for c in cenas if c.get("tipo") != "preto"]
    fala_fim = novas[-1]["fim"]
    fim_img = max(fala_fim, min(fala_fim + CAUDA_S, total - PRETO_MIN_S), total - PRETO_MAX_S)  # mesma regra de ritmo.plano
    for k, c in enumerate(fala):
        c["ini"] = 0.0 if k == 0 else round(novas[min(c["i0"], len(novas) - 1)]["ini"], 3)
    tem_preto = len(fala) < len(cenas)
    for k, c in enumerate(fala):
        c["fim"] = fala[k + 1]["ini"] if k + 1 < len(fala) else round(fim_img if tem_preto else total, 3)
    for c in cenas:
        if c.get("tipo") == "preto":
            c["ini"], c["fim"] = round(fim_img, 3), round(total, 3)
        c["dur"] = round(c["fim"] - c["ini"], 3)
    por_n = {c["n"]: c for c in cenas}
    sobre = ler_json(f.caminho("direcao", "sobreposicoes.json"), []) or []
    for o in sobre:
        c, d = por_n[o["cena"]], o["fim"] - o["ini"]
        o["ini"] = round(max(c["ini"], min(novo(o["ini"]), c["fim"] - 0.3)), 3)
        o["fim"] = round(min(c["fim"], o["ini"] + d), 3)
    gancho = (ler_json(f.caminho("direcao", "gancho.json"), {}) or {}).get("fim", 0.0)
    gravar_json(f.caminho("direcao", "cenas.json"), cenas)
    gravar_json(f.caminho("direcao", "sobreposicoes.json"), sobre)
    gravar_json(f.caminho("direcao", "gancho.json"), {"fim": novo(gancho) if gancho else 0.0})
    midia = ler_json(f.caminho("midia", "midia.json"), []) or []
    for m in midia:  # a mídia reaproveita a cena quando a assinatura bate com a cena (etapa_midia.resolvida)
        if m["n"] in por_n and m.get("assinatura"):
            m["assinatura"] = sha(repr(por_n[m["n"]]))
    gravar_json(f.caminho("midia", "midia.json"), midia)
    f.m["etapas"]["direcao"] = {**f.m["etapas"].get("direcao", {}), "status": "ok", "hash_entrada": f.hash_ate("direcao"),
                                "hash_saida": sha(repr((cenas, sobre)))}  # mesma fórmula de etapa_direcao
    f.salvar()
    log(f"  só a voz: {len(cenas)} cena(s) e {len(sobre)} motion(s) foram para os tempos da voz nova; direção e mídia mantidas")


def _revisar(p, k: int, f, executar, manual: bool) -> dict | None:
    """Revisor visual do bloco gravado (motor_morph/nucleo/producao/revisor_visual.py). Automático: refaz desde a mídia só os planos que
    outra mídia resolve (sentido, jogo, tela preta, congelado), no máximo revisor_visual.MAX_TENTATIVAS vezes; o resto
    vira pendência visível. Manual: só revisa; as folhas vão para a tela e você aprova ou reprova o bloco."""
    from . import revisor_visual as rv
    res, feitas, perguntou_de_novo = None, [], False
    for _ in range(rv.MAX_TENTATIVAS + 1):
        try:
            # depois da 1ª revisão, só voltam ao juiz os planos refeitos e os que ficaram sem veredito
            res = rv.revisar_bloco(p, k, so=(set(feitas) | set(res.get("sem_conferir") or [])) if res else None)
        except Exception as e:  # sem revisor (cota, rede): o bloco segue, com aviso visível
            p.aviso("REVISOR_VISUAL_FALHOU", f"bloco {k + 1}: {str(e)[:200]}")
            return None
        if res["aprovado"]:
            break
        feitas = [] if manual else rv.marcar_refazer(p, k, res)  # no passo a passo nada é refeito sozinho: ele decide
        if not feitas:
            if perguntou_de_novo or not res.get("sem_conferir"):
                break
            perguntou_de_novo = True  # nada a refazer, mas ficou plano sem veredito: pergunta ao juiz mais uma vez, sem regravar
            continue
        log(f"  bloco {k + 1}: refazendo {len(feitas)} plano(s) recusado(s) pelo revisor visual")
        f = Projeto(f.pasta)  # o revisor gravou a direção nova no disco: o objeto antigo a apagaria e não refaria nada
        executar(f, ate="montagem")
    if res.get("sem_conferir"):  # um aviso por bloco, do estado final (por volta ficava pendência velha de cena já conferida)
        p.aviso("REVISOR_VISUAL_SEM_RESPOSTA", f"bloco {k + 1}: {len(res['sem_conferir'])} plano(s) sem conferir, o revisor não deu veredito: {', '.join(map(str, res['sem_conferir']))}")
    def relativo(x):  # a tela abre a folha em /arquivo/<projeto>/<caminho relativo>
        a, raiz = Path(x).resolve(), p.pasta.resolve()
        return a.relative_to(raiz).as_posix() if a.is_relative_to(raiz) else str(x)
    return {**{key: res.get(key) for key in ("aprovado", "refazer", "motivos", "sem_conferir")}, "folhas": [relativo(x) for x in res.get("folhas") or []]}


def _voz_e_tempos(p, k: int, texto: str, total: int, f, b: dict, executar, cedo: str | None = None):
    """Voz e tempos do bloco k. O OmniVoice às vezes sai falando outra coisa: o bloco se reprova sozinho uma vez
    (outra semente). Devolve (projeto do bloco, registro do bloco, o que foi forçado)."""
    try:
        executar(f, forcar=cedo, ate="tempos")
    except RuntimeError as e:
        if "não corresponde ao roteiro" not in str(e):
            raise
        log(f"  bloco {k + 1}: a voz não falou o texto; refazendo com outra semente")
        b = mexer(p, k, voz_extra=int(b.get("voz_extra") or 0) + SALTO_SEMENTE)
        f = _filho(p, b, entrada_do_bloco(p.entrada, texto, k, total, b))
        cedo = "voz"
        executar(f, forcar=cedo, ate="tempos")
    return f, b, cedo


def _vozes_na_frente(p, partes: list[str], executar) -> None:
    """Automático: voz e tempos de TODOS os blocos antes do resto, com a direção de cada um (só IA) numa linha ao lado.
    A voz segura a placa de 13 a 27 min por bloco; junto com a mídia do bloco anterior, cada conferência da placa ficava
    na fila (12/11, vídeo de 30 min: 120 min de fila). Com as vozes prontas, mídia, render e montagem correm com a placa
    livre. Falha aqui não para a produção: o bloco refaz a etapa na vez dele e o erro aparece de verdade."""
    from concurrent.futures import ThreadPoolExecutor

    def dirigir(k, f):
        try:
            executar(f, ate="direcao")
        except Exception as e:
            log(f"  direção adiantada do bloco {k + 1} falhou ({str(e)[:160]}); ela é feita na vez dele")
    log(f"  voz na frente: narração e tempos dos {len(partes)} bloco(s) primeiro; depois o resto com a placa livre")
    with ThreadPoolExecutor(max_workers=1, thread_name_prefix="direcao_bloco") as ex:  # sai daqui com as direções prontas
        for k, texto in enumerate(partes):
            b = ler(p)[k]
            if b.get("decisao") == "reprovado":  # reprovado ganha semente nova na vez dele
                continue
            f = _filho(p, b, entrada_do_bloco(p.entrada, texto, k, len(partes), b))
            try:
                f, b, _ = _voz_e_tempos(p, k, texto, len(partes), f, b, executar)
            except Exception as e:
                log(f"  voz do bloco {k + 1} falhou ({str(e)[:160]}); ela é feita na vez dele")
                continue
            ex.submit(dirigir, k, f)


def forcar_dos_blocos(forcar: str | None, forcando: bool) -> str | None:
    """O que o "forçar" do projeto vira para os blocos. Etapa de dentro do bloco (mídia, legenda...) vem DEPOIS da voz na
    ordem do projeto, e os blocos rodam na vez da voz: sem isto o pedido chegava vazio e o bloco reaproveitava tudo."""
    return forcar if forcando or forcar in DENTRO else None


def produzir(p, forcar: str | None, executar) -> bool:
    """Produz os blocos em ordem. Devolve True com todos aprovados (pode juntar); False = pausado esperando o usuário."""
    m = modo(p)
    blocos_ideia = divisao(p, ler_json(p.caminho("roteiro.json"))["texto"])
    partes = [b["texto"] for b in blocos_ideia]
    _sincronizar(p, partes, [b["ideia"] for b in blocos_ideia])
    falha_de_bloco.limpar(p)
    log(f"▶ blocos ao vivo ({m}): {len(partes)} bloco(s)")
    if m == "automatico" and not forcar:
        _vozes_na_frente(p, partes, executar)
    adiante, k = None, 0
    try:
        while True:
            for k, texto in enumerate(partes):
                if adiante:
                    adiante.join()
                    adiante = None
                b = ler(p)[k]  # relê: a tela pode ter aprovado ou reprovado enquanto o anterior rodava
                refazer = b.get("decisao") == "reprovado"
                desde = (b.get("desde") or "voz") if refazer else forcar
                so_voz = refazer and desde == "so_voz" and (p.pasta / b["pasta"] / "direcao" / "cenas.json").exists()
                if refazer and desde == "so_voz" and not so_voz:  # o bloco ainda não tem direção: refaz desde a voz
                    desde = "voz"
                if refazer and desde in ("voz", "so_voz"):
                    b = mexer(p, k, voz_extra=int(b.get("voz_extra") or 0) + SALTO_SEMENTE)
                f = _filho(p, b, entrada_do_bloco(p.entrada, texto, k, len(partes), b))
                antes = f.m["etapas"].get("montagem", {}).get("hash_saida")
                mexer(p, k, estado="produzindo", inicio=time.strftime("%H:%M:%S"))
                t0 = time.time()
                # automático: mídia, render, montagem e o refazer do revisor ganham uma nova chance; a voz já tem a dela
                tentar = falha_de_bloco.com_nova_chance(p, k, executar) if modo(p) == "automatico" else executar
                try:
                    # voz e tempos deste bloco primeiro: a voz adiantada do próximo nunca passa na frente dele na placa
                    cedo = "voz" if so_voz else desde if desde in ("voz", "tempos") else None
                    velhas = (ler_json(f.caminho("tempos", "tempos.json"), {}) or {}).get("palavras") if so_voz else None
                    f, b, cedo = _voz_e_tempos(p, k, texto, len(partes), f, b, executar, cedo)
                    if so_voz and velhas:
                        f = Projeto(f.pasta)  # relido do disco: a produção abaixo vê a direção que _so_voz marcou
                        _so_voz(f, velhas)
                    # Passo a passo: quem espera a prévia é a pessoa; a voz do próximo só começa quando ela fica pronta
                    # (a placa faz uma tarefa por vez: antes a voz adiantada atrasava a prévia ~2-7 min). No automático,
                    # o total é o que conta e a voz adiantada anda junto (decisão do diretor, 11/11)
                    import threading
                    liberar = threading.Event() if modo(p) == "automatico" and not forcar else None
                    adiante = None if forcar or modo(p) == "manual" else _adiantar_voz(p, partes, k + 1, executar, liberar)
                    fz = None if cedo else (desde if desde in DESDE else None)
                    cedo_da_midia = fz not in ("legenda", "render_cenas", "montagem")  # o que se força antes ou na mídia
                    try:
                        tentar(f, forcar=fz if cedo_da_midia else None, ate="midia")
                    finally:
                        if liberar:  # a mídia deste bloco fechou (ou falhou): o próximo já pode buscar a dele
                            liberar.set()
                    tentar(f, forcar=None if cedo_da_midia else fz, ate="montagem")
                except Exception as e:
                    mexer(p, k, estado="falhou", erro=str(e)[:700])  # 300 cortava o aviso no meio ("que não lê o rotei")
                    raise
                f = Projeto(f.pasta)
                depois = f.m["etapas"].get("montagem", {}).get("hash_saida")
                mudou = refazer or depois != antes
                rev = _revisar(p, k, f, tentar, manual=modo(p) != "automatico") if mudou else b.get("revisao")
                f = Projeto(f.pasta)
                b = mexer(p, k, estado="pronto", erro=None, desde=None, revisao=rev,
                          decisao=None if mudou else b.get("decisao"),
                          tentativas=int(b.get("tentativas") or 0) + (1 if refazer else 0),
                          segundos=round(time.time() - t0, 1) if mudou else b.get("segundos"),
                          video=f"{b['pasta']}/saida/video_final.mp4",
                          duracao=(ler_json(f.caminho("audio", "voz.json"), {}) or {}).get("duracao"))
                if b["decisao"] is None:
                    if modo(p) == "automatico":
                        mexer(p, k, decisao="automatico")
                        continue
                    log(f"⏸ bloco {k + 1} de {len(partes)} pronto: confira a prévia; a voz do próximo segue sendo feita.")
                    if not forcar and not adiante:  # a prévia já está na tela: a voz do próximo anda enquanto ele assiste
                        adiante = _adiantar_voz(p, partes, k + 1, executar)
                    if adiante:
                        adiante.join()
                        adiante = None
                    # shortcut: decisão que chega no último instante antes do processo sair espera o próximo "retomar"
                    d = ler(p)[k].get("decisao")
                    if d is None:
                        return False
                    if d == "reprovado":  # reprovou enquanto assistia: volta para ele antes de seguir
                        break
            if not any(b.get("decisao") == "reprovado" for b in ler(p)):  # reprovado durante a corrida: volta para ele
                return True
    except Exception as e:  # do bloco, do revisor ou da prévia: o vídeo mostra "falhou" e o motivo (antes ficava "parado")
        try:
            falha_de_bloco.espelhar(p, k, p.pasta / ler(p)[k]["pasta"], e)
        except Exception as e2:  # noqa: BLE001  (arquivo preso: o erro do bloco é o que sobe, não o do espelho)
            log(f"  a falha do bloco {k + 1} não foi gravada no vídeo: {str(e2)[:160]}")
        raise
    finally:
        if adiante:
            adiante.join()


def alvo(pasta: Path, n: int) -> tuple[Path, int]:
    """Cena n do vídeo juntado → (pasta do bloco, cena dentro dele). Correção feita na Revisão vai para o bloco:
    no projeto principal a próxima junção a apagaria. Projeto sem blocos devolve o mesmo (pasta, n)."""
    c = next((c for c in ler_json(pasta / "direcao" / "cenas.json", []) or [] if c.get("n") == n and c.get("pasta_bloco")), None)
    return (pasta / c["pasta_bloco"], c["n_bloco"]) if c else (pasta, n)


def marcar_etapas(p) -> None:
    """Depois da junção, as etapas que cada bloco fez (voz, tempos, direção, mídia, legenda) ficam "ok, feita nos
    blocos" no projeto principal, com o tempo somado dos blocos: a tela, a conversa e a Revisão liam "falta a voz" num
    vídeo pronto (achado T050). A produção em blocos pula essas etapas no projeto principal, então nada é refeito."""
    from ..projeto import ordem_de
    saida = p.m["etapas"].get("render_cenas", {}).get("hash_saida", "")
    soma = {}
    for b in ler(p):
        for nome, reg in (Projeto(p.pasta / b["pasta"]).m.get("etapas") or {}).items():
            soma[nome] = soma.get(nome, 0) + (reg.get("segundos") or 0)
    for nome in ordem_de(p.entrada):  # em ordem: o hash de cada etapa usa as de antes
        if nome in DENTRO and nome != "render_cenas":
            p.m["etapas"][nome] = {"status": "ok", "nos_blocos": True, "hash_entrada": p.hash_ate(nome),
                                   "hash_saida": saida, "segundos": round(soma.get(nome, 0), 1)}
    p.salvar()


def _srt(texto: str, desloca: float) -> list[tuple[float, float, str]]:
    import re
    seg = lambda h, m, s, ms: int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000
    out = []
    for bl in re.split(r"\n\s*\n", texto.strip()):
        m = re.search(r"(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)\s*\n(.*)", bl, re.S)
        if m:
            g = m.groups()
            out.append((seg(*g[:4]) + desloca, seg(*g[4:8]) + desloca, g[8].strip()))
    return out


def _hms(t: float) -> str:
    ms = round(t * 1000)
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def etapa_juntar(p) -> str:
    """Junta os blocos aprovados nos arquivos do projeto principal (render.json, narração, tempos, cenas, mídia, legenda)
    para a montagem normal. No meio, a tela preta de fim de cada bloco sai e a narração dele fica do tamanho do vídeo.
    Só lê e grava arquivos (processador, custo de segundos): nenhum quadro é recodificado aqui."""
    import numpy as np
    import soundfile as sf

    bs = ler(p)
    render, cenas, sobre, midia, palavras, frases, srt, ondas = [], [], [], [], [], [], [], []
    f_off, sr, gancho, dur_voz = 0, None, 0.0, 0.0
    for k, b in enumerate(bs):
        f = Projeto(p.pasta / b["pasta"])
        pre = b["pasta"] + "/"
        rf = ler_json(f.caminho("render", "render.json"))
        cf = ler_json(f.caminho("direcao", "cenas.json"))
        if not rf or not cf:  # bloco sem render ou sem cenas: erro claro no lugar de NoneType
            raise RuntimeError(f"bloco {k + 1} não gravou render.json ou cenas.json: refaça o bloco antes de juntar")
        ult = k == len(bs) - 1
        if not ult and cf and cf[-1].get("tipo") == "preto":  # a tela preta de fim só fica no último bloco
            rf, cf = rf[:-1], cf[:-1]
        quadros = sum(r["quadros"] for r in rf)
        t_off, n_off, w_off = f_off / FPS, len(cenas), len(palavras)
        mapa = {c["n"]: n_off + i for i, c in enumerate(cf)}
        b.update(inicio_s=round(t_off, 3), fim_s=round((f_off + quadros) / FPS, 3), cenas=list(mapa.values()))
        render += [{**r, "n": mapa[r["n"]], "f0": r["f0"] + f_off, "arquivo": pre + r["arquivo"]} for r in rf]
        cenas += [{**c, "n": mapa[c["n"]], "ini": round(c["ini"] + t_off, 3), "fim": round(c["fim"] + t_off, 3),
                   "i0": c["i0"] + w_off, "i1": c["i1"] + w_off, "bloco": k + 1, "pasta_bloco": b["pasta"], "n_bloco": c["n"]}
                  for c in cf]
        sobre += [{**o, "cena": mapa[o["cena"]], "ini": round(o["ini"] + t_off, 3), "fim": round(o["fim"] + t_off, 3)}
                  for o in ler_json(f.caminho("direcao", "sobreposicoes.json"), []) or [] if o["cena"] in mapa]
        midia += [{**m, "n": mapa[m["n"]], **({"arquivo": str(Path(b["pasta"]) / m["arquivo"])} if m.get("arquivo") else {})}
                  for m in ler_json(f.caminho("midia", "midia.json"), []) or [] if m["n"] in mapa]
        tf = ler_json(f.caminho("tempos", "tempos.json"))
        palavras += [{**w, "ini": round(w["ini"] + t_off, 3), "fim": round(w["fim"] + t_off, 3)} for w in tf["palavras"]]
        frases += [{**x, "i0": x["i0"] + w_off, "i1": x["i1"] + w_off, "ini": round(x["ini"] + t_off, 3),
                    "fim": round(x["fim"] + t_off, 3)} for x in tf["frases"]]
        leg = f.caminho("legenda", "legenda.srt")
        srt += _srt(leg.read_text(encoding="utf-8"), t_off) if leg.exists() else []
        if not k:
            gancho = (ler_json(f.caminho("direcao", "gancho.json"), {}) or {}).get("fim", 0.0)
        onda, sr_k = sf.read(str(f.caminho("audio", "narracao.wav")), dtype="float32")
        if sr not in (None, sr_k):
            raise RuntimeError(f"bloco {k + 1} com taxa de áudio {sr_k}, os outros com {sr}")
        sr = sr_k
        if not ult:  # narração do tamanho exato do vídeo do bloco (corta só o silêncio do fim ou completa com silêncio)
            n = round(quadros * sr / FPS)
            onda = onda[:n] if len(onda) >= n else np.concatenate([onda, np.zeros((n - len(onda),) + onda.shape[1:], onda.dtype)])
        dur_voz += len(onda) / sr if not ult else ler_json(f.caminho("audio", "voz.json"))["duracao"]
        ondas.append(onda)
        for a in f.m["avisos"]:  # pendência de um bloco continua valendo para a revisão antes da montagem
            p.aviso(a["codigo"], f"bloco {k + 1}: {a['mensagem']}")
        f_off += quadros
    gravar_json(_arq(p), {"blocos": bs})  # a linha do tempo lê inicio_s, fim_s e cenas de cada bloco
    narr = p.caminho("audio", "narracao.wav")
    sf.write(str(narr), np.concatenate(ondas), sr, subtype="PCM_16")
    voz = {"provedor": "blocos", "duracao": round(dur_voz, 3), "blocos": len(bs), "sha": sha(repr([b["texto_sha"] for b in bs]))}
    gravar_json(p.caminho("audio", "voz.json"), voz)
    gravar_json(p.caminho("tempos", "tempos.json"), {"duracao": voz["duracao"], "palavras": palavras, "frases": frases})
    gravar_json(p.caminho("direcao", "cenas.json"), cenas)
    from ..memoria_canal import registrar_lugares
    registrar_lugares(p, cenas)  # memória do canal: os lugares do vídeo inteiro sobem para o item dele (bloco não entra nela)
    gravar_json(p.caminho("direcao", "sobreposicoes.json"), sobre)
    gravar_json(p.caminho("direcao", "gancho.json"), {"fim": gancho})
    gravar_json(p.caminho("midia", "midia.json"), midia)
    from .mistura import medir  # a mistura (real × IA × motion) do vídeo juntado; sem isto ver_mistura devolve medido nulo
    medir(p)
    gravar_json(p.caminho("render", "render.json"), render)
    p.caminho("legenda", "legenda.srt").write_text(
        "".join(f"{i}\n{_hms(a)} --> {_hms(z)}\n{t}\n\n" for i, (a, z, t) in enumerate(srt, 1)), encoding="utf-8")
    log(f"  {len(bs)} bloco(s) juntados: {len(render)} cenas, {f_off / FPS:.1f}s de vídeo, narração {dur_voz:.1f}s")
    return sha(repr(([r["assinatura"] for r in render], voz["duracao"])))
