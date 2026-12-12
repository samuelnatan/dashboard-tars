// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useReducedMotionConfig } from "motion/react";
import { ArrowLeft, CircleHelp, RefreshCw, Search, Tv } from "lucide-react";
import Abas from "./Abas.jsx";
import { useAbrirOraculo, useFaixa } from "./comum.js";
import { PERIODOS } from "./dados_b.js";
import BotaoOraculo from "./BotaoOraculo.jsx";
import FaixaExplica from "./FaixaExplica.jsx";
import AnalisePaineis from "./AnalisePaineis.jsx";
import "../../estilo/oraculo-b.css";

// Oráculo · ⚡ Análise do YouTube: a ligação com o YouTube ainda não existe; os números ficam como pendência visível
export default function Analise() {
  const reduzir = useReducedMotionConfig();
  const oraculo = useAbrirOraculo();
  const [faixa, setFaixa] = useFaixa("motor_morph.faixa.oraculo-analise");

  return (
    <div className="ob-tela an-tela">
      <FaixaExplica aberta={faixa} aoFechar={() => setFaixa(false)}>
        <strong>O que esta tela faz:</strong> vai mostrar os números do seu canal no YouTube e o que a Motor MORPH leu neles, para você escolher o próximo vídeo. A ligação com o YouTube ainda não existe no MOTOR MORPH.
      </FaixaExplica>

      <header className="topo-tela">
        <div>
          <div className="fila">
            <span className="rotulo">Oráculo · ⚡ Análise do YouTube</span>
            <span className="selo selo-turbo">⚡ MOTOR MORPH TURBO</span>
            <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" onClick={() => setFaixa(!faixa)} aria-expanded={faixa}
              aria-label="O que esta tela faz" title="O que esta tela faz"><CircleHelp className="ico ico-p" /></button>
          </div>
          <h1 className="titulo-cursivo">Análise do canal</h1>
          <p className="subtitulo">Período e hora da última leitura: ainda não disponível.</p>
        </div>

        <div className="ob-topo-acoes" data-fn="turbo_analise_youtube">
          <div className="status-placa an-conexao" role="status">
            <span className="ponto ob-ponto-apagado" aria-hidden="true" />
            <Tv className="ico ico-p" aria-hidden="true" />
            <span><strong>Sem ligação com o YouTube</strong> · ainda não disponível</span>
          </div>
          <div className="segmentos an-periodo" role="group" aria-label="Período">
            {PERIODOS.map(p => <button key={p} type="button" disabled aria-disabled="true">{p}</button>)}
          </div>
          <button type="button" className="bt bt-icone bt-pequeno" disabled aria-disabled="true"
            aria-label="Atualizar os números (em breve)" title="Atualizar os números (em breve)"><RefreshCw className="ico ico-p" /></button>
          <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" title="Procurar projetos, blocos, ações, estilos, vozes, telas (em breve)">
            <Search className="ico ico-p" />Procurar<span className="ob-tecla">Ctrl K</span>
          </button>
          <span className="selo selo-breve">em breve</span>
        </div>
      </header>

      <div className="an-nav">
        <BotaoOraculo oraculo={oraculo} className="bt bt-fantasma bt-pequeno" dica="Carteira de canais" data-fn="oraculo_carteira">
          <ArrowLeft className="ico ico-p" />Carteira de canais
        </BotaoOraculo>
        <Abas atual="/oraculo/analise" />
      </div>

      <AnalisePaineis oraculo={oraculo} reduzir={reduzir} />
    </div>
  );
}
