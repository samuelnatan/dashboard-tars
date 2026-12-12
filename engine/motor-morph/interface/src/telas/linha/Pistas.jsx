// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { altura, arq, classeClipe, dica, editavel, etiquetas, fixar, fonteDe, midiaDe, picosDe, pronto, qpsDe, seqDe, tc, totalDe, virgula } from "./dados.js";
import { IMA_PX, aparar, imantar, mover } from "./regras.js";

const PASSOS = [1, 2, 5, 10, 15, 30, 60, 150, 300, 600, 900, 1800, 3600, 9000, 18000];

// a régua desenha só o trecho que aparece: numa narração longa seriam milhares de marcas
function Regua({ roloRef, ppq, T, qps, marcadores }) {
  const [vis, setVis] = useState([0, 2000]);
  useEffect(() => {
    const r = roloRef.current;
    if (!r) return undefined;
    let raf = 0;
    const ler = () => { raf = 0; setVis([r.scrollLeft, r.scrollLeft + r.clientWidth]); };
    const pedir = () => { if (!raf) raf = requestAnimationFrame(ler); };
    ler();
    r.addEventListener("scroll", pedir);
    window.addEventListener("resize", pedir);
    return () => { r.removeEventListener("scroll", pedir); window.removeEventListener("resize", pedir); cancelAnimationFrame(raf); };
  }, [roloRef]);
  const p = PASSOS.find(x => x * ppq >= 80) || PASSOS[PASSOS.length - 1];
  const de = Math.max(0, Math.floor(vis[0] / ppq / p) * p), ate = Math.min(T, vis[1] / ppq), marcas = [];
  for (let f = de; f <= ate; f += p) marcas.push(<span key={f} style={{ left: f * ppq }}>{tc(f, qps, p < qps)}</span>);
  return (
    <div className="regua lt-regua" style={{ "--menor": (p / 5) * ppq + "px" }} title="Clique para mover a agulha">
      {marcas}
      {marcadores.map((m, i) => <i key={i} className="marcador" style={{ left: m.quadro * ppq }} />)}
    </div>
  );
}

function Fita({ id, mi, w, h }) {
  const ms = mi.minis || [];
  if (!ms.length || w < 14) return null;
  const n = Math.max(1, Math.min(ms.length, Math.floor(w / Math.max(24, ((h - 6) * 16) / 9))));
  return (
    <span className="lt-fita" aria-hidden="true">
      {Array.from({ length: n }, (_, k) => <img key={k} src={arq(id, ms[Math.floor((k * ms.length) / n)])} alt="" loading="lazy" decoding="async" />)}
    </span>
  );
}

