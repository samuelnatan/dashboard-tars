// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { Coffee, ExternalLink, Info } from "lucide-react";
import "../estilo/marlene.css";

const SITE = "https://marleneia.vercel.app";
const ENTRA = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.45, ease: [0.2, 0.7, 0.2, 1] } };

// Marlene é parceria, não é do MOTOR MORPH: esta página só explica e abre o site dela numa aba nova. O MOTOR MORPH não manda
// nada para lá nem abre o site sozinho; vai também na versão grátis, e quem quiser usar compra à parte (pedido de 01/12).
export default function Marlene() {
  return (
    <div className="marlene">
      <motion.section className="marlene-centro" aria-labelledby="marlene-titulo" {...ENTRA}>
        <div className="marlene-ico" aria-hidden="true"><Coffee className="ico" /></div>
        <span className="selo">Parceria</span>
        <h1 className="titulo-cursivo" id="marlene-titulo">Marlene</h1>
        <p className="marlene-texto">A Marlene é uma velha fofoqueira que não deixa passar nada no bairro dela e funciona à base de café e token. No nosso caso, no YouTube, ela é um buscador de nichos: mostra as últimas tendências, filtra canais para você e te traz oportunidades de entrada. A Marlene não foi feita pelo criador do MOTOR MORPH, é apenas uma parceria; os valores são à parte. Clique no botão abaixo para acessar.</p>
        <p className="marlene-texto">Este atalho vem em todas as versões do MOTOR MORPH, também na grátis. Quem quiser usar a Marlene compra à parte, por R$ 20, direto no site dela.</p>
        <a href={SITE} className="bt bt-principal marlene-bt" target="_blank" rel="noopener noreferrer" data-fn="marlene_parceira">
          Acessar<ExternalLink className="ico ico-p" />
        </a>
        <p className="texto-p fila marlene-nota"><Info className="ico ico-p" />Abre marleneia.vercel.app numa aba nova.</p>
      </motion.section>
    </div>
  );
}
