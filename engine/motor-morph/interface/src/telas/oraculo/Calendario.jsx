// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { CalendarDays, ChevronLeft, ChevronRight, Info, LayoutGrid, List, Plus } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { useAvisar } from "../../casco/avisos.jsx";
import CalGrade from "./CalGrade.jsx";
import CalResumo from "./CalResumo.jsx";
import EditorConteudo from "./EditorConteudo.jsx";
import Etiqueta from "./Etiqueta.jsx";
import ListaConteudos from "./ListaConteudos.jsx";
import OraculoTopo from "./OraculoTopo.jsx";
import Pilulas from "./Pilulas.jsx";
import { useOraculo } from "./dados.js";
import { entrada, nomeMes } from "./comum.js";
import { dateKey, isLate, monthDate, STATUSES } from "./nucleo.js";
import { FILTROS, conteudosDe, contar, dataCurta, passaFiltro, salvarCanal, trocarItem } from "./acoes.js";
import "../../estilo/oraculo.css";
import "../../estilo/oraculo-canais.css";

const MODOS = [["mes", "Mês", LayoutGrid], ["lista", "Lista", List]];
// no celular a agenda abre como lista, como no Oráculo antigo
const telaEstreita = () => typeof window !== "undefined" && Boolean(window.matchMedia) && window.matchMedia("(max-width: 600px)").matches;

