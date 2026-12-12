// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookOpen, CircleHelp, Info, X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import Abas from "./Abas.jsx";
import Motor from "./Motor.jsx";
import { ABRE, useMovimento } from "./comum.js";
import "../../estilo/vozes.css";

const CHAVE = "motor_morph.faixa.vozes";

// topo comum a todas as abas de Vozes: título, motor, a faixa "O que esta tela faz" e as abas
export default function Cabeca({ aba, subtitulo }) {
  const m = useMovimento();
  const [faixa, setFaixa] = useState(() => { try { return localStorage.getItem(CHAVE) !== "fechada"; } catch (e) { return true; } });
  const mostrar = sim => {
    setFaixa(sim);
    try { localStorage.setItem(CHAVE, sim ? "aberta" : "fechada"); } catch (e) { /* só nesta visita */ }
  };
  return (
    <>
      <header className="topo-tela">
        <div>
          <h1 className="titulo-cursivo">Vozes</h1>
          <p className="subtitulo">{subtitulo}</p>
        </div>
        <div className="topo-dir">
          <Motor />
          <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="O que esta tela faz" title="O que esta tela faz" aria-pressed={faixa} onClick={() => mostrar(!faixa)}>
            <CircleHelp className="ico ico-p" />
          </button>
        </div>
      </header>
      <AnimatePresence initial={false}>
        {faixa && (
          <motion.div key="faixa" className="faixa-envolve" {...ABRE} transition={m.altura}>
            <div className="cartao compacto faixa-tela">
              <Info className="ico" />
              <p><strong>O que esta tela faz:</strong> a biblioteca de vozes, criar e clonar, testar, gerar narração e os ajustes do motor. O OmniVoice roda dentro do MOTOR MORPH, na sua placa de vídeo; o áudio sai em blocos e os ruins você refaz sem gerar tudo de novo. A voz de cada vídeo é escolhida no projeto, a partir desta biblioteca.</p>
              <div className="fila">
                {aba !== "guia" && <a href={hrefDe("/voz/guia")} className="bt bt-fantasma bt-pequeno"><BookOpen className="ico ico-p" />Ver no guia</a>}
                <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => mostrar(false)} aria-label="Fechar esta explicação" title="Fechar esta explicação"><X className="ico ico-p" /></button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Abas ativa={aba} />
    </>
  );
}
