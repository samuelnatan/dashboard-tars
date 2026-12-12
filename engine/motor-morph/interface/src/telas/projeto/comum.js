// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useState } from "react";
import { api } from "../../api.js";

// as etapas do vídeo longo, na ordem da trilha (a mesma de P.ETAPAS_LONGO na tela atual)
export const ETAPAS = [["ideia", "Ideia"], ["referencia", "Referência"], ["tamanho", "Tamanho"], ["motion", "Motion"], ["material", "Material"],
  ["roteiro", "Roteiro"], ["voz", "Voz"], ["producao", "Produção"], ["entrega", "Entrega"]];
// o resumo do que já foi feito olha só as etapas do plano (como ORDEM em longo.js)
export const ORDEM_PLANO = ["ideia", "referencia", "tamanho", "motion", "material", "roteiro", "voz"];
// telas que moram dentro de uma etapa da trilha
export const TRILHA_DE = { previa: "producao", linha: "producao" };
export const ROTULO_ETAPA = { ...Object.fromEntries(ETAPAS), previa: "Prévia", linha: "Linha do tempo", conversa: "Conversa" };

// o capítulo do guia de cada etapa (o "Ver no guia" da faixa)
export const CAP_DA_ETAPA = { ideia: "cap-inicio", referencia: "cap-inicio", tamanho: "cap-inicio", motion: "cap-inicio", material: "cap-inicio",
  roteiro: "cap-roteiro", voz: "cap-roteiro", producao: "cap-producao", previa: "cap-producao", linha: "cap-linha", entrega: "cap-entrega", conversa: "cap-comecar" };
export const FAIXA = {
  ideia: "monta o plano do vídeo, começando pela ideia. Nada roda ainda: o projeto nasce como rascunho.",
  referencia: "anexa até 3 roteiros de referência. A Motor MORPH usa o jeito deles, nunca o texto.",
  tamanho: "escolhe o tamanho do roteiro, em caracteres com espaços. Os minutos são estimativa.",
  motion: "escolhe o estilo de motion, o efeito e a câmera do vídeo.",
  material: "diz de que é feita cada cena. As partes somam sempre 100%.",
  roteiro: "a Motor MORPH escreve o roteiro com tudo o que você escolheu. Você lê, aprova ou pede mudança.",
  voz: "escolhe quem narra e manda narrar o roteiro aprovado.",
  producao: "acompanha a produção das cenas e a montagem do vídeo.",
  previa: "mostra os primeiros segundos do vídeo para você conferir antes de montar o resto.",
  linha: "mostra o vídeo cena por cena, na linha do tempo.",
  conversa: "a conversa com a Motor MORPH só sobre este vídeo: peça mudanças, tire dúvidas, peça para conferir.",
  entrega: "o vídeo pronto, para conferir e baixar."
};

