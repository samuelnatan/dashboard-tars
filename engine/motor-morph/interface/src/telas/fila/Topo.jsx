// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Bell, BookOpen, Info, X } from "lucide-react";
import { hrefDe } from "../../rota.js";

// uma chave por tela: cada faixa "O que esta tela faz" lembra sozinha se foi fechada
const chaveDe = titulo => "motor_morph.faixa." + String(titulo).toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const lerFechada = chave => { try { return localStorage.getItem(chave) === "fechada"; } catch { return false; } };
const FAIXA = "mostra o que usa a placa de vídeo agora, o que vem depois e o que está parado esperando você. Aqui você também importa as imagens feitas no navegador.";

export function Topo({ titulo, selo, sub, faixa = FAIXA, semSino = false }) {
  const CHAVE = chaveDe(titulo);
  const [fechada, setFechada] = useState(() => lerFechada(CHAVE));
  const menos = useReducedMotionConfig();
  const mudar = f => {
    setFechada(f);
    try { localStorage.setItem(CHAVE, f ? "fechada" : "aberta"); } catch { /* sem armazenamento no navegador: vale só nesta visita */ }
  };
  const anima = menos ? {} : { initial: { height: 0, opacity: 0 }, animate: { height: "auto", opacity: 1 }, exit: { height: 0, opacity: 0 }, transition: { duration: 0.25 } };
  return (
    <>
      <header className="topo-tela">
        <div>
          <div className="fl-titulo-linha"><h1 className="titulo-cursivo">{titulo}</h1>{selo}</div>
          <p className="subtitulo">{sub}</p>
        </div>
        <div className="fl-topo-acoes">
          {!semSino && (
            <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/ajustes")} title="Aviso do Windows quando uma produção termina ou para: liga e desliga em Ajustes">
              <Bell className="ico ico-p" />Avisar quando terminar
            </a>
          )}
          {fechada && (
            <button type="button" className="bt bt-icone bt-pequeno" onClick={() => mudar(false)} aria-label="O que esta tela faz" title="O que esta tela faz">
              <Info className="ico ico-p" />
            </button>
          )}
        </div>
      </header>
      <AnimatePresence initial={false}>
        {!fechada && (
          <motion.div key="faixa" className="fl-faixa-casca" {...anima}>
            <div className="fl-faixa">
              <Info className="ico" />
              <p><strong>O que esta tela faz:</strong> {faixa}</p>
              <div className="fl-faixa-fim">
                <a className="bt bt-pequeno bt-fantasma" href={hrefDe("/guia?cap=cap-fila")} title="Abrir o capítulo do guia sobre esta tela">
                  <BookOpen className="ico ico-p" />Ver no guia
                </a>
                <button type="button" className="bt bt-icone bt-pequeno bt-fantasma" onClick={() => mudar(true)} aria-label="Fechar esta explicação" title="Fechar esta explicação">
                  <X className="ico ico-p" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export function AbasFila({ atual, esperando }) {
  const aba = (nome, caminho, texto, extra, fn) => {
    const ativo = atual === nome;
    return (
      <a className={"aba" + (ativo ? " ativo" : "")} href={hrefDe(caminho)} aria-current={ativo ? "page" : undefined} data-fn={fn}>
        {ativo && <motion.span layoutId="fl-aba-risco" className="aba-risco" />}
        {texto}{extra}
      </a>
    );
  };
  return (
    <nav className="abas aba-desliza fl-abas" aria-label="Fila">
      {aba("fila", "/fila", "Fila ativa")}
      {aba("navegador", "/navegador", "Geração no navegador",
        esperando > 0 && <span className="fl-conta ambar" title={`${esperando} esperando o seu aceite`}>{esperando}</span>)}
      {aba("historico", "/fila/historico", "Histórico", null, "fi_historico_navegador")}
    </nav>
  );
}
