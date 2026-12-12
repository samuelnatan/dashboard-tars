// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { MessageCircle, Plus, Sparkles } from "lucide-react";
import { entrada } from "./comum.js";
import { METRICAS, ORDENS } from "./dados_b.js";
import BotaoOraculo from "./BotaoOraculo.jsx";

// números, gráfico, leitura e tabela no desenho do protótipo, sem número nenhum: o servidor ainda não lê o YouTube
export default function AnalisePaineis({ oraculo, reduzir }) {
  return (
    <>
      <section className="an-metricas" aria-label="Números do período" data-fn="turbo_analise_youtube">
        {METRICAS.map(({ rotulo, Ico }, i) => (
          <motion.article key={rotulo} className="cartao compacto an-metrica" {...entrada(reduzir, i, true)}>
            <div className="an-metrica-cab"><Ico className="ico ico-p" aria-hidden="true" /><span className="rotulo">{rotulo}</span></div>
            <strong className="an-num" aria-label="sem número">—</strong>
            <div className="an-var"><span className="selo selo-breve">em breve</span><span className="texto-p">ainda não disponível</span></div>
          </motion.article>
        ))}
      </section>

      <div className="grade-2">
        <motion.section className="cartao" aria-label="Visualizações por dia" {...entrada(reduzir, 4, true)}>
          <div className="cartao-cab an-cab-grafico">
            <div>
              <h2 className="titulo-secao">Visualizações por dia</h2>
              <p className="texto-p">Média diária de cada trecho do período</p>
            </div>
            <div className="an-legenda" aria-hidden="true">
              <span><i />Este período</span>
              <span><i className="an-antes" />Período anterior</span>
            </div>
          </div>
          <div className="an-grafico" role="img" aria-label="Gráfico vazio: os números ainda não estão disponíveis">
            <p className="texto-p">Ainda não disponível: o gráfico aparece quando o MOTOR MORPH ler os números do canal.</p>
          </div>
        </motion.section>

        <motion.section className="cartao an-leitura" aria-label="O que a Motor MORPH leu nos números" {...entrada(reduzir, 5, true)}>
          <div className="an-leitura-cab">
            <span className="an-leitura-ico" aria-hidden="true"><Sparkles className="ico" /></span>
            <h2 className="titulo-secao">O que a Motor MORPH leu nos números</h2>
          </div>
          <p className="texto-p">Ainda não disponível: com os números do canal, a Motor MORPH conta aqui o que segurou o público, o que perdeu gente cedo e os melhores dias para publicar.</p>
          <div className="fila an-acoes">
            <button type="button" className="bt bt-principal bt-pequeno" disabled aria-disabled="true" data-fn="turbo_analise_youtube">
              <Sparkles className="ico ico-p" />Criar vídeo com essa ideia<span className="selo selo-breve">em breve</span>
            </button>
            <BotaoOraculo oraculo={oraculo} className="bt bt-pequeno" dica="Novo conteúdo do canal" data-fn="oraculo_conteudos">
              <Plus className="ico ico-p" />Novo conteúdo
            </BotaoOraculo>
            <button type="button" className="bt bt-fantasma bt-pequeno" disabled aria-disabled="true">
              <MessageCircle className="ico ico-p" />Perguntar à Motor MORPH<span className="selo selo-breve">em breve</span>
            </button>
          </div>
        </motion.section>
      </div>

      <motion.section className="cartao" aria-label="Vídeos do período" {...entrada(reduzir, 6, true)}>
        <div className="cartao-cab">
          <h2 className="titulo-secao reticencias">Vídeos do período</h2>
          <div className="chips an-ordem" role="group" aria-label="Ordenar" data-fn="turbo_analise_youtube">
            {ORDENS.map(o => <button key={o} type="button" className="chip" disabled aria-disabled="true">{o}</button>)}
          </div>
        </div>
        <table className="tabela">
          <colgroup><col /><col style={{ width: 140 }} /><col style={{ width: 176 }} /><col style={{ width: 96 }} /></colgroup>
          <thead>
            <tr><th>Vídeo</th><th>Visualizações</th><th>Retenção</th><th title="CTR: quantas pessoas clicaram ao ver a miniatura">CTR</th></tr>
          </thead>
          <tbody>
            <tr><td colSpan={4} className="an-tabela-vazia">Ainda não disponível: os vídeos do canal no período aparecem aqui, com visualizações, retenção e cliques.</td></tr>
          </tbody>
        </table>
      </motion.section>
    </>
  );
}
