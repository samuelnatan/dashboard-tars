# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Preparo (sistema anti-burro, pacote 2): o que falta para produzir, em frases para leigo.

checar() só LÊ: o registro das chamadas (cadeia_validada.estado) e se os programas existem; nunca chama IA. Testar IA gasta
um pouquinho da cota dela, então só acontece no clique de quem usa (deixar_tudo_pronto, o teste das telas).
Nada é baixado nem instalado sem o clique: instalar_claude abre uma janela VISÍVEL; o GPT (Codex) é só um comando para copiar.
"""
from __future__ import annotations

import subprocess

from . import cadeia_validada
from .caminhos import DADOS, PROGRAMA

CLAUDE_URL = "https://claude.ai/install.ps1"
# o nome na tela de cada programa de IA; quem acha o programa é a tabela cadeia_validada.ACHAR (uma só, revisão de 11/12)
IAS = {"claude": "Claude", "codex": "GPT (Codex)", "antigravity": "Antigravity", "opencode": "OpenCode"}


def _instalada(m: str) -> bool:
    """Ausente ou "instalado com defeito": para a pessoa dá no mesmo, falta instalar (cadeia_validada.procurar não chama a IA)."""
    return cadeia_validada.procurar(m)


def ias_instaladas() -> list[dict]:
    out = []
    for prog, nome in IAS.items():  # o programa é também o modelo que o registro conhece
        inst = _instalada(prog)
        out.append({"programa": prog, "nome": nome, "instalada": inst, "estado": cadeia_validada.estado(prog) if inst else "ausente"})
    return out


FUNCOES_DO_VIDEO = {"escrita": "escrever o roteiro", "direcao": "dirigir o vídeo"}  # sem IA que responda nelas, nada sai


def _funcoes_sem_ia() -> list[str]:
    """Funções do vídeo longo em que nenhuma IA da ordem de hoje (a escolha da tela vale) respondeu neste PC. IA por chave
    (API) e a IA guia não têm programa para conferir aqui: escolhidas na tela, valem (a produção avisa se falharem)."""
    from . import llm

    def serve(m: str) -> bool:
        # registro antigo de uma IA que já foi desinstalada não conta; API e IA guia não têm programa para procurar aqui
        return llm.programa(m) not in cadeia_validada.ACHAR or (cadeia_validada.estado(m) == "ok" and _instalada(m))
    return [o_que for area, o_que in FUNCOES_DO_VIDEO.items() if not any(serve(m) for m in cadeia_validada.cadeia(area))]


def _fica_de_fora(ias: list[dict]) -> str:
    """Sem o Claude o vídeo longo sai, mas com menos: o que cada IA faz vem de llm.capacidades (em llm.perguntar: sem web a
    pesquisa responde só com o que o modelo sabe; sem abrir arquivos a conferência de quadros fica pendente; sem gravar arquivos
    ficam as cenas novas de motion e o vídeo 100% animado, desde 11/12 abertos a outras IAs). Vazio quando o Claude respondeu."""
    from . import llm
    ok = [i["programa"] for i in ias if i["estado"] == "ok"]
    if "claude" in ok:
        return ""
    cap = set().union(*(llm.capacidades(p) for p in ok))
    fora = ((["a pesquisa na internet (o roteiro usa só o que a IA já sabe)"] if "web" not in cap else [])
            + (["a conferência dos quadros do vídeo pela IA"] if "abrir_arquivos" not in cap else [])
            + (["as cenas novas de motion e o vídeo 100% animado (precisam de uma IA que grave arquivos: o Claude Code ou a "
                "IA ligada pelo plugue)"] if "escrever" not in cap else []))
    return "Sem o Claude o vídeo sai, mas fica de fora: " + "; ".join(fora) + "."


def item_ia(ias: list[dict]) -> dict:
    """Uma IA de texto basta, se a ordem de hoje usa ela no roteiro e na direção; senão o próximo passo, em ordem de esforço."""
    base = {"id": "ia", "titulo": "IA de texto (escreve o roteiro e dirige o vídeo)", "ias": ias, "passo": None, "fora": ""}
    sem = _funcoes_sem_ia()
    if not sem and not any(i["estado"] == "ok" for i in ias):  # só IA por chave ou a IA guia, escolhidas na tela
        return {**base, "estado": "ok", "msg": "A IA de texto escolhida na tela não é um programa deste PC: vale a escolha."}
    if any(i["estado"] == "ok" for i in ias):
        if sem:  # ex.: "Tudo no Claude" escolhido e só o GPT responde
            return {**base, "estado": "falta", "passo": "escolher",
                    "msg": f"Sua IA de texto respondeu, mas a escolha de hoje não usa ela para {' e '.join(sem)}. "
                           "Na tela IA de texto, escolha Automático (recomendado)."}
        return {**base, "estado": "ok", "fora": _fica_de_fora(ias),
                "msg": "Sua IA de texto está respondendo. Você só precisa de UMA."}
    instaladas = [i for i in ias if i["instalada"]]
    if not instaladas:
        from . import llm
        app = ("Achei só o app Claude (o de conversar): o MOTOR MORPH usa o Claude Code, outro programa da mesma conta. Clique em "
               "Resolver e depois em Instalar o Claude. ") if llm.claude_do_app() else ""
        return {**base, "estado": "falta", "passo": "instalar", "dica": app.strip(),
                "msg": app + "Nenhuma IA de texto instalada neste computador. Você só precisa de UMA, grátis: usa a sua assinatura, o MOTOR MORPH não cobra."}
    if any(i["estado"] == "nunca" for i in instaladas):
        return {**base, "estado": "falta", "passo": "testar",
                "msg": "Já existe uma IA de texto aqui, mas ela ainda não foi testada. O teste gasta um pouquinho da cota dela."}
    return {**base, "estado": "falta", "passo": "entrar",
            "msg": "A IA instalada não respondeu: provavelmente o login venceu. Entre na sua conta de novo."}


def _item_placa() -> dict:
    """Placa fora do mínimo (o instalador gravou placa_compativel=false): o estúdio abre, mas nenhum vídeo sai. Vem antes da IA."""
    from .requisitos import aviso_placa
    return {"id": "placa", "titulo": "Esta placa de vídeo não grava vídeo no MOTOR MORPH", "estado": "falta", "passo": "requisitos",
            "msg": aviso_placa(), "ias": [], "fora": ""}


def checar() -> dict:
    """{"pronto", "itens", "abrir_assistente"}. Sem chamar IA nenhuma. "pronto" só com a placa dentro do mínimo e a IA respondendo."""
    from .config import cfg
    from .pc_fraco import ligado
    from .requisitos import placa_ok
    item = item_ia(ias_instaladas())
    ia_ok = item["estado"] == "ok"
    placa = [] if placa_ok() or ligado() else [_item_placa()]  # modo PC fraco: grava devagar (o aviso fica no selo e na produção)
    return {"pronto": ia_ok and not placa, "itens": placa + [item], "comando_codex": comando_codex(),
            "abrir_assistente": not ia_ok and not cfg().get("assistente_ok")}


def comando_codex() -> str:
    """O npm que o MOTOR MORPH já traz (runtime\\node), sem instalar Node. O Node do instalador (zip oficial) não tem o npmrc que
    aponta o -g para %APPDATA%\\npm: sem o --prefix o Codex ia para dentro de runtime\\node (relato do Discord, 11/12)."""
    for base in (DADOS, PROGRAMA):
        npm = base / "runtime" / "node" / "npm.cmd"
        if npm.exists():
            return f'& "{npm}" install -g --prefix "$env:APPDATA\\npm" @openai/codex'
    return "npm install -g @openai/codex"


def instalar_claude() -> dict:
    """Abre uma janela visível do PowerShell com o instalador oficial. Só é chamada depois da confirmação na tela."""
    subprocess.Popen(["powershell.exe", "-NoExit", "-NoProfile", "-Command", f"irm {CLAUDE_URL} | iex"],
                     creationflags=getattr(subprocess, "CREATE_NEW_CONSOLE", 0))
    return {"ok": True, "msg": "Abri uma janela do PowerShell com o instalador oficial do Claude. Acompanhe por ela; "
                               "quando terminar, volte aqui e clique em Entrar na minha conta."}


def pegar_leve() -> dict:
    """O mesmo 'Pegar leve neste PC' da tela Ajustes; devolve o que mudou e como voltar atrás."""
    from . import perfil_maquina
    r = perfil_maquina.pegar_leve()  # direto no núcleo, com a data (antes simulava o pedido à rota da tela)
    mudou = r.get("mudou") or {}
    return {"mudou": [{"chave": k, "antes": a, "depois": d} for k, (a, d) in mudou.items()],
            "nao_editavel": list((r.get("nao_editavel") or {}).keys()),
            "desfazer": "Para voltar atrás, ponha cada ajuste de volta no valor 'antes' em Ajustes."}


def deixar_tudo_pronto() -> dict:
    """Pegar leve + teste das IAs (gasta um pouquinho da cota; a tela avisa antes). Só quem respondeu entra no registro."""
    from . import llm
    try:
        leve = pegar_leve()
    except Exception as e:  # noqa: BLE001  não medir o PC não impede de testar a IA
        leve = {"mudou": [], "nao_editavel": [], "erro": f"Não deu para ajustar este PC agora: {e}"}
    testes = llm.validar()  # cada resposta (ou recusa) é gravada por cadeia_validada.testado
    resumo = [f"{n}: {'respondeu' if t.get('ok') else 'não respondeu (' + str(t.get('msg'))[:90] + ')'}"
              for n, t in testes.items() if t.get("instalado") is not False and n != "ia_guia"]
    return {"pegar_leve": leve, "testes": testes, "resumo": resumo, **checar()}
