// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useState } from "react";
import { api } from "../../api.js";
import { U, configurar } from "../../projeto.js";
import { MAT, refsCheias, refsDe } from "./comum.js";

// guardado entre uma visita e outra (o LG da tela atual): sugestões de estilo e avisos do material, por projeto
export const memoria = { sug: {}, avisos: {} };

// roda uma ação do servidor: marca qual botão está ocupado e mostra o erro para a pessoa
export function useAcao(avisar) {
  const [ocupado, setOcupado] = useState("");
  const rodar = useCallback(async (nome, fn) => {
    setOcupado(nome);
    try { return await fn(); }
    catch (e) { avisar(e.message || String(e), "erro"); return undefined; }
    finally { setOcupado(""); }
  }, [avisar]);
  return [ocupado, rodar];
}

// ---------- Referência ----------
export const mediaRefs = e => {
  const c = refsCheias(e);
  return c.length ? Math.round(c.reduce((s, r) => s + r.length, 0) / c.length) : 0;
};
export async function gravarRef(id, e, i, texto) {
  const refs = refsDe(e);
  refs[i] = texto;
  // anexou: as referências voltam a valer
  await configurar(id, { referencias: refs, ...(texto ? { sem_referencias: false } : {}) });
}
export const ouvirLink = url => api("/api/referencia/link", { url });
export const andamentoOuvir = () => api("/api/referencia/link");
export const lerJeito = e => api("/api/sugerir-tom", { referencias: refsCheias(e), briefing: `${e.titulo || ""}\n${e.texto || ""}` });

// ---------- Tamanho ----------
export function opcoesTamanho(p) {
  const e = p.entrada || {}, cpm = p.cpm || 900, alvo = e.chars_alvo || 0;
  // 3 min: vídeo curto de teste (prova do motion)
  const ops = [3, 10, 15, 20].map(m => ({ m, c: Math.round(m * cpm / 100) * 100 }));
  const refs = refsCheias(e), mediaMin = refs.length ? refs.reduce((s, r) => s + r.length, 0) / refs.length / cpm : 0;
  const rec = mediaMin ? ops.reduce((a, b) => (Math.abs(b.m - mediaMin) < Math.abs(a.m - mediaMin) ? b : a)) : null;
  return { ops, alvo, cpm, outro: alvo > 0 && !ops.some(o => o.c === alvo), estrela: rec && Math.abs(rec.m - mediaMin) <= 2.5 ? rec.c : null };
}

// ---------- Motion ----------
export const INTENS = [["leve", "suave"], ["media", "médio"], ["forte", "forte"]];
export const ELEM = [["dados", "datas e números"], ["mapas", "mapas"], ["citacoes", "citações"], ["comparacoes", "comparações"], ["titulos", "listas e títulos"]];
// mapas e citações sem escolha seguem "títulos" (era um chip só antes)
export const elLigado = (el, k) => (el[k] ?? (["mapas", "citacoes"].includes(k) ? el.titulos : true)) !== false;
export const MIMICO_PARTES = [["roteiro", "Roteiro", "gancho, estrutura, frases e viradas do canal"], ["motion", "Motion", "tipos de motion, entrada e saída, posição"],
  ["ritmo", "Ritmo", "cortes por minuto, duração e frequência do motion"], ["texto", "Texto na tela", "quando aparece, quanto fica, palavras, posição"]];

export async function lerMotion() {
  const [estilos, cam, vars, fig] = await Promise.all([api("/api/motion/estilos"),
    api("/api/camera").catch(() => ({ dinamica: false, extra_tokens_pct: 9 })),
    api("/api/entrega/variacoes").catch(() => ({ coreografias: [], animacoes: [] })),
    api("/api/mapa/figuras").catch(() => null)]);
  return { estilos: estilos || [], cam: cam || {}, figuras: (fig && fig.figuras) || null, vars: { coreografias: (vars || {}).coreografias || [], animacoes: (vars || {}).animacoes || [] } };
}
// compara na placa de vídeo, sem gastar IA; o servidor guarda o resultado até o texto mudar
export async function sugerirEstilos(id, forcar, referencia) {
  const r = await api(`/api/direcao/estilos/${U(id)}`, { forcar: !!forcar, referencia: !!referencia });
  return (r.sugestoes || []).slice(0, 3);
}
export function proximoMimico(at, v) {
  const todas = MIMICO_PARTES.map(x => x[0]), lista = at === "tudo" ? todas : (Array.isArray(at) ? at : []);
  const nova = v === "tudo" ? (at === "tudo" ? [] : "tudo") : (lista.includes(v) ? lista.filter(x => x !== v) : [...lista, v]);
  return Array.isArray(nova) && nova.length === todas.length ? "tudo" : nova;
}
// escolha a dedo das variações; lista vazia = sorteio automático
export function proximaVariacao(ac, campo, v) {
  const at = ac[campo] || [];
  return { ...ac, [campo]: !v ? [] : at.includes(v) ? at.filter(x => x !== v) : [...at, v] };
}

// ---------- Material ----------
export const RITMOS = [["rapido", "rápido", "takes de 3 a 6 s"], ["intercalado", "intercalado", "curto e longo alternados"], ["lento", "lento", "takes calmos de 9 a 15 s"]];
export const tiposDe = p => Object.fromEntries(MAT.map(([k]) => [k, ((((p.entrada || {}).ritmo || {}).tipos) || {})[k] || 0]));
// um controle muda; os outros dividem o resto na proporção que já tinham e tudo soma 100 (regra do painel de montagem)
export function mover(tipos, k, v) {
  const outros = Object.keys(tipos).filter(x => x !== k), resto = 100 - v, soma = outros.reduce((s, x) => s + tipos[x], 0);
  const bruto = Object.fromEntries(outros.map(x => [x, soma ? tipos[x] * resto / soma : resto / outros.length]));
  const out = { [k]: v, ...Object.fromEntries(outros.map(x => [x, Math.floor(bruto[x])])) };
  let falta = 100 - Object.values(out).reduce((s, x) => s + x, 0);
  [...outros].sort((a, b) => (bruto[b] % 1) - (bruto[a] % 1)).forEach(x => { if (falta > 0) { out[x]++; falta--; } });
  return out;
}
export const flowS = (t, p) => Math.round((t.video_gerado || 0) / 100 * (((p.entrada || {}).chars_alvo || 0) / (p.cpm || 900)) * 60);
// o servidor normaliza (soma 100, limites) sem IA; o resultado e a meta real × gerada vão para o projeto
export async function gravarMaterial(id, p, mud) {
  const e = p.entrada || {}, r = { ...(e.ritmo || {}), ...mud };
  if (mud.tipos) r.tipos = Object.fromEntries(Object.entries(mud.tipos).filter(([, v]) => v > 0));
  const res = await api(`/api/direcao/montagem/${U(id)}`, { ritmo: r }), t = (res.ritmo || {}).tipos || {}, mo = t.motion_inteiro || 0;
  await configurar(id, { ritmo: res.ritmo, busca: { ...(e.busca || {}), origem: "combinacao", proporcao: "manual",
    real_pct: mo >= 100 ? 0 : Math.round(100 * ((t.video_real || 0) + (t.imagem_real || 0)) / (100 - mo)) } });
  return res.avisos || [];
}
