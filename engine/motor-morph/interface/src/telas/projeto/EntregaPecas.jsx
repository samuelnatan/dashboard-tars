// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useId, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { ChevronDown, RefreshCw } from "lucide-react";

export const Breve = () => <span className="selo selo-breve">em breve</span>;

// erro de leitura: aparece para a pessoa, com o botão de tentar de novo
export function ErroCarga({ texto, aoTentar }) {
  return (
    <div className="en-erro" role="alert">
      <p>{texto}</p>
      <button type="button" className="bt bt-pequeno" onClick={aoTentar}><RefreshCw className="ico ico-p" />Tentar de novo</button>
    </div>
  );
}

// ação que gasta ou apaga: pede o segundo toque na própria tela
export function Confirmar({ rotulo, sim, aoSim, desligado, titulo, icone, classe = "bt", ...resto }) {
  const [pergunta, setPergunta] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  if (pergunta) {
    return (
      <span className="en-duplo" role="group" aria-label={rotulo} onKeyDown={ev => { if (ev.key === "Escape") setPergunta(false); }} {...resto}>
        <button type="button" className={classe + " en-sim"} autoFocus
          onClick={async () => { setPergunta(false); setOcupado(true); try { await aoSim(); } finally { setOcupado(false); } }}>{sim}</button>
        <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setPergunta(false)}>Não</button>
      </span>
    );
  }
  return (
    <button type="button" className={classe} disabled={desligado || ocupado} title={titulo} onClick={() => setPergunta(true)} {...resto}>
      {icone}{ocupado ? "Um momento…" : rotulo}
    </button>
  );
}

// dobra que abre com altura animada (os <details> do protótipo)
export function Dobra({ icone: Icone, titulo, resumo, children, ...resto }) {
  const [aberta, setAberta] = useState(false);
  const reduzir = useReducedMotionConfig();
  const corpo = useId();
  return (
    <section className="cartao compacto en-dobra" {...resto}>
      <button type="button" className="en-dobra-cab" aria-expanded={aberta} aria-controls={corpo} onClick={() => setAberta(a => !a)}>
        {Icone && <Icone className="ico texto-2" aria-hidden="true" />}
        <span className="linha-texto">
          <span className="en-dobra-titulo">{titulo}</span>
          {resumo && <span className="texto-p en-dobra-resumo">{resumo}</span>}
        </span>
        <ChevronDown className={"ico en-seta" + (aberta ? " en-seta-aberta" : "")} aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>
        {aberta && (
          <motion.div key="corpo" id={corpo} className="en-dobra-mov" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: reduzir ? 0 : 0.25 }}>
            <div className="en-dobra-corpo">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
