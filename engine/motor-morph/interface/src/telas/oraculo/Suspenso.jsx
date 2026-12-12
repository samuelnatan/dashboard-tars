// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";

// menu que abre debaixo do botão; fecha ao escolher, ao clicar fora e com Esc (o foco volta ao botão)
export default function Suspenso({ rotulo, rotuloAria, classeBotao = "bt", largo = false, children }) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef(null);
  const botao = useRef(null);
  const reduzir = useReducedMotionConfig();
  useEffect(() => {
    if (!aberto) return undefined;
    const fora = ev => { if (caixa.current && !caixa.current.contains(ev.target)) setAberto(false); };
    const tecla = ev => { if (ev.key === "Escape") { setAberto(false); if (botao.current) botao.current.focus(); } };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", tecla); };
  }, [aberto]);
  return (
    <div className="or-susp-caixa" ref={caixa}>
      <button ref={botao} type="button" className={classeBotao} aria-expanded={aberto} aria-label={rotuloAria} title={rotuloAria} onClick={() => setAberto(a => !a)}>
        {rotulo}
      </button>
      <AnimatePresence>
        {aberto && (
          <motion.div className={largo ? "or-susp or-susp-largo" : "or-susp"} role="group" aria-label={rotuloAria}
            onClick={ev => { if (ev.target.closest("button")) setAberto(false); }}
            initial={reduzir ? false : { opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduzir ? 0 : -6, transition: { duration: reduzir ? 0 : 0.15 } }}
            transition={{ duration: reduzir ? 0 : 0.18 }}>
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
