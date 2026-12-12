// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { AlignLeft, ChevronDown, CircleStop, Clock, Eye, Folder, Hand, Map as Mapa, Package, Pause, ScrollText, Sparkles, Upload } from "lucide-react";
import TurboLado from "./TurboLado.jsx";
import { ETAPAS, PASSOS_DIRETORA, useEntrada } from "./dados.js";

export default function TurboProducao() {
  const entrada = useEntrada();
  const mais = useRef(null);

  useEffect(() => {
    // o menu Mais fecha ao clicar fora ou com Esc, como no protótipo
    const fechar = ev => {
      const d = mais.current;
      if (!d || !d.open) return;
      if (ev.type === "keydown") {
        if (ev.key !== "Escape") return;
        d.open = false;
        d.querySelector("summary").focus();
      } else if (!d.contains(ev.target)) d.open = false;
    };
    document.addEventListener("click", fechar);
    document.addEventListener("keydown", fechar);
    return () => { document.removeEventListener("click", fechar); document.removeEventListener("keydown", fechar); };
  }, []);

  const ultimo = PASSOS_DIRETORA.length - 1;
  return (
    <>
      <section className="tb-pedido" aria-label="Pedido">
        <div className="tb-pedido-texto">
          <AlignLeft className="ico" />
          <span className="rotulo">Pedido</span>
          <span className="reticencias mp-pendente">Nenhum pedido no Turbo: esta parte ainda não está disponível.</span>
        </div>
        <span className="tb-estado" role="status"><span className="ponto lilas" />Turbo desligado <span>· ainda não disponível</span></span>
        <div className="tb-pedido-acoes">
          <button type="button" className="bt bt-pequeno" disabled aria-disabled="true" title="Para a produção; Continuar retoma de onde parou" data-fn="turbo_producao">
            <Pause className="ico ico-p" />Pausar<span className="selo selo-breve">em breve</span>
          </button>
          <button type="button" className="bt bt-pequeno tb-bt-parar" disabled aria-disabled="true" data-fn="turbo_producao">
            <CircleStop className="ico ico-p" />Parar<span className="selo selo-breve">em breve</span>
          </button>
          <details className="tb-mais" ref={mais}>
            <summary className="bt bt-pequeno">Mais<ChevronDown className="ico ico-p" /></summary>
            <div className="tb-mais-menu">
              <button type="button" disabled aria-disabled="true" data-fn="turbo_producao"><Folder className="ico ico-p" />Abrir a pasta<span className="selo selo-breve">em breve</span></button>
              <button type="button" disabled aria-disabled="true" data-fn="turbo_producao"><ScrollText className="ico ico-p" />Ver log<span className="selo selo-breve">em breve</span></button>
              <button type="button" disabled aria-disabled="true" data-fn="turbo_producao"><Package className="ico ico-p" />Exportar diagnóstico<span className="selo selo-breve">em breve</span></button>
            </div>
          </details>
        </div>
      </section>

      <section className="tb-andamento" aria-label="Andamento da produção">
        <div className="tb-andamento-cab">
          <span className="rotulo">Andamento da produção</span>
          <span className="texto-p mp-pendente">ainda não disponível</span>
        </div>
        <ol className="tb-etapas">
          {ETAPAS.map((e, i) => (
            <motion.li key={e} className="tb-etapa" {...entrada(i)}><span>{e}</span></motion.li>
          ))}
        </ol>
      </section>

      <div className="tb-producao">
        <section className="cartao" aria-label="Diário da diretora">
          <div className="cartao-cab">
            <h2 className="titulo-secao">Diário da diretora</h2>
            <span className="selo selo-breve">em breve</span>
          </div>
          <p className="texto-p tb-diretora-sub">Ela acompanha, confere e só então libera a montagem. Quando o Turbo existir, cada passo aparece aqui com a hora em que ela fez.</p>
          <ol className="tb-tempo">
            {PASSOS_DIRETORA.map(([frase, detalhe], i) => (
              <motion.li key={frase} className="tb-passo tb-depois" {...entrada(i)}>
                <span className="tb-passo-hora">{i === ultimo ? "fim" : "depois"}</span>
                <span className="tb-passo-ponto" />
                <div className="tb-passo-corpo">
                  <p className="tb-passo-frase">{frase}</p>
                  {detalhe && <p className="tb-passo-detalhe">{detalhe}</p>}
                </div>
              </motion.li>
            ))}
          </ol>
        </section>
        <TurboLado />
      </div>

      <section className="tb-precisa" aria-label="Uma coisa precisa de você">
        <span className="tb-precisa-ico"><Hand className="ico" /></span>
        <div className="tb-precisa-texto">
          <div className="tb-precisa-titulo">
            <h2>Uma coisa precisa de você</h2>
            <span className="selo">Diretor de troca</span>
            <span className="selo selo-breve">em breve</span>
          </div>
          <p>Quando a Motor MORPH não achar imagem ou vídeo com licença livre para uma cena, ela pergunta aqui qual troca fazer e segue nas outras cenas enquanto você decide.</p>
          <span className="tb-precisa-prazo"><Clock className="ico ico-p" />Se você não responder até o prazo que ela disser, ela usa a troca sugerida.</span>
        </div>
        <div className="tb-precisa-acoes">
          <button type="button" className="bt bt-principal" disabled aria-disabled="true" data-fn="turbo_producao">
            <Mapa className="ico ico-p" />Usar a troca sugerida<span className="selo selo-breve">em breve</span>
          </button>
          <button type="button" className="bt" disabled aria-disabled="true" data-fn="turbo_producao">
            <Sparkles className="ico ico-p" />Gerar a cena<span className="selo selo-breve">em breve</span>
          </button>
          <button type="button" className="bt" disabled aria-disabled="true" data-fn="turbo_producao">
            <Upload className="ico ico-p" />Trocar a cena (enviar a sua)<span className="selo selo-breve">em breve</span>
          </button>
          <button type="button" className="bt bt-fantasma" disabled aria-disabled="true" data-fn="turbo_producao">
            <Eye className="ico ico-p" />Ver a cena<span className="selo selo-breve">em breve</span>
          </button>
        </div>
      </section>
    </>
  );
}
