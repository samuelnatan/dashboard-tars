// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Info, X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { altura } from "./comum.js";

export default function Faixa({ aberta, aoFechar, children }) {
  const reduzir = useReducedMotionConfig();
  return (
    <AnimatePresence initial={false}>
      {aberta && (
        <motion.div className="or-faixa-caixa" {...altura(reduzir)}>
          <div className="or-faixa" role="note">
            <Info className="ico" aria-hidden="true" />
            <p>{children}</p>
            <a className="bt bt-fantasma bt-pequeno" data-fn="guia_ver_no_guia" title="Abrir o capítulo do guia sobre esta tela" href={hrefDe("/guia?cap=cap-oraculo")}>Ver no guia</a>
            <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={aoFechar} aria-label="Fechar esta explicação" title="Fechar esta explicação">
              <X className="ico ico-p" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
