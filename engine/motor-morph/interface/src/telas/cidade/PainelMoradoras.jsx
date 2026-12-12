// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import Sinal from "./Sinais.jsx";
import { CASA_NOME, explicacao, haTempo, nomeDaRua, nomeDoBairro, palavraDoEstado, porBairro } from "./comum.js";

// a explicação (só se houver) e há quanto tempo; "Parada" repetido não entra
const textoCel = c => [explicacao(c), c.ha_s != null && !String(c.texto).includes("há ") ? haTempo(c.ha_s) : ""].filter(Boolean).join(", ");
const ATIVA = c => c && (c.estado === "trabalhando" || c.estado === "esperando");

// "Painel das moradoras": linhas = as nove moradoras, colunas = ruas (agrupadas por bairro); cada célula abre a ficha da casa
export default function PainelMoradoras({ dados, aoFicha }) {
  const [soAtivas, setSoAtivas] = useState(false);
  const grupos = porBairro(dados.ruas);
  const ruas = grupos.flatMap(g => g.ruas);
  const comBairro = grupos.some(g => g.bairro);
  if (!ruas.length) return <p className="vazio" role="status">Sem ruas para mostrar no painel.</p>;
  const chaves = ruas[0].casas.map(c => c.casa);
  const achar = (r, k) => (r.casas || []).find(c => c.casa === k);
  const linhas = chaves.filter(k => !soAtivas || ruas.some(r => ATIVA(achar(r, k))));
  return (
    <div className="ci-painel" data-fn="ci_painel_moradoras">
      <h2 className="ci-h2">Painel das moradoras</h2>
      <label className="ci-filtro">
        <input type="checkbox" checked={soAtivas} onChange={ev => setSoAtivas(ev.target.checked)} />
        <span>Só quem está trabalhando ou esperando</span>
      </label>
      {linhas.length === 0 && <p className="texto-p" role="status">Ninguém está trabalhando nem esperando agora.</p>}
      <div className="ci-tabela-rolagem" tabIndex={0} role="region" aria-label="Tabela das moradoras por rua">
        <table className="ci-tabela">
          <thead>
            {comBairro && (
              <tr>
                <th />
                {grupos.map(g => <th key={g.titulo} scope="colgroup" colSpan={g.ruas.length}>{g.bairro ? nomeDoBairro(g.bairro) : "Sem bairro"}</th>)}
              </tr>
            )}
            <tr>
              <th scope="col">Moradora</th>
              {ruas.map(r => <th key={r.id} scope="col">{nomeDaRua(r.nome)}</th>)}
            </tr>
          </thead>
          <tbody>
            {linhas.map(k => {
              const base = achar(ruas[0], k);
              return (
                <tr key={k}>
                  <th scope="row">
                    {CASA_NOME[k] || k}
                    <span className="texto-p"> ({base.etapa_nome}){base.folha ? "" : " (em obras)"}</span>
                  </th>
                  {ruas.map(r => {
                    const c = achar(r, k);
                    if (!c) return <td key={r.id}>não informado</td>;
                    if (soAtivas && !ATIVA(c)) return <td key={r.id} className="texto-p">—</td>;
                    return (
                      <td key={r.id} className={`ci-est-${c.estado}`}>
                        <button type="button" className="ci-cel" onClick={() => aoFicha(r, c)}
                          aria-label={`Ficha da casa ${c.nome}, ${nomeDaRua(r.nome)}: ${palavraDoEstado(c.estado)}`}>
                          <Sinal estado={c.estado} decorativo />
                          <span className="ci-palavra">{palavraDoEstado(c.estado)}</span>
                          {textoCel(c) && <span className="texto-p">{textoCel(c)}</span>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
