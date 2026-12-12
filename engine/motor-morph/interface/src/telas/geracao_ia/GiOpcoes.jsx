// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { useAvisar } from "../../casco/avisos.jsx";
import { gravarOpcoes } from "./dados.js";

export default function GiOpcoes({ tela, aoMudar }) {
  const avisar = useAvisar();
  const [id, setId] = useState("");
  const site = tela.sites.find(s => s.id === id) || tela.sites[0];
  const salvas = (site && tela.opcoes[site.id]) || {};
  // imagem ou vídeo, proporção e quantidade (sempre 1) vêm de cada pedido: escolher aqui não teria efeito
  const controles = site ? site.controles.filter(c => !["mediaType", "aspect", "count"].includes(c.key)) : [];

  const trocar = async (chave, valor) => {
    try { await gravarOpcoes({ site: site.id, opcoes: { [chave]: valor } }); aoMudar(); } catch (x) { avisar(x.message || String(x), "erro"); }
  };

  return (
    <section className="cartao" aria-label="Configurações do site" data-fn="gi_opcoes_site">
      <div className="cartao-cab"><h2 className="titulo-secao">Configurações do site</h2></div>
      <div className="pilha">
        {!site ? <p className="texto-p" role="status">A lista de sites da extensão não está disponível nesta instalação.</p> : (
          <>
            <div className="fila gi-linha">
              <label className="gi-campo"><span className="rotulo">Site</span>
                <select className="campo" value={site.id} onChange={ev => setId(ev.target.value)}>
                  {tela.sites.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
                </select>
              </label>
              {controles.map(c => (
                <label key={c.key} className="gi-campo"><span className="rotulo">{c.label}</span>
                  <select className="campo" value={salvas[c.key] || ""} onChange={ev => trocar(c.key, ev.target.value)}>
                    <option value="">como estiver no site</option>
                    {c.opcoes.filter(o => o.valor !== "").map(o => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                  </select>
                </label>
              ))}
            </div>
            {!controles.length && <p className="texto-p">Este site não tem configurações para controlar daqui.</p>}
          </>
        )}
        <p className="texto-p">A extensão aplica no próximo pedido. Proporção, imagem ou vídeo e quantidade (uma por pedido) vêm de cada pedido. Os rótulos do Flow ainda não foram conferidos no site: se o site não mostrar a opção, o pedido segue e o aviso aparece em O que foi produzido.</p>
      </div>
    </section>
  );
}
