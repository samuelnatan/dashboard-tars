# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Projeto em disco com manifesto e etapas retomáveis.

Cada etapa grava seu artefato e registra no manifesto o hash da entrada que a
produziu. Ao rodar de novo, a etapa é pulada se o hash não mudou; se uma etapa
anterior mudou, todas as seguintes são refeitas.
"""
from __future__ import annotations

import json
import re
import time
import threading
import traceback
from pathlib import Path
from typing import Callable

from .opcionais import modulo
from .util import RAIZ, gravar_json, ler_json, log, sem_chaves, sha, slug, trava_arquivo

SEM_EFEITO = "capricho-rapido"  # = capricho.SEM_EFEITO (sem importar: capricho importa modo3, llm...)

_TRAVA = threading.RLock()  # as threads da mídia gravam avisos e custos ao mesmo tempo


def falha_da_ia(e: BaseException | None) -> str | None:
    """"cota", "ausente" ou "erro" quando a etapa parou por uma IA de texto (a tela abre a janela para trocar a IA, 11/12).
    A falha pode vir embrulhada por quem chamou a IA: olha também a causa. Quando a fila inteira de IAs falha, o
    llm.perguntar junta os motivos num ErroLLM comum ("Nenhuma IA de ... conseguiu responder"): aí vale o texto."""
    from .llm import ErroAusente, ErroCota, ErroLLM
    for _ in range(4):
        if isinstance(e, (ErroCota, ErroAusente)):
            return "cota" if isinstance(e, ErroCota) else "ausente"
        if isinstance(e, ErroLLM):
            t = str(e)
            return "cota" if "a cota de uso da IA acabou" in t else "ausente" if _AUSENTE.search(t) else "erro"
        if e is None:
            return None
        e = e.__cause__ or e.__context__
    return None


# o tipo que o llm.perguntar escreve em cada IA da lista do erro final ("Codex indisponível: ..."); palavra solta do
# programa ("timeout", "not found") não conta: erro comum com essas palavras viraria "faça login" na tela
_AUSENTE = re.compile(r" (?:indisponível|não respondeu no prazo): ")

# campos da entrada que cada etapa lê (as anteriores são herdadas pelo hash encadeado)
CAMPOS = {
    "roteiro": ("titulo", "modo", "texto", "estilo", "chars_alvo", "duracao_min", "pesquisa", "nicho", "publico", "idioma",
                "tom", "estrutura", "referencias", "cta", "instrucoes", "instrucao_modo", "skills",
                "skills_versao", "molde", "modelos", "guias", "loop_seg", "referencia_uso"),
    # voz_google: trocar a voz do Google refaz a narração (voz_eleven fica de fora: entrar agora renarraria, e cobraria, os projetos antigos)
    "voz": ("voz", "voz_perfil", "voz_cfg", "voz_google", "audio_importado", "cortar_silencios"),
    "tempos": ("alinhamento",),
    "direcao": ("mix_midia", "tem_estoque", "ritmo", "motion_direcao", "camera", "personagens", "busca", "direcao_ref", "busca_perfil"),
    # shortcut: trocar só a câmera ou os estilos não refaz as cenas desta etapa (caras); refazer pela etapa, quando quiser
    "cenas_claude": ("capricho",),
    "midia": ("estilo_arte", "busca_fontes", "formato", "youtube_modo"),
    "legenda": ("legenda", "legenda_cfg", "legenda_edicao"),
    "render_cenas": ("motion", "acabamento", "avatar", "edicao_intensidade"),
    "montagem": ("musica", "volume_musica_db", "musica_cfg", "acabamento", "efeitos"),
    "miniatura": ("miniatura", "miniatura_cfg", "estilo_arte", "texto_capa"),
}

# cenas_claude: etapa de uma função que não vem em toda versão (motor_morph/nucleo/opcionais.py); sem ela não faz nada
ORDEM = ["roteiro", "voz", "tempos", "direcao", "cenas_claude", "midia", "legenda", "render_cenas", "montagem", "miniatura"]
# etapa que lê só parte das anteriores: mexer nas outras não a refaz (a miniatura usa só o roteiro; antes um ajuste de
# legenda ou montagem refazia as 3 capas: Claude, gerador e GPU, de 2,5 a 9 min num vídeo de teste)
DEPENDE = {"miniatura": ("roteiro",)}


CHAVE_PRODUCAO = "chave_producao.json"  # {"automatico": bool}: fora do projeto.json porque a produção rodando regrava ele


# o que cada etapa deixa no disco: o que existia quando ela terminou é conferido na retomada; se sumiu, a etapa refaz
# (e as seguintes, pelo hash) em vez de ser pulada como pronta (auditoria 14/11)
ARTEFATOS = {"roteiro": ("roteiro.json",), "voz": ("audio/narracao.wav",), "tempos": ("tempos/tempos.json",),
             "legenda": ("legenda/legenda.srt", "legenda/legenda_gpu.json"), "midia": ("midia/midia.json",),
             "montagem": ("saida/video_final.mp4", "saida/short_personagem.mp4")}


def automatico(p) -> bool:
    """A chave "100% automático / Passo a passo" (telas de criar e de produção). Vale na próxima porta, mesmo com a
    produção rodando: a tela grava o arquivo à parte e as portas (roteiro, cada bloco, antes da montagem) leem na hora.
    Sem o arquivo: o que está na entrada (revisao "direto" = automático)."""
    d = ler_json(p.pasta / CHAVE_PRODUCAO, None)
    return bool(d.get("automatico")) if isinstance(d, dict) else p.entrada.get("revisao", "pendencias") == "direto"


def tem_chave(p) -> bool:
    return (p.pasta / CHAVE_PRODUCAO).is_file()


# análise de pintura com o quadro escolhido: o mapa da obra vem antes do roteiro (motor_morph/nucleo/producao/mapa_obra.py, 17/11)
ORDEM_OBRA = ["mapa_obra"] + ORDEM
CAMPOS["mapa_obra"] = ("obra",)
ARTEFATOS["mapa_obra"] = ("obra/mapa.json",)
CAMPOS["render_cenas"] = CAMPOS["render_cenas"] + ("figura_texto",)  # balão que desliza ou máquina de escrever

# vídeo 100% animado (09/12/2026): o motor de animação desenha o vídeo inteiro (motor_morph/nucleo/producao/animado.py);
# não tem busca de mídia, cenas nem montagem
ORDEM_ANIMADO = ["roteiro", "voz", "tempos", "animado"]
CAMPOS["animado"] = ("animado", "musica", "volume_musica_db", "musica_cfg")
ARTEFATOS["animado"] = ("saida/video_final.mp4",)


# etapas e campos das funções que não vêm em toda versão (motor_morph/nucleo/etapas_pagas.py); sem o arquivo, só o vídeo longo
_PAGAS = modulo("etapas_pagas")
for _etapa, _campos in (_PAGAS.CAMPOS if _PAGAS else {}).items():
    CAMPOS[_etapa] = CAMPOS.get(_etapa, ()) + _campos
TODAS = list(dict.fromkeys(ORDEM_OBRA + ORDEM_ANIMADO + (_PAGAS.TODAS if _PAGAS else [])))  # toda etapa que um projeto desta versão pode ter


def so_o_que_a_versao_faz(entrada: dict) -> None:
    """Recusa Short e cortes na versão que não os traz; vale ao criar, ao mudar a configuração e ao rodar.
    Sem o arquivo das etapas pagas a recusa não depende do beta_cortes.json (que a pessoa pode editar)."""
    from .config import cortes
    if (not _PAGAS or "shorts" in cortes().get("fora", ())) and (entrada.get("formato", "16:9") != "16:9" or entrada.get("modo") in ("cortes", "recorte")):
        raise ValueError("Esta versão faz só vídeo longo 16:9.")


def ordem_de(entrada: dict) -> list[str]:
    if entrada.get("animado") and entrada.get("formato", "16:9") == "16:9":
        return ORDEM_ANIMADO
    paga = _PAGAS.ordem_de(entrada) if _PAGAS else None
    return paga or (ORDEM_OBRA if entrada.get("obra") else ORDEM)


_FALTA = object()


def _trazer(base, disco: dict, meu: dict) -> None:
    """Põe em `meu`, sem trocar os objetos, o que OUTRA cópia gravou no disco desde `base` (o que esta cópia leu ou
    gravou por último). Onde as duas mexeram no mesmo valor, vale o meu; em listas (avisos, custos, histórico), somam."""
    base = base if isinstance(base, dict) else {}
    for k in list(disco.keys() | base.keys()):
        b, d, m = base.get(k, _FALTA), disco.get(k, _FALTA), meu.get(k, _FALTA)
        if b == d:
            continue
        if isinstance(d, dict) and isinstance(m, dict):
            _trazer(b, d, m)
        elif isinstance(d, list) and isinstance(m, list):
            b = b if isinstance(b, list) else []
            m[:] = [x for x in m if x in d or x not in b] + [x for x in d if x not in b and x not in m]
        elif m == b:
            if d is _FALTA:
                meu.pop(k, None)
            else:
                meu[k] = d


class Projeto:
    def __init__(self, pasta: Path):
        self.pasta = pasta
        self.arq = pasta / "projeto.json"
        self._local = threading.local()  # etapa da thread paralela (miniatura); a do caminho principal fica em _etapa
        self.m = ler_json(self.arq, {})
        self._base = json.dumps(self.m)  # o que esta cópia leu, para o salvar() saber o que os outros mudaram

    @classmethod
    def criar(cls, entrada: dict) -> "Projeto":
        so_o_que_a_versao_faz(entrada)
        nome = time.strftime("%Y%m%d-%H%M%S") + "-" + slug(entrada["titulo"])
        pasta = RAIZ / "projetos" / nome
        pasta.mkdir(parents=True)
        p = cls(pasta)
        # vídeo novo já nasce com as coreografias de imagem (11/11); os antigos ficam como foram gravados
        entrada["acabamento"] = {"coreografias": True, **(entrada.get("acabamento") or {})}
        if isinstance(entrada.get("motion"), dict):  # projeto criado por fora da tela (linha de comando, predefinição antiga)
            from .opcionais import so_o_estilo_do_mimico
            entrada["motion"] = so_o_estilo_do_mimico(entrada["motion"])
        p.m = {"versao_esquema": 1, "criado": time.strftime("%Y-%m-%d %H:%M:%S"), "entrada": entrada,
               "etapas": {}, "avisos": [], "custos": []}
        p.salvar()
        return p

    @classmethod
    def abrir(cls, caminho: str) -> "Projeto":
        pasta = Path(caminho)
        if not pasta.is_absolute():
            pasta = RAIZ / "projetos" / caminho
        if not (pasta / "projeto.json").exists():
            raise FileNotFoundError(f"Projeto não encontrado: {pasta}")
        return cls(pasta)

    @property
    def entrada(self) -> dict:
        return self.m["entrada"]

    def salvar(self) -> None:
        """Grava juntando: a produção (um processo) e as rotas da tela (outro) têm cada uma a sua cópia do manifesto;
        gravar a cópia inteira apagava o que a outra tinha gravado (aprovação, nome, etapa concluída)."""
        with _TRAVA, trava_arquivo(self.arq):
            # sempre ler e juntar sob a trava: mtime+tamanho iguais (dois saves no mesmo tique do relógio) escondiam a gravação do outro
            disco = ler_json(self.arq, None)
            if isinstance(disco, dict) and isinstance(self.m, dict):
                _trazer(json.loads(self._base), disco, self.m)
            gravar_json(self.arq, self.m)
            self._base = json.dumps(self.m)

    def caminho(self, *partes: str) -> Path:
        c = self.pasta.joinpath(*partes)
        c.parent.mkdir(parents=True, exist_ok=True)
        return c

    def aviso(self, codigo: str, mensagem: str) -> None:
        mensagem = sem_chaves(mensagem)
        log(f"AVISO {codigo}: {mensagem}")
        with _TRAVA:
            self.m["avisos"].append({"codigo": codigo, "mensagem": mensagem, "quando": time.strftime("%H:%M:%S"),
                                     "etapa": getattr(self._local, "etapa", None) or getattr(self, "_etapa", None)})
            try:
                self.salvar()
            except OSError as e:  # disco cheio ou arquivo preso: o aviso fica na memória e vai na próxima gravação
                log(f"  aviso {codigo} não gravou agora ({e}); vai junto na próxima gravação do projeto")

    def custo(self, etapa: str, dados: dict) -> None:
        with _TRAVA:
            self.m["custos"].append({"etapa": etapa, **dados})
            self.salvar()

    def hash_ate(self, etapa: str, todas: bool = False) -> str:
        """Hash da entrada + hashes das etapas anteriores concluídas de que esta depende (todas=True: o jeito antigo,
        todas as anteriores; serve para reconhecer o que já foi gravado assim)."""
        # só os campos das etapas até esta: trocar a voz não reescreve o roteiro
        ordem = ordem_de(self.entrada)
        campos = {k for e in ordem[: ordem.index(etapa) + 1] for k in CAMPOS.get(e, ())}
        partes = [sha(repr(sorted((k, v) for k, v in self.entrada.items() if k in campos)))]
        if etapa == "motor_pessoal":  # a versão do motor pessoal também: mudar o código dele refaz a etapa
            from .opcionais import versao_do_motor
            partes.append(versao_do_motor(self.entrada.get("motor_pessoal")))
        if etapa == "animado":  # trocar o motor de animação (ou a ficha dele) refaz o vídeo
            from .producao.animado import versao
            partes.append(versao(self.entrada.get("animado")))
        depende = None if todas else DEPENDE.get(etapa)
        for nome in ordem[: ordem.index(etapa)]:
            e = self.m["etapas"].get(nome)
            # etapa que não mexeu em nada (capricho Rápido) não entra: projeto antigo não refaz mídia e render por ela
            if e and e.get("status") == "ok" and (depende is None or nome in depende) and e.get("hash_saida") != SEM_EFEITO:
                partes.append(e.get("hash_saida", ""))
        return sha("|".join(partes))

    def rodar(self, etapa: str, funcao: Callable[["Projeto"], str], forcar: bool = False, paralela: bool = False) -> None:
        """Executa a etapa se necessário. `funcao` devolve um hash do resultado. paralela: roda numa thread ao lado do
        caminho principal (os avisos dela levam o nome dela, não o da etapa principal)."""
        h = self.hash_ate(etapa)
        reg = self.m["etapas"].get(etapa, {})
        # projeto gravado com o hash antigo (todas as anteriores): se nada mudou, também vale (não refaz capa já vista)
        sumiu = [a for a in reg.get("arquivos") or () if not (self.pasta / a).exists()]
        if sumiu and reg.get("status") == "ok":
            log(f"• {etapa}: {', '.join(sumiu)} sumiu do disco; refazendo")
        if not forcar and not sumiu and reg.get("status") == "ok" and reg.get("hash_entrada") in (h, self.hash_ate(etapa, todas=True)):
            if reg["hash_entrada"] != h:  # passa para o hash novo: depois, mudar render ou montagem não refaz a capa
                with _TRAVA:
                    reg["hash_entrada"] = h
                    self.salvar()
            log(f"• {etapa}: já concluída, reaproveitando")
            return
        log(f"▶ {etapa}")
        inicio = time.time()
        with _TRAVA:  # duas etapas podem rodar juntas (miniatura em paralelo): mexer no manifesto só com a trava
            self.m["etapas"][etapa] = {"status": "rodando", "hash_entrada": h, "inicio": time.strftime("%H:%M:%S")}
            # avisos da execução anterior desta etapa já não valem (a política "só parar se faltar algo" lê só os atuais)
            self.m["avisos"] = [a for a in self.m["avisos"] if a.get("etapa") != etapa]
            if paralela:
                self._local.etapa = etapa
            else:
                self._etapa = etapa
            self.salvar()
        try:
            hash_saida = funcao(self)
        except Exception as e:
            with _TRAVA:
                self.m["etapas"][etapa].update(status="falhou", erro=str(e), ia=falha_da_ia(e), detalhe=traceback.format_exc()[-3000:])
                self.salvar()
            raise
        with _TRAVA:
            self.m["etapas"][etapa].update(status="ok", hash_saida=hash_saida or h, segundos=round(time.time() - inicio, 1),
                                           arquivos=[a for a in ARTEFATOS.get(etapa, ()) if (self.pasta / a).exists()])
            self.salvar()
        log(f"✔ {etapa} ({time.time() - inicio:.0f}s)")
