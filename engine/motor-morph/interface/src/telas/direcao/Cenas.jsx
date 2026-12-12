// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { Check } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { CASCATA, ITEM, seg } from "../projeto/comum.js";
import { ESTADO, aprovarStoryboard } from "./dados.js";

// lista longa abre aos poucos para não pesar a tela
const PRIMEIRAS = 40;

export default function Cenas({ id, p, cs, c, aoEscolher, bloqueado, aoMudou }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const [todas, setTodas] = useState(false);
  const [aprovando, setAprovando] = useState(false);
  const ok = cs.filter(x => x.estado === "aprovada").length;
  const ap = (p.aprovacoes || {}).storyboard;
  const ver = todas || (c && cs.indexOf(c) >= PRIMEIRAS) ? cs : cs.slice(0, PRIMEIRAS);

  const aprovar = async () => {
    setAprovando(true);
    try { await aprovarStoryboard(id); avisar("Storyboard aprovado."); await aoMudou(); }
    catch (e) { avisar(e.message, "erro"); }
    finally { setAprovando(false); }
  };

  return (
    <section className="cartao compacto dv-cenas" aria-label="Cenas">
      <div className="dv-cenas-resumo">
        <div className="cartao-cab">
          <span className="rotulo">Cenas</span>
          <span className="texto-p" role="status">{ok} de {cs.length} aprovadas</span>
        </div>
        <div className="progresso ok"><span style={{ "--p": `${cs.length ? Math.round(ok / cs.length * 100) : 0}%` }} /></div>
      </div>

      <motion.div className="dv-cenas-lista" variants={CASCATA} initial={reduzir ? false : "hidden"} animate="show">
        {ver.map(x => {
          const st = ESTADO[x.estado] || ESTADO.pendente, ativo = c && x.n === c.n;
          return (
            <motion.button key={x.n} variants={ITEM} type="button" className={"dv-cena" + (ativo ? " ativo" : "")}
              aria-current={ativo ? "true" : undefined} onClick={() => aoEscolher(x.n)}>
              <span className="dv-cena-num">{x.n + 1}</span>
              <span className="dv-cena-corpo">
                <span className="dv-cena-texto">{x.fala || x.descricao || "Sem narração"}</span>
                <span className="dv-cena-meta"><span>{seg(x.ini)} · {Math.round(x.fim - x.ini)} s</span><span className={st[1]}>{st[0]}</span></span>
              </span>
            </motion.button>
          );
        })}
        {ver.length < cs.length && (
          <button type="button" className="bt bt-fantasma bt-pequeno dv-cenas-mais" onClick={() => setTodas(true)}>
            Ver as outras {cs.length - ver.length} cenas
          </button>
        )}
      </motion.div>

      <div className="dv-cenas-pe">
        <button type="button" className="bt" onClick={aprovar} disabled={bloqueado || aprovando || !cs.length} data-fn="pr_storyboard">
          <Check className="ico ico-p" />{aprovando ? "Aprovando…" : "Aprovar o storyboard"}
        </button>
        <span className="texto-p">{ap ? `Storyboard aprovado em ${ap.quando}.` : "Libera a busca dos materiais de todas as cenas."}</span>
      </div>
    </section>
  );
}
