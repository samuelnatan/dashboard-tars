// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { ArrowRight, Info } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U, configurar, useProjeto } from "../../projeto.js";
import { useAvisar } from "../../casco/avisos.jsx";
import Janela from "../../casco/Janela.jsx";
import { CASCATA, ITEM, fmt, minutos } from "./comum.js";
import { opcoesTamanho, useAcao } from "./dadosPlano.js";
import PlanoCarga from "./PlanoCarga.jsx";
import "../../estilo/projeto-plano.css";

export default function Tamanho({ params }) {
  const id = params.id;
  const proj = useProjeto(id);
  return (
    <PlanoCarga id={id} etapa="tamanho" proj={proj}>
      {p => <Miolo p={p} id={id} recarregar={proj.recarregar} />}
    </PlanoCarga>
  );
}

function Miolo({ p, id, recarregar }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const [ocupado, rodar] = useAcao(avisar);
  const [janela, setJanela] = useState(false);
  const { ops, alvo, cpm, outro, estrela } = opcoesTamanho(p);
  const mola = reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 };
  const sobe = reduzir ? undefined : { y: -2 };
  const escolher = c => rodar("tam", async () => {
    await configurar(id, { caracteres: c });
    await recarregar();
    avisar("Tamanho salvo no projeto.");
    return true;
  });

  return (
    <div className="pp-tela">
      <section className="cartao" aria-labelledby="pp-tam-tit">
        <div className="cartao-cab">
          <div>
            <span className="rotulo">3 · Tamanho do texto</span>
            <h2 id="pp-tam-tit" className="titulo-secao">Quanto tempo de vídeo?</h2>
          </div>
          {ocupado && <span className="texto-p" role="status">Salvando…</span>}
        </div>

        <LayoutGroup id="pp-tamanhos">
          <motion.div className="pp-tamanhos" role="group" aria-label="Quanto tempo de vídeo" data-fn="nv_tamanho"
            variants={CASCATA} initial="hidden" animate="show">
            {ops.map(o => {
              const on = o.c === alvo;
              return (
                <motion.button key={o.m} type="button" variants={ITEM} whileHover={sobe} className={"pp-tam" + (on ? " ativo" : "")}
                  aria-pressed={on} disabled={!!ocupado} onClick={() => { if (!on) escolher(o.c); }}>
                  {on && <motion.span layoutId="pp-tam-pilula" className="pp-tam-pilula" aria-hidden="true" transition={mola} />}
                  <b>{o.m} min</b><small>~{fmt(o.c)} caracteres</small>
                  {estrela === o.c && <span className="selo pp-selo-ambar">★ igual às referências</span>}
                </motion.button>
              );
            })}
            <motion.button type="button" variants={ITEM} whileHover={sobe} className={"pp-tam" + (outro ? " ativo" : "")} aria-pressed={outro}
              disabled={!!ocupado} onClick={() => setJanela(true)} data-fn="nv_outro_tamanho">
              {outro && <motion.span layoutId="pp-tam-pilula" className="pp-tam-pilula" aria-hidden="true" transition={mola} />}
              <b>{outro ? `~${minutos(alvo, p)} min` : "…"}</b><small>{outro ? `${fmt(alvo)} caracteres` : "outro tamanho"}</small>
            </motion.button>
          </motion.div>
        </LayoutGroup>

        <p className="pp-aviso"><Info className="ico ico-p" />
          <span>O roteiro é medido em caracteres com espaços{p.cpm ? ` (esta voz fala ~${fmt(Math.round(cpm))} por minuto)` : ""}. Os minutos são estimativa: o áudio final dá o tempo real.</span>
        </p>
      </section>

      <footer className="pp-rodape">
        <span className="texto-p">A escolha grava sozinha no projeto.</span>
        {(p.entrada || {}).animado  // vídeo 100% animado: sem as etapas Motion e Material
          ? <a className="bt bt-principal" href={hrefDe("/p/" + U(id) + "/roteiro")}>Seguir para o Roteiro<ArrowRight className="ico ico-p" /></a>
          : <a className="bt bt-principal" href={hrefDe("/p/" + U(id) + "/motion")}>Seguir para o Motion<ArrowRight className="ico ico-p" /></a>}
      </footer>

      <AnimatePresence>
        {janela && <JanelaTamanho key="tam" inicial={alvo || 10000} ocupado={ocupado} aoSalvar={escolher} aoFechar={() => setJanela(false)} />}
      </AnimatePresence>
    </div>
  );
}

function JanelaTamanho({ inicial, ocupado, aoSalvar, aoFechar }) {
  const [n, setN] = useState(String(inicial));
  const salvar = async () => { if (n && (await aoSalvar(+n))) aoFechar(); };
  return (
    <Janela titulo="Outro tamanho" aoFechar={aoFechar} pe={
      <>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Cancelar</button>
        <button type="button" className="bt bt-principal" onClick={salvar} disabled={!!ocupado || !n}>{ocupado ? "Salvando…" : "Salvar"}</button>
      </>
    }>
      <label className="pp-campo-bloco">
        <span className="rotulo">Caracteres com espaços</span>
        <input className="campo" type="number" min="300" max="400000" step="100" value={n}
          onChange={ev => setN(ev.target.value)} onKeyDown={ev => { if (ev.key === "Enter") salvar(); }} />
      </label>
      <p className="texto-p pp-nota-pe">Entre 300 e 400.000 caracteres.</p>
    </Janela>
  );
}
