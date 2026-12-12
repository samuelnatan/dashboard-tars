# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Variações das cenas dos pacotes de motion: seguir a RECEITA do estilo, não o modelo à risca.

Cada tipo de cena de um pacote (numero, lista, titulo...) pode ter várias versões: a original (cenas/) e as variações
criadas com o uso. Todas têm os mesmos campos da original.
- No git ficam só as aprovadas: variacoes/<tipo>_vN.html, registradas em variacoes.json. O que a produção cria neste PC
  (variacoes_uso/<tipo>_vN.html) e o histórico das escolhas ficam em variacoes_uso.json, fora do git (13/11: o que um
  vídeo gera não mora em arquivo versionado; antes cada vídeo reescrevia o variacoes.json do pacote).
- Reuso primeiro: no vídeo vale a versão menos usada nele, nunca a mesma em seguida; entre vídeos, a que está há mais
  tempo sem uso (histórico em variacoes_uso.json). Custo zero.
- Criar quando precisa: o vídeo já usou todas as versões de um tipo → a IA escreve uma nova seguindo a receita do estilo
  (receita.md, feita uma vez, na 1ª vez que precisar), ela passa no validador (python -m motor_morph pacote) e fica salva.
- Custo: no máximo `motion_novas_max` cenas novas por vídeo (padrão 2; 0 = só reutilizar) e MAX_VERSOES por tipo.
"""
from __future__ import annotations

import json
import time

from . import pacotes
from ..config import cfg
from ..util import RAIZ, gravar_json, ler_json, log

LIMITE_PADRAO = 2   # cenas novas por vídeo
MAX_VERSOES = 6     # versões por tipo de cena; daí em diante só alterna e o custo para de crescer
RODADAS = 1         # correções depois da reprovação no validador
HISTORICO = 300     # escolhas guardadas por pacote para alternar entre vídeos
USO = "variacoes_uso"  # pasta e registro do que a produção cria e escolhe: fora do git (.gitignore)

CONTRATO = """Contrato da cena (docs/MOTION-PACOTES.md, resumo):
- HTML autossuficiente. O servidor tem raiz em motion_pacotes/: use caminhos absolutos (/_vendor/gsap.min.js, /{pid}/assets/...). Nada da internet.
- Antes dos scripts existe window.MOTOR MORPH = {campos, cores (null ou 6 cores), largura, altura (1920x1080 ou 1080x1920), dur, fps, alpha}.
- Mesmo relógio da cena original: timeline GSAP PAUSADA em window.__timelines = {"cena": tl} com raiz id="root" data-composition-id="cena",
  ou window.renderAt = async t => {...} + window.DEMO = {duration} + window.__ready = true. Proibido Date.now, laço de requestAnimationFrame,
  Math.random sem semente (use mulberry32), vídeo tocando sozinho.
- Entra nos primeiros ~0,8 s, segura legível, pode sair nos últimos ~0,4 s; movimento sutil contínuo, nunca mais de 1 s parado. Dura MOTOR MORPH.dur.
- Funciona em 16:9 e 9:16 (unidades relativas ou cálculo pelo tamanho). Margem segura de 5%. Faixa da legenda livre de informação:
  16:9 entre 78% e 96% da altura; 9:16 entre 64% e 86%. Cena sobre a filmagem: base em até 75% (16:9) / 62% (9:16).
- Texto só de MOTOR MORPH.campos (mesmos nomes da original). Texto longo diminui ou quebra linha, sem cortar nem passar da borda. Acentos aparecem.
  Texto revelado por janela (overflow: hidden): depois de montado, o movimento contínuo (deriva, respiro) vai na JANELA, nunca no texto
  dentro dela, senão a palavra passa da janela e perde a ponta (o validador reprova).
  Letra do roteiro com corpo de pelo menos ~44 px no lado menor = 1080 (o validador lê por OCR e reprova menos que isso).
