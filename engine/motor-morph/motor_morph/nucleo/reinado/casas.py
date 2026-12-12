# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""As nove casas de cada rua do Reinado e os textos fixos: tabelas puras, sem leitura de disco.

Tudo que o dono lê vem daqui (ninguém inventa frase em outro arquivo). Etapa que não está em ETAPA_CASA não tem casa:
o vídeo dela aparece na "praça" da rua (`casa_da_etapa` devolve None). Os endereços são abas do estúdio (`/p/<id>/<aba>`);
o que cada aba mostra não foi conferido: onde a aba não servir, a casa abre `/p/<id>/producao`.
"""
from __future__ import annotations

ESTADOS = ("parada", "trabalhando", "esperando", "concluida", "erro", "pendencia")
PRIORIDADE = ("erro", "esperando", "trabalhando", "pendencia", "concluida", "parada")  # a casa da rua mostra o maior

# chave -> (moradora, folha (None = "em obras", caso futuro: hoje as nove têm), etapa_nome, etapas, aba, frases de trabalhando / esperando / concluida)
_TABELA = {
    "escriba": ("Escriba", "escriba", "Roteiro", ("roteiro", "mapa_obra"), "roteiro",
                "Escrevendo o roteiro", "Esperando você aprovar o roteiro", "Roteiro pronto"),
    "barda": ("Barda", "barda", "Voz e tempos", ("voz", "tempos"), "voz",
              "Narrando e medindo os tempos", "Esperando você", "Voz e tempos prontos"),
    "professora": ("Professora", "professora", "Direção das cenas", ("direcao", "cenas_claude"), "direcao",
                   "Dirigindo as cenas", "Esperando você", "Cenas dirigidas"),
    "pintora": ("Pintora", "pintora", "Mídias", ("midia",), "material",
                "Reunindo e criando as mídias", "Esperando você", "Mídias prontas"),
    "copista": ("Copista", "copista", "Legenda", ("legenda",), "audio",
                "Montando a legenda", "Esperando você", "Legenda pronta"),
    "ferreiro": ("Ferreiro", "ferreiro", "Montar as cenas", ("render_cenas",), "producao",
                 "Montando as cenas", "Esperando você", "Cenas montadas"),
    "cozinha": ("Cozinheira", "cozinheira", "Montagem", ("montagem",), "producao",
                "Montando o vídeo", "Esperando você", "Vídeo montado"),
    "cartazista": ("Cartazista", "cartazista", "Miniatura", ("miniatura",), "entrega",
                   "Fazendo a miniatura", "Esperando você", "Miniatura pronta"),
    "guarda": ("Guarda", "guarda", "Revisor", (), "producao",  # sem etapa: o estado dela é inferido (estado.py)
               "Conferindo o trabalho", "Esperando você decidir ou conferir", "Revisão aprovada"),
}

CASAS = {c: {"nome": c.capitalize(), "moradora": t[0], "folha": t[1], "etapa_nome": t[2], "etapas": t[3]} for c, t in _TABELA.items()}
ENDERECOS = {c: "/p/<id>/" + t[4] for c, t in _TABELA.items()}
TEXTOS = {c: {"parada": "Parada", "trabalhando": t[5], "esperando": t[6], "concluida": t[7],
              "erro": "Algo deu errado aqui", "pendencia": "Há uma pendência aqui"} for c, t in _TABELA.items()}
ETAPA_CASA = {etapa: c for c, d in CASAS.items() for etapa in d["etapas"]}

# aviso -> casa, pelo CÓDIGO (a `etapa` gravada engana em vídeo de blocos). "*" no fim = qualquer código que comece assim.
CODIGO_CASA = {
    "escriba": ("ROTEIRO_*", "CANAL_REPETIDO", "IA_COTA", "DIRETOR_*", "VOZ_PASSE_RECUSADO"),
    "barda": ("VOZ_OUVIR", "TEMPOS_FRACOS", "VOZLAB_*"),
    "professora": ("MOTION_*", "RITMO", "TEXTO_TELA_IDIOMA", "CLAUDE_MOTOR_MORPH_FALHOU", "PADRAO_FALHOU"),
    "pintora": ("RESERVA_MIDIA*", "SEM_MATERIAL_REAL", "LUGAR_SEM_MATERIAL", "IMAGEM_*", "IA_REPROVADA", "BANCO_*", "JUIZ_INDISPONIVEL",
                "DOWNLOAD_FALHOU", "YOUTUBE_FORA", "GERADOR_PULADO", "ACERVO_INCOMPLETO", "MISTURA_FORA_DA_META", "FAIXA_MOTION",
                "MIDIA_GENERICA", "TEXTO_SEGUIDO"),
    "copista": ("LEGENDA_*", "DESTAQUE_SEM_ALINHAMENTO"),
    "ferreiro": ("MOTOR_HTML_LENTO", "CABECAS_INDISPONIVEL"),
    "cozinha": ("CREDITO_INCOMPLETO",),
    "cartazista": ("MINIATURA_*", "DESCRICAO_LINK_*"),
    "guarda": ("REVISOR_VISUAL_*", "REVISAO_DO_FIM", "AVALIADOR", "ENTREGA_PENDENTE"),
}

# avisos que pedem um olhar humano (cópia da lista de motor_morph/__main__.py, que é de outro dono: não se importa de lá)
CODIGOS_PENDENCIA = frozenset({"ROTEIRO_PENDENCIA", "IA_REPROVADA", "TEMPOS_FRACOS", "VOZLAB_DESLIGADO", "VOZLAB_SEM_PERFIL",
                               "JUIZ_INDISPONIVEL", "BANCO_INDISPONIVEL", "REVISOR_VISUAL_FALHOU", "REVISOR_VISUAL_PENDENTE",
                               "REVISOR_VISUAL_SEM_RESPOSTA", "VOZ_OUVIR"})

# tipo do chamado -> (rotulo, endereço: "casa" = aba da casa; senão o caminho de tela pronto, com <id> = id do vídeo)
ROTULOS_CHAMADO = {
    "aprovar_roteiro": ("Roteiro esperando sua aprovação", "casa"),
    "decidir_bloco": ("Bloco esperando sua decisão", "casa"),
    "conferir_antes_de_montar": ("Conferir antes de montar", "casa"),
    "etapa_com_erro": ("Etapa com erro", "casa"),
    "morreu_no_meio": ("Produção parou no meio", "casa"),
    "pendencia_capa": ("Capa pendente", "/p/<id>/entrega"),
    "pendencia_aviso": ("Aviso para conferir", "casa"),
    "arquivo_estragado": ("Arquivo do vídeo estragado", "/p/<id>/producao"),
    "aceite_navegador": ("Navegador esperando seu aceite", "/navegador"),
    "login_vencido": ("Login de IA vencido", "/conexoes/cerebros"),  # o mesmo destino do aviso do rodapé (existe nas duas versões)
}


def casa_da_etapa(etapa: str) -> str | None:
    """A casa da etapa, ou None quando a etapa vai para a praça da rua."""
    return ETAPA_CASA.get(etapa)


def casa_do_codigo(codigo: str) -> str | None:
    """A casa de um aviso pelo código, ou None (fora da tabela)."""
    for casa, padroes in CODIGO_CASA.items():
        for p in padroes:
            if codigo == p or (p.endswith("*") and codigo.startswith(p[:-1])):
                return casa
    return None


def _com_bloco(caminho: str, bloco) -> str:
    """Só a tela de produção aceita um bloco (`?b=N`, de 1 em diante, o mesmo número do Reinado); as outras abas são do vídeo inteiro."""
    ok = isinstance(bloco, int) and not isinstance(bloco, bool) and bloco > 0 and caminho.endswith("/producao")
    return f"{caminho}?b={bloco}" if ok else caminho


def endereco(casa: str, video: str | None, bloco: int | None = None) -> str | None:
    """Caminho de tela da casa para o vídeo; sem vídeo ligado, None (a tela abre a ficha). Com o número do bloco em que a casa
    trabalha ou espera, a tela de produção já abre nesse bloco."""
    return _com_bloco(ENDERECOS[casa].replace("<id>", video), bloco) if video else None


def endereco_do_chamado(tipo: str, casa: str | None, video: str | None, bloco: int | None = None) -> str | None:
    destino = ROTULOS_CHAMADO[tipo][1]
    if destino == "casa":
        return endereco(casa or "guarda", video, bloco)
    if video:
        return destino.replace("<id>", video)
    return None if "<id>" in destino else destino


def ordem_das_etapas(entrada: dict) -> tuple[list[str], str | None]:
    """As etapas do vídeo, na ordem, e uma pendência (ou None). O tipo do vídeo é decidido só por `projeto.ordem_de`,
    que recebe a entrada inteira; se ele falhar, vale a ordem do vídeo longo e a pendência diz isso."""
    from .. import projeto
    try:
        return list(projeto.ordem_de(entrada)), None
    except Exception:  # noqa: BLE001  nunca derruba a leitura de um vídeo por causa da ordem
        return list(projeto.ORDEM), "Não consegui conferir as etapas de um vídeo; usei a ordem padrão."
