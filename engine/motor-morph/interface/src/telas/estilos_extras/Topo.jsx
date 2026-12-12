// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Box, CircleHelp, Info, X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { faixaFechada, guardarFaixa } from "./dados.js";

// topo comum do Kit de estilo e do Importar estilo: migalha, título, selo Turbo e a faixa "O que esta tela faz"
export default function Topo({ migalha, titulo, subtitulo, faixa, chave, children }) {
  const [aberta, setAberta] = useState(() => !faixaFechada(chave));
  const reduzir = useReducedMotionConfig();
  const ver = sim => { setAberta(sim); guardarFaixa(chave, sim); };
  return (
    <>
      <header className="topo-tela">
        <div>
          <p className="ek-migalha"><a href={hrefDe("/estilos")}>Estilos</a><span aria-hidden="true">·</span><span>{migalha}</span></p>
          <div className="ek-titulo-linha">
            <h1 className="titulo-cursivo">{titulo}</h1>
            <span className="selo selo-turbo" title="Função paga do MOTOR MORPH TURBO">⚡ MOTOR MORPH TURBO</span>
          </div>
          <p className="subtitulo">{subtitulo}</p>
        </div>
        <div className="ek-topo-acoes">
          {!aberta && (
            <button type="button" className="bt bt-fantasma bt-icone" onClick={() => ver(true)} title="O que esta tela faz" aria-label="O que esta tela faz">
              <CircleHelp className="ico" />
            </button>
          )}
          <a href={hrefDe("/estilos")} className="bt bt-fantasma"><Box className="ico" />Biblioteca de estilos</a>
          {children}
        </div>
      </header>

      <AnimatePresence initial={false}>
        {aberta && (
          <motion.div className="ek-faixa-caixa" key="faixa"
            initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduzir ? 0 : 0.25 }}>
            <div className="ek-faixa" role="note">
              <Info className="ico" />
              <p><strong>O que esta tela faz:</strong> {faixa}</p>
              <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => ver(false)} title="Fechar esta explicação" aria-label="Fechar esta explicação">
                <X className="ico ico-p" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
