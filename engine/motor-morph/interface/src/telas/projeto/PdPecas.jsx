// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { ChevronDown } from "lucide-react";

// confirmação na própria tela, em dois toques: "Pausar" vira "Sim, pausar" / "Não"
export function DoisToques({ children, sim, nao = "Não", aviso, aoConfirmar, disabled, className = "bt", ...resto }) {
  const [perguntando, setPerguntando] = useState(false);
  if (!perguntando) {
    return <button type="button" className={className} disabled={disabled} onClick={() => setPerguntando(true)} {...resto}>{children}</button>;
  }
  return (
    <span className="pd-confirma" role="group" {...resto}>
      {aviso && <span className="texto-p">{aviso}</span>}
      <button type="button" className="bt bt-pequeno bt-principal" autoFocus onClick={() => { setPerguntando(false); aoConfirmar(); }}>{sim}</button>
      <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setPerguntando(false)}>{nao}</button>
    </span>
  );
}

export function Chave({ ligado, aoMudar, rotulo, disabled, ...resto }) {
  return <button type="button" className="pd-chave" role="switch" aria-checked={!!ligado} aria-label={rotulo} title={rotulo}
    disabled={disabled} onClick={aoMudar} {...resto} />;
}

// menu "Mais": fecha ao clicar fora, com Esc e ao escolher um item
export function MenuMais({ rotulo = "Mais", ariaLabel, children }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);
  const reduzir = useReducedMotionConfig();
  useEffect(() => {
    if (!aberto) return undefined;
    const fora = ev => { if (ref.current && !ref.current.contains(ev.target)) setAberto(false); };
    const tecla = ev => {
      if (ev.key !== "Escape") return;
      setAberto(false);
      const b = ref.current && ref.current.querySelector("button");
      if (b) b.focus();
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", tecla); };
  }, [aberto]);
  return (
    <div className="menu-mais pd-menu" ref={ref}>
      <button type="button" className="bt bt-fantasma" aria-haspopup="menu" aria-expanded={aberto} aria-label={ariaLabel} onClick={() => setAberto(!aberto)}>
        {rotulo}<ChevronDown className="ico ico-p pd-seta" />
      </button>
      <AnimatePresence>
        {aberto && (
          <motion.div className="menu-mais-lista" role="menu" aria-label={ariaLabel}
            initial={reduzir ? false : { opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            transition={{ duration: reduzir ? 0 : 0.18 }}
            onClick={ev => { if (ev.target.closest("button:not(:disabled), a")) setAberto(false); }}>
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function ItemMenu({ Icone, titulo, nota, breve, href, ...resto }) {
  const miolo = (
    <>
      {Icone && <Icone className="ico ico-p" />}
      <span className="pd-mais-texto"><span>{titulo}</span>{nota && <small>{nota}</small>}</span>
      {breve && <span className="selo selo-breve">em breve</span>}
    </>
  );
  if (href) return <a role="menuitem" href={href} {...resto}>{miolo}</a>;
  return <button type="button" role="menuitem" {...resto} disabled={!!breve || !!resto.disabled} aria-disabled={breve ? "true" : undefined}>{miolo}</button>;
}

export function SemProjeto({ erro, aoTentar }) {
  return (
    <div className="novo-col proj-col">
      {erro ? (
        <div className="proj-aviso erro proj-erro" role="alert">
          <p>Não deu para abrir o projeto: {erro}</p>
          <button type="button" className="bt bt-pequeno" onClick={aoTentar}>Tentar de novo</button>
        </div>
      ) : <p className="texto-p" role="status">Carregando o projeto…</p>}
    </div>
  );
}
