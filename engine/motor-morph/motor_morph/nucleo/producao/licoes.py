# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Lições da produção: o MOTOR MORPH aprende com o próprio trabalho, não só com comentário.

Duas memórias, as duas desta instalação (fora do git, em biblioteca/):
1. `licoes/midia_recusada.json`: o material que a conferência da mídia recusou. Foto com marca, pessoa em destaque ou
   de má qualidade não volta em vídeo nenhum; foto recusada por LUGAR não volta nas cenas daquele lugar (a foto do povoado A
   recusada nas cenas do B continua valendo nas do A). O próximo vídeo do mesmo lugar não repete a
   busca errada nem gasta uma volta de conferência com a mesma foto.
2. As regras: quando o mesmo tipo de erro se repete no vídeo (REPETE ou mais), o resumo das trocas vai para o mesmo
   aprendizado dos comentários do dono (preferencias.aprender), que decide se vira uma regra de uma linha. A regra entra
   em todo pedido da etapa a qualquer IA e aparece como aviso APRENDI, para o dono desfazer se não concordar.
"""
from __future__ import annotations

import threading
import time
from collections import Counter

from ..util import RAIZ, gravar_json, ler_json, log

ARQ = RAIZ / "biblioteca" / "licoes" / "midia_recusada.json"
# defeito da própria imagem: não serve em cena nenhuma. "qualidade" saiu (10/12): ela inclui "não é foto do presente",
# que depende da cena, e a tapeçaria e as pinturas certas da batalha de 1066 sumiram de todo vídeo seguinte
DA_IMAGEM = ("marca", "pessoa")
REPETE = 3   # trocas pelo mesmo problema que fazem o vídeo virar lição
_TRAVA = threading.Lock()


def _plano(t) -> str:
    from ..midia.julgamento import _plano as plano
    return plano(t)


def _canal(canal) -> str:
    """Cada canal aprende sozinho (um canal não pode mexer no que o outro aprendeu). Vídeo
    sem canal tem a sua própria gaveta e não ensina nada aos canais."""
    from ..memoria_canal import _slug
    return _slug(canal) or "sem-canal"


def recusar(itens: list[tuple[str, str, str | None]], projeto: str = "", canal=None) -> None:
    """Guarda o material recusado, na gaveta do canal. `itens` = [(chave "provedor:id", "problema: motivo", lugar ou None)]."""
    novos = [(c, m, l) for c, m, l in itens if c and (m.split(":")[0] in DA_IMAGEM or (m.startswith("lugar") and l))]
    if not novos:
        return
    with _TRAVA:
        d = ler_json(ARQ, {}) or {}
        dc = d.setdefault("canais", {}).setdefault(_canal(canal), {})
        for chave, motivo, lugar in novos:
            onde = (dc.setdefault("global", {}) if motivo.split(":")[0] in DA_IMAGEM
                    else dc.setdefault("lugares", {}).setdefault(_plano(lugar), {}))
            onde[chave] = {"motivo": motivo[:160], "quando": time.strftime("%Y-%m-%d"), "projeto": projeto}
        ARQ.parent.mkdir(parents=True, exist_ok=True)
        gravar_json(ARQ, d)


_LIDO: list = [None, {}]  # (data do arquivo, conteúdo): a mídia pergunta a cada escolha de cena


def recusados(lugar=None, canal=None) -> set[str]:
    """O material que as produções anteriores DESTE canal recusaram: o de qualquer cena e o do lugar pedido."""
    quando = ARQ.stat().st_mtime if ARQ.exists() else 0
    if _LIDO[0] != quando:
        _LIDO[:] = [quando, ler_json(ARQ, {}) or {}]
    d = (_LIDO[1].get("canais") or {}).get(_canal(canal)) or {}
    glob = {k for k, v in (d.get("global") or {}).items() if str((v or {}).get("motivo", "")).split(":")[0] in DA_IMAGEM}  # sem as antigas de qualidade
    return glob | (set((d.get("lugares") or {}).get(_plano(lugar)) or {}) if lugar else set())


def da_conferencia(p, vereditos: dict) -> str | None:
    """O resumo das trocas deste vídeo vira (ou não) uma regra. Devolve a regra aprendida, se houve."""
    ruins = [v for v in vereditos.values()
             if v.get("veredito") in ("errado", "generico") and v.get("problema") not in (None, "nenhum")]
    conta = Counter(v["problema"] for v in ruins)
    repetidos = [k for k, n in conta.most_common() if n >= REPETE]
    if not repetidos:
        return None
    partes = [f"{conta[k]} por {k} (ex.: " + "; ".join(v["motivo"][:90] for v in ruins if v["problema"] == k)[:300] + ")"
              for k in repetidos[:3]]
    resumo = ("LIÇÃO DA PRODUÇÃO (o programa conferiu a mídia do próprio vídeo e trocou "
              f"{len(ruins)} de {len(vereditos)} imagens): " + " | ".join(partes))
    if not (getattr(p, "entrada", None) or {}).get("canal"):
        log("  lições: vídeo sem canal não vira regra (a lição de um vídeo solto não vale para os canais)")
        return None
    try:
        from ..preferencias import aprender
        r = aprender(resumo, p, so_alcance="canal")  # a lição da produção nunca vale para todos os canais
    except Exception as e:  # noqa: BLE001  sem a IA do aprendizado a produção segue; a lição fica para o próximo vídeo
        log(f"  lições: o aprendizado não respondeu ({str(e)[:100]})")
        return None
    if not r.get("gravou"):
        log(f"  lições: nada virou regra ({r.get('motivo')})")
        return None
    p.aviso("APRENDI", f"com as trocas deste vídeo ({r['etapa']}; {r['alcance']}): {r['regra']}. Para desfazer, apague a linha em "
            f"biblioteca/preferencias/{r['etapa']}.md")
    log(f"  lições: aprendi e já vale ({r['etapa']}; {r['alcance']}): {r['regra']}")
    return r["regra"]
