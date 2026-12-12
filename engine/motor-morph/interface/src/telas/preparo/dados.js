// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api } from "../../api.js";

export const lerPreparo = () => api("/api/preparo");
export const instalarClaude = () => api("/api/preparo/instalar-claude", {});
export const deixarTudoPronto = () => api("/api/preparo/auto", {});
// testa a IA que a pessoa acabou de instalar (não a da função), com o login que já está no PC
export const testarMinhaIA = modelo => api("/api/inteligencia/confirmar", { funcao: "escrita", modelo });
export const copiarComando = texto => navigator.clipboard.writeText(texto);
