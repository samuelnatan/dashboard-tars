# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Motor HTML genérico: Chrome sem janela desenha as cenas dos pacotes de motion (motor_morph/nucleo/motion/pacotes.py), o ffmpeg codifica em AMF.

`dirigir` pede à IA o elemento e os textos de cada entrada de motion; `renderizar` chama motor_html/render.mjs.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path

from ..config import cfg
from ..util import PROGRAMA, RAIZ, RUNTIME, codificador, exe_valido, ffmpeg_exe, gravar_json, ler_json, log


def _valor(campos: dict, caminho: str):
    v = campos
    for parte in re.findall(r"[^.\[\]]+", caminho):
        v = v[int(parte)] if isinstance(v, list) and parte.isdigit() and int(parte) < len(v) else (v.get(parte) if isinstance(v, dict) else None)
        if v is None:
            return None
    return v


def slots(ficha: dict, campos: dict) -> list[dict]:
    """Texto de cada nó do HTML: campo inteiro, ou a fatia dele quando o modelo divide o campo em linhas (parte k de n)."""
    out, partes = [], {}
    for s in ficha["slots"]:
        v = _valor(campos, s["campo_path"])
        if isinstance(v, (int, float)):
            v = str(v)
        if not isinstance(v, str):
            continue
        if (s.get("total_partes") or 1) > 1:
            partes.setdefault(s["campo_path"], []).append((s, v))
        else:
            out.append({"seletor": s["seletor"], "texto": v.strip(), "data_t": "t" in (s.get("data") or {})})
    for lista in partes.values():  # divide as palavras na proporção do tamanho original de cada linha
        palavras, pesos = lista[0][1].split(), [max(1, len(s.get("texto_original") or "")) for s, _ in lista]
        ini = 0
        for k, (s, _) in enumerate(lista):
            fim = len(palavras) if k == len(lista) - 1 else ini + round(len(palavras) * pesos[k] / sum(pesos))
            out.append({"seletor": s["seletor"], "texto": " ".join(palavras[ini:fim]), "data_t": False})
            ini = fim
    return out


def _tamanhos(exemplo: dict) -> str:
    """Letras de cada campo de texto do exemplo (por linha, quando há '/'): o desenho da cena foi calculado para elas."""
    out = []
    for k, v in exemplo.items():
        if isinstance(v, str) and v.strip():
            out.append(f"{k} " + " / ".join(str(round(len(re.sub(r'\s', '', seg)) * 1.15)) for seg in v.split("/")) + " letras")
    return "; ".join(out) or "como o exemplo"


def _schema_diretor(nomes: list[str]) -> dict:
    return {"type": "object", "required": ["itens"], "properties": {"itens": {"type": "array", "items": {
        "type": "object", "required": ["id", "elemento", "campos"],
        "properties": {"id": {"type": "integer"}, "elemento": {"type": "string", "enum": nomes},
                       "campos": {"type": "object", "description": "os campos do elemento escolhido, com os nomes exatos dele"}}}}}}


