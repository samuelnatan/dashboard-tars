# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Área ÁUDIO E LEGENDAS (etapa 5): rotas /api/audio/... e campos novos.

- A02 efeitos sonoros: sons que o usuário importa para <projeto>/efeitos, com fonte e licença registradas, e o
  desenho de som automático ("auto", ligado por padrão): sons sintetizados na GPU (gpu/sons_gpu.py, motor_morph/nucleo/producao/sons.py).
  O início de cada efeito segue a nota "Impacto sonoro alinhado à ação": início = instante da ação − tempo até o impacto.
- A03 legendas: estado do alinhamento por palavra (destaque por palavra exige tempos reais, não estimados).
- A04 busca automática de música: Incompetech (motor_morph/nucleo/producao/musica_online.py), 1 faixa nova por vez, crédito CC BY 4.0.
"""
from __future__ import annotations

import base64
import re
import time
import wave
from pathlib import Path

from ..producao.montagem import CLIMAS
from ..util import PASTA_GUIAS, PROGRAMA, RAIZ, gravar_json, guia_pacote, ler_json, run_ffmpeg

EXT_EFEITO = (".wav", ".mp3", ".ogg", ".flac", ".m4a")
# guias de guias/som (vão no pacote: a cópia de fora deixou de ser lida, 04/12)
NOTA_IMPACTO = guia_pacote("som/impacto.md")
GUIA_SOM = guia_pacote("som/ritmo-e-silencio.md")
BUSCA_MUSICA = ("Busca automática ativa: baixa 1 faixa nova do Incompetech (Kevin MacLeod, licença CC BY 4.0) quando o clima tem "
                "menos de 3 faixas ou quando \"Buscar faixa nova na internet\" está ligado. O crédito vai para os créditos do vídeo.")
NOME_OK = re.compile(r"[\w\-]{1,60}\.(wav|mp3|ogg|flac|m4a)")


# ---------------- campos do projeto ----------------
def campos(d: dict, out: dict) -> None:
    """Validação na fronteira dos campos novos da área (o web.py já validou os campos antigos)."""
    if "legenda_cfg" in d and "legenda_cfg" in out:
        c = dict(d["legenda_cfg"] or {})
        out["legenda_cfg"]["max_linhas"] = 2 if c.get("max_linhas") == 2 else 1
        out["legenda_cfg"]["exportar_srt"] = bool(c.get("exportar_srt", True))
    if "musica_cfg" in d and "musica_cfg" in out:
        c = d["musica_cfg"] or {}
        out["musica_cfg"]["destacar_momentos"] = bool(c.get("destacar_momentos", False))
        out["musica_cfg"]["clima"] = c.get("clima") if c.get("clima") in CLIMAS else ""  # "" = Automático (pelo estilo)
        out["musica_cfg"]["buscar_nova"] = bool(c.get("buscar_nova", False))
    if "efeitos" in d:
        e = dict(d["efeitos"] or {})
        eventos = []
        for x in list(e.get("eventos") or [])[:200]:
            arq = str(x.get("arquivo") or "")
            if not NOME_OK.fullmatch(arq):
                raise ValueError(f"Efeito sonoro inválido: {arq[:60]}")
            eventos.append({"arquivo": arq, "t": round(max(0.0, min(36000.0, float(x.get("t", 0)))), 3),
                            "ganho_db": max(-30.0, min(0.0, float(x.get("ganho_db", -12)))),
                            "funcao": str(x.get("funcao") or "").strip()[:120]})
        out["efeitos"] = {"ligado": bool(e.get("ligado")), "auto": bool(e.get("auto", True)),
                          "eventos": sorted(eventos, key=lambda v: v["t"])}


# ---------------- efeitos sonoros (A02) ----------------
def _pasta_ef(pasta: Path) -> Path:
    d = pasta / "efeitos"
    d.mkdir(exist_ok=True)
    return d


def medir_impacto(arq: Path, cache: Path) -> dict:
    """Primeiro impacto forte do efeito (não o pico mais alto do arquivo inteiro).
    shortcut: medido em numpy na CPU sobre o efeito curto (segundos de áudio, custo desprezível); passar para audio_gpu.py se virar lote."""
    import numpy as np
    wav = cache / (arq.stem + ".medir.wav")
    run_ffmpeg(["-i", str(arq), "-t", "20", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(wav)])  # só decodifica
    with wave.open(str(wav)) as w:
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    wav.unlink(missing_ok=True)
    return {"impacto_s": impacto(x, 16000), "duracao": round(len(x) / 16000, 3)}


def impacto(x, sr: int) -> float | None:
    """Envelope em janelas de 10 ms; o impacto é o primeiro ponto acima de metade do pico. Silêncio → None (não verificado)."""
    import numpy as np
    j = sr // 100
    n = len(x) // j
    if n == 0:
        return None
    env = np.abs(x[: n * j]).reshape(n, j).max(1)
    if env.max() < 0.01:
        return None
    return round(int(np.argmax(env >= env.max() * 0.5)) * j / sr, 3)


def _biblioteca(pasta: Path) -> list[dict]:
    reg = ler_json(_pasta_ef(pasta) / "biblioteca.json", {})
    return [{"arquivo": f.name, **reg.get(f.name, {"fonte": "", "licenca": "", "impacto_s": None})}
            for f in sorted(_pasta_ef(pasta).iterdir()) if f.suffix.lower() in EXT_EFEITO]


def _importar_efeito(pasta: Path, d: dict) -> dict:
    nome = re.sub(r"[^\w\-]+", "_", Path(str(d.get("nome") or "efeito")).stem)[:50] or "efeito"
    ext = Path(str(d.get("nome") or "")).suffix.lower()
    if ext not in EXT_EFEITO:
        raise ValueError(f"Formato não aceito ({', '.join(EXT_EFEITO)}).")
    fonte, licenca = str(d.get("fonte") or "").strip()[:200], str(d.get("licenca") or "").strip()[:120]
    if not fonte or not licenca:
        raise ValueError("Informe a fonte e a licença do efeito (sem isso ele não entra no vídeo).")
    conteudo = base64.b64decode(str(d.get("dados") or ""), validate=True)
    if not 200 < len(conteudo) <= 15 * 2**20:
        raise ValueError("Arquivo vazio ou maior que 15 MB.")
    pe = _pasta_ef(pasta)
    alvo = pe / (nome + ext)
    alvo.write_bytes(conteudo)
    try:
        med = medir_impacto(alvo, pe)
    except Exception:
        alvo.unlink(missing_ok=True)
        raise ValueError("Não consegui ler esse áudio.")
    reg = ler_json(pe / "biblioteca.json", {})
    reg[alvo.name] = {"fonte": fonte, "licenca": licenca, **med, "importado": time.strftime("%Y-%m-%d %H:%M")}
    gravar_json(pe / "biblioteca.json", reg)
    return {"arquivo": alvo.name, **reg[alvo.name]}


def _remover_efeito(pasta: Path, arquivo: str) -> dict:
    if not NOME_OK.fullmatch(arquivo):
        raise ValueError("Efeito inválido.")
    pe = _pasta_ef(pasta)
    (pe / arquivo).unlink(missing_ok=True)
    reg = ler_json(pe / "biblioteca.json", {})
    reg.pop(arquivo, None)
    gravar_json(pe / "biblioteca.json", reg)
    return {"ok": True}


def plano_efeitos(pasta: Path, eventos: list[dict]) -> list[dict]:
    """Eventos com início calculado pelo impacto, fonte/licença e situação (o que impede cada um de entrar)."""
    bib = {b["arquivo"]: b for b in _biblioteca(pasta)}
    out = []
    for e in eventos:
        b = bib.get(e["arquivo"])
        imp = (b or {}).get("impacto_s")
        ini = round(e["t"] - imp, 3) if imp is not None else None
        prob = ("arquivo não está mais na pasta de efeitos" if not b else
                "impacto não verificado (som silencioso ou ilegível)" if imp is None else
                "começaria antes do vídeo: ajuste o instante ou recorte o som" if ini < 0 else
                "sem fonte/licença" if not (b.get("fonte") and b.get("licenca")) else "")
        out.append({**e, "inicio_s": ini, "impacto_s": imp, "fonte": (b or {}).get("fonte"), "licenca": (b or {}).get("licenca"),
                    "problema": prob})
    return out


SCHEMA_SFX = {"type": "object", "properties": {"eventos": {"type": "array", "items": {"type": "object", "properties": {
    "arquivo": {"type": "string"}, "t": {"type": "number"}, "ganho_db": {"type": "number"}, "funcao": {"type": "string"}},
    "required": ["arquivo", "t", "ganho_db", "funcao"]}}}, "required": ["eventos"]}


def _secao(md: str, titulo: str) -> str:
    m = re.search(rf"^## {re.escape(titulo)}\n(.*?)(?=^## |\Z)", md, re.S | re.M)
    return m.group(1).strip() if m else ""


def _sugerir_efeitos(pasta: Path) -> dict:
    """Plano de efeitos com moderação: a IA escolhe poucos momentos de ação e usa SÓ os sons importados."""
    from ..llm import perguntar
    bib = [b for b in _biblioteca(pasta) if b.get("fonte") and b.get("licenca") and b.get("impacto_s") is not None]
    if not bib:
        raise ValueError("Importe ao menos um efeito com fonte e licença (pasta de efeitos do projeto) antes de sugerir.")
    cenas = ler_json(pasta / "direcao" / "cenas.json")
    if not cenas:
        raise ValueError("Faça a direção visual antes: os efeitos seguem as ações das cenas.")
    guias, partes = [], []
    if NOTA_IMPACTO.exists():
        partes.append(NOTA_IMPACTO.read_text(encoding="utf-8"))
        guias.append(str(NOTA_IMPACTO))
    if GUIA_SOM.exists():
        md = GUIA_SOM.read_text(encoding="utf-8")
        if GUIA_SOM.is_relative_to(PASTA_GUIAS):  # o do pacote já é só o essencial: vai inteiro
            partes.append(md)
            guias.append(str(GUIA_SOM))
        else:
            partes.append("\n\n".join(s for s in (_secao(md, "Sound as pacing"), _secao(md, "Silence engineering")) if s))
            guias.append(f"{GUIA_SOM} (seções Sound as pacing, Silence engineering)")
    lista_c = "\n".join(f"- cena {c['n']}: {c['ini']:.2f}–{c['fim']:.2f} s | {str(c.get('descricao') or '')[:160]} | fala: {str(c.get('fala') or '')[:160]}"
                        for c in cenas[:300])
    lista_s = "\n".join(f"- {b['arquivo']} (duração {b.get('duracao', '?')} s)" for b in bib)
    prompt = (f"Você planeja efeitos sonoros para um vídeo narrado. Regras:\n{chr(10).join(partes)}\n\n"
              "Use APENAS os arquivos listados. Coloque um efeito só onde há ação, impacto ou transição que o justifique; "
              "nunca em toda entrada de texto. No máximo um efeito a cada 20 s, em média. 't' é o instante da ação em segundos "
              "(dentro da cena). 'ganho_db' entre -24 e -6 (relativo à voz em 0; a fala precisa continuar clara). "
              "'funcao' explica em poucas palavras por que o som está ali.\n\n"
              f"Cenas:\n{lista_c}\n\nEfeitos disponíveis:\n{lista_s}")
    r = perguntar(prompt, SCHEMA_SFX, etapa="efeitos_sonoros")
    nomes = {b["arquivo"] for b in bib}
    fim = float(cenas[-1]["fim"])
    ev = [{"arquivo": e["arquivo"], "t": round(float(e["t"]), 3), "ganho_db": max(-24.0, min(-6.0, float(e["ganho_db"]))),
           "funcao": str(e.get("funcao") or "")[:120]} for e in r.get("eventos", []) if e.get("arquivo") in nomes and 0 <= float(e["t"]) <= fim]
    gravar_json(_pasta_ef(pasta) / "sugestao.json", {"quando": time.strftime("%Y-%m-%d %H:%M:%S"), "guias_usados": guias, "eventos": ev})
    return {"eventos": plano_efeitos(pasta, ev), "guias_usados": guias}


# ---------------- estado da tela ----------------
def mixador_tem_efeitos() -> bool:
    """O mixador da GPU (gpu/audio_gpu.py) ainda não recebe efeitos: sem isso eles ficam pendentes, nunca 'aplicados'."""
    return "efeitos" in (PROGRAMA / "gpu" / "audio_gpu.py").read_text(encoding="utf-8")


def _estado(pasta: Path) -> dict:
    from ..projeto import Projeto
    e = Projeto(pasta).entrada
    t = ler_json(pasta / "tempos" / "tempos.json") or {}
    pal = t.get("palavras") or []
    est = sum(1 for w in pal if w.get("origem") == "estimada")
    sug = ler_json(pasta / "efeitos" / "sugestao.json", {}) if (pasta / "efeitos").exists() else {}
    return {"alinhamento": {"palavras": len(pal), "estimadas": est, "taxa_estimada": round(est / len(pal), 3)} if pal else None,
            "biblioteca_efeitos": _biblioteca(pasta),
            "eventos": plano_efeitos(pasta, (e.get("efeitos") or {}).get("eventos") or []),
            "mixador_efeitos": mixador_tem_efeitos(),
            "guias_usados": sug.get("guias_usados", []),
            "busca_musica": {"pendente": False, "motivo": BUSCA_MUSICA}}


def GET(partes, dados, h):
    if len(partes) == 4 and partes[:2] == ["api", "audio"] and partes[3] == "estado":
        return _estado(h._projeto(partes[2]))
    return None


def POST(partes, dados, h):
    if len(partes) != 4 or partes[:2] != ["api", "audio"]:
        return None
    pasta = h._projeto(partes[2])
    acao = partes[3]
    if acao == "importar-efeito":
        return _importar_efeito(pasta, dados)
    if acao == "remover-efeito":
        return _remover_efeito(pasta, str(dados.get("arquivo") or ""))
    if acao == "sugerir-efeitos":
        return _sugerir_efeitos(pasta)
    if acao == "plano-efeitos":
        out: dict = {}
        campos({"efeitos": {"ligado": True, "eventos": dados.get("eventos") or []}}, out)
        return {"eventos": plano_efeitos(pasta, out["efeitos"]["eventos"])}
    return None
