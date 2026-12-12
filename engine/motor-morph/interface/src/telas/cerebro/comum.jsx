// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { ChevronDown, Info, X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { CER, OPS_IA, nomeOp } from "./dados.js";

// entrada em cascata curta das listas; some quando a pessoa pede menos movimento
export function useEntrada() {
  const reduzir = useReducedMotionConfig();
  return i => (reduzir ? {} : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.3, delay: i * 0.04, ease: [0.2, 0.7, 0.2, 1] } });
}

export const Breve = () => <span className="selo selo-breve">em breve</span>;

export function IaIco({ k }) {
  const [, ic, cc] = CER[k] || ["", "•", "#9aa0a6"];
  return <span className="cb-ia-ico" style={{ "--cc": cc }} aria-hidden="true">{ic}</span>;
}

export const opsPara = v => (!v || OPS_IA.some(o => o[0] === v) ? OPS_IA : [...OPS_IA, [v, nomeOp(v)]]);

export function Seletor({ rotulo, aria, value, onChange, ops, vazio, disabled, selRef }) {
  return (
    <label className="cb-seletor">
      <span className="cb-rotulo-celula">{rotulo}</span>
      <span className="cb-seletor-caixa">
        <select ref={selRef} className="campo" value={value} aria-label={aria} disabled={disabled} onChange={e => onChange(e.target.value)}>
          {vazio !== undefined && <option value="">{vazio}</option>}
          {ops.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
        <ChevronDown className="ico" aria-hidden="true" />
      </span>
    </label>
  );
}

export function Chave({ ligada, aoMudar, rotulo, ...resto }) {
  return <button type="button" className="cb-chave" role="switch" aria-checked={!!ligada} aria-label={rotulo} onClick={() => aoMudar(!ligada)} {...resto} />;
}

// a explicação do topo fica fechada se a pessoa fechou (só a preferência, nada de segredo)
export function useFaixa(chave) {
  const [aberta, setAberta] = useState(() => { try { return localStorage.getItem(chave) !== "fechada"; } catch { return true; } });
  const por = v => { setAberta(v); try { localStorage.setItem(chave, v ? "aberta" : "fechada"); } catch { /* sem armazenamento: vale só agora */ } };
  return [aberta, por];
}

export function Faixa({ aberta, aoFechar, children }) {
  const reduzir = useReducedMotionConfig();
  return (
    <AnimatePresence initial={false}>
      {aberta && (
        <motion.div className="cb-faixa-caixa" initial={reduzir ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
          exit={reduzir ? { opacity: 0 } : { height: 0, opacity: 0 }} transition={{ duration: 0.25 }}>
          <div className="cb-faixa" role="note">
            <Info className="ico" aria-hidden="true" />
            <p>{children}</p>
            <button type="button" className="bt bt-pequeno bt-fantasma bt-icone" onClick={aoFechar} aria-label="Fechar esta explicação" title="Fechar esta explicação"><X className="ico ico-p" /></button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const ABAS = [["/cerebro", "Qual IA de texto"], ["/inteligencia", "Quem faz cada função"], ["/conexoes/cerebros", "Contas e chaves"]];
export function AbasCerebro({ atual }) {
  return (
    <nav className="abas aba-desliza" aria-label="Seções da IA de texto">
      {ABAS.map(([c, t]) => (
        <a key={c} href={hrefDe(c)} className={"aba" + (c === atual ? " ativo" : "")} aria-current={c === atual ? "page" : undefined}>
          {c === atual && <motion.span layoutId="cb-aba-risco" className="aba-risco" />}{t}
        </a>
      ))}
      <a href={hrefDe("/aprendeu")} className="aba">O que a Motor MORPH aprendeu</a>
    </nav>
  );
}

export function ErroCarga({ erro, aoTentar }) {
  return (
    <div className="cb-aviso cb-coral" role="alert">
      <p className="cb-aviso-texto"><strong>Não deu para carregar a IA de texto</strong>{erro}</p>
      <button type="button" className="bt bt-pequeno" onClick={aoTentar}>Tentar de novo</button>
    </div>
  );
}

export const Carregando = () => <p className="texto-p" role="status">Carregando…</p>;
