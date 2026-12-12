// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookOpen, Info, X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { ABRE, grava, ler, useMovimento } from "./comum.js";

// a faixa "O que esta tela faz" lembra se a pessoa fechou (preferência de tela, sem segredo)
export function useFaixa(chave) {
  const [aberta, setAberta] = useState(() => ler(chave, true) !== false);
  const mudar = useCallback(sim => { setAberta(sim); grava(chave, sim); }, [chave]);
  return { aberta, mudar };
}

export default function FaixaExplica({ faixa, children }) {
  const m = useMovimento();
  return (
    <AnimatePresence initial={false}>
      {faixa.aberta && (
        <motion.div key="faixa" className="vb-faixa-caixa" {...ABRE} transition={m.altura}>
          <div className="vb-faixa">
            <Info className="ico" aria-hidden="true" />
            <p><strong>O que esta tela faz:</strong> {children}</p>
            <a href={hrefDe("/voz/guia")} data-fn="vz_guia"><BookOpen className="ico ico-p" aria-hidden="true" />Ver no guia</a>
            <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => faixa.mudar(false)} aria-label="Fechar esta explicação" title="Fechar esta explicação"><X className="ico ico-p" /></button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
