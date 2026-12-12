// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown } from "lucide-react";
import { ABRE, useMovimento } from "./comum.js";

export function Grupo({ id, titulo, conta, aberto, aoAlternar, children }) {
  const m = useMovimento();
  return (
    <div className="vb-grupo">
      <button type="button" className="vb-grupo-cab" aria-expanded={!!aberto} aria-controls={id} onClick={aoAlternar}>
        <span>{titulo}</span>
        {conta != null && <span className="texto-p">{conta}</span>}
        <ChevronDown className="ico ico-p vb-seta" aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>
        {aberto && (
          <motion.div key="corpo" id={id} className="vb-grupo-caixa" {...ABRE} transition={m.altura}>
            <div className="vb-grupo-corpo">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Deslizador({ id, rotulo, valor, aoMudar, min, max, step, mostra, extremos, sub, children }) {
  const n = valor === "" || valor == null ? min : Math.min(max, Math.max(min, +valor));
  return (
    <div className="vb-ajuste">
      <div className="vb-ajuste-cab">
        <label className="vb-ajuste-nome" htmlFor={id}>{rotulo}</label>
        <output className="vb-valor" htmlFor={id}>{mostra}</output>
      </div>
      {children}
      <input type="range" className="vb-desl" id={id} min={min} max={max} step={step} value={n} onChange={ev => aoMudar(ev.target.value)} style={{ "--v": ((n - min) / (max - min)) * 100 + "%" }} />
      {extremos && <div className="vb-extremos"><span>{extremos[0]}</span><span>{extremos[1]}</span></div>}
      {sub && <span className="texto-p">{sub}</span>}
    </div>
  );
}

export function Interruptor({ id, rotulo, sub, ligado, aoMudar, desligado, breve }) {
  return (
    <div className="vb-liga">
      <div>
        <label htmlFor={id}>{rotulo}{breve && <span className="selo selo-breve">em breve</span>}</label>
        {sub && <span className="texto-p">{sub}</span>}
      </div>
      <span className="vb-interruptor">
        <input type="checkbox" role="switch" id={id} checked={!!ligado} disabled={desligado} aria-disabled={desligado ? "true" : undefined} onChange={ev => aoMudar(ev.target.checked)} />
        <span aria-hidden="true" />
      </span>
    </div>
  );
}

export function CampoNum({ id, rotulo, sub, valor, aoMudar, min, max, step, unidade, title, placeholder, children }) {
  return (
    <div className="vb-par">
      <label htmlFor={id}>{rotulo}{sub && <small>{sub}</small>}</label>
      <span className="vb-mini-campo">
        <input type="number" className="campo" id={id} min={min} max={max} step={step} value={valor} placeholder={placeholder} title={title} onChange={ev => aoMudar(ev.target.value)} />
        {unidade && <span className="vb-unidade">{unidade}</span>}
        {children}
      </span>
    </div>
  );
}

export function Fixo({ rotulo, sub, valor }) {
  return (
    <div className="vb-par">
      <span className="vb-par-nome">{rotulo}{sub && <small>{sub}</small>}</span>
      <span className="vb-valor">{valor}</span>
    </div>
  );
}
