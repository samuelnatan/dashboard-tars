// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";

// abas sublinhadas com o risco que desliza; aba "em breve" fica desligada no lugar dela
export default function Abas({ grupo, rotulo, abas, atual, aoTrocar }) {
  return (
    <div className="abas aba-desliza bb-abas" role="tablist" aria-label={rotulo}>
      {abas.map(a => {
        const Ico = a.ico;
        if (a.breve) return (
          <button key={a.id} type="button" className="aba" role="tab" aria-selected="false" aria-disabled="true" disabled>
            <Ico className="ico ico-p" />{a.nome}<span className="selo selo-breve">em breve</span>
          </button>
        );
        const sim = a.id === atual;
        return (
          <button key={a.id} type="button" className={sim ? "aba ativo" : "aba"} role="tab" aria-selected={sim} onClick={() => aoTrocar(a.id)}>
            {sim && <motion.span layoutId={grupo} className="aba-risco" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
            <Ico className="ico ico-p" />{a.nome}
            {a.conta != null && <span className="bb-conta">{a.conta}</span>}
          </button>
        );
      })}
    </div>
  );
}
