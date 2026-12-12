// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api } from "../../api.js";
import { U } from "../../projeto.js";
import { fmt } from "./comum.js";

// o roteiro é guardado como texto corrido; os blocos são os parágrafos (como blocosDe em longo.js)
export const blocosDe = texto => String(texto || "").split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
export const juntar = blocos => blocos.map(b => String(b || "").trim()).filter(Boolean).join("\n\n");

// usa IA: a etapa roteiro entra na fila (mesma chamada de longo-escrever)
// 100% automático, na primeira escrita: o pedido segue até o vídeo; "Escrever de novo" para no roteiro
export const escreverRoteiro = (id, refazer, automatico) =>
  api(`/api/projetos/${U(id)}/etapa`, { ate: automatico && !refazer ? "miniatura" : "roteiro", refazer: !!refazer });
// gravar o texto já aprova o roteiro (mesma rota de longo-rt-salvar e longo-aprovar)
export const salvarRoteiro = (id, texto) => api(`/api/projetos/${U(id)}/roteiro`, { texto });

export function erroTamanho(texto) {
  const n = String(texto || "").trim().length;
  return n > 400000 ? `O roteiro tem ${fmt(n)} caracteres: o máximo é 400.000 (cerca de 6 h de narração).` : "";
}
export function avisoAlvo(texto, alvo) {
  const n = String(texto || "").trim().length;
  return alvo && (n > alvo * 1.5 || n < alvo * 0.5) ? `O texto tem ${fmt(n)} caracteres e o tamanho escolhido é ~${fmt(alvo)}. Salvar e aprovar assim mesmo?` : "";
}

// índices dos blocos que mudaram entre a versão salva e a versão em edição
export function mudancas(salvos, edicao) {
  const lista = [];
  for (let i = 0; i < Math.max(salvos.length, edicao.length); i++) {
    if ((salvos[i] || "") !== String(edicao[i] || "").trim()) lista.push(i);
  }
  return lista;
}

// voz: as mesmas leituras de longo.js (vozAtual, motorDe); sem escolha vale o padrão de Conexões
export const vozAtual = e => (e.voz_painel && e.voz_painel.voz_id) || (e.voz_cfg && e.voz_cfg.voz_id) || null;
export const motorDe = (e, padrao) => e.voz || padrao || "vozlab";
export function quemNarra(e, padrao) {
  if (e.audio_importado) return "pronta";
  const m = motorDe(e, padrao);
  return m === "edge" ? "nuvem" : ["fish", "elevenlabs", "google_tts", "gemini_tts"].includes(m) ? "api" : "motor";
}
export function notaQuem(e, padrao) {
  const q = quemNarra(e, padrao), m = motorDe(e, padrao);
  if (q === "pronta") return "Narração gravada ou gerada fora · entra no lugar da voz do MOTOR MORPH.";
  if (q === "nuvem") return "O texto do roteiro vai para um serviço da Microsoft pela internet · voz pronta, sem clonar · não usa a placa para narrar.";
  if (m === "fish") return "A Fish Audio narra na nuvem com a voz escolhida. Sem chave, sem crédito ou fora do prazo vira pendência; nunca troca de voz sozinho.";
  if (m === "elevenlabs") return "A ElevenLabs narra com uma voz da sua conta. Sem chave ou sem crédito vira pendência; nunca troca de voz sozinho.";
  if (m === "gemini_tts") return "O Gemini narra com uma voz pronta do Google, pela chave grátis do Google AI Studio (no plano grátis o Google usa o texto). Sem chave ou com a cota do dia no fim vira pendência; nunca troca de voz sozinho.";
  if (m === "google_tts") return "O Google narra com uma voz dele, cobrada na sua conta do Google Cloud. Sem chave, sem cobrança ativa ou no limite de uso vira pendência; nunca troca de voz sozinho.";
  return "Narra na sua placa de vídeo, sem internet, com a voz escolhida.";
}
export function nomeVoz(e, padrao) {
  const m = motorDe(e, padrao);
  if (e.audio_importado) return "Áudio importado";
  if (m === "edge") return "Voz da nuvem (Edge TTS)";
  if (m === "elevenlabs") return (e.voz_eleven || {}).nome ? `${e.voz_eleven.nome} (ElevenLabs)` : "";
  if (m === "google_tts") return (e.voz_google || {}).id ? `${e.voz_google.nome || e.voz_google.id} (Google)` : "";
  if (m === "gemini_tts") return (e.voz_gemini || {}).id ? `${e.voz_gemini.id} (Gemini)` : "";
  const n = (e.voz_painel || {}).voz_nome || vozAtual(e) || "";
  return n && m === "fish" ? `${n} (Fish Audio)` : n;
}
export const PROVEDOR = { vozlab_omnivoice: "OmniVoice na placa", fish_audio: "Fish Audio (API)", elevenlabs: "ElevenLabs (API)", google_tts: "Google (API)", gemini_tts: "Gemini (API)", edge_tts: "Edge TTS", importado: "áudio importado" };
export const amostraVoz = id => `/api/vozlab/profiles/${U(id)}/sample-audio`;
