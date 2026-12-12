// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion, useReducedMotionConfig } from "motion/react";
import { Zap } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { estaFora } from "../../dados.js";
import { mola } from "./comum.js";

const COMUNS = [
  { end: "/oraculo", texto: "Produção" },
  { end: "/oraculo/calendario", texto: "Calendário" },
  { end: "/oraculo/ficha", texto: "Ficha do canal" },
  { end: "/oraculo/notas", texto: "Notas e Cofre" },
];
const TURBO = [
  { end: "/oraculo/rotinas", texto: "Rotinas" },
  { end: "/oraculo/analise", texto: "Análise" },
];

// as seções do Oráculo dentro do MOTOR MORPH; cada uma é uma tela com endereço próprio
export default function Abas({ atual }) {
  const reduzir = useReducedMotionConfig();
  // versão sem o Turbo: as abas dele abrem a vitrine (App.jsx), então o selo não promete que ele chega aqui
  const selo = estaFora("turbo") ? "⚡ em breve na versão Pro" : "⚡ MOTOR MORPH TURBO";
  const aba = (x, turbo) => {
    const ativo = x.end === atual;
    return (
      <a key={x.end} href={hrefDe(x.end)} className={"aba" + (ativo ? " ativo" : "") + (turbo ? " or-aba-turbo" : "")}
        aria-current={ativo ? "page" : undefined} title={turbo ? `${x.texto} · ${selo}` : undefined}>
        {turbo && <Zap className="ico ico-p" aria-hidden="true" />}{x.texto}
        {ativo && <motion.span layoutId="or-aba-risco" className="aba-risco" transition={mola(reduzir)} />}
      </a>
    );
  };
  return (
    <nav className="abas aba-desliza or-abas" aria-label="Seções do Oráculo">
      {COMUNS.map(x => aba(x, false))}
      <span className="or-abas-sep" aria-hidden="true" />
      {TURBO.map(x => aba(x, true))}
      <span className="selo selo-turbo or-abas-selo">{selo}</span>
    </nav>
  );
}
