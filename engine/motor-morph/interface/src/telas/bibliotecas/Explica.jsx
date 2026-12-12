// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { CircleHelp, Info, X } from "lucide-react";
import { hrefDe } from "../../rota.js";

// a faixa "O que esta tela faz" lembra se foi fechada (não é segredo, só a escolha de ver ou não)
export function useExplica(chave) {
  const [aberta, setAberta] = useState(() => { try { return localStorage.getItem(chave) !== "fechada"; } catch { return true; } });
  const mostrar = sim => {
    setAberta(sim);
    try { if (sim) localStorage.removeItem(chave); else localStorage.setItem(chave, "fechada"); } catch { /* sem armazenamento, só nesta visita */ }
  };
  return { aberta, mostrar };
}

export function Reabrir({ estado }) {
  if (estado.aberta) return null;
  return (
    <button type="button" className="bt bt-fantasma bt-icone" onClick={() => estado.mostrar(true)} aria-label="O que esta tela faz" title="O que esta tela faz">
      <CircleHelp className="ico" />
    </button>
  );
}

export default function Explica({ estado, cap, children }) {
  const reduzir = useReducedMotionConfig();
  return (
    <AnimatePresence initial={false}>
      {estado.aberta && (
        <motion.div className="bb-explica" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
          transition={{ duration: reduzir ? 0 : 0.25, ease: [0.2, 0.7, 0.2, 1] }}>
          <div className="bb-explica-dentro">
            <Info className="ico" />
            <p><strong>O que esta tela faz:</strong> {children}</p>
            <div className="bb-explica-acoes">
              <a className="bt bt-fantasma bt-pequeno" data-fn="guia_ver_no_guia" title="Abrir o capítulo do guia sobre esta tela" href={hrefDe("/guia?cap=" + cap)}>Ver no guia</a>
              <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => estado.mostrar(false)} aria-label="Fechar esta explicação" title="Fechar esta explicação">
                <X className="ico ico-p" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
