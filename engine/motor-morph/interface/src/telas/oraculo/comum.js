// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useState } from "react";
import { api } from "../../api.js";
import { useAvisar } from "../../casco/avisos.jsx";

// O Oráculo é um programa à parte: o MOTOR MORPH só o liga e abre a tela dele; os dados de cada canal ficam lá
export async function abrirOraculo(avisar) {
  // a aba abre antes do pedido: aberta depois da espera, o navegador a barraria como janela que ninguém pediu.
  // Na janela própria do MOTOR MORPH não existe aba: o endereço vai para o navegador do computador, depois do pedido
  const propria = !!window.pywebview;
  const aba = propria ? null : window.open("about:blank", "_blank");
  try {
    const r = await api("/api/oraculo/abrir", {});
    if (!r || !r.url) throw new Error("O Oráculo ligou, mas não mandou o endereço da tela dele. Tente de novo.");
    if (propria) { window.open(r.url, "_blank"); return; }
    if (!aba) throw new Error("O navegador barrou a aba nova do Oráculo. Libere as janelas deste endereço e tente de novo.");
    aba.location.href = r.url;
  } catch (e) {
    if (aba) aba.close();
    avisar(e.message || String(e), "erro");
  }
}

// cada botão que leva ao Oráculo fica desligado enquanto o pedido roda
export function useAbrirOraculo() {
  const avisar = useAvisar();
  const [abrindo, setAbrindo] = useState(false);
  const abrir = useCallback(async () => {
    setAbrindo(true);
    try { await abrirOraculo(avisar); } finally { setAbrindo(false); }
  }, [avisar]);
  return { abrindo, abrir };
}

// faixa "O que esta tela faz": lembra se a pessoa fechou (mesma chave do protótipo; não guarda nada secreto)
export function useFaixa(chave) {
  const [aberta, setAberta] = useState(() => { try { return localStorage.getItem(chave) !== "fechada"; } catch { return true; } });
  const mudar = useCallback(ver => {
    setAberta(ver);
    try { localStorage.setItem(chave, ver ? "aberta" : "fechada"); } catch { /* navegador sem armazenamento: só não lembra */ }
  }, [chave]);
  return [aberta, mudar];
}

// entrada em cascata curta; cartão só esmaece, para o transform do hover do CSS continuar valendo
export const entrada = (reduzir, i = 0, soOpacidade = false) => (reduzir ? {} : {
  initial: soOpacidade ? { opacity: 0 } : { opacity: 0, y: 6 },
  animate: soOpacidade ? { opacity: 1 } : { opacity: 1, y: 0 },
  transition: { duration: 0.25, delay: i * 0.04, ease: [0.2, 0.7, 0.2, 1] },
});

export const altura = reduzir => ({
  initial: reduzir ? false : { height: 0, opacity: 0 },
  animate: { height: "auto", opacity: 1 },
  exit: { height: 0, opacity: 0 },
  transition: { duration: reduzir ? 0 : 0.25, ease: [0.2, 0.7, 0.2, 1] },
});

export const mola = reduzir => (reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 });

// datas reais do relógio do PC: o calendário é o desenho; as etiquetas de cada dia ficam no Oráculo
export const hojeLocal = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
export const somarDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const mesmoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const semanaDe = d => Array.from({ length: 7 }, (_, i) => somarDias(d, i - ((d.getDay() + 6) % 7)));

export function gradeDoMes(ano, mes) {
  const ini = new Date(ano, mes, 1).getDay();
  const total = Math.ceil((ini + new Date(ano, mes + 1, 0).getDate()) / 7) * 7;
  return Array.from({ length: total }, (_, i) => new Date(ano, mes, 1 - ini + i));
}

const fmt = (d, op) => d.toLocaleDateString("pt-BR", op);
const maiuscula = s => s.charAt(0).toUpperCase() + s.slice(1);
export const nomeMes = (ano, mes) => maiuscula(fmt(new Date(ano, mes, 1), { month: "long", year: "numeric" }));
export const dataLonga = d => maiuscula(fmt(d, { weekday: "long", day: "numeric", month: "long" }));
export function rotuloSemana(dias) {
  const a = dias[0], b = dias[6];
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()} a ${b.getDate()} de ${fmt(b, { month: "long" })}`
    : `${fmt(a, { day: "numeric", month: "long" })} a ${fmt(b, { day: "numeric", month: "long" })}`;
}

export const INICIAIS = ["S", "T", "Q", "Q", "S", "S", "D"];
export const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
