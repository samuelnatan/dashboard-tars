// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api } from "../../api.js";

const U = encodeURIComponent;
export const GRUPO = { minha: "Minha", pacote: "Pacote de vozes", premium: "Premium", estudio: "Vozes de estúdio", fleurs: "FLEURS" };
export const TONS = ["tom-roxo", "tom-coral", "tom-ambar", "tom-noite"];

// as três leituras de carregar() na tela atual; só a lista de vozes é obrigatória
export async function lerBiblioteca() {
  const [vz, fv, ct] = await Promise.allSettled([api("/api/vozlab/omnivoice/voices"), api("/api/voz/favoritos"),
    api("/api/vozlab/omnivoice/catalogo")]);
  if (vz.status !== "fulfilled") throw vz.reason;
  return {
    vozes: (vz.value.voices || []).filter(v => v.id !== "ov_design"),
    vitrine: vz.value.vitrine || { total: 0, vozes: [] },
    favs: fv.status === "fulfilled" ? fv.value.ids || [] : [],
    catalogo: ct.status === "fulfilled" ? (ct.value.vozes || []).map(c => ({ id: c.nome || c.id || c, name: c.nome || c.name || c, catalogo: true })) : [],
  };
}

// mesma conta de bibliotecaHtml: contagem por idioma com os outros filtros aplicados; "outros" sempre por último
export function montarLista(d, filtro, F, busca, ordem) {
  const q = busca.trim().toLowerCase();
  const lista = filtro === "catalogo" ? d.catalogo
    : d.vozes.filter(v => (filtro === "favoritas" ? d.favs.includes(v.id) : filtro === "minhas" ? v.grupo === "minha" || v.grupo === "pacote" : true));
  const lg = v => v.language || "outros";
  const passa = v => v.catalogo || ((!F.genero || (v.genero || "nao") === F.genero) && (!F.grupo || v.grupo === F.grupo));
  const base = lista.filter(v => passa(v) && (!q || `${v.name || ""} ${v.alias || ""} ${v.description || ""}`.toLowerCase().includes(q)));
  let todas = base.filter(v => v.catalogo || !F.idioma || lg(v) === F.idioma);
  if (ordem === "nome") todas = [...todas].sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR"));
  const cont = {};
  base.forEach(v => { if (!v.catalogo) cont[lg(v)] = (cont[lg(v)] || 0) + 1; });
  if (F.idioma && !cont[F.idioma]) cont[F.idioma] = 0;
  const idiomas = Object.keys(cont).sort((a, b) => (a === "outros") - (b === "outros") || cont[b] - cont[a]);
  return { todas, cont, idiomas, totalBase: base.filter(v => !v.catalogo).length };
}

