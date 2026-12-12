// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Plus } from "lucide-react";
import Pasta from "./Pasta.jsx";

export default function Pastas({ pastas, erro, projetos, filtroPasta, aoTentar, aoFiltro, aoRenomear, aoApagar, aoSoltar, aoNova }) {
  const calmo = useReducedMotionConfig();
  const [aberto, setAberto] = useState(true);
  const conta = nome => projetos.filter(p => p.pasta === nome).length;

  let corpo;
  if (erro && !pastas) corpo = (
    <div className="pj-erro" role="alert">
      <p>Não deu para ler as pastas: {erro}</p>
      <button type="button" className="bt bt-pequeno" onClick={aoTentar}>Tentar de novo</button>
    </div>
  );
  else if (!pastas) corpo = <p className="texto-p" role="status">Lendo as pastas…</p>;
  else if (!pastas.length) corpo = (
    <div className="pj-sem-pastas">
      <p className="texto-p">Nenhuma pasta ainda. Pastas só organizam (um canal, uma série): cada vídeo continua com a própria conversa.</p>
      <button type="button" className="bt bt-pequeno" onClick={aoNova} data-fn="barra_nova_pasta"><Plus className="ico ico-p" />Nova pasta</button>
    </div>
  );
  else corpo = (
    <div className="grade-pastas" data-fn="barra_por_na_pasta">
      {pastas.map((n, i) => (
        <Pasta key={n} nome={n} n={conta(n)} i={i} ativa={filtroPasta === n} aoAbrir={() => aoFiltro(n)}
          aoRenomear={() => aoRenomear(n)} aoApagar={modo => aoApagar(n, modo)} aoSoltar={aoSoltar} />
      ))}
    </div>
  );

  return (
    <section className="bloco-pastas" aria-label="Pastas">
      <button type="button" className="bloco-pastas-cab" aria-expanded={aberto} aria-controls="pj-pastas" onClick={() => setAberto(a => !a)}>
        <span className="rotulo">Pastas{pastas ? ` · ${pastas.length}` : ""}</span>
        <span className="texto-p">Pôr numa pasta: arraste um vídeo até aqui</span>
      </button>
      <AnimatePresence initial={false}>
        {aberto && (
          <motion.div key="pastas" id="pj-pastas"
            initial={calmo ? false : { height: 0, opacity: 0, overflow: "hidden" }}
            animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
            exit={calmo ? { opacity: 0 } : { height: 0, opacity: 0, overflow: "hidden" }}
            transition={{ duration: 0.25 }}>
            {corpo}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
