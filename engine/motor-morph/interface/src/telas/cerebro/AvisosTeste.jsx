// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { AnimatePresence, motion } from "motion/react";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { entrar, lojaAV, lojaLogin, nomeCer, useLoja } from "./dados.js";

// os avisos de cada teste: "✓ X respondeu em N s" ou "✗ X não respondeu", com o atalho para entrar de novo ou trocar
export default function AvisosTeste() {
  const av = useLoja(lojaAV), login = useLoja(lojaLogin), avisar = useAvisar();
  return (
    <div className="cb-avisos" aria-live="polite">
      <AnimatePresence initial={false}>
        {av.map(a => (
          <motion.div key={a.id} layout className={"cb-teste cb-teste-" + a.estado}
            initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22 }}>
            <div className="cb-teste-dentro">
              <span className="cb-teste-msg">{a.msg}</span>
              {a.abrir && (
                <button type="button" className="bt bt-pequeno" disabled={(login[a.abrir] || {}).estado === "esperando"} onClick={() => entrar(a.abrir, avisar)}>
                  Entrar de novo no {nomeCer(a.abrir)}
                </button>
              )}
              {(a.trocar || []).map(k => (
                <a key={k} className="bt bt-pequeno bt-principal" href={hrefDe("/cerebro/configurar?ia=" + k)}>Usar o {nomeCer(k)} como IA de texto (grátis: usa a sua assinatura, o MOTOR MORPH não cobra)</a>
              ))}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
