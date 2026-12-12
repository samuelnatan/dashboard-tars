// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { ArrowLeft, CalendarDays, Info, KeyRound, List, Pencil, Plus, StickyNote, Target } from "lucide-react";
import { hrefDe } from "../../rota.js";
import ApagarCanal from "./ApagarCanal.jsx";
import EditorCanal from "./EditorCanal.jsx";
import EditorConteudo from "./EditorConteudo.jsx";
import Faixa from "./Faixa.jsx";
import FichaBriefing from "./FichaBriefing.jsx";
import ListaConteudos from "./ListaConteudos.jsx";
import OraculoTopo from "./OraculoTopo.jsx";
import Secretaria from "./Secretaria.jsx";
import { U, useOraculo } from "./dados.js";
import { entrada, useFaixa } from "./comum.js";
import { BRIEF_FIELDS, CHANNEL_STAGES, channelStage, dateKey, isLate } from "./nucleo.js";
import { contar, conteudosDe, corDe, dataCurta, iniciais, seloEtapa } from "./acoes.js";
import "../../estilo/oraculo.css";
import "../../estilo/oraculo-canais.css";

// a ficha do canal escolhido: visão geral, briefing, dados do canal e os atalhos para notas e logins
export default function Ficha({ query }) {
  const oraculo = useOraculo(query);
  const reduzir = useReducedMotionConfig();
  const [faixa, setFaixa] = useFaixa("motor_morph.faixa.oraculo-ficha");
  const [editorCanal, setEditorCanal] = useState(null);
  const [editor, setEditor] = useState(null);
  const canal = oraculo.canal;
  const pronto = !oraculo.carregando && !(oraculo.erro && !oraculo.canais.length);

  const deste = canal ? conteudosDe([canal]) : [];
  const abertos = deste.filter(i => i.post.status !== "published");
  const atrasados = deste.filter(i => isLate(i.post)).length;
  const hoje = dateKey(new Date());
  const proxima = abertos.find(i => i.post.date && i.post.date >= hoje);
  const briefing = (canal && canal.briefing) || {};
  const campos = Object.entries(BRIEF_FIELDS).filter(([k]) => String(briefing[k] || "").trim());
  const linkNotas = canal ? hrefDe("/oraculo/notas?canal=" + U(canal.id)) : "";
  const est = canal ? channelStage(canal) : "";

  return (
    <div className="or-tela">
      <OraculoTopo atual="/oraculo/ficha" titulo="Ficha do canal" oraculo={oraculo}
        subtitulo={canal ? `Tudo de ${canal.name} num lugar só.` : "Escolha um canal para ver a estratégia, o briefing e os conteúdos dele."}>
        <a className="or-volta" href={hrefDe("/oraculo")} data-fn="oraculo_carteira"><ArrowLeft className="ico ico-p" aria-hidden="true" />Carteira de canais</a>
        <button type="button" className="bt bt-fantasma bt-icone" aria-expanded={faixa} onClick={() => setFaixa(!faixa)}
          aria-label="O que esta tela faz" title="O que esta tela faz">
          <Info className="ico" />
        </button>
      </OraculoTopo>

      <Faixa aberta={faixa} aoFechar={() => setFaixa(false)}>
        <strong>O que esta tela faz:</strong> junta tudo de um canal num lugar só: a estratégia, o briefing e os conteúdos em aberto.
        As notas, os prints e os logins do canal ficam em Notas e Cofre. Os lembretes da Secretária vêm em breve.
      </Faixa>

      {pronto && !canal && (
        <motion.section className="cartao" aria-label="Escolher um canal" {...entrada(reduzir, 0, true)}>
          <h2 className="titulo-secao">Escolha um canal</h2>
          <p className="texto-p">A ficha mostra um canal de cada vez. Escolha qual abrir ou crie um novo.</p>
          {oraculo.canais.length ? (
            <ul className="oc-escolher">
              {oraculo.canais.map((c, i) => (
                <motion.li key={c.id} {...entrada(reduzir, Math.min(i, 8))}>
                  <button type="button" className="bt" onClick={() => oraculo.escolher(c.id)}>
                    <i className={"oc-ponto oc-cor-" + corDe(c)} aria-hidden="true" />
                    <span className="reticencias">{c.name}</span><small>{c.platform}</small>
                  </button>
                </motion.li>
              ))}
            </ul>
          ) : (
            <p className="texto-p oc-escolher">Ainda não há canais: o Oráculo começa vazio. Crie o primeiro aqui ou importe canais na Produção.</p>
          )}
          <div className="fila">
            <button type="button" className="bt bt-principal" data-fn="oraculo_canal" onClick={() => setEditorCanal({})}>
              <Plus className="ico ico-p" aria-hidden="true" />Criar canal
            </button>
          </div>
        </motion.section>
      )}

      {canal && (
        <>
          <motion.section className="cartao or-ficha-cab" aria-label="Canal" {...entrada(reduzir, 0, true)}>
            <span className={"avatar or-avatar-canal oc-mono-grande oc-cor-" + corDe(canal)} aria-hidden="true">{iniciais(canal.name)}</span>
            <div className="or-ficha-info">
              <h2 className="or-ficha-nome reticencias" title={canal.name}>{canal.name}</h2>
              <div className="fila"><span className="texto-2">{canal.platform}</span><span className={seloEtapa[est]}>{CHANNEL_STAGES[est]}</span></div>
              <p className="texto-p oc-numeros-ficha">
                {contar(abertos.length, "conteúdo em aberto", "conteúdos em aberto")}
                {atrasados > 0 && <span className="oc-coral"> · {contar(atrasados, "atrasado", "atrasados")}</span>}
                {" · "}{proxima ? `próxima publicação: ${dataCurta(proxima.post.date)}, ${proxima.post.title}` : "nenhuma publicação com data"}
              </p>
            </div>
            <div className="or-ficha-acoes">
              <button type="button" className="bt" data-fn="oraculo_canal" onClick={() => setEditorCanal({ canal })}>
                <Pencil className="ico" aria-hidden="true" />Editar
              </button>
              <ApagarCanal oraculo={oraculo} canal={canal} pequeno={false} />
            </div>
          </motion.section>

          <div className="or-ficha-grade">
            <div className="or-col" data-fn="oraculo_ficha">
              <motion.section className="cartao" aria-label="Estratégia do canal" {...entrada(reduzir, 1, true)}>
                <div className="cartao-cab">
                  <h3 className="titulo-secao or-cab-titulo"><Target className="ico" aria-hidden="true" /><span className="reticencias">Estratégia do canal</span></h3>
                  <span className="texto-p">Vem do briefing</span>
                </div>
                {campos.length ? (
                  <dl className="or-dados">
                    {campos.map(([k, rotulo]) => (
                      <div key={k} className="or-dado"><dt className="rotulo">{rotulo}</dt><dd className="oc-dd">{briefing[k]}</dd></div>
                    ))}
                  </dl>
                ) : <p className="texto-p">Preencha o briefing para registrar a estratégia deste canal.</p>}
              </motion.section>

              <motion.section className="cartao" aria-label="Conteúdos em aberto" {...entrada(reduzir, 2, true)}>
                <div className="cartao-cab">
                  <div>
                    <h3 className="titulo-secao or-cab-titulo"><List className="ico" aria-hidden="true" /><span className="reticencias">Conteúdos em aberto</span></h3>
                    <p className="texto-p">{abertos.length ? contar(abertos.length, "conteúdo para acompanhar.", "conteúdos para acompanhar.") : "Veja as pautas da ideia à publicação."}</p>
                  </div>
                  <button type="button" className="bt bt-pequeno" onClick={() => setEditor({ canalId: canal.id })}>
                    <Plus className="ico ico-p" aria-hidden="true" />Novo conteúdo
                  </button>
                </div>
                {abertos.length ? (
                  <ListaConteudos oraculo={oraculo} itens={abertos} mostrarCanal={false} aoEditar={i => setEditor({ post: i.post, canalId: canal.id })} />
                ) : <p className="texto-p">Nenhum conteúdo em aberto neste canal.</p>}
                <div className="or-cartao-pe">
                  <a className="bt bt-fantasma bt-pequeno" href={hrefDe("/oraculo/calendario?canal=" + U(canal.id))}>
                    <CalendarDays className="ico ico-p" aria-hidden="true" />Ver na agenda
                  </a>
                </div>
              </motion.section>
            </div>

            <div className="or-col">
              <FichaBriefing key={canal.id} oraculo={oraculo} canal={canal} />
              <motion.section className="cartao compacto" aria-label="Notas e logins do canal" {...entrada(reduzir, 2, true)}>
                <div className="cartao-cab or-cab-p"><span className="rotulo">Notas e logins</span></div>
                <p className="texto-p">As notas em Markdown, os prints e os logins deste canal ficam em Notas e Cofre.</p>
                <div className="or-cartao-pe">
                  <a className="bt bt-pequeno" href={linkNotas}><StickyNote className="ico ico-p" aria-hidden="true" />Notas do canal</a>
                  <a className="bt bt-fantasma bt-pequeno" href={linkNotas}><KeyRound className="ico ico-p" aria-hidden="true" />Logins do canal</a>
                </div>
              </motion.section>
              <Secretaria />
            </div>
          </div>
        </>
      )}

      {editorCanal && (
        <EditorCanal oraculo={oraculo} canal={editorCanal.canal} aoFechar={() => setEditorCanal(null)}
          aoSalvo={salvo => { if (!editorCanal.canal) oraculo.escolher(salvo.id); }} />
      )}
      {editor && (
        <EditorConteudo oraculo={oraculo} conteudo={editor.post} canalId={editor.canalId} aoFechar={() => setEditor(null)} />
      )}
    </div>
  );
}
