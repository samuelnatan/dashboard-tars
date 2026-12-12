// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotionConfig } from "motion/react";

// mesmos valores de fábrica da tela atual (voz.js PADRAO e PAUSAS)
export const PADRAO = { num_step: 16, guidance_scale: 2.0, speed: 1.0, duration: null, seed: null, denoise: true, preprocess_prompt: true, postprocess_output: true,
  t_shift: 0.1, position_temperature: 5, class_temperature: 0, layer_penalty_factor: 5, audio_chunk_duration: 15, audio_chunk_threshold: 30 };
export const PAUSAS = { curtas: { pause_oracao_ms: 90, pause_frase_ms: 180, pause_paragrafo_ms: 450 }, padrao: {}, longas: { pause_oracao_ms: 160, pause_frase_ms: 350, pause_paragrafo_ms: 900 }, modelo: null };
export const IDIOMAS = [["auto", "Automático (descobrir)"], ["pt", "Português"], ["en", "Inglês"], ["es", "Espanhol"], ["fr", "Francês"], ["de", "Alemão"], ["it", "Italiano"],
  ["ja", "Japonês"], ["zh", "Chinês"], ["ko", "Coreano"], ["ru", "Russo"], ["ar", "Árabe"], ["hi", "Hindi"], ["nl", "Holandês"], ["pl", "Polonês"], ["tr", "Turco"],
  ["sv", "Sueco"], ["no", "Norueguês"], ["da", "Dinamarquês"], ["fi", "Finlandês"], ["uk", "Ucraniano"], ["el", "Grego"], ["cs", "Tcheco"], ["he", "Hebraico"],
  ["id", "Indonésio"], ["vi", "Vietnamita"], ["th", "Tailandês"], ["fa", "Persa"], ["ro", "Romeno"], ["ms", "Malaio"], ["sw", "Suaíli"]];
export const DESIGN = [["genero", "Gênero", [["", "Qualquer"], ["female", "Feminino"], ["male", "Masculino"]]],
  ["idade", "Idade", [["", "Qualquer"], ["child", "Criança"], ["teenager", "Adolescente"], ["young adult", "Jovem adulto"], ["middle-aged", "Meia-idade"], ["elderly", "Idoso"]]],
  ["tom", "Tom", [["", "Qualquer"], ["very low pitch", "Muito grave"], ["low pitch", "Grave"], ["moderate pitch", "Médio"], ["high pitch", "Agudo"], ["very high pitch", "Muito agudo"]]],
  ["estilo", "Estilo", [["", "Normal"], ["whisper", "Sussurro"]]],
  ["sotaque", "Sotaque (só em inglês)", [["", "Nenhum"], ["american accent", "Americano"], ["british accent", "Britânico"], ["australian accent", "Australiano"], ["canadian accent", "Canadense"],
    ["indian accent", "Indiano"], ["portuguese accent", "Português"], ["chinese accent", "Chinês"], ["japanese accent", "Japonês"], ["korean accent", "Coreano"], ["russian accent", "Russo"]]]];
export const NOME_IDIOMA = Object.fromEntries(IDIOMAS);
export const curto = s => String(s || "").toLowerCase().split("-")[0];
export const nomeIdioma = c => NOME_IDIOMA[curto(c)] || c || "";
export const fmt = n => Number(n || 0).toLocaleString("pt-BR");
export const virgula = x => String(x ?? 0).replace(".", ",");
export const mmss = s => { const t = Math.max(0, Math.floor(Number.isFinite(s) ? s : 0)); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };

export const ler = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
export const grava = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem espaço no navegador: segue só na memória */ } };
const TEXTO = "motor_morph_voz_texto";
export const lerTexto = () => { try { return sessionStorage.getItem(TEXTO) || ""; } catch (e) { return ""; } };
export const gravaTexto = t => { try { sessionStorage.setItem(TEXTO, t); } catch (e) { /* idem */ } };

// as mesmas chaves de voz.js: a tela atual e a nova enxergam a mesma voz e os mesmos ajustes
const CHAVES = { voz: ["motor_morph_voz", null], modo: ["motor_morph_voz_modo", "clone"], pausas: ["motor_morph_voz_pausas", "padrao"], revisar: ["motor_morph_voz_revisar", true],
  instrucao: ["motor_morph_voz_instrucao", ""], idioma: ["motor_morph_voz_idioma", "pt"], design: ["motor_morph_voz_design", {}], falado: ["motor_morph_voz_falado", ""], idiomaVoz: ["motor_morph_voz_idiomaVoz", "pt"] };
const AJUSTES = "motor_morph_voz_ajustes";
const inicial = () => ({ ...Object.fromEntries(Object.entries(CHAVES).map(([n, [k, d]]) => [n, ler(k, d)])), ajustes: { ...PADRAO, ...ler(AJUSTES, {}) } });

export function useVoz() {
  const [v, setV] = useState(inicial);
  const mudar = useCallback((campo, valor) => {
    setV(a => ({ ...a, [campo]: valor }));
    grava(campo === "ajustes" ? AJUSTES : CHAVES[campo][0], valor);
  }, []);
  const mudarAjuste = useCallback((k, valor) => {
    setV(a => { const ajustes = { ...a.ajustes, [k]: valor }; grava(AJUSTES, ajustes); return { ...a, ajustes }; });
  }, []);
  return { v, mudar, mudarAjuste };
}

