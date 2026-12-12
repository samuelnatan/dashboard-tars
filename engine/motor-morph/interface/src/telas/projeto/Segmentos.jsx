// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion, useReducedMotionConfig } from "motion/react";

// seletor de segmentos com a pílula que desliza até a opção escolhida
export default function Segmentos({ nome, rotulo, rotuloId, opcoes, valor, aoEscolher, desligado }) {
  const reduzir = useReducedMotionConfig();
  return (
    <div className="segmentos seg-quebra seg-anim" role="radiogroup" aria-label={rotuloId ? undefined : rotulo} aria-labelledby={rotuloId}>
      {opcoes.map(o => {
        const ativo = o.v === valor, off = !!(desligado || o.breve);
        return (
          <button key={o.v} type="button" role="radio" aria-checked={ativo} className={ativo ? "ativo" : undefined}
            disabled={off} aria-disabled={off || undefined} title={o.dica} onClick={() => aoEscolher(o.v)}>
            {ativo && <motion.span layoutId={"seg-" + nome} className="seg-pilula" aria-hidden="true"
              transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 40 }} />}
            <span>{o.rotulo}</span>
            {o.breve && <span className="selo selo-breve">em breve</span>}
          </button>
        );
      })}
    </div>
  );
}
