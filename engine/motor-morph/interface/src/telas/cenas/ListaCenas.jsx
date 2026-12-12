// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { CASCATA, ITEM, etapaOk, seg } from "../projeto/comum.js";
import { FILTROS, ST, durDe, filtrar, nCena, precisaAtencao, segTxt } from "./dados.js";
import { Miniatura } from "./pecas.jsx";

// a fileira das cenas, com o filtro (o storyboard de cenas da tela atual)
export default function ListaCenas({ id, p, cenas, vis, filtro, aoFiltro, sel, aoEscolher }) {
  const total = cenas.length ? cenas[cenas.length - 1].fim : 0;
  return (
    <section className="cartao compacto cn-lista" aria-label="Cenas">
      <div className="cn-cenas-cab">
        <div>
          <h3 className="titulo-secao">Cenas</h3>
          <span className="texto-p">{cenas.length} cenas{total ? " · " + seg(total) : ""}</span>
        </div>
        <span className="texto-p">Mídia {etapaOk(p, "midia") ? "✓" : "—"} · Render {etapaOk(p, "render_cenas") ? "✓" : "—"}</span>
      </div>

      <div className="chips cn-filtros" role="group" aria-label="Filtrar cenas">
        {FILTROS.map(([k, n]) => (
          <button key={k} type="button" className={"chip" + (filtro === k ? " ativo" : "")} aria-pressed={filtro === k} onClick={() => aoFiltro(k)}>
            {(k === "a_validar" || k === "sem_material") && <span className="ponto atraso" aria-hidden="true" />}{n} · {filtrar(cenas, k).length}
          </button>
        ))}
      </div>

      {vis.length ? (
        <motion.div key={filtro} className="cn-cenas" variants={CASCATA} initial="hidden" animate="show">
          {vis.map(c => {
            const st = ST[c.status];
            return (
              <motion.button key={c.n} variants={ITEM} type="button" className={"cn-cena" + (c.n === sel ? " ativo" : "")}
                aria-current={c.n === sel ? "true" : undefined} onClick={() => aoEscolher(c.n)} title={c.fala}>
                <Miniatura id={id} c={c}>
                  <span className="cn-num">{nCena(c.n)}</span>
                  {precisaAtencao(c) && <span className="ponto atraso cn-ponto" aria-hidden="true" />}
                  <span className="mini-duracao">{segTxt(durDe(c))}</span>
                </Miniatura>
                <span className="cn-cena-nome reticencias">{c.fala}</span>
                <span className="cn-cena-tempo">{seg(c.ini)} · {st ? st[0] : "—"}</span>
              </motion.button>
            );
          })}
        </motion.div>
      ) : (
        <div className="vazio cn-vazio">
          <h3>{cenas.length ? "Nenhuma cena neste filtro" : "Ainda não há cenas"}</h3>
          <p>{cenas.length ? "Escolha outro filtro, ou Todas, para ver as cenas." : "Planeje as cenas na Direção visual para ver o storyboard."}</p>
        </div>
      )}

      <p className="cn-legenda texto-p">
        <span><span className="ponto atraso" aria-hidden="true" />pede atenção (a validar ou sem material)</span>
        <span>Clique numa cena para ver e trocar.</span>
      </p>
    </section>
  );
}
