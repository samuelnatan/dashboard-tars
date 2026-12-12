// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useReducedMotionConfig } from "motion/react";
import { Minus, Package, Plus } from "lucide-react";
import CamadaRua, { caixaPoli, px } from "./CamadaRua.jsx";
import Sinal from "./Sinais.jsx";
import { casaEmObras } from "./Moradora.jsx";
import { ESTADOS, palavraDoEstado } from "./comum.js";
import { useMapa } from "./dados.js";

const ZOOMS = [1, 2, 3];
const ZOOM_MAX = 3; // o maior zoom (o mínimo é o desenho cobrindo a janela, que depende do tamanho dela)
const TOPO = 48; // altura da barra fina que fica por cima do mapa (ver cidade.css)
const PASSO_BOTAO = 1.25;
const SEM_CHAMADOS = [];
const VIRA = ".ci-sobre-chamado, .ci-sobre-pe, .ci-flutua, .ci-nome-casa, .ci-lote-bt, .ci-praca-bt";
// o cartão da casa sob o mouse e a placa da rua aberta pelo mouse ficam por cima da plaquinha da praça e somem sozinhos: desviar deles a faria fugir do mouse
const PASSAGEIRO = "div.ci-flutua:not(.ci-flutua-rua), .ci-flutua-rua:hover, .ci-flutua-rua:focus-within";

// onde pôr a plaquinha da praça (retângulo r) que cruzaria um dos "outros": o lugar livre mais perto, ao lado, acima ou abaixo de quem
// ela cruza, dentro das bordas livres {e, d, t, f}. Sem cruzar ninguém, ou sem lugar livre, devolve null: ela fica onde está
function lugarLivre(r, outros, { e, d, t, f }, G = 8) {
  const w = r.width, h = r.height;
  const cruza = (x, y) => outros.some(o => x < o.right + 2 && x + w > o.left - 2 && y < o.bottom + 2 && y + h > o.top - 2);
  if (!cruza(r.left, r.top)) return null;
  const longe = ([x, y]) => Math.hypot(x - r.left, y - r.top);
  const lugares = outros.flatMap(o => [[o.right + G, r.top], [o.left - G - w, r.top], [r.left, o.bottom + G], [r.left, o.top - G - h]])
    .filter(([x, y]) => x >= e && x + w <= d && y >= t && y + h <= f && !cruza(x, y));
  return lugares.length ? lugares.reduce((a, b) => (longe(b) < longe(a) ? b : a)) : null;
}

