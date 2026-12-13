# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Rotas da linha do tempo interativa (motor_morph/nucleo/producao/linha.py). A tela e a IA (mcp.py) usam as mesmas:

- GET  /api/linha/<projeto>                      documento, apelidos, transcrição, legenda, desfazer, proposta, versões
- GET  /api/linha/<projeto>/roteiro              a linha do tempo como texto numerado (roteiro montado)
- GET  /api/linha/<projeto>/onda                 forma de onda da narração (calculada na placa uma vez; placa ocupada = sem onda)
- POST /api/linha/<projeto>/op                   {op, args, origem: "mao" | "ia"}: mover, aparar, dividir, apagar, duplicar,
                                                  editar, trilha, cortar_trecho, palavras, pausas, roteiro
                                                  (IA no Passo a passo vira proposta; no 100% automático aplica direto)
- POST /api/linha/<projeto>/desfazer · /refazer
- POST /api/linha/<projeto>/proposta             {aprovar: bool, itens?: [índices]}
- POST /api/linha/<projeto>/versoes              {nome}: salvar versão · /versoes/<id>/restaurar · /versoes/<id>/apagar
- POST /api/linha/<projeto>/recomecar            joga a edição fora e refaz da produção (desfazível)
- POST /api/linha/<projeto>/achar                {texto}: onde a frase é falada (quadros)
- POST /api/linha/<projeto>/previa               {quadro}: prévia fiel de 10 s em volta da agulha, gravada na placa (ou pendência)
- POST /api/linha/<projeto>/quadros              {tempos_s?: [...]}: folha de até 8 quadros gravada na placa (ou pendência)
- POST /api/linha/<projeto>/peca               {acao: "regerar_midia", cena} | {acao: "motion", i, modelo? | sortear? | remover?}:
                                                  muda só aquela peça e regrava por partes (só a cena muda; o resto é reaproveitado)
- POST /api/linha/<projeto>/gravar               "Montar de novo" a partir da linha do tempo (motor do MOTOR MORPH, AMF)
- POST /api/linha/<projeto>/pedido-cena          {cena, pedido}: a IA propõe o material novo da cena (não grava nada)
                                                  {cena, aplicar: proposta}: grava a proposta e refaz só esta cena
