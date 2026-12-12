// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { BookOpen, Check, CircleHelp, Folder, Info, Keyboard, LifeBuoy, Link2, Monitor, Settings2, ShieldCheck, Sparkles, UserRound, X } from "lucide-react";
import { estaFora } from "../../dados.js";
import { hrefDe } from "../../rota.js";
import { faixaAberta, guardarFaixa, projetosDa, useListas } from "./dados.js";
import { Cab } from "./pecas.jsx";
import Geral from "./Geral.jsx";
import Sistema from "./Sistema.jsx";
import Aprendeu from "./Aprendeu.jsx";
import Projetos from "./Projetos.jsx";
import Atalhos from "./Atalhos.jsx";
import Sobre from "./Sobre.jsx";
import Suporte from "./Suporte.jsx";
import "../../estilo/ajustes.css";

const SECOES = {
  geral: ["Geral", Settings2], aprendeu: ["O que a Motor MORPH aprendeu", BookOpen], projetos: ["Projetos e pastas", Folder],
  sistema: ["Sistema", Monitor], atalhos: ["Atalhos de estúdio", Keyboard], sobre: ["Sobre", ShieldCheck],
  suporte: ["Suporte", LifeBuoy],
};
const FACIL = [0.2, 0.7, 0.2, 1];
const SEM = { dados: null, erro: null, recarregar: async () => {} };

export default function Ajustes({ query, fila, config = SEM, ir }) {
  const reduzir = useReducedMotionConfig();
  const pedida = query ? query.get("secao") : null;
  const secao = pedida && Object.hasOwn(SECOES, pedida) ? pedida : "geral";
  const listas = useListas();
  const [faixa, setFaixa] = useState(faixaAberta);
  const mostrarFaixa = v => { setFaixa(v); guardarFaixa(v); };
  const pilula = reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 36 };

  const item = id => {
    const [nome, Ico] = SECOES[id];
    const ativo = id === secao;
    return (
      <button key={id} type="button" className={"aj-item" + (ativo ? " ativo" : "")} aria-current={ativo ? "true" : undefined}
        onClick={() => ir("/ajustes?secao=" + id)}>
        {ativo && <motion.span layoutId="aj-pilula" className="aj-pilula" transition={pilula} />}
        <Ico className="ico" aria-hidden="true" /><span>{nome}</span>
      </button>
    );
  };

  return (
    <div className="aj-tela">
      <header className="topo-tela">
        <div>
          <h1 className="titulo-cursivo">Ajustes</h1>
          <p className="subtitulo">Deixe a Motor MORPH do seu jeito. As regras gerais ficam aqui; o resto se ajusta dentro de cada etapa.</p>
        </div>
        <div className="fila">
          <span className="texto-p aj-salvo"><Check className="ico ico-p" aria-hidden="true" />Tudo é salvo na hora, menos as pastas</span>
          {!faixa && (
            <button type="button" className="bt bt-icone bt-pequeno bt-fantasma" aria-label="O que esta tela faz" title="O que esta tela faz" onClick={() => mostrarFaixa(true)}>
              <CircleHelp className="ico ico-p" />
            </button>
          )}
        </div>
      </header>

      <AnimatePresence initial={false}>
        {faixa && (
          <motion.div className="aj-faixa-caixa" initial={reduzir ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={reduzir ? { opacity: 0, transition: { duration: 0 } } : { height: 0, opacity: 0 }} transition={{ duration: 0.25, ease: FACIL }}>
            <div className="aj-faixa">
              <Info className="ico" aria-hidden="true" />
              <p className="aj-faixa-texto"><strong>O que esta tela faz:</strong> aqui ficam as escolhas que valem para a Motor MORPH toda: pastas, IA de texto, placa de vídeo, projetos e o que ela aprendeu com você.<a href={hrefDe("/guia?cap=cap-ajustes")}>Ver no guia</a></p>
              <button type="button" className="bt bt-icone bt-pequeno bt-fantasma" aria-label="Fechar esta explicação" title="Fechar esta explicação" onClick={() => mostrarFaixa(false)}>
                <X className="ico ico-p" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="aj-grade">
        <nav className="aj-nav" aria-label="Seções dos ajustes">
          {item("geral")}
          <a className="aj-item" href={hrefDe("/conexoes")}><Link2 className="ico" aria-hidden="true" /><span>Conexões</span></a>
          <a className="aj-item" href={hrefDe("/inteligencia")}><Sparkles className="ico" aria-hidden="true" /><span>IA de texto</span></a>
          {item("aprendeu")}
          {item("projetos")}
          <hr />
          {item("sistema")}
          {item("atalhos")}
          {item("sobre")}
          {item("suporte")}
          {!estaFora("conta") && <><hr /><a className="aj-item" href="/conta"><UserRound className="ico" aria-hidden="true" /><span>Conta</span></a></>}
        </nav>

        <div className="aj-corpo">
          <AnimatePresence mode="wait" initial={false}>
            <motion.section key={secao} className="aj-secao" aria-labelledby={"aj-t-" + secao}
              initial={reduzir ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
              exit={reduzir ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -4 }} transition={{ duration: 0.2, ease: FACIL }}>
              {secao === "geral" && <SecaoGeral config={config} listas={listas} projetos={projetosDa(fila)} />}
              {secao === "aprendeu" && <Aprendeu />}
              {secao === "projetos" && <Projetos />}
              {secao === "sistema" && <Sistema />}
              {secao === "atalhos" && <Atalhos />}
              {secao === "sobre" && <Sobre />}
              {secao === "suporte" && <Suporte ir={ir} />}
            </motion.section>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

// a seção Geral só monta os campos depois que os ajustes chegaram do servidor
function SecaoGeral({ config, listas, projetos }) {
  const [tentando, setTentando] = useState(false);
  const erro = config.erro || listas.erro;
  const tentar = async () => {
    setTentando(true);
    try { await Promise.all([config.recarregar(), listas.recarregar()]); } finally { setTentando(false); }
  };
  return (
    <>
      <Cab id="aj-t-geral" titulo="Geral" desc="Onde ficam suas coisas e como a Motor MORPH trabalha." />
      {erro ? (
        <div className="cartao aj-erro" role="alert">
          <p>Não deu para carregar os ajustes: {erro}</p>
          <button type="button" className="bt bt-pequeno" onClick={tentar} disabled={tentando}>Tentar de novo</button>
        </div>
      ) : !config.dados || !listas.dados ? (
        <p className="texto-p" role="status">Carregando os ajustes…</p>
      ) : (
        <Geral c={config.dados} listas={listas} projetos={projetos} recarregarConfig={config.recarregar} />
      )}
    </>
  );
}
