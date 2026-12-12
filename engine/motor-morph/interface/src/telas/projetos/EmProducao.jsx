// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { X } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { DoisToques } from "../fila/comuns.jsx";
import { estadoDe, inicio } from "./dados.js";

export const PERGUNTA ="Cancelar a produção deste vídeo agora? A etapa em andamento para e pode ser retomada depois.";

// pedido de 11/12: depois de começar, só dava para parar na Fila; agora o vídeo em produção fica grande no topo, com o Cancelar
export default function EmProducao({ projetos, aoCancelar }) {
  const rodando = projetos.filter(p => p.estado === "rodando");
  if (!rodando.length) return null;
  return (
    <section className="cartao pj-producao" aria-label="Produzindo agora" data-fn="pj_cancelar_na_lista">
      <h2 className="pj-producao-cab">Produzindo agora</h2>
      <ul className="pj-producao-lista">
        {rodando.map(p => {
          const e = estadoDe(p), titulo = p.titulo || p.nome;
          return (
            <li key={p.nome} className="pj-producao-item">
              <div className="pj-producao-texto">
                <a className="pj-producao-titulo" href={hrefDe(inicio(p))} title={titulo}>{titulo}</a>
                <span className="pj-producao-etapa">{e.resto}</span>
                <span className="progresso" role="progressbar" aria-label={`Andamento de ${titulo}`} aria-valuenow={e.progresso} aria-valuemin={0} aria-valuemax={100}>
                  <span style={{ "--p": e.progresso + "%" }} />
                </span>
              </div>
              <DoisToques rotulo="Cancelar a produção" sim="Sim, cancelar" titulo={PERGUNTA} className="bt fl-bt-cancelar pj-bt-cancelar"
                icone={<X className="ico" />} aoConfirmar={() => aoCancelar(p)} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
