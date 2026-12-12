// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api, enviarArquivo } from "../../api.js";
import { U } from "../../projeto.js";

export const ALT_MIN = 26, ALT_MAX = 90, PPQ_MAX = 40;
export const VELS = [0.5, 0.75, 1, 1.25, 1.5, 2];

// as mesmas rotas da tela atual (/api/linha/<id>): sem corpo é leitura, com corpo é POST
export const linhaApi = (id, acao, corpo) => api(`/api/linha/${U(id)}${acao ? "/" + acao : ""}`, corpo);
export const arq = (id, c) => `/arquivo/${U(id)}/${String(c).replace(/\\/g, "/").split("/").map(encodeURIComponent).join("/")}`;
export const qpsDe = e => (e && e.documento && e.documento.qps) || 30;
export const virgula = (n, casas = 1) => Number(n || 0).toFixed(casas).replace(".", ",");
// tempo legível: m:ss (h:mm:ss acima de 1 h) e o quadro depois do ponto (0:44.14 = 44 s e 14 quadros)
export function tc(f, qps, quadro = true) {
  f = Math.max(0, Math.round(f || 0));
  const s = Math.floor(f / qps), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, "0");
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${ss}${quadro ? "." + String(f % qps).padStart(2, "0") : ""}`;
}
export const seqDe = e => e.documento.sequencias.find(s => s.id === e.documento.aberta) || e.documento.sequencias[0];
export const pronto = c => !c.estado || c.estado === "pronto";
export const editavel = e => !!(e && e.documento && e.documento.editavel && !e.documento.somente_leitura);
export const totalDe = e => Math.max(e ? e.duracao || 0 : 0, qpsDe(e) * 10);
// trilha de vídeo mais alta: as miniaturas aparecem
export const altura = (t, alt) => (t.recolhida ? 18 : t.tipo === "video" ? alt + 18 : alt);
export const fonteDe = (c, doc) => (["imagem", "titulo", "motion", "cor", "som"].includes(c.tipo) ? null : ((doc.acervo[c.midia] || {}).quadros ?? null));
export const midiaDe = (c, t, e) => (t && t.tipo === "video" && (c.origem || {}).cena != null ? ((e.pecas || {}).midias || {})[c.origem.cena] || null : null);
export const TIPO_TXT = { video: "vídeo real", foto: "foto real", ia: "imagem gerada", motion: "motion" };
export const EST_TXT = { gerando: "sendo feito agora", fila: "na fila", falhou: "falhou" };

export function classeClipe(c, t, doc, sel) {
  const it = doc.acervo[c.midia] || {};
  const k = t.tipo === "audio" ? (it.tipo === "som" ? "som" : t.papel === "fundo" ? "musica" : "narracao") : (c.origem || {}).motion ? "efeito" : "video";
  const est = c.estado === "gerando" ? " ger" : c.estado === "fila" ? " fila" : c.estado === "falhou" ? " falhou" : "";
  return `peca peca-${k}${est}${sel ? " sel" : ""}`;
}
export const etiquetas = c => [c.volume !== 1 && `vol ${Math.round(c.volume * 100)}%`, c.velocidade !== 1 && `${String(c.velocidade).replace(".", ",")}×`,
  (c.fade_in || c.fade_out) && "suave", (c.origem || {}).motion && "motion", c.estado === "falhou" && "falhou"].filter(Boolean);
export function dica(c, mi, qps) {
  const o = c.origem || {};
  return [c.nome || c.id, o.cena != null && `cena ${o.cena + 1}`, mi && (TIPO_TXT[mi.classe] || "") + (mi.provedor ? ` (${mi.provedor})` : ""), o.bloco && `bloco ${o.bloco}`,
    `${tc(c.inicio, qps)} → ${tc(c.inicio + c.dur, qps)} (${virgula(c.dur / qps)} s)`, !pronto(c) && EST_TXT[c.estado], "clique para abrir"].filter(Boolean).join(" · ");
}
// forma de onda da narração dentro do clipe: no máximo um ponto por pixel
export function picosDe(c, onda, doc, qps, w) {
  const it = doc.acervo[c.midia] || {};
  if (!onda || !onda.picos || it.caminho !== "audio/narracao.wav" || w < 8) return null;
  const a = Math.floor(c.entrada / qps * onda.por_s), b = Math.min(onda.picos.length, Math.ceil((c.entrada + c.dur * c.velocidade) / qps * onda.por_s));
  if (b - a < 2) return null;
  const passo = Math.max(1, Math.floor((b - a) / Math.max(8, w))), xs = [];
  for (let i = a; i < b; i += passo) { let m = 0; for (let j = i; j < Math.min(b, i + passo); j++) m = Math.max(m, onda.picos[j]); xs.push(m); }
  const cima = xs.map((v, i) => `${i},${(1 - v * 0.92).toFixed(3)}`), baixo = xs.map((v, i) => `${i},${(1 + v * 0.92).toFixed(3)}`).reverse();
  return { n: xs.length, pontos: cima.join(" ") + " " + baixo.join(" ") };
}

// prévia leve: o clipe que aparece (ou fala) neste quadro
export function noPrograma(seq, f, tipo) {
  const ordem = seq.trilhas.filter(t => t.tipo === tipo && !(tipo === "video" ? t.escondida : t.muda) && (tipo === "video" || t.papel === "fala")).map(t => t.id);
  return seq.clipes.filter(c => ordem.includes(c.trilha) && c.midia && c.inicio <= f && f < c.inicio + c.dur && pronto(c))
    .sort((a, b) => ordem.indexOf(a.trilha) - ordem.indexOf(b.trilha))[0];
}
export function sincronizar(el, c, f, tocar, vel, e, id) {
  const it = c && e.documento.acervo[c.midia];
  if (!c || !it || !it.caminho) { el.pause(); return false; }
  const url = arq(id, it.caminho), t = (c.entrada + (f - c.inicio) * c.velocidade) / qpsDe(e);
  if (el.dataset.src !== url) {
    el.dataset.src = url; el.src = url;
    el.addEventListener("loadedmetadata", () => { el.currentTime = t; if (tocar) el.play().catch(() => {}); }, { once: true });
    return true;
  }
  if (!tocar || Math.abs(el.currentTime - t) > 0.25) el.currentTime = t;
  el.playbackRate = Math.max(0.25, Math.min(4, Math.abs(vel || 1) * c.velocidade));
  if (tocar && vel > 0 && el.paused) el.play().catch(() => {});
  if (!tocar && !el.paused) el.pause();
  return true;
}
// põe um elemento fixo no ponto da tela mesmo dentro de vidro (o vidro muda a referência do "fixo")
export function fixar(el, x, y) {
  el.style.left = x + "px"; el.style.top = y + "px";
  const r = el.getBoundingClientRect();
  el.style.left = 2 * x - r.left + "px"; el.style.top = 2 * y - r.top + "px";
}

// trocar a mídia da cena: as mesmas rotas da tela atual
export const bancosDe = e => (e.pecas || {}).bancos || ["pixabay", "pexels", "wikimedia"].map(b => ({ id: b, nome: b[0].toUpperCase() + b.slice(1), chave: true }));
export const buscarMaterial = (prov, q, video) => api(`/api/material?provedor=${U(prov)}&q=${U(q)}&video=${video ? 1 : 0}`);
export const usarMaterial = (id, n, cand) => api(`/api/projetos/${U(id)}/usar-material/${n}`, { ...cand, confirmado: true });
export const montarDeNovo = id => api(`/api/projetos/${U(id)}/etapa`, { ate: "montagem", refazer: false });
export const trocarCenaArquivo = (id, n, f) => enviarArquivo(`/api/projetos/${U(id)}/trocar-cena/${n}`, f);
export const reprovarBloco = (id, b, desde) => api(`/api/blocos/${U(id)}/${b}/reprovar`, { desde });
export const DESDE = [["voz", "Voz"], ["direcao", "Direção (cenas e motion)"], ["midia", "Mídia"], ["render_cenas", "Render das cenas"]];

export const ATALHOS_TXT = [["Espaço", "Tocar / pausar"], ["← / →", "Quadro anterior / próximo"], ["Shift + ← / →", "Voltar / avançar 1 s"],
  ["↑ / ↓", "Corte anterior / próximo"], ["J / K / L", "Tocar para trás / parar / para frente (aperte de novo para acelerar)"], ["Ctrl + Z", "Desfazer"],
  ["Ctrl + Shift + Z / Ctrl + Y", "Refazer"], ["Ctrl + S", "Salvar versão"], ["Delete / Backspace", "Apagar (deixa buraco)"], ["Shift + Delete", "Apagar e fechar o buraco"],
  ["C", "Dividir na agulha"], ["V / B", "Ferramenta selecionar / lâmina"], ["S", "Ímã liga / desliga"], ["Ctrl + A", "Selecionar tudo"],
  ["Ctrl + = / Ctrl + −", "Aproximar / afastar"], ["Shift + Z", "Caber tudo"], ["Ctrl + D", "Duplicar"], ["Alt + ← / →", "Empurrar 1 quadro (com Shift: 5)"],
  ["Q / W", "Aparar o começo / o fim até a agulha"], ["[ / ]", "Velocidade da peça"], ["?", "Lista de atalhos"]];
export const ATALHOS_BREVE = [["M", "Marcador na agulha"], ["Ctrl + Alt + C / V", "Copiar e colar efeitos"], ["Ctrl + K", "Procurar tudo"]];
