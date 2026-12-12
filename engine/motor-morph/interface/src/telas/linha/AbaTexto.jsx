// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useMemo, useRef, useState } from "react";
import { Clock, MessageSquare, Search, Scissors } from "lucide-react";
import DoisToques from "./DoisToques.jsx";
import { linhaApi, tc, virgula } from "./dados.js";

const BTS_PAUSA = [["0", "apagar"], ["200", "0,2 s"], ["500", "0,5 s"], ["", "devolver"]];

// texto da voz: editar o vídeo pela fala (as operações "palavras" e "pausas" da tela atual)
export default function AbaTexto({ x }) {
  const { id, e, ed, op, irPara, agulha, tocando, leg, setLeg, qps, avisar } = x;
  const [apagando, setApagando] = useState(false);
  const [denso, setDenso] = useState(true);
  const [busca, setBusca] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [achadas, setAchadas] = useState(() => new Set());
  const [pmax, setPmax] = useState("0,6");
  const [indo, setIndo] = useState(false);
  const lista = useRef(null);
  const tr = e.transcricao || { palavras: [], pausas: [] };
  const vic = (e.vicios || []).filter(i => tr.palavras[i] && !tr.palavras[i].riscada);
  const fazer = async (nome, args) => { setIndo(true); try { await op(nome, args); } finally { setIndo(false); } };

  // a lista inteira só é refeita quando o texto muda; a palavra falada agora é marcada à parte
  const corpo = useMemo(() => {
    const pausa = Object.fromEntries((tr.pausas || []).filter(p => !denso || p.original_ms >= 600 || p.alvo_ms != null).map(p => [p.depois_de, p]));
    const vs = new Set(e.vicios || []), pars = [];
    let atual = [];
    const fechar = () => { if (atual.length) pars.push(<p key={"p" + pars.length}>{atual}</p>); atual = []; };
    for (const w of tr.palavras) {
      const cls = "pal" + (w.riscada ? " cortada" : "") + (vs.has(w.i) && !w.riscada ? " vicio" : "") + (achadas.has(w.i) ? " achada" : "");
      atual.push(<button key={w.i} type="button" className={cls} data-i={w.i} title={w.ini != null ? tc(w.ini, qps) : "cortada"}>{w.t}</button>);
      const p = pausa[w.i];
      if (p) {
        fechar();
        const agora = p.agora_ms != null && Math.abs(p.agora_ms - p.original_ms) > 40 ? ` → agora ${virgula(p.agora_ms / 1000, 2)} s` : "";
        pars.push(
          <div key={"z" + p.depois_de} className="lt-pausa">
            <span className="pausa">pausa de {virgula(p.original_ms / 1000)} s{agora}</span>
            {BTS_PAUSA.map(([v, n]) => <button key={n} type="button" className="chip" data-p={p.depois_de} data-v={v} disabled={!ed || tr.velha}>{n}</button>)}
          </div>
        );
      } else if (/[.!?]$/.test(w.t)) fechar();
    }
    fechar();
    return pars;
  }, [tr, denso, e.vicios, achadas, qps, ed]);

  useEffect(() => {
    const el = lista.current;
    if (!el) return;
    const w = tr.palavras.find(y => !y.riscada && y.ini != null && y.ini <= agulha && agulha < y.fim);
    const ant = el.querySelector(".pal.agora");
    if (ant && (!w || ant.dataset.i !== String(w.i))) ant.classList.remove("agora");
    if (!w) return;
    const s = el.querySelector(`[data-i="${w.i}"]`);
    if (s && !s.classList.contains("agora")) { s.classList.add("agora"); if (tocando) s.scrollIntoView({ block: "nearest" }); }
  }, [agulha, tr, tocando, corpo]);

  const clique = ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.p != null) {
      const p = +b.dataset.p, v = b.dataset.v;
      fazer("pausas", v === "" ? { depois_de: p, devolver: true } : { depois_de: p, ate_ms: +v });
      return;
    }
    const w = tr.palavras.find(y => String(y.i) === b.dataset.i);
    if (!w) return;
    if (apagando) fazer("palavras", w.riscada ? { devolver: [w.i] } : { apagar: [w.i] });
    else if (w.ini != null) irPara(w.ini);
  };
  const ir = async ev => {
    ev.preventDefault();
    if (!busca.trim()) return;
    setBuscando(true);
    try {
      const r = await linhaApi(id, "achar", { texto: busca });
      if (!r || !r.achados || !r.achados.length) { avisar("Essa frase não é falada (ou já foi cortada).", "erro"); return; }
      irPara(r.achados[0].de);
      setAchadas(new Set(r.achados[0].palavras || []));
    } catch (er) { avisar(er.message || String(er), "erro"); } finally { setBuscando(false); }
  };
  const encurtar = () => {
    const s = parseFloat(String(pmax).replace(",", "."));
    // zero apagaria todas as pausas de uma vez; a tela atual nunca mandava zero
    if (!(s > 0)) { avisar("Escreva os segundos com número, por exemplo 0,6.", "erro"); return; }
    fazer("pausas", { maior_que_ms: Math.round(s * 1000), ate_ms: Math.round(s * 1000) });
  };
  const economia = vic.reduce((a, i) => a + ((tr.palavras[i].fim ?? 0) - (tr.palavras[i].ini ?? 0)), 0) / qps;
  const legenda = (
    <label className="marcar" data-fn="li_legenda"><input type="checkbox" checked={leg} onChange={ev => setLeg(ev.target.checked)} /> Mostrar a legenda (recalculada das palavras que sobraram)</label>
  );

  if (!tr.palavras.length) {
    return <div className="props-corpo"><p className="texto-p">A voz deste projeto não tem os tempos das palavras (etapa Tempos).</p>{legenda}</div>;
  }
  return (
    <div className="props-corpo">
      <form className="busca-frase" onSubmit={ir} data-fn="li_buscar_frase">
        <input type="search" className="campo campo-p" value={busca} onChange={ev => setBusca(ev.target.value)} placeholder="Buscar frase" aria-label="Buscar frase" />
        <button type="submit" className="bt bt-pequeno" data-fn="li_buscar_frase" disabled={buscando || !busca.trim()}><Search className="ico ico-p" />ir até lá</button>
      </form>
      {tr.velha && <p className="texto-p lt-pendencia">A voz foi refeita: a transcrição é velha e não comanda corte até refazer a etapa Tempos.</p>}
      <div className="prop">
        <div className="prop-cab"><span className="rotulo">Editar pela fala</span></div>
        <div className="fila">
          <button type="button" className="chip" data-fn="li_apagar_ao_clicar" aria-pressed={apagando} onClick={() => setApagando(!apagando)}
            title="Ligado: clicar numa palavra apaga aquele pedaço (e o vídeo acompanha)"><Scissors className="ico" />apagar ao clicar</button>
          <DoisToques className="chip" data-fn="li_vicios" disabled={!ed || !vic.length || indo} sim="Sim, tirar todos"
            pergunta={`Achei ${vic.length} vício(s) de fala (${vic.slice(0, 8).map(i => tr.palavras[i].t).join(", ")}). Economiza ~${virgula(economia)} s.`}
            title={vic.length ? "Tira os vícios de fala achados" : "Nenhum vício de fala achado"} aoConfirmar={() => fazer("palavras", { apagar: vic })}>
            <MessageSquare className="ico" />Tirar vícios ({vic.length})
          </DoisToques>
          <button type="button" className="chip" aria-pressed={!denso} onClick={() => setDenso(!denso)} title="Mostrar todas as pausas ou só as longas">
            {denso ? "só pausas longas" : "todas as pausas"}
          </button>
        </div>
        <div className="fila">
          <button type="button" className="chip" data-fn="li_pausas" disabled={!ed || tr.velha || indo} onClick={encurtar}><Clock className="ico" />Encurtar pausas</button>
          <span className="texto-p" aria-hidden="true">&gt;</span>
          <input type="text" inputMode="decimal" className="campo campo-p campo-num" value={pmax} onChange={ev => setPmax(ev.target.value)} aria-label="Pausas maiores que, em segundos" />
          <span className="texto-p">s</span>
          <DoisToques className="bt bt-fantasma bt-pequeno" data-fn="li_pausas" disabled={!ed || indo} sim="Sim, devolver" pergunta="Devolver todas as palavras riscadas?"
            aoConfirmar={() => fazer("palavras", { tudo: true })}>Devolver tudo</DoisToques>
        </div>
        <p className="texto-p">{apagando ? "clicar numa palavra apaga aquele pedaço" : "clicar numa palavra leva a agulha até ela"}</p>
      </div>
      <div ref={lista} className={"transcricao" + (apagando ? " pode-apagar" : "")} aria-label="Texto da voz" role="group" onClick={clique}>{corpo}</div>
      {legenda}
    </div>
  );
}
