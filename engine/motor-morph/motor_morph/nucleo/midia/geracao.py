# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Imagem gerada por IA: ordem dos geradores, navegador do usuário (Flow, ChatGPT), fila de fora e custo."""
from __future__ import annotations

import io
import threading
import time
import urllib.parse
import requests
from PIL import Image
from ..config import cfg
import json
from pathlib import Path
from ..util import PROGRAMA, RAIZ, gravar_json, ler_json, log, sha
from . import julgamento


# ---------------- geração por IA ----------------

_FILA_IA = threading.Lock()  # o plano grátis do Pollinations recusa pedidos simultâneos (HTTP 402/429)


DE_FORA = ("externo", "flow", "chatgpt")  # geradores que dependem do navegador do usuário
FLOW_POR_ETAPA = 3  # planos de imagem gerada que vão ao Flow em cada mídia (um bloco): os mais longos na tela


def ordem_auto(importante: bool, poupar: bool = True) -> list[str]:
    """Automático: o Flow (pela fila de fora) fica com os planos importantes, quando a extensão está viva (ela cuida do
    ritmo seguro: um pedido a cada 45 s, pausa a cada 30 e parada se o site acusar atividade incomum); o resto vai ao
    ChatGPT e, por último, ao Pollinations. O gerador de imagem local saiu em 04/12 (decisão de 25/11: imagem só pelo
    Flow). O Flow aberto pelo próprio MOTOR MORPH (sem esse ritmo) sai do automático.
    `poupar=False` (cena de lugar, que só aceita o Flow) não pula a fila muda: lá a outra saída é o mapa."""
    resto = [g for g in cfg().get("imagem_ordem") or [] if g not in ("flow", "externo", "local")] or ["chatgpt", "pollinations"]  # "local" de config antiga é ignorado; sem sobra, o padrão
    fora = importante and extensao_viva()
    if fora and poupar and fila_muda():
        log("  a fila do navegador não entregou na última espera: este plano vai direto ao próximo gerador")
        fora = False
    return (["externo"] if fora else []) + resto


def extensao_viva() -> bool:
    """A extensão leu a fila há menos de CONTATO_EXTERNO_S (ela marca o arquivo 'contato' a cada leitura)."""
    contato = FILA_EXTERNA / "contato"
    return contato.exists() and time.time() - contato.stat().st_mtime < CONTATO_EXTERNO_S


def fila_muda() -> bool:
    """A fila é lida, mas o último pedido esperou o prazo inteiro e nada chegou depois: no automático, os próximos planos
    importantes vão direto ao próximo gerador (vídeo de 03/12: a capa esperou 2 × 5 min). Uma entrega ou 30 min desfazem.
    Gerador de fora escolhido à mão continua esperando a cada pedido."""
    m = FILA_EXTERNA / "mudo"
    quando = m.stat().st_mtime if m.exists() else 0.0
    return quando > _ultima_entrega() and time.time() - quando < 6 * ESPERA_EXTERNA_S


def gerar_ia(prompt: str, sufixo: str, destino, semente: int, retrato: bool = False, importante: bool = False,
             so_flow: bool = False, poupar: bool = True) -> dict:
    """`poupar=False` (a capa, um pedido só): a fila muda não tira o Flow da vez (auditoria 11/12)."""
    if cfg().get("imagem_ia") == "desligado":  # Conexões: gerador desligado vira falha visível; quem chama cai na reserva
        raise RuntimeError("gerador de imagem desligado em Configurar APIs")
    texto = f"{prompt}, {sufixo}, no text, no watermark"
    escolha = cfg().get("imagem_ia") or "auto"
    if escolha == "local":  # valor de config antiga: o gerador local saiu; volta ao automático
        escolha = "auto"
    # gerador escolhido à mão atende todos os planos; o que depende de aba, login ou fila atendida (DE_FORA) e as APIs
    # pagas (um 429 ou 503 deixava a cena e a capa sem imagem; auditoria 11/12) caem para o Pollinations
    ordem = (ordem_auto(importante, poupar and not so_flow) if escolha == "auto"
             else [escolha] + (["pollinations"] if escolha in DE_FORA + ("openai", "gemini") else []))
    if so_flow:  # cena de lugar sem material: só o Flow; sem ele, nada de imagem inventada (evita casas erradas)
        ordem = [g for g in ordem if g in ("externo", "flow")]  # "flow" escolhido à mão em Conexões também vale
        if FLOW_PAROU[0] and _ultima_entrega() > FLOW_SEGUIDAS[1]:  # o Flow entregou depois (outra cena, a capa): volta
            FLOW_PAROU[0], FLOW_SEGUIDAS[0] = False, 0
        if not ordem or FLOW_PAROU[0]:
            raise RuntimeError(f"Flow indisponível: {_sem_flow(escolha)}. A cena fica no mapa do lugar")
    falhas, pulados = [], []
    _PULAR.update(sem_login_recente())
    for prov in ordem:
        if prov in _PULAR and len(ordem) > 1:  # sem login ou com verificação de robô: não insiste no resto do vídeo
            pulados.append(f"{prov}: pulado ({_PULADOS.get(prov) or 'sem login no navegador do MOTOR MORPH'})")
            continue
        try:
            info = _um_gerador(prov, prompt, sufixo, texto, destino, semente, retrato)
            if info is None:
                continue
            if prov in ("externo", "flow"):
                FLOW_SEGUIDAS[0] = 0
            if falhas:  # outro gerador assumiu: vira um aviso por troca no fim da mídia (antes só ia ao registro)
                de = falhas[0].split(":")[0]
                _TROCAS[(de, prov)] = _TROCAS.get((de, prov), 0) + 1
            return info
        except Exception as e:
            falhas.append(f"{prov}: {str(e)[:120]}")
            if so_flow:
                _falhou_no_flow(prov, str(e))
            # o externo não entra na lista de pulados: ele mesmo falha na hora sem leitor e volta sozinho quando a fila é lida
            if prov != "externo" and any(m in str(e) for m in ("sem login", "robô", "não encontrado", "não instalado")):
                pular(prov, str(e))
                if "sem login" in str(e) and prov in ("flow", "chatgpt"):
                    marcar_sem_login(prov, True)
            if len(ordem) > 1:
                log(f"  gerador {prov} falhou ({str(e)[:80]}); tentando o próximo")
    raise RuntimeError("gerador de imagem falhou — " + " | ".join(falhas + pulados))


