// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef } from "react";
import { ArrowLeftRight, BookOpen, ChevronDown, Star } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { nomeIdioma, useFecharFora } from "./comum.js";

// troca rápida entre as favoritas; o resto da biblioteca fica na aba Biblioteca e clonar
export default function TrocarVoz({ vozes, favs, atual, erro, aoTentar, aoEscolher }) {
  const ref = useRef(null);
  useFecharFora(ref);
  const lista = (vozes || []).filter(x => favs.includes(x.id));
  const escolher = x => { aoEscolher(x); if (ref.current) ref.current.open = false; };
  return (
    <details className="menu-suspenso" ref={ref} data-fn="vz_voz_escolhida">
      <summary className="bt bt-pequeno"><ArrowLeftRight className="ico ico-p" />Trocar a voz<ChevronDown className="ico seta" /></summary>
      <div className="menu-lista">
        <span className="rotulo">Favoritas ★</span>
        {vozes === null && <span className="texto-p menu-nota" role="status">Lendo a biblioteca…</span>}
        {erro && (
          <>
            <span className="texto-p menu-nota" role="alert">Não deu para ler a biblioteca: {erro}</span>
            <button type="button" onClick={aoTentar}>Tentar de novo</button>
          </>
        )}
        {vozes && !erro && !lista.length && <span className="texto-p menu-nota">Nenhuma favorita ainda. Marque com ☆ na biblioteca as vozes que você mais usa.</span>}
        {lista.map(x => (
          <button key={x.id} type="button" onClick={() => escolher(x)}>
            <Star className="ico" /><span className="reticencias">{x.name}{x.language ? ` · ${nomeIdioma(x.language)}` : ""}</span>
            {atual === x.id && <span className="em-uso">em uso</span>}
          </button>
        ))}
        <span className="separa" />
        <a href={hrefDe("/voz/biblioteca")}><BookOpen className="ico" />Abrir a Biblioteca de vozes</a>
      </div>
    </details>
  );
}