// o servidor lê o campo "arquivo" de um formulário (igual a enviarRef e enviarPacote da tela atual)
async function enviarForm(caminho, arquivo) {
  const fd = new FormData();
  fd.append("arquivo", arquivo);
  const r = await fetch(caminho, { method: "POST", body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.erro) throw new Error(j.erro || r.statusText || `erro ${r.status}`);
  return j;
}

export const favoritar = (id, marcar) => api("/api/voz/favoritos", { id, marcar });
export const removerVoz = id => api("/api/vozlab/omnivoice/remover-voz", { id });
export const lerArquivos = () => api("/api/voz-motor/arquivos").then(r => r.arquivos || []);
export const urlArquivo = id => `/api/voz-motor/arquivos/${U(id)}`;
export const urlJob = job => `/api/vozlab/omnivoice/painel/${U(job)}/audio`;
export const enviarRef = f => enviarForm("/api/vozlab/omnivoice/referencia", f);
export const enviarPacote = f => enviarForm("/api/vozlab/omnivoice/pacote", f);
export const importarPacote = (token, nome) => api("/api/vozlab/omnivoice/pacote/importar", { token, nome, idioma: "pt", autorizo: true });
export const escolherPasta = () => api("/api/entrega/escolher-pasta", { titulo: "Escolha a pasta com as vozes" });
export const verPasta = pasta => api("/api/vozlab/omnivoice/pacote/pasta", { pasta });
export const importarPasta = pasta => api("/api/vozlab/omnivoice/pacote/pasta/importar", { pasta, idioma: "pt", autorizo: true });
export const transcrever = (refId, idioma) => api("/api/voz-motor/transcrever", { ref_id: refId, idioma }).then(r => r.texto || "");
export const salvarClone = c => api("/api/voz-motor/salvar-clone", c);
export const salvarDescrita = (job, descricao) => api("/api/voz-motor/salvar-descrita", { job, descricao, idioma: "pt" });
export const gerar = p => api("/api/vozlab/omnivoice/painel/gerar", p);
export const lerMotor = () => api("/api/vozlab/omnivoice/status");
export const controlarMotor = action => api("/api/vozlab/omnivoice/control", { action });
export const lerAjustes = () => api("/api/voz-motor/ajustes");
export const salvarAjustes = campos => api("/api/voz-motor/ajustes", { campos });
export const restaurarAjustes = () => api("/api/voz-motor/ajustes/restaurar", {});

// teste curto (acompanharSilencioso da tela atual): resolve quando o áudio fica pronto; aoMudar recebe a situação a cada volta
export function esperar(job, aoMudar) {
  return new Promise((pronto, falhou) => {
    const t = setInterval(async () => {
      const s = await api(`/api/vozlab/omnivoice/painel/${U(job)}`).catch(e => ({ situacao: "falhou", erro: e.message }));
      if (aoMudar) aoMudar(s.situacao || "");
      if (s.situacao === "pronto") { clearInterval(t); pronto(s); }
      else if (["falhou", "cancelado"].includes(s.situacao)) { clearInterval(t); falhou(new Error("O teste não saiu: " + (s.erro || s.situacao))); }
    }, 1200);
  });
}

// ---- ajustes do motor: os mesmos nomes, textos e limites de voz.js (AJ, QUAL, NATIVOS) ----
export const AJ = { "min_chunk_chars": ["Bloco mínimo", "", "car."], "empacotar_frases": ["Juntar frases curtas", "num bloco só, até o tamanho do bloco", ""],
  "revisao_whisper.wer_idioma": ["Idioma errado", "só reprova com erro acima de (0 a 1)", ""], "pausas_ms.oracao": ["Pausa de oração", "", "ms"], "pausas_ms.frase": ["Pausa de frase", "", "ms"], "pausas_ms.paragrafo": ["Pausa de parágrafo", "", "ms"],
  "volume.target_lufs": ["Volume alvo", "", "LUFS"], "volume.max_gain_db": ["Ganho máximo", "", "dB"], "volume.max_dbtp": ["Pico máximo", "limitador", "dBTP"],
  "emendas.crossfade_ms": ["Emenda entre blocos", "crossfade", "ms"], "emendas.trim_margin_ms": ["Margem do corte de silêncio", "", "ms"], "emendas.trim_threshold_db": ["Corte de silêncio", "abaixo de", "dB"],
  "revisao_whisper.modelo": ["Modelo", "na placa de vídeo", ""], "revisao_whisper.max_tentativas_extra": ["Refazer sozinho", "com semente nova, até", "×"],
  "revisao_whisper.cobertura_min": ["Fala cortada", "cobertura mínima", ""], "revisao_whisper.cobertura_max": ["Fala sobrando", "cobertura máxima", ""], "revisao_whisper.multiplo_desvio": ["Bloco fora da curva", "múltiplo do desvio", "×"] };
export const NATIVOS = [["t_shift", "t_shift", "onde o modelo gasta os passos", 0.01, 1, 0.01], ["position_temperature", "Temperatura da posição", "", 0, 20, 0.5],
  ["class_temperature", "Temperatura do som", "0 = mais estável", 0, 2, 0.05], ["layer_penalty_factor", "Penalidade por camada", "", 0, 10, 0.5],
  ["audio_chunk_duration", "Divisão interna: pedaços de", "segundos (pausas \"do modelo\")", 5, 60, 1], ["audio_chunk_threshold", "… a partir de", "segundos", 10, 300, 5]];
export const NUM_Q = ["num_step", "speed", "guidance_scale", "duration", "seed", ...NATIVOS.map(x => x[0])];
export const rascunhoQ = a => Object.fromEntries(NUM_Q.map(k => [k, a[k] == null ? "" : String(a[k])]));

export const camposDoServidor = a => Object.fromEntries(Object.keys(AJ).map(k => {
  const f = (a.fabrica || {})[k], at = (a.atual || {})[k];
  return [k, typeof f === "boolean" ? at ?? f : at == null ? "" : String(at)];
}));

export function montarCampos(camp, fabrica) {
  const campos = {};
  Object.keys(AJ).forEach(k => {
    const x = camp[k];
    if (typeof fabrica[k] === "boolean") campos[k] = !!x;
    else if (x !== "" && x != null) campos[k] = k === "revisao_whisper.modelo" ? x : +x;
  });
  return campos;
}
