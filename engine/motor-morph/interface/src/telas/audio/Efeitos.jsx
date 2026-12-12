// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Check, Library, Play, Plus, RefreshCw, Sparkles, Trash2, Upload } from "lucide-react";
import { CASCATA, ITEM } from "../projeto/comum.js";
import Chave from "./Chave.jsx";
import { importarEfeito, num, removerEfeito, salvarEfeitos, sugerirEfeitos, urlEfeito } from "./dados.js";

// efeitos sonoros: só sons importados pela pessoa, com fonte e licença (regra da tela clássica)
export default function Efeitos({ id, est, estErro, recarregarEst, setEst, ef, setEf, avisar }) {
  const reduzir = useReducedMotionConfig();
  const [ocupado, setOcupado] = useState("");
  const [bibAberta, setBibAberta] = useState(false);
  const [apagar, setApagar] = useState("");
  const [fonte, setFonte] = useState("");
  const [lic, setLic] = useState("");
  const player = useRef(null), arq = useRef(null);
  const bib = (est && est.biblioteca_efeitos) || [];
  const plano = (est && est.eventos) || [];
  const evs = ef.eventos;
  const guias = ((est && est.guias_usados) || []).map(g => String(g).split(/[\\/]/).pop());

  const gravar = async (novo, msg) => {
    const r = await salvarEfeitos(id, novo);
    setEst(e => (e ? { ...e, eventos: r.eventos } : e));
    if (msg) avisar(msg);
  };
  const tentar = async (qual, fn) => {
    setOcupado(qual);
    try { await fn(); } catch (e) { avisar(e.message, "erro"); } finally { setOcupado(""); }
  };
  const ligar = sim => { const novo = { ...ef, ligado: sim }; setEf(novo); tentar("ligar", () => gravar(novo, sim ? "Efeitos ligados." : "Efeitos desligados.")); };
  const mudarEv = (i, c) => setEf({ ...ef, eventos: evs.map((x, j) => (j === i ? { ...x, ...c } : x)) });
  const tirarEv = i => setEf({ ...ef, eventos: evs.filter((_, j) => j !== i) });
  const novoEv = () => setEf({ ...ef, eventos: [...evs, { arquivo: bib[0].arquivo, t: 0, ganho_db: -12, funcao: "" }] });
  const sugerir = () => tentar("sugerir", async () => {
    const r = await sugerirEfeitos(id);
    const novo = { ligado: true, eventos: (r.eventos || []).map(({ arquivo, t, ganho_db, funcao }) => ({ arquivo, t, ganho_db, funcao })) };
    setEf(novo);
    setEst(e => (e ? { ...e, eventos: r.eventos, guias_usados: r.guias_usados } : e));
    await gravar(novo, "Sugestão salva no projeto.");
  });
  const ouvir = a => {
    const el = player.current;
    if (!el) return;
    el.src = urlEfeito(id, a);
    el.play().catch(() => avisar("Não deu para tocar este som.", "erro"));
  };
  const remover = a => tentar("rm", async () => {
    await removerEfeito(id, a);
    const novo = { ...ef, eventos: evs.filter(x => x.arquivo !== a) };
    setEf(novo); setApagar("");
    await gravar(novo);
    await recarregarEst();
    avisar(`${a} saiu da pasta de efeitos.`);
  });
  const importar = ev => {
    const f = ev.target.files[0];
    ev.target.value = "";
    if (!f) return;
    if (!fonte.trim() || !lic.trim()) { avisar("Informe a fonte e a licença do efeito antes de importar.", "erro"); return; }
    if (f.size > 15 * 2 ** 20) { avisar("Arquivo maior que 15 MB.", "erro"); return; }
    tentar("importar", async () => { await importarEfeito(id, f, fonte.trim(), lic.trim()); await recarregarEst(); avisar("Efeito importado."); });
  };

  return (
    <section className="cartao" aria-labelledby="au-ef-tit" data-fn="so_efeitos_video">
      <div className="cartao-cab au-quebra">
        <div className="au-grupo">
          <h2 className="titulo-secao" id="au-ef-tit">Efeitos sonoros</h2>
          <Chave ligada={ef.ligado} aoMudar={ligar} rotulo="Efeitos sonoros no vídeo" on="Ligados" off="Desligados" disabled={ocupado === "ligar"} />
        </div>
        <div className="au-grupo">
          <button type="button" className="bt bt-pequeno" onClick={novoEv} disabled={!bib.length} title="Põe um som no instante da ação" data-fn="so_efeitos_video">
            <Plus className="ico ico-p" />Evento
          </button>
          <button type="button" className="bt bt-pequeno" onClick={sugerir} disabled={!bib.length || !!ocupado}
            title="A IA sugere poucos efeitos, só nos momentos fortes" data-fn="so_efeitos_video">
            <Sparkles className="ico ico-p" />{ocupado === "sugerir" ? "Planejando…" : "Sugerir com moderação"}
          </button>
        </div>
      </div>

      {estErro && !est && (
        <div className="au-pend" role="alert">
          <p>Não deu para ler os efeitos: {estErro}</p>
          <button type="button" className="bt bt-pequeno" onClick={recarregarEst}><RefreshCw className="ico ico-p" />Tentar de novo</button>
        </div>
      )}
      {!est && !estErro && <p className="texto-p" role="status">Carregando efeitos…</p>}
      {est && !est.mixador_efeitos && (
        <p className="au-pend">Pendente: o mixador da placa de vídeo ainda não aplica efeitos. O plano fica salvo com tempo, fonte, licença e ganho; o vídeo sai sem efeitos e a montagem avisa.</p>
      )}

      {est && (evs.length ? (
        <motion.ul className="linhas au-encaixe" variants={CASCATA} initial={reduzir ? false : "hidden"} animate="show" aria-label="Eventos sonoros">
          {evs.map((x, i) => {
            const pl = plano[i] && plano[i].arquivo === x.arquivo && plano[i].t === x.t ? plano[i] : null;
            return (
              <motion.li key={i} variants={ITEM} className="linha au-ev">
                <label className="au-ev-campo"><span>Ação (s)</span>
                  <input className="campo" type="number" step="0.01" min="0" value={x.t} onChange={ev => mudarEv(i, { t: +ev.target.value || 0 })} /></label>
                <label className="au-ev-campo"><span>Efeito</span>
                  <select className="campo" value={x.arquivo} onChange={ev => mudarEv(i, { arquivo: ev.target.value })}>
                    {bib.map(b => <option key={b.arquivo} value={b.arquivo}>{b.arquivo}</option>)}
                    {!bib.some(b => b.arquivo === x.arquivo) && <option value={x.arquivo}>{x.arquivo}</option>}
                  </select></label>
                <label className="au-ev-campo"><span>Ganho (dB)</span>
                  <input className="campo" type="number" step="1" min="-30" max="0" value={x.ganho_db} onChange={ev => mudarEv(i, { ganho_db: +ev.target.value })} /></label>
                <label className="au-ev-campo"><span>Função</span>
                  <input className="campo" maxLength={120} value={x.funcao || ""} onChange={ev => mudarEv(i, { funcao: ev.target.value })} /></label>
                <span className="au-ev-campo"><span>Início</span>
                  <span className={pl && pl.problema ? "au-erro" : "au-ev-inicio"}>{pl ? (pl.problema || `${num(pl.inicio_s, 2)} s`) : "—"}</span></span>
                <span className="au-ev-fim">
                  <button type="button" className="bt bt-icone bt-pequeno bt-fantasma" aria-label={`Ouvir ${x.arquivo}`} title="Ouvir" onClick={() => ouvir(x.arquivo)}><Play className="ico ico-p" /></button>
                  <button type="button" className="bt bt-icone bt-pequeno bt-fantasma" aria-label="Tirar este evento" title="Tirar" onClick={() => tirarEv(i)}><Trash2 className="ico ico-p" /></button>
                </span>
              </motion.li>
            );
          })}
        </motion.ul>
      ) : (
        <p className="texto-p au-nota">Nenhum evento ainda. Importe um efeito na Biblioteca de sons e use Evento ou Sugerir com moderação. O início do arquivo é recuado pelo tempo até o grande.</p>
      ))}
      <audio ref={player} hidden />

      <div className="au-pe">
        <button type="button" className="au-link-p" aria-expanded={bibAberta} aria-controls="au-bib" onClick={() => setBibAberta(!bibAberta)}>
          <Library className="ico ico-p" />Biblioteca de sons ({bib.length})
        </button>
        <button type="button" className="bt bt-pequeno au-empurra" onClick={() => tentar("salvar", () => gravar(ef, "Efeitos salvos no projeto."))}
          disabled={!!ocupado || !est} data-fn="so_efeitos_video">
          <Check className="ico ico-p" />{ocupado === "salvar" ? "Salvando…" : "Salvar efeitos"}
        </button>
      </div>
      {guias.length > 0 && <p className="texto-p au-nota">Última sugestão usou: {guias.join("; ")}</p>}

      <AnimatePresence initial={false}>
        {bibAberta && (
          <motion.div key="bib" id="au-bib" className="au-dobra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: reduzir ? 0 : 0.25 }}>
            <div className="au-bib">
              <p className="rotulo">Meus efeitos (pasta do projeto)</p>
              {bib.length ? (
                <ul className="linhas au-encaixe">
                  {bib.map(b => (
                    <li key={b.arquivo} className="linha">
                      <div className="linha-texto">
                        <p className="linha-titulo">{b.arquivo}</p>
                        <p className="linha-meta">{b.fonte || "sem fonte"} · {b.licenca || "sem licença"} · {b.impacto_s == null ? "grande não verificado" : `grande a ${num(b.impacto_s, 2)} s`}</p>
                      </div>
                      <div className="linha-fim">
                        <button type="button" className="bt bt-icone bt-pequeno bt-fantasma" aria-label={`Ouvir ${b.arquivo}`} title="Ouvir" onClick={() => ouvir(b.arquivo)}><Play className="ico ico-p" /></button>
                        {apagar === b.arquivo ? (
                          <>
                            <button type="button" className="bt bt-pequeno" onClick={() => remover(b.arquivo)} disabled={ocupado === "rm"}>{ocupado === "rm" ? "Removendo…" : "Sim, remover"}</button>
                            <button type="button" className="bt bt-pequeno bt-fantasma" onClick={() => setApagar("")}>Não</button>
                          </>
                        ) : (
                          <button type="button" className="bt bt-icone bt-pequeno bt-fantasma" aria-label={`Remover ${b.arquivo} da pasta de efeitos`} title="Remover" onClick={() => setApagar(b.arquivo)}><Trash2 className="ico ico-p" /></button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="texto-p">Nenhum efeito importado. Sem biblioteca autorizada, só entram sons que você importar com fonte e licença.</p>
              )}
              <div className="au-ef-imp">
                <label className="au-ev-campo"><span>Fonte</span>
                  <input className="campo" maxLength={200} value={fonte} onChange={ev => setFonte(ev.target.value)} placeholder="site, autor ou 'gravação própria'" /></label>
                <label className="au-ev-campo"><span>Licença</span>
                  <input className="campo" maxLength={120} value={lic} onChange={ev => setLic(ev.target.value)} placeholder="ex.: CC0, própria" /></label>
                <button type="button" className="bt bt-pequeno" onClick={() => arq.current && arq.current.click()} disabled={ocupado === "importar"}>
                  <Upload className="ico ico-p" />{ocupado === "importar" ? "Importando…" : "Importar efeito"}
                </button>
                <input ref={arq} type="file" accept="audio/*" hidden onChange={importar} aria-label="Arquivo do efeito" />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
