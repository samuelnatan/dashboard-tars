// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useReducedMotionConfig } from "motion/react";
import { CircleHelp, ExternalLink, Plus, Search } from "lucide-react";
import Abas from "./Abas.jsx";
import { useAbrirOraculo, useFaixa } from "./comum.js";
import BotaoOraculo from "./BotaoOraculo.jsx";
import FaixaExplica from "./FaixaExplica.jsx";
import RotinaCartao from "./RotinaCartao.jsx";
import RotinaLado from "./RotinaLado.jsx";
import "../../estilo/oraculo-b.css";

// Oráculo · ⚡ Rotinas: ainda não existe no MOTOR MORPH; a tela mostra onde cada ajuste vai ficar, tudo desligado
export default function Rotinas() {
  const reduzir = useReducedMotionConfig();
  const oraculo = useAbrirOraculo();
  const [faixa, setFaixa] = useFaixa("motor_morph.explica.oraculo-rotinas");

  return (
    <div className="ob-tela ro-tela">
      <header className="topo-tela">
        <div>
          <div className="fila">
            <span className="rotulo">Oráculo</span>
            <span className="selo selo-turbo">⚡ MOTOR MORPH TURBO</span>
          </div>
          <h1 className="titulo-cursivo">Rotinas</h1>
          <p className="subtitulo">O MOTOR MORPH produz sozinho os vídeos de cada canal, nos dias que você marcar. Você só aprova onde pedir.</p>
        </div>
        <div className="ob-topo-acoes">
          <button type="button" className="bt bt-fantasma" disabled aria-disabled="true" title="Procurar tudo (em breve)">
            <Search className="ico" />Procurar<span className="ob-tecla">Ctrl K</span><span className="selo selo-breve">em breve</span>
          </button>
          <button type="button" className="bt bt-fantasma bt-icone" onClick={() => setFaixa(!faixa)} aria-expanded={faixa}
            aria-label="O que esta tela faz" title="O que esta tela faz"><CircleHelp className="ico" /></button>
        </div>
      </header>

      <FaixaExplica aberta={faixa} aoFechar={() => setFaixa(false)}>
        <strong>O que esta tela faz:</strong> cada canal pode ter uma rotina com os passos de produção salvos. Nos dias marcados, ela pega o próximo conteúdo do canal e produz o vídeo sozinha. As Rotinas ainda não existem: esta tela já mostra onde cada ajuste vai ficar.
      </FaixaExplica>

      <div className="ob-abas"><Abas atual="/oraculo/rotinas" /></div>

      <div className="ro-canais">
        <span className="rotulo">Canal</span>
        <div className="ro-canais-vazio">
          <span className="texto-p">Os seus dados ficam no Oráculo: os canais com rotina vão aparecer aqui.</span>
          <BotaoOraculo oraculo={oraculo} className="chip" dica="A carteira de canais do Oráculo">
            <ExternalLink className="ico" />Ver os canais
          </BotaoOraculo>
          <button type="button" className="chip" disabled aria-disabled="true" data-fn="turbo_rotinas">
            <Plus className="ico" />Nova rotina<span className="selo selo-breve">em breve</span>
          </button>
        </div>
        <BotaoOraculo oraculo={oraculo} className="ob-link" dica="Carteira de canais" data-fn="oraculo_carteira">Carteira de canais</BotaoOraculo>
      </div>

      <div className="ro-grade">
        <RotinaCartao reduzir={reduzir} />
        <RotinaLado oraculo={oraculo} reduzir={reduzir} />
      </div>
    </div>
  );
}
