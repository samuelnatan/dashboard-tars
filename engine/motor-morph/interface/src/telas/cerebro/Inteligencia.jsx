// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Brain, Check, Info, Plug, Undo2 } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { atual, confirmar, corpoSalvar, escolhasDe, gravar, nomeCer } from "./dados.js";
import { AbasCerebro, Breve, Carregando, ErroCarga, Faixa, IaIco, useFaixa } from "./comum.jsx";
import Funcoes from "./Funcoes.jsx";
import Contas from "./Contas.jsx";
import { Degraus, ModeloLocal, OutrasIAs } from "./Extras.jsx";
import "../../estilo/cerebro.css";

function BotaoGeral({ k, pr, agora }) {
  const nome = nomeCer(k), on = agora === k;
  return pr[k]
    ? <a className={"bt bt-pequeno" + (on ? " cb-geral-on" : "")} aria-current={on ? "true" : undefined} href={hrefDe("/cerebro/configurar?ia=" + k)} title={`Usar o ${nome} para tudo: testa antes de mudar (gasta um pouquinho da cota). Grátis: usa a sua assinatura, o MOTOR MORPH não cobra. O Claude fica de reserva.`}><IaIco k={k} />{nome}</a>
    : <button type="button" className="bt bt-pequeno" disabled title={`${nome} não encontrado neste PC: instale o programa e faça o login nele`}><IaIco k={k} />{nome}</button>;
}

