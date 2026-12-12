// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, CircleHelp, Info, Lock, Sparkles } from "lucide-react";
import { api } from "../../api.js";
import { hrefDe } from "../../rota.js";
import PassoConteudo from "./PrimeiraPassos.jsx";
import { FALAS, PASSOS_PA, useMenos } from "./dados.js";
import "../../estilo/mapa.css";

export default function PrimeiraAbertura({ ir, config }) {
  const menos = useMenos();
  const [atual, setAtual] = useState(1);
  const total = PASSOS_PA.length;
  const t = { duration: menos ? 0 : 0.22, ease: [0.2, 0.7, 0.2, 1] };
  // grava no config que o assistente foi feito; se falhar nada se perde, ele só não fica marcado
  const concluir = () => api("/api/beta/concluir", {}).catch(() => {}).then(() => ir("/"));

  return (
    <div className="pa-tela">
      <div className="pa-col">
        <header className="pa-topo">
          <div className="marca">
            <span className="marca-p" aria-hidden="true">P</span>
            <span className="marca-nome">Motor MORPH</span>
          </div>
          <a href={hrefDe("/guia")} className="bt bt-fantasma bt-pequeno"><CircleHelp className="ico ico-p" />Ajuda</a>
        </header>

        <div className="pa-cabeca">
          <h1 className="titulo-cursivo">Bem-vindo ao Motor MORPH</h1>
          <p className="subtitulo">Quatro passos rápidos e o seu estúdio fica pronto.</p>
        </div>

        <div className="pa-mapa" role="note">
          <Info className="ico ico-p" />
          <span>Este assistente confere a placa, testa a sua IA de texto e grava a pasta dos vídeos. O que faltar aparece em aviso. Depois, a máquina fica em Ajustes › Sistema e a IA de texto na tela IA de texto.</span>
          <a href={hrefDe("/ajustes")} className="bt bt-pequeno" data-fn="primeira_abertura">Ajustar agora<ArrowRight className="ico ico-p" /></a>
        </div>

        <ol className="pa-passos" aria-label="Passos da primeira abertura">
          {PASSOS_PA.map(([nome, meta], i) => {
            const k = i + 1;
            const classe = "pa-passo" + (k === atual ? " ativo" : k < atual ? " feito" : "");
            return (
              <li key={k}>
                <button type="button" className={classe} disabled={k > atual} aria-current={k === atual ? "step" : undefined} onClick={() => setAtual(k)}>
                  {k === atual && <motion.span layoutId="pa-passo-fundo" className="pa-passo-fundo" transition={t} />}
                  <span className="pa-passo-num">{k < atual ? <Check className="ico" aria-label="feito" /> : <b>{k}</b>}</span>
                  <span className="pa-passo-texto">
                    <span className="pa-passo-nome">{nome}</span>
                    <span className="pa-passo-meta">{meta}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        <div className="pa-grade">
          <section className="cartao pa-cartao" aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={atual} initial={menos ? false : { opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }}
                exit={menos ? { opacity: 0 } : { opacity: 0, x: -12 }} transition={t}>
                <PassoConteudo n={atual} config={config} />
              </motion.div>
            </AnimatePresence>

            <div className="pa-pe">
              <button type="button" className="bt bt-fantasma" disabled={atual === 1} onClick={() => setAtual(atual - 1)}>
                <ArrowLeft className="ico ico-p" />Voltar
              </button>
              <div className="fila">
                <span className="texto-p">Passo {atual} de {total}</span>
                <button type="button" className="bt bt-principal" onClick={() => (atual < total ? setAtual(atual + 1) : concluir())}>
                  <span>{atual === total ? "Abrir o estúdio" : "Continuar"}</span><ArrowRight className="ico ico-p" />
                </button>
              </div>
            </div>
          </section>

          <aside className="pa-guia" aria-label="Pandorinha">
            <div className="pa-guia-cab">
              <span className="pa-rosto" aria-hidden="true"><Sparkles className="ico" /></span>
              <div>
                <p className="linha-titulo">Pandorinha</p>
                <p className="texto-p">Sua assistente no estúdio</p>
              </div>
            </div>
            <p className="pa-balao" aria-live="polite">{FALAS[atual]}</p>
            <p className="pa-nota"><Lock className="ico ico-p" />Seus vídeos ficam só na sua máquina.</p>
            <p className="pa-nota"><Info className="ico ico-p" />Tudo aqui pode ser mudado depois em Ajustes.</p>
          </aside>
        </div>
      </div>
    </div>
  );
}