def dirigir(estilo_id: str, itens: list[dict], projeto=None) -> dict:
    """Uma chamada para a produção inteira: para cada entrada de motion (fala + cena inteira ou sobre a filmagem),
    escolhe o elemento pelo 'quando usar' e escreve os campos dentro dos limites. Devolve {id: {ficha, campos}}."""
    from ..llm import perguntar
    from . import pacotes
    opcoes = pacotes.menu(estilo_id) if pacotes.existe(estilo_id) else []
    if not opcoes or not itens:
        return {}
    # as cenas que cada entrada pode usar: as que declaram o tipo de motion dela e servem à tela (pacotes.servem). A ficha
    # (campos, exemplo, tamanho) só das cenas que alguma entrada pode usar: o detalhe sai por id, não o catálogo inteiro
    pode = {i["id"]: [c["nome"] for c in pacotes.servem(estilo_id, (i.get("motion") or {}).get("modelo"), i["inteira"])] for i in itens}
    itens = [i for i in itens if pode[i["id"]]]  # sem cena que sirva não há o que escolher: fica com o desenho nativo
    usadas = {n for nomes in pode.values() for n in nomes}
    opcoes = [f for f in opcoes if f["nome"] in usadas]
    if not itens:
        return {}
    por_nome = {f["nome"]: f for f in opcoes}
    cardapio = "\n".join(f"- {f['nome']} ({'cobre a tela inteira' if f['cobre'] else 'entra por cima da filmagem'}, ~{f['dur_s']} s)\n"
                         f"  quando: {f['quando']}\n  campos: {f['props']}\n  exemplo: {json.dumps(f.get('exemplo') or {}, ensure_ascii=False)}"
                         f"\n  tamanho máximo: {_tamanhos(f.get('exemplo') or {})}" for f in opcoes)
    pedidos = "\n".join(f"{i['id']}. [{'tela inteira' if i['inteira'] else 'sobre a filmagem'}, {i['dur']:.1f} s] fala: \"{i['fala']}\""
                        + (f" | dado já decidido: {json.dumps(i['motion'], ensure_ascii=False)}" if i.get("motion") else "")
                        + f" | elementos: {', '.join(pode[i['id']])}" for i in itens)
    r = perguntar(
        f"Elementos de motion disponíveis neste estilo:\n{cardapio}\n\nEntradas de motion do vídeo (no idioma da fala):\n{pedidos}\n\n"
        "Para cada entrada, escolha UM dos elementos listados na própria entrada (outro nome é recusado), o que tem o 'quando' "
        "mais próximo da fala; evite repetir o mesmo elemento seguido. Preencha os campos dele com texto "
        "tirado da fala, respeitando os limites de palavras/letras e o formato pedido (CAIXA ALTA, barra '/' de quebra de linha). "
        "O desenho de cada elemento foi calculado para o exemplo: cada campo deve ter tamanho parecido com o do exemplo, nunca maior "
        "(mesmo número de linhas, palavras de tamanho semelhante). "
        "Não invente fatos que a fala não diz. Campos opcionais sem conteúdo ficam fora.",
        _schema_diretor(list(por_nome)), sistema="Você é o diretor de motion graphics de um estúdio de vídeo. Responda só com o JSON pedido.",
        projeto=projeto, etapa="direcao.motion_html")
    out, recusados = {}, []
    for x in r.get("itens", []):
        if x.get("id") not in pode:
            continue
        f = por_nome.get(x.get("elemento")) if x.get("elemento") in pode[x["id"]] else None
        if f and isinstance(x.get("campos"), dict):
            out[x["id"]] = {"ficha": f, "campos": x["campos"]}
        elif not f:  # id que não existe, ou que não serve à entrada: recusado; a escolha fica com a regra, nunca com um palpite
            recusados.append(str(x.get("elemento")))
    if projeto is not None and out:  # regra de 15/11: os campos escritos aqui (depois da direção) passam pela mesma trava
        from ..idioma_tela import conferir
        conferir(projeto, [{"motion": v["campos"]} for v in out.values()], [], todos=True)
    if recusados and projeto is not None:
        projeto.aviso("MOTION_ID_RECUSADO", f"o diretor de motion escolheu {len(recusados)} elemento(s) que não existem ou não servem "
                      f"à entrada ({', '.join(sorted(set(recusados))[:6])}); nessas entradas ficou o elemento da regra do estilo")
    return out


