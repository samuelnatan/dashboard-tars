// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api, enviarArquivo } from "../../api.js";
import { U, configurar } from "../../projeto.js";

// estado de cada cena e da revisão: os mesmos de CN_ST e CN_REV da tela atual
export const ST = { pronta: ["Pronta", "ok"], a_validar: ["A validar", "atencao"], a_preparar: ["A preparar", "info"], sem_material: ["Sem material", "atencao"] };
export const REV = { ok: ["OK", "ok"], atencao: ["Atenção", "atencao"], erro: ["Não combina", "erro"], pendente: ["Pendente", "atencao"],
  conferir: ["A conferir", "atencao"], manual: ["Escolha sua", "info"], na: ["Não se aplica", "cinza"] };
export const SELO = { ok: "selo selo-ok", atencao: "selo selo-atraso", erro: "selo selo-atraso", info: "selo", cinza: "selo selo-breve" };
export const rev = k => REV[k] || ["—", "cinza"];
export const precisaAtencao = c => c.status === "a_validar" || c.status === "sem_material";

export const FONTES = [["pexels", "Pexels"], ["pixabay", "Pixabay"], ["unsplash", "Unsplash"], ["europeana", "Europeana"], ["nasa", "NASA"],
  ["youtube", "YouTube / yt-dlp"], ["wikimedia", "Wikimedia"]];
export const PROV = [["pexels", "Pexels"], ["pixabay", "Pixabay"], ["unsplash", "Unsplash"], ["europeana", "Europeana"], ["nasa", "NASA"],
  ["youtube", "YouTube"], ["wikimedia", "Wikimedia"]];
export const nomeProv = k => (PROV.find(x => x[0] === k) || [k, k])[1];
export const FILTROS = [["todas", "Todas"], ["a_validar", "A validar"], ["a_preparar", "A preparar"], ["sem_material", "Sem material"],
  ["pronta", "Prontas"], ["motion", "Só motion"], ["filmagem", "Só filmagem e fotos"], ["ia", "Só imagens IA"]];
export const filtrar = (cs, f) => cs.filter(c => f === "todas" || c.status === f || (f === "motion" && c.meio === "motion")
  || (f === "filmagem" && c.tipo === "estoque" && c.meio !== "motion") || (f === "ia" && c.tipo === "ia"));

export const nCena = n => String(n + 1).padStart(2, "0");
export const durDe = c => Math.max(0, (c.fim || 0) - (c.ini || 0));
export const segTxt = s => `${(+s || 0).toFixed(1).replace(".0", "").replace(".", ",")} s`;
export const ehLink = u => /^https?:\/\//i.test(String(u || ""));
export const arquivoUrl = (id, f) => `/arquivo/${U(id)}/${String(f).split("/").map(U).join("/")}`;
export function tipoDe(c) {
  if (c.meio === "motion") return "Motion";
  if (c.tipo === "ia") return "Imagem IA";
  if (c.tipo === "proprio") return "Seu material";
  return c.meio === "foto" ? "Foto" : "Filmagem";
}
const PROVEDOR = { usuario: "Seu arquivo", geracao_externa: "Geração externa", pollinations: "Imagem IA", openai: "Imagem IA (OpenAI)" };
export function fonteTxt(c) {
  const f = c.fonte || {};
  if (f.provedor) return PROVEDOR[f.provedor] || f.provedor.replace(/^./, x => x.toUpperCase());
  return c.meio === "motion" ? "Motion por código" : "Fonte a selecionar";
}

// o que o juiz visual achou de um material, em estado de revisão
export const ENCAIXE = { certo: "combina", generico: "genérico", errado: "não combina" };
export const compatDe = a => a ? ({ certo: "ok", generico: "atencao", errado: "erro" }[a.encaixe] || "pendente") : "pendente";
export const epocaDe = a => !a ? "pendente" : a.encaixe === "errado" ? "erro"
  : (a.problemas || []).some(x => /[ée]poca|lugar|local/i.test(x)) ? "atencao" : "ok";
export const qualidadeDe = a => a ? ({ boa: "ok", ok: "ok", fraca: "atencao" }[a.qualidade] || "pendente") : "pendente";
const nota = v => ({ certo: 0, generico: 1, errado: 9 }[v.encaixe] ?? 9) * 3 + ({ boa: 0, ok: 1, fraca: 2 }[v.qualidade] ?? 2);
export const melhorDe = r => r.slice().sort((x, y) => nota(x) - nota(y))[0];

// as mesmas rotas que a tela atual chama
export const lerPainel = id => api(`/api/cenas/${U(id)}/painel`);
export const buscarMaterial = ({ provedor, q, video, orient }) =>
  api(`/api/cenas/material?provedor=${U(provedor)}&q=${U(q)}&video=${video ? 1 : 0}&orient=${U(orient)}`);
export const julgarMaterial = (id, n, candidatos) => api(`/api/cenas/${U(id)}/julgar/${n}`, { candidatos });
export function usarMaterial(id, n, s, { motivo, ini, fim }) {
  if (s.provedor === "youtube") return api(`/api/cenas/${U(id)}/usar-youtube/${n}`, { video_id: s.video_id, ini, fim, motivo: motivo || "", confirmado: true });
  return api(`/api/projetos/${U(id)}/usar-material/${n}`, { ...s, motivo: motivo || "", confirmado: true });
}
export const trocarCena = (id, n, arquivo) => enviarArquivo(`/api/projetos/${U(id)}/trocar-cena/${n}`, arquivo);
export const virarMotion = (id, n) => api(`/api/projetos/${U(id)}/cena/${n}`, { tipo: "motion" });
export const salvarBusca = (id, p, campos) => configurar(id, { busca: { ...(((p || {}).entrada || {}).busca || {}), ...campos } });
export const salvarFontes = (id, v) => configurar(id, { busca_fontes: v });

// o número no nome do arquivo diz a cena (cena_03.png vai para a cena 3), como na tela atual
export async function importarVarios(id, arquivos) {
  let ok = 0;
  const erros = [];
  for (const f of arquivos) {
    const m = f.name.match(/(\d{1,4})/);
    if (!m) { erros.push(`${f.name}: sem número de cena no nome`); continue; }
    try { await trocarCena(id, +m[1] - 1, f); ok++; } catch (e) { erros.push(`${f.name}: ${e.message}`); }
  }
  return { ok, erros };
}

// conta das cenas por origem do material: só quantidades, o preço não vem do servidor
export function estimar(cenas, p) {
  const t = { real: 0, ia: 0, motion: 0, proprio: 0, sem: 0 };
  cenas.forEach(c => {
    if (c.meio === "motion") t.motion++;
    else if (c.tipo === "ia") t.ia++;
    else if (c.tipo === "proprio") t.proprio++;
    else if (c.status === "sem_material") t.sem++;
    else t.real++;
  });
  const e = (p && p.entrada) || {};
  return { ...t, total: cenas.length, caracteres: ((p && p.roteiro) || {}).caracteres || e.chars_alvo || 0, tipos: (e.ritmo || {}).tipos || null };
}
