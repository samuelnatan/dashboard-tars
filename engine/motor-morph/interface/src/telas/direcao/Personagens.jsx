// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { ChevronDown, Plus, Trash2, Upload, Users } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { configurar } from "../../projeto.js";
import { arquivoDe, enviarFoto, listaCenas } from "./dados.js";

const lerLista = p => ((p.entrada || {}).personagens || []).map(x => ({ ...x }));

export default function Personagens({ id, p, cs, bloqueado, aoMudou }) {
  const avisar = useAvisar();
  const reduzir = useReducedMotionConfig();
  const [pe, setPe] = useState(() => lerLista(p));
  const [ligado, setLigado] = useState(() => lerLista(p).length > 0);
  const [aberto, setAberto] = useState(0);
  const [ocupado, setOcupado] = useState("");
  const [mudou, setMudou] = useState(false);
  const arq = useRef(null);
  const alvo = useRef(0);
  const n = cs.length;

  const mexer = (i, campos) => { setPe(l => l.map((x, j) => (j === i ? { ...x, ...campos } : x))); setMudou(true); };
  const ligar = v => { setLigado(v); if (v && !pe.length) setPe([{ nome: "", descricao: "" }]); setMudou(true); };
  const adicionar = () => { setPe(l => [...l, { nome: "", descricao: "" }]); setAberto(pe.length); setMudou(true); };
  const tirar = i => { setPe(l => l.filter((_, j) => j !== i)); if (pe.length === 1) setLigado(false); setAberto(-1); setMudou(true); };
  const desfazer = () => { const l = lerLista(p); setPe(l); setLigado(l.length > 0); setMudou(false); };
  const escolherFoto = i => { alvo.current = i; if (arq.current) arq.current.click(); };
  const aoFoto = async ev => {
    const f = ev.target.files && ev.target.files[0], i = alvo.current;
    ev.target.value = "";
    if (!f) return;
    setOcupado("foto" + i);
    try { const j = await enviarFoto(id, i, f); mexer(i, { foto: j.arquivo }); avisar("Foto enviada. Clique em Aplicar para guardar."); }
    catch (er) { avisar(er.message, "erro"); }
    finally { setOcupado(""); }
  };
  const aplicar = async () => {
    if (ligado && pe.some(y => !String(y.nome || "").trim())) { avisar("Dê um nome a cada personagem (ou remova a ficha vazia).", "erro"); return; }
    if (pe.some(y => String(y.cenas || "").length > 60)) { avisar("Lista de cenas longa demais: marque até cerca de 15 cenas ou deixe vazio (todas).", "erro"); return; }
    setOcupado("aplicar");
    try { await configurar(id, { personagens: ligado ? pe : [] }); setMudou(false); avisar("Aplicado. Vale no próximo storyboard."); await aoMudou(); }
    catch (er) { avisar(er.message, "erro"); }
    finally { setOcupado(""); }
  };

  return (
    <section className="cartao compacto" data-fn="pr_personagens_imagens">
      <div className="cartao-cab"><span className="rotulo">Personagens do vídeo</span><Users className="ico ico-p" /></div>
      <label className="dv-chave"><span>Mesmos personagens no vídeo todo</span>
        <input type="checkbox" checked={ligado} disabled={bloqueado} onChange={ev => ligar(ev.target.checked)} /></label>
      {!ligado ? <p className="texto-p">Desligado: nenhuma descrição nem foto de personagem entra nas cenas.</p> : (
        <ul className="dv-pers-lista">
          {pe.map((x, i) => {
            const ab = aberto === i, obr = listaCenas(x.obrigatorias);
            const teto = x.limite_pct && n ? Math.floor(n * x.limite_pct / 100) : null;
            const meta = [x.descricao ? "descrição aprovada" : "sem descrição", x.foto ? "com foto" : "sem foto", x.limite_pct ? `até ${x.limite_pct}% das cenas` : ""].filter(Boolean).join(" · ");
            return (
              <li key={i} className={"dv-pers-det" + (ab ? " aberto" : "")}>
                <button type="button" className="dv-pers-cab" aria-expanded={ab} aria-controls={`dv-pers-${i}`} onClick={() => setAberto(ab ? -1 : i)}>
                  {x.foto ? <img className="dv-av" src={arquivoDe(id, x.foto)} alt="" /> : <span className="dv-av" aria-hidden="true">{(x.nome || "?").trim().charAt(0).toUpperCase() || "?"}</span>}
                  <span className="dv-pers-txt"><span className="dv-pers-nome">{x.nome || "Sem nome"}</span><span className="texto-p">{meta}</span></span>
                  <ChevronDown className="ico ico-p dv-seta" aria-hidden="true" />
                </button>
                <AnimatePresence initial={false}>
                  {ab && (
                    <motion.div id={`dv-pers-${i}`} className="dv-dobra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }} transition={{ duration: reduzir ? 0 : 0.22 }}>
                      <div className="dv-pers-corpo">
                        <label className="dv-cg"><span className="rotulo">Nome</span>
                          <input className="campo" maxLength={40} value={x.nome || ""} onChange={ev => mexer(i, { nome: ev.target.value })} /></label>
                        <label className="dv-cg"><span className="rotulo">Descrição aprovada</span>
                          <textarea className="campo" rows={3} maxLength={300} placeholder="Aparência, roupa, idade, jeito" value={x.descricao || ""}
                            onChange={ev => mexer(i, { descricao: ev.target.value })} /></label>
                        <div className="dv-cg"><span className="rotulo">Foto de referência</span>
                          <div className="dv-foto-ref">
                            {x.foto ? <img className="dv-foto" src={arquivoDe(id, x.foto)} alt={`Foto de ${x.nome || "personagem"}`} /> : <span className="texto-p">Sem foto de referência.</span>}
                            <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => escolherFoto(i)} disabled={!!ocupado || bloqueado}>
                              <Upload className="ico ico-p" />{ocupado === "foto" + i ? "Enviando…" : x.foto ? "Trocar foto" : "Enviar foto"}</button>
                            {x.foto && <button type="button" className="bt bt-fantasma bt-pequeno dv-perigo" onClick={() => mexer(i, { foto: null })}>
                              <Trash2 className="ico ico-p" />Remover foto</button>}
                          </div>
                          <span className="texto-p">Guardada no projeto; usada quando o gerador aceitar referência.</span></div>
                        <label className="dv-cg"><span className="rotulo">Cenas permitidas (vazio = todas)</span>
                          <input className="campo" placeholder="1, 3, 5" value={x.cenas || ""} onChange={ev => mexer(i, { cenas: ev.target.value })} /></label>
                        <label className="dv-cg"><span className="rotulo">Aparições obrigatórias</span>
                          <input className="campo" placeholder="1, 3" value={x.obrigatorias || ""} onChange={ev => mexer(i, { obrigatorias: ev.target.value })} /></label>
                        <label className="dv-cg"><span className="rotulo">Limite de aparições (0 = sem limite)</span>
                          <span className="dv-sufixo"><input className="campo" type="number" min={0} max={100} value={x.limite_pct || 0}
                            onChange={ev => mexer(i, { limite_pct: Math.max(0, Math.min(100, Math.round(+ev.target.value || 0))) })} /><span>% das cenas</span></span></label>
                        {teto !== null && <p className="texto-p">= no máximo {teto} de {n} cenas. O limite não remove uma cena obrigatória.</p>}
                        {teto !== null && obr.length > teto && (
                          <p className="texto-p dica-erro" role="alert">Conflito: {obr.length} aparições obrigatórias passam do limite de {teto} cenas. Aumente o limite ou tire uma obrigatória.</p>
                        )}
                        <button type="button" className="bt bt-fantasma bt-pequeno dv-perigo" onClick={() => tirar(i)}><Trash2 className="ico ico-p" />Remover personagem</button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            );
          })}
        </ul>
      )}
      <input ref={arq} type="file" accept="image/*" hidden onChange={aoFoto} aria-label="Escolher a foto de referência" />
      <div className="fila">
        {ligado && pe.length < 4 && <button type="button" className="bt bt-pequeno" onClick={adicionar} disabled={bloqueado}><Plus className="ico ico-p" />Adicionar personagem</button>}
        <button type="button" className="bt bt-pequeno bt-principal" onClick={aplicar} disabled={bloqueado || !!ocupado || !mudou}>{ocupado === "aplicar" ? "Aplicando…" : "Aplicar"}</button>
        {mudou && <button type="button" className="bt bt-fantasma bt-pequeno" onClick={desfazer}>Desfazer mudanças</button>}
      </div>
      <p className="texto-p" role="status">{mudou ? "Há mudanças que ainda não foram aplicadas." : "Vale no próximo storyboard."}</p>
    </section>
  );
}
