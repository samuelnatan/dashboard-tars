// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Clock, Info, Mic, Minus, Palette, Plus, Repeat, Sparkles, Type } from "lucide-react";
import { altura, entrada } from "./comum.js";
import { AVISO_FIM, AVISOS_ROTINA, CAPRICHO, DIAS } from "./dados_b.js";

const off = { disabled: true, "aria-disabled": "true" };
const BREVE = <span className="selo selo-breve">em breve</span>;

// o cartão da rotina como o protótipo desenha; nada liga nem grava porque o servidor ainda não tem rotinas
export default function RotinaCartao({ reduzir }) {
  const [mais, setMais] = useState(false);
  return (
    <motion.section className="cartao ro-rotina" aria-labelledby="ro-titulo" data-fn="turbo_rotinas" {...entrada(reduzir, 0, true)}>
      <div className="ro-cab">
        <span className="ro-ico" aria-hidden="true"><Repeat className="ico" /></span>
        <div className="linha-texto">
          <h2 className="titulo-secao" id="ro-titulo">Rotina do canal</h2>
          <p className="texto-p">Vai rodar nos dias marcados, mesmo com você longe.</p>
        </div>
        <div className="ro-estado">
          <span>Desligada</span>
          <button type="button" className="ro-chave" role="switch" aria-checked="false" aria-labelledby="ro-titulo" {...off} data-fn="turbo_rotinas" />
          {BREVE}
        </div>
      </div>

      <p className="ro-breve" role="note"><Info className="ico ico-p" aria-hidden="true" /><span>As Rotinas ainda não existem no MOTOR MORPH. Os ajustes abaixo mostram onde cada escolha vai ficar; por enquanto nada aqui liga nem grava.</span></p>

      <div className="ro-campos">
        <div className="ro-ajuste">
          <div className="ro-ajuste-cab"><span className="ro-titulo">Dias da semana</span><span className="texto-p">nenhum dia marcado</span></div>
          <div className="chips ro-dias">
            {DIAS.map(d => <button key={d} type="button" className="chip ro-dia" aria-pressed="false" {...off}>{d}</button>)}
            <span className="ro-sep" aria-hidden="true" />
            <button type="button" className="chip" {...off}><Clock className="ico" />Hora de começar<ChevronDown className="ico" /></button>
            {BREVE}
          </div>
        </div>

        <div className="ro-ajuste ro-duplo">
          <div>
            <div className="ro-ajuste-cab"><span className="ro-titulo">Vídeos por dia de rotina</span></div>
            <div className="ro-contador">
              <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="Menos um vídeo" {...off}><Minus className="ico ico-p" /></button>
              <output>—</output>
              <button type="button" className="bt bt-fantasma bt-icone bt-pequeno" aria-label="Mais um vídeo" {...off}><Plus className="ico ico-p" /></button>
            </div>
            <p className="texto-p ro-dica">Você escolhe quantos. O limite é o seu computador.</p>
          </div>
          <div>
            <div className="ro-ajuste-cab"><span className="ro-titulo">Tamanho de cada roteiro</span></div>
            <button type="button" className="chip" {...off}><Type className="ico" />Escolher o tamanho<ChevronDown className="ico" /></button>
            <p className="texto-p ro-dica">Em caracteres com espaços, com o tempo estimado ao lado.</p>
          </div>
        </div>

        <div className="ro-ajuste">
          <div className="ro-ajuste-cab"><span className="ro-titulo">Cada vídeo começa de</span>{BREVE}</div>
          <div className="segmentos" role="group" aria-label="Origem do vídeo">
            <button type="button" {...off}>Ideias da fila do canal</button>
            <button type="button" {...off}>Tema livre</button>
          </div>
          <p className="texto-p ro-dica">Ideias da fila: pega o próximo conteúdo em aberto do canal (aba Conteúdos, no Oráculo); o atrasado entra primeiro.</p>
          <input className="campo ro-dica" type="text" aria-label="Tema livre" placeholder="Ex.: curiosidades da história do Brasil" {...off} />
          <p className="texto-p ro-dica">Tema livre: o Oráculo escolhe um assunto novo dentro desse tema a cada vez, seguindo o briefing do canal.</p>
        </div>

        <div className="ro-ajuste">
          <div className="ro-ajuste-cab"><span className="ro-titulo">Estilo e voz padrão</span><span className="texto-p">usa a memória do canal</span></div>
          <div className="ro-duplo">
            <button type="button" className="ro-seletor" {...off}>
              <span className="ro-seletor-ico" aria-hidden="true"><Palette className="ico ico-p" /></span>
              <span className="ro-seletor-texto"><small>Estilo de motion</small><strong>Ainda não disponível</strong></span>
              <ChevronDown className="ico ico-p" />
            </button>
            <button type="button" className="ro-seletor" {...off}>
              <span className="ro-seletor-ico" aria-hidden="true"><Mic className="ico ico-p" /></span>
              <span className="ro-seletor-texto"><small>Quem narra</small><strong>Ainda não disponível</strong></span>
              <ChevronDown className="ico ico-p" />
            </button>
          </div>
        </div>

        <div className="ro-ajuste">
          <div className="ro-ajuste-cab"><span className="ro-titulo">Produção</span>{BREVE}</div>
          <div className="segmentos" role="group" aria-label="Jeito de produzir">
            <button type="button" {...off}>100% automático</button>
            <button type="button" {...off}>Passo a passo</button>
          </div>
          <p className="texto-p ro-dica">100% automático só para onde você marcar em “Parar e me chamar quando”. Passo a passo para em cada bloco para você aprovar antes de seguir.</p>
        </div>

        <div className="ro-ajuste">
          <button type="button" className="ro-mais" aria-expanded={mais} aria-controls="ro-mais-corpo" onClick={() => setMais(m => !m)}>
            Mais ajustes da produção <span className="texto-p">capricho, Motor MORPH Nerd, idioma, tipo</span>
            <ChevronDown className={"ico ico-p ro-mais-seta" + (mais ? " aberta" : "")} aria-hidden="true" />
          </button>
          <AnimatePresence initial={false}>
            {mais && (
              <motion.div id="ro-mais-corpo" className="ro-mais-caixa" {...altura(reduzir)}>
                <div className="ro-mais-corpo">
                  <div>
                    <div className="ro-ajuste-cab"><span className="ro-titulo">Capricho</span><span className="texto-p">tempo por vídeo: ainda não disponível</span></div>
                    <div className="segmentos" role="group" aria-label="Capricho">
                      {CAPRICHO.map(c => <button key={c} type="button" {...off}>{c}</button>)}
                    </div>
                  </div>
                  <div className="ro-linha-chave">
                    <div>
                      <p className="ro-titulo" id="ro-nerd">Motor MORPH Nerd</p>
                      <p className="texto-p">Planejar, pesquisar e revisar o roteiro antes de seguir.</p>
                    </div>
                    <button type="button" className="ro-chave" role="switch" aria-checked="false" aria-labelledby="ro-nerd" {...off} />
                  </div>
                  <div className="ro-duplo">
                    <label className="ro-campo-rot">
                      <span className="ro-titulo">Idioma do vídeo</span>
                      <select className="campo" {...off}>
                        <option>Português (Brasil)</option>
                        <option>Inglês</option>
                        <option>Espanhol</option>
                      </select>
                    </label>
                    <div className="ro-campo-rot">
                      <span className="ro-titulo">Tipo de vídeo</span>
                      <div className="segmentos" role="group" aria-label="Tipo de vídeo">
                        <button type="button" {...off}>Notícia ou curiosidade</button>
                        <button type="button" {...off}>Animação por IA</button>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="ro-ajuste">
          <div className="ro-ajuste-cab"><span className="ro-titulo">Limite de uso por dia</span><span className="texto-p">Uso de hoje: ainda não disponível</span></div>
          <div className="ro-duplo">
            <label className="ro-campo-rot">
              <span className="texto-p">Uso da placa de vídeo, em horas por dia</span>
              <span className="ro-faixa"><input type="range" min="1" max="8" step="1" defaultValue="1" {...off} /><output>—</output></span>
            </label>
            <label className="ro-campo-rot">
              <span className="texto-p">Créditos e tokens de IA, em mil por dia</span>
              <span className="ro-faixa"><input type="range" min="50" max="500" step="50" defaultValue="50" {...off} /><output>—</output></span>
            </label>
          </div>
          <p className="texto-p ro-dica">Uma tarefa pesada por vez na placa de vídeo: se ela estiver ocupada, a rotina espera a vez. Se chegar no limite, a rotina para e segue no próximo dia marcado.</p>
          <div className="ro-estimativa">
            <button type="button" className="bt bt-pequeno" {...off}><Sparkles className="ico ico-p" />Estimar créditos e tokens{BREVE}</button>
          </div>
        </div>

        <div className="ro-ajuste">
          <div className="ro-ajuste-cab"><span className="ro-titulo">Parar e me chamar quando</span>{BREVE}</div>
          <div className="ro-avisos">
            {AVISOS_ROTINA.map((t, i) => (
              <motion.label key={t} className="ro-aviso-op" {...entrada(reduzir, i)}><input type="checkbox" {...off} /><span>{t}</span></motion.label>
            ))}
            <span className="ro-aviso-sep" aria-hidden="true" />
            <label className="ro-aviso-op"><input type="checkbox" {...off} /><span>{AVISO_FIM}</span></label>
          </div>
        </div>
      </div>

      <div className="ro-pe">
        <span className="texto-p">Nada para salvar ainda</span>
        <div className="fila">
          <button type="button" className="bt bt-fantasma" {...off}>Descartar</button>
          <button type="button" className="bt bt-principal" {...off} data-fn="turbo_rotinas"><Check className="ico" />Salvar a rotina{BREVE}</button>
        </div>
      </div>
    </motion.section>
  );
}
