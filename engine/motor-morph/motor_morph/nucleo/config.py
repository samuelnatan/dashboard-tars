# PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
# SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
"""Configuração local. `config.json` (fora do git) sobrepõe os padrões abaixo."""
from __future__ import annotations

from .util import PROGRAMA, RAIZ, ler_json

PADRAO = {
    "modelo_llm": "sonnet",          # roteiro, direção e juiz visual
    "modelo_llm_rapido": "haiku",    # tarefas simples
    "roteiro_modelo_fixo": "",  # modelo fixo (nome completo) que escreve o roteiro do vídeo longo; "" = a escolha da tela
    "claude_exe": None,
    "vozlab_url": "http://127.0.0.1:17493",
    "vozlab_perfil": None,           # id do perfil de voz no VozLab (python -m motor_morph vozes)
    "vozlab_motor": "desligado",     # voz local removida (D-03)
    "vozlab_engine": None,           # só no modo "voicebox": None = motor padrão do perfil
    "edge_voz": "pt-BR-AntonioNeural",
    # o trabalho pesado vai para a placa de vídeo (na AMD, pelo PyTorch ROCm)
    "python_gpu": str(RAIZ / "runtime" / "venv_gpu" / "Scripts" / "python.exe"),
    # B18: o Whisper dos tempos das palavras (o único que este campo escolhe). A revisão da narração usa outro, menor,
    # dentro do motor de voz (Voz → Ajustes do motor, padrão "small"). Placa de 4 GB: 'openai/whisper-small' aqui também.
    "whisper_modelo": "openai/whisper-large-v3-turbo",
    "pexels_chave": "",
    "pixabay_chave": "",
    "wikimedia_contato": "",
    "mapillary_chave": "",
    "unsplash_chave": "",            # fotos do Unsplash (licença com uso comercial)
    "europeana_chave": "",           # acervo de museus da Europa (só o que tem reuso comercial)
    "openverse_id": "",              # chave do Openverse (id e segredo do aplicativo): com o e-mail confirmado, 100 buscas por minuto
    "openverse_segredo": "",           # foto de rua do lugar exato (Mapillary, CC BY-SA 4.0, crédito obrigatório)
    "voz_motor": "",           # motor padrão dos projetos sem escolha: vazio (o projeto escolhe), "fish", "elevenlabs", "google_tts", "gemini_tts" ou "edge"
    "fish_voz": "",                  # reference_id da voz oficial na conta Fish Audio (nunca clonada pelo programa)
    "fish_chave": "",                # voz na nuvem (Fish Audio): a chave da API
    "fish_modelo": "s2.1-pro-free",  # nome exato da documentação (s1, s2-pro, s2.1-pro, s2.1-pro-free, drama-3); outro nome cai calado no s2.1-pro pago
    "fish_ate": "",                  # AAAA-MM-DD: depois desse dia a Fish é recusada com pendência visível (vazio = sem prazo)         # e-mail ou página para a Wikimedia identificar o programa: com ele, 200 buscas por minuto; sem, 10
    "eleven_chave": "",              # voz na nuvem (ElevenLabs, API oficial): a chave da conta do usuário
    "eleven_modelo": "eleven_multilingual_v2",
    "google_tts_chave": "",          # voz na nuvem (Google Cloud Text-to-Speech, API oficial): a chave de API da conta do usuário
    "video_ia": "desligado",         # "externo" = vídeo gerado na conta do usuário pela fila (gasta créditos dele: Veo 3.1 Lite, 10 por vídeo em 12/11)
    "imagem_ia": "auto",             # auto = Flow → ChatGPT → Pollinations (o gerador local saiu em 04/12)
    "pasta_musicas": "",             # músicas locais com licença sua; vazio = sem trilha
    "volume_musica_db": -26,  # música de fundo bem baixa, abaixo da narração
    "limite_cpu_pct": 80,            # teto somado do MOTOR MORPH e do que ele abre (Chrome, FFmpeg, Node); 100 = sem teto
    "limite_ram_pct": 80,
    "nucleos_cpu": 0,                # prende o MOTOR MORPH e tudo que ele abre a este nº de núcleos do processador; 0 = sem trava (vale o teto acima)
    "modo_pc_fraco": False,          # o instalador liga num PC sem placa compatível: grava no processador, em 2 núcleos (pc_fraco.py)
    "juiz_visual": True,
    "juiz_gpu": True,                # SigLIP na GPU dá nota às candidatas; o Claude só vê os casos duvidosos
    # YouTube (yt-dlp): só vídeos Creative Commons ou de canais que você liberar (ex.: "@SeuCanal")
    "youtube": True,
    "youtube_modo": "cc",            # "cc" = Creative Commons primeiro, outros canais só na reserva | "fair_use" = qualquer vídeo, transformado (sem áudio original), ≤7 s, até 4 trechos por vídeo, creditado
    "youtube_canais_permitidos": [],
    "youtube_js_runtime": None,      # None = usa um Node já instalado (ex.: o do Pinokio)
    "max_paralelo_midia": 3,
    # motion: cenas novas que a IA pode criar por vídeo seguindo a receita do estilo (0 = só reutilizar, custo zero)
    "motion_novas_max": 2,
    # "modelo_motion_nova" (opcional): força o modelo das cenas novas de motion; sem ele vale a IA do Motion (tela Inteligência)
}


def exemplo() -> dict:
    """B17 (Beta): o config.exemplo.json é o PADRAO (sem o caminho do Python, que é de cada máquina).
    testes/test_config_exemplo.py confere; para regravar: .venv\\Scripts\\python.exe -m motor_morph.nucleo.config"""
    return {k: v for k, v in PADRAO.items() if k != "python_gpu"}


_LIDO: dict = {}


def cfg() -> dict:
    """Relê o config.json quando ele muda (hora e tamanho): a troca feita na tela vale na hora até na produção que já
    está rodando em outro processo (14/11: com o cache eterno, a produção aberta seguia no modelo antigo)."""
    arq = RAIZ / "config.json"
    try:
        st = arq.stat()
        marca = (str(arq), st.st_mtime_ns, st.st_size)
    except OSError:
        marca = (str(arq), None, None)
    if _LIDO.get("marca") != marca:
        c = dict(PADRAO)
        c.update(ler_json(arq, {}) or {})
        if c.get("imagem_ia") == "local":  # o gerador de imagem local saiu (04/12): config antiga volta ao automático em todo leitor
            c["imagem_ia"] = "auto"
        _LIDO.update(marca=marca, c=c)
    return _LIDO["c"]


cfg.cache_clear = _LIDO.clear  # quem grava o config.json continua limpando na hora


def cortes() -> dict:
    """Cortes da versão distribuída: {"fora": ["shorts", "cortes", "mimico"], "estilos": [[id, grupo], ...]}, lidos do
    beta_cortes.json que só o empacotador escreve (ferramentas/montar_beta.py). Sem o arquivo o programa está inteiro."""
    return ler_json(PROGRAMA / "beta_cortes.json", {}) or ler_json(RAIZ / "beta_cortes.json", {}) or {}


if __name__ == "__main__":
    import json
    (PROGRAMA / "config.exemplo.json").write_text(json.dumps(exemplo(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
