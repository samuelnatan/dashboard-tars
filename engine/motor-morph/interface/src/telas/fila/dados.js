// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api } from "../../api.js";
import { U } from "../../projeto.js";

// Fila e Geração no navegador: as mesmas rotas, campos e contas da tela atual (sistema.js)
export const TIPO = { revisao: "Revisão automática", miniatura: "Miniaturas", exportacao: "Exportação" };
export const pct = x => Math.round(Math.max(0, Math.min(1, +x || 0)) * 100);
export const pct100 = x => Math.max(0, Math.min(100, Math.round(+x || 0)));
export const seg = s => { const n = Math.max(0, Math.round(+s || 0)); return n < 90 ? `${n} s` : n < 5400 ? `${Math.round(n / 60)} min` : `${Math.round(n / 3600)} h`; };
export const haQuanto = t => "há " + seg(Date.now() / 1000 - t);
// o código que se cola na extensão já leva a porta deste MOTOR MORPH (código@porta)
export const codigoDe = nav => (nav && nav !== "erro" ? nav.codigo_copiar || nav.codigo_extensao || "" : "");
export const etapaNome =e => (e ? String(e).replace(/_/g, " ") : "");
export const ehShort = p => p.formato === "9:16" || p.formato === "short" || p.tipo === "short";
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
export const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : "");
export const ultimaPasta = s => String(s || "").split(/[\\/]/).slice(-2).join("\\");
export const siteCurto = s => (s || "—").replace(/^https?:\/\//, "").replace(/^chrome-extension:.*/, "pela extensão");
export const motorVoz = vz => (!vz ? "ainda não disponível" : !vz.ok ? "desligado" : vz.carregado ? "sim, ocupando memória" : "não");
export const tituloDe = (projetos, nome) => ((projetos || []).find(p => p.nome === nome) || {}).titulo || nome;

// a resposta de /api/fila-unica pode vir com a fila dentro de "fila" (como P.estado) ou ser a própria fila
export function lerEstado(d) {
  const e = d || {};
  const f = e.fila || e;
  return { f, g: f.gpu || {}, projetos: Array.isArray(e.projetos) ? e.projetos : null, vozlab: e.vozlab || null, esperando: +f.navegador_esperando || 0 };
}

export const cancelarProducao = id => api(`/api/projetos/${U(id)}/cancelar`, {});
export const cancelarTarefa = (nome, tipo) => api("/api/entrega/cancelar", { nome, tipo });
export const cancelarMimico = id => api(`/api/mimico/${U(id)}/cancelar`, {});
export const retomar = id => api(`/api/projetos/${U(id)}/retomar`, {});
export const lerIaGuia = () => api("/api/ia-guia");
export const lerLog = id => api("/api/beta/log/" + U(id));

// pendências abertas: os detalhes de cada projeto (a mesma leitura de P.projeto na tela atual)
export async function lerAbertas(ps) {
  const det = await Promise.allSettled(ps.map(p => api("/api/projetos/" + U(p.nome))));
  const itens = [];
  det.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    const pend = ((r.value.revisao || []).find(x => x.pendencias) || {}).pendencias || [];
    if (pend.length) itens.push({ nome: ps[i].nome, pend });
  });
  return itens;
}

export const lerNavegador = () => api("/api/navegador");
export const gravarNavegador = campos => api("/api/config", campos);
export const abrirPasta = qual => api("/api/navegador/abrir", { qual });
export const abrirExtensoes = navegador => api("/api/navegador/abrir", { qual: "extensoes", navegador });
export const verificarExtensao = () => api("/api/navegador/extensao-instalada");
export const lerHistoricoNavegador = () => api("/api/navegador/historico");

// o navegador deste PC; tolera nav nulo, "erro" ou de servidor antigo (sem a chave "navegador")
export function navegadorDe(nav) {
  const n = (nav && nav !== "erro" && nav.navegador) || {};
  const padrao = n.padrao || null, instalados = Array.isArray(n.instalados) ? n.instalados : [];
  const escolhido = (padrao && padrao.serve && instalados.find(i => i.id === padrao.id)) || instalados[0] || null;
  return { padrao, instalados, escolhido };
}
export const importarTemp = id => api(`/api/projetos/${U(id)}/importar-temp`, {});

export async function copiar(texto) {
  const recusa = () => new Error("Este navegador não deixa copiar por aqui. Abra o MOTOR MORPH no seu navegador de sempre e copie de lá.");
  if (!navigator.clipboard) throw recusa();
  await navigator.clipboard.writeText(String(texto || "")).catch(() => { throw recusa(); });  // o navegador recusa em inglês
}

// lista de prompts para usar em outra ferramenta: o arquivo salvo com o nome da linha volta sozinho para a cena
export function listaPrompts(p, f) {
  const csv = v => `"${String(v).replace(/"/g, '""')}"`;
  const linha1 = t => String(t).replace(/\s+/g, " ").trim();
  const texto = f === "csv"
    ? "\ufeffarquivo,cena,prompt\r\n" + p.pedidos.map(x => [x.arquivo, x.cena, linha1(x.prompt)].map(csv).join(",")).join("\r\n") + "\r\n"
    : p.pedidos.map(x => `${x.arquivo} | ${linha1(x.prompt)}`).join("\r\n") + "\r\n";
  return { texto, tipo: f === "csv" ? "text/csv" : "text/plain", nome: `prompts-${p.nome}.${f}` };
}

export function baixar({ texto, tipo, nome }) {
  const url = URL.createObjectURL(new Blob([texto], { type: tipo }));
  const a = Object.assign(document.createElement("a"), { href: url, download: nome });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