- MOTOR MORPH.cores → variáveis CSS (--fundo1 --fundo2 --acento --texto --extra1 --extra2). MOTOR MORPH.alpha = true → html/body transparentes.
- Em canvas/SVG com renderAt: display:none (não só opacidade) até a hora de aparecer.
- Nada de código, arte ou fonte de terceiros sem licença compatível (sala limpa)."""

SISTEMA = ("Você é diretor de motion design e programador de cenas HTML de um estúdio de vídeo. Escreve cenas novas fiéis à "
           "técnica de um estilo, usando as peças que o pacote já tem. Responda só com o JSON pedido.")


def _modelo() -> str | None:
    """None = a IA do Motion na tela Inteligência (14/11: antes era sempre Sonnet, qualquer que fosse a escolha)."""
    return cfg().get("modelo_motion_nova") or None


def registro(pid: str) -> dict:
    """cenas: as variações aprovadas (variacoes.json, no git) e as criadas no uso neste PC; uso: o histórico das escolhas.
    O histórico que ainda estiver no arquivo do git (de antes de 13/11) vale até o primeiro vídeo gravar o de fora."""
    pasta = pacotes.PASTA / pid
    aprovado, local = (ler_json(pasta / nome, {}) or {} for nome in ("variacoes.json", f"{USO}.json"))
    return {"cenas": (aprovado.get("cenas") or []) + (local.get("cenas") or []),
            "uso": local["uso"] if "uso" in local else aprovado.get("uso") or []}


def _gravar_registro(pid: str, r: dict) -> None:
    """A produção só escreve no registro de fora do git; o do pacote (aprovadas) não é tocado."""
    pasta = pacotes.PASTA / pid
    aprovadas = {c["nome"] for c in (ler_json(pasta / "variacoes.json", {}) or {}).get("cenas") or []}
    gravar_json(pasta / f"{USO}.json", {"cenas": [c for c in r["cenas"] if c["nome"] not in aprovadas], "uso": r["uso"][-HISTORICO:]})


def versoes(pid: str, base: str) -> list[str]:
    return [base] + [c["nome"] for c in registro(pid)["cenas"] if c["base"] == base]


def escolher(pid: str, base: str, vistos: list[str]) -> tuple[str, bool]:
    """A versão do tipo `base` para a próxima entrada. vistos: versões deste tipo já usadas no vídeo, em ordem.
    Menos usada no vídeo → não repete a última → a que está há mais tempo sem uso entre vídeos.
    Devolve (nome, esgotou): esgotou = todas as versões já apareceram neste vídeo (hora de criar, se couber)."""
    ultimo = {v: i for i, v in enumerate(registro(pid)["uso"])}
    nome = min(versoes(pid, base), key=lambda v: (vistos.count(v), bool(vistos) and v == vistos[-1], ultimo.get(v, -1)))
    return nome, nome in vistos


def receita(pid: str, projeto=None) -> str:
    """Resumo enxuto e reutilizável do estilo (receita.md no pacote). Feito uma vez, na 1ª vez que precisar: é ele que
    entra no pedido de cada cena nova, não o repositório inteiro."""
    from .. import llm
    arq = pacotes.PASTA / pid / "receita.md"
    if arq.exists():
        return arq.read_text(encoding="utf-8")
    p = pacotes.pacote(pid)
    orig = (p.get("original") or {}).get("html")
    # fonte do estilo: repositório de código, ou o DNA medido do vídeo de referência (estilos do Mímico, dna.json)
    fonte = (f"- DNA medido do vídeo de referência: motion_pacotes/{pid}/dna.json (paleta, fontes, texturas, luz, ritmo, câmera, "
             "entradas e saídas, transições, é / não é o estilo); quadros de referência listados nele (abra 3 ou 4)"
             if (p["_pasta"] / "dna.json").exists() else
             f"- origem: {p.get('origem', '?')}" + (f"; demo original: {orig}; guias na pasta dele ou acima (STYLE.md, DEMO.md, "
                                                    "MOTION.md, README)" if orig else ""))
    prompt = (f"Estilo de motion {pid} ({p.get('nome', pid)}). Escreva a RECEITA deste estilo: o resumo que outra IA vai usar "
              "para criar cenas NOVAS e diferentes dele sem ler a fonte inteira. Leia com Read/Glob/Grep só o necessário (até ~8 arquivos):\n"
              f"- ficha: motion_pacotes/{pid}/pacote.json (técnica, edição, cores)\n"
              f"- peças do motor do pacote: motion_pacotes/{pid}/assets/ (.js/.css: funções exportadas e o que fazem)\n"
              f"- cenas prontas: motion_pacotes/{pid}/cenas/ (leia 2 ou 3)\n{fonte}\n\n"
              "Formato: markdown em português, no máximo 900 palavras, com estas seções:\n"
              "## Assinatura (1 frase: o que torna o estilo inconfundível)\n"
              "## Cores (hex e papel de cada uma; variáveis CSS que as cenas usam)\n"
              f"## Tipografia (fontes com caminho /{pid}/assets/..., pesos, caixa, tamanhos relativos)\n"
              "## Motor e peças (relógio gsap ou renderAt; imports e scripts; cada função reutilizável com assinatura curta e para que serve)\n"
              "## Movimento (curvas, tempos de entrada e saída, ritmo, o que fica vivo no meio da cena)\n"
              "## Pode / Não pode\n"
              "## Ideias de variação (6 a 10 composições, entradas e movimentos diferentes que continuam sendo este estilo, "
              "tirados do original e do guia)")
    r = llm.perguntar(prompt, {"type": "object", "required": ["receita"], "properties": {"receita": {"type": "string"}}},
                      sistema=SISTEMA, modelo=_modelo(), ferramentas=["Read", "Glob", "Grep"], pasta=RAIZ, projeto=projeto,
                      etapa="direcao.motion_receita", timeout=1200)
    texto = str(r.get("receita") or "").strip()
    if len(texto) < 200:
        raise RuntimeError(f"receita de {pid} veio vazia")
    arq.write_text(texto + "\n", encoding="utf-8")
    log(f"  receita do estilo {pid} gravada ({len(texto)} letras)")
    return texto


def criar(pid: str, base: str, projeto=None, referencia=None) -> str | None:
    """Uma versão nova da cena `base`, seguindo a receita. `referencia`: imagem opcional com momentos do original que pedem
    esta peça (ex.: folha de momentos parecidos do Mímico, achada por SigLIP), enviada junto do pedido. Só fica no pacote se passar no validador (com até RODADAS
    correções); reprovada vai para _teste/reprovadas/ e devolve None."""
    from .. import llm
    p = pacotes.pacote(pid)
    orig = next(c for c in p["cenas"] if c["nome"] == base and not c.get("base"))
    nomes = {c["nome"] for c in p["cenas"]}
    k = 2
    while f"{base}_v{k}" in nomes or any((p["_pasta"] / d / f"{base}_v{k}.html").exists() for d in ("variacoes", USO)):
        k += 1
    nome = f"{base}_v{k}"
    rel_arq = f"{USO}/{nome}.html"
    arq = p["_pasta"] / rel_arq
    arq.parent.mkdir(exist_ok=True)
    t0 = time.time()
    rec = receita(pid, projeto)
    existentes = "\n".join(f"- {c['nome']}: {c.get('ideia') or 'a original'} ({pid}/{c['arquivo']})"
                           for c in p["cenas"] if (c.get("base") or c["nome"]) == base)
    prompt = (f"Pacote {pid} (a pasta atual é motion_pacotes). Escreva UMA cena nova em {pid}/{rel_arq}: outra versão da cena "
              f"'{base}' ({'tela inteira, fundo próprio' if orig.get('cobre', True) else 'sobre a filmagem, fundo transparente'}), "
              f"para quando: {orig.get('quando', '')}.\n\nRECEITA DO ESTILO:\n{rec}\n\n{CONTRATO.replace("{pid}", pid)}\n\n"
              f"CAMPOS (os mesmos da original, mesmos nomes): {json.dumps(orig.get('campos') or {}, ensure_ascii=False)}\n"
              f"Exemplo de conteúdo: {json.dumps(orig.get('exemplo') or {}, ensure_ascii=False)}\n\n"
              f"Versões que já existem (abra a original com Read para ver a estrutura e as peças; a nova tem que ser claramente "
              f"diferente de todas: outra composição, outra entrada, outro movimento, mas reconhecível como o mesmo estilo):\n{existentes}\n\n"
              f"Use as peças do pacote ({pid}/assets/) em vez de reescrever o motor. Escreva só {pid}/{rel_arq}; não altere nenhum outro arquivo."
              + ("\n\nA imagem anexa mostra momentos do original que pedem esta peça: siga o que eles fazem." if referencia else ""))
    esquema = {"type": "object", "required": ["ideia"], "properties": {"ideia": {"type": "string", "description": "uma frase: o que esta versão faz de diferente"}}}
    try:
        r = llm.perguntar(prompt, esquema, sistema=SISTEMA, modelo=_modelo(), ferramentas=["Read", "Write", "Edit", "Glob"],
                          pasta=pacotes.PASTA, projeto=projeto, etapa="direcao.motion_nova", timeout=1800, tentativas=2,
                          imagens=[referencia] if referencia else None)
    except Exception:
        arq.unlink(missing_ok=True)  # nada pela metade na pasta do pacote
        raise
    if not arq.exists():
        raise RuntimeError(f"a IA não escreveu {rel_arq}")
    reg = registro(pid)
    reg["cenas"].append({"nome": nome, "base": base, "arquivo": rel_arq, "ideia": str(r.get("ideia") or "")[:240],
                         "criada": time.strftime("%Y-%m-%d"), "projeto": projeto.pasta.name if projeto is not None else None})
    _gravar_registro(pid, reg)
    for rodada in range(RODADAS + 1):
        problemas = pacotes.validar(pid, so=[nome])["problemas"]
        if not problemas:
            log(f"  cena nova {pid}/{nome} aprovada no validador ({time.time() - t0:.0f} s)")
            return nome
        if rodada < RODADAS:
            llm.perguntar(f"Pacote {pid} (a pasta atual é motion_pacotes). O validador reprovou {pid}/{rel_arq}:\n- " + "\n- ".join(problemas[:20]) +
                          f"\n\nCorrija SÓ isso, editando esse arquivo (não mexa em outro).\n\n{CONTRATO.replace("{pid}", pid)}",
                          esquema, sistema=SISTEMA, modelo=_modelo(), ferramentas=["Read", "Write", "Edit", "Glob"],
                          pasta=pacotes.PASTA, projeto=projeto, etapa="direcao.motion_nova", timeout=1200, tentativas=2)
    reg = registro(pid)
    reg["cenas"] = [c for c in reg["cenas"] if c["nome"] != nome]
    _gravar_registro(pid, reg)
    destino = p["_pasta"] / "_teste" / "reprovadas" / arq.name
    destino.parent.mkdir(parents=True, exist_ok=True)
    arq.replace(destino)
    raise RuntimeError(f"{nome} reprovada no validador: {'; '.join(problemas[:4])} (arquivo em {destino})")


class Sessao:
    """As versões de um estilo dentro de um vídeo: reutiliza primeiro, cria até o limite e guarda a escolha de cada
    entrada (refazer o render escolhe igual)."""

    def __init__(self, p, pid: str):
        self.p, self.pid = p, pid
        self.limite = int(p.entrada.get("motion_novas_max", cfg().get("motion_novas_max", LIMITE_PADRAO)))
        self.arq = p.caminho("render", "html", f"variacoes_{pid}.json")
        self.memo = ler_json(self.arq, {}) or {}
        self.memo.setdefault("escolhas", {})
        self.memo.setdefault("criadas", [])
        self.vistos: dict[str, list[str]] = {}
        self.novas: list[str] = []      # escolhas feitas agora (entram no histórico do pacote)
        self.usadas: list[str] = []     # versão de cada entrada desta rodada
        self.sem_criar: set[str] = set()
        self.n0 = len(p.m.get("custos", []))
        self.t_criar = 0.0

    def _pode_criar(self, base: str) -> bool:
        return (len(self.memo["criadas"]) < self.limite and base not in self.sem_criar
                and len(versoes(self.pid, base)) < MAX_VERSOES)

    def versao(self, chave: str, esc: dict) -> dict:
        """esc: a cena original escolhida (diretor ou tipo). Devolve a versão que vai para o vídeo."""
        base = esc.get("base") or esc["nome"]
        vistos = self.vistos.setdefault(base, [])
        nome = self.memo["escolhas"].get(chave)
        if not (nome and pacotes.cena(self.pid, nome)):
            nome, esgotou = escolher(self.pid, base, vistos)
            if esgotou and self._pode_criar(base):
                t0 = time.time()
                try:
                    nome = criar(self.pid, base, self.p)
                    self.memo["criadas"].append(nome)
                except Exception as e:  # sem IA ou reprovada: segue alternando o que existe, com aviso
                    self.sem_criar.add(base)
                    self.p.aviso("MOTION_NOVA_FALHOU", f"{self.pid}/{base}: cena nova não entrou ({str(e)[:300]}); usando as versões que já existem.")
                self.t_criar += time.time() - t0
            self.memo["escolhas"][chave] = nome
            self.novas.append(nome)
            gravar_json(self.arq, self.memo)
        vistos.append(nome)
        self.usadas.append(nome)
        return pacotes.cena(self.pid, nome)

    def fechar(self) -> dict:
        """Guarda o histórico do pacote e põe no relatório do vídeo quantas cenas foram reutilizadas × criadas e o custo."""
        if self.novas:
            reg = registro(self.pid)
            reg["uso"] += self.novas
            _gravar_registro(self.pid, reg)
        gasto = [c for c in self.p.m.get("custos", [])[self.n0:] if str(c.get("etapa", "")).startswith("direcao.motion_")]
        criadas = [n for n in self.usadas if n in self.memo["criadas"]]
        resumo = {"estilo": self.pid, "entradas": len(self.usadas), "reutilizadas": len(self.usadas) - len(criadas),
                  "criadas": sorted(set(criadas)), "limite": self.limite,
                  "versoes_usadas": len(set(self.usadas)), "segundos_criacao": round(self.t_criar, 1),
                  "chamadas_ia": len(gasto), "tokens_ia": sum(int(c.get("tokens") or 0) for c in gasto if isinstance(c.get("tokens"), (int, float))),
                  "usd_referencia_ia": round(sum(c.get("custo_referencia_usd") or 0 for c in gasto), 4)}
        if self.usadas:
            self.p.custo("motion.variacoes", resumo)
            log(f"  motion {self.pid}: {resumo['reutilizadas']} reutilizada(s), {len(resumo['criadas'])} criada(s) "
                f"({resumo['versoes_usadas']} versões diferentes; criação {resumo['segundos_criacao']} s, {resumo['tokens_ia']} tokens)")
        return resumo
