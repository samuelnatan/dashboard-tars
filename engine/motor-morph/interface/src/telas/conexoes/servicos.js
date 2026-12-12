// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// tabela de serviços copiada de motor_morph/web/estudio/telas/conexoes.js (GRUPOS): mesmos ids, testes, campos e links
// serviços: id, nome, descrição, testes (/api/config/testar), chave (config.json), extra (campos que não são chave), pendente
export const GRUPOS = [
  ["Grátis", [
    {id: "wikimedia", nome: "Wikimedia Commons", q: "fotos e vídeos de domínio público · não precisa de chave", testes: ["wikimedia"],
     extra: [["wikimedia_contato", "Contato do seu canal (e-mail ou página): identificado, sobe de 10 para 200 buscas por minuto", "sem contato"]]},
    {id: "pexels", nome: "Pexels", q: "fotos e vídeos de banco", chave: "pexels_chave", testes: ["pexels_foto", "pexels_video"], url: "https://www.pexels.com/api/"},
    {id: "pixabay", nome: "Pixabay", q: "fotos e vídeos de banco", chave: "pixabay_chave", testes: ["pixabay_foto", "pixabay_video"], url: "https://pixabay.com/api/docs/"},
    {id: "pollinations", nome: "Pollinations", q: "imagens geradas grátis · não precisa de chave", testes: ["pollinations"]},
    {id: "youtube", nome: "YouTube", q: "baixar trechos de vídeo", testes: ["youtube"]},
    {id: "unsplash", nome: "Unsplash", q: "fotos de banco · uso comercial livre", chave: "unsplash_chave", falta: "teste desta chave", url: "https://unsplash.com/developers"},
    {id: "europeana", nome: "Europeana", q: "acervo de museus da Europa · só o que permite uso comercial", chave: "europeana_chave", falta: "teste desta chave", url: "https://pro.europeana.eu/page/get-api"},
    {id: "openverse", nome: "Openverse", q: "fotos de licença aberta · funciona sem chave; com chave busca mais rápido", chave: "openverse_segredo", opcional: true, falta: "teste desta chave",
     url: "https://api.openverse.org/v1/", extra: [["openverse_id", "Id do aplicativo (vem junto com o segredo, que vai no campo da chave)", "sem id"]]},
    {id: "mapillary", nome: "Mapillary", q: "fotos de rua do lugar exato · crédito obrigatório", chave: "mapillary_chave", falta: "teste desta chave", url: "https://www.mapillary.com/dashboard/developers"},
    {id: "edge", nome: "Edge TTS", q: "narração na nuvem da Microsoft · não precisa de chave", falta: "teste da voz do Edge TTS",
     extra: [["edge_voz", "Voz do Edge TTS (ex.: pt-BR-FranciscaNeural)", "pt-BR-AntonioNeural"]]}]],
  ["No seu computador", [
    {id: "claude", nome: "Claude Code", q: "sua assinatura · roteiro, direção, conversa", testes: ["claude"], rot: "⟳ Conferir"},
    {id: "vozlab", nome: "Motor de voz do MOTOR MORPH", q: "narração na placa de vídeo", testes: ["vozlab"]},
    {id: "whisper", nome: "Whisper", q: "transcrição na placa de vídeo", testes: ["whisper"],
     extra: [["whisper_modelo", "Modelo do Whisper (placa de 4 GB: openai/whisper-small)", "openai/whisper-large-v3-turbo"]]},
    {id: "local", nome: "Modelo local", q: "Ollama / LM Studio · texto no seu PC", testes: ["local"], extra: [["local_llm_url", "Endereço", "http://127.0.0.1:11434/v1"], ["local_modelo", "Modelo", "qwen2.5:14b"]]},
    {id: "opencode", nome: "OpenCode", q: "o OpenCode Desktop do PC · com a conta e o modelo dele", testes: ["opencode"],
     extra: [["opencode_modelo", "Modelo (só os da sua conta)", "opencode/deepseek-v4.1-flash-free"]]},
    {id: "antigravity", nome: "Antigravity", q: "o Antigravity do PC · com a conta e o modelo dele (o esforço vem no nome)", testes: ["antigravity"],
     extra: [["antigravity_modelo", "Modelo (só os do plano da sua conta)", "o do programa"]]}]],
  ["Vozes por API", [
    {id: "fish", nome: "Fish Audio", q: "narração na nuvem com a voz da biblioteca · cobrado na sua conta (s2.1-pro-free é grátis)", chave: "fish_chave", testes: ["fish"], url: "https://fish.audio/app/api-keys/",
     extra: [["fish_modelo", "Modelo (s1, s2-pro, s2.1-pro, s2.1-pro-free, drama-3)", "s2.1-pro-free"], ["fish_ate", "Liberada até (AAAA-MM-DD; vazio = sem prazo)", "2026-11-29"]]},
    {id: "elevenlabs", nome: "ElevenLabs", q: "narração na nuvem com as vozes da sua conta · cobrado na sua conta", chave: "eleven_chave", testes: ["elevenlabs"], url: "https://elevenlabs.io/app/settings/api-keys",
     extra: [["eleven_modelo", "Modelo (eleven_multilingual_v2, eleven_v3, eleven_flash_v2_5, eleven_turbo_v2_5)", "eleven_multilingual_v2"]]},
    // aviso: a janela da chave mostra o cartão de cobrança (AvisoGoogle) e pede o "entendi" antes de salvar
    {id: "google_tts", nome: "Google Text-to-Speech", q: "narração na nuvem com as vozes do Google · cobrado na sua conta do Google Cloud", chave: "google_tts_chave", testes: ["google_tts"],
     url: "https://console.cloud.google.com/apis/credentials", aviso: "google"}]],
  ["Pagas (opcional)", [
    {id: "openai", nome: "OpenAI", q: "texto e imagens pela API oficial · cobrado na sua conta", chave: "openai_chave", testes: ["openai"], url: "https://platform.openai.com/api-keys",
     extra: [["openai_modelo", "Modelo de texto", "gpt-4.1"], ["openai_qualidade_imagem", "Qualidade da imagem (muda o custo)", "medium", ["low", "medium", "high"]]]},
    {id: "gemini", nome: "Gemini", q: "imagens, a Voz do Gemini e os tempos da legenda (Gemini Transcribe) · chave grátis do Google AI Studio; no plano grátis o Google usa o que recebe", chave: "gemini_chave", url: "https://aistudio.google.com/apikey",
     extra: [["gemini_modelo_imagem", "Modelo de imagem", "gemini-2.5-flash-image"]], testes: ["gemini"]},
    {id: "openrouter", nome: "OpenRouter", q: "texto por vários modelos · cobrado na sua conta", chave: "openrouter_chave", testes: ["openrouter"], url: "https://openrouter.ai/keys",
     extra: [["openrouter_modelo", "Modelo", "anthropic/claude-sonnet-4.5"]]},
    // o login é feito numa janela comum que o MOTOR MORPH abre (sem automação); "manual" = fora do Validar tudo
    {id: "flow", nome: "Google Flow", q: "sua conta · entre na janela que o MOTOR MORPH abre, não no seu navegador de sempre", testes: ["flow"],
     rot: "⟳ Conferir login", entrar: "entrar_flow", manual: true, site: "https://flow.google.com"},
    {id: "chatgpt", nome: "ChatGPT", q: "sua conta · entre na janela que o MOTOR MORPH abre, não no seu navegador de sempre", testes: ["chatgpt"],
     rot: "⟳ Conferir login", entrar: "entrar_chatgpt", manual: true, site: "https://chatgpt.com"},
    {id: "groq", nome: "Groq", q: "transcrição · a legenda no modo PC fraco (chave grátis)", chave: "groq_chave", testes: ["groq"], url: "https://console.groq.com/keys"},
    {id: "ai33", nome: "AI33", q: "voz · ligação ainda não construída", chave: "ai33_chave", testes: ["ai33"], pendente: true, url: "https://ai33.pro"},
    {id: "heygen", nome: "HeyGen", q: "avatares · ligação ainda não construída", chave: "heygen_chave", testes: ["heygen"], pendente: true, url: "https://app.heygen.com/settings?nav=API"}]]];

