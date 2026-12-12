// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import { FileText, SlidersHorizontal, Trash2, Upload } from "lucide-react";
import Janela from "../../casco/Janela.jsx";
import { useAvisar } from "../../casco/avisos.jsx";
import { configurar } from "../../projeto.js";
import { fmt } from "../projeto/comum.js";
import { autoGuias, lerGuias } from "./dados.js";

function JanelaGuias({ g, gErro, aoTentar, e, ref0, usados, salvando, aoSalvar, aoFechar }) {
  const [refs, setRefs] = useState(ref0.refs || []);
  const [diretor, setDiretor] = useState(ref0.diretor || "");
  const auto = autoGuias(e);
  const opc = (g && g.opcionais) || [];
  const alternar = k => setRefs(l => (l.includes(k) ? l.filter(x => x !== k) : [...l, k]));
  return (
    <Janela titulo="Guias de direção" aoFechar={aoFechar} pe={(
      <>
        <button type="button" className="bt bt-fantasma" onClick={aoFechar}>Fechar</button>
        <button type="button" className="bt bt-principal" disabled={!g || salvando} onClick={() => aoSalvar({ ...ref0, diretor: diretor || null, refs })}>
          {salvando ? "Salvando…" : "Salvar guias"}</button>
      </>
    )}>
      <div className="dv-janela">
        {!g ? (gErro ? (
          <div role="alert"><p className="texto-p dica-erro">Não deu para ler os guias: {gErro}</p>
            <button type="button" className="bt bt-pequeno" onClick={aoTentar}>Tentar de novo</button></div>
        ) : <p className="texto-p" role="status">Carregando os guias…</p>) : (
          <>
            <p className="texto-p">Cada guia é lido na hora da pasta de origem e entra no pedido do diretor só quando a sua escolha pede.</p>
            <p className="rotulo">Automáticos</p>
            <div className="linhas">
              {(g.guias || []).filter(x => !opc.includes(x.id)).map(x => {
                const entra = auto[x.id] && x.existe;
                return (
                  <div key={x.id} className="linha">
                    <div className="linha-texto"><p className="linha-titulo">{x.funcao} · {x.nome}</p>
                      <p className="linha-meta">{x.quando}{x.existe ? "" : " · arquivo não encontrado"}</p></div>
                    <span className={entra ? "selo selo-ok" : "selo selo-breve"}>{entra ? "entra agora" : "não entra"}</span>
                  </div>
                );
              })}
            </div>
            <p className="rotulo">Referências opcionais</p>
            {(g.guias || []).filter(x => opc.includes(x.id)).map(x => (
              <label key={x.id} className="dv-chave"><span>{x.nome}{x.existe ? "" : " · arquivo não encontrado"}</span>
                <input type="checkbox" checked={refs.includes(x.id)} disabled={!x.existe} onChange={() => alternar(x.id)} /></label>
            ))}
            <label className="dv-cg"><span className="rotulo">Referência de diretor (só a escolhida entra)</span>
              <select className="campo" value={diretor} onChange={ev => setDiretor(ev.target.value)}>
                <option value="">Nenhuma</option>
                {(g.diretores || []).map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
              </select></label>
            {usados && (
              <>
                <p className="rotulo">Usados na última direção ({usados.quando})</p>
                <ul className="dv-usados">
                  {(usados.guias || []).map((x, i) => (
                    <li key={i} className="texto-p">{x.funcao} · {x.nome}{x.versao ? ` · versão ${x.versao}` : ""}{x.truncado ? " · início do guia" : ""}
                      {x.erro && <span className="dica-erro"> · {x.erro}</span>}</li>
                  ))}
                </ul>
              </>
            )}
            <p className="texto-p">Vale na próxima vez que o storyboard for preparado.</p>
          </>
        )}
      </div>
    </Janela>
  );
}

export default function Guias({ id, p, sb, bloqueado, aoMudou }) {
  const avisar = useAvisar();
  const e = p.entrada || {};
  const ref = { diretor: null, refs: [], guia_md: "", guia_md_nome: "", ...(e.direcao_ref || {}) };
  const [g, setG] = useState(null);
  const [gErro, setGErro] = useState("");
  const [janela, setJanela] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [tirar, setTirar] = useState(false);
  const [escopo, setEscopo] = useState((e.camera || {}).escopo || "");
  const arq = useRef(null);

  const lerG = useCallback(async () => {
    try { setG(await lerGuias()); setGErro(""); } catch (er) { setGErro(er.message || String(er)); }
  }, []);
  useEffect(() => { lerG(); }, [lerG]);

  const gravar = async (nome, campos, ok) => {
    setOcupado(nome);
    try { await configurar(id, campos); avisar(ok); await aoMudou(); return true; }
    catch (er) { avisar(er.message, "erro"); return false; }
    finally { setOcupado(""); }
  };
  const usarMd = async ev => {
    const f = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (!f) return;
    let t;
    try { t = await f.text(); } catch (er) { avisar("Não deu para ler o arquivo: " + er.message, "erro"); return; }
    // o pedido do diretor tem limite: entra só o começo de um guia muito longo
    if (t.length > 20000) { avisar(`O guia tem ${fmt(t.length)} caracteres; entram os primeiros 20.000.`); t = t.slice(0, 20000); }
    gravar("md", { direcao_ref: { ...ref, guia_md: t, guia_md_nome: f.name } }, "Guia .md em uso.");
  };
  const salvarEscopo = () => {
    if (escopo === ((e.camera || {}).escopo || "")) return;
    gravar("escopo", { camera: { ...(e.camera || {}), escopo } }, "Universo das cenas salvo.");
  };

  return (
    <section className="cartao compacto" data-fn="pr_guias_direcao">
      <div className="cartao-cab"><span className="rotulo">Guias de direção</span><FileText className="ico ico-p" /></div>
      {ref.guia_md ? (
        <>
          <div className="dv-guia"><FileText className="ico ico-p" /><span className="reticencias">{ref.guia_md_nome || "guia .md"}</span><span className="selo selo-ok">em uso</span></div>
          <p className="texto-p">Guia próprio · {fmt(ref.guia_md.length)} caracteres</p>
        </>
      ) : <p className="texto-p">Nenhum guia próprio: valem os guias automáticos.</p>}
      <div className="fila">
        <button type="button" className="bt bt-pequeno" onClick={() => setJanela(true)}><SlidersHorizontal className="ico ico-p" />Configurar guias de direção</button>
        <button type="button" className="bt bt-pequeno" onClick={() => arq.current && arq.current.click()} disabled={bloqueado || !!ocupado}>
          <Upload className="ico ico-p" />{ocupado === "md" ? "Enviando…" : "Usar guia .md"}</button>
        <input ref={arq} type="file" accept=".md,.txt" hidden onChange={usarMd} aria-label="Escolher o guia .md" />
        {ref.guia_md && (tirar ? (
          <span className="fila" role="group" aria-label="Confirmar a remoção do guia">
            <button type="button" className="bt bt-pequeno dv-perigo" disabled={!!ocupado}
              onClick={async () => { if (await gravar("tirar", { direcao_ref: { ...ref, guia_md: "", guia_md_nome: "" } }, "Guia removido.")) setTirar(false); }}>
              {ocupado === "tirar" ? "Removendo…" : "Sim, remover"}</button>
            <button type="button" className="bt bt-fantasma bt-pequeno" onClick={() => setTirar(false)}>Não</button>
          </span>
        ) : (
          <button type="button" className="bt bt-fantasma bt-pequeno dv-perigo" onClick={() => setTirar(true)} disabled={bloqueado}>
            <Trash2 className="ico ico-p" />Remover o guia</button>
        ))}
      </div>
      {gErro && (
        <div className="dv-erro" role="alert"><span className="texto-p dica-erro">Não deu para ler os guias: {gErro}</span>
          <button type="button" className="bt bt-fantasma bt-pequeno" onClick={lerG}>Tentar de novo</button></div>
      )}

      <div className="dv-sep" aria-hidden="true" />
      <label className="dv-cg">
        <span className="dv-cg-cab"><span className="rotulo">Referência de diretor</span><span className="texto-p">só a escolhida entra</span></span>
        <select className="campo" value={ref.diretor || ""} disabled={!g || !!ocupado || bloqueado}
          onChange={ev => gravar("diretor", { direcao_ref: { ...ref, diretor: ev.target.value || null } }, "Referência de diretor salva.")}>
          <option value="">Nenhuma</option>
          {((g && g.diretores) || []).map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
        </select>
      </label>
      <label className="dv-cg"><span className="rotulo">Universo das cenas</span>
        <textarea className="campo" rows={2} maxLength={400} placeholder="Cores, ambientes, objetos, atmosfera…" value={escopo}
          onChange={ev => setEscopo(ev.target.value)} onBlur={salvarEscopo} disabled={bloqueado} /></label>
      <p className="texto-p" role="status">{ocupado ? "Salvando…" : "Vale na próxima vez que o storyboard for preparado."}</p>

      <AnimatePresence>
        {janela && (
          <JanelaGuias key="guias" g={g} gErro={gErro} aoTentar={lerG} e={e} ref0={ref} usados={sb && sb.guias} salvando={ocupado === "guias"}
            aoFechar={() => setJanela(false)}
            aoSalvar={async novo => { if (await gravar("guias", { direcao_ref: novo }, "Guias salvos.")) setJanela(false); }} />
        )}
      </AnimatePresence>
    </section>
  );
}
