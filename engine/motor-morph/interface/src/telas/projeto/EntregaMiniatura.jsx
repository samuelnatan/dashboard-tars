// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback } from "react";
import { Download, Info, Sparkles } from "lucide-react";
import { arq, lerMiniaturas, useCarga } from "./dadosEntrega.js";
import { Breve, ErroCarga } from "./EntregaPecas.jsx";

export default function EntregaMiniatura({ id }) {
  const ler = useCallback(() => lerMiniaturas(id), [id]);
  const m = useCarga(ler);
  const propostas = ((m.dados && m.dados.propostas) || []).filter(x => x.arquivo);
  const principal = propostas[0];
  const fazendo = !!(m.dados && m.dados.tarefa && m.dados.tarefa.estado === "rodando");
  return (
    <section className="cartao" aria-labelledby="en-t-mini" data-fn="en_miniaturas">
      <div className="cartao-cab">
        <h2 className="titulo-secao" id="en-t-mini">Miniatura</h2>
        <span className="texto-p">Uma só, feita no fim</span>
      </div>
      {m.erro && !m.dados ? <ErroCarga texto="Miniaturas indisponíveis." aoTentar={m.recarregar} />
        : principal ? (
          <div className="mini-169 en-mini-unica">
            <img src={arq(id, principal.arquivo)} alt={principal.texto || "Miniatura do vídeo"} title={principal.texto || ""} loading="lazy" />
          </div>
        ) : (
          <div className="mini-169 tom-ambar en-mini-unica en-mini-vazia" role="status">
            <span>{!m.dados ? "carregando…" : fazendo ? "sendo feitas agora…" : "ainda não feitas (etapa Miniatura)"}</span>
          </div>
        )}
      {propostas.length > 1 && (
        <ul className="en-mini-outras" aria-label="Outras propostas de miniatura">
          {propostas.slice(1).map((x, i) => (
            <li key={i}><img src={arq(id, x.arquivo)} alt={x.texto || "miniatura"} title={x.texto || ""} loading="lazy" /></li>
          ))}
        </ul>
      )}
      <div className="campo-bloco">
        <label className="rotulo" htmlFor="en-capa">Texto da capa</label>
        <input id="en-capa" className="campo" type="text" value={(principal && principal.texto) || ""} readOnly disabled aria-disabled="true"
          placeholder="ainda não disponível" />
      </div>
      <div className="fila en-mini-acoes">
        <button type="button" className="bt bt-pequeno" disabled aria-disabled="true"><Sparkles className="ico ico-p" />Gerar a miniatura <Breve /></button>
        {principal ? (
          <a className="bt bt-pequeno" href={`${arq(id, principal.arquivo)}?baixar=1`} download><Download className="ico ico-p" />Baixar miniatura</a>
        ) : <button type="button" className="bt bt-pequeno" disabled title="A miniatura ainda não foi feita"><Download className="ico ico-p" />Baixar miniatura</button>}
      </div>
      <div className="en-guia">
        <button type="button" className="en-guia-bt" disabled aria-disabled="true" data-fn="en_guia_de_miniatura">
          <Info className="ico ico-p" />Guia de miniatura <Breve />
        </button>
      </div>
    </section>
  );
}