export const TODOS = GRUPOS.flatMap(g => g[1]);
export const S = Object.fromEntries(TODOS.map(s => [s.id, s]));
export const ROT_T = {pexels_foto: "fotos", pexels_video: "vídeos", pixabay_foto: "fotos", pixabay_video: "vídeos"};

// opções dos seletores de "Quem atende cada área", iguais às da tela atual; o 3º campo é a área que esta versão pode não ter
export const OPS = {
  imagem_ia: [["auto", "Automático: Flow → ChatGPT → Pollinations"], ["pollinations", "Pollinations (grátis)"], ["flow", "Google Flow (sua conta)"],
              ["chatgpt", "ChatGPT (sua conta)"], ["openai", "OpenAI (sua chave)"], ["gemini", "Gemini (sua chave)"],
              ["externo", "Extensão do navegador (sua conta nos sites)"], ["desligado", "Desligado"]],
  voz_motor: [["vozlab", "Local: OmniVoice na placa"], ["fish", "Fish Audio (API)"], ["elevenlabs", "ElevenLabs (API)"], ["google_tts", "Google Text-to-Speech (API)"], ["gemini_tts", "Gemini (grátis, chave do Google AI Studio)"], ["edge", "Edge TTS (nuvem)", "voz_nuvem"]],
  youtube: [["off", "Desligado"], ["cc", "Creative Commons primeiro; outros canais só na reserva (até 7 s, sem o áudio)"], ["fair_use", "Uso justo: até 7 s, sem o áudio, transformado"]],
  juiz_visual: [["true", "Claude olha as imagens"], ["false", "Desligado"]],
};

export const ALVOS = [["claude", "Claude Code", "sua assinatura · é quem conversa aqui"], ["codex", "Codex", "revisa o roteiro e pode operar o MOTOR MORPH"], ["antigravity", "Antigravity", "pode operar o MOTOR MORPH"]];
export const PEDIDO = "Conecte-se ao MOTOR MORPH (servidor MCP 'motor_morph'), leia as instruções com motor_morph_instrucoes e produza um vídeo sobre: ";
