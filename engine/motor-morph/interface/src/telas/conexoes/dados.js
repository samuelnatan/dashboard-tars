// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.js";
import { TODOS } from "./servicos.js";

const hora = () => new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

// o que "Validar tudo" testa: igual à tela atual (sem crédito pago, sem pendentes, sem os de login manual)
export const validaveis = C => TODOS.filter(s => s.testes && !s.pendente && !s.manual && (!s.chave || C[s.chave]) && !(s.id === "local" && !C.local_llm_url)).flatMap(s => s.testes);

// a chave vai só no corpo do POST; nada daqui guarda nem registra o valor
export const salvar = d => api("/api/config", d);
export const remover = campo => api("/api/config", { remover_chave: campo });
export const lerModelos = servico => api("/api/config/modelos", { servico });

async function testarUm(t) {
  try {
    const r = await api("/api/config/testar", { servico: t });
    return { ok: !!r.ok, msg: String(r.msg || ""), quando: hora() };
  } catch (e) {
    return { ok: false, msg: e.message || String(e), quando: hora() };
  }
}

// casco: o { dados, recarregar } que o App já leu; a tela abre com ele e o servidor atualiza por trás
export function useConexoes(casco = null) {
  const [config, setConfig] = useState(casco && casco.dados || null);
  const [erro, setErro] = useState("");
  const [testes, setTestes] = useState({});

  const carregar = useCallback(async () => {
    try { setConfig(await api("/api/config")); setErro(""); if (casco && casco.recarregar) casco.recarregar(); }
    catch (e) { setErro(e.message || String(e)); }
  }, [casco && casco.recarregar]);
  useEffect(() => { carregar(); }, [carregar]);

  const marcar = useCallback((t, v) => setTestes(x => ({ ...x, [t]: v })), []);

  const testar = useCallback(async s => {
    const feito = {};
    for (const t of s.testes || []) {
      marcar(t, "testando");
      feito[t] = await testarUm(t);
      marcar(t, feito[t]);
    }
    return feito;
  }, [marcar]);

  const validarTudo = useCallback(async () => {
    if (!config) return null;
    const v = validaveis(config), res = {};
    for (const s of TODOS) if (s.testes && s.testes.some(t => v.includes(t))) Object.assign(res, await testar(s));
    return { ok: v.filter(t => res[t] && res[t].ok).length, total: v.length };
  }, [config, testar]);

  // abre a janela comum do navegador e volta na hora; o resultado sai no Conferir login
  const entrar = useCallback(async s => {
    let r;
    try { r = await api("/api/config/testar", { servico: s.entrar }); } catch (e) { r = { ok: false, msg: e.message }; }
    marcar(s.testes[0], { ok: false, msg: r.ok ? "entre na conta nessa janela, FECHE a janela e clique em Conferir login" : String(r.msg || ""), quando: hora() });
    return r;
  }, [marcar]);

  const esquecer = useCallback(s => setTestes(x => {
    const n = { ...x };
    (s.testes || []).forEach(t => delete n[t]);
    return n;
  }), []);

  // o casco também relê: a etapa Voz usa o voz_motor do App, e sem isso continuaria com o motor antigo
  const ajustar = useCallback(async d => {
    await api("/api/config", d);
    setConfig(c => ({ ...c, ...d }));
    if (casco && casco.recarregar) casco.recarregar();
  }, [casco && casco.recarregar]);

  return { config, erro, carregar, testes, testar, validarTudo, entrar, esquecer, ajustar };
}

// cada = ms entre leituras (0 = lê uma vez); só lê com a aba à vista
export function useNavegador(cada = 0) {
  const [nav, setNav] = useState(null);
  useEffect(() => {
    let vivo = true;
    const ler = () => api("/api/navegador").then(n => { if (vivo) setNav(n); }).catch(() => { if (vivo) setNav("erro"); });
    ler();
    const t = cada > 0 ? setInterval(() => { if (!document.hidden) ler(); }, cada) : null;
    return () => { vivo = false; if (t) clearInterval(t); };
  }, [cada]);
  return nav;
}
