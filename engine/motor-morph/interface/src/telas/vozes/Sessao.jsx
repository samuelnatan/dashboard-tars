// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { Download, Pause, Play } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { useMovimento, virgula } from "./comum.js";
import { audioJob } from "./dados.js";

export default function Sessao({ sessao, tocador }) {
  const m = useMovimento();
  return (
    <section className="cartao sessao" aria-label="Nesta sessão" data-fn="vz_sessao">
      <div className="cartao-cab">
        <span className="rotulo">Nesta sessão</span>
        <span className="texto-p" role="status">{sessao.length} {sessao.length === 1 ? "áudio" : "áudios"}</span>
      </div>
      {sessao.length ? (
        <ul className="linhas">
          {sessao.map((x, i) => {
            const k = "sessao-" + x.job;
            const toca = tocador.chave === k;
            return (
              <motion.li key={x.job} className="linha" {...m.entra(i)}>
                <button type="button" className="mini-play" onClick={() => tocador.tocar(k, audioJob(x.job))} aria-label={`${toca ? "Parar" : "Ouvir"}: ${x.texto.slice(0, 34)}`}>
                  {toca ? <Pause className="ico" /> : <Play className="ico" />}
                </button>
                <div className="linha-texto">
                  <div className="linha-titulo">{x.texto.slice(0, 48)}</div>
                  <div className="linha-meta">{[x.voz, virgula(x.dur) + " s"].filter(Boolean).join(" · ")}</div>
                </div>
                <div className="linha-fim">
                  <a className="bt bt-icone bt-pequeno bt-fantasma" href={audioJob(x.job)} download="narracao.wav" aria-label="Baixar o áudio (WAV)" title="Baixar o áudio (WAV)">
                    <Download className="ico ico-p" />
                  </a>
                </div>
              </motion.li>
            );
          })}
        </ul>
      ) : <p className="texto-p">Nada gerado ainda. Escreva o texto e clique em Gerar a narração.</p>}
      <p className="texto-p sessao-nota">Todas ficam guardadas no Histórico, com os blocos para refazer.</p>
      <a href={hrefDe("/voz/historico")} className="ver-historico">Ver o histórico inteiro →</a>
    </section>
  );
}
