// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { blocosDe } from "./dadosRoteiro.js";

// trecho a trecho: o parágrafo da referência ao lado do bloco do seu roteiro
export default function RoteiroLado({ refs, blocos, aoFechar }) {
  const reduzir = useReducedMotionConfig();
  const [r, setR] = useState(0);
  const [t, setT] = useState(0);
  const deles = blocosDe(refs[r] || ""), meus = blocos.map(b => b.trim()).filter(Boolean);
  const total = Math.max(deles.length, meus.length, 1);
  const cab = String(refs[r] || "").trim().split("\n")[0].slice(0, 60);
  return (
    <Janela titulo="Ver ao lado da referência" aoFechar={aoFechar} pe={<button type="button" className="bt bt-fantasma" onClick={aoFechar}>Fechar</button>}>
      {refs.length > 1 && (
        <LayoutGroup id="rt-lado">
          <div className="segmentos rt-seg rt-espaco" role="tablist" aria-label="Referência para comparar">
            {refs.map((_, i) => (
              <button key={i} type="button" role="tab" aria-selected={i === r} className={i === r ? "ativo" : ""} onClick={() => { setR(i); setT(0); }}>
                {i === r && <motion.span layoutId="rt-lado-pilula" className="rt-pilula" aria-hidden="true"
                  transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} />}
                <span className="rt-seg-txt">Referência {i + 1}</span>
              </button>
            ))}
          </div>
        </LayoutGroup>
      )}
      <div className="janela-escolha">
        <span className="texto-p" aria-live="polite">Trecho {t + 1} de {total}</span>
        <div className="paginador">
          <button type="button" className="bt bt-pequeno" disabled={t === 0} onClick={() => setT(t - 1)}><ArrowLeft className="ico ico-p" />Anterior</button>
          <button type="button" className="bt bt-pequeno" disabled={t >= total - 1} onClick={() => setT(t + 1)}>Próximo<ArrowRight className="ico ico-p" /></button>
        </div>
      </div>
      <div className="comparar">
        <div className="versao">
          <div className="versao-cab"><strong className="reticencias">Referência {r + 1}</strong><span className="texto-p reticencias">{cab}</span></div>
          <p>{deles[t] || "A referência acaba antes deste trecho."}</p>
        </div>
        <div className="versao atual">
          <div className="versao-cab"><strong>Seu roteiro</strong><span className="selo">{t ? `bloco ${t}` : "gancho"}</span></div>
          <p>{meus[t] || "O seu roteiro acaba antes deste trecho."}</p>
        </div>
      </div>
      <p className="texto-p comparar-nota">A Motor MORPH usa o jeito das referências, nunca o texto delas.</p>
    </Janela>
  );
}
