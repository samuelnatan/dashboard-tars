# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Cérebro do roteiro: instruções lidas na hora das pastas do usuário, nunca copiadas para o git.

- 3 skills (tela 01b): Planejar, Pesquisar e Motor MORPH Nerd, com texto próprio em motor_morph/textos_ia/; a cópia do usuário
  (biblioteca/skills.json) substitui o texto só no projeto que a escolher. A Nerd tem 3 partes (fatos, ritmo, fala).
- Guias de escrita (Cérebro/1. Escrita e Pesquisa): opcionais, vão para a IA só quando ligados no projeto.
Tudo é texto puro: serve ao Claude Code e a qualquer outra IA (OpenAI, OpenRouter, modelo local).
"""
from __future__ import annotations

import hashlib
from functools import lru_cache
from pathlib import Path

from .config import cfg
from .opcionais import modulo
from .util import PROGRAMA, RAIZ, REFS_REPOS, ler_json

TEXTOS_IA = Path(__file__).parent / "textos_ia"
GUIAS_DIR = rf"{REFS_REPOS}\Cérebro\1. Escrita e Pesquisa"
ARQ_SKILL = {"planejar": "planejar.txt", "pesquisar": "pesquisar.txt"}
# Motor MORPH Nerd: arquivo de cada parte + bases de cópia aceitas (ids antigos conferir/revisar/fala_natural continuam valendo)
NERD = {"fatos": ("nerd_fatos.txt", ("motor_morph_nerd", "conferir")), "ritmo": ("nerd_ritmo.txt", ("revisar",)),
        "fala": ("nerd_fala.txt", ("fala_natural",))}

# onde: em que chamada o guia entra ("plano" antes de escrever, "escrita" em cada parte); "fora" = não entra na geração
# proprio: o arquivo é do MOTOR MORPH (pasta guias/ do projeto), não da pasta de guias do usuário
# pacote: versão própria em guias/roteiro (vai na Beta), lida antes da pasta de guias do usuário
GUIAS = {
    "loops": {"nome": "Estrutura em loops", "funcao": "estrutura", "onde": "plano", "proprio": True,
              "arquivo": "guias/roteiro/loops.md",
              "explicacao": "Abre uma pergunta, segura, responde e já abre a próxima, em blocos de cerca de 2 minutos (tamanho ajustável)."},
    "humanizar": {"nome": "Tirar a cara de texto de IA", "funcao": "estilo", "onde": "escrita", "proprio": True,
                  "arquivo": "guias/roteiro/humanizar.md",
                  "explicacao": "Escreve já sem os vícios de texto de IA (Humanizer, MIT); entra na mesma chamada, sem custo extra."},
    "escrita_com_voz": {"nome": "Escrita com voz (como cada frase soa)", "funcao": "estilo", "onde": "escrita", "proprio": True,
                        "arquivo": "guias/roteiro/escrita-com-voz.md",
                        "explicacao": "Concreto antes da explicação, prova no lugar de adjetivo, frase para o ouvido e a lista do que apagar "
                                      "(da skill escrita-com-voz, MIT). Na IA econômica liga sozinho."},
    "roteiro_longo": {"nome": "Roteiro longo e capítulos", "funcao": "R08", "onde": "plano",
                      "pacote": "guias/roteiro/longo-capitulos.md", "arquivo": "storytelling-skills/skills/long-form-youtube/SKILL.md",
                      "explicacao": "Estrutura de vídeo longo: capítulos, progressão e reengajamento ao longo do vídeo."},
    "gancho": {"nome": "Abertura e curiosidade", "funcao": "R09", "onde": "plano",
               "pacote": "guias/roteiro/gancho.md", "arquivo": "storytelling-skills/skills/storytelling-hooks/SKILL.md",
               "explicacao": "Gancho dos primeiros segundos e lacunas de curiosidade que puxam para o primeiro bloco."},
    "formula_canal": {"nome": "Padrão editorial do canal", "funcao": "R10", "onde": "plano",
                      "pacote": "guias/roteiro/formula-canal.md", "arquivo": "storytelling-skills/skills/channel-formula/SKILL.md",
                      "explicacao": "Lê o formato recorrente do canal (use com roteiros de referência)."},
    "titulos": {"nome": "Título e miniatura", "funcao": "R11", "onde": "plano",
                "pacote": "guias/roteiro/titulos.md", "arquivo": "storytelling-skills/skills/titles-and-thumbnails/SKILL.md",
                "explicacao": "Título coerente com a promessa do vídeo e briefing de miniatura."},
    "curiosidades": {"nome": "Curiosidades com ritmo rápido", "funcao": "estilo", "onde": "escrita",
                     "pacote": "guias/roteiro/curiosidades.md", "arquivo": "zack-d-curiosity/SKILL.md",
                     "explicacao": "Estilo de curiosidades com ritmo rápido; só quando o vídeo pede essa estética."},
    "retencao": {"nome": "Analisar retenção depois de publicar", "funcao": "R12", "onde": "fora",
                 "pacote": "guias/roteiro/retencao.md", "arquivo": "storytelling-skills/skills/retention-audit/SKILL.md",
                 "explicacao": "Só com dados reais de retenção do vídeo publicado; não roda na geração."},
}

# guias das funções que não vêm em toda versão (motor_morph/nucleo/etapas_pagas.py): entram depois de "escrita_com_voz", como na tela
_g, _i = list(GUIAS.items()), list(GUIAS).index("escrita_com_voz") + 1
GUIAS = dict(_g[:_i] + list(getattr(modulo("etapas_pagas"), "GUIAS", {}).items()) + _g[_i:])

# cópias e guias do usuário podem contar palavras; o MOTOR MORPH governa o roteiro por caracteres com espaços (requisito do projeto)
ADAPTACAO = ("CONTAGEM DO MOTOR MORPH: o tamanho é medido em CARACTERES COM ESPAÇOS. Onde esta instrução fala em palavras, "
             "converta (cerca de 6 caracteres por palavra em português, contando o espaço) e respeite a meta em caracteres.")


GUIAS_MIMICO = "guias/roteiro/mimico"  # jeitos de escrever criados pelo Mímico escritor (um .md por canal imitado)


def guias() -> dict:
    """Os guias fixos + os do Mímico escritor, lidos na hora (um guia novo aparece sem reiniciar o estúdio)."""
    extras = {}
    # o Mímico grava na pasta do programa; a de dados só entra com o guia que o programa não tiver (cópia antiga, 03/12)
    for p in sorted({q.name: q for raiz in (RAIZ, PROGRAMA) for q in (raiz / GUIAS_MIMICO).glob("*.md")}.values(), key=lambda q: q.name):
        linhas = p.read_text(encoding="utf-8").splitlines()
        expl = next((x[2:].strip() for x in linhas if x.startswith("> ")), "")
        extras[f"mimico.{p.stem}"] = {"nome": (linhas[0].lstrip("# ").strip() if linhas else p.stem), "funcao": "estilo",
                                     "onde": "plano+escrita", "proprio": True, "arquivo": f"{GUIAS_MIMICO}/{p.name}",
                                     "explicacao": expl or "Jeito de escrever imitado pelo Mímico."}
    from .opcionais import guias_dos_motores
    # guia próprio sem o arquivo: é de função que esta versão não traz, então nem aparece na lista
    fixos = {k: g for k, g in GUIAS.items() if not g.get("proprio") or _do_programa(g["arquivo"]).is_file()}
    return {**fixos, **extras, **guias_dos_motores()}


def _do_programa(rel: str) -> Path:
    """Guia que vem com o programa: vale o da pasta do programa (03/12: com os dados em outra pasta, a produção lia a cópia
    antiga que tinha sobrado lá); o da pasta de dados só se ele faltar."""
    return p if (p := PROGRAMA / rel).is_file() else RAIZ / rel


def _guias_dir() -> Path:
    return Path(cfg().get("guias_escrita_dir") or GUIAS_DIR)


@lru_cache(maxsize=32)
def _ler(caminho: str, mtime: float) -> str:
    return Path(caminho).read_text(encoding="utf-8").strip()


def _arquivo(p: Path) -> str | None:
    return _ler(str(p), p.stat().st_mtime) if p.is_file() else None


def versao(texto: str) -> str:
    return hashlib.sha256(texto.encode("utf-8")).hexdigest()[:12]


def _texto(arq: str, bases: tuple, e: dict | None) -> dict:
    """Texto de um arquivo próprio, ou a cópia do usuário escolhida no projeto (cuja base seja uma das aceitas)."""
    versoes = (e or {}).get("skills_versao") or {}
    vid = next((versoes[b] for b in bases if versoes.get(b)), None)
    if vid:
        copia = next((x for x in ler_json(RAIZ / "biblioteca" / "skills.json", []) or [] if x["id"] == vid and x["base"] in bases), None)
        if copia:
            return {"texto": copia["instrucao"], "origem": f"cópia própria '{copia['nome']}'", "versao": versao(copia["instrucao"])}
    t = _arquivo(TEXTOS_IA / arq)
    return {"texto": t, "origem": f"MOTOR MORPH · {arq}", "versao": versao(t)}


def skill(nome: str, e: dict | None = None) -> dict:
    """Texto ativo da skill. Motor MORPH Nerd = Partes 1 e 2 (fatos + ritmo, uma chamada); a Parte 3 vem de nerd_fala()."""
    if nome == "motor_morph_nerd":
        ps = [_texto(*NERD[k], e) for k in ("fatos", "ritmo")]
        txt = "\n\n".join(p["texto"] for p in ps)
        return {"texto": txt, "origem": " + ".join(p["origem"] for p in ps), "versao": versao(txt)}
    return _texto(ARQ_SKILL[nome], (nome,), e)


def nerd_fala(e: dict | None = None) -> dict:
    return _texto(*NERD["fala"], e)


def _caminho(g: dict) -> Path:
    if g.get("proprio"):
        return _do_programa(g["arquivo"])
    pacote = _do_programa(g.get("pacote", ""))  # versão própria (sala limpa) que vai no pacote; a pasta do usuário só se ela faltar
    return pacote if g.get("pacote") and pacote.is_file() else _guias_dir() / g["arquivo"]


def guia(gid: str) -> dict | None:
    g = guias().get(gid)
    texto = g and _arquivo(_caminho(g))
    return {**g, "id": gid, "texto": texto[:12000], "versao": versao(texto)} if texto else None


def guias_ligados(e: dict, onde: str) -> list[dict]:
    """Só os guias que o projeto ligou e que entram nesta chamada; guia ausente não trava a produção."""
    todos = guias()
    from .opcionais import guias_do_projeto  # Mímico em partes: "roteiro" marcado liga o jeito de escrever do canal
    return [g for gid in guias_do_projeto(e) if onde in todos.get(gid, {}).get("onde", "").split("+") and (g := guia(gid))]


def bloco_guias(e: dict, onde: str) -> str:
    gs = guias_ligados(e, onde)
    return "".join(f"\n\nGUIA DE ESCRITA ESCOLHIDO — {g['nome']} (siga no que couber; não copie exemplos):\n{g['texto']}" for g in gs)


def catalogo() -> dict:
    """Para a tela de skills: texto completo, origem e versão de cada skill; guias com disponibilidade."""
    from .producao.roteiro import SKILLS_INFO
    # na tela, a Nerd mostra (e a cópia do usuário troca) a Parte 1; as Partes 2 e 3 seguem o texto do MOTOR_MORPH
    skills = {k: {**{c: v[c] for c in ("nome", "momento", "web", "explicacao")},
                  **(_texto(*NERD["fatos"], None) if k == "motor_morph_nerd" else skill(k))} for k, v in SKILLS_INFO.items()}
    for k, v in skills.items():
        v["instrucao"] = v["texto"]  # nome usado pela interface antiga
    lista = [{"id": gid, **{c: g[c] for c in ("nome", "funcao", "onde", "explicacao")},
              "disponivel": _caminho(g).is_file()} for gid, g in guias().items()]
    return {"originais": skills, "guias": lista, "adaptacao": ADAPTACAO}
