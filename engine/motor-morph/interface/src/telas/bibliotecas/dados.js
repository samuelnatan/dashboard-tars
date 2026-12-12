// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api } from "../../api.js";

export const U = encodeURIComponent;

// nomes internos sem acento (os mesmos da tela atual)
export const NOME_SOM = { estatica: "estática", digitar: "digitação" };

export const lerSons = () => api("/api/sons");
export const lerMusicas = () => api("/api/musicas");
export const conferirRepos = () => api("/api/repos/conferir");
export const usarSeu = (arquivo, projeto) => api(`/api/sons/seus/${U(arquivo)}/usar`, { projeto });

// a lista de projetos pode vir solta ou dentro de "projetos"
export async function lerProjetos() {
  const r = await api("/api/projetos");
  return Array.isArray(r) ? r : (r && r.projetos) || [];
}

// a rota de envio recebe o arquivo em base64 dentro do JSON, como na tela atual
function emBase64(f) {
  return new Promise((ok, erro) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] || "");
    r.onerror = () => erro(new Error("Não deu para ler o arquivo."));
    r.readAsDataURL(f);
  });
}

export async function enviarSom(arquivo, fonte, licenca) {
  const dados = await emBase64(arquivo);
  return api("/api/sons/enviar", { nome: arquivo.name, dados, fonte, licenca });
}

// o efeito é criado na placa na 1ª vez: a resposta é o áudio, ou {erro}
export async function urlEfeito(nome) {
  const r = await fetch(`/api/sons/${U(nome)}/previa.wav`);
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.erro || r.statusText || `erro ${r.status}`);
  }
  return URL.createObjectURL(await r.blob());
}

export const urlSeu = arquivo => `/api/sons/seus/${U(arquivo)}`;
export const urlMusica = caminho => "/api/musica?caminho=" + U(caminho);

export function tempo(s) {
  const n = Number(s);
  if (s == null || !Number.isFinite(n)) return "—";
  const r = Math.max(0, Math.round(n));
  return Math.floor(r / 60) + ":" + String(r % 60).padStart(2, "0");
}

export const numero = n => Number(n || 0).toLocaleString("pt-BR");

// junta o que o servidor devolve num formato só para as três abas que existem
export function montar(sons, musicas) {
  const efeitos = ((sons && sons.efeitos) || []).map(s => ({
    chave: "e:" + s.nome, tipo: "efeito", id: s.nome, nome: NOME_SOM[s.nome] || s.nome,
    meta: "criado na placa de vídeo", uso: s.uso || "", clima: "",
    nivel: s.nivel_db != null ? `${String(s.nivel_db).replace(".", ",")} dB` : "",
  }));
  const seus = ((sons && sons.seus) || []).map(s => ({
    chave: "s:" + s.arquivo, tipo: "seu", nome: s.arquivo, arquivo: s.arquivo, clima: "",
    fonte: s.fonte || "", licenca: s.licenca || "",
    meta: [s.fonte, s.licenca].filter(Boolean).join(" · ") || "sem fonte e licença",
  }));
  const lista = Array.isArray(musicas) ? musicas : [];
  const mus = lista.map((m, i) => ({
    chave: "m:" + (m.caminho || i), tipo: "musica", nome: m.nome, caminho: m.caminho,
    origem: m.origem || "", clima: m.clima || "", duracao: m.duracao,
    meta: [m.origem, m.clima].filter(Boolean).join(" · "),
  }));
  return { efeitos, seus, musicas: mus };
}

export const textoBusca = it => [it.nome, it.meta, it.uso, it.clima].filter(Boolean).join(" ").toLowerCase();
