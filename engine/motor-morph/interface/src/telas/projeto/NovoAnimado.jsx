// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { ArrowLeft, ArrowRight, Check, Clapperboard, Lightbulb, ListChecks, Sparkles } from "lucide-react";
import { api } from "../../api.js";
import { useAvisar } from "../../casco/avisos.jsx";
import { Trilha } from "../../casco/Projeto.jsx";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import ResumoPlano from "./ResumoPlano.jsx";
import { CASCATA, ITEM, autoNovo, guardarAutoNovo } from "./comum.js";
import { anotar, criarProjeto } from "./dados.js";
import "../../estilo/projeto.css";

const JEITOS = [[true, "100% automático", "O vídeo sai inteiro, sem parar: roteiro, voz e animação.", Sparkles],
  [false, "Passo a passo", "Para no roteiro para você ler e aprovar antes de narrar.", ListChecks]];
// o pedido escrito no Início vem junto (a mesma lembrança que o Estúdio de Shorts usa)
const pedidoDoInicio = () => { try { const t = sessionStorage.getItem("motor_morph_pedido") || ""; sessionStorage.removeItem("motor_morph_pedido"); return t; } catch (e) { return ""; } };

// /novo/animado: vídeo longo 16:9 desenhado inteiro por código. A pessoa escolhe o estilo e conta a ideia;
// "Continuar" cria o rascunho (campo "animado") sem produzir nada.
export default function NovoAnimado({ fila, ir }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const [estilos, setEstilos] = useState(null);
  const [falha, setFalha] = useState("");
  const [estilo, setEstilo] = useState("");
  const [pedido] = useState(pedidoDoInicio);
  const [titulo, setTitulo] = useState(() => (pedido.length <= 160 ? pedido : ""));
  const [texto, setTexto] = useState(() => (pedido.length > 160 ? pedido.slice(0, 2000) : ""));
  const [auto, setAuto] = useState(autoNovo);
  const [criando, setCriando] = useState(false);
  const [erroTema, setErroTema] = useState("");
  const tema = useRef(null);

  const carregar = () => {
    setFalha("");
    api("/api/animado/estilos").then(r => {
      const l = (r && r.estilos) || [];
      setEstilos(l);
      if (l.length) setEstilo(x => x || l[0].id);
    }).catch(e => setFalha(e.message || String(e)));
  };
  useEffect(carregar, []);
  const escolherAuto = lig => { setAuto(lig); guardarAutoNovo(lig); };
  const escolhido = (estilos || []).find(e => e.id === estilo);

  async function criar() {
    const t = titulo.trim();
    if (!t) { setErroTema("Escreva o tema do vídeo."); if (tema.current) tema.current.focus({ preventScroll: true }); avisar("Escreva o tema do vídeo.", "erro"); return; }
    if (!escolhido) { avisar("Escolha o estilo do vídeo animado.", "erro"); return; }
    setCriando(true);
    try {
      const n = await criarProjeto({ titulo: t, ...(texto.trim() ? { texto: texto.trim() } : {}), animado: escolhido.id }, auto);
      await anotar(n.nome, texto.trim() ? `${t}\n${texto.trim()}` : t);
      if (fila && fila.recarregar) fila.recarregar();
      ir("/p/" + U(n.nome) + "/tamanho");
    } catch (e) {
      avisar(e.message, "erro");
      setCriando(false);
    }
  }

  const sobe = reduzir ? undefined : { y: -2 };
  const linhas = [["Formato", "16:9 · Longo"], ["Vídeo", "100% animado"], ["Estilo", escolhido ? escolhido.nome : "a escolher"], ["Jeito", auto ? "100% automático" : "Passo a passo"]];

  return (
    <div className="novo-col proj-col">
      <header className="topo-plano">
        <div className="barra-etapas">
          <a href={hrefDe("/")} className="bt bt-fantasma bt-pequeno voltar"><ArrowLeft className="ico ico-p" />Início</a>
          <Trilha p={null} etapa="ideia" animado />
        </div>
        <div>
          <span className="rotulo">Novo vídeo · o plano</span>
          <h1 className="titulo-cursivo">Vídeo 100% animado</h1>
          <p className="subtitulo">16:9 · o vídeo inteiro é desenhado por código, no estilo que você escolher. Sem busca de imagens nem de vídeos: a Motor MORPH escreve o roteiro, narra e anima.</p>
        </div>
      </header>

      <div className="plano">
        <motion.div className="secoes" variants={CASCATA} initial={reduzir ? false : "hidden"} animate="show">
          <motion.h2 variants={ITEM} className="grupo-cab"><span className="grupo-num">1</span>O estilo</motion.h2>
          <motion.section variants={ITEM} className="cartao" aria-labelledby="t-animado-estilo">
            <div className="bloco-cab">
              <span className="bloco-ico"><Clapperboard className="ico" /></span>
              <div className="bloco-tit"><h3 id="t-animado-estilo">Estilo da animação</h3><p>Quem desenha o vídeo. Passe o mouse na prévia para ver o estilo em movimento.</p></div>
            </div>
            {falha ? (
              <div className="vazio">
                <p role="alert">Os estilos animados não carregaram: {falha}</p>
                <button type="button" className="bt bt-pequeno" onClick={carregar}>Tentar de novo</button>
              </div>
            ) : !estilos ? <p className="texto-p">Carregando os estilos…</p>
              : !estilos.length ? <p className="texto-p" role="alert">Nenhum estilo de vídeo animado nesta instalação. Reinstale o MOTOR MORPH para trazer a pasta motores.</p>
              : (
                <div className="animado-estilos" role="radiogroup" aria-labelledby="t-animado-estilo" data-fn="es_motor_historia_de_palito">
                  {estilos.map(e => (
                    <motion.button key={e.id} type="button" role="radio" aria-checked={estilo === e.id} className={estilo === e.id ? "animado-estilo ativo" : "animado-estilo"}
                      disabled={criando} onClick={() => setEstilo(e.id)} whileHover={sobe}>
                      {e.video ? (
                        <video src={e.video} poster={e.imagem || undefined} muted loop playsInline preload="none" aria-label={`Prévia do estilo ${e.nome}`}
                          onMouseEnter={ev => { const p = ev.currentTarget.play(); if (p && p.catch) p.catch(() => {}); }}
                          onMouseLeave={ev => { ev.currentTarget.pause(); ev.currentTarget.load(); }}  // load() devolve a imagem parada; só pausar deixava o cartão preso num quadro qualquer
                          onError={ev => { ev.currentTarget.removeAttribute("src"); }} />
                      ) : e.imagem ? <img src={e.imagem} alt={`Prévia do estilo ${e.nome}`} /> : <span className="animado-sem-previa">sem prévia</span>}
                      <span className="opcao-texto"><strong>{e.nome}</strong><span>{e.descricao}</span></span>
                      <span className="escolha"><Check className="ico" /></span>
                    </motion.button>
                  ))}
                </div>
              )}
          </motion.section>

          <motion.h2 variants={ITEM} className="grupo-cab"><span className="grupo-num">2</span>A ideia</motion.h2>
          <motion.section variants={ITEM} className="cartao" aria-labelledby="t-animado-ideia">
            <div className="bloco-cab">
              <span className="bloco-ico"><Lightbulb className="ico" /></span>
              <div className="bloco-tit"><h3 id="t-animado-ideia">A ideia</h3><p>Nada roda ainda: o projeto nasce como rascunho e só produz quando você mandar.</p></div>
            </div>
            <div className="campos">
              <div className="campo-bloco campo-largo">
                <label className="rotulo" htmlFor="a-titulo">Tema</label>
                <input ref={tema} className="campo" id="a-titulo" type="text" maxLength={160} placeholder="Ex.: e se você acordasse e ninguém lembrasse de você?"
                  value={titulo} onChange={ev => { setErroTema(""); setTitulo(ev.target.value); }} aria-invalid={!!erroTema} aria-describedby={erroTema ? "a-titulo-erro" : undefined} />
                {erroTema && <p id="a-titulo-erro" className="texto-p dica-erro">{erroTema}</p>}
              </div>
              <div className="campo-bloco campo-largo">
                <label className="rotulo" htmlFor="a-texto">O que você quer contar</label>
                <textarea className="campo proj-area" id="a-texto" rows={3} maxLength={2000} placeholder="opcional: a história em uma ou duas frases"
                  value={texto} onChange={ev => setTexto(ev.target.value)} />
                <div className="contador"><span>{texto.length}/2.000 caracteres</span></div>
              </div>
            </div>
            <p className="sub-nota">Depois você escolhe o tamanho, lê o roteiro e escolhe a voz. Quanto maior o roteiro, mais tempo a IA leva para escrever as cenas.</p>
          </motion.section>

          <motion.section variants={ITEM} className="cartao" aria-labelledby="t-animado-jeito">
            <div className="bloco-cab">
              <span className="bloco-ico"><ListChecks className="ico" /></span>
              <div className="bloco-tit"><h3 id="t-animado-jeito">Jeito de produzir</h3><p>Quanto você quer acompanhar.</p></div>
            </div>
            <div className="opcoes" role="radiogroup" aria-labelledby="t-animado-jeito">
              {JEITOS.map(([lig, nome, d, Ico]) => (
                <motion.button key={nome} type="button" role="radio" aria-checked={auto === lig} className={auto === lig ? "opcao ativo" : "opcao"}
                  disabled={criando} onClick={() => escolherAuto(lig)} whileHover={sobe}>
                  <span className="opcao-figura"><Ico className="ico" /></span>
                  <span className="opcao-texto"><strong>{nome}</strong><span>{d}</span></span>
                  <span className="escolha"><Check className="ico" /></span>
                </motion.button>
              ))}
            </div>
          </motion.section>
        </motion.div>

        <ResumoPlano nome={titulo.trim() || "Novo vídeo animado"} estado="Rascunho · nada roda ainda" linhas={linhas}>
          <button type="button" className="bt bt-principal" onClick={criar} disabled={criando || !escolhido}>
            {criando ? "Criando o rascunho…" : "Continuar"}<ArrowRight className="ico" />
          </button>
          <p className="resumo-nota">Nada roda ainda: o projeto nasce como rascunho e só produz quando você mandar.</p>
          <a className="bt bt-fantasma bt-pequeno" href={hrefDe("/")}>Voltar</a>
        </ResumoPlano>
      </div>
    </div>
  );
}
