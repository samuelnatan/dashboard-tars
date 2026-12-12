# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Voz (telas 37 e 38 da interface nova): ajustes do motor OmniVoice e voz clonada salva na biblioteca.

- GET  /api/voz-motor/ajustes             valores em uso e de fábrica (texto_longo.json, inclusive revisao_whisper)
- POST /api/voz-motor/ajustes             {campos}: grava só as chaves da lista AJUSTES, dentro dos limites
- POST /api/voz-motor/ajustes/restaurar   tira essas chaves do arquivo (voltam os valores de fábrica)
- POST /api/voz-motor/salvar-clone        {ref_id, nome, texto, idioma}: o áudio enviado vira voz própria da biblioteca
- POST /api/voz-motor/salvar-descrita     {job, descricao, idioma}: o teste de "criar por descrição" vira voz própria
- GET  /api/voz-motor/arquivos[/<id>]     áudios já enviados (Meus arquivos) e o WAV de cada um
- POST /api/voz-motor/transcrever         {ref_id, idioma}: o Whisper (na placa) escreve o que é falado no áudio enviado
"""
from __future__ import annotations

import time

from ...nucleo.util import gravar_json, ler_json, slug

# (grupo ou None, chave, tipo, mínimo, máximo); revisao_whisper.modelo é escolha de lista.
# max_chunk_chars fica fora: o painel divide sempre em até 220 caracteres (painel._executar), o ajuste não mudaria nada.
AJUSTES = [(None, "min_chunk_chars", int, 1, 219), (None, "empacotar_frases", bool, 0, 1),
           ("pausas_ms", "oracao", int, 0, 3000), ("pausas_ms", "frase", int, 0, 3000), ("pausas_ms", "paragrafo", int, 0, 3000),
           ("volume", "target_lufs", float, -30, -10), ("volume", "max_gain_db", float, 0, 20), ("volume", "max_dbtp", float, -6, 0),
           ("emendas", "crossfade_ms", int, 0, 200), ("emendas", "trim_margin_ms", int, 0, 500), ("emendas", "trim_threshold_db", float, -80, -20),
           ("revisao_whisper", "max_tentativas_extra", int, 0, 5), ("revisao_whisper", "cobertura_min", float, 0.1, 1.0),
           ("revisao_whisper", "cobertura_max", float, 1.0, 3.0), ("revisao_whisper", "multiplo_desvio", float, 1.0, 5.0),
           ("revisao_whisper", "wer_idioma", float, 0.1, 1.0)]
MODELOS_WHISPER = ("tiny", "base", "small", "medium")


def _valores(cfg: dict) -> dict:
    from ...nucleo.voz.omnivoice.revisao import config_revisao
    rev = config_revisao(cfg)
    out = {}
    for g, k, *_ in AJUSTES:
        out[f"{g}.{k}" if g else k] = (rev if g == "revisao_whisper" else cfg.get(g, {}) if g else cfg).get(k)
    out["revisao_whisper.modelo"] = rev.get("modelo")
    return out


def ajustes() -> dict:
    from ...nucleo.voz.omnivoice.texto_longo_defaults import DEFAULT_CONFIG, load_texto_longo_config
    return {"atual": _valores(load_texto_longo_config()), "fabrica": _valores(DEFAULT_CONFIG)}


def _arquivo():
    from ...nucleo.voz.omnivoice.texto_longo_defaults import get_user_config_path
    arq = get_user_config_path()
    return arq, ler_json(arq, {}) or {}


def salvar(campos: dict) -> dict:
    arq, atual = _arquivo()
    for g, k, tipo, lo, hi in AJUSTES:
        nome = f"{g}.{k}" if g else k
        if nome not in campos:
            continue
        if tipo is bool and not isinstance(campos[nome], bool):  # "0" viraria True: ligado/desligado chega como true/false
            raise ValueError(f"{nome}: use ligado (true) ou desligado (false).")
        try:
            v = tipo(campos[nome])
        except (TypeError, ValueError):
            raise ValueError(f"{nome}: número inválido.")
        if not lo <= v <= hi:
            raise ValueError(f"{nome}: use um valor entre {lo} e {hi}.")
        (atual.setdefault(g, {}) if g else atual)[k] = v
    if "revisao_whisper.modelo" in campos:
        if campos["revisao_whisper.modelo"] not in MODELOS_WHISPER:
            raise ValueError("Modelo do Whisper inválido.")
        atual.setdefault("revisao_whisper", {})["modelo"] = campos["revisao_whisper.modelo"]
    arq.parent.mkdir(parents=True, exist_ok=True)
    gravar_json(arq, atual)
    return ajustes()


def restaurar() -> dict:
    arq, atual = _arquivo()
    for g, k, *_ in AJUSTES:
        (atual.get(g) or {}).pop(k, None) if g else atual.pop(k, None)
    (atual.get("revisao_whisper") or {}).pop("modelo", None)
    atual = {k: v for k, v in atual.items() if v != {}}
    if arq.exists():
        gravar_json(arq, atual)
    return ajustes()


def salvar_clone(d: dict) -> dict:
    from ...nucleo.voz.omnivoice import painel, vozes
    ref = str(d.get("ref_id") or "")
    audio = painel.caminho_referencia_avulsa(ref)
    if not audio:
        raise ValueError("Envie o áudio da voz primeiro.")
    nome = str(d.get("nome") or "").strip()[:60]
    texto = str(d.get("texto") or "").strip()[:2000]
    if not nome or not texto:
        raise ValueError("Dê um nome à voz e escreva o que é falado no áudio (a transcrição).")
    idioma = str(d.get("idioma") or "pt")[:5]
    v = vozes.registrar_propria(f"motor_morph_{slug(nome, 30)}_{ref[:6]}", nome, audio, texto, idioma)
    return {"ok": True, "voz": {"id": v["id"], "name": v["name"]}}


def salvar_descrita(d: dict) -> dict:
    """Criar por descrição (t37): o teste ouvido (job pronto do painel) vira a referência de uma voz própria.
    O texto do teste é curto (até 200 caracteres), então o painel guarda ele inteiro: é a transcrição exata."""
    from pathlib import Path
    from ...nucleo.voz.omnivoice import painel, vozes
    job = str(d.get("job") or "")
    t, wav = painel._trabalhos.get(job) or {}, painel.arquivo(job)
    if t.get("modo") != "design" or t.get("situacao") != "pronto" or not wav:
        raise ValueError("Ouça a voz descrita primeiro (▶ Ouvir) e espere o teste ficar pronto.")
    desc = str(d.get("descricao") or "").strip()[:200]
    if not desc:
        raise ValueError("Descreva a voz.")
    nome = desc[:60]
    v = vozes.registrar_propria(f"motor_morph_{slug(nome, 30)}_{job[:6]}", nome, Path(wav), t["texto"], str(d.get("idioma") or "pt")[:5], descricao=desc)
    return {"ok": True, "voz": {"id": v["id"], "name": v["name"]}}


def transcrever(d: dict) -> dict:
    """Clonar (t37): o Whisper ouve o áudio enviado e escreve o que é falado. Na placa de vídeo (tempos.reconhecer →
    rodar_gpu, com a trava da placa); o mesmo áudio não é ouvido duas vezes (guarda em cache)."""
    from ...nucleo.voz.omnivoice import painel
    from ...nucleo.voz.tempos import reconhecer
    from ...nucleo.util import RAIZ, ler_json
    ref = str(d.get("ref_id") or "")
    audio = painel.caminho_referencia_avulsa(ref)
    if not audio:
        raise ValueError("Envie o áudio da voz primeiro.")
    idioma = str(d.get("idioma") or "pt")[:5]
    destino = RAIZ / "cache" / "omnivoice_transcricoes" / f"{ref}_{idioma}.json"
    destino.parent.mkdir(parents=True, exist_ok=True)
    palavras = (ler_json(destino) or {}).get("palavras") if destino.exists() else None
    if palavras is None:
        palavras = reconhecer(audio, destino, idioma)
    return {"texto": " ".join(p["t"] for p in palavras).strip(), "palavras": len(palavras)}


def arquivos() -> dict:
    """Meus arquivos (t37): os áudios já enviados (cache de referências avulsas), do mais novo ao mais velho."""
    import soundfile as sf
    from ...nucleo.voz.omnivoice import painel
    out = []
    for a in sorted(painel._pasta("omnivoice_referencias_avulsas").glob("avulsa_*.wav"), key=lambda a: a.stat().st_mtime, reverse=True)[:60]:
        try:
            dur = round(sf.info(str(a)).duration, 2)
        except Exception:
            continue  # arquivo estragado não entra na lista
        out.append({"id": a.stem[7:], "duracao_s": dur, "quando": time.strftime("%d/%m %H:%M", time.localtime(a.stat().st_mtime))})
    return {"arquivos": out}


def GET(partes, dados, h):
    if partes == ["api", "voz-motor", "ajustes"]:
        return ajustes()
    if partes == ["api", "voz-motor", "arquivos"]:
        return arquivos()
    if partes == ["api", "voz-motor", "ritmo"]:  # caracteres por minuto da voz (a mesma conta da etapa Tamanho)
        from ...nucleo.producao.roteiro import chars_por_minuto
        v = str(dados.get("voz") or "")
        return {"cpm": round(chars_por_minuto({"voz_cfg": {"voz_id": v}} if v else {}), 1)}
    if partes[:3] == ["api", "voz-motor", "arquivos"] and len(partes) == 4:
        from ...nucleo.voz.omnivoice import painel
        from ...nucleo.servidor.rotas_chat import _enviar
        a = painel.caminho_referencia_avulsa(partes[3])
        if not a:
            raise ValueError("Áudio não encontrado.")
        _enviar(h, a.read_bytes(), "audio/wav")
        return True
    return None


def POST(partes, dados, h):
    if partes == ["api", "voz-motor", "ajustes"]:
        return salvar(dados.get("campos") or {})
    if partes == ["api", "voz-motor", "ajustes", "restaurar"]:
        return restaurar()
    if partes == ["api", "voz-motor", "salvar-clone"]:
        return salvar_clone(dados)
    if partes == ["api", "voz-motor", "salvar-descrita"]:
        return salvar_descrita(dados)
    if partes == ["api", "voz-motor", "transcrever"]:
        return transcrever(dados)
    return None
