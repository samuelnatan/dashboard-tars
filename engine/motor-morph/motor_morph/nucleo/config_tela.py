# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""O que a tela pode gravar no config.json (fora do git): a tabela das chaves editáveis, os segredos que nunca voltam
inteiros para a tela e a gravação sob trava. Mora no núcleo: a rota /api/config (web.py), o "Pegar leve neste PC"
(perfil_maquina) e o relatório do PC (relatorio_pc) usam daqui, sem o núcleo depender do servidor."""
from __future__ import annotations

from pathlib import Path

from .config import cfg
from .util import RAIZ, ler_json

MODELOS_CLAUDE = ("fable", "sonnet", "opus", "haiku")
# outras IAs; "claude" = o modelo padrão do Claude; "agente" = IA guia conectada pelo MCP (caminho do Antigravity)
MODELOS_IA = MODELOS_CLAUDE + ("claude", "codex", "antigravity", "opencode", "openai", "openrouter", "local", "agente")
CONFIG_EDITAVEL = {"pixabay_chave": str, "pexels_chave": str, "openai_chave": str, "groq_chave": str, "ai33_chave": str, "heygen_chave": str,
                   "pasta_musicas": str, "juiz_visual": bool, "navegador_aceite": bool, "navegador_pausado": bool, "navegador_verificacao": str, "youtube": bool, "pasta_downloads": str,
                   "youtube_modo": ("cc", "fair_use"), "imagem_ia": ("auto", "pollinations", "flow", "chatgpt", "openai", "gemini", "externo", "desligado"), "video_ia": ("desligado", "externo"),
                   "openai_qualidade_imagem": ("low", "medium", "high"), "vozlab_motor": ("omnivoice", "voicebox"),
                   "modelo_llm": MODELOS_CLAUDE, "modelo_roteiro": ("",) + MODELOS_IA, "modelo_direcao": ("",) + MODELOS_IA,
                   "modelo_avaliacao": ("",) + MODELOS_CLAUDE + ("agente",), "edge_voz": str, "estilos_motion_dir": str,
                   "openrouter_chave": str, "local_llm_url": str, "openai_modelo": str, "openrouter_modelo": str, "local_modelo": str, "opencode_modelo": str, "antigravity_modelo": str,
                   "guias_escrita_dir": str, "gemini_chave": str, "gemini_modelo_imagem": str,
                   # tela 29: lista de IAs por função (principal, reservas); ia_diretor vazio = diretor desligado
                   **{f"ia_{a}": list for a in ("escrita", "direcao", "motion", "busca", "visao", "mimico", "diretor")},
                   "ia_preset": ("pre_selecionado", "tudo_claude", "economizar", "economica", "personalizado"),
                   "modelo_pela_tarefa": bool,  # tarefa simples no modelo leve, produção no mais forte (llm.pela_tarefa)
                   "roteiro_modelo_fixo": ("", "claude-sonnet-5-5"),  # chave da tela Inteligência: roteiro do vídeo longo sempre no Sonnet ("" = a lista da tela)
                   # Vozes por API (17/11): Fish Audio e ElevenLabs; o motor padrão vale para projeto sem escolha
                   "fish_chave": str, "fish_modelo": ("s1", "s2-pro", "s2.1-pro", "s2.1-pro-free", "drama-3"), "fish_ate": str,
                   "eleven_chave": str, "eleven_modelo": ("eleven_multilingual_v2", "eleven_v3", "eleven_flash_v2_5", "eleven_turbo_v2_5"),
                   "google_tts_chave": str,  # voz do Google (04/12/2026): chave de API da conta Google Cloud
                   "voz_motor": ("vozlab", "fish", "elevenlabs", "google_tts", "edge", "gemini_tts"),
                   "whisper_modelo": str,  # placa de 4 GB precisa trocar para o modelo pequeno pela tela
                   "perfil_maquina_em": str,  # quando o "Pegar leve neste PC" foi aplicado (rotas_perfil.py)
                   # bancos que a busca já usava e só dava para configurar editando o config.json (checagem das APIs, 01/12)
                   "unsplash_chave": str, "europeana_chave": str, "mapillary_chave": str, "openverse_id": str, "openverse_segredo": str, "wikimedia_contato": str}
CHAVES = ("pixabay_chave", "pexels_chave", "openai_chave", "groq_chave", "ai33_chave", "heygen_chave", "openrouter_chave", "gemini_chave",
          "fish_chave", "eleven_chave", "google_tts_chave", "unsplash_chave", "europeana_chave", "mapillary_chave", "openverse_segredo")  # segredos: nunca voltam para a tela

def salvar(d: dict) -> None:
    """Grava só as chaves permitidas em config.json. Chave vazia não apaga a existente; valor fora da tabela é ValueError."""
    from .llm import PRESETS
    from .util import gravar_json, trava_arquivo
    arq = RAIZ / "config.json"
    with trava_arquivo(arq):  # ler-alterar-gravar sob trava: dois processos não pisam um no outro
        _gravar_travado(d, arq, PRESETS, gravar_json)
    cfg.cache_clear()


def _gravar_travado(d: dict, arq: Path, PRESETS: dict, gravar_json) -> None:
    atual = ler_json(arq, {}) or {}
    for k, tipo in CONFIG_EDITAVEL.items():
        if k not in d:
            continue
        v = d[k]
        if tipo is bool:
            atual[k] = bool(v)
        elif tipo is list:
            v = [v] if isinstance(v, str) else list(v or [])
            if any(x not in MODELOS_IA for x in v):
                raise ValueError(f"IA desconhecida em {k}.")
            atual[k] = list(dict.fromkeys(v))[:3]
        elif isinstance(tipo, tuple):
            if v not in tipo:
                raise ValueError(f"Valor inválido para {k}.")
            if k == "voz_motor" and v == "edge":  # voz padrão da nuvem: só onde o pacote existe, como na escolha do projeto
                from .voz.narracao import edge_liberada
                if motivo := edge_liberada():
                    raise ValueError(motivo.split(": ", 1)[-1])
            atual[k] = v
        else:
            v = str(v or "").strip()[:300]
            if k in CHAVES and not v:
                continue
            atual[k] = v
    if d.get("ia_preset") in PRESETS:  # predefinição da tela 29: grava a lista de cada função ("personalizado" = as listas enviadas)
        atual.update({f"ia_{a}": v for a, v in PRESETS[d["ia_preset"]].items()})
    if d.get("remover_chave") in CHAVES:
        atual[d["remover_chave"]] = ""
    gravar_json(arq, atual)
