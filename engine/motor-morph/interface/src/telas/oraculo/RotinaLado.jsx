// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { motion } from "motion/react";
import { FileText, Repeat, SkipForward } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { entrada } from "./comum.js";
import BotaoOraculo from "./BotaoOraculo.jsx";

// coluna da direita das Rotinas: próximas execuções e histórico, ainda sem dados no servidor
export default function RotinaLado({ oraculo, reduzir }) {
  return (
    <div className="ro-lado">
      <motion.section className="cartao compacto" aria-labelledby="ro-prox" {...entrada(reduzir, 1, true)}>
        <div className="cartao-cab">
          <h2 className="titulo-secao" id="ro-prox">Próximas execuções</h2>
          <BotaoOraculo oraculo={oraculo} para="/oraculo/calendario" className="ob-link" dica="Ver a agenda do canal" data-fn="oraculo_agenda">Ver agenda</BotaoOraculo>
        </div>
        <div className="ro-lado-vazio" data-fn="turbo_rotinas">
          <p>Ainda não disponível: as próximas execuções da rotina aparecem aqui, com dia, hora e o conteúdo que entra.</p>
          <button type="button" className="bt bt-fantasma bt-pequeno" disabled aria-disabled="true">
            <SkipForward className="ico ico-p" />Pular esta<span className="selo selo-breve">em breve</span>
          </button>
        </div>
      </motion.section>

      <motion.section className="cartao compacto" aria-labelledby="ro-hist" {...entrada(reduzir, 2, true)}>
        <div className="cartao-cab">
          <h2 className="titulo-secao" id="ro-hist">Histórico</h2>
          <a className="ob-link" href={hrefDe("/oraculo")}>Ver na Produção do canal</a>
        </div>
        <div className="ro-lado-vazio" data-fn="turbo_rotinas">
          <p>Ainda não disponível: cada vídeo que a rotina fizer aparece aqui, pronto, esperando você ou parado. Quando parar, você tenta de novo ou lê o registro do que houve.</p>
          <div className="fila">
            <button type="button" className="bt bt-pequeno" disabled aria-disabled="true">
              <Repeat className="ico ico-p" />Tentar de novo<span className="selo selo-breve">em breve</span>
            </button>
            <button type="button" className="bt bt-fantasma bt-pequeno" disabled aria-disabled="true">
              <FileText className="ico ico-p" />Ver log<span className="selo selo-breve">em breve</span>
            </button>
          </div>
        </div>
      </motion.section>
    </div>
  );
}
