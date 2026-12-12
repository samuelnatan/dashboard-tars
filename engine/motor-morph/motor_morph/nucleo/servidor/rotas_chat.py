# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Interface nova (/chat): barra lateral por projetos, conversa com a Motor MORPH e as telas de sempre ao lado.

- GET  /chat, /chat/<arquivo>   a interface nova (motor_morph/web/estudio); a tela antiga fica em /antigo
- GET  /nova, /nova/<arquivo>   a interface React já compilada (motor_morph/web/nova), ao lado da /chat
- GET  /api/placa               quem está na placa de vídeo (painel "Placa")
- GET  /api/chat/<projeto>      conversa do projeto (projetos/<id>/conversa.json)
- POST /api/chat/<projeto>      {texto, anexo?}: a IA da função "diretor" responde; ações sugeridas só rodam com o clique
- GET/POST /api/chat-area/<area>   conversa fora de projeto (mimico, voz, geral, suporte) em conversas/<area>.json; anexo = {nome, texto}
- GET  /api/suporte/relatorio   {texto}: os fatos do PC para colar na comunidade (suporte.py; sem IA, sem segredo)
- GET  /api/preferencias        regras que o MOTOR MORPH aprendeu com o retorno do dono (motor_morph/nucleo/preferencias.py)
- POST /api/preferencias        {texto, projeto?, cena?}: o comentário vira (ou não) uma regra; /remover {id} desfaz
- GET  /api/procurar?q=         busca sem IA: projetos, Mímico, estilos de motion e vozes
- GET  /api/fila-unica          fila da entrega + criações do Mímico rodando
- GET  /api/camera              {dinamica: bool, extra_tokens_pct}: a câmera dinâmica existe nesta instalação?
"""
from __future__ import annotations

import re
import threading
import time
from pathlib import Path

from ..util import PROGRAMA, RAIZ, gravar_json, ler_json

PAGINA = PROGRAMA / "motor_morph" / "web" / "index.html"
MAX_GUARDADAS = 200   # conversa.json não cresce sem fim
CONTEXTO = 8          # mensagens anteriores que vão na pergunta (regra 3: menos tokens)
PASSOS = ("Roteiro", "Voz", "Direção visual", "Cenas", "Áudio e legendas", "Revisão", "Exportação")  # telas do projeto (index.html)
ETAPAS = ("roteiro", "voz", "direcao", "render_cenas", "legenda", "montagem", "miniatura")          # MOTOR do index.html
TELAS = ("biblioteca", "mimico", "apis", "voz", "inteligencia", "fila")
_TRAVA = threading.Lock()

SISTEMA = ("Você é a Motor MORPH, a diretora do estúdio de vídeo MOTOR MORPH, conversando em português do Brasil com o criador. "
           "Responda curto e direto (no máximo 4 frases), sem inventar o que já foi feito: use só o estado do projeto abaixo. "
           "Quando fizer sentido, sugira até 3 ações. Tipos: 'passo' (abrir a tela do projeto, valor = número de 0 a 6: "
           + ", ".join(f"{i}={n}" for i, n in enumerate(PASSOS)) + "), 'etapa' (produzir até a etapa, valor = "
           + "|".join(ETAPAS) + ") e 'tela' (valor = " + "|".join(TELAS) + "). "
           "Ação só roda se ele clicar; nunca diga que já fez. "
           "Marque retorno=true quando ele reclamar do resultado ou disser como quer os vídeos (gosto, 'sempre', 'nunca').")
ESQUEMA = {"type": "object", "required": ["resposta"],
           "properties": {"resposta": {"type": "string"}, "retorno": {"type": "boolean"},
                          "acoes": {"type": "array", "items": {"type": "object", "required": ["rotulo", "tipo", "valor"],
                                                                "properties": {"rotulo": {"type": "string"},
                                                                               "tipo": {"enum": ["passo", "etapa", "tela", "conserto"]},
                                                                               "valor": {"type": ["string", "integer"]}}}}}}


ESTUDIO = PROGRAMA / "motor_morph" / "web" / "estudio"
NOVA = PROGRAMA / "motor_morph" / "web" / "nova"  # saída compilada de interface/ (o código-fonte não vai para o cliente)
TIPOS = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp",
         ".ttf": "font/ttf", ".ico": "image/x-icon"}


def arquivo_estudio(partes: list[str], pasta: Path | None = None) -> Path | None:
    """Arquivo de uma interface (motor_morph/web/estudio ou a pasta dada): só nomes simples, extensões da lista e nada fora da pasta."""
    pasta = pasta or ESTUDIO
    if not partes or any(not re.fullmatch(r"[\w\-]+(\.[a-z0-9]+)?", p) for p in partes):
        return None
    arq = pasta.joinpath(*partes)
    if arq.suffix not in TIPOS or not arq.is_file() or pasta.resolve() not in arq.resolve().parents:
        return None
    return arq


def _enviar(h, corpo: bytes, tipo: str, credencial: bool = False) -> None:
    h.send_response(200)
    h.send_header("Content-Type", tipo)
    if credencial:  # a página do estúdio leva a credencial desta instalação num cookie fechado (motor_morph/nucleo/credencial.py)
        from ..credencial import cookie
        h.send_header("Set-Cookie", cookie())
    h.send_header("Content-Length", str(len(corpo)))
    h.send_header("Cache-Control", "no-store")  # sem data nem versão para revalidar: nunca guardar cópia velha
    h.end_headers()
    h.wfile.write(corpo)


def placa() -> dict:
    """Painel "Placa": quem está na placa (trava compartilhada). Só leitura."""
    from .rotas_entrega import _fila
    return dict(_fila()["gpu"])


def _arq(pasta: Path) -> Path:
    return pasta / "conversa.json"


def conversa(pasta: Path) -> dict:
    return {"mensagens": ler_json(_arq(pasta), []) or []}


def acoes_validas(acoes, pode: set | None = None) -> list[dict]:
    """Só ações que a tela sabe fazer; o resto da resposta da IA é descartado. Conserto só da lista fechada (conserto.py)."""
    from ..conserto import CONSERTOS
    out = []
    for a in acoes or []:
        if not isinstance(a, dict):
            continue
        t, v, r = a.get("tipo"), a.get("valor"), str(a.get("rotulo") or "").strip()[:60]
        if pode is not None and t not in pode:  # filtra antes do corte em 3: ação que a área descarta não toma a vaga
            continue
        if t == "passo" and str(v).isdigit() and int(v) < len(PASSOS):
            v = int(v)
        elif not ((t == "etapa" and v in ETAPAS) or (t == "tela" and v in TELAS) or (t == "conserto" and v in CONSERTOS)):
            continue
        out.append({"rotulo": r or str(v), "tipo": t, "valor": v})
    return out[:3]


def _estado(pasta: Path) -> str:
    from .web import _resumo
    r = _resumo(pasta)
    m = ler_json(pasta / "projeto.json", {}) or {}
    e = m.get("entrada", {})
    rot = ler_json(pasta / "roteiro.json") or {}
    avisos = [a.get("mensagem") or a.get("msg") or str(a) for a in (m.get("avisos") or [])[-3:]]
    return (f"Título: {r['titulo']} | modo: {r['modo']} | formato: {e.get('formato')} | estilo: {r['estilo']} | "
            f"alvo: {r['chars']} caracteres com espaços | estado: {r['estado']} | progresso: {round(r['progresso'] * 100)}% | "
            f"última etapa pronta: {r['ultima_ok'] or 'nenhuma'} | falta: {r['falta'] or 'nada'}"
            + (f" | falhou em {r['falhou_em']}: {r['erro']}" if r["falhou_em"] else "")
            + (f" | roteiro: {rot.get('caracteres')} caracteres" if rot.get("caracteres") else "")
            + (f" | avisos: {' / '.join(avisos)}" if avisos else "")
            + (" | vídeo 100% animado: as etapas são roteiro, voz, tempos e animado (sem direção, mídia, montagem, legenda nem miniatura)"
               if e.get("animado") else ""))


ANEXO_MAX = 30_000  # caracteres de um anexo que vão na pergunta (regra 3: só quando você anexa)
# conversa fora de projeto: a tela onde ela acontece e o que a Motor MORPH sabe dela
AREAS = {"mimico": "o Mímico (estudar o estilo de edição de um vídeo e virar um estilo da Biblioteca de Motion)",
         "voz": "a Voz (narrar texto, clonar vozes e ajustar o motor OmniVoice)", "geral": "o estúdio MOTOR MORPH em geral",
         "suporte": "o suporte do MOTOR MORPH (ajuda de quem tem problema; ver motor_morph/nucleo/suporte.py)"}


def _anexo(anexo) -> tuple[str, str]:
    """Anexo da conversa: só texto (roteiro, legenda, notas); a tela lê o arquivo e manda {nome, texto}."""
    if not anexo:
        return "", ""
    if not isinstance(anexo, dict):
        raise ValueError("Anexo inválido.")
    nome = re.sub(r"[^\w .()\-]", "", str(anexo.get("nome") or ""))[:80].strip() or "anexo"
    txt = str(anexo.get("texto") or "")
    if not txt.strip():
        raise ValueError("O anexo está vazio ou não é um arquivo de texto.")
    return nome, txt[:ANEXO_MAX]


def _conversar(arq: Path, estado: str, texto: str, anexo, projeto=None, area: str | None = None) -> dict:
    from .. import llm, suporte
    texto = (texto or "").strip()[:4000]
    if area == "suporte":  # quem pede ajuda às vezes cola a chave junto: ela não vai para a IA nem fica gravada
        texto = suporte.limpo(texto)
    nome, conteudo = _anexo(anexo)
    if not texto and not nome:
        raise ValueError("Escreva alguma coisa para a Motor MORPH.")
    antes = ler_json(arq, []) or []
    hist = "\n".join(f"{'Criador' if m['quem'] == 'voce' else 'Motor MORPH'}: {m['texto'][:600]}" for m in antes[-CONTEXTO:])
    titulo = "ESTADO DO PROJETO" if area is None else "FATOS" if area == "suporte" else f"TELA: {AREAS[area]}"
    prompt = (f"{titulo}\n{estado}\n\nCONVERSA ATÉ AQUI\n{hist or '(início)'}\n\nCRIADOR AGORA\n{texto or '(mandou um anexo)'}"
              + (f"\n\nANEXO ({nome}){' (cortado)' if len(conteudo) >= ANEXO_MAX else ''}\n{conteudo}" if nome else ""))
    sistema = SISTEMA if area is None else suporte.sistema() if area == "suporte" else (SISTEMA.replace("use só o estado do projeto abaixo", "use só o que está abaixo")
                                            + " Fora de projeto, sugira só ações do tipo 'tela'.")
    t0 = time.time()
    r = llm.perguntar(prompt, ESQUEMA, sistema=sistema, etapa="diretor", projeto=projeto, tentativas=1, timeout=240)
    # projeto: passo, etapa e tela; fora de projeto só tela; o suporte também sugere conserto (a tela pede confirmação)
    pode = {"passo", "etapa", "tela"} if area is None else {"tela", "conserto"} if area == "suporte" else {"tela"}
    acoes = acoes_validas(r.get("acoes"), pode)
    agora = time.strftime("%Y-%m-%d %H:%M")
    novas = [{"quem": "voce", "texto": texto + (f"\n📎 {nome}" if nome else ""), "t": agora},
             {"quem": "motor_morph", "texto": str(r.get("resposta") or "").strip()[:3000], "t": agora,
              "acoes": acoes, "ia": llm.nome_ia(llm.modelo_da_area("diretor")), "segundos": round(time.time() - t0, 1)}]
    if r.get("retorno") and texto and area != "suporte":  # queixa de suporte não vira preferência de produção
        novas.append(_aprendido(texto, arq.parent if area is None else None, agora))
    with _TRAVA:
        arq.parent.mkdir(parents=True, exist_ok=True)
        msgs = (ler_json(arq, []) or []) + novas
        gravar_json(arq, msgs[-MAX_GUARDADAS:])
    return {"mensagens": novas}


def _aprendido(texto: str, pasta: Path | None, agora: str) -> dict:
    """O retorno do dono vira regra sozinho; a conversa mostra o que entrou, com Desfazer (nunca calado)."""
    from .. import preferencias
    from ..projeto import Projeto
    try:
        a = preferencias.aprender(texto, Projeto(pasta) if pasta else None)
    except Exception as e:  # noqa: BLE001  sem IA para aprender: pendência visível; a resposta da conversa não se perde
        return {"quem": "motor_morph", "texto": f"Não consegui guardar isso como preferência agora: {str(e)[:200]}", "t": agora}
    return {"quem": "motor_morph", "texto": preferencias.frase(a), "t": agora,
            "acoes": [{"rotulo": "Desfazer", "tipo": "desfazer", "valor": a["id"]}] if a["gravou"] else []}


def responder(pasta: Path, texto: str, anexo=None) -> dict:
    from ..projeto import Projeto
    from .web import _pid_vivo
    # produção rodando grava o projeto.json noutro processo: aí o custo não é registrado para não disputar o arquivo
    return _conversar(_arq(pasta), _estado(pasta), texto, anexo, None if _pid_vivo(pasta) else Projeto(pasta))


def _arq_area(area: str) -> Path:
    from ..config import cortes
    if area not in AREAS or area in (cortes().get("fora") or ()):  # área que a versão não leva (ex.: mimico na gratuita)
        raise ValueError("Conversa desconhecida.")
    return RAIZ / "conversas" / f"{area}.json"


def _estado_area(area: str) -> str:
    from ..opcionais import modulo
    if area == "mimico" and (mimico := modulo("mimico")):
        _resumo = modulo("rotas_mimico")._resumo
        est = [_resumo(d) for d in mimico.PASTA.glob("*") if d.is_dir() and not d.name.startswith("_") and (d / "estado.json").exists()]
        return "Estudos do Mímico: " + ("; ".join(f"{e['nome']} ({'rodando' if e['rodando'] else e['etapa'] or 'parado'}{': ' + e['erro'] if e['erro'] else ''})"
                                                    for e in sorted(est, key=lambda x: -x["atualizado"])[:8]) or "nenhum ainda")
    if area == "suporte":
        from .. import suporte
        return suporte.fatos()
    return "(sem projeto aberto)"


def conversa_area(area: str) -> dict:
    return {"mensagens": ler_json(_arq_area(area), []) or []}


def responder_area(area: str, texto: str, anexo=None) -> dict:
    from ..llm import ErroLLM
    arq = _arq_area(area)
    try:
        return _conversar(arq, _estado_area(area), texto, anexo, area=area)
    except ErroLLM:
        if area != "suporte":
            raise
        # quem pede ajuda muitas vezes está sem IA: responde sem ela, dizendo isso, e grava as duas mensagens
        from .. import suporte
        agora = time.strftime("%Y-%m-%d %H:%M")
        nome = _anexo(anexo)[0]
        novas = [{"quem": "voce", "texto": suporte.limpo((texto or "").strip()[:4000]) + (f"\n📎 {nome}" if nome else ""), "t": agora},
                 {"quem": "motor_morph", "texto": suporte.sem_ia(texto, nome), "t": agora, "acoes": [], "ia": suporte.SEM_IA}]
        with _TRAVA:
            arq.parent.mkdir(parents=True, exist_ok=True)
            gravar_json(arq, ((ler_json(arq, []) or []) + novas)[-MAX_GUARDADAS:])
        return {"mensagens": novas}


def anotar(pasta: Path, texto: str, quem: str = "motor_morph") -> dict:
    """Mensagem sem IA (ex.: o pedido da abertura vira a 1ª mensagem do projeto)."""
    texto = (texto or "").strip()[:4000]
    if not texto or quem not in ("voce", "motor_morph"):
        raise ValueError("Mensagem vazia.")
    with _TRAVA:
        msgs = (ler_json(_arq(pasta), []) or []) + [{"quem": quem, "texto": texto, "t": time.strftime("%Y-%m-%d %H:%M")}]
        gravar_json(_arq(pasta), msgs[-MAX_GUARDADAS:])
    return {"ok": True}


def _sem_acento(t) -> str:
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFKD", str(t or "").lower()) if not unicodedata.combining(c))


def procurar(q: str) -> dict:
    q = _sem_acento((q or "").strip())
    if len(q) < 2:
        return {"projetos": [], "mimico": [], "motion": [], "vozes": []}
    tem = lambda *xs: any(q in _sem_acento(x) for x in xs)  # "historia" acha "história" (achado T007)
    projs = []
    for p in sorted((RAIZ / "projetos").glob("*/projeto.json"), reverse=True):
        m = ler_json(p, {}) or {}
        e = m.get("entrada", {})
        titulo = m.get("nome_exibicao") or e.get("titulo") or p.parent.name
        if tem(titulo, e.get("texto", "")[:2000], p.parent.name):
            projs.append({"nome": p.parent.name, "titulo": titulo, "modo": e.get("modo"), "formato": e.get("formato")})
    from ..motion import motion_estilos
    from ..opcionais import modulo
    mimico = modulo("mimico")
    mim = [{"id": d.name, "nome": (ler_json(d / "estado.json", {}) or {}).get("nome", d.name)}
           for d in (mimico.PASTA.glob("*") if mimico else ()) if d.is_dir() and not d.name.startswith("_") and (d / "estado.json").exists()]
    try:
        from ..voz.omnivoice import vozes
        vz = [v for v in vozes.perfis() if tem(v["name"])]
    except Exception:  # biblioteca de vozes ausente: a busca segue sem ela
        vz = []
    return {"projetos": projs[:8], "mimico": [x for x in mim if tem(x["nome"], x["id"])][:8],
            "motion": [{"id": x["id"], "nome": x.get("nome")} for x in motion_estilos.catalogo() if tem(x.get("nome"), x["id"], x.get("resumo"))][:8],
            "vozes": vz[:8]}


def fila_unica() -> dict:
    from .rotas_entrega import _fila
    from ..opcionais import modulo
    mimico, rm = modulo("mimico"), modulo("rotas_mimico")
    f = _fila()
    for p in f["projetos"]:  # a barra lateral separa Longos e Shorts pelo formato
        e = (ler_json(RAIZ / "projetos" / p["nome"] / "projeto.json", {}) or {}).get("entrada") or {}
        p["formato"], p["short"], p["motor_pessoal"] = e.get("formato"), e.get("short"), e.get("motor_pessoal")  # a lista mostra o tipo certo
    f["mimico"] = [rm._resumo(d) for d in mimico.PASTA.glob("*") if d.is_dir() and not d.name.startswith("_") and rm._vivo(d)] if mimico and rm else []
    from .rotas_navegador import esperando_aceite, verificacao_pendente
    f["navegador_verificacao"] = verificacao_pendente()
    f["navegador_esperando"] = esperando_aceite()  # rodapé, Fila e toast chamam para a tela do aceite  # a barra de baixo mostra o aviso do site em qualquer tela
    return f


# shortcut: medição de uma cena só (cena 1 do Short da Nintendo, US$ 4,36 → 4,74 no Claude MOTOR MORPH); trocar pela média
# quando o projeto registrar o custo do modo3 por câmera.
CAMERA_EXTRA_PCT = 9


def camera() -> dict:
    """A câmera dinâmica existe em toda instalação: a própria de motion_pacotes/_comum/camera.js (guia camera-shorts.md);
    o módulo pessoal, quando existe, vale por cima. Nenhum nome de material vai para a tela."""
    return {"dinamica": True, "extra_tokens_pct": CAMERA_EXTRA_PCT}


def sons() -> dict:
    """Biblioteca de sons (t22): os efeitos que a placa cria (gpu/sons_gpu.py: BANCO, NIVEL_DB e o comentário de cada um).
    Lido do texto do arquivo, sem importar (o módulo é do processo da placa de vídeo)."""
    txt = (PROGRAMA / "gpu" / "sons_gpu.py").read_text(encoding="utf-8")
    banco = re.search(r"BANCO = \{(.*?)\}", txt, re.S)
    nomes = re.findall(r'"(\w+)":', banco.group(1)) if banco else []
    uso = dict(re.findall(r"^def (\w+)\([^)]*\):\s*#\s*(.+)$", txt, re.M))
    nivel = {k: float(v) for k, v in re.findall(r'"(\w+)": (-?\d+(?:\.\d+)?)', (re.search(r"NIVEL_DB = \{(.*?)\}", txt, re.S) or [None, ""])[1])}
    return {"efeitos": [{"nome": n, "uso": uso.get(n, "").strip(), "nivel_db": nivel.get(n)} for n in nomes]}


SONS_GERAIS = RAIZ / "biblioteca_audio"  # efeitos seus em efeitos/, com fonte e licença em efeitos/biblioteca.json (fora do git)
TIPO_AUDIO = {".wav": "audio/wav", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".flac": "audio/flac", ".m4a": "audio/mp4"}


def sons_seus() -> list[dict]:
    from .rotas_audio import _biblioteca
    return _biblioteca(SONS_GERAIS) if (SONS_GERAIS / "efeitos").is_dir() else []


def enviar_som(dados: dict) -> dict:
    """Adicionar sons seus (t22): mesma regra dos efeitos do projeto (formato, até 15 MB, fonte e licença obrigatórias)."""
    from .rotas_audio import _importar_efeito
    SONS_GERAIS.mkdir(exist_ok=True)
    return _importar_efeito(SONS_GERAIS, dados)


def som_seu(arquivo: str) -> Path:
    from .rotas_audio import NOME_OK
    a = SONS_GERAIS / "efeitos" / arquivo
    if not NOME_OK.fullmatch(arquivo) or not a.is_file():
        raise ValueError("Som não encontrado.")
    return a


def usar_som(arquivo: str, pasta: Path) -> dict:
    """Copia o som (e a linha de fonte e licença) para <projeto>/efeitos, de onde a montagem e a sugestão de efeitos leem."""
    import shutil
    from .rotas_audio import _pasta_ef
    a, pe = som_seu(arquivo), _pasta_ef(pasta)
    shutil.copy2(a, pe / arquivo)
    reg = ler_json(pe / "biblioteca.json", {}) or {}
    reg[arquivo] = {**(ler_json(a.parent / "biblioteca.json", {}) or {}).get(arquivo, {}), "da_biblioteca": True}
    gravar_json(pe / "biblioteca.json", reg)
    return {"ok": True, "arquivo": arquivo}


def versao_programa(ia: str) -> dict:
    """t02 · o cérebro se configura: a versão que o próprio programa diz (--version), sem gastar cota nem pedir login."""
    import subprocess
    from .. import llm
    exe = {"claude": llm._exe, "codex": llm._codex_exe, "antigravity": llm._antigravity_exe, "opencode": llm._opencode_exe}.get(ia)
    if not exe:
        raise ValueError("Programa desconhecido.")
    try:
        r = subprocess.run([exe(), "--version"], capture_output=True, text=True, timeout=20, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except (llm.ErroLLM, OSError, subprocess.TimeoutExpired) as e:
        return {"ok": False, "msg": str(e)[:160]}
    txt = (r.stdout or r.stderr).strip().splitlines()
    return {"ok": r.returncode == 0 and bool(txt), "versao": txt[0][:60] if txt else "", "msg": "" if r.returncode == 0 else (txt or ["sem resposta"])[-1][:160]}


PREVIA_SONS = RAIZ / "cache" / "sons_previa"
_TRAVA_SONS = threading.Lock()


def previa_som(nome: str) -> Path:
    """▶ ouvir efeito (t22): o mesmo caminho da montagem (audio_gpu.py efeitos, na placa, com a trava e a pausa por
    jogo) sobre 2 s de silêncio. Gera uma vez por efeito e guarda em cache/sons_previa."""
    if nome not in {e["nome"] for e in sons()["efeitos"]}:
        raise ValueError("Efeito desconhecido.")
    saida = PREVIA_SONS / f"{nome}.wav"
    with _TRAVA_SONS:
        if not saida.is_file():
            import numpy as np
            import soundfile as sf
            from ..util import rodar_gpu
            PREVIA_SONS.mkdir(parents=True, exist_ok=True)
            mudo, ev = PREVIA_SONS / "_silencio.wav", PREVIA_SONS / f"_{nome}.json"
            sf.write(str(mudo), np.zeros((96000, 2), dtype="float32"), 48000)
            gravar_json(ev, [{"som": nome, "t": 0.1, "ganho_db": -6}])
            rodar_gpu("audio_gpu.py", "efeitos", str(mudo), str(ev), str(saida))
    return saida


def _pasta(h, nome: str) -> Path:
    if not re.fullmatch(r"[\w\-]+", nome):
        raise ValueError("Projeto inválido.")
    return h._projeto(nome)


def skills_do_projeto(e: dict) -> dict:
    """Passo do roteiro: as 3 skills, se estão ligadas e o texto que vai para a IA."""
    from ..cerebro import nerd_fala, skill
    from ..producao.roteiro import SKILLS_INFO, normalizar_skills
    lig, out = normalizar_skills(e.get("skills")), {}
    for k, inf in SKILLS_INFO.items():
        s = skill(k, e)
        texto, origem = s["texto"] or "", s["origem"]
        if k == "motor_morph_nerd":  # a Nerd tem 3 partes: fatos e ritmo numa chamada, a fala na seguinte
            f = nerd_fala(e)
            texto, origem = texto + "\n\n" + (f["texto"] or ""), origem + " + " + f["origem"]
        out[k] = {"nome": inf["nome"], "explicacao": inf["explicacao"], "ligada": lig[k], "texto": texto, "origem": origem}
    return out


def _para_nova(h) -> bool:  # versão só com a interface nova: o endereço da tela de antes leva para ela
    h.send_response(302)
    h.send_header("Location", "/nova")
    h.send_header("Content-Length", "0")
    h.end_headers()
    return True


def GET(partes, dados, h):
    if partes == ["chat"]:
        if not (ESTUDIO / "index.html").is_file():
            return _para_nova(h)
        _enviar(h, (ESTUDIO / "index.html").read_bytes(), TIPOS[".html"], credencial=True)
        return True
    if partes == ["nova"]:  # a interface React convive com a /chat até cobrir todas as funções
        if not (NOVA / "index.html").is_file():
            h._erro("A interface nova ainda não foi compilada: falta motor_morph/web/nova/index.html.", 404)
            return True
        _enviar(h, (NOVA / "index.html").read_bytes(), TIPOS[".html"], credencial=True)
        return True
    if partes[:1] in (["chat"], ["nova"]) and len(partes) > 1:
        arq = arquivo_estudio(partes[1:], NOVA if partes[0] == "nova" else ESTUDIO)
        if not arq:
            h._erro("não encontrado", 404)
            return True
        _enviar(h, arq.read_bytes(), TIPOS[arq.suffix])
        return True
    if partes == ["antigo"]:  # a tela antiga continua aqui para nenhuma função sumir enquanto a nova cresce
        if not PAGINA.is_file():  # sem o arquivo dela, ler dava erro 500 (08/12)
            return _para_nova(h)
        _enviar(h, PAGINA.read_bytes(), TIPOS[".html"], credencial=True)
        return True
    if partes == ["api", "placa"]:
        return placa()
    if partes == ["api", "sons"]:
        return {**sons(), "seus": sons_seus()}
    if len(partes) == 4 and partes[:3] == ["api", "sons", "seus"]:
        a = som_seu(partes[3])
        _enviar(h, a.read_bytes(), TIPO_AUDIO.get(a.suffix.lower(), "application/octet-stream"))
        return True
    if len(partes) == 4 and partes[:2] == ["api", "sons"] and partes[3] == "previa.wav":
        _enviar(h, previa_som(partes[2]).read_bytes(), "audio/wav")
        return True
    if len(partes) == 3 and partes[:2] == ["api", "chat"]:
        return conversa(_pasta(h, partes[2]))
    if len(partes) == 3 and partes[:2] == ["api", "chat-area"]:
        return conversa_area(partes[2])
    if partes == ["api", "suporte", "relatorio"]:
        from .. import suporte
        return {"texto": suporte.relatorio()}
    if partes == ["api", "preferencias"]:
        from .. import preferencias
        return preferencias.listar()
    if partes == ["api", "procurar"]:
        return procurar(dados.get("q", ""))
    if partes == ["api", "fila-unica"]:
        return fila_unica()
    if partes == ["api", "camera"]:
        return camera()
    if len(partes) == 4 and partes[:2] == ["api", "projetos"] and partes[3] == "skills":
        from ..projeto import Projeto
        return skills_do_projeto(Projeto(_pasta(h, partes[2])).entrada)
    if len(partes) == 4 and partes[:2] == ["api", "projetos"] and partes[3] == "caprichos":  # escolha do capricho com o tempo (T031)
        from ..projeto import Projeto
        from ..tempo_estimado import por_capricho
        p = Projeto(_pasta(h, partes[2]))
        return {"atual": p.entrada.get("capricho") or "rapido", "opcoes": por_capricho(p)}
    if len(partes) == 4 and partes[:3] == ["api", "inteligencia", "versao"]:
        return versao_programa(partes[3])
    return None


def POST(partes, dados, h):
    if partes == ["api", "sons", "enviar"]:
        return enviar_som(dados)
    if len(partes) == 5 and partes[:3] == ["api", "sons", "seus"] and partes[4] == "usar":
        return usar_som(partes[3], _pasta(h, str(dados.get("projeto") or "")))
    if len(partes) == 3 and partes[:2] == ["api", "chat"]:
        from ..llm import ErroLLM
        try:
            return responder(_pasta(h, partes[2]), str(dados.get("texto") or ""), dados.get("anexo"))
        except ErroLLM as e:  # sem IA que responda: a tela mostra o motivo, nada é gravado como se tivesse respondido
            h._erro(str(e), 503)
            return True
    if len(partes) == 3 and partes[:2] == ["api", "chat-area"]:
        from ..llm import ErroLLM
        try:
            return responder_area(partes[2], str(dados.get("texto") or ""), dados.get("anexo"))
        except ErroLLM as e:
            h._erro(str(e), 503)
            return True
    if partes == ["api", "preferencias", "remover"]:
        from .. import preferencias
        return preferencias.remover(str(dados.get("id") or ""))
    if partes == ["api", "preferencias"]:
        from .. import preferencias
        from ..llm import ErroLLM
        from ..projeto import Projeto
        try:
            return preferencias.aprender(str(dados.get("texto") or ""),
                                         Projeto(_pasta(h, str(dados["projeto"]))) if dados.get("projeto") else None,
                                         int(dados["cena"]) if dados.get("cena") not in (None, "") else None)
        except ErroLLM as e:  # sem IA que responda: a tela mostra o motivo, nada é gravado
            h._erro(str(e), 503)
            return True
    if len(partes) == 4 and partes[:2] == ["api", "chat"] and partes[3] == "anotar":
        return anotar(_pasta(h, partes[2]), str(dados.get("texto") or ""), str(dados.get("quem") or "voce"))
    return None
