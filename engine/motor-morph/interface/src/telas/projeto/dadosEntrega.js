// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api.js";
import { U } from "../../projeto.js";
import { seg } from "./comum.js";

// endereço de um arquivo do projeto (o mesmo arq() da tela atual)
export const arq = (id, c) => `/arquivo/${U(id)}/${String(c).replace(/\\/g, "/").split("/").map(U).join("/")}`;
export const st = (p, e) => ((p.etapas || []).find(x => x.nome === e) || {}).status;
export const caminhoVideo = p => p.video_arquivo || "saida/video_final.mp4";
export const nomeVideo = p => (p.video_arquivo || "video_final.mp4").split("/").pop();
export const tituloDe = p => (p.roteiro && p.roteiro.titulo) || p.titulo || (p.entrada || {}).titulo || "";
export const tempoTotal = p => (p.relatorio && p.relatorio.duracao) || (p.voz && p.voz.duracao) || Math.max(0, ...(p.cenas || []).map(c => c.fim || 0)) || 0;
export const legendaLigada = e => ((e || {}).legenda || "palavra") !== "nenhuma";
// os mesmos padrões da exportação da tela atual, por cima o que o projeto gravou
export const opcoesDe = e => ({ qualidade: "recomendada", codec: "h264", srt: true, creditos: true, wav: false, preservar: true, miniaturas: true, ...((e || {}).exportacao || {}) });
export const recodifica = x => !(x.qualidade === "recomendada" && x.codec === "h264");
export const avisoNavegador = p => (!(p && p.usa_navegador) ? "" : (p.entrada || {}).animado ? " O vídeo animado é desenhado e gravado pelo navegador, na placa de vídeo." : " O estilo de motion usa o navegador: um pouco do processador.");
export function trechoDaCena(p, n) {
  const c = (p.cenas || []).find(x => x.n === n);
  return c ? { ini: c.ini, fim: c.fim, texto: `${seg(c.ini)} – ${seg(c.fim)}` } : null;
}

export const lerExportacao = id => api(`/api/entrega/exportacao/${U(id)}`);
export const exportar = (id, x) => api("/api/entrega/exportar", { nome: id, ...x });
export const abrirPasta = id => api("/api/abrir-pasta", { nome: id });
export const gerarIdioma = (id, k) => api("/api/entrega/idiomas", { nome: id, idiomas: [k] });
export const fazerShorts = id => api("/api/entrega/shorts", { nome: id });
export const lerRevisao = id => api(`/api/entrega/revisao/${U(id)}`);
export const conferir = id => api("/api/entrega/revisar", { nome: id, ia: true });
export const corrigirCena = (id, a) => api("/api/entrega/corrigir-cena", { nome: id, cena: a.cena, corrigir: a.corrigir });
export const lerMiniaturas = id => api(`/api/entrega/miniaturas/${U(id)}`);
export const lerSorteio = id => api(`/api/entrega/sorteio/${U(id)}`);
export const lerFlow = id => api(`/api/flow-lote/${U(id)}`);
export const flowAcao = (id, corpo) => api(`/api/flow-lote/${U(id)}`, corpo);
// as mesmas rotas de pj-fechar e pj-limpar-render da tela atual (motor_morph/nucleo/servidor/rotas_pastas.py)
export const fecharProjeto = id => api(`/api/projetos/${U(id)}/fechar`, {});
export const limparRender = id => api(`/api/projetos/${U(id)}/limpar-render`, {});

// leitura simples com erro e "Tentar de novo"; ler precisa vir de useCallback
export function useCarga(ler, ligado = true) {
  const [estado, setEstado] = useState({ dados: null, erro: "", carregando: ligado });
  const vivo = useRef(true);
  const recarregar = useCallback(async () => {
    setEstado(s => ({ ...s, carregando: true }));
    try {
      const d = await ler();
      if (vivo.current) setEstado({ dados: d, erro: "", carregando: false });
    } catch (e) {
      if (vivo.current) setEstado(s => ({ dados: s.dados, erro: e.message || String(e), carregando: false }));
    }
  }, [ler]);
  useEffect(() => {
    vivo.current = true;
    if (ligado) recarregar();
    return () => { vivo.current = false; };
  }, [recarregar, ligado]);
  return { ...estado, recarregar };
}
