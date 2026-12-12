// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { hrefDe } from "../../rota.js";
import { useMovimento } from "./comum.js";

const ABAS = [["gerar", "/voz", "Gerar"], ["biblioteca", "/voz/biblioteca", "Biblioteca e clonar"], ["favoritas", "/voz/favoritas", "★ Favoritas"],
  ["ajustes", "/voz/ajustes", "Ajustes do motor"], ["historico", "/voz/historico", "Histórico"], ["guia", "/voz/guia", "Guia"]];

export default function Abas({ ativa }) {
  const m = useMovimento();
  return (
    <nav className="abas" aria-label="Vozes">
      {ABAS.map(([k, caminho, nome]) => (
        <a key={k} href={hrefDe(caminho)} className={k === ativa ? "aba ativo" : "aba"} aria-current={k === ativa ? "page" : undefined}>
          {nome}
          {k === ativa && <motion.span layoutId="vozes-aba" className="aba-traco" transition={m.pilula} aria-hidden="true" />}
        </a>
      ))}
    </nav>
  );
}
