// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useRef, useState } from "react";
import { Film, MessageSquarePlus, ZoomIn, ZoomOut } from "lucide-react";
import { hrefDe } from "../../rota.js";
import { U } from "../../projeto.js";
import { seg } from "./comum.js";
import { aprovado, arq, comBlocos, pct, st } from "./dadosProducao.js";

const TIPO = { video: "vídeo real", foto: "foto real", ia: "imagem gerada", motion: "motion" };
const nomeArq = s => String(s || "").split(/[\\/]/).pop();
const nomeVoz = s => nomeArq(s).replace(/\.[a-z0-9]+$/i, "");

// linha do tempo (Voz, Cenas, Motion, Sons, Legenda): clique no bloco abre o bloco, na cena troca a cena, na régua anda no vídeo
export default function PdLinha({ id, p, B, T, k, minis, efeitos, cabeca, aoBloco, aoCena, aoIr }) {
  const [zoom, setZoom] = useState(1);
  const pistas = useRef(null);
  const linha = hrefDe("/p/" + U(id) + "/linha");
  const atalhos = (
    <>
      <a className="bt bt-pequeno bt-fantasma" href={linha} data-fn="pr_linha_atalho" title="Editar o vídeo à mão ou pela IA nas trilhas"><Film className="ico ico-p" />Abrir a linha do tempo</a>
      <a className="bt bt-pequeno bt-fantasma" href={linha} data-fn="pr_comentario_trecho" title="Adicionar comentário num ponto do vídeo"><MessageSquarePlus className="ico ico-p" />Comentar um ponto</a>
    </>
  );
  if (!T) {
    return (
      <section className="cartao compacto" aria-label="Linha do tempo">
        <div className="pd-tl-cab"><span className="rotulo">Linha do tempo</span><span className="texto-p">aparece depois da voz e da direção</span><span className="pd-esp" />{atalhos}</div>
      </section>
    );
  }
  const e = p.entrada || {}, cenas = p.cenas || [], comB = comBlocos(B);
  const pos = (a, b, min = 0.25) => ({ left: pct(a, T), width: Math.max(min, (b - a) / T * 100).toFixed(3) + "%" });
  const vazio = (txt, a = 0) => <span key="vazio" className="pd-clip pd-c-vazio" style={{ left: pct(a, T), right: 0 }}>{txt}</span>;

  let voz;
  if (comB) {
    voz = B.blocos.map((b, i) => {
      const ok = aprovado(b), esp = b.estado === "pronto" && !ok;
      const c = ok ? "pd-c-ok" : esp ? "pd-c-esp" : b.estado === "produzindo" ? "pd-c-ger" : b.estado === "falhou" ? "pd-c-falhou" : "pd-c-fila";
      return (
        <button key={i} type="button" className={`pd-clip ${c}${i === k ? " sel" : ""}`} style={pos(b._ini, b._ini + b._dur)} aria-pressed={i === k}
          title={`Bloco ${i + 1}: ${b.estado}${b.decisao ? " · " + b.decisao : ""}`} onClick={() => aoBloco(i)}>
          B{i + 1}{ok ? " ✓" : esp ? " ?" : b.estado === "falhou" ? " ✗" : ""}
        </button>
      );
    });
  } else {
    const s = st(p, "voz"), v = p.voz || {};
    voz = s === "ok" ? <span className="pd-clip pd-c-ok" style={pos(0, T)}>narração{v.voz_nome ? ` · ${nomeVoz(v.voz_nome)}` : ""} · {seg(T)}{v.lufs != null ? ` · ${v.lufs} LUFS` : ""}</span>
      : s === "rodando" ? <span className="pd-clip pd-c-ger" style={pos(0, T)}>narrando…</span> : vazio("a narração entra aqui");
  }

  const rodaCena = ["direcao", "midia", "render_cenas"].includes(p.etapa_atual);
  const fimCenas = Math.max(0, ...cenas.map(c => c.fim));
  const cn = cenas.map(c => {
    const mi = minis[c.n] || {}, ms = mi.minis || [], w = (c.fim - c.ini) / T * 100 * zoom;
    const n = Math.max(1, Math.min(ms.length, Math.round(w / 6)));  // mais imagens quando o clipe é largo
    const cls = c.arquivo ? "pd-c-ok" : rodaCena ? "pd-c-ger" : "pd-c-fila";
    const tit = `Cena ${c.n + 1} · ${mi.classe ? TIPO[mi.classe] + (mi.provedor ? ` (${mi.provedor})` : "") + " · " : ""}${seg(c.ini)}–${seg(c.fim)}${c.arquivo ? "" : " · sem material"}: ${(c.fala || "").slice(0, 100)} · clique para trocar`;
    return (
      <button key={c.n} type="button" className={`pd-clip ${cls}${mi.classe ? " pd-t-" + mi.classe : ""}`} style={pos(c.ini, c.fim)} title={tit} aria-label={tit} onClick={() => aoCena(c.n)}>
        {ms.length > 0 && <span className="pd-fita">{Array.from({ length: n }, (_, j) => <img key={j} src={arq(id, ms[Math.floor(j * ms.length / n)])} alt="" loading="lazy" decoding="async" />)}</span>}
      </button>
    );
  });
  if (fimCenas < T - 1) cn.push(vazio(cenas.length ? "entra quando a voz do bloco ficar pronta" : "as cenas entram depois da direção", fimCenas));
  const mot = cenas.filter(c => /motion/i.test(`${c.tipo} ${c.meio || ""}`))
    .map(c => <span key={c.n} className="pd-clip pd-c-mot" style={pos(c.ini, c.fim)} title={`Motion · cena ${c.n + 1}`} />);
  const sons = efeitos.map((ef, i) => {
    const a = ef.inicio_s ?? ef.t;
    return <span key={i} className="pd-clip pd-c-sfx" style={pos(a, a + 1, 0.22)} title={`${nomeArq(ef.arquivo)} · ${seg(a)}${ef.problema ? " · " + ef.problema : ""}`} />;
  });
  const legModo = e.legenda || "palavra", legSt = st(p, "legenda");
  const leg = legModo === "nenhuma" ? vazio("legendas desligadas")
    : legSt === "ok" ? <span className="pd-clip pd-c-ok" style={pos(0, T)}>{legModo === "frase" ? "frase a frase" : "palavra a palavra"}</span>
    : legSt === "rodando" ? <span className="pd-clip pd-c-ger" style={pos(0, T)}>legendando…</span> : vazio("entra depois da legenda");
  const aprox = comB ? (B.blocos.every(b => b.duracao) ? "" : "~") : p.voz ? "" : "~";

  const tempoEm = ev => { const r = pistas.current && pistas.current.getBoundingClientRect(); return r ? (ev.clientX - r.left) / r.width * T : 0; };
  const descer = ev => {
    if (ev.target.closest(".pd-clip")) return;  // clique na peça abre a peça
    const alvo = ev.currentTarget;
    alvo.setPointerCapture(ev.pointerId);
    aoIr(tempoEm(ev));
    const mover = e2 => aoIr(tempoEm(e2));
    alvo.addEventListener("pointermove", mover);
    alvo.addEventListener("pointerup", () => alvo.removeEventListener("pointermove", mover), { once: true });
  };

  return (
    <section className="cartao compacto" aria-label="Linha do tempo">
      <div className="pd-tl-cab">
        <span className="rotulo">Linha do tempo · {aprox}{seg(T)}</span>
        <span className="texto-p">{comB ? "a voz chega em blocos e o vídeo é montado por cima" : "produção inteira, etapa por etapa"}</span>
        <span className="pd-esp" />
        <button type="button" className="bt bt-icone bt-pequeno" data-fn="pr_zoom" aria-label="Afastar" title="Afastar" disabled={zoom <= 1} onClick={() => setZoom(Math.max(1, zoom / 2))}><ZoomOut className="ico ico-p" /></button>
        <button type="button" className="bt bt-icone bt-pequeno" data-fn="pr_zoom" aria-label="Aproximar" title="Aproximar" disabled={zoom >= 8} onClick={() => setZoom(Math.min(8, zoom * 2))}><ZoomIn className="ico ico-p" /></button>
        {atalhos}
      </div>
      <div className="pd-tl-grade">
        <div className="pd-tl-nomes" aria-hidden="true"><span /><span>Voz</span><span>Cenas</span><span>Motion</span><span>Sons</span><span>Legenda</span></div>
        <div className="pd-rolar">
          <div className="pd-pistas" ref={pistas} style={{ width: zoom * 100 + "%" }} onPointerDown={descer}>
            <div className="pd-regua">{[0, 1, 2, 3, 4, 5].map(i => <span key={i} style={{ left: (i / 6 * 100).toFixed(3) + "%" }}>{seg(T * i / 6)}</span>)}</div>
            <div className="pd-pista" role="group" aria-label="Voz">{voz}</div>
            <div className="pd-pista" role="group" aria-label="Cenas">{cn}</div>
            <div className="pd-pista" role="group" aria-label="Motion">{mot}</div>
            <div className="pd-pista" role="group" aria-label="Sons">{sons}</div>
            <div className="pd-pista" role="group" aria-label="Legenda">{leg}</div>
            <span className="pd-cabeca" style={{ left: pct(cabeca, T) }} aria-hidden="true" />
          </div>
        </div>
      </div>
      <p className="texto-p pd-tl-nota">Clique ou arraste na régua para andar no vídeo; ← → andam de quadro em quadro (Shift: 1 s).</p>
      <div className="pd-tl-legenda">
        <span><i className="pd-lg-video" />vídeo real</span><span><i className="pd-lg-foto" />foto real</span><span><i className="pd-lg-ia" />imagem gerada</span>
        <span><i className="pd-c-ok" />pronto e montado</span><span><i className="pd-c-esp" />esperando você</span><span><i className="pd-c-ger" />gerando</span>
        <span><i className="pd-c-fila" />na fila</span><span><i className="pd-c-mot" />motion</span><span><i className="pd-c-sfx" />efeito sonoro</span>
        {efeitos.length ? null : <span>sem efeitos sonoros neste projeto</span>}
      </div>
    </section>
  );
}
