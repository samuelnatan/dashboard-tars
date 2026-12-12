// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api.js";

function useLeitura(caminho, intervalo) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(null);
  const vivo = useRef(true);
  const recarregar = useCallback(async () => {
    try {
      const d = await api(caminho);
      if (vivo.current) { setDados(d); setErro(null); }
    } catch (e) {
      if (vivo.current) setErro(e.message || String(e));
    }
  }, [caminho]);

  useEffect(() => {
    vivo.current = true;
    recarregar();
    if (!intervalo) return () => { vivo.current = false; };
    let id = null;
    // aba escondida não consulta o servidor; ao voltar, lê na hora
    const ligar = () => { clearInterval(id); id = document.hidden ? null : setInterval(recarregar, intervalo); };
    const aoMudar = () => { if (!document.hidden) recarregar(); ligar(); };
    ligar();
    document.addEventListener("visibilitychange", aoMudar);
    return () => { vivo.current = false; clearInterval(id); document.removeEventListener("visibilitychange", aoMudar); };
  }, [recarregar, intervalo]);

  return { dados, erro, recarregar };
}

export const useFila = () => useLeitura("/api/fila-unica", 6000);
export const useConfig = () => useLeitura("/api/config", 0);

// áreas que esta versão distribuída não tem (GET /api/beta/cortes: "shorts", "cortes", "mimico"...), como o P.fora da tela
// anterior. Sem resposta, nada some. A lista também fica em <html data-fora> para o estaFora, lido por qualquer tela.
// SEM_RESPOSTA: o servidor ainda não disse o que esta versão tem. O App espera por isso antes de mandar embora um endereço
// sem tela: na versão grátis, abrir direto /shorts, /cortes ou /mimico tem de cair na vitrine, não no Início.
export const SEM_RESPOSTA = [];
// uma pergunta só ao servidor: tela aberta direto pelo endereço espera a mesma resposta (02/12: /estilos pedia o Mímico
// na versão grátis antes da resposta chegar e levava 404)
let _fora = null;
export const foraDaVersao = () => (_fora ||= api("/api/beta/cortes").then(r => {
  const f = r.fora || []; document.documentElement.dataset.fora = f.join(" "); return f; }).catch(() => []));
export function useFora() {
  const [fora, setFora] = useState(SEM_RESPOSTA);
  useEffect(() => { foraDaVersao().then(setFora); }, []);
  return fora;
}
export const estaFora = k => !!k && (document.documentElement.dataset.fora || "").split(" ").includes(k);
// a resposta chegou de verdade (se a pergunta falha, o data-fora não é gravado): item de função paga só entra no menu
// depois disso, para a versão grátis nunca mostrar um por falha de rede
export const foraRespondeu = () => document.documentElement.dataset.fora !== undefined;
