// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Clock, SlidersHorizontal } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { Breve, Recolhivel } from "./comuns.jsx";
import { motorVoz } from "./dados.js";

export function Regras({ vozlab }) {
  const motor = motorVoz(vozlab);
  return (
    <Recolhivel data-fn="fi_regras" aria-label="Regras da placa" icone={<SlidersHorizontal className="ico" />} titulo="Regras da placa"
      resumo={`Motor de voz na placa: ${motor} · uma tarefa pesada por vez · processador só organiza`}>
      <div className="fl-grade">
        <div className="fl-bloco">
          <span className="rotulo">Motor de voz na placa?</span>
          <span className="fl-bloco-titulo" role="status">{motor}</span>
          <div className="segmentos" aria-label="Motor de voz na placa">
            <button type="button" disabled aria-disabled="true">Fica carregado</button>
            <button type="button" disabled aria-disabled="true">Sai depois de narrar</button>
          </div>
          <div className="fl-bloco-pe">
            <Breve />
            <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" title="Carregar o motor de voz por aqui ainda não existe">Carregar agora</button>
          </div>
        </div>
        <div className="fl-bloco">
          <span className="rotulo">Placa de vídeo</span>
          <label className="fl-chave" title="Regra fixa: trava compartilhada da placa">
            <input type="checkbox" role="switch" checked readOnly disabled /><span>Uma tarefa pesada por vez</span>
          </label>
          <span className="texto-p">Regra fixa: voz, cenas e montagem esperam a vez umas das outras.</span>
        </div>
        <div className="fl-bloco">
          <span className="rotulo">Antes de usar</span>
          <label className="fl-chave" title="Pedir o seu OK antes de cada tarefa na placa ainda não existe">
            <input type="checkbox" role="switch" checked={false} readOnly disabled /><span>Pedir o meu OK antes da placa</span>
          </label>
          <span className="fila"><Breve /><span className="texto-p">O pedido vai aparecer em Esperando você.</span></span>
        </div>
        <div className="fl-bloco">
          <span className="rotulo">Processador</span>
          <span className="fl-bloco-titulo">só organização</span>
          <span className="texto-p">Se algo pesado precisar do processador, a Motor MORPH para e pergunta antes.</span>
        </div>
      </div>
      <div className="fl-recolhivel-pe">
        <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/ajustes")}><SlidersHorizontal className="ico ico-p" />Mudar em Ajustes</a>
      </div>
    </Recolhivel>
  );
}

export function Historico() {
  return (
    <section className="cartao compacto em-breve fl-historico" aria-label="Histórico (em breve)" aria-disabled="true" data-fn="fi_historico">
      <span className="fl-pend-ico"><Clock className="ico" /></span>
      <div className="fl-min">
        <div className="fl-cab-titulo"><h2 className="titulo-secao">Histórico</h2><Breve /></div>
        <p className="texto-p">O histórico das tarefas da placa ainda não é guardado. O da geração no navegador está na <a href={hrefDe("/fila/historico")}>aba Histórico</a>.</p>
      </div>
    </section>
  );
}
