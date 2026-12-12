// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { LayoutGroup, motion } from "motion/react";
import { Sparkles } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { CARTOES, atual, nomeCer } from "./dados.js";
import { AbasCerebro, Breve, Carregando, ErroCarga, IaIco, useEntrada } from "./comum.jsx";
import "../../estilo/cerebro.css";

function pilula(k, pr, soApp) {
  if (!pr[k]) return k === "claude" && soApp ? ["selo-atraso", "só o do app Claude · falta o oficial", soApp] : ["selo-breve", "não encontrado neste PC"];
  return k === "antigravity" ? ["selo-atraso", "encontrado · a validar"] : ["selo-ok", "encontrado neste PC"];
}

function CartaoIa({ k, pr, soApp, on, aoEscolher, i, breve }) {
  const entrada = useEntrada();
  const [q, li] = CARTOES[k];
  const [cls, txt, dica] = pilula(k, pr, soApp);
  const selo = <span className={"selo " + cls} title={dica}>{txt}</span>;  // o do Codex mostra que ele foi achado fora da pasta padrão
  return (
    <motion.button type="button" className={"cartao compacto cb-cartao-ia" + (on ? " cb-on" : "")} aria-pressed={on} disabled={breve}
      onClick={() => aoEscolher(k)} {...entrada(i)} whileHover={breve ? undefined : { y: -3 }}>
      {on && <motion.span layoutId="cb-cartao-sel" className="cb-cartao-sel" aria-hidden="true" />}
      <IaIco k={k} />
      <b className="cb-cartao-nome">{nomeCer(k)}</b>
      <span className="texto-p">{q}</span>
      {breve ? <Breve /> : k === "codex" ? <span className="cb-cel" data-fn="codex_fora_do_lugar_padrao">{selo}</span> : selo}
      <ul className="cb-cartao-lista">{li.map(x => <li key={x}>{x}</li>)}</ul>
    </motion.button>
  );
}

export default function Cerebro({ config }) {
  const entrada = useEntrada();
  const [sel, setSel] = useState(null);
  const c = config.dados;
  if (!c) return <div className="cb-col">{config.erro ? <ErroCarga erro={config.erro} aoTentar={config.recarregar} /> : <Carregando />}</div>;
  if (!c.inteligencia) return <div className="cb-col"><ErroCarga erro="A resposta do servidor não trouxe as escolhas de inteligência." aoTentar={config.recarregar} /></div>;

  const ig = c.inteligencia, pr = ig.programas || {}, soApp = ig.claude_so_do_app;
  const escolhido = sel || atual(c);
  const pronto = ["claude", "codex", "antigravity", "opencode"].includes(escolhido);
  const nome = nomeCer(escolhido);
  const props = { pr, soApp, aoEscolher: setSel };

  return (
    <div className="cb-col">
      <header className="topo-tela">
        <div className="cb-titulo-bloco">
          <span className="rotulo">Ajustes · IA de texto</span>
          <h1 className="titulo-cursivo">Qual IA de texto você vai usar?</h1>
          <p className="subtitulo">É quem pensa, escreve o roteiro, cria o código do motion e organiza a produção. Dá para trocar depois. É grátis: usa a sua assinatura, o MOTOR MORPH não cobra.</p>
        </div>
      </header>

      <AbasCerebro atual="/cerebro" />

      <LayoutGroup id="cb-cerebros">
        <div className="cb-cerebros" role="group" aria-label="Qual IA de texto você vai usar" data-fn="ce_escolher">
          <CartaoIa k="claude" on={escolhido === "claude"} i={0} {...props} />
          <div className="cb-cel" data-fn="ce_codex"><CartaoIa k="codex" on={escolhido === "codex"} i={1} {...props} /></div>
          <CartaoIa k="antigravity" on={escolhido === "antigravity"} i={2} {...props} />
          <div className="cb-cel" data-fn="ce_opencode"><CartaoIa k="opencode" on={escolhido === "opencode"} i={3} {...props} /></div>
          <motion.a className={"cartao compacto cb-cartao-ia cb-pers" + (escolhido === "personalizar" ? " cb-on" : "")} href={hrefDe("/inteligencia")}
            data-fn="ce_do_meu_jeito" {...entrada(4)} whileHover={{ y: -3 }}>
            {escolhido === "personalizar" && <motion.span layoutId="cb-cartao-sel" className="cb-cartao-sel" aria-hidden="true" />}
            <span className="cb-ia-ico" style={{ "--cc": "var(--ambar)" }} aria-hidden="true"><Sparkles className="ico ico-p" /></span>
            <b className="cb-cartao-nome">Personalizar inteligência</b>
            <span className="texto-p">Defina o que cada IA faz.</span>
            <span className="selo">usa todas as suas cotas</span>
            <ul className="cb-cartao-lista"><li>uma IA para cada função</li><li>um diretor que confere tudo</li></ul>
          </motion.a>
        </div>
      </LayoutGroup>

      <div className="cb-acoes" data-fn="ce_escolher">
        {!pronto ? (
          <a className="bt bt-principal" href={hrefDe("/inteligencia")} data-fn="ce_do_meu_jeito">Personalizar inteligência</a>
        ) : pr[escolhido] ? (
          <a className="bt bt-principal" href={hrefDe("/cerebro/configurar?ia=" + escolhido)} data-fn="rotulos_ia_honestos">Usar o {nome} como IA de texto (grátis: usa a sua assinatura, o MOTOR MORPH não cobra)</a>
        ) : (
          <button type="button" className="bt bt-principal" disabled title={`${nome} não encontrado neste PC: instale o programa e faça o login nele`}>Usar o {nome} como IA de texto (grátis: usa a sua assinatura, o MOTOR MORPH não cobra)</button>
        )}
      </div>
      {soApp && <p className="texto-p cb-nota cb-nota-coral">{soApp}</p>}
      <p className="texto-p cb-nota">Login e chaves ficam nos próprios programas. O MOTOR MORPH nunca pede a sua senha.</p>
    </div>
  );
}
