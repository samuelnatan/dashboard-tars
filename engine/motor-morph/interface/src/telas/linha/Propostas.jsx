// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { AlertTriangle, Check, Info, Sparkles, X } from "lucide-react";
import { CASCATA, ITEM } from "../projeto/comum.js";
import { tc, virgula } from "./dados.js";

function Proposta({ x, pr }) {
  const [marc, setMarc] = useState(() => new Set(pr.itens.map((_, k) => k)));
  const [indo, setIndo] = useState(false);
  const decidir = async corpo => {
    setIndo(true);
    const r = await x.pedir("proposta", corpo);
    setIndo(false);
    if (r) x.avisar(r.recusada ? "Proposta recusada: nada mudou." : `${r.aplicados} mudança(s) aplicada(s) (um passo de desfazer).`);
  };
  const virar = k => setMarc(m => { const n = new Set(m); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  return (
    <div className="propostas" role="group" aria-label="Rascunho da IA" data-fn="li_propostas_ia">
      <span className="selo"><Sparkles className="ico ico-p" />Rascunho da IA</span>
      <div className="lt-prop-txt">
        <b>{pr.vencida ? "A proposta da IA venceu" : `A IA propõe ${pr.itens.length} mudança(s)`}</b>
        {pr.vencida && <span className="texto-p">{pr.motivo || "a linha do tempo mudou depois dela; peça para a IA refazer"}</span>}
      </div>
      <motion.div className="chips" variants={CASCATA} initial="hidden" animate="show">
        {pr.itens.map((it, k) => (
          <motion.button key={k} variants={ITEM} type="button" className="chip" aria-pressed={marc.has(k)} disabled={pr.vencida} onClick={() => virar(k)}>
            <span className="caixa-mini" aria-hidden="true" />{it.texto}
          </motion.button>
        ))}
      </motion.div>
      <div className="fila-min">
        {!pr.vencida && (
          <>
            <button type="button" className="bt bt-pequeno" disabled={indo || !marc.size}
              onClick={() => decidir({ aprovar: true, itens: [...marc].sort((a, b) => a - b) })}>Aprovar os marcados</button>
            <button type="button" className="bt bt-pequeno" disabled={indo} onClick={() => decidir({ aprovar: true })}><Check className="ico ico-p" />Aprovar tudo</button>
          </>
        )}
        <button type="button" className="bt bt-fantasma bt-pequeno" disabled={indo} onClick={() => decidir({ aprovar: false })}><X className="ico ico-p" />Recusar</button>
      </div>
    </div>
  );
}

// avisos do servidor, buracos sem imagem e a proposta da IA
export default function Propostas({ x }) {
  const { e, qps, irPara } = x;
  const reduzir = useReducedMotionConfig();
  const pr = e.proposta;
  const chave = pr ? pr.itens.map(i => i.texto).join("|") + (pr.vencida ? "v" : "") : "";
  return (
    <div className="lt-avisos" aria-live="polite">
      {(e.avisos || []).map((a, i) => (
        <div key={"a" + i} className="proj-aviso"><AlertTriangle className="ico ico-p" /><p>{typeof a === "string" ? a : (a && a.texto) || ""}</p></div>
      ))}
      {(e.buracos || []).map(([a, b]) => (
        <div key={"b" + a} className="proj-aviso">
          <AlertTriangle className="ico ico-p" />
          <p>{b - a < qps / 10 ? `${b - a} quadro(s)` : virgula((b - a) / qps) + " s"} sem imagem em {tc(a, qps)}: sai preto no vídeo gravado.</p>
          <button type="button" className="bt bt-pequeno" onClick={() => irPara(a)}>ir até lá</button>
        </div>
      ))}
      {!e.documento.editavel && (
        <div className="proj-aviso"><Info className="ico ico-p" /><p>A linha do tempo edita depois da primeira montagem: os clipes listrados ainda estão sendo feitos.</p></div>
      )}
      <AnimatePresence initial={false}>
        {pr && (
          <motion.div key="pr" className="lt-dobra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: reduzir ? 0 : 0.25 }}>
            <Proposta key={chave} x={x} pr={pr} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