// as pistas e os gestos: prevê com as regras, manda UMA operação ao soltar (um gesto = um passo de desfazer)
export default function Pistas({ id, e, ppq, alt, leg, sel, ferr, mot, bloco, onda, roloRef, agEl, retRef, rotRef, acoes }) {
  const trilhoRef = useRef(null), imaRef = useRef(null), gRef = useRef(null), ultimoRef = useRef(null), pend = useRef(null);
  const seq = seqDe(e), qps = qpsDe(e), ed = editavel(e), pc = e.pecas || {};
  const T = totalDe(e) + qps * 5, W = Math.ceil(T * ppq);
  const blocos = pc.blocos || [], motions = pc.motions || [];
  const rasc = e.proposta && !e.proposta.vencida ? e.proposta.rascunho || [] : [];
  const A = () => acoes.current;
  const clipe = cid => seq.clipes.find(c => c.id === cid);
  const trilha = tid => seq.trilhas.find(t => t.id === tid);

  // o que foi arrastado à mão volta a seguir o servidor (o React não mexe no que não mudou)
  const repor = () => {
    const tr = trilhoRef.current;
    if (!tr) return;
    tr.querySelectorAll(".lt-mexido").forEach(el => {
      const c = seq.clipes.find(y => y.id === el.dataset.c);
      el.classList.remove("lt-mexido", "nao");
      el.style.transform = "";
      if (c) { el.style.left = c.inicio * ppq + "px"; el.style.width = Math.max(2, c.dur * ppq) + "px"; }
    });
  };
  useLayoutEffect(() => { repor(); }, [e, ppq]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const r = roloRef.current;
    if (!r) return undefined;
    let zf = 1, zx = 0, zr = 0;
    const roda = ev => {
      // vários giros da roda num quadro da tela viram um zoom só
      if (ev.ctrlKey || ev.metaKey) {
        ev.preventDefault();
        zf *= ev.deltaY < 0 ? 1.2 : 1 / 1.2; zx = ev.clientX - r.getBoundingClientRect().left;
        if (!zr) zr = requestAnimationFrame(() => { zr = 0; const f = zf; zf = 1; acoes.current.zoomPor(f, zx); });
        return;
      }
      if (ev.altKey) { ev.preventDefault(); acoes.current.mudarAlt(ev.deltaY < 0 ? 6 : -6); return; }
      if (!ev.shiftKey && Math.abs(ev.deltaY) > Math.abs(ev.deltaX)) { ev.preventDefault(); r.scrollLeft += ev.deltaY; }
    };
    r.addEventListener("wheel", roda, { passive: false });
    return () => { r.removeEventListener("wheel", roda); cancelAnimationFrame(zr); };
  }, [roloRef, acoes]);

  const quadroEm = cx => (cx - trilhoRef.current.getBoundingClientRect().left) / ppq;
  const alvosIma = fora => {
    const out = [{ px: A().agRef.current * ppq, tipo: "agulha" }, { px: 0, tipo: "inicio" }];
    for (const c of seq.clipes) if (!fora.has(c.id)) out.push({ px: c.inicio * ppq, tipo: "borda" }, { px: (c.inicio + c.dur) * ppq, tipo: "borda" });
    for (const m of seq.marcadores || []) out.push({ px: m.quadro * ppq, tipo: "marcador" });
    return out;
  };
  const mostrarIma = px => { const l = imaRef.current; if (!l) return; l.hidden = px == null; if (px != null) l.style.transform = `translateX(${px}px)`; };
  const rotulo = (txt, cx, cy) => { const r = rotRef.current; if (!r) return; r.hidden = !txt; if (txt) { r.textContent = txt; fixar(r, cx, cy); } };
  const comecar = g => { gRef.current = g; A().gestoRef.current = true; };
  const limpar = () => {
    gRef.current = null; A().gestoRef.current = false; mostrarIma(null); rotulo("");
    if (retRef.current) retRef.current.hidden = true;
    if (trilhoRef.current) trilhoRef.current.querySelectorAll(".lt-marcado").forEach(el => el.classList.remove("lt-marcado"));
  };

  const noClipe = (ev, el) => {
    const c = clipe(el.dataset.c), a = A();
    if (!c) return;
    if (ferr === "lamina") {
      const f = Math.round(quadroEm(ev.clientX)), ag = a.agRef.current;
      a.op("dividir", { clipe: c.id, quadro: a.ima && Math.abs(f - ag) * ppq < IMA_PX ? Math.round(ag) : f });
      return;
    }
    if (ev.ctrlKey || ev.metaKey) {
      const s = new Set(sel);
      if (s.has(c.id)) s.delete(c.id); else s.add(c.id);
      ultimoRef.current = c.id; a.selecionar(s, c.id);
      return;
    }
    const p = ultimoRef.current && clipe(ultimoRef.current);
    if (ev.shiftKey && p && p.trilha === c.trilha) {
      const lo = Math.min(p.inicio, c.inicio), hi = Math.max(p.inicio, c.inicio), s = new Set(sel);
      seq.clipes.filter(y => y.trilha === c.trilha && y.inicio >= lo && y.inicio <= hi).forEach(y => s.add(y.id));
      a.selecionar(s, c.id);
      return;
    }
    const s = sel.has(c.id) ? sel : new Set([c.id]);
    ultimoRef.current = c.id; a.selecionar(s, c.id);
    const ag = a.agRef.current;
    if (ag < c.inicio || ag >= c.inicio + c.dur) a.irPara(c.inicio);
    a.destacar();
    const r = el.getBoundingClientRect(), b = Math.min(7, r.width / 4);
    comecar({ tipo: ev.clientX - r.left < b ? "esq" : r.right - ev.clientX < b ? "dir" : "mover", x0: ev.clientX, y0: ev.clientY, c, ids: new Set(s), preso: null, el, mexeu: false });
  };

  const aoBaixar = ev => {
    if (!ppq || ev.button === 2) return;
    const a = A(), bl = ev.target.closest("[data-bloco]"), mt = ev.target.closest("[data-mot]");
    if (bl || mt) { a.escolherPeca(bl ? +bl.dataset.bloco : null, mt ? +mt.dataset.mot : null); return; }
    const cl = ev.target.closest("[data-c]"), rg = ev.target.closest(".lt-regua");
    ev.currentTarget.setPointerCapture(ev.pointerId);
    if (cl) { noClipe(ev, cl); return; }
    if (rg) { comecar({ tipo: "regua", mexeu: true }); a.irPara(quadroEm(ev.clientX)); return; }
    if (ev.button !== 0) return;
    const junto = ev.ctrlKey || ev.metaKey || ev.shiftKey;
    comecar({ tipo: "ret", x0: ev.clientX, y0: ev.clientY, base: junto ? new Set(sel) : new Set(), mexeu: false });
    if (!junto && sel.size) a.selecionar(new Set(), null);
  };

  const passo = (g, p) => {
    const a = A(), dx = p.clientX - g.x0;
    if (!g.mexeu && Math.abs(dx) < 3 && Math.abs(p.clientY - g.y0) < 3) return;
    g.mexeu = true;
    if (g.tipo === "ret") {
      const ret = retRef.current, x1 = Math.min(g.x0, p.clientX), x2 = Math.max(g.x0, p.clientX), y1 = Math.min(g.y0, p.clientY), y2 = Math.max(g.y0, p.clientY);
      if (ret) { ret.hidden = false; ret.style.width = x2 - x1 + "px"; ret.style.height = y2 - y1 + "px"; fixar(ret, x1, y1); }
      g.dentro = [];
      trilhoRef.current.querySelectorAll("[data-c]").forEach(el => {
        const b = el.getBoundingClientRect(), d = b.right > x1 && b.left < x2 && b.bottom > y1 && b.top < y2;
        if (d) g.dentro.push(el.dataset.c);
        el.classList.toggle("lt-marcado", d || g.base.has(el.dataset.c));
      });
      return;
    }
    if (!ed || [...g.ids].some(cid => { const cc = clipe(cid); return cc && !pronto(cc); })) { rotulo("ainda não edita", p.clientX + 12, p.clientY - 28); return; }
    const c = g.c;
    if (g.tipo === "mover") {
      const cs = [...g.ids].map(clipe).filter(Boolean), d0 = dx / ppq;
      const fx = document.elementFromPoint(p.clientX, p.clientY), fa = fx && fx.closest(".faixa[data-t]"), td = fa && fa.dataset.t;
      const t2 = td && td !== c.trilha && cs.every(y => y.trilha === c.trilha) && trilha(td).tipo === trilha(c.trilha).tipo && !trilha(td).trancada ? td : null;
      const alvos = alvosIma(g.ids), esq = (c.inicio + d0) * ppq, dir = (c.inicio + c.dur + d0) * ppq;
      const ia = imantar(esq, alvos, a.ima, g.preso && g.preso.lado === "esq" ? g.preso.px : null), ib = imantar(dir, alvos, a.ima, g.preso && g.preso.lado === "dir" ? g.preso.px : null);
      let d = Math.round(d0);
      if (ia.alvo && (!ib.alvo || Math.abs(ia.px - esq) <= Math.abs(ib.px - dir))) { d = Math.round(ia.px / ppq - c.inicio); g.preso = { lado: "esq", px: ia.px }; }
      else if (ib.alvo) { d = Math.round(ib.px / ppq - c.inicio - c.dur); g.preso = { lado: "dir", px: ib.px }; }
      else g.preso = null;
      mostrarIma(g.preso && g.preso.px);
      const fin = mover(cs, d, seq.clipes.filter(o => !g.ids.has(o.id)), t2);
      g.final = { delta: fin, trilha: t2 };
      const dy = t2 ? fa.getBoundingClientRect().top - g.el.closest(".faixa").getBoundingClientRect().top : 0;
      for (const y of cs) {
        const el = trilhoRef.current.querySelector(`[data-c="${CSS.escape(y.id)}"]`);
        if (el) { el.classList.add("lt-mexido"); el.style.transform = `translate(${(fin ?? d) * ppq}px, ${dy}px)`; el.classList.toggle("nao", fin == null); }
      }
      rotulo(fin == null ? "não cabe" : `${fin >= 0 ? "+" : ""}${virgula(fin / qps, 2)} s → ${tc(c.inicio + fin, qps)}`, p.clientX + 12, p.clientY - 28);
      return;
    }
    const borda = g.tipo === "esq" ? c.inicio : c.inicio + c.dur;
    const s = imantar((borda + dx / ppq) * ppq, alvosIma(new Set([c.id])), a.ima, g.preso && g.preso.px);
    g.preso = s.alvo ? { px: s.px } : null;
    mostrarIma(g.preso && g.preso.px);
    const r = aparar(c, g.tipo, Math.round(s.px / ppq), seq.clipes.filter(o => o.trilha === c.trilha && o.id !== c.id), fonteDe(c, e.documento));
    g.final = r;
    g.el.classList.add("lt-mexido");
    g.el.style.left = r.inicio * ppq + "px"; g.el.style.width = Math.max(2, r.dur * ppq) + "px";
    rotulo(`${virgula(r.dur / qps, 2)} s`, p.clientX + 12, p.clientY - 28);
    a.prever(g.tipo === "esq" ? r.inicio : r.inicio + r.dur - 1);
  };

  const aoMover = ev => {
    const g = gRef.current;
    if (!g) {
      const cl = ferr === "sel" && ev.target.closest("[data-c]");
      if (cl) { const r = cl.getBoundingClientRect(), b = Math.min(7, r.width / 4); cl.style.cursor = ev.clientX - r.left < b || r.right - ev.clientX < b ? "ew-resize" : "grab"; }
      return;
    }
    if (g.tipo === "regua") { A().irPara(quadroEm(ev.clientX)); return; }
    pend.current = { clientX: ev.clientX, clientY: ev.clientY };
    // no máximo uma vez por quadro da tela
    if (!g.raf) g.raf = requestAnimationFrame(() => { g.raf = 0; if (gRef.current === g) passo(g, pend.current); });
  };

  const aoSoltar = ev => {
    const g = gRef.current, a = A();
    if (g && g.raf) cancelAnimationFrame(g.raf);
    limpar();
    if (!g) return;
    if (g.tipo === "regua") { a.irPara(quadroEm(ev.clientX)); return; }
    if (g.tipo === "ret") {
      if (!g.mexeu) { a.irPara(quadroEm(g.x0)); return; }
      const s = new Set([...g.base, ...(g.dentro || [])]);
      a.selecionar(s, [...s][0] || null);
      return;
    }
    if (!g.mexeu || !g.final) { repor(); return; }
    if (g.tipo === "mover") {
      const { delta, trilha: t2 } = g.final;
      if (delta == null) { a.avisar("Não cabe ali: o lugar está ocupado.", "erro"); repor(); return; }
      if (!delta && !t2) { repor(); return; }
      a.op("mover", { clipes: [...g.ids], delta, ...(t2 ? { trilha: t2 } : {}) });
      return;
    }
    const f = g.final;
    if (f.inicio === g.c.inicio && f.dur === g.c.dur) { repor(); return; }
    a.op("aparar", { clipe: g.c.id, lado: g.tipo, quadro: g.tipo === "esq" ? f.inicio : f.inicio + f.dur });
  };

  const aoMenu = ev => {
    const cl = ev.target.closest("[data-c]");
    if (!cl) return;
    ev.preventDefault();
    const cid = cl.dataset.c, a = A();
    ultimoRef.current = cid;
    a.selecionar(sel.has(cid) ? sel : new Set([cid]), cid);
    a.abrirMenuClipe(ev.clientX, ev.clientY, cid);
  };
  const teclaClipe = (ev, c) => {
    const a = A();
    if (ev.key === "Enter") { ev.preventDefault(); ultimoRef.current = c.id; a.selecionar(new Set([c.id]), c.id); a.irPara(c.inicio); a.destacar(); }
    else if (ev.key === "ContextMenu" || (ev.shiftKey && ev.key === "F10")) {
      ev.preventDefault();
      const r = ev.currentTarget.getBoundingClientRect();
      a.selecionar(sel.has(c.id) ? sel : new Set([c.id]), c.id);
      a.abrirMenuClipe(r.left + 8, r.bottom, c.id);
    }
  };
  const teclaPeca = (k, mi) => ev => { if (ev.key === "Enter") { ev.preventDefault(); A().escolherPeca(k, mi); } };
  const caixa = (de, dur, min = 2) => ({ left: de * ppq, width: Math.max(min, dur * ppq) });

  return (
    <div className="lt-rolo" ref={roloRef} onScroll={() => A().rolou()}>
      {ppq > 0 && (
        <div ref={trilhoRef} className={"lt-trilho" + (ferr === "lamina" ? " lamina" : "")} style={{ width: W }} data-fn="li_regras_ima"
          onPointerDown={aoBaixar} onPointerMove={aoMover} onPointerUp={aoSoltar} onPointerCancel={() => { limpar(); repor(); }} onContextMenu={aoMenu}
          onDragOver={ev => { if (ev.target.closest("[data-c]") && ev.dataTransfer.types.includes("text/x-midia")) ev.preventDefault(); }}
          onDrop={ev => { const cl = ev.target.closest("[data-c]"), m = ev.dataTransfer.getData("text/x-midia"); if (cl && m) { ev.preventDefault(); A().op("editar", { clipe: cl.dataset.c, midia: m }); } }}>
          <Regua roloRef={roloRef} ppq={ppq} T={T} qps={qps} marcadores={seq.marcadores || []} />
          {blocos.length > 0 && (
            <div className="faixa" style={{ "--h": "26px" }}>
              {blocos.map(b => (
                <div key={b.k} role="button" tabIndex={0} data-bloco={b.k} aria-pressed={bloco === b.k} onKeyDown={teclaPeca(b.k, null)}
                  className={"lt-bloco" + (bloco === b.k ? " sel" : "") + (b.estado === "produzindo" ? " ger" : "")} style={caixa(b.de, b.ate - b.de)}
                  title={`Bloco ${b.k}${b.ideia ? ": " + b.ideia : ""} · ${tc(b.de, qps)}–${tc(b.ate, qps)} (a direção divide por ideia)`}>
                  B{b.k}{b.estimado ? " ~" : ""}{b.ideia ? " · " + b.ideia : ""}
                </div>
              ))}
            </div>
          )}
          {motions.length > 0 && (
            <div className="faixa" style={{ "--h": alt - 8 + "px" }}>
              {motions.map(m => (
                <div key={m.i} role="button" tabIndex={0} data-mot={m.i} aria-pressed={mot === m.i} onKeyDown={teclaPeca(null, m.i)}
                  className={"peca peca-efeito lt-motion" + (mot === m.i ? " sel" : "")} style={caixa(m.de, m.ate - m.de, 4)} title={`Motion ${m.i + 1} · ${m.modelo}: ${m.texto || ""}`}>
                  <span>{m.texto || m.modelo}</span>
                </div>
              ))}
            </div>
          )}
          {seq.trilhas.map(t => {
            const h = altura(t, alt);
            return (
              <div key={t.id} data-t={t.id} style={{ "--h": h + "px" }}
                className={"faixa" + (t.tipo === "video" ? " faixa-video" : "") + (t.escondida || t.muda ? " lt-apagada" : "") + (t.trancada ? " lt-trancada" : "")}>
                {seq.clipes.filter(c => c.trilha === t.id).map(c => {
                  const mi = midiaDe(c, t, e), w = c.dur * ppq, pk = t.tipo === "audio" ? picosDe(c, onda, e.documento, qps, w) : null, ets = etiquetas(c), d = dica(c, mi, qps);
                  return (
                    <div key={c.id} role="button" tabIndex={0} aria-pressed={sel.has(c.id)} aria-label={d} title={d} data-c={c.id} onKeyDown={ev => teclaClipe(ev, c)}
                      className={classeClipe(c, t, e.documento, sel.has(c.id)) + (mi && mi.classe ? " t-" + mi.classe : "")} style={caixa(c.inicio, c.dur)}>
                      {mi && <Fita id={id} mi={mi} w={w} h={h} />}
                      {pk && <svg className="lt-onda" viewBox={`0 0 ${pk.n - 1} 2`} preserveAspectRatio="none" aria-hidden="true"><polygon points={pk.pontos} /></svg>}
                      <span className="ct">{c.nome || ""}</span>
                      {ets.length > 0 && <span className="lt-et">{ets.map(z => <i key={z}>{z}</i>)}</span>}
                    </div>
                  );
                })}
                {rasc.filter(c => c.trilha === t.id && !seq.clipes.some(o => o.id === c.id && o.inicio === c.inicio && o.dur === c.dur)).map(c => (
                  <div key={"r" + c.id + c.inicio} className="lt-rasc" style={caixa(c.inicio, c.dur)} title="Rascunho da IA" />
                ))}
              </div>
            );
          })}
          {leg && (
            <div className="faixa" style={{ "--h": "24px" }}>
              {(e.legenda || []).map((b, i) => <div key={i} className="peca peca-legenda" style={caixa(b.de, b.ate - b.de)} title={b.texto}><span>{b.texto}</span></div>)}
            </div>
          )}
          <div className="agulha" ref={agEl} aria-hidden="true" />
          <div className="lt-imal" ref={imaRef} hidden aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