// soma --dx/--dy (o CSS os aplica em "translate") a quem passa da borda visível da janela do mapa; quem está quase todo fora fica quieto
function empurrar(el, topo = TOPO) {
  const alvos = [...el.querySelectorAll(VIRA)];
  // o nome da rua sob o mouse ou com foco não é zerado (zerá-lo o tiraria de baixo do ponteiro e ele pularia sem parar); aberto e mais largo, ainda é encostado na borda, somando ao que já tem
  alvos.forEach(a => { if (!a.matches(".ci-flutua-rua:hover, .ci-flutua-rua:focus-within")) { a.style.removeProperty("--dx"); a.style.removeProperty("--dy"); } });
  const mover = (a, n, v, ini = 0) => { if (Math.abs(v - ini) > 0.5) a.style.setProperty(n, (parseFloat(a.style.getPropertyValue(n)) || 0) + v - ini + "px"); };
  const b = el.getBoundingClientRect();
  const e = b.left + el.clientLeft + 4, d = b.left + el.clientLeft + el.clientWidth - 4, t = b.top + el.clientTop + topo + 4; // topo: a barra fina e, se houver, as faixas de aviso (cobrem o mapa)
  alvos.map(a => [a, a.getBoundingClientRect()]).forEach(([a, r]) => {
    if (!r.width || !r.height) return;
    let dx = 0, dy = 0;
    if (Math.min(r.right, d) - Math.max(r.left, e) >= r.width * 0.3) {
      if (r.right > d) dx = d - r.right;
      if (r.left + dx < e) dx = e - r.left;
    }
    // desce para baixo da barra e das faixas (o resto só se tiver 30% visível abaixo delas). A plaquinha da praça fica logo abaixo das
    // faixas enquanto o poço está sob elas; com o poço já sob a barra, sobe junto com o mapa e passa por baixo das faixas, sem sumir de repente
    const praca = a.matches(".ci-praca-bt");
    if (r.top < t && (praca || r.bottom - t >= r.height * 0.3)) dy = t - (praca ? Math.max(r.top, b.top + el.clientTop + TOPO) : r.top);
    mover(a, "--dx", dx); mover(a, "--dy", dy);
  });
  const lim = { e, d, t, f: b.top + el.clientTop + el.clientHeight - 4 };
  const aVista = a => { const o = a.getBoundingClientRect(); return o.width && o.height && o.bottom > t ? o : null; };
  const dentro = r => r.left >= e - 1 && r.right <= d + 1 && r.top >= t - 1 && r.top + r.height * 0.3 <= lim.f; // a regra da borda: quem está quase todo fora da janela fica quieto, não salta para dentro
  // balão de chamado e placa de vídeo são avisos: ninguém os cobre. Primeiro a placa de vídeo (que também se lê por inteiro: nem nome de casa a corta),
  // depois o nome da rua (que cede também às placas de casa e a quem já está posto) vão para o lugar livre mais perto; o que está sob o mouse não foge dele
  const avisos = [...el.querySelectorAll(".ci-sobre-chamado")].map(aVista).filter(Boolean);
  const nomes = [...el.querySelectorAll(".ci-nome-casa")].map(aVista).filter(Boolean);
  const acomoda = (sel, outros) => [...el.querySelectorAll(sel)].filter(a => !a.matches(PASSAGEIRO)).forEach(a => {
    const r = aVista(a);
    if (!r) return;
    const l = dentro(r) && lugarLivre(r, outros(), lim);
    if (l) { mover(a, "--dx", l[0], r.left); mover(a, "--dy", l[1], r.top); }
    avisos.push(aVista(a) || r);
  });
  acomoda(".ci-sobre-pe", () => [...avisos, ...nomes]);
  const placas = [...el.querySelectorAll(".ci-plaquinha")].map(aVista).filter(Boolean);
  acomoda(".ci-flutua-rua", () => [...avisos, ...nomes, ...placas]);
  // a plaquinha da praça, à vista, não cobre balão, nome nem placa de casa: vai para o lugar livre mais perto (lugarLivre)
  const pb = el.querySelector(".ci-praca-bt");
  if (!pb) return;
  const r0 = pb.getBoundingClientRect();
  if (!r0.width || r0.top < t - 1) return; // ainda por baixo das faixas: não há o que desviar
  const outros = [...alvos, ...el.querySelectorAll(".ci-plaquinha")].filter(a => a !== pb && !a.matches(PASSAGEIRO)).map(a => a.getBoundingClientRect()).filter(o => o.width && o.height && o.bottom > t);
  const l = lugarLivre(r0, outros, lim);
  if (!l) return;
  mover(pb, "--dx", l[0], r0.left); mover(pb, "--dy", l[1], r0.top);
}

// o retângulo das ruas e das casas (em pixels do desenho), com folga para balões e etiquetas: o "Ver tudo" enquadra isto, não a imagem inteira
function limites(m) {
  const cx = [];
  m.ruas.forEach(r => { cx.push(r.caixa); (r.casas || []).forEach(c => c.caixa && cx.push(c.caixa)); if (r.portao && r.portao.caixa) cx.push(r.portao.caixa); });
  if (m.praca) cx.push({ x: m.praca.poco.x - 90, y: m.praca.poco.y - 24, largura: 180, altura: 48 }); // a plaquinha "Vídeos sem canal" (centrada no poço) também entra no enquadramento
  return { x0: Math.min(...cx.map(c => c.x)) - 60, y0: Math.min(...cx.map(c => c.y)) - 70, x1: Math.max(...cx.map(c => c.x + c.largura)) + 60, y1: Math.max(...cx.map(c => c.y + c.altura)) + 40 };
}

