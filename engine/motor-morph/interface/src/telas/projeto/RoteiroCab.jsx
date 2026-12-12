// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AlignLeft, Check, Columns2, Sparkles, X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { fmt, minutos, refsCheias } from "./comum.js";
import { juntar } from "./dadosRoteiro.js";

// cabeçalho do roteiro: tamanho, referências, pendências da revisão e as dicas de edição
export default function RoteiroCab({ p, id, blocos, editado, aprov, temRefs, aoLado, irAoBloco }) {
  const e = p.entrada || {}, rt = p.roteiro || {};
  const [vistas, setVistas] = useState([]);
  const total = juntar(blocos).length, alvo = rt.alvo_caracteres || e.chars_alvo || 0;
  const qtd = blocos.filter(b => b.trim()).length, n = refsCheias(e).length, sem = !!e.sem_referencias;
  const pend = rt.pendencias || [];
  const abertas = pend.filter((_, i) => !vistas.includes(i)).length;
  const estado = aprov ? ((p.aprovacoes || {}).roteiro ? "✓ aprovado" : "✓ liberado") : "esperando você";

  return (
    <div className="cartao compacto roteiro-cab">
      <div className="roteiro-cab-linha">
        <div>
          <h2 className="titulo-secao">Roteiro</h2>
          <p className="texto-p reticencias">{qtd} blocos{editado ? " · em edição, ainda não salvo" : ""}</p>
        </div>
        <span className={aprov ? "selo selo-ok" : "selo selo-atraso"}>{estado}</span>
        <p className="total" aria-live="polite"><strong>{fmt(total)}</strong> de ~{fmt(alvo)} caracteres · ~{minutos(total, p)} min <span className="texto-3">(estimativa)</span></p>
      </div>

      <div className="ref-linha">
        {temRefs && !sem ? (
          <>
            <span className="selo"><Sparkles className="ico" />Escrito no jeito das referências</span>
            <span className="texto-p reticencias">{n === 1 ? "1 roteiro de referência" : `${n} roteiros de referência`}</span>
          </>
        ) : (
          <span className="texto-p reticencias">{temRefs ? "Referências desligadas neste roteiro." : "Sem referências: o roteiro sai do briefing e das suas escolhas."}</span>
        )}
        {temRefs ? (
          <button type="button" className="bt bt-pequeno bt-fantasma" onClick={aoLado}><Columns2 className="ico ico-p" />Ver ao lado da referência</button>
        ) : <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/p/" + U(id) + "/referencia")}>Anexar referências</a>}
      </div>

      {pend.length > 0 && (
        <div className="pilha rt-pendencias" data-fn="rv_aplicar_sugestoes">
          <div className={"sugestoes-barra" + (abertas ? "" : " aplicadas")} role="status">
            {abertas ? <Sparkles className="ico ico-p" /> : <Check className="ico ico-p" />}
            <span className="reticencias">
              <strong>{abertas ? (abertas === 1 ? "1 ponto para revisar" : `${abertas} pontos para revisar`) : "Nenhum ponto pendente"}</strong>
              {abertas ? " · a Motor MORPH marcou trechos que pedem a sua atenção; corrija à mão no bloco" : " · você pode mostrar de novo"}
            </span>
          </div>
          {pend.map((x, i) => {
            const bloco = x.trecho ? blocos.findIndex(b => b.includes(x.trecho)) : -1;
            const vista = vistas.includes(i);
            return vista ? (
              <div key={i} className="sugestao-caixa resolvida">
                <p className="sug-feita"><X className="ico ico-p" /><span>Ponto marcado como visto</span>
                  <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setVistas(v => v.filter(k => k !== i))}>Mostrar de novo</button></p>
              </div>
            ) : (
              <div key={i} className="sugestao-caixa">
                <div className="sug-linhas">
                  {x.trecho && <p><span>Trecho</span><span><em>“{x.trecho}”</em></span></p>}
                  {x.sugestao && <p><span>Sugestão</span><span>{x.sugestao}</span></p>}
                  <p><span>Motivo</span><span>{x.problema}</span></p>
                </div>
                <div className="sug-acoes">
                  <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setVistas(v => [...v, i])}>Marcar como visto</button>
                  {bloco >= 0 && <button type="button" className="bt bt-pequeno bt-lilas" onClick={() => irAoBloco(bloco)}>Ir ao bloco {bloco + 1}</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="roteiro-cab-pe">
        <label className="chave em-breve">
          <input type="checkbox" disabled aria-disabled="true" />
          <span className="trilho" aria-hidden="true" />
          <span className="chave-texto"><strong>Revisão uma a uma <span className="selo selo-breve">em breve</span></strong>
            <span>As revisões viram sugestões; nada é aplicado sem você.</span></span>
        </label>
        <div className="pilha rt-dicas">
          <p className="texto-p dica-editar"><AlignLeft className="ico" />Editar à mão: clique no texto de qualquer bloco. Salvar também aprova.</p>
          <p className="texto-p" data-fn="rv_pedir_mudanca">Quer mudar algo? Peça na conversa.</p>
        </div>
      </div>
    </div>
  );
}
