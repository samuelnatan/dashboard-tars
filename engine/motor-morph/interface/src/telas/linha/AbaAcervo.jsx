// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { Eye, FileUp, Search } from "lucide-react";
import { hrefDe } from "../../rota.js";
import DoisToques from "./DoisToques.jsx";
import { julgarMaterial } from "../cenas/dados.js";
import { bancosDe, buscarMaterial, montarDeNovo, trocarCenaArquivo, usarMaterial, virgula } from "./dados.js";

// trocar a mídia de uma cena (bancos ou arquivo meu) e as mídias do projeto para arrastar sobre um clipe
export default function AbaAcervo({ x }) {
  const { id, e, seq, sel, prim, ed, op, regravar, avisar, qps } = x;
  const c = seq.clipes.find(y => y.id === prim) || seq.clipes.find(y => sel.has(y.id) && (y.origem || {}).cena != null);
  const n = c && (c.origem || {}).cena != null ? c.origem.cena : null;
  const m = n != null ? ((e.pecas || {}).midias || {})[n] || {} : {};
  const bancos = bancosDe(e);
  const [banco, setBanco] = useState(() => (bancos.find(y => y.chave) || bancos[0] || {}).id || "");
  const [q, setQ] = useState("");
  const [video, setVideo] = useState(m.meio === "video");
  const [cands, setCands] = useState(null);
  const [esc, setEsc] = useState(null);
  const [conf, setConf] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [arquivo, setArquivo] = useState(null);
  const [base, setBase] = useState(n);
  const [juizo, setJuizo] = useState(null);
  const [julgando, setJulgando] = useState(false);
  const arqRef = useRef(null);
  if (base !== n) { setBase(n); setCands(null); setJuizo(null); setEsc(null); setArquivo(null); setVideo(m.meio === "video"); }
  const b = bancos.find(y => y.id === banco), des = !ed || n == null;
  const cp = seq.clipes.find(y => y.id === prim);

  const buscar = async ev => {
    ev.preventDefault();
    if (des || !q.trim() || (b && !b.chave)) return;
    setBuscando(true); setEsc(null); setJuizo(null);
    try { setCands((await buscarMaterial(banco, q, video)) || []); }
    catch (er) { avisar(er.message || String(er), "erro"); }
    finally { setBuscando(false); }
  };
  // o servidor recusa com o motivo (projeto em produção, Claude Code ausente); o aviso mostra como veio
  const julgar = async () => {
    setJulgando(true); setJuizo(null);
    try { setJuizo(await julgarMaterial(id, n, cands) || []); }
    catch (er) { avisar(er.message || String(er), "erro"); }
    finally { setJulgando(false); }
  };
  const trocar = async (fazer, msg) => {
    try {
      await fazer();
      await montarDeNovo(id);
      setCands(null); setEsc(null); setArquivo(null);
      await regravar(msg);
    } catch (er) { avisar(er.message || String(er), "erro"); }
  };

  return (
    <div className="props-corpo">
      <div className="prop" data-fn="li_trocar_midia">
        <div className="prop-cab">
          <span className="rotulo">Trocar a mídia</span>
          <span className="texto-p">{n != null ? `Cena ${n + 1}${m.descricao ? " · " + m.descricao : ""}` : "nenhuma cena escolhida"}</span>
        </div>
        {n == null && <p className="texto-p">Clique numa cena da trilha de vídeo para trocar a mídia dela.</p>}
        <div className="chips bancos" role="group" aria-label="Banco de mídia">
          {bancos.map(y => (
            <button key={y.id} type="button" className="chip" aria-pressed={banco === y.id} onClick={() => setBanco(y.id)}>{y.nome}{y.chave ? "" : " (sem chave)"}</button>
          ))}
        </div>
        {b && !b.chave && (
          <p className="texto-p lt-pendencia">{b.nome} está sem chave neste PC: cole a chave em <a href={hrefDe("/conexoes")}>Conexões</a> ou escolha outro banco.</p>
        )}
        <form className="busca-frase" onSubmit={buscar}>
          <input type="search" className="campo campo-p" value={q} onChange={ev => setQ(ev.target.value)} disabled={des}
            placeholder="o que procurar (em inglês acha mais)" aria-label="o que procurar (em inglês acha mais)" />
          <button type="submit" className="bt bt-pequeno bt-icone" disabled={des || buscando || !q.trim() || (b && !b.chave)}
            aria-label="Procurar no banco" title="Procurar no banco"><Search className="ico ico-p" /></button>
        </form>
        <label className="marcar"><input type="checkbox" checked={video} onChange={ev => setVideo(ev.target.checked)} disabled={des} /> procurar vídeo (desmarcado: foto)</label>
      </div>
      {buscando && <p className="texto-p" role="status">Buscando…</p>}
      {cands && !cands.length && <p className="texto-p">Nada achado.</p>}
      {cands && cands.length > 0 && (
        <>
          <div className="acervo-grade" role="group" aria-label="Opções achadas">
            {cands.map((y, k) => {
              const info = [y.autor, y.licenca].filter(Boolean).join(" · ");
              return (
                <button key={k} type="button" className="lt-cand" aria-pressed={esc === k} onClick={() => setEsc(k)}
                  aria-label={`Opção ${k + 1}${info ? " · " + info : ""}`} title={info || `Opção ${k + 1}`}>
                  <img src={y.miniatura} alt="" loading="lazy" />
                </button>
              );
            })}
          </div>
          <label className="marcar"><input type="checkbox" checked={conf} onChange={ev => setConf(ev.target.checked)} /> conferi a origem e os termos de uso do material</label>
          <DoisToques data-fn="li_trocar_midia" disabled={des || esc == null || !conf} sim="Sim, trocar na placa"
            pergunta={`Trocar a mídia da cena ${n + 1} e montar de novo? Usa a placa de vídeo (só esta cena é refeita).`}
            title={esc == null ? "Escolha uma opção" : !conf ? "Marque que conferiu a origem e os termos" : "Usa esta opção na cena"}
            aoConfirmar={() => trocar(() => usarMaterial(id, n, cands[esc]), `Cena ${n + 1} trocada.`)}>Usar a opção escolhida</DoisToques>
        </>
      )}
      <button type="button" className="bt bt-pequeno" data-fn="li_trocar_midia_tela" onClick={julgar} disabled={des || !cands || !cands.length || julgando}
        title={cands && cands.length ? "A IA olha as opções achadas e diz o que viu em cada uma (usa o Claude Code)" : "Procure no banco primeiro"}>
        <Eye className="ico ico-p" />{julgando ? "A IA está olhando…" : "O que a IA viu em cada opção"}
      </button>
      {juizo && (
        <ul className="linhas" aria-label="O que a IA viu em cada opção">
          {juizo.map((j, k) => (
            <li key={k} className="linha"><div className="linha-texto">
              <div className="linha-titulo">Opção {j.i + 1} · {{ certo: "encaixa na cena", generico: "genérica", errado: "não encaixa" }[j.encaixe] || j.encaixe} · qualidade {j.qualidade}</div>
              <div className="linha-meta">{[j.observado, [].concat(j.problemas || []).join("; ")].filter(Boolean).join(" · ") || "sem observação"}</div>
            </div></li>
          ))}
        </ul>
      )}
      <input ref={arqRef} type="file" accept="image/*,video/*" hidden aria-label="Escolher um arquivo meu"
        onChange={ev => { setArquivo(ev.target.files[0] || null); ev.target.value = ""; }} />
      <button type="button" className="bt bt-pequeno" data-fn="li_trocar_midia" disabled={des} onClick={() => arqRef.current && arqRef.current.click()}
        title="Uma imagem (JPG, PNG, WEBP) ou um vídeo seu; o lugar e o tempo do clipe ficam"><FileUp className="ico ico-p" />Usar um arquivo meu</button>
      {arquivo && (
        <DoisToques data-fn="li_trocar_midia" disabled={des} sim="Sim, trocar na placa"
          pergunta={`Trocar a cena ${n + 1} por "${arquivo.name}" e montar de novo? Usa a placa de vídeo (só esta cena é refeita).`}
          aoConfirmar={() => trocar(() => trocarCenaArquivo(id, n, arquivo), "Cena trocada pelo seu arquivo.")}>Trocar pelo meu: {arquivo.name}</DoisToques>
      )}
      <details className="lt-acervo">
        <summary className="rotulo">Mídias deste projeto</summary>
        <p className="texto-p">Arraste uma mídia sobre um clipe do mesmo tipo para trocar (tempo e ajustes ficam), ou selecione o clipe e use o botão.</p>
        <ul className="linhas">
          {Object.entries(e.documento.acervo || {}).map(([mid, it]) => (
            <li key={mid} className="linha" draggable={it.tipo !== "som"} onDragStart={ev => ev.dataTransfer.setData("text/x-midia", mid)}>
              <div className="linha-texto">
                <div className="linha-titulo">{String(it.caminho || it.som || mid).split("/").pop()}</div>
                <div className="linha-meta">{it.tipo}{it.quadros ? " · " + virgula(it.quadros / qps) + " s" : ""}</div>
              </div>
              {it.tipo !== "som" && (
                <button type="button" className="bt bt-fantasma bt-pequeno" disabled={!ed || !cp} onClick={() => op("editar", { clipe: cp.id, midia: mid })}
                  title={cp ? "Troca a mídia do clipe selecionado (tempo e ajustes ficam)" : "Selecione um clipe primeiro"}>Usar no clipe</button>
              )}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
