// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { Check } from "lucide-react";

// seletor de uma opção só, com a pílula que desliza; opção = [valor, texto, dica, desligada]
export function Seg({ nome, rotulo, opcoes, valor, aoEscolher, desligado, quebra }) {
  const reduzir = useReducedMotionConfig();
  return (
    <LayoutGroup id={"pp-seg-" + nome}>
      <div className={"segmentos pp-seg" + (quebra ? " pp-seg-quebra" : "")} role="group" aria-label={rotulo}>
        {opcoes.map(([v, txt, dica, off]) => {
          const on = v === valor;
          return (
            <button key={v} type="button" className={on ? "ativo" : ""} aria-pressed={on} title={dica} disabled={desligado || off}
              onClick={() => { if (!on) aoEscolher(v); }}>
              {on && <motion.span layoutId={"pp-pilula-" + nome} className="pp-pilula" aria-hidden="true"
                transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
              <span className="pp-seg-txt">{txt}</span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}

// chip que liga e desliga (várias escolhas ao mesmo tempo)
export function Chip({ ligado, children, ...resto }) {
  return (
    <button type="button" className={"chip" + (ligado ? " ativo" : "")} aria-pressed={!!ligado} {...resto}>
      {ligado && <Check className="ico" aria-hidden="true" />}{children}
    </button>
  );
}
