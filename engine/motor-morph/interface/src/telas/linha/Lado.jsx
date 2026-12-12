// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import Props from "./Props.jsx";
import AbaTexto from "./AbaTexto.jsx";
import AbaAcervo from "./AbaAcervo.jsx";
import AbaVersoes from "./AbaVersoes.jsx";

const ABAS = [["props", "Propriedades"], ["texto", "Texto da voz"], ["acervo", "Acervo"], ["versoes", "Versões"]];

// coluna do lado da prévia: a peça selecionada e as abas
export default function Lado({ aba, setAba, x }) {
  const reduzir = useReducedMotionConfig();
  const teclas = ev => {
    if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
    const i = ABAS.findIndex(([k]) => k === aba), n = ABAS[(i + (ev.key === "ArrowRight" ? 1 : -1) + ABAS.length) % ABAS.length][0];
    setAba(n);
    const b = document.getElementById("lt-aba-" + n);
    if (b) b.focus();
  };
  return (
    <aside className="cartao props" aria-label="Peça selecionada e abas">
      <LayoutGroup id="lt-abas">
        <div className="abas abas-lado aba-desliza" role="tablist" aria-label="Abas do lado" data-fn="li_abas" onKeyDown={teclas}>
          {ABAS.map(([k, n]) => (
            <button key={k} type="button" id={"lt-aba-" + k} role="tab" aria-selected={aba === k} aria-controls="lt-painel" tabIndex={aba === k ? 0 : -1}
              className={"aba" + (aba === k ? " ativo" : "")} onClick={() => setAba(k)}>
              {n}
              {aba === k && <motion.span layoutId="lt-aba-risco" className="aba-risco" aria-hidden="true"
                transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
            </button>
          ))}
        </div>
      </LayoutGroup>
      <div className="aba-painel" id="lt-painel" role="tabpanel" aria-labelledby={"lt-aba-" + aba}>
        {aba === "props" && <Props x={x} />}
        {aba === "texto" && <AbaTexto x={x} />}
        {aba === "acervo" && <AbaAcervo x={x} />}
        {aba === "versoes" && <AbaVersoes x={x} />}
      </div>
    </aside>
  );
}
