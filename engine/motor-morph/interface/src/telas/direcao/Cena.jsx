// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Activity, Camera, ChevronLeft, ChevronRight, Image as Imagem, LayoutGrid, Palette, Play, Plus, Save, Scissors, Trash2 } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { seg } from "../projeto/comum.js";
import { ESTADO, FUNCOES, MATERIAL, arquivoDe, dividirCena, listaCenas, moverLimite, salvarCena } from "./dados.js";

const TIPOS = [["estoque", "Filmagem / foto de banco"], ["ia", "Imagem gerada"], ["motion", "Motion"]];
const inicial = c => ({
  descricao: c.descricao || "", prompt_ia: c.prompt_ia || "", busca: Array.isArray(c.busca) ? c.busca.join(", ") : String(c.busca || ""),
  funcao: c.funcao || "", tipo: c.tipo_planejado || c.tipo || "estoque", dur: (c.fim - c.ini).toFixed(1), ini: (+c.ini || 0).toFixed(1)
});

export default function Cena({ id, p, c, cs, bloqueado, aoMudou, aoIr, aoAba, aoMotion, aoPrevia }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const [f, setF] = useState(() => inicial(c));
  const [ocupado, setOcupado] = useState("");
  const [dividir, setDividir] = useState(false);
  const sim = useRef(null);
  useEffect(() => { if (dividir && sim.current) sim.current.focus(); }, [dividir]);

  const mexer = k => ev => setF(x => ({ ...x, [k]: ev.target.value }));
  const st = ESTADO[c.estado] || ESTADO.pendente;
  const dur = Math.max(0, c.fim - c.ini);
  const i = cs.findIndex(x => x.n === c.n), antes = cs[i - 1], depois = cs[i + 1];
  const e = p.entrada || {};
  const nomeEstilo = c.tipo === "motion" ? ((e.motion || {}).estilo || "do estilo do canal") : ((e.estilo_arte || {}).id || "do estilo do canal");
  const pers = (e.personagens || []).filter(x => { const l = listaCenas(x.cenas); return !l.length || l.includes(c.n + 1); });
  const foto = c.meio === "foto" && c.arquivo;
  const funcoes = [...new Set([...(c.funcao ? [c.funcao] : []), ...FUNCOES])];

  const fazer = async (nome, fn, ok) => {
    setOcupado(nome);
    try { await fn(); if (ok) avisar(ok); await aoMudou(); }
    catch (er) { avisar(er.message, "erro"); }
    finally { setOcupado(""); }
  };
  const salvar = () => fazer("salvar", async () => {
    const d = parseFloat(f.dur), ini = c.n === 0 ? c.ini : parseFloat(f.ini);
    if (!(d > 0) || !(ini >= 0)) throw new Error("Use tempos positivos.");
    await salvarCena(id, c.n, { descricao: f.descricao, tipo: f.tipo, busca: f.busca, prompt_ia: f.prompt_ia, ...(f.funcao ? { funcao: f.funcao } : {}) });
    // mudar o início mexe no limite com a cena anterior; mudar a duração, no limite com a seguinte
    if (Math.abs(ini - c.ini) > 0.05) await moverLimite(id, c.n - 1, ini);
    if (Math.abs(d - (c.fim - c.ini)) > 0.05) await moverLimite(id, c.n, ini + d);
  }, "Alteração salva.");
  const partir = () => fazer("dividir", async () => { await dividirCena(id, c.n); setDividir(false); aoIr(c.n + 1); }, `Cena ${c.n + 1} dividida em dois planos.`);

  return (
    <section className="dv-centro" aria-label={`Cena ${c.n + 1}`}>
      <div className="cartao">
        <div className="cartao-cab dv-cena-cab">
          <div className="dv-topo-titulo">
            <span className="rotulo">Cena {c.n + 1} de {cs.length}</span>
            <h3 className="titulo-secao">{c.funcao || "Sem função definida"}</h3>
          </div>
          <span className={st[1]}>{st[0]}</span>
        </div>
        <blockquote className="dv-narracao">“{c.fala || "Sem narração nesta cena."}”</blockquote>
        <p className="fila dv-cena-info texto-p">
          <span>{(c.fala || "").length} caracteres</span><span>·</span><span>{seg(c.ini)} a {seg(c.fim)}</span><span>·</span>
          <span>~{Math.round(dur)} s, tempos reais da narração</span><span>·</span><span>{MATERIAL[c.tipo] || c.tipo || "material a definir"}</span>
        </p>
      </div>

      <article className="cartao dv-plano" aria-label={`Plano da cena ${c.n + 1}`}>
        <div className="cartao-cab">
          <div className="dv-plano-titulo">
            <span className="dv-plano-num">{c.n + 1}</span>
            <h3>Plano</h3>
            <span className="texto-p reticencias">{seg(c.ini)} a {seg(c.fim)} · {dur.toFixed(1).replace(".", ",")} s</span>
          </div>
          <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setDividir(true)} disabled={bloqueado || !!ocupado} data-fn="pr_storyboard_planos">
            <Scissors className="ico ico-p" />Dividir em dois planos
          </button>
        </div>

        <div className="dv-plano-corpo">
          <div className="dv-plano-visual">
            <div className={"mini-169 dv-mini" + (foto ? "" : c.tipo === "motion" ? " tom-roxo" : " tom-noite")}>
              {foto && <img src={arquivoDe(id, c.arquivo)} alt={`Material da cena ${c.n + 1}`} />}
              <span className="mini-rotulo">{MATERIAL[c.tipo] || c.tipo || "Sem material ainda"}</span>
              <span className="mini-duracao">{Math.round(dur)} s</span>
            </div>
            {c.tipo_planejado && c.tipo !== c.tipo_planejado && <span className="texto-p">Planejado: {MATERIAL[c.tipo_planejado] || c.tipo_planejado}</span>}
            <span className="texto-p fila">Amostras do plano: ainda não disponível<span className="selo selo-breve">em breve</span></span>
          </div>

          <div className="dv-plano-campos">
            <label className="dv-cg"><span className="rotulo">Prompt de imagem (em inglês)</span>
              <textarea className="campo" rows={3} maxLength={600} value={f.prompt_ia} onChange={mexer("prompt_ia")} /></label>
            <label className="dv-cg"><span className="rotulo">O que mostrar</span>
              <textarea className="campo" rows={2} maxLength={400} value={f.descricao} onChange={mexer("descricao")} /></label>
            <label className="dv-cg"><span className="rotulo">Buscas no banco (separe por vírgula, em inglês)</span>
              <input className="campo" maxLength={240} value={f.busca} onChange={mexer("busca")} /></label>
            <div className="dv-par">
              <label className="dv-cg"><span className="rotulo">Função da cena</span>
                <select className="campo" value={f.funcao} onChange={mexer("funcao")}>
                  {!c.funcao && <option value="">Sem função</option>}
                  {funcoes.map(x => <option key={x} value={x}>{x}</option>)}
                </select></label>
              <label className="dv-cg"><span className="rotulo">Material</span>
                <select className="campo" value={f.tipo} onChange={mexer("tipo")}>{TIPOS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
            </div>
            <div className="dv-par">
              <label className="dv-cg"><span className="rotulo">Duração (s)</span>
                <input className="campo" type="number" min={0.5} step={0.1} value={f.dur} onChange={mexer("dur")} title="Muda o limite com a cena seguinte, sempre no começo de uma palavra." /></label>
              <label className="dv-cg"><span className="rotulo">Início da cena (s)</span>
                <input className="campo" type="number" min={0} step={0.1} value={f.ini} onChange={mexer("ini")} disabled={c.n === 0} title="Muda o limite com a cena anterior" /></label>
            </div>
            <div className="dv-par">
              <div className="dv-cg"><span className="rotulo">Estilo da arte</span>
                <button type="button" className="campo dv-sel" onClick={() => aoAba("visual")} title="O estilo vale para o projeto todo">
                  <Palette className="ico ico-p" /><span>{nomeEstilo}</span></button></div>
              <div className="dv-cg"><span className="rotulo">Movimento de câmera</span>
                <button type="button" className="campo dv-sel" disabled aria-disabled="true">
                  <Camera className="ico ico-p" /><span>Por plano</span><span className="selo selo-breve">em breve</span></button></div>
            </div>
            <div className="dv-cg">
              <div className="dv-cg-cab">
                <span className="rotulo">Personagens que podem aparecer</span>
                <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => aoAba("visual")}><Camera className="ico ico-p" />Editar câmera e personagens</button>
              </div>
              <ul className="dv-pers">
                {pers.length ? pers.map((x, k) => (
                  <li key={k} className="dv-pers-item">
                    <span className="dv-av" aria-hidden="true">{(x.nome || "?").trim().charAt(0).toUpperCase() || "?"}</span>
                    <span className="dv-pers-txt"><span className="dv-pers-nome">{x.nome || "Sem nome"}</span><span className="texto-p">{(x.descricao || "").slice(0, 70)}</span></span>
                    <button type="button" className="bt bt-fantasma bt-pequeno" disabled aria-disabled="true" aria-label={`Tirar ${x.nome || "o personagem"} desta cena (em breve)`}>
                      <Trash2 className="ico ico-p" /><span className="selo selo-breve">em breve</span></button>
                  </li>
                )) : <li className="dv-vazio-p">{(e.personagens || []).length ? "Nenhum personagem liberado para esta cena." : "Nenhum personagem no vídeo. Adicione na aba Visual."}</li>}
              </ul>
            </div>
          </div>
        </div>

        <div className="fila dv-plano-acoes">
          <button type="button" className="bt bt-pequeno bt-principal" onClick={salvar} disabled={bloqueado || !!ocupado}>
            <Save className="ico ico-p" />{ocupado === "salvar" ? "Salvando…" : "Salvar alteração"}</button>
          <button type="button" className="bt bt-pequeno" disabled aria-disabled="true"><LayoutGrid className="ico ico-p" />Gerar amostras<span className="selo selo-breve">em breve</span></button>
          <a className="bt bt-pequeno" href={hrefDe("/p/" + U(id) + "/producao")} title="A prévia e a busca do material desta cena rodam na Produção (placa de vídeo)">
            <Play className="ico ico-p" />Gerar prévia desta cena</a>
          <button type="button" className="bt bt-pequeno" onClick={aoPrevia}><Imagem className="ico ico-p" />Prévia ilustrativa</button>
          <button type="button" className="bt bt-pequeno bt-fantasma" onClick={aoMotion}><Activity className="ico ico-p" />Plano de motion</button>
        </div>
        <p className="texto-p dv-nota">Salve antes de gerar a prévia: ela roda na Produção, na placa de vídeo, só para o que mudou.</p>
      </article>

      <AnimatePresence initial={false}>
        {dividir && (
          <motion.div className="dv-dobra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduzir ? 0 : 0.22 }}>
            <div className="dv-confirma" role="group" aria-label="Confirmar a divisão">
              <p>Dividir a cena {c.n + 1} em dois planos? As cenas seguintes são renumeradas e o material delas é buscado de novo na etapa Cenas.</p>
              <div className="fila">
                <button type="button" ref={sim} className="bt bt-pequeno bt-principal" onClick={partir} disabled={!!ocupado}>{ocupado === "dividir" ? "Dividindo…" : "Sim, dividir"}</button>
                <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setDividir(false)}>Não</button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <button type="button" className="bt dv-adicionar" onClick={() => setDividir(true)} disabled={bloqueado || !!ocupado} data-fn="pr_storyboard_planos">
        <Plus className="ico" />Adicionar plano</button>

      <div className="fila dv-nav">
        <button type="button" className="bt bt-fantasma bt-pequeno" disabled={!antes} onClick={() => antes && aoIr(antes.n)}>
          <ChevronLeft className="ico ico-p" />{antes ? `Cena ${antes.n + 1}` : "Primeira cena"}</button>
        <button type="button" className="bt bt-fantasma bt-pequeno" disabled={!depois} onClick={() => depois && aoIr(depois.n)}>
          {depois ? `Cena ${depois.n + 1}` : "Última cena"}<ChevronRight className="ico ico-p" /></button>
      </div>
    </section>
  );
}
