// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Captions, Check, ChevronDown, Download, Headphones, Mic, Music, Play, Sparkles, Upload, Wind } from "lucide-react";
import { seg } from "./comum.js";
import { PROVEDOR } from "./dadosVoz.js";

const Breve = ({ icone: Ico, children }) => (
  <button type="button" className="bt bt-pequeno em-breve" disabled aria-disabled="true">
    {Ico && <Ico className="ico ico-p" />}{children}<span className="selo selo-breve">em breve</span>
  </button>
);

const FAIXAS = [["faixa-musica", Music, "Música"], ["faixa-efeitos", Sparkles, "Efeitos"], ["faixa-ambiente", Wind, "Ambiente"]];

// mapa do que vem depois da narração (protótipo "Áudio e legenda"): só a narração é real; o resto ainda não existe aqui
export default function VozMixagem({ p }) {
  const reduzir = useReducedMotionConfig();
  const [aberto, setAberto] = useState(false);
  return (
    <section className="cartao" aria-labelledby="voz-mix-titulo">
      <div className="cartao-cab quebra">
        <div className="cab-grupo">
          <h2 className="titulo-secao" id="voz-mix-titulo">Áudio e legenda</h2>
          <span className="texto-p">depois da narração</span>
        </div>
        <button type="button" className="bt bt-pequeno bt-fantasma" aria-expanded={aberto} aria-controls="voz-mix-corpo" onClick={() => setAberto(!aberto)}>
          {aberto ? "Esconder" : "Ver as faixas"}<ChevronDown className={"ico ico-p voz-seta" + (aberto ? " aberta" : "")} />
        </button>
      </div>

      <div className="faixa faixa-narracao">
        <div className="faixa-nome">
          <span className="faixa-ico"><Mic className="ico ico-p" /></span>
          <span className="faixa-txt"><strong>Narração</strong>
            <span>{p.voz ? `${PROVEDOR[p.voz.provedor] || p.voz.provedor || ""} · ${seg(p.voz.duracao)}` : "ainda não narrada"}</span></span>
        </div>
        <div className={"onda" + (p.voz ? "" : " voz-onda-vazia")} aria-hidden="true">{p.voz && <span className="onda-forma" />}</div>
        <div className="faixa-vol"><span className="selo selo-breve">volume em breve</span></div>
      </div>

      <AnimatePresence initial={false}>
        {aberto && (
          <motion.div key="mix" id="voz-mix-corpo" className="voz-dobra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: reduzir ? 0 : 0.25 }}>
            {FAIXAS.map(([cls, Ico, n]) => (
              <div key={cls} className={"faixa calada " + cls}>
                <div className="faixa-nome">
                  <span className="faixa-ico"><Ico className="ico ico-p" /></span>
                  <span className="faixa-txt"><strong>{n}</strong><span>ainda não disponível</span></span>
                </div>
                <div className="onda voz-onda-vazia" aria-hidden="true" />
                <div className="faixa-vol"><span className="selo selo-breve">em breve</span></div>
              </div>
            ))}
            <div className="faixas-pe">
              <Breve icone={Headphones}>Ouvir trecho de teste</Breve>
              <Breve icone={Play}>Ouvir mixagem (30 s)</Breve>
              <Breve icone={Check}>Aplicar mixagem</Breve>
            </div>
            <div className="fila voz-mix-fila">
              <Breve icone={Sparkles}>Sugerir efeitos com moderação</Breve>
              <Breve icone={Music}>Buscar música</Breve>
            </div>
            <div className="leg-liga">
              <span className="fila"><Captions className="ico ico-p" />Legendas no vídeo</span>
              <Breve>Ligar ou desligar</Breve>
            </div>
            <div className="fila">
              <Breve icone={Upload}>Importar SRT</Breve>
              <Breve icone={Download}>Exportar SRT</Breve>
            </div>
            <p className="leg-nota">A legenda sai das palavras da narração. A mixagem e a legenda ainda são feitas sozinhas na produção.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
