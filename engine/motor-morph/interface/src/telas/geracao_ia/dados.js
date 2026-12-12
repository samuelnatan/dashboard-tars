// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api } from "../../api.js";

// Geração de IA: o que a extensão produziu em cada site e as configurações do site, por dentro do MOTOR_MORPH
export const lerTela = () => api("/api/geracao-ia");
export const gravarOpcoes = campos => api("/api/geracao-ia/opcoes", campos);
export const pedirImagens = campos => api("/api/geracao-ia/pedir", campos);
export const mostrarArquivo = id => api("/api/geracao-ia/mostrar", { id });
export const urlArquivo = id => `/api/geracao-ia/arquivo/${id}`;

export const VIVA_SEG = 60;
export const nomeDoSite = (sites, id) => ((sites || []).find(s => s.id === id) || {}).nome || id || "site";
export const quando = t => new Date(t * 1000).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
// o corpo do pedido: um prompt por parágrafo, separados por linha em branco
export const prompts = texto => String(texto || "").split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
