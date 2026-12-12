// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeft, Eye, Info, Scale, Search, Upload, X } from "lucide-react";
import { useAvisar } from "../../casco/avisos.jsx";
import { hrefDe } from "../../rota.js";
import { CASCATA, ITEM, seg } from "../projeto/comum.js";
import { ENCAIXE, PROV, buscarMaterial, durDe, julgarMaterial, melhorDe, nCena, nomeProv, trocarCena } from "./dados.js";
import MaterialDetalhe from "./MaterialDetalhe.jsx";

// selecionar o material de uma cena: busca nos bancos, juiz visual, origem e licença
export default function Material({ id, c, q0, aoVoltar, aoUsado }) {
  const avisar = useAvisar();
  const [q, setQ] = useState(q0 != null ? q0 : (c.busca || [])[0] || "");
  const [buscado, setBuscado] = useState("");
  const [prov, setProv] = useState("pexels");
  const [video, setVideo] = useState(c.meio !== "foto");
  const [orient, setOrient] = useState("landscape");
  const [durOk, setDurOk] = useState(true);
  const [licOk, setLicOk] = useState(true);
  const [res, setRes] = useState(null);
  const [sel, setSel] = useState(null);
  const [aval, setAval] = useState({});
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [quando, setQuando] = useState("");
  const [julgando, setJulgando] = useState("");
  const [enviando, setEnviando] = useState(false);
  const vivo = useRef(true), campo = useRef(null), arq = useRef(null);
  useEffect(() => { vivo.current = true; if (campo.current) campo.current.focus(); return () => { vivo.current = false; }; }, []);
  const dur = durDe(c);

  const buscar = async (mud = {}) => {
    const o = { provedor: prov, q, video, orient, ...mud };
    setCarregando(true); setErro("");
    try {
      const r = await buscarMaterial(o);
      if (!vivo.current) return;
      setRes(Array.isArray(r) ? r : []); setSel(null); setAval({}); setBuscado(o.q); setQuando(new Date().toLocaleString("pt-BR"));
    } catch (e) { if (!vivo.current) return; setErro(e.message || String(e)); setRes(null); }
    setCarregando(false);
  };
  const vis = (res || []).map((x, i) => [x, i]).filter(([x]) => (!durOk || x.meio !== "video" || !x.duracao || x.duracao >= dur)
    && (!licOk || (x.licenca && x.reuso !== false)));
  const s = res && sel != null ? res[sel] : null;

  const julgar = async (modo, itens) => {
    setJulgando(modo);
    try {
      const r = (await julgarMaterial(id, c.n, itens.map(([x]) => x))) || [];
      if (!vivo.current) return;
      const novo = {};
      r.forEach(v => { if (itens[v.i]) novo[itens[v.i][1]] = v; });
      setAval(a => ({ ...a, ...novo }));
      if (modo === "comparar") { const m = melhorDe(r); if (m && m.encaixe !== "errado" && itens[m.i]) setSel(itens[m.i][1]); }
    } catch (e) { avisar(e.message, "erro"); }
    if (vivo.current) setJulgando("");
  };
  const proprio = async f => {
    if (arq.current) arq.current.value = "";
    if (!f) return;
    setEnviando(true);
    try { await trocarCena(id, c.n, f); avisar(`Cena ${c.n + 1} trocada. Na Produção, Retomar refaz só as cenas trocadas.`); aoUsado(c.n); }
    catch (e) { avisar(`Cena ${c.n + 1}: ${e.message}`, "erro"); if (vivo.current) setEnviando(false); }
  };
  const pedeConexao = /chave|pendente|desligado/i.test(erro);
  const nota = carregando ? "Buscando…" : erro ? erro : res
    ? `${res.length} resultado(s) de ${nomeProv(prov)} para “${buscado}”${vis.length < res.length ? ` · ${res.length - vis.length} escondido(s) pelos filtros` : ""}.`
    : "Nenhuma busca feita nesta cena ainda.";

  return (
    <section className="cn-mat" aria-label={`Trocar a mídia da cena ${c.n + 1}`} data-fn="pr_buscar_materiais">
      <div className="cartao compacto cn-mat-esq">
        <nav className="cn-migalha texto-p" aria-label="Caminho">
          <button type="button" className="cn-link" onClick={aoVoltar}>Cenas e materiais</button><span aria-hidden="true">›</span>
          <span>Cena {nCena(c.n)}</span><span aria-hidden="true">›</span><strong>Buscar</strong>
        </nav>
        <p className="texto-p reticencias" title={c.fala}>Fala: {c.fala}</p>
        <div className="cn-busca">
          <label className="cn-oculto" htmlFor="cn-mat-q">O que procurar</label>
          <input ref={campo} id="cn-mat-q" className="campo" value={q} placeholder="O que procurar (em inglês funciona melhor)"
            onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !carregando) buscar(); }} />
          <button type="button" className="bt bt-fantasma bt-icone" aria-label="Limpar" title="Limpar"
            onClick={() => { setQ(""); if (campo.current) campo.current.focus(); }}><X className="ico" /></button>
          <button type="button" className="bt bt-principal" disabled={carregando} onClick={() => buscar()}><Search className="ico" />{carregando ? "Buscando…" : "Buscar"}</button>
        </div>
        <div className="cn-provs" role="group" aria-label="Onde procurar">
          <button type="button" className="chip" disabled={enviando} onClick={() => arq.current && arq.current.click()}><Upload className="ico" />Meus arquivos</button>
          {PROV.map(([k, n]) => (
            <button key={k} type="button" className={"chip" + (prov === k ? " ativo" : "")} aria-pressed={prov === k} disabled={carregando}
              onClick={() => { setProv(k); buscar({ provedor: k }); }}>{n}</button>
          ))}
        </div>
        <div className="cn-filtros-mat">
          <label className="cn-campo">Tipo
            <select className="campo" value={video ? "1" : "0"} onChange={e => { const v = e.target.value === "1"; setVideo(v); if (res) buscar({ video: v }); }}>
              <option value="1">Vídeo</option><option value="0">Foto</option></select></label>
          <label className="cn-campo" title="Pexels filtra fotos e vídeos; Pixabay só fotos; os outros bancos não filtram">Orientação
            <select className="campo" value={orient} onChange={e => { const v = e.target.value; setOrient(v); if (res) buscar({ orient: v }); }}>
              <option value="landscape">Horizontal</option><option value="portrait">Vertical</option></select></label>
          <label className="cn-campo">Duração
            <select className="campo" value={durOk ? "1" : "0"} onChange={e => setDurOk(e.target.value === "1")}>
              <option value="1">Duração suficiente</option><option value="0">Qualquer duração</option></select></label>
          <label className="cn-campo">Licença
            <select className="campo" value={licOk ? "1" : "0"} onChange={e => setLicOk(e.target.value === "1")}>
              <option value="1">Licença compatível</option><option value="0">Todas as licenças</option></select></label>
        </div>
        <p className={"cn-nota" + (erro ? " cn-erro" : "")} role={erro ? "alert" : "status"} aria-live="polite">
          <Info className="ico ico-p" />{nota}{pedeConexao && <a href={hrefDe("/conexoes")}>Configurar conexão</a>}
        </p>
        {vis.length > 0 && (
          <motion.div key={quando} className="cn-res" variants={CASCATA} initial="hidden" animate="show">
            {vis.map(([x, i]) => (
              <motion.button key={i} variants={ITEM} type="button" className={"cn-cand" + (sel === i ? " ativo" : "")} aria-pressed={sel === i} onClick={() => setSel(i)}>
                <span className="cn-cand-img">
                  <img src={x.miniatura} alt="" loading="lazy" />
                  {x.duracao ? <span className="mini-duracao">{seg(x.duracao)}</span> : null}
                  {aval[i] && <span className="selo cn-juiz">{ENCAIXE[aval[i].encaixe] || String(aval[i].encaixe)}</span>}
                </span>
                <span className="cn-cand-t reticencias">{x.titulo || x.autor || "Sem título"}</span>
              </motion.button>
            ))}
          </motion.div>
        )}
        {res && !vis.length && !carregando && (
          <div className="vazio cn-vazio"><h3>Nada para mostrar</h3><p>Tente outras palavras (em inglês acha mais), outro banco, ou solte os filtros de duração e licença.</p></div>
        )}
      </div>

      <aside className="cartao compacto cn-mat-dir" aria-label="Pré-visualização e detalhes">
        <h3 className="titulo-secao">Pré-visualização e detalhes</h3>
        <MaterialDetalhe key={sel == null ? "nada" : `${quando}-${sel}`} id={id} c={c} s={s} a={sel != null ? aval[sel] : null} quando={quando} aoUsado={aoUsado} />
        <div className="cn-acoes-mat">
          <button type="button" className="bt bt-pequeno" disabled={!vis.length || !!julgando} title="O juiz visual (usa a IA) avalia até 6 resultados e marca o melhor"
            onClick={() => julgar("comparar", vis.slice(0, 6))}><Scale className="ico ico-p" />{julgando === "comparar" ? "Comparando…" : "Comparar alternativas"}</button>
          <button type="button" className="bt bt-pequeno" disabled={!s || !!julgando} title="O juiz visual (usa a IA) confere este material"
            onClick={() => julgar("verificar", [[s, sel]])}><Eye className="ico ico-p" />{julgando === "verificar" ? "Verificando…" : "Verificar material"}</button>
          <button type="button" className="bt bt-pequeno" disabled={enviando} onClick={() => arq.current && arq.current.click()}>
            <Upload className="ico ico-p" />{enviando ? "Enviando…" : "Usar arquivo próprio"}</button>
        </div>
        <input ref={arq} type="file" accept="image/*,video/*" hidden aria-label={`Arquivo para a cena ${c.n + 1}`} onChange={e => proprio(e.target.files[0])} />
      </aside>

      <div className="cn-mat-pe">
        <button type="button" className="bt" onClick={aoVoltar}><ArrowLeft className="ico" />Voltar às cenas</button>
        <button type="button" className="bt bt-fantasma" onClick={aoVoltar}>Cancelar busca</button>
      </div>
    </section>
  );
}
