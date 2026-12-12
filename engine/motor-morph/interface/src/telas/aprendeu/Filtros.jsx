// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { Search } from "lucide-react";
import { ETAPAS, iconeEtapa } from "./dados.js";

const MOLA = { type: "spring", stiffness: 420, damping: 36 };
const ALCANCES = [["todas", "Qualquer alcance"], ["todos", "Todos os vídeos"], ["proprio", "Só um canal ou estilo"]];

export default function Filtros({ etapa, setEtapa, alcance, setAlcance, busca, setBusca, contas, mov }) {
  const pilula = mov ? MOLA : { duration: 0 };
  return (
    <>
      <div className="ap-filtros">
        <div className="chips ap-chips-etapa" role="group" aria-label="Filtrar por etapa">
          {[["todas", "Todas"], ...ETAPAS].map(([k, n]) => {
            const at = etapa === k;
            const Ico = k === "todas" ? null : iconeEtapa(k);
            return (
              <button key={k} type="button" className={at ? "chip ativo" : "chip"} aria-pressed={at} onClick={() => setEtapa(k)}>
                {at && <motion.span layoutId="ap-pilula-etapa" className="pilula" transition={pilula} />}
                <span className="seg-texto ap-chip-texto">
                  {Ico && <Ico className="ico" aria-hidden="true" />}{n} <span className="ap-n">{contas[k] || 0}</span>
                </span>
              </button>
            );
          })}
        </div>
        <label className="ap-busca">
          <Search className="ico ico-p" aria-hidden="true" />
          <input type="search" className="campo" placeholder="Procurar regra" aria-label="Procurar regra"
            value={busca} onChange={ev => setBusca(ev.target.value)} />
        </label>
      </div>

      <div className="ap-filtros-2">
        <span className="ap-breve-grupo em-breve" aria-disabled="true" data-fn="auto_licoes_da_producao">
          <span className="segmentos ap-seg" role="group" aria-label="De onde veio (em breve)">
            <button type="button" className="ativo" disabled aria-pressed="true">Tudo</button>
            <button type="button" disabled aria-pressed="false">Lições de vídeo</button>
            <button type="button" disabled aria-pressed="false">Do chat</button>
          </span>
          <span className="selo selo-breve">em breve</span>
        </span>
        <div className="segmentos seg-pilula ap-seg" role="group" aria-label="Onde vale">
          {ALCANCES.map(([k, n]) => {
            const at = alcance === k;
            return (
              <button key={k} type="button" className={at ? "ativo" : ""} aria-pressed={at} onClick={() => setAlcance(k)}>
                {at && <motion.span layoutId="ap-pilula-alcance" className="pilula" transition={pilula} />}
                <span className="seg-texto">{n}</span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
