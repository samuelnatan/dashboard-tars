// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Check, ChevronDown, LayoutGrid, Tv } from "lucide-react";
import Suspenso from "./Suspenso.jsx";
import { corDe } from "./acoes.js";

// o canal que as telas do Oráculo mostram; comTodos acrescenta "Todos os canais" (aoEscolher(""))
export default function SeletorCanal({ canais, canal, aoEscolher, comTodos = false }) {
  const rotulo = canal ? canal.name : comTodos ? "Todos os canais" : "Escolher o canal";
  return (
    <Suspenso largo rotuloAria={"Trocar de canal (agora: " + rotulo + ")"} classeBotao="bt or-seletor oc-seletor"
      rotulo={<>
        {canal ? <i className={"oc-ponto oc-cor-" + corDe(canal)} aria-hidden="true" /> : <Tv className="ico ico-p" aria-hidden="true" />}
        <span className="reticencias">{rotulo}</span>
        <ChevronDown className="ico ico-p or-seta" aria-hidden="true" />
      </>}>
      {comTodos && (
        <button type="button" className="or-susp-item" aria-current={!canal ? "true" : undefined} onClick={() => aoEscolher("")}>
          <LayoutGrid className="ico" aria-hidden="true" /><span>Todos os canais</span>
          {!canal && <Check className="ico" aria-hidden="true" />}
        </button>
      )}
      {comTodos && canais.length > 0 && <div className="or-susp-sep" />}
      {canais.length ? (
        <div className="oc-seletor-lista">
          {canais.map(c => {
            const ativo = canal && canal.id === c.id;
            return (
              <button key={c.id} type="button" className="or-susp-item" aria-current={ativo ? "true" : undefined} onClick={() => aoEscolher(c.id)}>
                <i className={"oc-ponto oc-cor-" + corDe(c)} aria-hidden="true" />
                <span>{c.name}</span>
                <small>{c.platform}</small>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="texto-p or-susp-nota">Nenhum canal ainda.</p>
      )}
    </Suspenso>
  );
}
