// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Download, SquarePlus } from "lucide-react";
import Blocos from "./Blocos.jsx";
import Player from "./Player.jsx";
import UsarProjeto from "./UsarProjeto.jsx";
import { ABRE, fmt, useMovimento, virgula } from "./comum.js";
import { audioJob, revisaoTexto } from "./dados.js";

// job só chega aqui quando a narração está pronta; antes disso o cartão diz onde o áudio vai aparecer
export default function Ultimo({ job, sit, info, v, tocador, aoRefazer }) {
  const m = useMovimento();
  const [usar, setUsar] = useState(false);
  const [blocos, setBlocos] = useState(false);
  const s = sit || {};
  const i = info || {};
  const meta = [i.voz, i.contar && `${fmt([...(i.texto || "")].length)} caracteres`, `${fmt(s.blocos_total || 1)} bloco(s)`,
    `${virgula(s.duracao_s || 0)} s, feito em ${Math.round(s.segundos || 0)} s`].filter(Boolean).join(" · ");
  return (
    <section className="cartao ultimo" aria-label="Último áudio" data-fn="vz_baixar">
      <div className="cartao-cab">
        <div className="reticencias">
          <span className="rotulo">Último áudio</span>
          <div className="texto-p reticencias">{job ? meta : "O áudio aparece aqui quando a narração ficar pronta."}</div>
        </div>
        {job && <span className="selo selo-ok">Pronto</span>}
      </div>

      {job ? <Player url={audioJob(job)} /> : <p className="texto-p">Escreva o texto, escolha a voz e clique em Gerar a narração.</p>}
      {job && s.revisao && <p className="texto-p ultimo-revisao">Revisão do Whisper: {revisaoTexto(s.revisao)}</p>}

      <div className="player-acoes">
        {job ? (
          <a className="bt bt-pequeno" href={audioJob(job)} download="narracao.wav"><Download className="ico ico-p" />Baixar o áudio (WAV)</a>
        ) : (
          <button type="button" className="bt bt-pequeno" disabled><Download className="ico ico-p" />Baixar o áudio (WAV)</button>
        )}
        {job && <a className="bt bt-pequeno bt-fantasma" href={audioJob(job, true)} download="narracao.mp3"><Download className="ico ico-p" />MP3</a>}
        <button type="button" className="bt bt-pequeno" onClick={() => setUsar(true)} disabled={!job} data-fn="vz_usar_narracao">
          <SquarePlus className="ico ico-p" />Usar esta narração num projeto
        </button>
      </div>

      {job && (
        <div className="blocos-narracao" data-fn="vz_blocos">
          <button type="button" className="abre" aria-expanded={blocos} aria-controls="vz-blocos" onClick={() => setBlocos(!blocos)}>
            <ChevronDown className="ico ico-p gira" />
            <strong>Blocos desta narração</strong>
            {s.blocos_total ? <span className="selo">{s.blocos_total}</span> : null}
            <span className="texto-p">ouça, marque os ruins e refaça só eles</span>
          </button>
          <AnimatePresence initial={false}>
            {blocos && (
              <motion.div id="vz-blocos" className="mais-envolve" {...ABRE} transition={m.altura}>
                <Blocos job={job} tocador={tocador} aoRefazer={aoRefazer} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <AnimatePresence>{usar && <UsarProjeto job={job} v={v} aoFechar={() => setUsar(false)} />}</AnimatePresence>
    </section>
  );
}
