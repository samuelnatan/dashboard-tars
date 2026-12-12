// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion, useReducedMotionConfig } from "motion/react";
import { Pencil } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import ApagarDuplo from "./ApagarDuplo.jsx";
import { entrada } from "./comum.js";
import { isLate, STATUSES } from "./nucleo.js";
import { apagarConteudo, corDe, dataCurta } from "./acoes.js";

// conteúdos em linhas: status, Atrasado em destaque, editar e apagar (com o segundo toque)
export default function ListaConteudos({ oraculo, itens, mostrarCanal, aoEditar }) {
  const reduzir = useReducedMotionConfig();
  const avisar = useAvisar();
  return (
    <ul className="linhas oc-lista">
      {itens.map(({ post, canal }, i) => {
        const atrasado = isLate(post);
        const meta = [mostrarCanal && canal.name, post.format, dataCurta(post.date), post.time].filter(Boolean).join(" · ");
        return (
          <motion.li key={post.id} className={"linha oc-conteudo" + (atrasado ? " oc-atrasado" : "")} {...entrada(reduzir, Math.min(i, 8))}>
            <i className={"oc-ponto oc-cor-" + corDe(canal)} aria-hidden="true" title={canal.name} />
            <div className="linha-texto">
              <span className="linha-titulo" title={post.title}>{post.title}</span>
              <span className="linha-meta">{meta}</span>
            </div>
            <div className="linha-fim">
              <span className={"oc-st oc-st-" + post.status}><i aria-hidden="true" />{STATUSES[post.status] || post.status}</span>
              {atrasado && <span className="selo selo-atraso" data-fn="oraculo_atrasado">Atrasado</span>}
              <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => aoEditar({ post, canal })}
                aria-label={"Editar o conteúdo " + post.title} title={"Editar o conteúdo " + post.title}>
                <Pencil className="ico ico-p" />
              </button>
              <ApagarDuplo data-fn="oraculo_apagar_conteudo" rotulo="Apagar" rotuloAria={"Apagar o conteúdo " + post.title}
                pergunta={`Apagar o conteúdo “${post.title}”? Isso não pode ser desfeito.`}
                aoApagar={() => apagarConteudo(oraculo, avisar, canal.id, post.id)} />
            </div>
          </motion.li>
        );
      })}
    </ul>
  );
}
