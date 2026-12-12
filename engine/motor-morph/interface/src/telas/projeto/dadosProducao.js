// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, enviarArquivo } from "../../api.js";
import { U } from "../../projeto.js";
import { frase, semSinal, seg } from "./comum.js";

// as etapas da produção, na ordem da tela atual
export const PROD = ["voz", "tempos", "direcao", "midia", "legenda", "render_cenas", "montagem"];
export const NOME_PROD = { voz: "Voz", tempos: "Tempos", direcao: "Direção", midia: "Mídia", legenda: "Legenda", render_cenas: "Render das cenas", montagem: "Montagem", animado: "Animação" };
// vídeo 100% animado: sem direção, mídia, legenda, render nem montagem
export const prodDe = p => (((p && p.entrada) || {}).animado ? ["voz", "tempos", "animado"] : PROD);
export const DESDE = [["voz", "Voz (narra de novo, outra semente)"], ["tempos", "Tempos das palavras"], ["direcao", "Direção (cenas e motion)"],
  ["midia", "Mídia (materiais das cenas)"], ["legenda", "Legenda"], ["render_cenas", "Render das cenas"], ["montagem", "Só a montagem"]];
export const SEM_BLOCOS = "Chega com a produção em blocos ao vivo";
export const PREVIA_S = 10;

export const arq = (id, c) => `/arquivo/${U(id)}/${String(c).replace(/\\/g, "/").split("/").map(encodeURIComponent).join("/")}`;
export const etapaDe = (p, e) => (p.etapas || []).find(x => x.nome === e) || {};
export const st = (p, e) => etapaDe(p, e).status;
export const pct = (a, T) => (Math.max(0, Math.min(1, T ? a / T : 0)) * 100).toFixed(3) + "%";
export const aprovado = b => ["aprovado", "automatico"].includes(b.decisao);
// "ligado" e não só "modo": narrado inteiro na tela da Voz produz inteiro, mesmo com blocos de uma tentativa antiga (02/12)
export const comBlocos = B => !!(B && B.ligado && B.blocos.length);

// tempo de cada bloco: a duração medida da voz; sem ela, a estimativa pelos caracteres (cpm da voz do projeto)
export function prepararBlocos(B, p) {
  if (!B || !Array.isArray(B.blocos)) return null;
  let t = 0;
  const blocos = B.blocos.map(b => {
    const _dur = b.duracao || (b.caracteres || 0) / ((p && p.cpm) || 900) * 60;
    const _ini = b.inicio_s ?? t;
    t = _ini + _dur;
    return { ...b, _dur, _ini };
  });
  return { ...B, blocos };
}

// em blocos, a voz do projeto só existe depois da junção: o tempo é a soma dos blocos
export const total = (p, B) => (comBlocos(B) && B.blocos.reduce((a, b) => a + b._dur, 0))
  || (p.voz && p.voz.duracao) || Math.max(0, ...(p.cenas || []).map(c => c.fim)) || 0;

export function selInicial(bs) {
  const k = [bs.findIndex(b => b.estado === "pronto" && !b.decisao), bs.findIndex(b => b.estado === "produzindo"),
    bs.map(b => !!b.video).lastIndexOf(true)].find(x => x >= 0);
  return k == null ? 0 : k;
}
// o bloco que espera o seu OK (ou o último pronto)
export function blocoParaVer(bs) {
  const esp = bs.findIndex(b => b.estado === "pronto" && !aprovado(b));
  return esp >= 0 ? esp : bs.map(b => b.estado === "pronto").lastIndexOf(true);
}

// o que roda agora (relato de 11/12: 15 min de mídia e a tela em "0 de 10", que só sobe com o bloco inteiro pronto)
export function fazendoAgora(p, B) {
  const a = B && B.andamento;
  if (!a || !p || p.estado !== "rodando") return "";
  const cenas = !a.de ? "" : a.cena ? `: ${Math.min(a.cena, a.de)} de ${a.de} cenas prontas` : `: buscando o material das ${a.de} cenas`;
  return `${a.adiantado ? "Adiantando o bloco" : "Bloco"} ${a.bloco} de ${B.blocos.length} · ${NOME_PROD[a.etapa] || a.etapa}${cenas}`;
}

