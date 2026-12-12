// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { AppWindow, Archive, Bell, Brain, CircleCheck, Clapperboard, Download, Folder, Globe, Inbox, Layers, MessageSquare, Music, Sparkles, Trash2 } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { autoNovo } from "../projeto/comum.js";
import { avisarLigado, escolherPasta, gravarMovimento, lerMovimento, salvarConfig, trocarAvisar } from "./dados.js";
import { BreveBt, Chave, Entra, Opcao } from "./pecas.jsx";
import Predefinicoes from "./Predefinicoes.jsx";

const MODELOS = [["fable", "Claude Fable"], ["sonnet", "Claude Sonnet"], ["opus", "Claude Opus"], ["haiku", "Claude Haiku"]];
const MOVIMENTO = [["sistema", "Como o Windows"], ["sempre", "Sempre"], ["nunca", "Nunca"]];

export default function Geral({ c, listas, projetos, recarregarConfig }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const [dl, setDl] = useState(c.pasta_downloads || "");
  const [mu, setMu] = useState(c.pasta_musicas || "");
  const [modelo, setModelo] = useState(c.modelo_llm || "sonnet");
  const [avisarOn, setAvisarOn] = useState(avisarLigado);
  const [mov, setMov] = useState(lerMovimento);
  const [ocupado, setOcupado] = useState("");
  const auto = autoNovo();

  async function fazer(qual, fn) {
    setOcupado(qual);
    try { await fn(); } catch (e) { avisar(e.message || String(e), "erro"); } finally { setOcupado(""); }
  }
  // a janela de pasta é do Windows (a página não acessa o disco)
  const escolher = poe => fazer("escolher", async () => { const r = await escolherPasta(); if (r && r.pasta) poe(r.pasta); });
  const salvarPastas = () => fazer("pastas", async () => {
    await salvarConfig({ pasta_downloads: dl.trim(), pasta_musicas: mu.trim() });
    avisar("Pastas salvas.");
    recarregarConfig();
  });
  const trocarModelo = v => {
    const antes = modelo;
    setModelo(v);
    fazer("modelo", async () => {
      try { await salvarConfig({ modelo_llm: v }); } catch (e) { setModelo(antes); throw e; }
      avisar("Salvo.");
      recarregarConfig();
    });
  };
  const trocarAviso = () => fazer("avisar", async () => setAvisarOn(await trocarAvisar(avisarOn)));
  const trocarMov = k => {
    if (k === mov) return;
    try { gravarMovimento(k); setMov(k); } catch (e) { avisar(e.message, "erro"); }
  };

  return (
    <>
      <Entra i={0} className="cartao">
        <span className="rotulo">Pastas</span>
        <Opcao ico={Folder} titulo="Pasta dos projetos" desc="Todo vídeo novo é guardado aqui: projetos, na pasta do MOTOR MORPH. Espaço livre: ainda não disponível.">
          <BreveBt>Trocar</BreveBt>
        </Opcao>
        <Opcao ico={Download} titulo="Downloads vigiada" para="aj-pasta-dl" desc="Imagens do ChatGPT e do Flow: o que chega do navegador cai aqui, e a Motor MORPH pega sozinha.">
          <span className="aj-pasta">
            <Folder className="ico" aria-hidden="true" />
            <input id="aj-pasta-dl" className="campo" value={dl} onChange={e => setDl(e.target.value)} placeholder={c.pasta_downloads_efetiva || ""} spellCheck={false} data-fn="aj_pastas" />
          </span>
          <button type="button" className="bt bt-pequeno" onClick={() => escolher(setDl)} disabled={!!ocupado} data-fn="aj_escolher_pasta_sem_projeto">Escolher…</button>
        </Opcao>
        <Opcao ico={Music} titulo="Suas músicas" para="aj-pasta-mu" desc="Músicas licenciadas por você, para o fundo dos vídeos.">
          <span className="aj-pasta">
            <Folder className="ico" aria-hidden="true" />
            <input id="aj-pasta-mu" className="campo" value={mu} onChange={e => setMu(e.target.value)} placeholder="ex.: D:\Musicas\Trilhas" spellCheck={false} data-fn="aj_pastas" />
          </span>
          <button type="button" className="bt bt-pequeno" onClick={() => escolher(setMu)} disabled={!!ocupado} data-fn="aj_escolher_pasta_sem_projeto">Escolher…</button>
        </Opcao>
        <Opcao ico={Layers} titulo="Pasta dos estilos de motion" desc="Onde ficam os estilos da Biblioteca de motion.">
          <BreveBt>Trocar</BreveBt>
        </Opcao>
        <div className="aj-cartao-pe">
          <span className="texto-p">As pastas só mudam quando você salvar.</span>
          <button type="button" className="bt bt-pequeno bt-principal" onClick={salvarPastas} disabled={ocupado === "pastas"} data-fn="aj_pastas">
            <CircleCheck className="ico ico-p" aria-hidden="true" />Salvar as pastas
          </button>
        </div>
      </Entra>

      <Entra i={1} className="cartao">
        <span className="rotulo">Básico</span>
        <Opcao ico={Globe} titulo="Idioma" para="aj-idioma" desc="Idioma que já vem escolhido nos vídeos novos." breve>
          <select id="aj-idioma" className="campo aj-w-200" disabled><option>Português (Brasil)</option></select>
        </Opcao>
        <Opcao ico={Sparkles} titulo="Animações da interface" desc="Como o Windows: segue o ajuste de animações do Windows. Sempre: anima mesmo com as do Windows desligadas. Nunca: tudo parado. A página recarrega ao trocar.">
          <div className="segmentos seg-pilula" role="radiogroup" aria-label="Animações da interface" data-fn="interface_animacoes">
            {MOVIMENTO.map(([k, n]) => (
              <button key={k} type="button" role="radio" aria-checked={mov === k} className={mov === k ? "ativo" : ""} onClick={() => trocarMov(k)}>
                {mov === k && <motion.span layoutId="aj-mov-pilula" className="pilula" transition={reduzir ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 36 }} />}
                <span className="seg-texto">{n}</span>
              </button>
            ))}
          </div>
        </Opcao>
      </Entra>

      <Entra i={2} className="cartao">
        <span className="rotulo">Conversa</span>
        <Opcao ico={MessageSquare} titulo="IA de texto agora" desc="Quem responde na conversa e dirige a produção. Quem está agora e a troca ficam na tela IA de texto.">
          <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/inteligencia")} data-fn="aj_conversa">Ver e trocar a IA de texto</a>
        </Opcao>
        <Opcao ico={Brain} titulo="Modelo padrão do Claude" para="aj-modelo">
          <select id="aj-modelo" className="campo aj-w-200" value={modelo} onChange={e => trocarModelo(e.target.value)} disabled={ocupado === "modelo"} data-fn="aj_conversa">
            {MODELOS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </Opcao>
      </Entra>

      <Entra i={3} className="cartao">
        <span className="rotulo">Jeito de trabalhar</span>
        <Opcao ico={Bell} titulo="Avisar quando terminar" para="aj-avisar" desc="Aviso do Windows (pelo navegador) quando uma produção fica pronta, falha ou para. Vale com o MOTOR MORPH aberto.">
          <Chave id="aj-avisar" checked={avisarOn} onChange={trocarAviso} disabled={ocupado === "avisar"} data-fn="aviso_windows" />
        </Opcao>
        <Opcao ico={CircleCheck} titulo="Aprovar automaticamente" desc="Jeito de produzir dos vídeos novos. É a mesma escolha do Novo vídeo e do Procurar (Ctrl K)." breve>
          <div className="segmentos" role="radiogroup" aria-label="Jeito de produzir">
            <button type="button" role="radio" aria-checked={auto} className={auto ? "ativo" : ""} disabled>100% automático</button>
            <button type="button" role="radio" aria-checked={!auto} className={!auto ? "ativo" : ""} disabled>Passo a passo</button>
          </div>
        </Opcao>
        <Opcao ico={Clapperboard} titulo="Como seguir após a revisão" para="aj-seguir" desc="O que a Motor MORPH faz depois de conferir o vídeo. Dá para mudar o modo em cada projeto." breve>
          <select id="aj-seguir" className="campo aj-w-240" disabled><option>Parar para eu conferir</option></select>
        </Opcao>
        <Opcao ico={AppWindow} titulo="Abrir em janela própria" para="aj-janela" desc="A Motor MORPH abre numa janela só dela, fora do navegador." breve>
          <Chave id="aj-janela" disabled />
        </Opcao>
        <Opcao ico={Inbox} titulo="Ficar na bandeja do Windows" para="aj-bandeja" desc="Fechar a janela só esconde. No ícone: Abrir o MOTOR MORPH ou Sair, que fecha de verdade." breve data-fn="si_launcher_bandeja">
          <Chave id="aj-bandeja" disabled />
        </Opcao>
      </Entra>

      <Predefinicoes i={4} listas={listas} projetos={projetos} />

      <Entra i={5} className="cartao">
        <span className="rotulo">Lixeira</span>
        <Opcao ico={Trash2} titulo="Excluir vídeo (vai para a Lixeira)" desc="Vai para a Lixeira do Windows tudo o que o projeto produziu. Para confirmar, você escreve “deletar”. Fica na tela Projetos.">
          <a className="bt bt-pequeno aj-perigo" href={hrefDe("/projetos")} data-fn="aj_projetos">Escolher o vídeo em Projetos</a>
        </Opcao>
        <Opcao ico={Archive} titulo="Abrir a Lixeira do Windows" desc="Abrir a Lixeira do Windows por aqui entra numa atualização." breve />
      </Entra>
    </>
  );
}
