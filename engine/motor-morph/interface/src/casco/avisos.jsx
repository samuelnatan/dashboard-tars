// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { createContext, useCallback, useContext, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

const Ctx = createContext(() => {});

// avisos rápidos no canto (o P.toast da tela atual): const avisar = useAvisar(); avisar("Salvo."); avisar(e.message, "erro")
export function Avisos({ children }) {
  const [lista, setLista] = useState([]);
  const avisar = useCallback((texto, tipo = "") => {
    const n = Date.now() + Math.random();
    setLista(l => [...l.slice(-3), { n, texto: String(texto), tipo }]);
    setTimeout(() => setLista(l => l.filter(a => a.n !== n)), tipo === "erro" ? 7000 : 4200);
  }, []);
  return (
    <Ctx.Provider value={avisar}>
      {children}
      <div className="avisos" aria-live="polite">
        <AnimatePresence>
          {lista.map(a => (
            <motion.div key={a.n} className={a.tipo === "erro" ? "aviso-rapido erro" : "aviso-rapido"} role={a.tipo === "erro" ? "alert" : "status"}
              initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.25 }}>
              {a.texto}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}

export const useAvisar = () => useContext(Ctx);
