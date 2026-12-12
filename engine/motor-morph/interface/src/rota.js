// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useState } from "react";
import { PADROES } from "./telas/rotas.js";

const ler = () => location.hash.slice(1) || "/";

// "/p/:id/roteiro" contra "/p/abc/roteiro" dá {id: "abc"}; null se não casa (":id?" é opcional), como P.tela na tela atual
export function casar(padrao, caminho) {
  const nomes = [];
  const re = new RegExp("^" + padrao.replace(/\/:(\w+)(\?)?/g, (_, n, opc) => { nomes.push(n); return opc ? "(?:/([^/]+))?" : "/([^/]+)"; }) + "/?$");
  const m = re.exec(caminho);
  return m && Object.fromEntries(nomes.map((n, i) => [n, m[i + 1] ? decodeURIComponent(m[i + 1]) : undefined]));
}

// a interface nova já tem tela para este endereço? (a lista é gerada por ferramentas/juntar_telas.py)
export const temTela = caminho => PADROES.some(p => casar(p, String(caminho).split("?")[0]));

// endereço de uma tela: na interface nova quando ela já existe aqui, senão na tela atual do programa (/chat).
// Todo atalho usa isto, então cada tela que fica pronta passa a ser aberta sozinha, sem mexer nos atalhos.
// SO_NOVA: versão montada sem a tela de antes (ferramentas/montar_free.py); endereço sem tela fica aqui e cai no início.
export const SO_NOVA = !!import.meta.env?.VITE_SO_NOVA;
export const hrefDe = caminho => (SO_NOVA || temTela(caminho) ? "#" : "/chat#") + caminho;

export function useRota() {
  const [rota, setRota] = useState(ler);
  useEffect(() => {
    const aoMudar = () => setRota(ler());
    window.addEventListener("hashchange", aoMudar);
    return () => window.removeEventListener("hashchange", aoMudar);
  }, []);
  const ir = useCallback(caminho => { if (temTela(caminho)) location.hash = caminho; else if (SO_NOVA) location.hash = "/"; else location.href = "/chat#" + caminho; }, []);
  const [caminho, busca] = rota.split("?");
  return { rota, caminho: caminho || "/", query: new URLSearchParams(busca || ""), ir };
}

// abre o endereço onde ele estiver (nome antigo, de quando só existia a ponte para a tela atual)
export function abrirAtual(caminho) {
  location.href = hrefDe(caminho);
}
