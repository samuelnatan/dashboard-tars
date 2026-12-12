// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { Plus, Sparkles, Video } from "lucide-react";
import ListaConteudos from "./ListaConteudos.jsx";
import Pilulas from "./Pilulas.jsx";
import { entrada } from "./comum.js";
import { FILTROS, conteudosDe, contar, passaFiltro } from "./acoes.js";

// os conteúdos do canal escolhido, ou de todos os canais (com o nome do canal em cada um)
export default function Conteudos({ oraculo, aoNovo, aoEditar }) {
  const reduzir = useReducedMotionConfig();
  const [filtro, setFiltro] = useState("");
  const canal = oraculo.canal;
  const todos = conteudosDe(canal ? [canal] : oraculo.canais);
  const itens = todos.filter(passaFiltro(filtro));
  return (
    <motion.section className="cartao" aria-label="Conteúdos" data-fn="oraculo_conteudos" {...entrada(reduzir, 1, true)}>
      <div className="cartao-cab or-plan-cab">
        <div>
          <h2 className="titulo-secao">{canal ? "Conteúdos de " + canal.name : "Conteúdos de todos os canais"}</h2>
          <p className="texto-p">Ideias, conteúdos em produção e publicações · {contar(todos.length, "conteúdo", "conteúdos")}</p>
          <span className="texto-p or-feita-por">
            <Sparkles className="ico ico-p" aria-hidden="true" />Preenchida pelo MOTOR MORPH a cada etapa e na entrega
            <span className="selo selo-breve">em breve</span>
          </span>
        </div>
        <button type="button" className="bt bt-principal bt-pequeno" onClick={aoNovo}>
          <Plus className="ico ico-p" aria-hidden="true" />Novo conteúdo
        </button>
      </div>

      <div className="or-filtros">
        <Pilulas data-fn="oraculo_conteudos" opcoes={FILTROS} valor={filtro} aoMudar={setFiltro} rotulo="Filtrar conteúdos por status" />
      </div>

      {itens.length ? (
        <ListaConteudos oraculo={oraculo} itens={itens} mostrarCanal={!canal} aoEditar={aoEditar} />
      ) : (
        <div className="vazio or-vazio">
          <span className="vazio-ico" aria-hidden="true"><Video className="ico" /></span>
          <h3>{filtro ? "Nenhum conteúdo com esse filtro" : canal ? "Nenhum conteúdo neste canal" : "Nenhum conteúdo ainda"}</h3>
          <p>{filtro ? "Escolha outro status para ver mais conteúdos." : "Adicione uma ideia ou um conteúdo em produção."}</p>
          {!filtro && (
            <button type="button" className="bt bt-pequeno" onClick={aoNovo}><Plus className="ico ico-p" aria-hidden="true" />Criar conteúdo</button>
          )}
        </div>
      )}
    </motion.section>
  );
}
