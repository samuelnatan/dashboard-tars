// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useId, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { ChevronDown } from "lucide-react";
import { altura } from "./comum.js";

// janelinha recolhível embaixo da nota (Propriedades, Imagens e anexos, Notas ligadas)
export default function Janelinha({ titulo, Ico, children }) {
  const reduzir = useReducedMotionConfig();
  const [aberta, setAberta] = useState(true);
  const id = useId();
  return (
    <section className="nc-janelinha">
      <button type="button" className="nc-jan-cab" aria-expanded={aberta} aria-controls={id} onClick={() => setAberta(a => !a)}>
        <Ico className="ico" aria-hidden="true" />{titulo}
        <ChevronDown className={"ico ico-p nc-seta" + (aberta ? " aberta" : "")} aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>
        {aberta && (
          <motion.div id={id} className="nc-jan-caixa" {...altura(reduzir)}>
            <div className="nc-jan-corpo">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
