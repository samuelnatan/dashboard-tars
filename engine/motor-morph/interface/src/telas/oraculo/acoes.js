// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { comparePosts, isLate, STATUSES } from "./nucleo.js";

// cores que o Oráculo guarda em cada canal (newChannel e importChannels usam estas três)
export const CORES = { violet: "Lilás", coral: "Coral", teal: "Verde-água" };
export const corDe = canal => (canal && Object.hasOwn(CORES, canal.color) ? canal.color : "violet");
export const seloEtapa = { organizing: "selo", active: "selo selo-ok", paused: "selo selo-breve" };

export const erroDe = e => (e && e.message) || String(e);
export const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export function iniciais(nome) {
  // só letras e números: um símbolo ou emoji solto no nome não vira inicial
  const partes = String(nome || "").split(/\s+/).map(p => Array.from(p).filter(c => /[\p{L}\p{N}]/u.test(c))).filter(p => p.length);
  if (!partes.length) return "?";
  const letras = partes.length === 1 ? partes[0].slice(0, 2) : [partes[0][0], partes.at(-1)[0]];
  return letras.join("").toLocaleUpperCase("pt-BR");
}

export const trocarItem = (itens, item) =>
  (itens.some(x => x.id === item.id) ? itens.map(x => (x.id === item.id ? item : x)) : [...itens, item]);

const curta = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", weekday: "short" });
export const dataCurta = data => (data ? curta.format(new Date(data + "T12:00:00")) : "Sem data prevista");

// comparePosts conta com data, hora e título em texto: conteúdo trazido sem algum deles não pode quebrar a ordem
const firme = p => ({ ...p, date: p.date || "", time: p.time || "", title: p.title || "" });
export const conteudosDe = canais => canais
  .flatMap(canal => (canal.posts || []).map(post => ({ post, canal })))
  .sort((a, b) => comparePosts(firme(a.post), firme(b.post)));

export const FILTROS = [["", "Todos"], ...Object.entries(STATUSES), ["atrasado", "Atrasados"]];
export const passaFiltro = filtro => ({ post }) => !filtro || (filtro === "atrasado" ? isLate(post) : post.status === filtro);

// grava o registro inteiro do canal; se falhar, avisa e relê do servidor (outra tela pode ter mudado o canal antes)
export async function salvarCanal(oraculo, avisar, registro, ok) {
  try {
    const salvo = await oraculo.salvar(registro);
    if (ok) avisar(ok);
    return salvo;
  } catch (e) {
    avisar(erroDe(e), "erro");
    oraculo.recarregar();
    return null;
  }
}

export async function apagarConteudo(oraculo, avisar, canalId, postId) {
  const dono = oraculo.canais.find(c => c.id === canalId);
  if (!dono) return false;
  return Boolean(await salvarCanal(oraculo, avisar, { ...dono, posts: (dono.posts || []).filter(p => p.id !== postId) }, "Conteúdo apagado."));
}
