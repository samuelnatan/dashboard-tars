// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, ExternalLink, Info, Palette, Play, Repeat, Smartphone, TrendingUp, Zap } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { abrirVendas } from "../../vendas.js";
import { useEntrada, useMenos } from "./dados.js";
import { VITRINE } from "./vitrineDados.js";
import "../../estilo/mapa.css";
import "../../estilo/vitrine.css";

const ICONES = { rotinas: Repeat, shorts: Smartphone, turbo: Zap, estilo: Palette, analise: TrendingUp };

function Imagem({ m, falhou }) {
  return (
    <figure className="vt-fig">
      <a href={m.src} target="_blank" rel="noopener noreferrer"><img src={m.src} alt={m.alt} loading="lazy" onError={falhou} /></a>
      <figcaption className="texto-p">{m.legenda}</figcaption>
    </figure>
  );
}

// o que a pessoa tentou abrir (params.area, vindo do App.jsx); sem área mostra a primeira função
export default function Paga({ params }) {
  const menos = useMenos();
  const entrada = useEntrada();
  const [escolhido, setEscolhido] = useState(null);
  const [quebrou, setQuebrou] = useState({});  // demonstração que não carregou: mostra "em breve" em vez de um quadro vazio
  const destaque = useRef(null);
  const item = VITRINE.find(p => p.id === (escolhido || params?.area)) || VITRINE[0];
  const demo = !!(item.video || item.imagens) && !quebrou[item.id];
  const falhou = () => setQuebrou(q => ({ ...q, [item.id]: true }));
  const escolher = id => {
    setEscolhido(id);
    destaque.current?.scrollIntoView({ behavior: menos ? "auto" : "smooth", block: "start" });
  };

  return (
    <div className="pg-tela">
      <div className="pg-col">
        {/* é esta a tela que aparece no lugar de Shorts, Cortes e Mímico quando a versão não os tem (App.jsx) */}
        <p className="pg-versao"><span className="selo" data-fn="si_versao_sem_funcoes_pagas">Versão grátis</span></p>
        <h1 className="titulo-cursivo">{item.titulo}</h1>
        <p className="subtitulo pg-sub">Só na versão paga do MOTOR MORPH.</p>

        <section className="vt-destaque" aria-label={item.titulo} ref={destaque}>
          {/* a vitrine dos Shorts diz para que ele serve e mostra os quadros dos motores (pedido de 04/12, noite) */}
          {item.id === "shorts" ? <p className="vt-texto" data-fn="vitrine_shorts_motores">{item.texto}</p> : <p className="vt-texto">{item.texto}</p>}
          <div className="vt-demo" data-fn="vitrine_paga_demonstracao">
            {demo && item.video && (
              <figure className="vt-fig">
                <video controls preload="metadata" playsInline src={item.video.src} aria-label={item.video.rotulo} onError={falhou} />
                <figcaption className="texto-p">{item.video.legenda}</figcaption>
              </figure>
            )}
            {demo && item.imagens && <div className={item.imagens.length > 4 ? "vt-imagens vt-muitas" : "vt-imagens"} data-fn="vitrine_demos_corte_motores">{item.imagens.map(m => <Imagem key={m.src + m.legenda} m={m} falhou={falhou} />)}</div>}
            {!demo && (item.turbo ? (
              <>
                <span className="mini-169 tom-ambar vt-p">
                  <span className="pg-marca" aria-hidden="true">P</span>
                  <span className="pg-play" aria-hidden="true"><span><Play className="ico" /></span></span>
                  <span className="pg-rotulo">Conheça o MOTOR MORPH completo</span>
                </span>
                <p className="texto-p pg-nota"><Info className="ico ico-p" />O vídeo de apresentação ainda não está disponível.</p>
                <button type="button" className="bt bt-fantasma" disabled aria-disabled="true">
                  <ExternalLink className="ico ico-p" />Assistir o vídeo<span className="selo selo-breve">em breve</span>
                </button>
              </>
            ) : <span className="selo selo-breve vt-breve">Demonstração em breve</span>)}
          </div>
          {item.turbo && <p><span className="selo selo-turbo">⚡ MOTOR MORPH TURBO · em breve na Pro</span></p>}
          {/* o motor ainda não está ligado nem na versão Pro: a vitrine diz isso, não vende o que não existe */}
          {item.id === "documentario3d" && <p><span className="selo selo-breve" data-fn="cr_documentario_3d">em breve na versão Pro</span></p>}
          <button type="button" className="bt bt-principal vt-vendas" data-fn="vitrine_paga_botao_vendas" onClick={abrirVendas}>
            Conhecer o MOTOR MORPH Pro<ArrowRight className="ico ico-p" />
          </button>
        </section>

        <section className="pg-pagos" aria-label="Outras funções da versão Pro">
          <div className="cartao-cab">
            <h2 className="titulo-secao">Na versão Pro</h2>
            <a href={hrefDe("/em-breve")} className="texto-p">Ver tudo o que vem aí</a>
          </div>
          <div className="pg-grade">
            {VITRINE.map((p, i) => {
              const Icone = ICONES[p.id] || Smartphone;
              return (
                <motion.button key={p.id} type="button" className={item.id === p.id ? "pg-pago aberto" : "pg-pago"} aria-pressed={item.id === p.id}
                  onClick={() => escolher(p.id)} {...entrada(i)} whileHover={menos ? undefined : { y: -2, transition: { duration: 0.18 } }}>
                  <span className="pg-pago-cab">
                    <span className="pg-pago-ico"><Icone className="ico" /></span>
                    {/* as funções do Turbo ainda não existem nem na Pro (catálogo: pedido) */}
                    <span className="selo pg-selo-paga">{p.turbo ? "em breve na Pro" : "só na Pro"}</span>
                  </span>
                  <span className="reticencias">
                    <span className="pg-pago-titulo reticencias">{p.titulo}</span>
                    <span className="pg-pago-desc reticencias">{p.curta}</span>
                  </span>
                </motion.button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
