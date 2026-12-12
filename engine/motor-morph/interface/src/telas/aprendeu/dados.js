// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Clapperboard, FileText, Frame, Image as Imagem, Layers, Mic, Send } from "lucide-react";
import { api } from "../../api.js";

// as mesmas rotas que a conversa usa (motor_morph/nucleo/preferencias.py): listar, ensinar e desfazer
export const lerRegras = () => api("/api/preferencias");
// o comentário vira (ou não) regra numa pergunta à IA; com projeto, a regra pode valer só para o canal ou o estilo dele
export const ensinarRegra = (texto, projeto) => api("/api/preferencias", projeto ? { texto, projeto } : { texto });
export const desfazerRegra = id => api("/api/preferencias/remover", { id });

// o servidor corta o comentário em 600 caracteres
export const TEXTO_MAX = 600;

export const ETAPAS = [
  ["roteiro", "Roteiro"], ["direcao", "Direção"], ["midia", "Mídia"], ["voz", "Voz"],
  ["miniatura", "Miniatura"], ["entrega", "Entrega"], ["geral", "Todas as etapas"],
];
const NOME = Object.fromEntries(ETAPAS);
const ICONE = { roteiro: FileText, direcao: Clapperboard, midia: Imagem, voz: Mic, miniatura: Frame, entrega: Send, geral: Layers };
export const nomeEtapa = e => NOME[e] || e || "";
export const iconeEtapa = e => ICONE[e] || Layers;

export const tipoAlcance = a => String(a || "todos").split(":")[0];

export function textoAlcance(alcance) {
  const [tipo, ...resto] = String(alcance || "todos").split(":");
  const nome = resto.join(":");
  if (tipo === "canal") return { proprio: true, texto: "Só no canal: " + nome };
  if (tipo === "estilo") return { proprio: true, texto: "Só no estilo: " + nome };
  return { proprio: false, texto: "Vale em todos os vídeos" };
}

// de onde veio: a frase do dono, uma fusão feita pelo servidor ou uma linha escrita à mão no arquivo
export function origemDe(r) {
  if (!r.frase) return "Escrita à mão na lista de regras";
  if (/^fusão de \d+ regras/.test(r.frase)) return "Juntei regras antigas para caber no limite da etapa";
  return "Você disse: “" + r.frase + "”";
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export function dataLegivel(q) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(q || "");
  if (!m) return q || "";
  const d = new Date();
  const hoje = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (q === hoje) return "Hoje";
  return `${+m[3]} de ${MESES[+m[2] - 1]}` + (+m[1] !== d.getFullYear() ? ` de ${m[1]}` : "");
}

export const semAcento = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const numero = n => Number(n || 0).toLocaleString("pt-BR");

export function filtrar(regras, { etapa, alcance, busca }) {
  const q = semAcento(busca.trim());
  return regras.filter(r => (etapa === "todas" || r.etapa === etapa)
    && (alcance === "todas" || (alcance === "todos") === (tipoAlcance(r.alcance) === "todos"))
    && (!q || semAcento(r.regra + " " + (r.frase || "")).includes(q)));
}

export function contar(regras) {
  const c = { todas: regras.length };
  for (const r of regras) c[r.etapa] = (c[r.etapa] || 0) + 1;
  return c;
}

// a resposta de ensinar, no formato de preferencias.aprender; se o servidor devolver só a frase pronta, mostra a frase
export function resultado(r) {
  const a = r && typeof r === "object" ? (r.aprendido || r) : {};
  if (a.gravou === undefined && a.texto) return { soTexto: String(a.texto) };
  return {
    gravou: !!a.gravou, id: a.id || "", etapa: a.etapa || "", alcance: a.alcance || "todos", regra: a.regra || "",
    substituiu: Array.isArray(a.substituiu) ? a.substituiu : [], aviso: a.aviso || "",
    motivo: a.motivo || "o servidor não disse o motivo",
  };
}
