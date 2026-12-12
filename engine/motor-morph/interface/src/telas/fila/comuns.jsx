// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useId, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { ChevronDown, RotateCcw } from "lucide-react";

export const Breve = () => <span className="selo selo-breve">em breve</span>;

// entrada em cascata curta; quem pediu menos movimento vê a lista parada
export function useEntrada() {
  const menos = useReducedMotionConfig();
  return i => (menos ? {} : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.25, delay: Math.min(i, 15) * 0.04 } });
}

export function Erro({ texto, msg, aoTentar }) {
  return (
    <div className="fl-erro" role="alert">
      <p>{texto}: {msg}</p>
      <button type="button" className="bt bt-pequeno" onClick={aoTentar}><RotateCcw className="ico ico-p" />Tentar de novo</button>
    </div>
  );
}

// ação que apaga ou gasta: confirma na própria tela, em dois toques
export function DoisToques({ rotulo, sim, titulo, icone, className = "bt bt-pequeno", aoConfirmar }) {
  const [perguntando, setPerguntando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  if (!perguntando) {
    return <button type="button" className={className} title={titulo} onClick={() => setPerguntando(true)}>{icone}<span>{rotulo}</span></button>;
  }
  const confirmar = async () => {
    setOcupado(true);
    try { await aoConfirmar(); } finally { setOcupado(false); setPerguntando(false); }
  };
  return (
    <span className="fl-confirma" role="group" aria-label={titulo || rotulo}>
      <button type="button" className="bt bt-pequeno fl-bt-sim" onClick={confirmar} disabled={ocupado} title={titulo} autoFocus>{ocupado ? "Um momento…" : sim}</button>
      <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setPerguntando(false)} disabled={ocupado}>Não</button>
    </span>
  );
}

export function Recolhivel({ icone, titulo, resumo, children, ...resto }) {
  const [aberto, setAberto] = useState(false);
  const menos = useReducedMotionConfig();
  const id = useId();
  return (
    <section className="cartao fl-recolhivel" {...resto}>
      <h2 className="fl-recolhivel-h">
        <button type="button" className="fl-recolhivel-cab" aria-expanded={aberto} aria-controls={id} onClick={() => setAberto(a => !a)}>
          <span className="fl-pend-ico">{icone}</span>
          <span className="fl-recolhivel-texto">
            <span className="titulo-secao">{titulo}</span>
            <span className="texto-p reticencias">{resumo}</span>
          </span>
          <ChevronDown className={"ico fl-seta" + (aberto ? " aberta" : "")} aria-hidden="true" />
        </button>
      </h2>
      <AnimatePresence initial={false}>
        {aberto && (
          <motion.div key="corpo" id={id} className="fl-recolhivel-corpo"
            initial={menos ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={menos ? undefined : { height: 0, opacity: 0 }} transition={{ duration: menos ? 0 : 0.28, ease: [0.2, 0.7, 0.2, 1] }}>
            <div className="fl-recolhivel-dentro">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
