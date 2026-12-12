// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api } from "../../api.js";
import { U } from "../../projeto.js";

// nomes das etapas em português, os mesmos de P.ETAPA_NOME na tela atual
export const ETAPA_NOME = {
  plano_personagem: "personagem", cenas_claude: "cenas", render_personagem: "render", idiomas: "idiomas", trechos: "trechos",
  analise: "análise", plano: "plano das cenas", render_recorte: "render", lado_a_lado: "comparação", motor_pessoal: "animação",
  blocos3d: "animação 3D (Blocos)", roteiro: "roteiro", voz: "voz", tempos: "tempos", direcao: "direção", midia: "mídia",
  legenda: "legenda", render_cenas: "render", montagem: "montagem", miniatura: "miniatura", fonte: "vídeo",
  transcricao: "transcrição", momentos: "cortes", render_cortes: "cortes",
};

export const ehShort = p => !!p && (p.formato === "9:16" || ["cortes", "recorte"].includes(p.modo));
export const pct = x => Math.round(Math.max(0, Math.min(1, +x || 0)) * 100);
export const seg = s => { s = Math.max(0, Math.round(+s || 0)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
export const duracao = p => (p && p.minutos ? seg(Math.round(p.minutos * 60)) : "");
export const etapa = k => ETAPA_NOME[k] || k || "";
export const gb = x => String(x ?? 0).replace(".", ",");
export const fmt = n => Number(n || 0).toLocaleString("pt-BR");
export const maiuscula = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
// áreas que a versão distribuída não tem (o mesmo html[data-fora] da tela atual)
export const fora = k => (document.documentElement.dataset.fora || "").split(" ").includes(k);

// a etapa que abre ao clicar no vídeo: mesma regra de P.inicio na tela atual
export function inicio(p) {
  const base = "/p/" + U(p.nome);
  if (p.modo === "cortes" || p.modo === "recorte") return base + "/cortes";
  if (ehShort(p)) return base + "/curiosidades";
  const producao = ["direcao", "midia", "legenda", "render_cenas", "montagem", "tempos", "plano_personagem", "render_personagem"];
  const et = p.estado === "pronto" ? "entrega"
    : producao.includes(p.falta) || (p.estado === "rodando" && p.ultima_ok && p.ultima_ok !== "roteiro") ? "producao"
    : p.falta === "voz" || p.ultima_ok === "roteiro" ? "voz" : p.chars ? "roteiro" : "ideia";
  return base + "/" + et;
}

// o estado em palavras (a mesma conta de P.frase), no formato da lista do protótipo
export function estadoDe(p) {
  if (p.estado === "rodando") return { classe: "producao", titulo: "Em produção", resto: `${ETAPA_NOME[p.etapa_atual] || "produzindo"} ${pct(p.progresso)}%`, progresso: pct(p.progresso) };
  if (p.estado === "falhou") return { classe: "parou", titulo: `Parou em ${ETAPA_NOME[p.falhou_em] || "uma etapa"}` };
  if (p.estado === "pronto") return { classe: "pronto", titulo: p.fechado ? "Aprovado e fechado" : "Pronto", resto: duracao(p) };
  if (p.falta) return { classe: "espera", titulo: "Esperando você", resto: ETAPA_NOME[p.falta] || "próxima etapa" };
  return { classe: "", titulo: "Rascunho" };
}

export const chaveEstado = p => (p.estado === "rodando" ? "rodando" : p.estado === "falhou" ? "falhou" : p.estado === "pronto" ? "pronto" : p.falta ? "espera" : "rascunho");
export const ESTADOS = [["", "Todos"], ["rodando", "Em produção"], ["espera", "Esperando você"], ["falhou", "Parou"], ["pronto", "Pronto"], ["rascunho", "Rascunho"]];
export const FORMATOS = [["", "Todos"], ["longo", "Vídeos longos"], ["short", "Shorts"]];
export const SEM_PASTA = "__sem";

export const ordenar = ps => [...ps].sort((a, b) => String(b.atualizado || "").localeCompare(String(a.atualizado || "")));
// pasta que não existe mais conta como "sem pasta", como na tela atual
export const pastaDe = (p, pastas) => (p.pasta && pastas.includes(p.pasta) ? p.pasta : "");

const semAcento = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function filtrar(ps, f, pastas) {
  const t = semAcento(f.texto.trim());
  return ps.filter(p => (!t || semAcento(p.titulo || p.nome).includes(t))
    && (!f.estado || chaveEstado(p) === f.estado)
    && (!f.formato || (f.formato === "short") === ehShort(p))
    && (!f.pasta || (f.pasta === SEM_PASTA ? !pastaDe(p, pastas) : pastaDe(p, pastas) === f.pasta))
    && !!p.arquivado === !!f.arquivados);
}

export function quando(t) {
  if (!t) return { texto: "", iso: "" };
  const d = new Date(t);
  if (isNaN(d)) return { texto: String(t), iso: "" };
  const hoje = new Date(), ontem = new Date();
  ontem.setDate(hoje.getDate() - 1);
  const h = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const texto = d.toDateString() === hoje.toDateString() ? `hoje, ${h}` : d.toDateString() === ontem.toDateString() ? `ontem, ${h}`
    : d.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "");
  return { texto, iso: d.toISOString() };
}

// o mesmo contador da barra da tela atual: produções rodando + tarefas + Mímico
export const contaFila = f => (!f ? 0 : (f.projetos || []).filter(p => p.estado === "rodando").length + (f.tarefas || []).length + (f.mimico || []).length);

// cor da miniatura só decora (o servidor não manda capa na lista): sai sempre a mesma para o mesmo vídeo
const TONS = ["tom-ambar", "tom-noite", "tom-roxo", "tom-coral", ""];
export const tomDe = nome => TONS[[...String(nome || "")].reduce((s, c) => s + c.charCodeAt(0), 0) % TONS.length];

// ---------- chamadas ao servidor (rotas_pastas.py, as mesmas da tela atual) ----------
export const lerPastas = () => api("/api/pastas").then(r => r.pastas || []);
export const criarPasta = nome => api("/api/pastas", { acao: "criar", nome });
export const renomearPasta = (nome, novo) => api("/api/pastas", { acao: "renomear", nome, novo });
export const apagarPasta = nome => api("/api/pastas", { acao: "apagar", nome });
export const apagarPastaTudo = (nome, confirmar) => api("/api/pastas", { acao: "apagar_tudo", nome, confirmar });
export const porNaPasta = (id, pasta) => api(`/api/projetos/${U(id)}/pasta`, { pasta });
export const renomearVideo = (id, titulo) => api(`/api/projetos/${U(id)}/renomear`, { titulo });
export const excluirVideo = (id, titulo) => api(`/api/projetos/${U(id)}/excluir`, { titulo });
export const fecharProjeto = id => api(`/api/projetos/${U(id)}/fechar`, {});
export const limparRender = id => api(`/api/projetos/${U(id)}/limpar-render`, {});
// arquivar e duplicar: as mesmas rotas da tela atual (web.py)
export const arquivarVideo = (id, arquivar) => api(`/api/projetos/${U(id)}/arquivar`, { arquivar });
export const duplicarVideo = id => api(`/api/projetos/${U(id)}/duplicar`, {});
export const cancelarVideo = id => api(`/api/projetos/${U(id)}/cancelar`, {});  // a mesma rota do Cancelar da Fila

// a fila (/api/fila-unica) não traz os arquivados: o servidor os tira de lá. Eles vêm da lista completa de projetos.
export const lerArquivados = async () => { const r = await api("/api/projetos"); return (Array.isArray(r) ? r : r.projetos || []).filter(p => p.arquivado); };