def chrome() -> str:
    """Chrome sem janela do Playwright: o do config, o que o instalador da Beta põe em runtime/ms-playwright ou o do
    usuário (%LOCALAPPDATA%/ms-playwright), a versão mais nova que existir. A cópia de dentro do MOTOR MORPH ganha sempre
    (17/11, MOTOR MORPH autocontido: a pasta do usuário pode ser apagada)."""
    achados = []
    for base in (RUNTIME / "ms-playwright", Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright"):
        achados = sorted(base.glob("chromium_headless_shell-*/chrome-headless-shell-win64/chrome-headless-shell.exe"),
                         key=lambda x: int("0" + "".join(filter(str.isdigit, x.parts[-3]))))  # número da versão
        if achados:
            break
    c = cfg().get("chrome_headless") or (str(achados[-1]) if achados else "")
    if not c or not Path(c).exists():
        raise RuntimeError("Chrome sem janela não encontrado (configure 'chrome_headless' em config.json).")
    return c


def node() -> str:
    for n in (cfg().get("node_exe"), str(RUNTIME / "node" / "node.exe"), r"C:\Program Files\nodejs\node.exe"):
        if exe_valido(n):  # beta F02: nunca um node.exe quebrado
            return n
    raise RuntimeError("Node não encontrado para o motor HTML.")


def idioma_do_trabalho(trabalho: Path) -> str:
    """Idioma do roteiro do projeto dono do trabalho (ele fica em <projeto>/render/html/): pt, es, en, pl, ja ou "xx" (outro)."""
    from ..idioma_tela import do_caminho  # 15/11: polonês e japonês caíam em "pt" e as cenas ficavam em português
    return do_caminho(Path(trabalho).parent)


def rotulos(idioma: str) -> dict:
    """Textos fixos das cenas (escritos em português dentro do HTML) no idioma do vídeo; português não troca nada.
    13/11: o motion de lista mostrou "NESTA EDIÇÃO" num vídeo em espanhol. Quem troca é motor_html/rotulos.mjs."""
    if idioma == "pt":
        return {}
    todos = ler_json(RAIZ / "motion_pacotes" / "_comum" / "rotulos.json", {}) or {}
    tem = {i for v in todos.values() if isinstance(v, dict) for i in v}
    idioma = idioma if idioma in tem else "en"  # idioma sem tradução das cenas: inglês, nunca o português
    return {k: v[idioma] for k, v in todos.items() if isinstance(v, dict) and v.get(idioma) and v[idioma] != k}


FILAS_HTML = 2  # gravações ao mesmo tempo (o render.mjs já limita as vagas da máquina)
_COR = re.compile(r"\x1b\[[0-9;]*m")


def _falha(saida: str) -> str:
    """O que o Node disse, legível: sem códigos de cor, e o pacote que falta dito com o conserto (02/12: a mensagem guardava
    só o fim da pilha, "1:9) at packageResolve...", e cortava a linha que dizia qual pacote faltava)."""
    t = _COR.sub("", saida or "")
    falta = re.search(r"Cannot find (?:package|module) '([^']+)'", t)
    if falta:
        return (f"o motor de motion não está instalado por inteiro: falta o pacote {falta.group(1)} em motor_html/node_modules. "
                "Rode o instalador de novo (INSTALAR_MOTOR_MORPH.bat); ele instala o motor e confere no fim")
    erro = next((l.strip() for l in t.splitlines() if re.match(r"\s*\w*Error\b", l)), "")
    return (erro + " … " if erro else "") + t.strip()[-600:]


def renderizar(cenas: list[dict], trabalho: Path, filas: int = FILAS_HTML, problemas: dict | None = None,
               falhas: dict | None = None) -> list[str]:
    """cenas: [{html, quadros, destino, textos, alpha}] → MP4 AMF (ou pasta de PNG com transparência).
    Divide as cenas em `filas` gravações paralelas com quase o mesmo número de quadros (o Chrome desenha no processador).
    `falhas` ({destino: erro}): a cena que falhou sozinha volta para quem chama pôr a reserva, em vez de derrubar todas."""
    from concurrent.futures import ThreadPoolExecutor
    grupos = [[] for _ in range(max(1, min(filas, len(cenas))))]
    for c in sorted(cenas, key=lambda c: -c["quadros"]):
        min(grupos, key=lambda g: sum(x["quadros"] for x in g)).append(c)
    trabs = [trabalho if k == 0 else trabalho.with_name(f"{trabalho.stem}_{k}{trabalho.suffix}") for k in range(len(grupos))]
    rot = rotulos(idioma_do_trabalho(trabalho))
    for t, g in zip(trabs, grupos):
        gravar_json(t, {"chrome": chrome(), "ffmpeg": ffmpeg_exe(), "codificador": codificador(), "fps": 30, "cenas": g,
                        **({"rotulos": rot} if rot else {})})
    log(f"  motor HTML: {len(cenas)} cena(s) reais em {len(grupos)} fila(s) (Chrome desenha, AMF codifica)")

    def gravar(t):  # uma linha por cena pronta: 30 min sem nenhuma, o Chrome ou o codificador pendurou (revisão de 11/12)
        from ..util import rodar_com_prazo
        try:
            return rodar_com_prazo([node(), str(PROGRAMA / "motor_html" / "render.mjs"), str(t)], text=True, encoding="utf-8",
                                   errors="replace", timeout=3 * 3600, silencio=30 * 60, rotulo="motor HTML")
        except subprocess.TimeoutExpired as e:
            return subprocess.CompletedProcess(e.cmd, -1, "", f"o motor HTML não respondeu ({e.timeout / 60:.0f} min) e foi encerrado")
    from ..util import TravaGPU  # Chrome com WebGL + codificador AMF: uma tarefa pesada por vez na placa (auditoria 14/11)
    with TravaGPU(f"motor HTML: {len(cenas)} cena(s)"), ThreadPoolExecutor(len(trabs)) as ex:
        res = list(ex.map(gravar, trabs))
    erros = []
    for p in res:
        sozinhas = cenas_que_falharam(p.stdout) if falhas is not None and p.returncode == 3 else {}
        if sozinhas:  # o motor gravou as outras e disse quais falharam (código 3)
            falhas.update(sozinhas)
        elif p.returncode != 0:  # o Node, o Chrome ou o codificador nem abriu, ou o prazo estourou: falha geral
            erros.append(_falha(p.stderr or p.stdout))
    if erros:
        raise RuntimeError("motor HTML falhou: " + " | ".join(dict.fromkeys(erros)))
    if problemas is not None:  # cenas gravadas com "conferir": o que a conferência do texto achou, por destino
        problemas.update(problemas_de_texto([p.stdout for p in res]))
    return motivos_lento([p.stdout for p in res])


def cenas_que_falharam(saida: str) -> dict[str, str]:
    """{destino: erro} das linhas {"falhou": destino, "erro"} do motor (render.mjs)."""
    out = {}
    for linha in (l for l in (saida or "").splitlines() if l.startswith('{"falhou"')):
        try:
            d = json.loads(linha)
        except ValueError:
            continue
        out[d["falhou"]] = str(d.get("erro") or "sem detalhe")
    return out


def problemas_de_texto(saidas: list[str]) -> dict[str, list[str]]:
    """{destino: problemas} das cenas gravadas com "conferir": texto fora da tela, cortado pela janela, palavra partida."""
    out = {}
    for linha in (l for s in saidas for l in (s or "").splitlines() if l.startswith("{")):
        try:
            d = json.loads(linha)
        except ValueError:
            continue
        if d.get("ok") and d.get("fora_da_tela"):
            out[d["ok"]] = d["fora_da_tela"]
    return out


def motivos_lento(saidas: list[str]) -> list[str]:
    """Por que cenas foram gravadas no modo lento (foto por quadro), sem repetir: vai para o log e para os avisos (C03)."""
    contagem: dict[str, int] = {}
    for linha in (l for s in saidas for l in (s or "").splitlines() if l.startswith("{")):
        try:
            m = json.loads(linha).get("motivo_lento")
        except ValueError:
            continue
        if m:
            contagem[m] = contagem.get(m, 0) + 1
    out = [f"{n} cena(s) no modo lento: {m}" for m, n in contagem.items()]
    for m in out:
        log(f"  motor HTML: {m}")
    return out
