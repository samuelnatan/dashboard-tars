// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api.js";

const lerEstado = () => api("/api/reinado/estado");

// /api/reinado/estado a cada 5 s; aba escondida não consulta e relê ao voltar (o padrão de interface/src/dados.js).
// Guarda o último bom: se uma leitura falha, os dados antigos ficam e vem o erro junto, com a idade deles.
export function useReinado() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(null); // { texto, t }: objeto novo a cada falha, para a idade dos dados andar na tela
  const [quando, setQuando] = useState(0);
  const vivo = useRef(true);
  const recarregar = useCallback(async () => {
    try {
      const d = await lerEstado();
      if (vivo.current) { setDados(d); setErro(null); setQuando(Date.now()); }
    } catch (e) {
      if (vivo.current) setErro({ texto: e instanceof TypeError ? "o MOTOR MORPH não respondeu" : (e.message || String(e)), t: Date.now() });
    }
  }, []);
  useEffect(() => {
    vivo.current = true;
    recarregar();
    let id = null;
    const ligar = () => { clearInterval(id); id = document.hidden ? null : setInterval(recarregar, 5000); };
    const aoMudar = () => { if (!document.hidden) recarregar(); ligar(); };
    ligar();
    document.addEventListener("visibilitychange", aoMudar);
    return () => { vivo.current = false; clearInterval(id); document.removeEventListener("visibilitychange", aoMudar); };
  }, [recarregar]);
  return { dados, erro: erro && erro.texto, idade_s: quando ? Math.round((Date.now() - quando) / 1000) : null, recarregar };
}

// o mapa desenhado: observa estado.mapa.chave_desenhada e busca o JSON daquela chave; a imagem usa a MESMA chave do JSON
// recebido (nunca junta JSON novo com imagem velha). Enquanto a chave nova carrega, o mapa anterior continua.
export function useMapa(mapa) {
  const chave = mapa && mapa.existe ? mapa.chave_desenhada : null;
  const [m, setM] = useState(null);
  useEffect(() => {
    if (!chave) { setM(null); return undefined; }
    let vivo = true;
    api("/api/reinado/mapa?chave=" + encodeURIComponent(chave))
      .then(j => { if (vivo) setM(j.existe === false ? { erro: j.motivo || "O mapa não pôde ser lido." } : { ...j, imagem: "/api/reinado/mapa/imagem?chave=" + encodeURIComponent(j.chave || chave) }); })
      .catch(e => { if (vivo) setM({ erro: e.message || String(e) }); });
    return () => { vivo = false; };
  }, [chave]);
  return m;
}

// ações (POST): acao("rua", {acao: "criar", nome}) -> /api/reinado/rua. Quem chama faz recarregar() depois do sucesso.
export const acao = (rota, corpo) => api("/api/reinado/" + rota, corpo || {});
// pede o desenho do mapa. O servidor recusa com {ok:false, texto} quando há produção rodando (precisa_confirmar: true) ou a memória está baixa:
// aqui a resposta de recusa chega inteira (o api() só guardaria o texto do erro e perderia o precisa_confirmar)
export async function desenharMapa(mesmoAssim) {
  const r = await fetch("/api/reinado/mapa/desenhar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(mesmoAssim ? { mesmo_assim: true } : {}) });
  const j = await r.json().catch(() => ({ erro: `resposta inválida (${r.status})` }));
  const texto = j.texto || j.motivo || j.erro || j.aviso || r.statusText || `erro ${r.status}`;
  if (j.ok === false) return { recusado: true, precisa_confirmar: !!j.precisa_confirmar, texto };
  if (!r.ok || (j.erro && Object.keys(j).length === 1)) throw new Error(texto);
  return j;
}
// fichas (GET): ficha("casa", {rua, casa}) -> /api/reinado/casa?rua=...&casa=...
export const ficha = (rota, params) => api("/api/reinado/" + rota + (params ? "?" + new URLSearchParams(params) : ""));

// carrega uma ficha (GET) e relê quando o pedido muda; recarregar() relê na hora (depois de uma ação)
export function useFicha(rota, params) {
  const chave = JSON.stringify(params || {});
  const [estado, setEstado] = useState({ r: null, erro: null, carregando: true, chave });
  const [volta, setVolta] = useState(0);
  useEffect(() => {
    let vivo = true;
    ficha(rota, JSON.parse(chave))
      .then(r => { if (vivo) setEstado({ r, erro: null, carregando: false, chave }); })
      .catch(e => { if (vivo) setEstado(a => ({ r: a.chave === chave ? a.r : null, erro: e.message || String(e), carregando: false, chave })); });
    return () => { vivo = false; };
  }, [rota, chave, volta]);
  // pedido novo (outro dia, outra casa): some o que era do pedido antigo e volta "Lendo…"
  const velho = estado.chave !== chave;
  return { ...estado, r: velho ? null : estado.r, erro: velho ? null : estado.erro, carregando: estado.carregando || velho, recarregar: () => setVolta(v => v + 1) };
}

// roda uma ação do dono: marca ocupado, mostra o texto de erro do servidor como veio e relê o estado no fim
export function useFazer(recarregar) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState(null);
  const fazer = async passo => {
    setOcupado(true); setErro(null);
    try { await passo(); await recarregar(); }
    catch (e) { setErro(e.message || String(e)); }
    finally { setOcupado(false); }
  };
  return { ocupado, erro, fazer };
}
