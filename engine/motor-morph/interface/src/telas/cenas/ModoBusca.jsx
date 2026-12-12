// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useId, useState } from "react";
import { LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { useAvisar } from "../../casco/avisos.jsx";
import { salvarBusca } from "./dados.js";

const MODOS = [["padrao", "Padrão", "Padrão (planeja o que mostrar)"], ["rapido", "Rápido", "Rápido (vai direto aos termos)"]];

// Padrão planeja o que mostrar; Rápido vai direto aos termos (busca.modo do projeto)
export default function ModoBusca({ id, p, recarregar }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const grupo = useId();
  const modo = ((p.entrada || {}).busca || {}).modo || "padrao";
  const [gravando, setGravando] = useState("");
  const escolher = async k => {
    if (k === modo || gravando) return;
    setGravando(k);
    try { await salvarBusca(id, p, { modo: k }); await recarregar(); avisar("Modo de busca salvo. Vale na próxima busca de materiais."); }
    catch (e) { avisar(e.message, "erro"); }
    setGravando("");
  };
  return (
    <div className="cn-modo-bloco" data-fn="pr_modo_busca">
      <div className="cn-modo">
        <span className="texto-p">Modo de busca</span>
        <LayoutGroup id={grupo}>
          <div className="segmentos cn-seg" role="radiogroup" aria-label="Modo de busca">
            {MODOS.map(([k, n, dica]) => (
              <button key={k} type="button" role="radio" aria-checked={modo === k} className={modo === k ? "ativo" : ""} title={dica}
                disabled={!!gravando} onClick={() => escolher(k)}>
                {modo === k && <motion.span layoutId="cn-modo-pilula" className="cn-pilula" aria-hidden="true"
                  transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
                {gravando === k ? "Salvando…" : n}
              </button>
            ))}
          </div>
        </LayoutGroup>
      </div>
      <p className="texto-p">{modo === "rapido" ? "Rápido vai direto aos termos de busca." : "Padrão planeja o que mostrar antes dos termos."} Os dois mantêm o juiz visual e a conferência de origem e licença.</p>
    </div>
  );
}