// voz de outro idioma com texto e fala iguais = sotaque de propósito; idioma falado diferente do texto = a fala sai errada
export const faladoDiferente = v => !!v.falado && v.falado !== v.idioma;
export const sotaque = v => !faladoDiferente(v) && v.modo === "clone" && v.idioma !== "auto" && !!(v.voz && v.voz.idioma) && curto(v.voz.idioma) !== v.idioma;
export const instrucaoDesign = v => [...DESIGN.map(([k]) => (v.design || {})[k]), (v.instrucao || "").trim()].filter(Boolean).join(", ");

export function pedido(v, texto) {
  const p = { modo: v.modo, texto, idioma: v.idioma, idioma_falado: v.falado || null, ajustes: v.ajustes, pausas: PAUSAS[v.pausas],
    revisao: { revisar: v.revisar, refazer_sozinho: v.revisar, voz_com_sotaque: sotaque(v) } };
  if (v.modo === "clone") {
    if (!v.voz) throw new Error("Escolha uma voz na Biblioteca primeiro.");
    p.origem = v.voz.origem;
    p[{ biblioteca: "voz_id", catalogo: "catalogo_nome", arquivo: "referencia_id" }[v.voz.origem]] = v.voz.id;
  } else if (v.modo === "design") {
    p.instrucao = instrucaoDesign(v) || null;
    if (!p.instrucao) p.modo = "auto";
  }
  return p;
}

export const cfgProjeto = v => ({ modo: v.modo, origem: v.voz ? v.voz.origem : "biblioteca", voz_id: v.voz ? v.voz.id : null, idioma: v.idioma, idioma_falado: v.falado || null,
  idioma_voz: (v.voz && v.voz.idioma) || null, instrucao: v.modo === "design" ? instrucaoDesign(v) : null, ajustes: v.ajustes, pausas: v.pausas,
  revisao: { revisar: v.revisar, voz_com_sotaque: sotaque(v) } });

// mesma conta da etapa Tamanho: velocidade medida da voz (GET /api/voz-motor/ritmo); sem medida, 900 caracteres por minuto
export const durVoz = (n, cpm) => { if (!n) return "0 s"; const s = n / (cpm || 900) * 60; return s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.round(s / 60)} min`; };
export const primeiraFrase = t => { const f = ((String(t).trim().match(/[^.!?]+[.!?]?/) || [""])[0] || "").trim(); return f || "Oi, eu sou a Motor MORPH!"; };
export const vozDoServidor = x => ({ origem: "biblioteca", id: x.id, nome: x.name, idioma: x.language || "" });
export const amostra = voz => (voz.origem === "catalogo" ? `/api/vozlab/omnivoice/catalogo/audio/${encodeURIComponent(voz.id)}` : `/api/vozlab/profiles/${encodeURIComponent(voz.id)}/sample-audio`);
export const iniciais = nome => String(nome || "").split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join("") || "?";
export const quemFala = v => (v.modo === "clone" ? (v.voz ? v.voz.nome : "") : v.modo === "design" ? "Criada por descrição" : "Automática");

// vive enquanto a página estiver aberta (o V da tela atual): trocar de aba não perde a narração em andamento nem a sessão
export const MEM = { job: null, sit: null, sessao: [], pausado: null, ultimo: null, info: {}, vistos: new Set() };

// um player só para amostras e blocos: tocar outro para o anterior; tocar o mesmo pausa
export function useTocador(aoErro) {
  const [chave, setChave] = useState(null);
  const atual = useRef({ som: null, chave: null });
  const parar = useCallback(() => {
    if (atual.current.som) atual.current.som.pause();
    atual.current = { som: null, chave: null };
    setChave(null);
  }, []);
  const tocar = useCallback((k, url) => {
    const mesma = atual.current.chave === k;
    parar();
    if (mesma) return;
    const som = new Audio(url);
    atual.current = { som, chave: k };
    setChave(k);
    som.onended = som.onerror = () => { if (atual.current.som === som) parar(); };
    som.play().catch(e => { if (atual.current.som === som) parar(); if (aoErro) aoErro(e); });
  }, [parar, aoErro]);
  useEffect(() => parar, [parar]);
  return { chave, tocar, parar };
}

export function useMovimento() {
  const menos = useReducedMotionConfig();
  return {
    entra: i => (menos ? {} : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.25, delay: Math.min(i, 12) * 0.04 } }),
    pilula: menos ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 40 },
    altura: menos ? { duration: 0 } : { duration: 0.25, ease: [0.2, 0.7, 0.2, 1] },
  };
}
export const ABRE = { initial: { height: 0, opacity: 0 }, animate: { height: "auto", opacity: 1 }, exit: { height: 0, opacity: 0 } };

// menu suspenso (details) fecha ao clicar fora e com Esc
export function useFecharFora(ref) {
  useEffect(() => {
    // o caminho do clique vale mesmo depois que o React tira da tela o botão clicado (o "Tirar" que vira confirmação)
    const fora = ev => { const el = ref.current; if (el && el.open && !ev.composedPath().includes(el)) el.open = false; };
    const tecla = ev => {
      const el = ref.current;
      if (ev.key === "Escape" && el && el.open) { el.open = false; const s = el.querySelector("summary"); if (s) s.focus(); }
    };
    document.addEventListener("click", fora);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("click", fora); document.removeEventListener("keydown", tecla); };
  }, [ref]);
}
