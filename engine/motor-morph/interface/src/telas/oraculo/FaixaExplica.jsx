// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Info, X } from "lucide-react";
import { altura } from "./comum.js";

// faixa "O que esta tela faz": abre e fecha com a altura animada
export default function FaixaExplica({ aberta, aoFechar, children }) {
  const reduzir = useReducedMotionConfig();
  return (
    <AnimatePresence initial={false}>
      {aberta && (
        <motion.div className="ob-faixa-caixa" {...altura(reduzir)}>
          <div className="ob-faixa" role="note">
            <Info className="ico" aria-hidden="true" />
            <p>{children}</p>
            <button type="button" className="bt bt-fantasma bt-pequeno bt-icone" onClick={aoFechar}
              aria-label="Fechar esta explicação" title="Fechar esta explicação">
              <X className="ico ico-p" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