// a agenda: todos os canais (cada um com a sua cor) ou um canal só; arrastar entre os dias reagenda
export default function Calendario({ query }) {
  const oraculo = useOraculo(query);
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const [mes, setMes] = useState(() => monthDate(new Date()));
  const [modo, setModo] = useState(() => (telaEstreita() ? "lista" : "mes"));
  const [filtro, setFiltro] = useState("");
  const [editor, setEditor] = useState(null);
  const [alvo, setAlvo] = useState("");
  const [arrastando, setArrastando] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const arrasto = useRef(null);

  const geral = !oraculo.canal;
  const tudo = conteudosDe(geral ? oraculo.canais : [oraculo.canal]);
  const itens = tudo.filter(passaFiltro(filtro));
  const chave = dateKey(mes).slice(0, 7);
  const doMesTudo = tudo.filter(i => (i.post.date || "").startsWith(chave));
  const doMes = itens.filter(i => (i.post.date || "").startsWith(chave));
  const semData = itens.filter(i => !i.post.date);
  const porDia = new Map();
  for (const i of itens) if (i.post.date) porDia.set(i.post.date, [...(porDia.get(i.post.date) || []), i]);
  const datas = [...new Set(doMes.map(i => i.post.date))];
  const titulo = nomeMes(mes.getFullYear(), mes.getMonth());
  const semCanais = !oraculo.carregando && !oraculo.erro && oraculo.canais.length === 0;

  const dataPadrao = () => {
    const hoje = new Date();
    return dateKey(monthDate(hoje)) === dateKey(mes) ? dateKey(hoje) : dateKey(mes);
  };
  const novo = data => setEditor({ canalId: oraculo.canal ? oraculo.canal.id : "", data });
  const editar = item => setEditor({ post: item.post, canalId: item.canal.id });

  const mover = async (item, data) => {
    const dono = oraculo.canais.find(c => c.id === item.canal.id);
    const post = dono && (dono.posts || []).find(p => p.id === item.post.id);
    if (!post || post.date === data) return;
    setOcupado(true);
    await salvarCanal(oraculo, avisar, { ...dono, posts: trocarItem(dono.posts, { ...post, date: data }) }, "Conteúdo reagendado.");
    setOcupado(false);
  };

  const arrastar = {
    ocupado, alvo, id: arrastando,
    inicio: (item, ev) => {
      if (ocupado) { ev.preventDefault(); return; }
      arrasto.current = item;
      setArrastando(item.post.id);
      ev.dataTransfer.setData("text/plain", item.post.id);
      ev.dataTransfer.effectAllowed = "move";
    },
    fim: () => { arrasto.current = null; setArrastando(""); setAlvo(""); },
    sobre: (ev, data) => {
      if (!arrasto.current || ocupado) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = "move";
      if (alvo !== data) setAlvo(data);
    },
    sair: (ev, data) => { if (!ev.currentTarget.contains(ev.relatedTarget)) setAlvo(a => (a === data ? "" : a)); },
    soltar: (ev, data) => {
      const item = arrasto.current;
      if (!item || ocupado) return;
      ev.preventDefault();
      arrastar.fim();
      mover(item, data);
    },
  };

  const troca = { initial: reduzir ? false : { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: reduzir ? 0 : 0.2 } };

  return (
    <div className="or-tela">
      <OraculoTopo atual="/oraculo/calendario" titulo="Oráculo" oraculo={oraculo} comTodos
        subtitulo={geral ? "Calendário de todos os canais: tudo o que vai ao ar, dia por dia." : `A agenda de ${oraculo.canal.name}: o que vai ao ar, dia por dia.`}>
        <button type="button" className="bt bt-principal" onClick={() => novo(dataPadrao())} disabled={!oraculo.canais.length}>
          <Plus className="ico ico-p" aria-hidden="true" />Novo conteúdo
        </button>
      </OraculoTopo>

      {semCanais && (
        <div className="vazio or-vazio">
          <span className="vazio-ico" aria-hidden="true"><CalendarDays className="ico" /></span>
          <h3>Ainda não há canais</h3>
          <p>O Oráculo começa vazio. Crie um canal ou importe canais na Produção; depois os conteúdos aparecem aqui.</p>
          <a className="bt bt-pequeno" href={hrefDe("/oraculo")}>Ir para a Produção</a>
        </div>
      )}

      {oraculo.canais.length > 0 && (
        <div className="or-corpo">
          <motion.section className="cartao or-cal-cartao" aria-label={"Agenda de " + titulo} data-fn="oraculo_agenda" {...entrada(reduzir, 0, true)}>
            <div className="or-cal-barra">
              <div className="or-cal-nav">
                <button type="button" className="bt bt-icone bt-pequeno" onClick={() => setMes(m => monthDate(m, -1))} aria-label="Mês anterior" title="Mês anterior"><ChevronLeft className="ico ico-p" /></button>
                <button type="button" className="bt bt-icone bt-pequeno" onClick={() => setMes(m => monthDate(m, 1))} aria-label="Próximo mês" title="Próximo mês"><ChevronRight className="ico ico-p" /></button>
                <h2 className="or-cal-mes" aria-live="polite">{titulo}</h2>
                <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setMes(monthDate(new Date()))}>Hoje</button>
              </div>
              <div className="texto-p or-legenda">
                {geral ? (
                  <span data-fn="oraculo_calendario_geral">Todos os canais, cada um com a sua cor</span>
                ) : (
                  <button type="button" className="bt bt-fantasma bt-pequeno" data-fn="oraculo_calendario_geral" onClick={() => oraculo.escolher("")}>
                    <CalendarDays className="ico ico-p" aria-hidden="true" />Ver todos os canais
                  </button>
                )}
                {" · "}{contar(doMes.length, "conteúdo no mês", "conteúdos no mês")}
              </div>
              <Pilulas segmentos opcoes={MODOS} valor={modo} aoMudar={setModo} rotulo="Modo de ver" />
            </div>

            <div className="or-cal-filtros">
              <span className="rotulo">Status</span>
              <Pilulas data-fn="oraculo_conteudos" opcoes={FILTROS} valor={filtro} aoMudar={setFiltro} rotulo="Filtrar por status" />
            </div>

            <AnimatePresence mode="wait" initial={false}>
              {modo === "mes" ? (
                <motion.div key={"mes" + chave} {...troca}>
                  <CalGrade mes={mes} porDia={porDia} mostrarCanal={geral} arrastar={arrastar} aoNovo={novo} aoEditar={editar} />
                </motion.div>
              ) : (
                <motion.div key={"lista" + chave} className="oc-agenda" {...troca}>
                  {datas.length ? datas.map(d => (
                    <section key={d} className="oc-agenda-dia" aria-label={dataCurta(d)}>
                      <h3 className="rotulo">{dataCurta(d)}</h3>
                      <ListaConteudos oraculo={oraculo} itens={porDia.get(d)} mostrarCanal={geral} aoEditar={editar} />
                    </section>
                  )) : (
                    <div className="vazio or-vazio">
                      <span className="vazio-ico" aria-hidden="true"><CalendarDays className="ico" /></span>
                      <h3>{filtro ? "Nenhum conteúdo com esse filtro neste mês" : "Nenhum conteúdo neste mês"}</h3>
                      <button type="button" className="bt bt-pequeno" onClick={() => novo(dataPadrao())}><Plus className="ico ico-p" aria-hidden="true" />Criar conteúdo</button>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {modo === "mes" && semData.length > 0 && (
              <div className="or-sem-data" role="group" aria-label="Conteúdos sem data">
                <div className="or-sem-data-cab">
                  <span className="rotulo">Sem data</span>
                  <span className="texto-p">Arraste para um dia do calendário</span>
                </div>
                <div className="oc-sem-data-itens">
                  {semData.map(i => <Etiqueta key={i.post.id} item={i} mostrarCanal={geral} arrastar={arrastar} aoEditar={editar} />)}
                </div>
              </div>
            )}

            <div className="oc-legenda" role="group" aria-label="Status dos conteúdos">
              {Object.entries(STATUSES).map(([k, v]) => <span key={k} className={"oc-st oc-st-" + k}><i aria-hidden="true" />{v}</span>)}
              <span className="oc-st oc-st-atraso"><i aria-hidden="true" />Atrasado</span>
            </div>
            <p className="or-cal-dica">
              <Info className="ico ico-p" aria-hidden="true" />
              <span>Arraste um conteúdo para outro dia para reagendar. Pelo teclado: abra o conteúdo e mude a data prevista. Clique no número de um dia para criar um conteúdo nele.</span>
            </p>
          </motion.section>

          <CalResumo doMes={doMesTudo} atrasados={tudo.filter(i => isLate(i.post))} mostrarCanal={geral} aoEditar={editar} />
        </div>
      )}

      {editor && (
        <EditorConteudo oraculo={oraculo} conteudo={editor.post} canalId={editor.canalId} dataInicial={editor.data || ""}
          aoFechar={() => setEditor(null)}
          aoSalvo={p => { if (p.date) setMes(monthDate(new Date(p.date + "T12:00:00"))); }} />
      )}
    </div>
  );
}