// a aba Mapa: a imagem desenhada, as casas como botões pelo polígono, as moradoras e as placas por cima
export default function Mapa({ dados, aoFicha, aoGuardar, aoNovaRua, aoAvulsos, slotZoom, slotMais, slotAvisos }) {
  const mp = dados.mapa || {};
  const m = useMapa(mp);
  const calmo = useReducedMotionConfig();
  const [z, setZ] = useState(1);
  const [tudo, setTudo] = useState(false); // pedido de "Ver tudo": enquadra as ruas e as casas na janela
  const [rev, setRev] = useState(0);
  const [larg, setLarg] = useState(0);
  const [alt, setAlt] = useState(0);
  const mexeu = useRef(false); // depois que o dono mexe (roda, arrasto, botões, teclado, toque), mudar o tamanho da janela ou das faixas não reenquadra
  const [semImg, setSemImg] = useState(false);
  const [tentativa, setTentativa] = useState(0); // "Tentar de novo" do desenho que não carregou: a imagem é pedida outra vez
  const rolagem = useRef(null);
  const ancora = useRef(null); // [x, y do mapa, x, y na janela]: o ponto do mapa que fica parado quando o zoom muda
  const zeRef = useRef(1);
  const zoomarRef = useRef(null);
  const arrasto = useRef(null);
  const prontoM = m && !m.erro && m.ruas;
  // chamados por rua, com a mesma lista (vazia) para quem não tem: a camada da rua não se redesenha à toa
  const chamadosPorRua = useMemo(() => {
    const g = new Map();
    (dados.chamados || []).forEach(c => g.set(c.rua_id, [...(g.get(c.rua_id) || []), c]));
    return g;
  }, [dados.chamados]);

  // o desenho (polígono e pé) de toda casa de toda rua: as moradoras não pisam onde ficariam por cima de uma casa da frente (andar.js).
  // O polígono da casa é a caixa inteira (paredes e telhado esticados para cima), um pouco maior que o desenho de verdade:
  // vem em 4 tamanhos (100%, 88%, 80% e 70% em volta do pé). A moradora começa pelo inteiro e só usa um menor se não achar por onde andar.
  const outras = useMemo(() => (prontoM ? m.ruas.flatMap(r => [...(r.casas || []), r.portao]).filter(k => k && k.caixa && k.caixa.poligono).map(k => {
    const pe = k.caixa.y + k.caixa.altura, cx = k.caixa.x + k.caixa.largura / 2;
    return { dono: k.caixa.poligono, pe, c: [1, 0.88, 0.8, 0.7].map(f => k.caixa.poligono.map(([x, y]) => [cx + (x - cx) * f, pe + (y - pe) * f])) };
  }) : []), [prontoM, m]);

  // tamanho da janela do mapa (para o "Ver tudo")
  useLayoutEffect(() => {
    const el = rolagem.current;
    if (!el || !prontoM) return undefined;
    const ler = () => { setLarg(el.clientWidth); setAlt(el.clientHeight); };
    ler();
    const ob = new ResizeObserver(ler);
    ob.observe(el);
    return () => ob.disconnect();
  }, [prontoM]);
  // até onde a barra fina e as faixas de aviso (ficam por cima do mapa) cobrem a janela: plaquinhas e "Ver tudo" ficam abaixo disso
  const [topo, setTopo] = useState(TOPO);
  useLayoutEffect(() => {
    const el = rolagem.current, faixas = slotAvisos && slotAvisos.parentElement;
    if (!el || !faixas) { setTopo(TOPO); return undefined; }
    const ler = () => setTopo(Math.max(TOPO, Math.ceil(faixas.getBoundingClientRect().bottom - el.getBoundingClientRect().top)));
    ler();
    const ob = new ResizeObserver(ler);
    ob.observe(faixas);
    return () => ob.disconnect();
  }, [prontoM, slotAvisos]);
  const ze = z; // escala de verdade (fracionária)
  const cobre = larg && alt && m && m.largura ? Math.max(larg / m.largura, alt / m.altura) : 1; // o desenho nunca deixa vão na janela
  // o enquadramento das ruas e casas: escala e o ponto do desenho que vai para o meio da área livre (abaixo da barra)
  const quadro = () => {
    const b = limites(m), A = alt - topo;
    return { n: Math.min(ZOOM_MAX, Math.max(cobre, Math.min(larg / (b.x1 - b.x0), A / (b.y1 - b.y0)))), a: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, larg / 2, topo + A / 2] };
  };

  // zoom contínuo (roda do mouse, botões + e -, 1x 2x 3x): o ponto (px, py) da janela do mapa fica parado; limites: cobrir a janela e o maior zoom
  zeRef.current = ze;
  const zoomar = (novo, px, py) => {
    const el = rolagem.current;
    if (!el || !m) return;
    const n = Math.min(ZOOM_MAX, Math.max(Math.min(cobre, ZOOM_MAX), novo)), atual = zeRef.current;
    if (Math.abs(n - atual) < 1e-4) return;
    mexeu.current = true;
    ancora.current = [(el.scrollLeft + px) / atual, (el.scrollTop + py) / atual, px, py];
    zeRef.current = n;
    setZ(n);
  };
  zoomarRef.current = zoomar;
  const noCentro = n => { const el = rolagem.current; if (el) zoomar(n, el.clientWidth / 2, el.clientHeight / 2); };
  useLayoutEffect(() => {
    const el = rolagem.current;
    if (!el || !m) return;
    if (ancora.current) { const [u, v, px, py] = ancora.current; el.scrollTo(u * ze - px, v * ze - py); ancora.current = null; }
  }, [ze, m, rev]);
  const chave = prontoM ? m.chave : null;
  useLayoutEffect(() => { setSemImg(false); mexeu.current = false; }, [chave]); // outro mapa: enquadra de novo
  // "Ver tudo" (e a abertura): enquadra as ruas e as casas, grandes, no meio da janela
  useLayoutEffect(() => {
    if (!tudo) return;
    setTudo(false);
    if (!prontoM || !larg || !alt || !m.ruas.length) return;
    const q = quadro();
    ancora.current = q.a;
    zeRef.current = q.n;
    setZ(q.n);
    setRev(r => r + 1);
  }, [tudo]); // eslint-disable-line react-hooks/exhaustive-deps
  // enquanto o dono não mexeu: ao abrir, ao trocar de mapa e ao mudar o tamanho da janela ou das faixas de aviso, enquadra de novo
  useEffect(() => { if (prontoM && larg && alt && !mexeu.current) setTudo(true); }, [prontoM, chave, larg, alt, topo]); // eslint-disable-line react-hooks/exhaustive-deps

  // a roda do mouse dá zoom no ponto do cursor (a página não rola); os giros de um mesmo quadro de tela viram um passo só
  useEffect(() => {
    const el = rolagem.current;
    if (!el) return undefined;
    let q = 0, giro = 0, cx = 0, cy = 0;
    const aplicar = () => {
      q = 0;
      const b = el.getBoundingClientRect();
      zoomarRef.current(zeRef.current * Math.exp(-Math.max(-400, Math.min(400, giro)) * 0.0015), cx - b.left - el.clientLeft, cy - b.top - el.clientTop);
      giro = 0;
    };
    const roda = ev => {
      if (!ev.deltaY) return;
      ev.preventDefault();
      giro += ev.deltaY * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 400 : 1);
      cx = ev.clientX; cy = ev.clientY;
      if (!q) q = requestAnimationFrame(aplicar);
    };
    el.addEventListener("wheel", roda, { passive: false });
    return () => { cancelAnimationFrame(q); el.removeEventListener("wheel", roda); };
  }, [prontoM]);

  // balão, etiqueta ou botão desenhado sobre o mapa que encosta na borda visível (esquerda, direita ou topo) é empurrado para dentro
  useEffect(() => {
    const el = rolagem.current;
    if (!el) return undefined;
    let q = 0;
    const agendar = () => { cancelAnimationFrame(q); q = requestAnimationFrame(() => empurrar(el, topo)); };
    const ob = new MutationObserver(agendar);
    ob.observe(el, { childList: true, subtree: true });
    el.addEventListener("scroll", agendar, { passive: true });
    el.addEventListener("pointerover", agendar);
    el.addEventListener("focusin", agendar);
    agendar();
    return () => { cancelAnimationFrame(q); ob.disconnect(); el.removeEventListener("scroll", agendar); el.removeEventListener("pointerover", agendar); el.removeEventListener("focusin", agendar); };
  }, [prontoM, ze, larg, alt, topo]);

  // arrastar com o mouse; o clique logo depois de um arrasto não abre nada
  const aoApertar = ev => {
    if (ev.pointerType === "touch" || ev.pointerType === "pen") mexeu.current = true; // o dedo e a caneta rolam o mapa pelo navegador: também é mexer
    if (ev.pointerType !== "mouse" || ev.button !== 0) return;
    const el = rolagem.current;
    arrasto.current = { x: ev.clientX, y: ev.clientY, l: el.scrollLeft, t: el.scrollTop, moveu: false };
    const mover = e => {
      const a = arrasto.current;
      if (!a) return;
      if (Math.abs(e.clientX - a.x) + Math.abs(e.clientY - a.y) > 5) { a.moveu = true; el.classList.add("ci-arrastando"); }
      if (a.moveu) mexeu.current = true;
      if (a.moveu) el.scrollTo(a.l - (e.clientX - a.x), a.t - (e.clientY - a.y));
    };
    const soltar = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      el.classList.remove("ci-arrastando");
      setTimeout(() => { arrasto.current = null; }, 0);
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
  };
  const semClique = ev => { if (arrasto.current && arrasto.current.moveu) { ev.preventDefault(); ev.stopPropagation(); } };
  const aoTecla = ev => { if (/^(Arrow\w+|PageUp|PageDown|Home|End| )$/.test(ev.key)) mexeu.current = true; }; // andar com o teclado também é mexer: faixa que aparece ou janela que muda não reenquadra mais

  if (!mp.existe) {
    return (
      <div className="ci-mapa ci-mapa-vazio" data-fn="ci_mapa_isometrico">
        <h2 className="ci-h2">Mapa do Reinado</h2>
        {!mp.desenhando && !mp.erro && ((dados.ruas || []).length ? (
          <div className="ci-obras" role="status">
            <p>O mapa ainda não foi desenhado: use o botão "Desenhar o mapa" lá em cima.</p>
            <p className="texto-p">A aba Lista do Reinado já mostra tudo.</p>
          </div>
        ) : ( // só vídeos sem canal: sem rua não há mapa para desenhar
          <div className="ci-obras" role="status">
            <p>O mapa aparece quando houver uma rua: cada rua é um canal.</p>
            <p className="texto-p">Os vídeos sem canal ficam na Lista do Reinado.</p>
            <div className="ci-linha">
              <button type="button" className="bt" onClick={aoNovaRua}><Plus className="ico ico-p" aria-hidden="true" />Nova rua (novo canal)</button>
              <button type="button" className="bt bt-fantasma" onClick={aoAvulsos}>Ver os vídeos sem canal</button>
            </div>
          </div>
        ))}
      </div>
    );
  }
  const desenhadas = prontoM ? (dados.ruas || []).map(r => [r, m.ruas.find(x => x.id === r.id)]).filter(([, x]) => x) : [];
  const haObras = desenhadas.some(([, x]) => [...(x.casas || []), x.portao].some(casaEmObras)); // a legenda de obras só aparece se alguma casa na tela está assim
  // a placa de vídeo é uma só: aparece só na rua do vídeo que a usa (se não souber qual, na primeira)
  const forja = dados.forja || {};
  const donaId = (desenhadas.find(([r]) => forja.video && (r.videos || []).some(v => (v.id || v.video) === forja.video)) || desenhadas[0] || [{}])[0].id;
  // avisos do mapa: vão para as faixas abaixo da barra (slotAvisos); dentro do mapa ficariam atrás da barra e do desenho
  const avisos = (
    <>
      {m && m.erro && <p className="ci-faixa ci-faixa-aviso" role="alert">O mapa não pôde ser lido: {m.erro}</p>}
      {!m && <p className="ci-faixa" role="status">Lendo o mapa…</p>}
      {semImg && (
        <div className="ci-faixa ci-faixa-aviso" role="alert">
          <span>Não consegui carregar o desenho do mapa.</span>
          <button type="button" className="bt bt-pequeno" onClick={() => { setSemImg(false); setTentativa(t => t + 1); }}>Tentar de novo</button>
        </div>
      )}
    </>
  );
  return (
    <div className="ci-mapa" data-fn="ci_mapa_isometrico">
      {slotZoom && createPortal(
        <div role="group" aria-label="Zoom do mapa" className="ci-linha ci-zoom" data-fn="ci_zoom_roda">
          <button type="button" className="bt bt-pequeno bt-icone" aria-label="Afastar" title="Afastar" onClick={() => noCentro(ze / PASSO_BOTAO)}><Minus className="ico ico-p" aria-hidden="true" /></button>
          <button type="button" className="bt bt-pequeno bt-icone" aria-label="Aproximar" title="Aproximar" onClick={() => noCentro(ze * PASSO_BOTAO)}><Plus className="ico ico-p" aria-hidden="true" /></button>
          <button type="button" className="bt bt-pequeno" aria-pressed={!!(prontoM && larg && alt && m.ruas.length && Math.abs(ze - quadro().n) < 0.02)} onClick={() => { mexeu.current = false; setTudo(true); }}>Ver tudo</button>
        </div>, slotZoom)}
      {slotMais && createPortal(
        <>
          <p className="texto-p">Use a roda do mouse para aproximar e afastar, arraste o mapa ou use as setas do teclado para andar.</p>
          <div role="group" aria-label="Zoom fixo" className="ci-linha">
            {ZOOMS.map(n => {
              const menor = n < Math.min(cobre, ZOOM_MAX) - 0.02; // em tela grande o mapa não fica menor que a janela: esse zoom não existe
              return <button key={n} type="button" className="bt bt-pequeno" aria-pressed={Math.abs(ze - n) < 0.02} disabled={menor} title={menor ? "Nesta janela o mapa já começa maior que isso" : undefined} onClick={() => noCentro(n)}>{n}x</button>;
            })}
          </div>
          <details className="ci-legenda">
            <summary>Legenda: o que cada sinal quer dizer (clique para abrir)</summary>
            <h3 data-fn="ci_casas_estado">Estado da casa</h3>
            <ul className="ci-legenda-lista">
              {Object.keys(ESTADOS).map(e => <li key={e} className={`ci-est-${e}`}><Sinal estado={e} decorativo /> {palavraDoEstado(e)}</li>)}
              {haObras && <li><Sinal estado="obras" decorativo /> Em obras: esta moradora ainda não tem desenho próprio</li>}
            </ul>
            <p className="texto-p">{haObras && "As pilhas de tábuas e o cone laranja ficam na casa de quem está em obras. "}O contorno tracejado em volta de uma rua avisa que ela tem chamado aberto.</p>
            <p className="texto-p"><strong>Moradoras do Reinado</strong>: cada uma anda pela rua da sua casa, mesmo trabalhando. Com o movimento reduzido ligado no Windows (ou "Deixar parado"), elas ficam paradas.</p>
            <p className="texto-p" data-fn="ci_placas"><strong>Placas</strong>: passe o mouse ou o foco do teclado sobre uma casa para ver o que a moradora faz; o balão sobre ela mostra o chamado. Clicar na casa ou na moradora abre o Studio no vídeo e na etapa em produção; casa sem vídeo abre a ficha. A plaquinha dela abre a ficha.</p>
          </details>
        </>, slotMais)}
      {slotAvisos ? createPortal(avisos, slotAvisos) : avisos}
      {prontoM && (
        <div ref={rolagem} className="ci-mapa-rolagem" tabIndex={0} role="region" aria-label="Mapa do Reinado: rolagem com as setas do teclado" onPointerDown={aoApertar} onKeyDown={aoTecla} onClickCapture={semClique} onDragStart={ev => ev.preventDefault()}>
          <div className="ci-cena" style={{ "--z": ze, width: px(m.largura), height: px(m.altura) }}>
            <img key={tentativa} className="ci-mapa-img" src={m.imagem} width={m.largura} height={m.altura} alt="Desenho isométrico do Reinado: uma rua por canal, nove casas por rua. As casas são botões por cima do desenho." draggable="false" onError={() => setSemImg(true)} />
            {desenhadas.map(([r, x]) => (
              <CamadaRua key={r.id} rua={r} mrua={x} largura={m.largura} escala={ze >= 2 ? 2 : 1} forja={r.id === donaId ? forja : null} calmo={calmo} aoFicha={aoFicha} aoGuardar={aoGuardar} outras={outras}
                chamados={chamadosPorRua.get(r.id) || SEM_CHAMADOS} />
            ))}
            {m.lote && (
              <>
                <button type="button" className="ci-poli ci-lote" style={caixaPoli(m.lote.caixa)} aria-label="Lote livre: criar um canal novo" onClick={aoNovaRua} />
                <button type="button" className="bt bt-pequeno ci-flutua ci-lote-bt ci-bt-mapa" style={{ left: px(m.lote.placa.x), top: px(m.lote.placa.y) }} onClick={aoNovaRua}><Plus className="ico ico-p" aria-hidden="true" />Nova rua (novo canal)</button>
              </>
            )}
            {m.praca && (
              <button type="button" className="bt bt-pequeno ci-flutua ci-praca-bt ci-bt-mapa" title="Vídeos que ainda não estão em nenhum canal: abre a lista" style={{ left: px(m.praca.poco.x), top: px(m.praca.poco.y) }} onClick={aoAvulsos}>
                <Package className="ico ico-p" aria-hidden="true" />Vídeos sem canal: {dados.avulsos ? dados.avulsos.total ?? (dados.avulsos.videos || []).length : 0}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