"""
from __future__ import annotations

from ...nucleo.producao import linha, linha_pecas
from ...nucleo.projeto import Projeto
from ...nucleo.util import ler_json

SISTEMA_CENA = ("Você é a Motor MORPH, a diretora do estúdio de vídeo MOTOR MORPH. O criador quer mudar UMA cena do vídeo e escreveu o que quer. "
                "Refaça só o material dessa cena: 'tipo' (estoque = vídeo ou foto de banco, ia = imagem gerada, motion = animação com "
                "texto), 'busca' (até 3 termos curtos em inglês para os bancos de vídeo e foto), 'descricao' (o que aparece na tela, em "
                "português), 'prompt_ia' (em inglês, só para imagem gerada) e 'motion_texto' (até 6 palavras, só para motion). A fala "
                "da cena não muda. Em 'resposta', diga em 1 ou 2 frases o que vai mudar. Nada roda sem o clique dele.")
ESQUEMA_CENA = {"type": "object", "required": ["resposta", "tipo", "busca", "descricao"],
                "properties": {"resposta": {"type": "string"}, "tipo": {"enum": ["estoque", "ia", "motion"]},
                               "busca": {"type": "array", "items": {"type": "string"}}, "descricao": {"type": "string"},
                               "prompt_ia": {"type": "string"}, "motion_texto": {"type": "string"}}}
CAMPOS_CENA = ("tipo", "busca", "descricao", "prompt_ia", "motion_texto")


def _cena(pasta, n: int) -> dict:
    from ...nucleo.producao.blocos import alvo
    pasta_b, nb = alvo(pasta, n)
    c = next((x for x in ler_json(pasta_b / "direcao" / "cenas.json", []) or [] if x.get("n") == nb), None)
    if not c:
        raise ValueError("Cena não encontrada (a direção ainda não foi feita?).")
    if c.get("tipo") == "preto":
        raise ValueError("A tela preta do fim não troca de material.")
    return c


def limpar_proposta(r: dict, tipo_atual: str | None = None) -> dict:
    """Só os campos que salvar_cena aceita, nos mesmos limites; o resto é descartado. Tipo inválido = fica o da cena."""
    tipo = r.get("tipo") if r.get("tipo") in ("estoque", "ia", "motion") else tipo_atual
    busca = r.get("busca") if isinstance(r.get("busca"), list) else str(r.get("busca") or "").split(",")
    return {"tipo": tipo, "busca": [str(s).strip()[:80] for s in busca if str(s).strip()][:3],
            "descricao": str(r.get("descricao") or "").strip()[:400], "prompt_ia": str(r.get("prompt_ia") or "").strip()[:600],
            "motion_texto": str(r.get("motion_texto") or "").strip()[:120]}


def pedido_cena(pasta, n: int, pedido: str) -> dict:
    from ...nucleo import llm
    pedido = (pedido or "").strip()[:1000]
    if not pedido:
        raise ValueError("Escreva o que você quer nesta cena.")
    c = _cena(pasta, n)
    titulo = (ler_json(pasta / "projeto.json", {}) or {}).get("entrada", {}).get("titulo") or ""
    atual = {k: c.get(k) for k in ("tipo", "busca", "descricao", "prompt_ia")}
    prompt = (f"VÍDEO: {titulo}\nCENA {n + 1} ({c.get('funcao') or 'sem função'}), fala narrada: {c.get('fala', '')}\n"
              f"MATERIAL DE AGORA: {atual}" + (f" | motion: {(c.get('motion') or {}).get('texto')}" if c.get("motion") else "")
              + f"\n\nO QUE O CRIADOR QUER NESTA CENA\n{pedido}")
    r = llm.perguntar(prompt, ESQUEMA_CENA, sistema=SISTEMA_CENA, etapa="diretor", tentativas=1, timeout=240)
    return {"cena": n, "resposta": str(r.get("resposta") or "").strip()[:600], "proposta": limpar_proposta(r, c.get("tipo")),
            "atual": atual, "ia": llm.nome_ia(llm.modelo_da_area("diretor"))}


def aplicar_cena(pasta, n: int, proposta: dict) -> dict:
    from ...nucleo.producao.edicao import salvar_cena
    from ...nucleo.servidor.web import _iniciar
    c = _cena(pasta, n)
    d = {k: v for k, v in limpar_proposta(dict(proposta or {}), c.get("tipo")).items() if k in CAMPOS_CENA and v}  # campo vazio fica como estava
    if not d.get("busca") and not d.get("descricao"):
        raise ValueError("A proposta veio vazia: peça de novo.")
    salvar_cena(pasta, n, d)  # a assinatura da cena muda: a mídia refaz só ela
    _iniciar(pasta.name, "--ate", "montagem")
    return {"ok": True, "gravando": True, "feito": f"cena {n + 1}: material novo, refazendo só ela"}


def GET(partes, dados, h):
    if len(partes) < 3 or partes[:2] != ["api", "linha"]:
        return None
    p = Projeto(h._projeto(partes[2]))
    if len(partes) == 3:
        return {**linha.estado(p), "pecas": linha_pecas.pecas(p)}
    if len(partes) == 4 and partes[3] == "miniaturas":  # tela da produção: tipo e miniaturas de cada cena (sem montar o documento)
        return {"cenas": linha_pecas.pecas(p)["midias"]}
    if len(partes) == 4 and partes[3] == "roteiro":
        return {"texto": linha.roteiro_montado(linha.ler(p)[0])}
    if len(partes) == 4 and partes[3] == "onda":
        return linha.onda(p)
    return None


def POST(partes, dados, h):
    if len(partes) < 4 or partes[:2] != ["api", "linha"]:
        return None
    pasta = h._projeto(partes[2])
    p, acao = Projeto(pasta), partes[3]
    if p.entrada.get("animado"):  # nada aqui chega ao vídeo: ele é gravado das cenas em código
        raise ValueError("O vídeo 100% animado não tem linha do tempo.")
    if acao == "op" and len(partes) == 4:
        return linha.aplicar(p, str(dados.get("op")), dict(dados.get("args") or {}), origem="ia" if dados.get("origem") == "ia" else "mao")
    if acao in ("desfazer", "refazer") and len(partes) == 4:
        return linha.desfazer(p, refazer=acao == "refazer")
    if acao == "proposta" and len(partes) == 4:
        itens = dados.get("itens")
        return linha.decidir_proposta(p, bool(dados.get("aprovar")), [int(i) for i in itens] if isinstance(itens, list) else None)
    if acao == "versoes":
        if len(partes) == 4:
            return {"ok": True, **(linha.salvar_versao(p, str(dados.get("nome") or ""), manual=True) or {})}
        if len(partes) == 6 and partes[5] == "restaurar":
            return linha.restaurar_versao(p, partes[4])
        if len(partes) == 6 and partes[5] == "apagar":
            return linha.apagar_versao(p, partes[4])
    if acao == "recomecar" and len(partes) == 4:
        return linha.recomecar(p)
    if acao == "achar" and len(partes) == 4:
        return {"achados": linha.achar_frase(linha.ler(p)[0], str(dados.get("texto") or ""))}
    if acao == "quadros" and len(partes) == 4:
        return linha.ver_quadros(p, dados.get("tempos_s"))
    if acao == "previa" and len(partes) == 4:
        return linha.previa_trecho(p, int(dados.get("quadro") or 0))
    if acao == "peca" and len(partes) == 4:
        from ...nucleo.servidor.web import _iniciar, _pid_vivo
        if _pid_vivo(pasta):
            raise ValueError("A produção está rodando: troque a peça quando ela terminar.")
        if dados.get("acao") == "regerar_midia":
            feito = linha_pecas.regerar_midia(pasta, int(dados.get("cena")))
        elif dados.get("acao") == "motion":
            feito = linha_pecas.trocar_motion(pasta, int(dados.get("i")), dados.get("modelo"), bool(dados.get("sortear")), bool(dados.get("remover")))
        else:
            raise ValueError("Peça: use regerar_midia ou motion.")
        if dados.get("regravar", True):
            _iniciar(pasta.name, "--ate", "montagem")
        return {"ok": True, "feito": feito, "gravando": bool(dados.get("regravar", True))}
    if acao == "pedido-cena" and len(partes) == 4:
        from ...nucleo.servidor.web import _pid_vivo
        n = int(dados.get("cena", -1))
        if "aplicar" not in dados:
            return pedido_cena(pasta, n, str(dados.get("pedido") or ""))
        if _pid_vivo(pasta):
            raise ValueError("A produção está rodando: troque a cena quando ela terminar.")
        return aplicar_cena(pasta, n, dados.get("aplicar"))
    if acao == "gravar" and len(partes) == 4:
        from ...nucleo.servidor.web import _pid_vivo
        if _pid_vivo(pasta):
            raise ValueError("A produção está rodando: grave depois que ela terminar.")
        if not (pasta / linha.ARQ).exists() or not linha.ler(p)[0].get("editavel"):
            raise ValueError("Monte o vídeo uma vez antes (a linha do tempo nasce da primeira montagem).")
        from ...nucleo.servidor.web import _iniciar
        _iniciar(pasta.name, "--forcar", "montagem")
        return {"ok": True, "gravando": True}
    return None
