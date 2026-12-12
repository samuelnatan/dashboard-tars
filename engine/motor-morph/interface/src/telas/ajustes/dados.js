// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api.js";
import { U } from "../../projeto.js";

// leitura simples com erro visível; trocar() põe na tela a resposta de uma ação (como o aplicar do perfil)
function useLer(ler) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(null);
  const vivo = useRef(true);
  const recarregar = useCallback(async () => {
    setErro(null);
    try {
      const d = await ler();
      if (vivo.current) setDados(d);
    } catch (e) {
      if (vivo.current) setErro(e.message || String(e));
    }
  }, [ler]);
  useEffect(() => {
    vivo.current = true;
    recarregar();
    return () => { vivo.current = false; };
  }, [recarregar]);
  return { dados, erro, recarregar, trocar: setDados };
}

const lerListas = async () => {
  const [preds, ins] = await Promise.all([api("/api/predefinicoes"), api("/api/instrucoes")]);
  return { preds: preds || [], ins: ins || [] };
};
const lerPerfil = () => api("/api/perfil-maquina");

export const useListas = () => useLer(lerListas);
export const usePerfil = () => useLer(lerPerfil);

// as mesmas rotas de sistema.js (t27 Ajustes)
export const salvarConfig = campos => api("/api/config", campos);
export const escolherPasta = () => api("/api/entrega/escolher-pasta", { titulo: "Escolha a pasta" });
export const removerPredefinicao = id => api("/api/predefinicoes/remover", { id });
export const salvarPredefinicao = (id, nome, titulo) => api(`/api/projetos/${U(id)}/salvar-predefinicao`, { nome, descricao: `Salva de ${titulo}` });
export const removerInstrucao = nome => api("/api/instrucoes/remover", { nome });
export const salvarInstrucao = (nome, texto) => api("/api/instrucoes", { nome, texto });
export const aplicarPerfil = () => api("/api/perfil-maquina/aplicar", {});
export const exportarDiagnostico = () => api("/api/beta/diagnostico", {});

// a lista de projetos vem da fila única (o P.estado.projetos da tela atual); null quando ela não trouxe a lista
export const projetosDa = fila => {
  const d = fila && fila.dados;
  return d && Array.isArray(d.projetos) ? d.projetos : null;
};

// "Avisar quando terminar": a mesma chave do navegador que a tela atual usa
export const avisarLigado = () => {
  try {
    return localStorage.getItem("motor_morph_avisar_fim") === "1" && "Notification" in window && Notification.permission === "granted";
  } catch { return false; }
};
export async function trocarAvisar(ligado) {
  if (ligado) { localStorage.setItem("motor_morph_avisar_fim", "0"); return false; }
  if (!("Notification" in window)) throw new Error("Este navegador não mostra avisos do Windows.");
  if (await Notification.requestPermission() === "granted") { localStorage.setItem("motor_morph_avisar_fim", "1"); return true; }
  throw new Error("O navegador bloqueou os avisos. Libere em configurações do site e tente de novo.");
}

// animações da interface nova: "sistema", "sempre" ou "nunca"; a página recarrega para valer em tudo
export const lerMovimento = () => {
  try {
    const v = localStorage.getItem("motor_morph.movimento");
    return v === "sempre" || v === "nunca" ? v : "sistema";
  } catch { return "sistema"; }
};
export function gravarMovimento(v) {
  try { localStorage.setItem("motor_morph.movimento", v); } catch { throw new Error("Este navegador não deixou guardar a escolha."); }
  setTimeout(() => location.reload(), 280);
}

// faixa "O que esta tela faz" fechada fica fechada
const FAIXA = "motor_morph.faixa.ajustes";
export const faixaAberta = () => { try { return localStorage.getItem(FAIXA) !== "fechada"; } catch { return true; } };
export const guardarFaixa = v => { try { localStorage.setItem(FAIXA, v ? "aberta" : "fechada"); } catch { /* sem armazenamento: vale só nesta visita */ } };

// "Pegar leve neste PC" (perfil_maquina.py): os mesmos nomes e contas da tela atual
export const LEVE = { limite_ram_pct: "Limite de memória", whisper_modelo: "Modelo de transcrição", fator_prazo: "Prazo das etapas (estimativa)" };
export const num = x => String(x).replace(".", ",");
export const valLeve = (k, v) => (v == null ? "padrão" : k === "limite_ram_pct" ? `${v}%` : String(v));
export const trocaLeve = ([k, par]) => {
  const [a, b] = Array.isArray(par) ? par : [undefined, par];
  return `${LEVE[k] || k}: ${valLeve(k, a)} → ${valLeve(k, b)}`;
};
export const gbDaPlaca = m => (m && m.vram_mb ? num((m.vram_mb / 1024).toFixed(1)) + " GB" : "?");