const duracao = s => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`);
export function andamento(p, B) {
  if (comBlocos(B)) {
    const bs = B.blocos, T = total(p, B), feito = bs.filter(aprovado).reduce((a, b) => a + b._dur, 0);
    const k = [bs.findIndex(b => b.estado === "pronto" && !b.decisao), bs.findIndex(b => b.estado === "produzindo"), bs.findIndex(b => b.estado === "falhou")].find(x => x >= 0);
    const o = k == null ? "" : bs[k].estado === "pronto" ? "esperando você" : bs[k].estado === "produzindo" ? "produzindo" : "parou";
    const agora = fazendoAgora(p, B), base = k == null ? `${bs.length} blocos` : `Bloco ${k + 1} de ${bs.length} ${o}`;
    const linha = agora && o !== "esperando você" ? agora : [base, agora].filter(Boolean).join(" · ");  // o bloco que espera o seu OK continua dito
    return { txt: `${linha} · ${seg(feito)} de ~${seg(T)} montados${semSinal(p)}`, frac: T ? feito / T : 0 };
  }
  const lista = prodDe(p), ok = lista.filter(e => st(p, e) === "ok").length;
  let txt = `${B && B.modo && !B.ligado && lista === PROD ? "Este projeto produz inteiro (Shorts, narração importada ou já narrado inteiro) · " : ""}${ok} de ${lista.length} etapas · ${frase(p)}`;
  let frac = ok / lista.length;
  const T = p.tempo;  // tempo estimado neste PC: a barra anda pelo tempo, não por etapa
  if (T && T.total_s) {
    frac = T.feito_s / T.total_s;
    if (T.restante_s > 30) txt += ` · faltam ~${duracao(T.restante_s)}${T.atrasada ? ` (a etapa ${T.atrasada} passou da previsão: ${T.atrasada_ia ? "a IA de texto está demorando a responder; não precisa fechar nada" : "placa ocupada ou rede lenta"})` : T.inicial ? " (estimativa inicial: acerta depois do 1º vídeo neste PC)" : ""}`;
  }
  return { txt, frac };  // o "sem sinal" já vem na frase(p)
}

// pendências do revisor visual de um bloco: "bloco 2: …" / "bloco 2, cena 5: …"
export const pendBloco = (p, k) => ((((p.revisao || []).find(x => x.pendencias) || {}).pendencias) || [])
  .filter(a => /^REVISOR_VISUAL/.test(a.codigo) && (/^bloco (\d+)[:,]/.exec(a.mensagem || "") || [])[1] === String(k + 1));

export const navegador = p => (!(p && p.usa_navegador) ? "" : (p.entrada || {}).animado ? " O vídeo animado é desenhado e gravado pelo navegador, na placa de vídeo."
  : " O estilo de motion usa o navegador: a captura dos quadros usa um pouco do processador.");

export function situacaoPrevia(p, B, b, pronta) {
  const e = p.entrada || {};
  if (e.animado) return ["r", "O vídeo 100% animado é feito inteiro: não tem prévia de 10 s."];
  if (!B || !B.ligado) return ["r", e.formato === "9:16" ? "Shorts saem inteiros (até 60 s): a prévia é do vídeo longo." : "Este projeto produz inteiro (narração importada ou já narrado inteiro): não tem prévia."];
  if (!b) return ["", "Ainda não começou. Gere a prévia na etapa Voz."];
  if (b.decisao) return ["ok", "Prévia aprovada: o resto do vídeo segue sozinho."];
  if (pronta) return ["ok", `pronta · 0:${String(PREVIA_S).padStart(2, "0")}`];
  if (b.estado === "falhou") return ["r", "A prévia parou com erro: veja na produção."];
  return ["", "gerando a prévia…" + (b.previsao_min ? ` (~${Math.max(1, Math.round(b.previsao_min))} min)` : "")];
}

// chamadas ao servidor: as mesmas rotas da tela atual
export const lerEfeitos = id => api(`/api/audio/${U(id)}/estado`).then(a => (a && a.eventos) || []).catch(() => []);
export const lerMinis = id => api(`/api/linha/${U(id)}/miniaturas`).then(r => (r && r.cenas) || {}).catch(() => ({}));
export const retomar = id => api(`/api/projetos/${U(id)}/retomar`, {});
export const refazerAnimado = id => api(`/api/animado/${U(id)}/refazer`, {});
// parada para revisão antes da montagem: com "ate" a pausa não vale de novo (o retomar sozinho parava outra vez, sem fim)
export const montarVideo = id => api(`/api/projetos/${U(id)}/etapa`, { ate: "miniatura" });
export const pausar = id => api(`/api/projetos/${U(id)}/cancelar`, {});
export const aprovarStoryboard = id => api(`/api/projetos/${U(id)}/aprovar-storyboard`, {});
export const aprovarBloco = (id, n) => api(`/api/blocos/${U(id)}/${n}/aprovar`, {});
export const reprovarBloco = (id, n, corpo) => api(`/api/blocos/${U(id)}/${n}/reprovar`, corpo);
export const ligarAuto = (id, ligado) => api(`/api/blocos/${U(id)}/automatico`, { ligado });
export const lerRevisao = id => api(`/api/entrega/revisao/${U(id)}`);
export const corrigirCena = (id, cena, corrigir) => api("/api/entrega/corrigir-cena", { nome: id, cena, corrigir });
export const revisar = id => api("/api/entrega/revisar", { nome: id, ia: true });
export const trocarCena = (id, n, arquivo) => enviarArquivo(`/api/projetos/${U(id)}/trocar-cena/${n}`, arquivo);

// blocos da produção ao vivo; sem a rota (404) fica null e a tela mostra a produção inteira
export function useBlocos(id, p) {
  const [bruto, setBruto] = useState(undefined);
  const recarregar = useCallback(async () => {
    const b = await api(`/api/blocos/${U(id)}`).catch(() => null);
    setBruto(b && Array.isArray(b.blocos) ? b : null);
    return b;
  }, [id]);
  useEffect(() => { setBruto(undefined); }, [id]);
  // relê quando o projeto anda de etapa
  const sig = p ? [p.estado, p.etapa_atual, (p.etapas || []).map(e => e.status).join()].join("|") : "";
  useEffect(() => { if (sig) recarregar(); }, [sig, recarregar]);
  const produzindo = !!bruto && !!bruto.ligado && bruto.blocos.some(b => b.estado === "produzindo");
  const rodando = !!p && p.estado === "rodando";
  useEffect(() => {
    if (!rodando && !produzindo) return undefined;
    const t = setInterval(() => { if (!document.hidden) recarregar(); }, 5000);
    return () => clearInterval(t);
  }, [rodando, produzindo, recarregar]);
  const B = useMemo(() => (bruto && p ? prepararBlocos(bruto, p) : null), [bruto, p]);
  return { B, lendo: bruto === undefined, recarregar };
}
