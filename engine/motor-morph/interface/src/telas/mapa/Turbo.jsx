// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookOpen, Box, CircleHelp, Info, Palette, Repeat, TrendingUp, X, Zap } from "lucide-react";
import TurboProducao from "./TurboProducao.jsx";
import { ABAS_TURBO, faixaAberta, guardarFaixa, useMenos } from "./dados.js";
import "../../estilo/mapa.css";

// as outras funções do Turbo ainda não existem: cada aba mostra o que ela vai fazer, com o botão desligado
function Futuro({ Icone, titulo, texto, children }) {
  return (
    <div className="vazio tb-futuro">
      <span className="vazio-ico"><Icone className="ico" /></span>
      <h3>{titulo}</h3>
      <p>{texto}</p>
      {children}
      <p className="texto-p">Esta parte do Turbo ainda não existe no programa.</p>
    </div>
  );
}

export default function Turbo() {
  const menos = useMenos();
  const [aba, setAba] = useState("producao");
  const [faixa, setFaixa] = useState(faixaAberta);
  const atual = ABAS_TURBO.find(a => a.id === aba);
  const mostrar = sim => { setFaixa(sim); guardarFaixa(sim); };
  const t = { duration: menos ? 0 : 0.25, ease: [0.2, 0.7, 0.2, 1] };

  return (
    <div className="conteudo tb-tela">
      <header className="tb-cab">
        <div className="tb-rotulo">
          <Zap className="ico ico-p tb-raio" />
          <span className="rotulo">Turbo · {atual.nome}</span>
          <span className="selo selo-turbo">⚡ MOTOR MORPH TURBO</span>
          <span className="selo selo-breve">em breve</span>
          <button type="button" className="bt bt-icone bt-pequeno bt-fantasma" aria-pressed={faixa} onClick={() => mostrar(!faixa)}
            aria-label="O que esta tela faz" title="O que esta tela faz"><CircleHelp className="ico ico-p" /></button>
        </div>
        <h1 className="titulo-cursivo">{atual.titulo}</h1>
      </header>

      <nav className="abas aba-desliza tb-abas" aria-label="Funções do Turbo">
        {ABAS_TURBO.map(a => (
          <button key={a.id} type="button" className={a.id === aba ? "aba ativo" : "aba"} aria-current={a.id === aba ? "true" : undefined}
            onClick={() => setAba(a.id)}>
            {a.nome}
            {a.id === aba && <motion.span layoutId="tb-aba-risco" className="aba-risco" transition={t} />}
          </button>
        ))}
      </nav>

      <AnimatePresence initial={false}>
        {faixa && (
          <motion.div key="faixa" className="tb-faixa-caixa" initial={menos ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }} exit={menos ? { opacity: 0 } : { height: 0, opacity: 0 }} transition={t}>
            <div className="tb-faixa">
              <Info className="ico" />
              <p><strong>O que esta tela faz:</strong> {atual.faixa}</p>
              <button type="button" className="tb-faixa-guia" disabled aria-disabled="true">
                <BookOpen className="ico ico-p" />Ver no guia<span className="selo selo-breve">em breve</span>
              </button>
              <button type="button" className="bt bt-icone bt-pequeno bt-fantasma" onClick={() => mostrar(false)}
                aria-label="Fechar esta explicação" title="Fechar esta explicação"><X className="ico ico-p" /></button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={aba} initial={menos ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: menos ? 0 : -4 }} transition={t}>
          {aba === "producao" && <TurboProducao />}
          {aba === "rotinas" && (
            <Futuro Icone={Repeat} titulo="Rotinas do canal" texto="Passos de produção salvos para cada canal, que rodam sozinhos nos dias e horários que você escolher.">
              <button type="button" className="bt bt-principal" disabled aria-disabled="true" data-fn="turbo_rotinas">
                <Repeat className="ico ico-p" />Criar uma rotina<span className="selo selo-breve">em breve</span>
              </button>
            </Futuro>
          )}
          {aba === "estilo" && (
            <Futuro Icone={Palette} titulo="Kit para criar estilo" texto="Importa, conserta e confere um estilo novo de animação. É a saída “Copiar o visual” do Mímico.">
              <button type="button" className="bt bt-principal" disabled aria-disabled="true" data-fn="turbo_kit_estilo">
                <Palette className="ico ico-p" />Criar um estilo<span className="selo selo-breve">em breve</span>
              </button>
            </Futuro>
          )}
          {aba === "personagens" && (
            <Futuro Icone={Box} titulo="Personagens 3D" texto="Cria e refina personagens para os motores 3D.">
              <button type="button" className="bt bt-principal" disabled aria-disabled="true" data-fn="turbo_personagens_3d">
                <Box className="ico ico-p" />Criar um personagem<span className="selo selo-breve">em breve</span>
              </button>
            </Futuro>
          )}
          {aba === "analise" && (
            <Futuro Icone={TrendingUp} titulo="Análise do canal" texto="Números e ideias do seu canal dentro do MOTOR MORPH.">
              <button type="button" className="bt bt-principal" disabled aria-disabled="true" data-fn="turbo_analise_youtube">
                <TrendingUp className="ico ico-p" />Analisar o canal<span className="selo selo-breve">em breve</span>
              </button>
            </Futuro>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
