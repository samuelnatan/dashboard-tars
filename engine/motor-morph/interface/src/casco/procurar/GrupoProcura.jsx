// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion, useReducedMotionConfig } from "motion/react";
import { hrefDe } from "../../rota.js";

// um grupo de resultados do Procurar (Blocos, Telas, Projetos...): cada item é um link para a tela
export default function GrupoProcura({ titulo, itens, aoAbrir }) {
  const calmo = useReducedMotionConfig();
  if (!itens.length) return null;
  return (
    <section className="pq-grupo" aria-label={titulo}>
      <h3 className="pq-tit">{titulo}</h3>
      <ul>
        {itens.map((x, i) => (
          <motion.li key={x.caminho + "|" + i} initial={calmo ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: Math.min(i, 10) * 0.04 }}>
            <a className="linha pq-item" href={hrefDe(x.caminho)} onClick={aoAbrir}>
              <span className="linha-texto"><span className="linha-titulo">{x.nome}</span></span>
              {x.sub && <span className="texto-p">{x.sub}</span>}
            </a>
          </motion.li>
        ))}
      </ul>
    </section>
  );
}