// começo do aviso que o servidor escreve em motor_morph/nucleo/producao/antes_de_produzir.py (SEM_IA)
export const SEM_IA = "Nenhuma IA de texto pronta";
export const fmt = n => Number(n || 0).toLocaleString("pt-BR");
export const seg = s => { s = Math.max(0, Math.round(+s || 0)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
// minutos estimados pela fala da voz (cpm do projeto); o áudio final dá o tempo real
export const minutos = (c, p) => Math.max(1, Math.round((c || 0) / ((p && p.cpm) || 900)));
export const refsDe = e => [0, 1, 2].map(i => String(((e || {}).referencias || [])[i] || ""));
export const refsCheias = e => refsDe(e).filter(r => r.trim());
export const etapaOk = (p, n) => (p.etapas || []).some(x => x.nome === n && x.status === "ok");
// o roteiro passou da aprovação: aprovado, política "direto", narração importada ou voz já feita (P.roteiroLiberado)
export const roteiroLiberado = p => !!(p.roteiro && p.roteiro.texto) && (!!(p.aprovacoes || {}).roteiro || (p.entrada || {}).revisao === "direto"
  || !!(p.entrada || {}).audio_importado || etapaOk(p, "voz"));

export const MAT = [["video_real", "Vídeo real", "banco de vídeos da internet", "#6fcf97"], ["imagem_real", "Imagem real", "fotos de banco e de arquivo", "#4fa77a"],
  ["video_gerado", "Vídeo gerado", "vídeo feito por IA", "#9563d1"], ["imagem_gerada", "Imagem gerada", "imagem feita por IA", "#b893ea"],
  ["motion_inteiro", "Motion inteiro", "a cena inteira é motion", "#e6a43c"]];
// as 8 famílias de estrutura do MOTOR MORPH, na mesma ordem do servidor (o índice é o que vai em "molde")
export const MOLDES = ["investigação com revelações progressivas", "linha do tempo do começo ao fim", "contagem regressiva de itens",
  "ensaio com tese, objeções e conclusão", "história de um personagem com virada", "pergunta central respondida no fim",
  "comparação entre duas versões dos fatos", "do mito à verdade"];
export function estruturaDe(e) {
  const m = e.molde === 0 || e.molde ? String(e.molde) : "";
  if (m !== "" && MOLDES[+m]) return MOLDES[+m];
  return e.estrutura ? "Personalizada" : "Automática · IA decide";
}

export const ETAPA_NOME = { plano_personagem: "personagem", cenas_claude: "cenas", render_personagem: "render", idiomas: "idiomas", trechos: "trechos",
  analise: "análise", plano: "plano das cenas", render_recorte: "render", lado_a_lado: "comparação", motor_pessoal: "animação", blocos3d: "animação 3D (Blocos)",
  roteiro: "roteiro", voz: "voz", tempos: "tempos", direcao: "direção", midia: "mídia", legenda: "legenda", render_cenas: "render",
  montagem: "montagem", miniatura: "miniatura", fonte: "vídeo", transcricao: "transcrição", momentos: "cortes", render_cortes: "cortes", animado: "animação" };
const duracaoSinal = s => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`);
// rodando sem nenhum sinal (arquivo novo, placa ou processador): diz há quanto tempo, para não parecer só lento (auditoria 11/12);
// vai em toda frase de estado (topo do projeto, Produção, Início), não só na tela Produção
export const semSinal = p => (!p || p.estado !== "rodando" || !(p.sem_sinal_min >= 10) ? "" : ` · sem sinal há ${duracaoSinal(p.sem_sinal_min * 60)}`
  + (p.sem_sinal_min >= 45 ? ": pode ter travado (Pausar e depois Continuar retoma de onde parou)" : ""));
export const frase = p => p.estado === "rodando" ? (ETAPA_NOME[p.etapa_atual] || "produzindo") + " em andamento" + semSinal(p)
  : p.estado === "falhou" ? "parou em " + (ETAPA_NOME[p.falhou_em] || "uma etapa")
  : p.estado === "pronto" ? "pronto" + (p.minutos ? ` · ${seg(Math.round(p.minutos * 60))}` : "")
  : p.falta ? (ETAPA_NOME[p.falta] || "próxima etapa") + " esperando você" : "rascunho";

// a mesma régua do servidor para login vencido; devolve o nome do programa ou null
const RE_LOGIN = /fail(ed|ure)? to authenticate|authentication (failed|error|required|expired)|oauth (session|token)[^.\n]{0,40}(expired|revoked|invalid)|session expired|token (has )?expired|not (logged|signed) in|log ?in required|unauthori[sz]ed|\b401\b|o login do \w+ venceu/i;
export const loginDoErro = t => !t || !RE_LOGIN.test(t) ? null : /codex/i.test(t) ? "Codex" : /antigravity|agy/i.test(t) ? "Antigravity" : /opencode/i.test(t) ? "OpenCode" : "Claude";

export function feitoDe(p) {
  const e = p.entrada || {}, m = e.motion || {};
  return { ideia: !!e.titulo, referencia: refsCheias(e).length > 0, tamanho: !!e.chars_alvo, motion: !!(m.estilo || (m.estilos || []).length),
    material: etapaOk(p, "direcao"), roteiro: roteiroLiberado(p), voz: etapaOk(p, "voz"), producao: etapaOk(p, "montagem") || etapaOk(p, "animado"),
    entrega: p.estado === "pronto" && (etapaOk(p, "miniatura") || !!e.animado) };  // o vídeo 100% animado não tem a etapa da capa
}
// estilo principal e quantos revezam com ele (antes o resumo mostrava só o principal, 02/12)
const nomeMotion = (m, nomes) => (nomes[m.estilo] || "escolhido") + ((m.estilos || []).length > 1 ? ` + ${m.estilos.length - 1}` : "");
export function subDe(p, nomes) {
  const e = p.entrada || {}, m = e.motion || {}, n = refsCheias(e).length;
  return { ideia: (e.titulo || "").slice(0, 22), referencia: `${n || "nenhuma"} anexada${n > 1 ? "s" : ""}`, tamanho: e.chars_alvo ? `${fmt(e.chars_alvo)} car.` : "",
    motion: m.estilo ? nomeMotion(m, nomes) : "", material: e.busca ? `${e.busca.real_pct ?? 40}% real` : "",
    roteiro: p.roteiro ? `${fmt(p.roteiro.caracteres || 0)} car.` : "", voz: p.voz ? seg(p.voz.duracao) : "",
    producao: p.estado === "rodando" ? "produzindo" : "", entrega: "" };
}
// o que já foi feito antes da etapa atual, com rótulo (nunca o id cru do estilo nem "25/50/0/0/25")
export function resumoFeito(p, atual, nomes) {
  const e = p.entrada || {}, t = (e.ritmo || {}).tipos, n = refsCheias(e).length;
  const itens = { ideia: e.titulo && ["Ideia", e.titulo.slice(0, 40)], referencia: n && ["Referência", `${n}`],
    tamanho: e.chars_alvo && ["Tamanho", `~${minutos(e.chars_alvo, p)} min`],
    motion: !e.animado && (e.motion || {}).estilo && ["Motion", nomeMotion(e.motion, nomes)],  // o vídeo animado não tem motion nem busca de mídia
    material: !e.animado && t && ["Material", MAT.filter(([k]) => t[k]).map(([k, nome]) => `${t[k]}% ${nome.toLowerCase()}`).join(" · ") || "—"],
    roteiro: roteiroLiberado(p) && ["Roteiro", p.roteiro ? `${fmt(p.roteiro.caracteres || 0)} car.` : ""] };
  const i = ORDEM_PLANO.indexOf(atual);
  return (i < 0 ? ORDEM_PLANO : ORDEM_PLANO.slice(0, i)).filter(k => itens[k]).map(k => itens[k]);
}

// nomes dos estilos de motion: lidos uma vez só e repartidos entre as telas
let nomesPromessa = null;
export function useNomesEstilo(ligado = true) {
  const [nomes, setNomes] = useState({});
  useEffect(() => {
    if (!ligado) return undefined;
    let vivo = true;
    if (!nomesPromessa) nomesPromessa = api("/api/motion/estilos")
      .then(l => Object.fromEntries((l || []).filter(x => x && x.nome).map(x => [x.id, x.nome])))
      .catch(() => { nomesPromessa = null; return {}; });
    nomesPromessa.then(n => { if (vivo) setNomes(n); });
    return () => { vivo = false; };
  }, [ligado]);
  return nomes;
}

// "100% automático / Passo a passo" ao criar: a mesma lembrança da tela atual (padrão: Passo a passo; só "1" é automático)
const CHAVE_AUTO = "motor_morph_auto_novo";
export const autoNovo = () => { try { return localStorage.getItem(CHAVE_AUTO) === "1"; } catch (e) { return false; } };
export const guardarAutoNovo = lig => { try { localStorage.setItem(CHAVE_AUTO, lig ? "1" : "0"); } catch (e) { /* sem armazenamento: vale só agora */ } };

// entrada em cascata curta das listas
export const CASCATA = { hidden: {}, show: { transition: { staggerChildren: 0.04 } } };
export const ITEM = { hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.2, 0.7, 0.2, 1] } } };