_TROCAS: dict[tuple[str, str], int] = {}  # (gerador que falhou, o que assumiu) → planos, nesta mídia
FLOW_PAROU = [False]  # o Flow falhou FLOW_FALHAS vezes seguidas nesta mídia: as cenas sem material seguintes vão ao mapa
FLOW_SEGUIDAS = [0, 0.0, ""]  # falhas seguidas do Flow nas cenas de lugar, quando foi a última e o motivo dela
FLOW_FALHAS = 2  # auditoria 11/12: uma falha só (um prompt recusado, uma espera) apagava o Flow do bloco inteiro
_PULADOS: dict[str, str] = {}  # gerador deixado de lado nesta produção → o motivo, para o aviso (só "sem login" tinha)
_AVISADOS: set[str] = set()  # quem já teve o aviso GERADOR_PULADO (o motivo fica em _PULADOS para a capa e as outras mídias)


def _falhou_no_flow(prov: str, erro: str) -> None:
    """Conta a falha do Flow numa cena de lugar. Sem quem gere agora (extensão parada, ninguém lendo, verificação que não
    foi resolvida), as outras cenas não esperam 5 min cada; a imagem que não abriu ou o prompt recusado não contam."""
    infra = any(m in erro for m in ("parou", "não encontrado", "esperou"))
    if not infra and any(m in erro for m in ("cannot identify", "não abre", "recus")):
        return
    FLOW_SEGUIDAS[0] = FLOW_FALHAS if infra else FLOW_SEGUIDAS[0] + 1
    FLOW_SEGUIDAS[1], FLOW_SEGUIDAS[2] = time.time(), erro.removeprefix("externo: ").removeprefix("flow: ")[:120]
    FLOW_PAROU[0] = FLOW_SEGUIDAS[0] >= FLOW_FALHAS


def _sem_flow(escolha: str) -> str:
    """O motivo real de a cena de lugar ficar sem o Flow (antes só "Flow indisponível")."""
    if FLOW_PAROU[0]:
        return f"parou de entregar nesta mídia ({FLOW_SEGUIDAS[2]})"
    if escolha not in ("auto", "externo", "flow"):
        return f"o gerador escolhido em Conexões é o {escolha}, não o Flow"
    c = cfg()
    if not c.get("navegador_aceite"):
        return "a Geração no navegador ainda não foi aceita: abra essa tela e aceite"
    if aviso := verificacao_pendente():
        return aviso
    if c.get("navegador_pausado"):
        return "a Geração no navegador está pausada: use Continuar nessa tela"
    return extensao_parada() or "a extensão do Flow não está lendo a fila: abra o Flow no navegador com a extensão ligada"


def pular(prov: str, motivo: str) -> None:
    """Deixa o gerador de lado no resto da produção, com o motivo que vai para o aviso GERADOR_PULADO."""
    _PULAR.add(prov)
    m = motivo.lower()
    _PULADOS[prov] = ("verificação de robô: resolva no navegador do MOTOR MORPH, em Conexões" if "robô" in m
                        else "o navegador para ele não foi encontrado: instale o Chrome, o Edge ou o Brave" if "não encontrado" in m
                        else "limite de imagens da conta ou site travado: 2 esperas seguidas sem imagem" if "tempo esgotado" in m or "nenhuma imagem" in m
                        else motivo[:160])


def avisar_trocas(p) -> None:
    for (de, para), n in sorted(_TROCAS.items()):
        p.aviso("GERADOR_TROCADO", f"{n} imagem(ns) gerada(s) saíram do gerador {para} porque o {de} falhou; a qualidade pode "
                                   f"mudar nesses planos (o motivo está no registro da mídia)")
    for g, motivo in sorted(_PULADOS.items()):  # um aviso por produção: a marca vale até o fim dela
        if "sem login" not in motivo and g not in _AVISADOS:  # o "sem login" já tem o aviso próprio (avisar_pulados)
            _AVISADOS.add(g)
            nome = {"flow": "Flow", "chatgpt": "ChatGPT"}.get(g, g)
            p.aviso("GERADOR_PULADO", f"{nome} deixado de lado no resto da produção: {motivo}. As imagens saem do gerador seguinte.")


