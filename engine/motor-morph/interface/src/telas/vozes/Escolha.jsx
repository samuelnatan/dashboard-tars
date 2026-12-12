// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { useMovimento } from "./comum.js";

// grupo de opções (uma só marcada) com a pílula que desliza até a escolhida
export default function Escolha({ rotuloId, grupo, classe, item, opcoes, valor, aoMudar }) {
  const m = useMovimento();
  return (
    <div className={classe + " desliza"} role="radiogroup" aria-labelledby={rotuloId}>
      {opcoes.map(([k, t]) => {
        const sim = valor === k;
        return (
          <button key={k} type="button" className={item || undefined} role="radio" aria-checked={sim} onClick={() => aoMudar(k)}>
            {sim && <motion.span layoutId={"vozes-" + grupo} className="pilula-desliza" transition={m.pilula} aria-hidden="true" />}
            <span className="desliza-texto">{t}</span>
          </button>
        );
      })}
    </div>
  );
}
