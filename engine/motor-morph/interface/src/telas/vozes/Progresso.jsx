// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { Info, Pause, Play, Square } from "lucide-react";
import { ABRE, useMovimento } from "./comum.js";
import { revisaoTexto, textoSituacao } from "./dados.js";

export default function Progresso({ sit, pausado, gerando, ocupado, aoParar, aoPausar, aoContinuar }) {
  const m = useMovimento();
  const s = sit || {};
  const total = +s.blocos_total || 0;
  const prontos = +s.blocos_prontos || 0;
  const pct = total ? Math.min(100, (prontos / total) * 100) : 0;
  return (
    <motion.section className="progresso-envolve" aria-label="Progresso da narração" {...ABRE} transition={m.altura}>
      <div className="cartao progresso-cartao" data-fn="vz_progresso">
        <div className="cartao-cab">
          <div className="reticencias">
            <span className="rotulo">{gerando ? "Gerando agora · em blocos, retoma de onde parou se cair" : "Última geração"}</span>
            <div className="texto-p reticencias" role="status">{prontos}/{total || "?"} blocos · {textoSituacao(s, pausado)}</div>
          </div>
          <div className="fila">
            <span className={s.situacao === "falhou" ? "selo selo-atraso" : "selo"}>{gerando ? "gerando" : textoSituacao(s, pausado).split(":")[0]}</span>
            {gerando && (
              <button type="button" className="bt bt-pequeno" onClick={aoPausar} disabled={!!ocupado} title="Para agora e guarda os blocos prontos; Continuar segue de onde parou">
                <Pause className="ico ico-p" />Pausar
              </button>
            )}
            {!gerando && pausado && (
              <button type="button" className="bt bt-pequeno" onClick={aoContinuar} disabled={!!ocupado} title="Os blocos prontos ficam guardados: só os que faltam são gerados">
                <Play className="ico ico-p" />Continuar
              </button>
            )}
            {gerando && (
              <button type="button" className="bt bt-fantasma bt-pequeno" onClick={aoParar} disabled={!!ocupado}>
                <Square className="ico ico-p" />Parar
              </button>
            )}
          </div>
        </div>
        {total > 0 && total <= 40 ? (
          <div className="blocos-mini" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }} aria-hidden="true">
            {Array.from({ length: total }, (_, i) => <span key={i} className={i < prontos ? "pronto" : i === prontos && gerando ? "agora" : undefined} />)}
          </div>
        ) : (
          <div className="progresso" aria-hidden="true"><span style={{ "--p": pct + "%" }} /></div>
        )}
        {s.revisao && <p className="texto-p">Revisão do Whisper: {revisaoTexto(s.revisao)}</p>}
        <p className="texto-p nota-ico"><Info className="ico ico-p" />Os blocos prontos ficam guardados: só os que faltam são gerados.</p>
      </div>
    </motion.section>
  );
}
