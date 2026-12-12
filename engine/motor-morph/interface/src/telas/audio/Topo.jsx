// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { ArrowLeft, BookOpen, Check, CircleHelp as HelpCircle, Film, Info, X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { etapaOk, fmt, seg } from "../projeto/comum.js";

const CHAVE = "motor_morph.faixa.audio";
const lerFaixa = () => { try { return localStorage.getItem(CHAVE) !== "fechada"; } catch (e) { return true; } };

// título da tela dentro da moldura, os selos da narração e a faixa "O que esta tela faz"
export default function Topo({ p, id }) {
  const reduzir = useReducedMotionConfig();
  const [faixa, setFaixa] = useState(lerFaixa);
  const voz = p.voz || {}, narrada = etapaOk(p, "voz");
  const mudar = sim => {
    setFaixa(sim);
    try { localStorage.setItem(CHAVE, sim ? "aberta" : "fechada"); } catch (e) { /* sem armazenamento: vale só nesta visita */ }
  };
  return (
    <>
      <header className="au-topo">
        <div>
          <a className="au-link-p" href={hrefDe("/p/" + U(id) + "/voz")}><ArrowLeft className="ico ico-p" />Voltar para a Voz</a>
          <h2 className="au-titulo">Áudio e legenda</h2>
          <p className="subtitulo">Ajuste o som e confira a legenda antes da montagem final.</p>
        </div>
        <div className="au-selos">
          {narrada ? <span className="selo selo-ok"><Check className="ico ico-p" />Narração pronta</span>
            : <span className="selo selo-atraso">Narração ainda não feita</span>}
          {voz.duracao ? (
            <span className="selo">{seg(voz.duracao)} de narração{p.roteiro ? ` · ${fmt(p.roteiro.caracteres)} caracteres` : ""}</span>
          ) : null}
          <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/p/" + U(id) + "/linha")}><Film className="ico ico-p" />Abrir a linha do tempo</a>
          {!faixa && (
            <button type="button" className="bt bt-icone bt-pequeno bt-fantasma" aria-label="O que esta tela faz" title="O que esta tela faz"
              aria-expanded="false" aria-controls="au-explica" onClick={() => mudar(true)}><HelpCircle className="ico ico-p" /></button>
          )}
        </div>
      </header>

      <AnimatePresence initial={false}>
        {faixa && (
          <motion.div key="explica" id="au-explica" className="au-dobra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: reduzir ? 0 : 0.25 }}>
            <div className="au-explica">
              <Info className="ico" />
              <p><strong>O que esta tela faz:</strong> acerta o volume da narração e da música, os efeitos sonoros, e liga ou desliga a legenda antes da montagem final.</p>
              <a className="bt bt-fantasma bt-pequeno" data-fn="guia_ver_no_guia" title="Abrir o capítulo do guia sobre esta tela" href={hrefDe("/guia?cap=cap-sons")}>
                <BookOpen className="ico ico-p" />Ver no guia
              </a>
              <button type="button" className="bt bt-icone bt-pequeno bt-fantasma" aria-label="Fechar esta explicação" title="Fechar esta explicação"
                onClick={() => mudar(false)}><X className="ico ico-p" /></button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