export default function Inteligencia({ config, ir }) {
  const avisar = useAvisar();
  const c = config.dados;
  const [escolhas, setEscolhas] = useState(null);
  const [tarefa, setTarefa] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [restaurar, setRestaurar] = useState(false);
  const [faixa, setFaixa] = useFaixa("motor_morph.faixa.cerebro");
  const primeiro = useRef(null);

  const mexeu = useRef(false);  // escolha ainda não salva: a configuração recarregada (ex.: troca do modelo padrão) não passa por cima

  useEffect(() => {
    if (c && c.inteligencia && !mexeu.current) { setEscolhas(escolhasDe(c)); setTarefa(!!c.modelo_pela_tarefa); }
  }, [c]);

  if (!c) return <div className="cb-col">{config.erro ? <ErroCarga erro={config.erro} aoTentar={config.recarregar} /> : <Carregando />}</div>;
  if (!c.inteligencia) return <div className="cb-col"><ErroCarga erro="A resposta do servidor não trouxe as escolhas de inteligência." aoTentar={config.recarregar} /></div>;
  if (!escolhas) return <div className="cb-col"><Carregando /></div>;

  const ig = c.inteligencia, pr = ig.programas || {}, agora = atual(c);
  const temPadrao = !!(ig.presets && ig.presets.pre_selecionado);

  const mudar = (fid, i, v) => { mexeu.current = true; setEscolhas(e => ({ ...e, [fid]: i ? [e[fid][0], v] : [v, e[fid][1]] })); };
  // salva e testa só as funções cuja IA principal mudou; tudo certo com "continuar" volta para a abertura
  const salvar = async (corpo, continuar, qual) => {
    setOcupado(qual);
    try {
      const { dirMudou, testes } = await gravar(c, corpo);
      mexeu.current = false;
      config.recarregar();
      if (dirMudou) avisar("Diretor trocado: o selo da IA de texto já mudou.");
      const res = await confirmar(testes);
      if (!testes.length) avisar("Salvo. Nenhuma IA principal mudou, então nada foi testado.");
      if (continuar && res.every(r => r.ok)) ir("/");
    } catch (e) {
      avisar(e.message, "erro");
    } finally {
      setOcupado("");
    }
  };
  const salvarTudo = () => salvar(corpoSalvar(c, escolhas, tarefa), true, "salvar");
  const aoPreset = p => salvar({ ia_preset: p, modelo_pela_tarefa: tarefa }, false, "preset");
  const aoMeuJeito = () => { const s = primeiro.current; if (s) { s.scrollIntoView({ behavior: "smooth", block: "center" }); s.focus(); } };
  const restaurarPadrao = () => { setRestaurar(false); salvar({ ia_preset: "pre_selecionado", modelo_pela_tarefa: tarefa }, false, "restaurar"); };

  const btSalvar = (
    <button type="button" className="bt bt-principal" onClick={salvarTudo} disabled={!!ocupado} data-fn="ce_salvar">
      <Check className="ico" aria-hidden="true" />{ocupado === "salvar" ? "Salvando e testando…" : "Salvar e continuar"}
    </button>
  );

  return (
    <div className="cb-col">
      <header className="topo-tela">
        <div className="cb-titulo-bloco">
          <span className="rotulo">Ajustes · IA de texto</span>
          <h1 className="titulo-cursivo">Personalizar inteligência</h1>
          <p className="subtitulo" data-fn="ia_passa_para_reserva_em_qualquer_erro">Escolha qual IA pensa em cada parte do trabalho. Se ela falhar, a reserva assume sozinha.</p>
        </div>
        <div className="cb-topo-acoes">
          <button type="button" className="bt bt-fantasma bt-icone" aria-pressed={faixa} onClick={() => setFaixa(!faixa)} aria-label="O que esta tela faz" title="O que esta tela faz"><Info className="ico" /></button>
          <AnimatePresence mode="wait" initial={false}>
            {restaurar ? (
              <motion.span key="sim" className="cb-confirma" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <button type="button" className="bt" onClick={restaurarPadrao}>Sim, restaurar</button>
                <button type="button" className="bt bt-fantasma" onClick={() => setRestaurar(false)}>Não</button>
              </motion.span>
            ) : (
              <motion.span key="bt" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <button type="button" className="bt bt-fantasma" onClick={() => setRestaurar(true)} disabled={!temPadrao || !!ocupado}
                  title={ocupado ? "Espere: ainda estou salvando e testando." : temPadrao ? "Volta para o Automático (troca as suas escolhas)" : "Desligado: o servidor não trouxe o padrão."}>
                  <Undo2 className="ico" aria-hidden="true" />{ocupado === "restaurar" ? "Restaurando…" : "Restaurar padrão"}
                </button>
              </motion.span>
            )}
          </AnimatePresence>
          {btSalvar}
        </div>
      </header>

      <Faixa aberta={faixa} aoFechar={() => setFaixa(false)}>
        <strong>O que esta tela faz:</strong> escolhe a IA que pensa em cada parte do vídeo e a reserva de cada uma, testa os logins e grava tudo quando você salva.
      </Faixa>

      <AbasCerebro atual="/inteligencia" />

      <section className="cartao" aria-labelledby="cb-titulo-quem" data-fn="ce_escolher">
        <div className="cb-escolha">
          <span className="cb-funcao-ico"><Brain className="ico" aria-hidden="true" /></span>
          <div className="cb-escolha-texto">
            <h2 className="titulo-secao" id="cb-titulo-quem">Qual IA de texto você vai usar?</h2>
            <p className="texto-p">Uma IA para tudo (o Claude fica de reserva). IA de texto agora: <strong>{agora === "personalizar" ? "cada função com a sua IA (abaixo)" : nomeCer(agora)}</strong></p>
          </div>
          <a className="bt" href={hrefDe("/cerebro")} data-fn="ce_escolher">Escolher outro</a>
        </div>
        <div className="cb-geral" role="group" aria-label="IA de texto geral">
          <BotaoGeral k="claude" pr={pr} agora={agora} />
          <span className="cb-cel" data-fn="ce_codex"><BotaoGeral k="codex" pr={pr} agora={agora} /></span>
          <BotaoGeral k="antigravity" pr={pr} agora={agora} />
          <span className="cb-cel" data-fn="ce_opencode"><BotaoGeral k="opencode" pr={pr} agora={agora} /></span>
        </div>
        <div className="cb-breve-mini em-breve" aria-disabled="true">
          <Plug className="ico ico-p" aria-hidden="true" /><span className="reticencias">Programa de IA aberto como IA de texto</span><Breve />
        </div>
      </section>

      <Funcoes c={c} escolhas={escolhas} mudar={mudar} tarefa={tarefa} setTarefa={setTarefa} aoPreset={aoPreset} aoMeuJeito={aoMeuJeito} ocupado={ocupado} refPrimeiro={primeiro} />

      <div className="cb-grade">
        <Degraus />
        <ModeloLocal />
      </div>

      <Contas c={c} recarregar={config.recarregar} />
      <OutrasIAs />

      <div className="cb-acoes">
        {btSalvar}
        <a className="bt" href={hrefDe("/cerebro")}>Voltar</a>
      </div>
      <p className="cb-nota texto-p"><Info className="ico ico-p" aria-hidden="true" />Login e chaves ficam nos próprios programas. O MOTOR MORPH nunca pede a sua senha.</p>
    </div>
  );
}
