// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";

const NOVA = "__nova";

// pôr o vídeo numa pasta: escolher, criar uma nova (o servidor cria na hora) ou tirar da pasta
export default function JanelaMover({ p, pastas, aoSalvar, aoFechar }) {
  const avisar = useAvisar();
  const calmo = useReducedMotionConfig();
  const [sel, setSel] = useState(p.pasta && pastas.includes(p.pasta) ? p.pasta : "");
  const [nova, setNova] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const salvar = async ev => {
    ev.preventDefault();
    if (ocupado) return;
    let v = sel;
    if (v === NOVA) { v = nova.trim(); if (!v) return avisar("Escreva o nome da pasta nova.", "erro"); }
    setOcupado(true);
    try { await aoSalvar(v); } catch (e) { avisar(e.message || String(e), "erro"); setOcupado(false); }
  };
  return (
    <Janela titulo={`Pôr “${p.titulo || p.nome}” numa pasta`} aoFechar={aoFechar} pe={
      <>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
        <button type="submit" form="pj-form-mover" className="bt bt-principal" disabled={ocupado} data-fn="barra_por_na_pasta">{ocupado ? "Pondo…" : "Pôr na pasta"}</button>
      </>
    }>
      <form id="pj-form-mover" className="pilha" onSubmit={salvar}>
        <label className="campo-bloco">
          <span className="texto-p">Pasta</span>
          <select className="campo" value={sel} onChange={ev => setSel(ev.target.value)}>
            <option value="">(sem pasta)</option>
            {pastas.map(n => <option key={n} value={n}>{n}</option>)}
            <option value={NOVA}>＋ Nova pasta…</option>
          </select>
        </label>
        <AnimatePresence initial={false}>
          {sel === NOVA && (
            <motion.label key="nova" className="campo-bloco pj-nova-pasta" initial={calmo ? false : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }} exit={calmo ? { opacity: 0 } : { height: 0, opacity: 0 }} transition={{ duration: 0.2 }}>
              <span className="texto-p">Nome da pasta nova</span>
              <input className="campo" maxLength={60} placeholder="ex.: nome do canal" value={nova} onChange={ev => setNova(ev.target.value)} autoFocus autoComplete="off" />
            </motion.label>
          )}
        </AnimatePresence>
      </form>
    </Janela>
  );
}
