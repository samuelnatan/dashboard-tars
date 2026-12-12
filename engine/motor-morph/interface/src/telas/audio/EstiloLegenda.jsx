// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { ChevronDown } from "lucide-react";
import Chave from "./Chave.jsx";
import { DESTAQUES, ESTILOS } from "./dados.js";

const POS = [["inferior", "Inferior"], ["centro", "Centro"], ["superior", "Superior"]];
const TAM = [["menor", "Menor"], ["medio", "Médio"], ["maior", "Maior"]];

// os ajustes de legenda da tela clássica, num painel que abre para não pesar o cartão
export default function EstiloLegenda({ leg, mudarLeg }) {
  const reduzir = useReducedMotionConfig();
  const [aberto, setAberto] = useState(false);
  const nome = (ESTILOS.find(x => x[0] === leg.estilo) || [null, leg.estilo])[1];
  return (
    <div className="au-painel">
      <button type="button" className="au-painel-bt" aria-expanded={aberto} aria-controls="au-leg-estilo" onClick={() => setAberto(!aberto)}>
        <span>Estilo da legenda · <strong>{nome}</strong></span><ChevronDown className="ico ico-p" />
      </button>
      <AnimatePresence initial={false}>
        {aberto && (
          <motion.div key="estilo" id="au-leg-estilo" className="au-dobra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: reduzir ? 0 : 0.25 }}>
            <div className="au-painel-corpo">
              <div className="au-ajustes au-ajustes-2">
                <label className="au-campo"><span>Estilo</span>
                  <select className="campo" value={leg.estilo} onChange={ev => mudarLeg({ estilo: ev.target.value })}>
                    {ESTILOS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                    {!ESTILOS.some(x => x[0] === leg.estilo) && <option value={leg.estilo}>{leg.estilo}</option>}
                  </select></label>
                <label className="au-campo"><span>Posição</span>
                  <select className="campo" value={leg.posicao} onChange={ev => mudarLeg({ posicao: ev.target.value })}>
                    {POS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                  </select></label>
                <label className="au-campo"><span>Tamanho</span>
                  <select className="campo" value={leg.tamanho} onChange={ev => mudarLeg({ tamanho: ev.target.value })}>
                    {TAM.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                  </select></label>
                <label className="au-campo"><span>Máximo de linhas</span>
                  <select className="campo" value={leg.max_linhas} onChange={ev => mudarLeg({ max_linhas: +ev.target.value })}>
                    <option value={1}>1 linha</option><option value={2}>2 linhas</option>
                  </select></label>
              </div>
              {leg.max_linhas === 2 && <p className="au-pend">Pendente: a legenda desenhada na placa ainda usa 1 linha (grupos de até 4 palavras). A escolha de 2 linhas fica salva.</p>}
              <div className="au-campo">
                <span id="au-cor-rot">Cor de destaque</span>
                <div className="fila" role="group" aria-labelledby="au-cor-rot">
                  {DESTAQUES.map(c => (
                    <button key={c} type="button" className={"au-cor" + (c === leg.destaque ? " ativo" : "")} style={{ background: c }}
                      aria-label={"Cor " + c} aria-pressed={c === leg.destaque} onClick={() => mudarLeg({ destaque: c })} />
                  ))}
                </div>
              </div>
              <div className="au-opcao">
                <span><strong>Realçar palavra falada</strong><span className="texto-p">Destaca a palavra que está sendo dita na narração.</span></span>
                <Chave ligada={leg.modo === "palavra"} aoMudar={v => mudarLeg({ modo: v ? "palavra" : "frase" })} rotulo="Realçar palavra falada" />
              </div>
              <div className="au-opcao">
                <span><strong>Respeitar áreas seguras</strong><span className="texto-p">Mantém a legenda dentro das áreas seguras.</span></span>
                <Chave ligada={leg.margem > 0} aoMudar={v => mudarLeg({ margem: v ? 0.5 : 0 })} rotulo="Respeitar áreas seguras" />
              </div>
              <div className="au-opcao">
                <span><strong>Exportar legenda separada (.srt)</strong><span className="texto-p">O arquivo separado pode ser mantido mesmo sem legenda na imagem.</span></span>
                <Chave ligada={leg.exportar_srt} aoMudar={v => mudarLeg({ exportar_srt: v })} rotulo="Exportar legenda separada (.srt)" />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
