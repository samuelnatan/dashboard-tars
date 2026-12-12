// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { Cpu, Film, Info, Play, ZoomIn } from "lucide-react";

const PENDENTE = <span className="mp-pendente">ainda não disponível</span>;

// lado direito da produção do Turbo: tudo aqui depende do Turbo existir no servidor, por isso fica desligado
export default function TurboLado() {
  return (
    <div className="pilha">
      <section className="cartao compacto tb-previa" aria-label="Prévia">
        <div className="cartao-cab">
          <span className="rotulo">Prévia</span>
          <span className="selo selo-breve">em breve</span>
        </div>
        <div className="mini-169 tom-noite">
          <span className="mini-rotulo">Prévia ainda não disponível</span>
        </div>
        <div className="tb-previa-controles">
          <button type="button" className="bt bt-icone bt-pequeno" disabled aria-disabled="true" aria-label="Tocar ou pausar (em breve)" title="Tocar ou pausar" data-fn="turbo_producao"><Play className="ico ico-p" /></button>
          <button type="button" className="bt bt-icone bt-pequeno" disabled aria-disabled="true" aria-label="Aproximar (em breve)" title="Aproximar" data-fn="turbo_producao"><ZoomIn className="ico ico-p" /></button>
          <span className="selo selo-breve">em breve</span>
          <button type="button" className="bt bt-pequeno bt-fantasma" disabled aria-disabled="true" title="Abrir a linha do tempo da produção" data-fn="turbo_producao">
            <Film className="ico ico-p" />Linha do tempo
          </button>
        </div>
        <div className="tb-previa-meta"><span>Vídeo inteiro</span>{PENDENTE}</div>
        <span className="progresso"><span style={{ "--p": "0%" }} /></span>
      </section>

      <section className="cartao compacto" aria-label="Uso desta produção">
        <div className="cartao-cab">
          <span className="rotulo">Uso desta produção</span>
          <Info className="ico ico-p texto-2" />
        </div>
        <dl className="tb-uso">
          <div className="tb-uso-item"><dt>IA de texto</dt><dd>{PENDENTE}</dd></div>
          <div className="tb-uso-item"><dt>Pesquisa</dt><dd>{PENDENTE}</dd></div>
          <div className="tb-uso-item"><dt>Narração</dt><dd>{PENDENTE}</dd></div>
          <div className="tb-uso-item"><dt>Cenas montadas</dt><dd>{PENDENTE}</dd></div>
          <div className="tb-uso-item"><dt>Placa de vídeo</dt><dd>{PENDENTE}</dd></div>
        </dl>
        <div className="tb-uso-creditos">
          <div className="tb-previa-meta"><span>Créditos Turbo</span>{PENDENTE}</div>
          <span className="progresso destaque"><span style={{ "--p": "0%" }} /></span>
        </div>
        <div className="fila tb-uso-links">
          <button type="button" className="bt bt-pequeno bt-fantasma" disabled aria-disabled="true" data-fn="turbo_producao">Estimar créditos e tokens<span className="selo selo-breve">em breve</span></button>
          <button type="button" className="bt bt-pequeno bt-fantasma" disabled aria-disabled="true" data-fn="turbo_producao">Registrar uma medição<span className="selo selo-breve">em breve</span></button>
        </div>
      </section>

      <section className="cartao compacto" aria-label="Como ela segue">
        <div className="cartao-cab">
          <span className="rotulo">Como ela segue</span>
          <span className="selo selo-breve">em breve</span>
        </div>
        <div className="tb-ajustes">
          <div className="tb-ajuste">
            <div className="tb-ajuste-topo"><span>Esforço</span>{PENDENTE}</div>
          </div>
          <div className="tb-ajuste">
            <div className="tb-ajuste-topo"><span>Rodadas de autoconferência</span>{PENDENTE}</div>
            <p className="texto-p">Relê o roteiro e as cenas antes de seguir.</p>
          </div>
          <div className="tb-ajuste">
            <div className="tb-ajuste-topo"><span>Produção</span></div>
            <div className="segmentos tb-seg-mini" role="radiogroup" aria-label="Produção" aria-disabled="true">
              <button type="button" role="radio" aria-checked="false" disabled aria-disabled="true" data-fn="turbo_producao">100% automático</button>
              <button type="button" role="radio" aria-checked="false" disabled aria-disabled="true" data-fn="turbo_producao">Passo a passo</button>
            </div>
          </div>
          <div className="tb-ajuste">
            <div className="tb-ajuste-topo">
              <span>Depois da revisão</span>
              <button type="button" className="texto-p tb-link" disabled aria-disabled="true" data-fn="turbo_producao">mudar o modo</button>
            </div>
          </div>
          <label className="tb-ajuste">
            <span className="tb-ajuste-topo">
              <span>Avisar quando terminar</span>
              <span className="tb-chave"><input type="checkbox" disabled aria-disabled="true" data-fn="turbo_producao" /><span /></span>
            </span>
            <span className="texto-p">Aviso do computador: pronto, falhou ou parou.</span>
          </label>
        </div>
      </section>

      <section className="cartao compacto" aria-label="Placa de vídeo">
        <div className="cartao-cab">
          <span className="rotulo">Placa de vídeo</span>
          <span className="selo selo-breve">em breve</span>
        </div>
        <p className="tb-placa-nome">{PENDENTE}</p>
        <dl className="tb-uso">
          <div className="tb-uso-item"><dt>Na placa agora</dt><dd>{PENDENTE}</dd></div>
          <div className="tb-uso-item"><dt>Motor de voz do MOTOR MORPH</dt><dd>{PENDENTE}</dd></div>
          <div className="tb-uso-item"><dt>Fila e pendências</dt><dd>{PENDENTE}</dd></div>
        </dl>
        <button type="button" className="bt bt-pequeno tb-bt-inteiro" disabled aria-disabled="true" data-fn="turbo_producao">
          <Cpu className="ico ico-p" />Liberar a placa (descarregar a voz)<span className="selo selo-breve">em breve</span>
        </button>
        <p className="texto-p tb-placa-nota">Libera a memória da placa quando não estiver narrando.</p>
      </section>
    </div>
  );
}
