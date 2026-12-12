// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useId } from "react";
import { LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { mola } from "./comum.js";

// escolha de uma opção só: o fundo da escolhida é uma pílula que desliza; cada seletor tem o seu grupo para as pílulas não se misturarem
export default function Pilulas({ opcoes, valor, aoMudar, rotulo, segmentos = false, ...resto }) {
  const reduzir = useReducedMotionConfig();
  const grupo = useId();
  return (
    <LayoutGroup id={grupo}>
      <div className={segmentos ? "segmentos seg-pilula or-seg" : "chips oc-pilulas"} role="group" aria-label={rotulo} {...resto}>
        {opcoes.map(([v, texto, Ico]) => {
          const ativo = v === valor;
          return (
            <button key={v} type="button" className={(segmentos ? "" : "chip") + (ativo ? " ativo" : "")} aria-pressed={ativo} onClick={() => aoMudar(v)}>
              {ativo && <motion.span layoutId="pilula" className="pilula" transition={mola(reduzir)} />}
              <span className="seg-texto or-seg-texto">{Ico && <Ico className="ico ico-p" aria-hidden="true" />}{texto}</span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
