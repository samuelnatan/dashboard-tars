// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api } from "../../api.js";
import { U } from "../../projeto.js";
// avatar da Pandorinha: importado para a montagem levar o arquivo junto (caminho solto dava 404)
import AVATAR from "../../estilo/marca/pandorinha-avatar.png";

export { AVATAR };
export const ANEXO_MAX_BYTES = 400 * 1024;
export const ACEITA_ANEXO = ".txt,.md,.srt,.vtt,.csv,.json,text/plain,text/markdown";

export const ETAPA_NOME = {
  plano_personagem: "personagem", cenas_claude: "cenas", render_personagem: "render", idiomas: "idiomas", trechos: "trechos",
  analise: "análise", plano: "plano das cenas", render_recorte: "render", lado_a_lado: "comparação", motor_pessoal: "animação",
  blocos3d: "animação 3D (Blocos)", roteiro: "roteiro", voz: "voz", tempos: "tempos", direcao: "direção", midia: "mídia",
  legenda: "legenda", render_cenas: "render", montagem: "montagem", miniatura: "miniatura", animado: "animação", fonte: "vídeo",
  transcricao: "transcrição", momentos: "cortes", render_cortes: "cortes",
};
const PASSO = ["roteiro", "voz", "producao", "producao", "producao", "entrega", "entrega"];
const TELA_ACAO = { biblioteca: "/bibliotecas/motion", mimico: "/mimico", apis: "/conexoes", fila: "/fila", voz: "/voz", inteligencia: "/inteligencia" };

// a conversa segue o endereço: projeto (/p/<id>/...) ou a área do Mímico; "" quando a tela não tem conversa própria
export function alvoDoCaminho(caminho) {
  const c = caminho || "";
  const m = /^\/p\/([^/?]+)/.exec(c);
  if (m) return "p:" + decodeURIComponent(m[1]);
  if (/^\/mimico(\/|$)/.test(c)) return "a:mimico";
  return "";
}
export const urlDoAlvo = alvo => !alvo ? "" : alvo.startsWith("p:") ? "/api/chat/" + U(alvo.slice(2)) : "/api/chat-area/" + alvo.slice(2);
export const projetoDoAlvo = alvo => (alvo && alvo.startsWith("p:") ? alvo.slice(2) : "");

export const lerConversa = url => api(url).then(r => r.mensagens || []);
export const mandarMensagem = (url, texto, anexo) => api(url, { texto, anexo });
export const desfazerRegra = id => api("/api/preferencias/remover", { id });
export const produzirAte = (id, ate) => api(`/api/projetos/${U(id)}/etapa`, { ate });
export const nomeDaEtapa = v => ETAPA_NOME[v] || v;

// para onde leva uma ação sugerida (passo do vídeo ou outra tela); null quando ela não é de navegar
export function destinoDaAcao(a, id) {
  if (a.tipo === "passo") return id ? `/p/${U(id)}/${PASSO[+a.valor] || "roteiro"}` : "/";
  if (a.tipo === "tela") return TELA_ACAO[a.valor] || "/";
  return null;
}

export async function lerAnexo(arquivo) {
  if (arquivo.size > ANEXO_MAX_BYTES) throw new Error("Anexo grande demais (até 400 KB de texto).");
  const texto = await arquivo.text();
  if (/\u0000/.test(texto.slice(0, 2000))) throw new Error("Esse arquivo não é de texto. Anexe roteiro, legenda ou notas.");
  return { nome: arquivo.name, texto };
}

export const ordenarProjetos = ps => [...(ps || [])].sort((a, b) => (b.atualizado || "").localeCompare(a.atualizado || ""));

// ---------- Procurar ----------
export const TELAS_P = [
  ["Bibliotecas de motion", "/bibliotecas/motion"], ["Biblioteca de sons", "/bibliotecas/sons"], ["Mímico", "/mimico"], ["Vozes", "/voz"],
  ["Conexões e APIs", "/conexoes"], ["Inteligência", "/inteligencia"], ["Fila e pendências", "/fila"], ["Ajustes", "/ajustes"],
  ["Estúdio de Shorts", "/shorts"], ["Novo vídeo longo", "/novo/longo"],
];
export const semAcento = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const ehShort = p => !!p && (p.formato === "9:16" || ["cortes", "recorte"].includes(p.modo));

// a etapa certa para abrir cada vídeo, como P.inicio na tela atual
export function inicioDe(p) {
  const n = "/p/" + U(p.nome);
  if (p.modo === "cortes" || p.modo === "recorte") return n + "/cortes";
  if (ehShort(p)) return n + "/curiosidades";
  const producao = ["direcao", "midia", "legenda", "render_cenas", "montagem", "tempos", "animado", "plano_personagem", "render_personagem"].includes(p.falta)
    || (p.estado === "rodando" && p.ultima_ok && p.ultima_ok !== "roteiro");
  const et = p.estado === "pronto" ? "entrega" : producao ? "producao"
    : p.falta === "voz" ? "voz" : p.ultima_ok === "roteiro" ? "voz" : p.chars ? "roteiro" : "ideia";
  return n + "/" + et;
}

export function projetoDaTela() {
  const m = /^#\/p\/([^/?]+)/.exec(location.hash);
  return m ? decodeURIComponent(m[1]) : "";
}
export const lerBlocos = id => api(`/api/blocos/${U(id)}`);
export const procurarNoServidor = q => api("/api/procurar?q=" + U(q));
export const aprovarBloco = (id, k) => api(`/api/blocos/${U(id)}/${k}/aprovar`, {});
export const ligarAutomatico = id => api(`/api/blocos/${U(id)}/automatico`, { ligado: true });