def _um_gerador(prov, prompt, sufixo, texto, destino, semente, retrato):
    if prov == "openai":
        return _gerar_openai(texto, destino, retrato)
    if prov == "gemini":
        return _gerar_gemini(texto, destino, retrato)
    if prov in ("chatgpt", "flow"):
        return gerar_navegador(prov, texto, destino, retrato)
    if prov == "externo":
        return _gerar_externo(texto, destino, retrato)
    if prov == "pollinations":
        return _gerar_pollinations(texto, destino, semente, retrato)
    return None


_PULAR: set[str] = set()  # geradores que falharam por falta de login/instalação nesta produção
SEM_LOGIN = RAIZ / "cache" / "navegador_sem_login.json"  # {gerador: quando}: vale entre produções (T042)
SEM_LOGIN_H = 6


def sem_login_recente() -> set[str]:
    """Gerador do navegador que deu 'sem login' nas últimas SEM_LOGIN_H horas: cada produção nova perdia ~1 min abrindo
    o Flow para descobrir de novo (achado T042). Entrar no Flow pela tela apaga a marca."""
    d = ler_json(SEM_LOGIN, {}) or {}
    return {g for g, t in d.items() if time.time() - float(t) < SEM_LOGIN_H * 3600}


def marcar_sem_login(gerador: str, sem: bool) -> None:
    d = ler_json(SEM_LOGIN, {}) or {}
    if sem:
        d[gerador] = time.time()
    else:
        d.pop(gerador, None)
        _PULAR.discard(gerador)
        _PULADOS.pop(gerador, None)
    gravar_json(SEM_LOGIN, d)


def avisar_pulados(p) -> None:
    """Gerador pulado pela marca 'sem login' vira pendência visível: sem isto a produção nova caía no gerador seguinte
    calada, por até SEM_LOGIN_H horas, mesmo depois de a pessoa entrar pelo navegador (fora do botão da tela)."""
    if (cfg().get("imagem_ia") or "auto") != "auto":
        return  # gerador escolhido à mão nunca é pulado
    d = ler_json(SEM_LOGIN, {}) or {}
    for g in sorted(sem_login_recente()):
        nome = {"flow": "Flow", "chatgpt": "ChatGPT"}.get(g, g)
        horas = (time.time() - float(d[g])) / 3600
        p.aviso("GERADOR_PULADO", f"{nome} pulado: sem login há {horas:.1f} h; as imagens saem do gerador seguinte. "
                                  f"Entre pela tela Conexões para voltar a usar o {nome}.")


def _gerar_pollinations(texto: str, destino, semente: int, retrato: bool = False) -> dict:
    url = ("https://image.pollinations.ai/prompt/" + urllib.parse.quote(texto) +
           f"?width={1080 if retrato else 1920}&height={1920 if retrato else 1080}&seed={semente}&nologo=true&model=flux")
    ultimo = ""
    if _POLLI[0] >= POLLI_FALHAS:
        raise RuntimeError(f"gerador da internet fora nesta mídia ({POLLI_FALHAS} imagens seguidas falharam)")
    with _FILA_IA:
        for n in range(2):  # antes 5 × 180 s, numa fila só: até 18 min por imagem que falha
            time.sleep(max(0.0, _POLLI_PROXIMO[0] - time.time()))  # o ritmo do serviço (antes 5 pedidos em 1 min, todos 402)
            _POLLI_PROXIMO[0] = time.time() + POLLI_INTERVALO_S
            try:
                r = requests.get(url, headers=julgamento.UA, timeout=180)
                if r.ok and r.headers.get("content-type", "").startswith("image/"):
                    img = Image.open(io.BytesIO(r.content)).convert("RGB")
                    if img.width >= 512:
                        w, h = img.size
                        corte_h = int(h * 0.92)
                        corte_w = int(corte_h * 16 / 9)
                        x0 = (w - corte_w) // 2
                        img = img.crop((max(0, x0), 0, max(0, x0) + min(w, corte_w), corte_h))
                        img.save(destino, quality=93)
                        _POLLI[0] = 0
                        return {"provedor": "pollinations", "prompt": texto, "semente": semente,
                                "largura": img.width, "altura": img.height,
                                "licenca": f"gerada por IA (Pollinations/{r.headers.get('x-model-used') or 'flux'})"}
                ultimo = f"HTTP {r.status_code}"
            except Exception as e:
                ultimo = str(e)[:150]
    _POLLI[0] += 1  # a falha também conta: 2 seguidas desligam o gerador da internet no resto da mídia
    raise RuntimeError(f"gerador de imagem falhou: {ultimo}")


POLLI_FALHAS = 2
POLLI_INTERVALO_S = 46.0  # sem chave o serviço aceita 1 imagem a cada 45 s por IP; mais rápido, 402 "FREE_LIMIT" (10/12)
_POLLI_PROXIMO = [0.0]    # quando o gerador da internet aceita o próximo pedido
_POLLI = [0]  # imagens seguidas que falharam no gerador da internet (zera a cada mídia e a cada acerto)


