// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.js";
import { foraDaVersao } from "../../dados.js";
import { hrefDe } from "../../rota.js";

// mesma chave da tela atual (bibliotecas.js): o favorito marcado numa tela vale na outra
const CHAVE_FAV = "motor_morph_fav_motion";
// a própria galeria é o endereço da Biblioteca (/bibliotecas/motion e /estilos): quem aponta para cá não sai da interface nova
export const PONTE_BIBLIOTECA = hrefDe("/bibliotecas/motion");
// ?e= abre a ficha do estilo aqui mesmo, onde se escolhe o projeto
export const ponteEstilo = id => hrefDe(`/bibliotecas/motion?e=${encodeURIComponent(id)}`);
export const cartaz = id => `/api/capas/${encodeURIComponent(id)}`;
export const serve = (e, f) => !f || e.formato_ideal === "ambos" || !e.formato_ideal || e.formato_ideal === f;
export const onde = e => (e.limite ? ["aproximação", ""] : e.pacote ? ["usa o navegador · pergunta antes", "at"] : ["nativo na placa", "ok"]);
export const familia = e => e.familia_nome || "Outros";
export const lerGuia = id => api("/api/motion/guia/" + encodeURIComponent(id));
export const conferirRepos = () => api("/api/repos/conferir");

// sem capa de verdade, a amostra mostra as cores do próprio estilo (como na tela atual)
export function fundoAmostra(e) {
  const k = e.cores && e.cores.length >= 4 ? e.cores : ["#141018", "#241a31", "#e6a43c", "#f6efe6"];
  return {
    background: `radial-gradient(circle at 25% 30%,${k[2]}aa,transparent 45%),radial-gradient(circle at 75% 65%,${k[4] || k[2]}88,transparent 45%),linear-gradient(${k[0]},${k[1]})`,
    color: k[3],
  };
}

const lerFavs = () => {
  try {
    const f = JSON.parse(localStorage.getItem(CHAVE_FAV) || "[]");
    return Array.isArray(f) ? f : [];
  } catch { return []; }
};

export function useEstilos() {
  const [lista, setLista] = useState(null);
  const [capas, setCapas] = useState({});
  const [erro, setErro] = useState("");
  const [favs, setFavs] = useState(lerFavs);

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const [l, c] = await Promise.all([api("/api/motion/estilos"), api("/api/capas").catch(() => ({}))]);
      setLista(Array.isArray(l) ? l : []);
      setCapas(c || {});
    } catch (e) {
      setErro(e.message || String(e));
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  const favoritar = useCallback(id => setFavs(f => {
    const novo = f.includes(id) ? f.filter(x => x !== id) : [...f, id];
    try { localStorage.setItem(CHAVE_FAV, JSON.stringify(novo)); } catch { /* sem localStorage o favorito vale só agora */ }
    return novo;
  }), []);

  // grava a demonstração na placa de vídeo: só quando a pessoa pede, nunca sozinho
  const gerarPrevia = useCallback(async e => {
    const r = await api("/api/motion/previa", { estilo: e.id, paleta: (e.paletas || [])[0] || null });
    setCapas(c => ({ ...c, [e.id]: { capa: true, demo: r.url } }));
  }, []);

  return { lista, capas, erro, carregar, favs, favoritar, gerarPrevia };
}

// estudos aprovados no Mímico, por estilo: o pacote do estudo é o id do estilo na Biblioteca (como o link da tela do Mímico)
export function useMimico() {
  const [estudos, setEstudos] = useState(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    if ((await foraDaVersao()).includes("mimico")) { setEstudos({}); return; }
    setErro("");
    try {
      const itens = ((await api("/api/mimico")).itens || []).filter(x => x.decisao === "aprovar");
      const ds = await Promise.all(itens.map(x => (x.pacote ? x : api("/api/mimico/" + encodeURIComponent(x.id)).catch(() => null))));
      const m = {};
      ds.forEach((d, i) => { if (d && d.pacote) m[d.pacote] = { id: itens[i].id, nome: itens[i].nome }; });
      setEstudos(m);
    } catch (e) {
      setErro(e.message || String(e));
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  return { estudos, erroMimico: erro, carregarMimico: carregar };
}
