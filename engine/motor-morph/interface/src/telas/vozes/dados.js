// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api } from "../../api.js";

const U = encodeURIComponent;
const OV = "/api/vozlab/omnivoice";
export const FIM = ["pronto", "falhou", "cancelado"];

export const audioJob = (job, mp3) => `${OV}/painel/${U(job)}/audio${mp3 ? "?format=mp3" : ""}`;
export const audioBloco = (job, idx) => `${OV}/painel/${U(job)}/bloco/${U(idx)}/audio`;

export const lerMotor = () => api(OV + "/status");
export const mandarMotor = acao => api(OV + "/control", { action: acao });
export const motorCarregado = m => !!m && !m.erro && !!(m.model_loaded || m.loaded || m.status === "ready");

export const gerar = pd => api(OV + "/painel/gerar", pd);
export const situacao = job => api(`${OV}/painel/${U(job)}`);
export const cancelar = job => api(`${OV}/painel/${U(job)}/cancelar`, {});
export const lerBlocos = job => api(`${OV}/painel/${U(job)}/blocos`);
export const refazer = (job, blocos) => api(`${OV}/painel/${U(job)}/refazer`, { blocos });
export const lerHistorico = () => api(OV + "/historico").then(r => r.geracoes || []);
export const excluirHistorico = id => api(`${OV}/historico/${U(id)}/excluir`, {});

export const lerRitmo = id => api("/api/voz-motor/ritmo" + (id ? "?voz=" + U(id) : ""));
export const lerVozes = () => api(OV + "/voices").then(r => (r.voices || []).filter(v => v.id !== "ov_design"));
export const lerFavoritas = () => api("/api/voz/favoritos").then(r => r.ids || []);

// a tela atual usa a lista de projetos que o programa já tem em memória; aqui ela é lida do servidor
export const lerProjetos = () => api("/api/projetos").then(r => (Array.isArray(r) ? r : r.projetos || []));
export const usarNarracao = (nome, job, cfg) => api(`/api/projetos/${U(nome)}/usar-narracao`, { job, voz_cfg: cfg });

export function textoSituacao(s, pausado) {
  const t = { preparando: "Preparando o motor", na_fila: "Na fila", "aguardando a placa": "Esperando a placa de vídeo", gerando: "Gerando os blocos", pronto: "Pronto",
    falhou: "Falhou: " + (s.erro || ""), cancelado: pausado ? "Pausado · os blocos prontos ficam guardados" : "Cancelado" }[s.situacao];
  return t || s.situacao || "…";
}
export const revisaoTexto = r => (r && typeof r === "object" ? Object.entries(r).map(([k, x]) => `${k} ${typeof x === "object" ? JSON.stringify(x) : x}`).join(" · ") : String(r));