NAVEGADOR_IA = RAIZ / "runtime" / "navegador_ia"  # perfil próprio do MOTOR MORPH: a pessoa entra uma vez no ChatGPT e no Flow
_FILA_NAV = threading.Lock()  # uma janela por vez (os dois sites não gostam de abas paralelas na mesma conta)


SITES_NAV = {"chatgpt": "https://chatgpt.com/", "flow": "https://flow.google.com/"}  # labs.google/fx/... redireciona para cá


def _navegador() -> str:
    for n in (cfg().get("navegador_ia"), r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe",
              r"C:\Program Files\Google\Chrome\Application\chrome.exe",
              r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"):
        if n and Path(n).exists():
            return n
    from ..servidor import navegador_pc  # o registro do Windows acha o instalado só para o usuário ou em Program Files (x86)
    for id_ in ("brave", "chrome", "edge"):
        if e := navegador_pc.exe_do_navegador(id_):
            return e
    raise RuntimeError("Navegador para ChatGPT/Flow não encontrado: instale o Brave, o Chrome ou o Edge (ou configure 'navegador_ia' em config.json)")


def nome_navegador(exe: str) -> str:
    return {"brave": "Brave", "chrome": "Chrome", "msedge": "Edge"}.get(Path(exe).stem.lower(), Path(exe).stem)


def comando_login(navegador: str, perfil, provedor: str) -> list[str]:
    """O login abre o navegador como programa comum, sem automação nenhuma: o Google recusa conta em navegador automatizado
    (achado 1.1 da Beta 2). Mesmo perfil das gerações, que depois reaproveitam a sessão."""
    return [navegador, f"--user-data-dir={perfil}", "--no-first-run", "--no-default-browser-check", SITES_NAV[provedor]]


def perfil_em_uso(perfil) -> bool:
    """Navegador aberto com o perfil do MOTOR MORPH (a janela de login ainda aberta, ou o Edge/Brave ainda rodando depois de
    fechar): o navegador segura o arquivo lockfile do perfil, e ninguém mais consegue abri-lo."""
    trava = Path(perfil) / "lockfile"
    if not trava.exists():
        return False
    try:
        open(trava, "a").close()
        return False
    except OSError:
        return True


def abrir_login(provedor: str) -> str:
    """Botão Entrar: abre o navegador como programa comum e volta na hora (o Edge pode seguir rodando depois de fechar a
    janela, por isso nada espera o processo). Quem confere a sessão é o Conferir login."""
    import subprocess
    nav, perfil = _navegador(), NAVEGADOR_IA / "perfil"
    perfil.mkdir(parents=True, exist_ok=True)
    subprocess.Popen(comando_login(nav, perfil, provedor))
    site = "Flow" if provedor == "flow" else "ChatGPT"
    return (f"Abri uma janela NOVA do {nome_navegador(nav)} com o perfil do MOTOR MORPH. Entre na conta do {site} nessa janela, a que o "
            f"MOTOR MORPH abriu, não no seu navegador de sempre. Esse login serve só ao caminho automático do MOTOR MORPH; a extensão usa o login do navegador que você "
            f"usa no dia a dia. Depois FECHE essa janela e clique em Conferir login.")


def conferir_login(provedor: str) -> dict:
    """Botão Conferir login: com o perfil ainda em uso, pede para fechar a janela (antes travava ou falhava calado); livre,
    abre o site pelo Playwright e diz se a sessão pegou ou onde a página parou."""
    if perfil_em_uso(NAVEGADOR_IA / "perfil"):
        return {"ok": False, "msg": "Feche a janela de login primeiro (a que o MOTOR MORPH abriu) e clique em Conferir login de novo."}
    from . import flow_estado
    try:
        gerar_navegador(provedor, "", "", conferir=True)
    except RuntimeError as e:
        msg = str(e).split(": ", 1)[-1]
        flow_estado.registrar(provedor, False, msg)
        return {"ok": False, "msg": msg}
    flow_estado.registrar(provedor, True)
    return {"ok": True, "msg": f"login confirmado no perfil do MOTOR MORPH ({nome_navegador(_navegador())})"}


def gerar_navegador(provedor: str, texto: str, destino, retrato: bool = False, conferir: bool = False,
                    referencia: list | None = None, cortar: bool = True) -> dict:
    """Imagem pelo ChatGPT ou Google Flow na conta de quem usa (automação do navegador; conta e risco de quem usa).
    conferir=True só abre o site e diz se o perfil está logado (o login é feito fora daqui: abrir_login).
    Verificação de robô: para e avisa, nunca contorna.
    referencia: imagens enviadas junto (folha do personagem); cortar=False guarda a imagem inteira (folha, sem formato de vídeo)."""
    import subprocess
    from ..motion.motor_html import node
    NAVEGADOR_IA.mkdir(parents=True, exist_ok=True)
    nav, perfil = _navegador(), NAVEGADOR_IA / "perfil"
    job = Path(destino).with_suffix(".nav.json") if not conferir else NAVEGADOR_IA / "conferir.json"
    gravar_json(job, {"navegador": nav, "perfil": str(perfil), "provedor": provedor, "site": SITES_NAV[provedor], "conferir": conferir,
                      "prompt": texto + (" (vertical 9:16)" if retrato else ""), "destino": str(destino),
                      **({"referencia": [str(Path(r).resolve()) for r in referencia]} if referencia else {})})
    with _FILA_NAV:
        # as cenas IA esperam a janela em paralelo: a 1ª a dar "sem login" vale para as que já estavam na fila
        # (antes cada uma abria o navegador de novo: ~60 s por cena, ~170 s por produção num vídeo de teste)
        if provedor in _PULAR and not conferir:
            raise RuntimeError(f"{provedor}: sem login ou verificação nesta produção (já visto; pulando)")
        from ..util import rodar_com_prazo  # mata a árvore inteira no prazo: o navegador (neto) segurava o subprocess.run
        try:
            r = rodar_com_prazo([node(), str(PROGRAMA / "motor_html" / "gerar_navegador.mjs"), str(job)], text=True,
                                encoding="utf-8", errors="replace", timeout=NAV_PRAZO_S)
        except subprocess.TimeoutExpired:
            _NAV_TEMPO[provedor] = _NAV_TEMPO.get(provedor, 0) + 1
            if _NAV_TEMPO[provedor] >= 2:  # 2 prazos seguidos: o site está travado, o resto da produção usa o próximo gerador
                pular(provedor, "tempo esgotado")
            raise RuntimeError(f"{provedor}: tempo esgotado ({NAV_PRAZO_S // 60} min) esperando a imagem no navegador")
    linha = (r.stdout.strip().splitlines() or ["{}"])[-1]
    try:
        res = json.loads(linha)
    except ValueError:
        res = {"ok": False, "erro": (r.stderr or linha)[-300:]}
    if not res.get("ok"):
        # o site parou de entregar (ex.: limite de imagens da conta): conta como o prazo estourado, senão cada plano esperava tudo de novo
        if not conferir and str(res.get("erro") or "").startswith("nenhuma imagem nova"):
            _NAV_TEMPO[provedor] = _NAV_TEMPO.get(provedor, 0) + 1
            if _NAV_TEMPO[provedor] >= 2:
                pular(provedor, "nenhuma imagem")
        raise RuntimeError(f"{provedor}: {res.get('erro')}")
    _NAV_TEMPO[provedor] = 0
    if conferir:  # entrou na conta: o gerador volta a valer nas próximas produções
        marcar_sem_login(provedor, False)
    if conferir or not cortar:
        return res
    img = _no_formato(destino, destino, retrato)
    return {"provedor": provedor, "prompt": texto, "largura": img.width, "altura": img.height, "segundos": res.get("segundos"),
            "licenca": f"gerada por IA ({'ChatGPT' if provedor == 'chatgpt' else 'Google Flow'}, conta do usuário)"}


NAV_PRAZO_S = 600
_NAV_TEMPO: dict[str, int] = {}  # prazos estourados seguidos por gerador do navegador


def _no_formato(origem, destino, retrato: bool = False):
    """Grava a imagem em JPG no formato do vídeo, cortando as sobras pelo centro."""
    img = Image.open(origem).convert("RGB")
    alvo = 9 / 16 if retrato else 16 / 9
    w, h = img.size
    if abs(w / h - alvo) > 0.02:
        if w / h > alvo:
            nw = int(h * alvo); img = img.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
        else:
            nh = int(w / alvo); img = img.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    img.save(destino, quality=93)
    return img


# o que o MOTOR MORPH mostra quando a extensão acha um aviso do site. A automação nunca se disfarça: a fila para e espera a pessoa.
AVISOS_VERIFICACAO = {
    "robo": "o site pediu uma verificação: resolva na aba do site e clique em Iniciar no painel da extensão",
    "suspeita": "o site acusou atividade incomum na conta: pare de gerar em lote por hoje; para seguir mesmo assim, clique em Iniciar no painel da extensão",
    "limite": "o site avisou de limite: espere o tempo que ele pedir e clique em Iniciar no painel da extensão",
    "parou": "a extensão parou sozinha (pausa de segurança ou 3 falhas seguidas): clique em Iniciar no painel dela",
    "recusas": "a extensão parou: 8 prompts seguidos recusados pela política do site; confira os pedidos e clique em Iniciar no painel dela",
    "sem_projeto": "a extensão parou: abra o Flow dentro de um projeto e confira se o login do Google está valendo",
}


def verificacao_pendente() -> str:
    """O aviso do site em espera (vazio quando não há); só vale com a fila pausada."""
    c = cfg()
    return str(c.get("navegador_verificacao") or "") if c.get("navegador_pausado") else ""


FILA_EXTERNA = RAIZ / "cache" / "fila_imagens"  # pedidos esperando um gerador de fora (o navegador do usuário, na conta dele)
ESPERA_EXTERNA_S = 300   # uma imagem que não chega nesse tempo falha sozinha (prompt recusado pelo site, por exemplo)
CONTATO_EXTERNO_S = 90   # sem ninguém lendo a fila nesse tempo, o gerador de fora está fechado: o resto do vídeo o pula
_SEM_LEITOR = [False]    # a fila já ficou CONTATO_EXTERNO_S sem leitor neste processo: o próximo pedido não espera de novo


def fila_externa() -> list[dict]:
    """Pedidos pendentes, do mais velho ao mais novo. Quem lê a fila (GET /api/navegador/fila) marca que está vivo."""
    FILA_EXTERNA.mkdir(parents=True, exist_ok=True)
    (FILA_EXTERNA / "contato").touch()
    agora, ped = time.time(), []
    for arq in FILA_EXTERNA.glob("*.json"):
        x = ler_json(arq)
        if not x or any(FILA_EXTERNA.glob(f"{x['id']}.*[!n]")):  # já entregue (o .json é o único "*n"): não volta ao topo
            continue
        # órfão: a mídia que pediu morreu e ninguém mais espera (24/11: o 1.º pedido entregue travou o topo da fila)
        if not x.get("pasta") and agora - max(x["criado"], _ultima_entrega()) > 2 * ESPERA_EXTERNA_S * (2 if x.get("video") else 1):
            arq.unlink(missing_ok=True)
            continue
        ped.append(x)
    return sorted(ped, key=lambda x: (bool(x.get("pasta")), x["criado"]))  # a produção na frente da lista própria do painel


def _ultima_entrega() -> float:
    """Quando a fila andou pela última vez (receber-imagem toca o marcador a cada entrega)."""
    m = FILA_EXTERNA / "entregue"
    return m.stat().st_mtime if m.exists() else 0.0


PAINEL_VALE_S = 120  # a extensão conta o painel a cada 15 a 30 s: mais velho que isso não diz nada


def extensao_parada() -> str:
    """'a extensão parou: <motivo>' quando o último painel dela (gravado pelo servidor em rotas_navegador.painel), de
    menos de 2 min, diz "parado"; senão vazio."""
    p = ler_json(FILA_EXTERNA / "painel", {}) or {}
    if p.get("fase") == "parado" and time.time() - float(p.get("quando") or 0) < PAINEL_VALE_S:
        return f"a extensão parou: {p.get('erro') or 'sem motivo dito'}"
    return ""


ATRASADA_VALE_S = 24 * 3600  # imagem que chegou depois do prazo: guardada um dia para o próximo pedido igual


def limpar_atrasadas() -> None:
    """O que passou de um dia sai (a etapa de mídia chama no começo; o pedido externo, antes de procurar)."""
    d = FILA_EXTERNA / "atrasadas"
    for f in (d.iterdir() if d.exists() else ()):
        try:
            if time.time() - f.stat().st_mtime > ATRASADA_VALE_S:
                f.unlink()
        except OSError:  # outra cena limpou junto
            pass


def _atrasada(chave: str, pid: str) -> Path | None:
    """A imagem que o Flow entregou depois de a produção desistir deste mesmo pedido, já separada para esta cena (duas
    cenas com o mesmo prompt não pegam a mesma)."""
    limpar_atrasadas()
    d = FILA_EXTERNA / "atrasadas"
    for f in (d.glob(chave + ".*") if d.exists() else ()):
        if f.suffix in (".jpg", ".png", ".webp"):
            minha = d / f"{pid}.pega{f.suffix}"
            try:
                f.replace(minha)
                return minha
            except OSError:
                continue
    return None


def guardar_atrasada(pid: str, corpo: bytes, ext: str) -> str:
    """receber-imagem de um pedido que a produção já largou: a imagem fica guardada pela chave do prompt (antes era
    recusada e a mesma cena gastava outra geração da conta; auditoria 11/12). Sem o pedido guardado (ou vídeo), a
    resposta é a de antes e a extensão guarda o arquivo em Downloads."""
    d = FILA_EXTERNA / "atrasadas"
    ped = ler_json(d / f"{pid}.json", None) or {}
    if not ped.get("chave") or ext not in (".jpg", ".png", ".webp"):
        raise ValueError("pedido da fila inválido")
    parte = d / f"{ped['chave']}.parte"
    parte.write_bytes(corpo)
    parte.replace(d / (ped["chave"] + ext))  # quem procura só vê a imagem inteira
    (d / f"{pid}.json").unlink(missing_ok=True)
    return ped["chave"] + ext


def _gerar_externo(texto: str, destino, retrato: bool = False, video: bool = False) -> dict:
    """Imagem (ou vídeo, com video=True) feita fora do MOTOR MORPH: o pedido entra na fila e a etapa espera o arquivo chegar por
    /api/receber-imagem?fila=<id>. Não usa a placa, então corre junto com a voz."""
    FILA_EXTERNA.mkdir(parents=True, exist_ok=True)
    pid, t0 = sha(f"{texto}|{destino}")[:16], time.time()
    chave = sha(f"{texto}|{retrato}|{video}")[:16]
    if not video and (pronta := _atrasada(chave, pid)):  # o mesmo pedido, entregue depois do prazo da vez anterior
        log("  a imagem que chegou atrasada no pedido anterior entrou (sem gastar outra geração)")
        try:
            img = _no_formato(pronta, destino, retrato)
        finally:
            pronta.unlink(missing_ok=True)
        return {"provedor": "externo", "prompt": texto, "largura": img.width, "altura": img.height, "segundos": 0.0,
                "licenca": "gerada por IA (conta do usuário)"}
    pedido, contato, recusado = FILA_EXTERNA / f"{pid}.json", FILA_EXTERNA / "contato", FILA_EXTERNA / f"{pid}.recusado"
    recusado.unlink(missing_ok=True)
    # gerador escolhido à mão não é pulado (gerar_ia): sem isto cada imagem esperava os 90 s de novo (12/11: 54 imagens,
    # 118 min de espera somada num vídeo de 30 min). Quando alguém volta a ler a fila, o contato fica novo e o pedido entra
    if _SEM_LEITOR[0] and t0 - (contato.stat().st_mtime if contato.exists() else 0) > CONTATO_EXTERNO_S:
        raise RuntimeError("gerador externo não encontrado: ninguém está lendo a fila de imagens")
    gravar_json(pedido, {"id": pid, "prompt": texto + (" (vertical 9:16)" if retrato else ""), "original": texto, "retrato": retrato, "video": video, "criado": t0})
    espera = ESPERA_EXTERNA_S * (2 if video else 1)  # um vídeo demora mais que uma imagem para ficar pronto
    do_site = {AVISOS_VERIFICACAO[k] for k in ("robo", "suspeita", "limite")}  # a pessoa resolve no site: a cena espera (15/11)
    avisado, chegou = "", None
    try:
        # o prazo conta da última entrega da fila: com 3 cenas em paralelo, a 3.ª esperava as outras 2 e estourava os 5 min
        # com o Flow trabalhando (24/11); fila parada por 5 min continua falhando
        while time.time() - max(t0, _ultima_entrega()) < espera:
            # o site pediu verificação (a extensão pausou a fila): a cena espera a pessoa resolver até o prazo, sem a regra
            # dos 90 s sem leitor; passado o prazo, ela e as próximas caem na reserva até a fila voltar a ser lida
            aviso = verificacao_pendente()
            if aviso and aviso != avisado:
                log(f"  ⏸ geração no navegador pausada: {aviso}")
            avisado = aviso
            chegou = next((f for f in FILA_EXTERNA.glob(f"{pid}.*") if f.suffix in ((".mp4", ".webm") if video else (".jpg", ".png", ".webp"))), None)
            if chegou:
                _SEM_LEITOR[0] = False
            if chegou and video:
                chegou.replace(destino)
                return {"provedor": "externo", "prompt": texto, "segundos": round(time.time() - t0, 1),
                        "licenca": "vídeo gerado por IA (conta do usuário)"}
            if chegou:
                try:
                    img = _no_formato(chegou, destino, retrato)
                finally:
                    chegou.unlink(missing_ok=True)  # imagem que não abre também sai da fila
                return {"provedor": "externo", "prompt": texto, "largura": img.width, "altura": img.height,
                        "segundos": round(time.time() - t0, 1), "licenca": "gerada por IA (conta do usuário)"}
            if recusado.exists():  # a extensão viu o site recusar o prompt (política): a cena segue na hora, sem os 5 min
                raise RuntimeError("externo: o site recusou o prompt (política de conteúdo)")
            # a extensão parou e só volta com a pessoa (sem projeto, 3 falhas, pausa de segurança): a cena não espera os
            # 5 min (03/12: 6 pedidos seguraram a produção 5 min cada, com a extensão parada e calada)
            parou = "" if aviso in do_site else aviso or extensao_parada()
            if parou:
                if parou != aviso:  # o aviso já foi para o registro logo acima
                    log(f"  ⏸ geração no navegador parada: {parou}")
                raise RuntimeError(f"externo: {parou}")
            visto = time.time() if aviso else contato.stat().st_mtime if contato.exists() else 0
            if time.time() - max(visto, t0) > CONTATO_EXTERNO_S:
                _SEM_LEITOR[0] = True
                raise RuntimeError("gerador externo não encontrado: ninguém está lendo a fila de imagens")
            time.sleep(1)
        if avisado:
            _SEM_LEITOR[0] = True
            from ..servidor import navegador_historico
            navegador_historico.anotar("reserva", texto=avisado)
            raise RuntimeError(f"externo: {avisado} (a cena esperou {espera // 60} min e foi para a reserva)")
        (FILA_EXTERNA / "mudo").touch()  # lida e sem entrega: fila_muda() poupa a próxima espera
        raise RuntimeError(f"externo: {'o vídeo' if video else 'a imagem'} não chegou em {espera // 60} min")
    finally:
        pedido.unlink(missing_ok=True)
        # a imagem que vier depois do prazo fica guardada para o próximo pedido igual (guardar_atrasada): só se a extensão
        # continua lendo a fila e o site não recusou o pedido
        if not chegou and not video and not recusado.exists() and extensao_viva():
            gravar_json(FILA_EXTERNA / "atrasadas" / f"{pid}.json", {"chave": chave, "original": texto})
        recusado.unlink(missing_ok=True)


ESPERAS_API_S = (5, 15)  # 429 e 5xx da API de imagem: mais 2 tentativas (o Retry-After vale, até 30 s)


def _post_com_espera(url: str, **k):
    """Um pedido à API de imagem na fila (uma por vez) e, na recusa passageira (429, 5xx, queda de rede), mais 2 tentativas
    com espera fora da fila (auditoria 11/12: um 503 deixava a cena ou a capa sem imagem)."""
    for espera in (*ESPERAS_API_S, None):
        try:
            with _FILA_IA:
                r = requests.post(url, **k)
        except requests.ConnectionError:
            if espera is None:
                raise
            log("  API de imagem sem conexão: tento de novo")
            time.sleep(espera)
            continue
        sem_saldo = "insufficient_quota" in str(getattr(r, "text", ""))  # a conta sem saldo não volta esperando
        if r.status_code not in (429, 500, 502, 503, 504) or espera is None or sem_saldo:
            return r
        ra = str(r.headers.get("Retry-After") or "")
        log(f"  API de imagem respondeu HTTP {r.status_code}: tento de novo")
        time.sleep(min(30, int(ra)) if ra.isdigit() else espera)


def _gerar_openai(texto: str, destino, retrato: bool = False) -> dict:
    """Imagem pela API oficial da OpenAI (chave do usuário em config.json; cobrança por imagem na conta dele)."""
    import base64
    chave = cfg().get("openai_chave")
    if not chave:
        raise RuntimeError("OpenAI escolhida para imagens, mas sem chave em Configurar APIs")
    modelo = cfg().get("openai_modelo_imagem") or "gpt-image-1"
    r = _post_com_espera("https://api.openai.com/v1/images/generations", timeout=300,
                         headers={"Authorization": f"Bearer {chave}"},
                         json={"model": modelo, "prompt": texto, "size": "1024x1536" if retrato else "1536x1024",
                               "quality": cfg().get("openai_qualidade_imagem") or "medium", "n": 1})
    if not r.ok:
        if "insufficient_quota" in r.text:
            raise RuntimeError("OpenAI sem saldo na conta da API: confira o saldo dela ou escolha outro gerador em Conexões")
        raise RuntimeError(f"OpenAI recusou a imagem: HTTP {r.status_code} {r.text[:200]}")
    img = Image.open(io.BytesIO(base64.b64decode(r.json()["data"][0]["b64_json"]))).convert("RGB")
    w, h = img.size  # 3:2 → 16:9 (ou 2:3 → 9:16) cortando as sobras
    if retrato:
        nw = int(h * 9 / 16)
        img = img.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else:
        nh = int(w * 9 / 16)
        img = img.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    img.save(destino, quality=93)
    return {"provedor": "openai", "modelo": modelo, "prompt": texto, "largura": img.width, "altura": img.height,
            "licenca": "gerada por IA (OpenAI, conta do usuário)"}


def _gerar_gemini(texto: str, destino, retrato: bool = False) -> dict:
    """Imagem pela API do Gemini ("Nano Banana", chave do usuário em config.json; cobrança por imagem na conta dele).
    A chave vai no cabeçalho, nunca no endereço."""
    import base64
    chave = cfg().get("gemini_chave")
    if not chave:
        raise RuntimeError("Gemini escolhido para imagens, mas sem chave em Configurar APIs")
    modelo = cfg().get("gemini_modelo_imagem") or "gemini-2.5-flash-image"
    r = _post_com_espera(f"https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent", timeout=300,
                         headers={"x-goog-api-key": chave},
                         json={"contents": [{"parts": [{"text": texto}]}],
                               "generationConfig": {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": "9:16" if retrato else "16:9"}}})
    if not r.ok:
        raise RuntimeError(f"Gemini recusou a imagem: HTTP {r.status_code} {r.text[:200]}")
    partes = ((r.json().get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
    dado = next((x["inlineData"]["data"] for x in partes if x.get("inlineData")), None)
    if not dado:
        raise RuntimeError("Gemini respondeu sem imagem (pedido recusado ou bloqueado pelo filtro)")
    img = Image.open(io.BytesIO(base64.b64decode(dado))).convert("RGB")
    img.save(destino, quality=93)
    return {"provedor": "gemini", "modelo": modelo, "prompt": texto, "largura": img.width, "altura": img.height,
            "licenca": "gerada por IA (Gemini, conta do usuário)"}


# preço de tabela por imagem (US$), só para a estimativa antes de gerar; o valor certo é o da conta do usuário
PRECO_IMAGEM_USD = {"pollinations": 0.0, "gemini": 0.039, "openai": {"low": 0.016, "medium": 0.063, "high": 0.25}}


def custo_imagens(n: int) -> dict:
    """Estimativa do que as imagens geradas vão custar no gerador escolhido (o juiz pode pedir até 3 tentativas)."""
    c = cfg()
    prov = c.get("imagem_ia") or "pollinations"
    if prov == "desligado":
        return {"provedor": prov, "imagens": n, "por_imagem_usd": None, "min_usd": None, "max_usd": None, "tentativas": 0}
    preco = PRECO_IMAGEM_USD.get(prov, 0.0)
    unit = preco[c.get("openai_qualidade_imagem") or "medium"] if isinstance(preco, dict) else preco
    tent = 3 if c.get("juiz_visual") else 1
    return {"provedor": prov, "imagens": n, "por_imagem_usd": unit, "min_usd": round(n * unit, 2),
            "max_usd": round(n * unit * tent, 2), "tentativas": tent}
