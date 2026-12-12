# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""O idioma da fala segue o roteiro, nunca a voz (padrão do estúdio).

A voz escolhida só dá o timbre e o sotaque: voz russa com roteiro em português fala português com sotaque russo. Idioma
falado diferente do texto faz a fala sair errada. Antes, escolher a voz gravava o idioma DELA em voz_cfg.idioma, que é o
que vai ao motor de voz, ao Whisper e à leitura dos números.

- `do_roteiro(entrada, texto)`: o idioma do roteiro em código curto, sem nunca olhar a voz.
- `acertar(entrada, texto)`: põe voz_cfg.idioma no idioma do roteiro; quando a voz é de outro idioma (a persona), guarda o
  idioma dela só como informação (voz_cfg.idioma_voz) e liga o "sotaque de propósito" da revisão.
- `acertar_projeto(entrada, pasta)`: o mesmo, lendo o texto do roteiro do projeto.
"""
from __future__ import annotations

import re
import unicodedata
from pathlib import Path

from ..idioma_tela import _ESCRITA, _PALAVRAS, _TAMBEM_ES, foi_escolhido

# palavras comuns que só o português tem ("não", "você", "uma", "muito"...); "pelo" e "pela" também são palavras do espanhol
_SO_PORTUGUES = _PALAVRAS - _TAMBEM_ES - {"pelo", "pela", "pelos", "pelas"}

# O motor de voz fala 646 idiomas e recebe o código curto. Aqui estão os que a tela de voz oferece (voz.js, IDIOMAS): para
# cada código, os começos do nome sem acento em português, em inglês e na própria língua (o idioma do projeto é texto livre).
# A lista é só da FALA; os textos da tela do vídeo continuam com os 8 idiomas de idioma_tela.codigo.
_NOMES = {"pt": ("port",), "en": ("ingl", "engl"), "es": ("espan", "span", "castel"), "fr": ("fran", "fren"), "de": ("alem", "germ", "deut"),
          "it": ("ital",), "ja": ("japo", "japa", "nihon"), "zh": ("chin", "mandar"), "ko": ("core", "kore"), "ru": ("russ",),
          "ar": ("arab",), "hi": ("hind",), "nl": ("holand", "neerland", "dutch", "nederl"), "pl": ("polon", "polish", "polsk"),
          "tr": ("turc", "turk"), "sv": ("suec", "swed", "svensk"), "no": ("norueg", "norw", "norsk"), "da": ("dinamarq", "danish", "dansk"),
          "fi": ("finland", "finn", "suomi"), "uk": ("ucran", "ukrain"), "el": ("greg", "greek", "ellin"), "cs": ("tchec", "chec", "czech", "cest"),
          "he": ("hebr", "ivrit"), "id": ("indones",), "vi": ("vietnam",), "th": ("tailand", "thai"), "fa": ("pers", "farsi"),
          "ro": ("romen", "roman"), "ms": ("malai", "malay", "melayu"), "sw": ("suaili", "swahili", "kiswahili")}
_LETRAS = (*_ESCRITA, ("ru", ("русск",)), ("uk", ("україн",)), ("ar", ("العربية", "عربي")), ("hi", ("हिन्दी", "हिंदी")),
           ("el", ("ελλην",)), ("he", ("עברית",)), ("th", ("ไทย",)), ("fa", ("فارسی",)))


def _codigo(bruto) -> str | None:
    """O código do idioma para a fala: aceita o código ("it", "pt-BR"), o nome ("Italiano", "Norsk", "Korean") ou a escrita
    própria ("한국어"). Outro código curto ("ca") vale como está, porque o motor conhece centenas. Texto que não dá para
    reconhecer, "auto" e vazio: None."""
    b = str(bruto or "").strip()
    por_letra = next((c for c, escritas in _LETRAS if b.lower().startswith(escritas)), None)
    if por_letra:
        return por_letra
    t = unicodedata.normalize("NFKD", b).encode("ascii", "ignore").decode().strip().lower()
    if not t or t == "auto":
        return None
    base = re.split(r"[-_]", t)[0]
    if base in _NOMES:
        return base
    return next((c for c, comecos in _NOMES.items() if t.startswith(comecos)), base if re.fullmatch(r"[a-z]{2,3}", base) else None)


def roteiro_em_portugues(texto: str | None) -> bool:
    """O roteiro inteiro está em português? Conta as palavras que só o português tem: 1 em cada 100, no mínimo 2. Um nome
    com til ("São Paulo") num roteiro em outra língua não engana."""
    palavras = re.findall(r"[^\W\d_]+", str(texto or "").lower())
    return sum(w in _SO_PORTUGUES for w in palavras) >= max(2, len(palavras) // 100)


def do_roteiro(entrada: dict | None, texto: str | None = None) -> str | None:
    """Código do idioma do roteiro (pt, it, no, ko...). Idioma escolhido no projeto: é ele. Sem escolha: português, o
    idioma em que a produção escreve, a não ser que o roteiro já escrito não seja português.
    None = não dá para saber (roteiro colado em outra língua num projeto sem idioma escolhido, ou nome de idioma que não
    dá para reconhecer): quem chama mantém a pista que tinha."""
    e = entrada or {}
    if foi_escolhido(e):
        return _codigo(e.get("idioma"))
    if str(texto or "").strip() and not roteiro_em_portugues(texto):
        return None
    return "pt"


def acertar_projeto(entrada: dict, pasta) -> None:
    """acertar() com o texto do roteiro do projeto: o roteiro.json ou, enquanto a etapa Roteiro não o gravou, o texto colado."""
    from ..util import ler_json
    texto = (ler_json(Path(pasta) / "roteiro.json", {}) or {}).get("texto")
    acertar(entrada, texto or (entrada.get("texto") if entrada.get("modo") == "roteiro" else None))


def _sem_persona(vc: dict) -> None:
    """A voz deixou de ser de outro idioma (voz trocada, ou o idioma do projeto mudou): sai o idioma_voz e, junto, o sotaque
    que a persona tinha ligado. Assim mudar o idioma do projeto e voltar atrás devolve o voz_cfg de antes, sem refazer nada.
    O sotaque ligado à mão num projeto que nunca teve idioma_voz não é tocado."""
    if "idioma_voz" in vc:
        del vc["idioma_voz"]
        if (vc.get("revisao") or {}).get("voz_com_sotaque"):
            vc["revisao"] = {**vc["revisao"], "voz_com_sotaque": False}


def _na_ordem(vc: dict) -> dict:
    """As chaves na ordem em que web._campos grava: a assinatura da etapa usa repr(), e nele a ordem das chaves conta."""
    frente = [k for k in ("modo", "origem", "voz_id", "idioma", "idioma_falado", "idioma_voz") if k in vc]
    return {k: vc[k] for k in [*frente, *(k for k in vc if k not in frente)]}


def acertar(entrada: dict, texto: str | None = None) -> None:
    """Aplica a regra no voz_cfg do projeto. Só mexe quando o resultado muda: voz_cfg entra na assinatura da etapa Voz
    (projeto.CAMPOS), e uma chave a mais num projeto que já estava certo mandaria narrar e produzir tudo de novo. Por
    isso idioma_voz só fica gravado na persona (voz de outro idioma); com a voz do idioma do roteiro o voz_cfg sai com
    as mesmas chaves de sempre, e escolher outra voz e voltar para a primeira não refaz a narração."""
    vc = entrada.get("voz_cfg")
    if not isinstance(vc, dict):
        return
    # projeto de antes da regra não tem idioma_voz: o idioma gravado ali era o da voz. "auto" e vazio não dizem nada
    bruto = vc["idioma_voz"] if "idioma_voz" in vc else vc.get("idioma")
    da_voz = str(bruto).strip() if _codigo(bruto) else None
    cod = do_roteiro(entrada, texto)
    novo = dict(vc)
    if cod:
        atual = _codigo(vc.get("idioma") or "pt")  # sem idioma gravado o motor já fala português (narracao.pedido_omnivoice)
        if atual and atual != cod:  # "auto" fica: o motor e o Whisper descobrem pelo próprio texto
            novo["idioma"] = cod
        novo.pop("idioma_falado", None)  # a fala é a do roteiro
        if da_voz and _codigo(da_voz) != cod:  # voz de outro idioma: sotaque de propósito, a revisão não reprova por isso
            novo["idioma_voz"] = da_voz
            rev = vc.get("revisao") or {}
            if not rev.get("voz_com_sotaque"):  # sem revisão gravada vale o padrão da produção: revisar e refazer ligados
                novo["revisao"] = {"revisar": True, "refazer_sozinho": True, **rev, "voz_com_sotaque": True}
        else:
            _sem_persona(novo)
    elif "idioma_voz" in vc:  # não dá para saber o idioma do roteiro: a voz escolhida continua de pista, como antes da regra
        _sem_persona(novo)
        if da_voz:
            novo["idioma"] = da_voz
    if novo != vc:
        entrada["voz_cfg"] = novo = _na_ordem(novo)
    painel = entrada.get("voz_painel")
    if isinstance(painel, dict) and novo.get("idioma") and painel.get("idioma") != novo["idioma"]:
        entrada["voz_painel"] = {**painel, "idioma": novo["idioma"]}  # as telas releem o idioma daqui
