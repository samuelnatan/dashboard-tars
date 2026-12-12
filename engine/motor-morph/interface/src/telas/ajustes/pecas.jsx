// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";

const FACIL = [0.2, 0.7, 0.2, 1];

export function Breve() {
  return <span className="selo selo-breve">em breve</span>;
}

// entrada em cascata curta (0,04 s entre itens); cartão sobe um pouco com o mouse
export function Entra({ i = 0, as = "div", children, ...resto }) {
  const reduzir = useReducedMotionConfig();
  const C = motion[as];
  const sobe = !reduzir && typeof resto.className === "string" && resto.className.split(" ").includes("cartao");
  return (
    <C initial={reduzir ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: reduzir ? 0 : i * 0.04, ease: FACIL }}
      whileHover={sobe ? { y: -2 } : undefined} {...resto}>
      {children}
    </C>
  );
}

export function Cab({ id, titulo, desc, selo, children }) {
  return (
    <div className="aj-cab">
      <div>
        <h2 className="titulo-secao" id={id}>{titulo}{selo}</h2>
        {desc && <p>{desc}</p>}
      </div>
      {children && <div className="fila">{children}</div>}
    </div>
  );
}

// linha de opção do protótipo: ícone, título (rótulo do campo quando há "para"), explicação e controles
export function Opcao({ ico: Ico, titulo, desc, para, breve, nota, children, className = "", ...resto }) {
  const Titulo = para ? "label" : "div";
  return (
    <div className={"aj-opcao " + className + (breve ? " em-breve" : "")} aria-disabled={breve ? "true" : undefined} {...resto}>
      {Ico && <span className="aj-opcao-ico" aria-hidden="true"><Ico className="ico" /></span>}
      <div className="aj-opcao-texto">
        <Titulo className="aj-opcao-titulo" htmlFor={para}>{titulo}{breve && <Breve />}</Titulo>
        {desc && <div className="aj-opcao-desc">{desc}</div>}
        {nota}
      </div>
      {children && <div className="aj-opcao-ctrl">{children}</div>}
    </div>
  );
}

export function Chave(props) {
  return <input type="checkbox" role="switch" className="aj-chave" {...props} />;
}

// botão do protótipo que o servidor ainda não faz: aparece desligado, com o selo
export function BreveBt({ children }) {
  return (
    <span className="fila em-breve" aria-disabled="true">
      <button type="button" className="bt bt-pequeno" disabled>{children}</button>
      <Breve />
    </span>
  );
}

// link para o lugar que já faz a ação, enquanto ela não mora aqui
export function Ponte({ ico, titulo, desc, href, rotulo, ...resto }) {
  return (
    <Opcao ico={ico} titulo={titulo} desc={desc}>
      <a className="bt bt-pequeno bt-fantasma" href={href} {...resto}>{rotulo}</a>
    </Opcao>
  );
}

// confirmação em dois toques, sem janela do navegador
export function DoisToques({ rotulo, sim, aoConfirmar, mini, children }) {
  const [pede, setPede] = useState(false);
  const [rodando, setRodando] = useState(false);
  const cls = mini ? "aj-mini-bt" : "bt bt-pequeno bt-fantasma";
  if (!pede) {
    return <button type="button" className={cls} aria-label={rotulo} title={rotulo} onClick={() => setPede(true)}>{children || rotulo}</button>;
  }
  const confirmar = async () => {
    setRodando(true);
    try { await aoConfirmar(); } finally { setRodando(false); setPede(false); }
  };
  return (
    <span className="aj-dois" role="group" aria-label={rotulo}>
      <button type="button" autoFocus className={mini ? "aj-mini-bt aj-mini-perigo" : "bt bt-pequeno aj-perigo"} disabled={rodando} onClick={confirmar}>{sim}</button>
      <button type="button" className={cls} disabled={rodando} onClick={() => setPede(false)}>Não</button>
    </span>
  );
}
