// Motor "Colagem e recortes" do MOTOR MORPH (pacote mg15.06-collage).
// Técnica adaptada de Vincentwei1021/mg-styles-15 · demos/06-collage (licença MIT, Copyright (c) 2026 Vincentwei1021):
// Canvas2D, cada quadro é função pura de t; movimento quantizado em 12 qps (peças paradas "fervem" a 6 qps) com
// tremor de mão semeado (±2 px); peças "batidas" na página (caem da câmera, achatam no impacto, a sombra encolhe),
// borda branca de tesoura (dilatação do alfa), retícula de meio-tom, papel kraft e vermelho riso, recortes de jornal,
// fita washi, letras de bilhete de resgate (cada letra um recorte com fonte e papel diferentes), faixa construtivista
// preta na diagonal, fibras de papel que voam no impacto, tesoura de duas lâminas, mão-indicador ☞ gravada,
// câmera de "rostrum" em degraus, acabamento com grão de filme, poeira e vinheta.
// As imagens de papel, jornal, mão e Terra vêm do próprio repositório (prontas em demos/06-collage/assets/gen).
const PX = window.PX;
export const W = PX.W, H = PX.H, V = PX.vertical, ALPHA = PX.alpha, DUR = PX.dur, S = PX.u(1);
const D = '/mg15.06-collage/assets/';
export const PI = Math.PI, DEG = PI / 180;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, u) => a + (b - a) * u;
export const eOut = (x) => 1 - Math.pow(1 - clamp(x), 3);
export const eIO = (x) => (x = clamp(x), x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export function hash(a, b = 0) { let h = (a * 374761393 + b * 668265263 + 1013904223) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
export const K = (t) => Math.floor(t * 12 + 1e-4);            // passo de 12 qps
export const Q = (t) => K(t) / 12;
export const ks = (t, t0) => K(t) - Math.round(t0 * 12);      // passos desde a deixa
export const q12 = (t) => Math.round(t * 12) / 12;            // deixa no grid de 1/12 s
export function jit(id, t, amp = 2, fps = 12) {               // tremor de mão semeado (px, px, rad)
  const k = Math.floor(t * fps + 1e-4);
  return [(hash(id, k) * 2 - 1) * amp * S, (hash(id + 71, k) * 2 - 1) * amp * S, (hash(id + 913, k) * 2 - 1) * amp * 0.2 * DEG];
}
// batida: a peça cai da "câmera" e bate exatamente em t0 (achata no impacto, a sombra recolhe)
export function slap(t, t0, pre = 3) {
  const k = ks(t, t0);
  if (k < -pre) return null;
  if (k < 0) { const u = -k / pre; return { s: 1 + 0.38 * u * u + 0.05 * u, lift: u, k }; }
  if (k === 0) return { s: 0.972, lift: 0, k, sq: 1 };
  if (k === 1) return { s: 1.01, lift: 0.03, k };
  return { s: 1, lift: 0, k };
}
export function shadow(c, lift = 0, a = 0.36) {
  c.shadowColor = `rgba(34,20,8,${a + 0.08 * Math.min(lift, 1)})`;
  c.shadowBlur = (5 + lift * 34) * S; c.shadowOffsetX = (3 + lift * 24) * S; c.shadowOffsetY = (5 + lift * 34) * S;
}
export function noShadow(c) { c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0; }
export const boil = (moving) => (moving ? { amp: 2, fps: 12 } : { amp: 1.1, fps: 6 });
export function piece(c, img, x, y, o = {}) {
  const { rot = 0, s = 1, sx = 1, sy = 1, ax = 0.5, ay = 0.5, lift = 0, id = 1, t = 0, amp = 2, fps = 12, alpha = 1, sh = true } = o;
  const [jx, jy, jr] = amp ? jit(id, t, amp, fps) : [0, 0, 0];
  c.save(); c.translate(x + jx, y + jy); c.rotate(rot + jr); c.scale(s * sx, s * sy);
  if (sh) shadow(c, lift); c.globalAlpha = alpha;
  c.drawImage(img, -img.width * ax, -img.height * ay);
  c.restore();
}
export const off = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
// borda branca de tesoura: dilata o alfa r px
export function rimmed(img, r, col = '#F4EFE4') {
  const p = Math.ceil(r) + 2, c = off(img.width + 2 * p, img.height + 2 * p), x = c.getContext('2d');
  for (let i = 0; i < 28; i++) { const a = i / 28 * 2 * PI; x.drawImage(img, p + Math.cos(a) * r, p + Math.sin(a) * r); }
  x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = 'source-over'; x.drawImage(img, p, p); c.pad = p; return c;
}
// quadrilátero recortado à mão (cantos com desvio semeado)
export function cutQuad(c, w, h, seed, j = 5) {
  const p = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  c.beginPath();
  p.forEach(([x, y], i) => { const dx = (hash(seed, i) * 2 - 1) * j * S, dy = (hash(seed + 5, i) * 2 - 1) * j * S; i ? c.lineTo(x + dx, y + dy) : c.moveTo(x + dx, y + dy); });
  c.closePath();
}
// faixa rasgada (bordas de cima/baixo levemente irregulares, pontas rasgadas)
export function tornStrip(c, w, h, seed, rough = 10) {
  rough *= S; c.beginPath(); c.moveTo(-w / 2, -h / 2);
  for (let i = 1; i <= 24; i++) c.lineTo(-w / 2 + w * i / 24, -h / 2 + (hash(seed, i) - 0.5) * 3 * S);
  for (let i = 1; i <= 10; i++) c.lineTo(w / 2 + (hash(seed + 1, i) - 0.5) * rough * 2, -h / 2 + h * i / 10);
  for (let i = 1; i <= 24; i++) c.lineTo(w / 2 - w * i / 24, h / 2 + (hash(seed + 2, i) - 0.5) * 3 * S);
  for (let i = 1; i < 10; i++) c.lineTo(-w / 2 + (hash(seed + 3, i) - 0.5) * rough * 2, h / 2 - h * i / 10);
  c.closePath();
}
// fibras de papel e poeira que saltam do impacto por 2 passos (k = 0, 1). pts: [x, y, dx, dy]
export function flecks(c, pts, k, seed, n = 6) {
  if (k < 0 || k > 1) return;
  c.save(); noShadow(c); c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const [px, py, dx, dy] = pts[i % pts.length];
    const a = Math.atan2(dy, dx) + (hash(seed, i) - 0.5) * 1.1, d = (12 + hash(seed + 1, i) * 22) * (k + 1) * S;
    const x = px + Math.cos(a) * d, y = py + Math.sin(a) * d;
    c.globalAlpha = k ? 0.45 : 0.92;
    if (i % 3 === 2) { c.fillStyle = 'rgba(30,20,10,.85)'; c.beginPath(); c.arc(x, y, (2 + hash(seed + 2, i) * 2.5) * S, 0, 2 * PI); c.fill(); }
    else {
      const L = (10 + hash(seed + 3, i) * 14) * S, b = a + (hash(seed + 4, i) - 0.5) * 2.2;
      c.strokeStyle = '#F3EDDF'; c.lineWidth = 2.6 * S;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(b) * L * 0.6, y + Math.sin(b) * L * 0.6, x + Math.cos(a) * L, y + Math.sin(a) * L); c.stroke();
    }
  }
  c.restore();
}
// tesoura de papel (duas lâminas num pino)
export function scissors(c, x, y, rot, open, s = 1) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s * S, s * S);
  for (const pass of [0, 1]) for (const sgn of [-1, 1]) {
    c.save(); c.rotate(sgn * open);
    c.beginPath(); c.moveTo(-8, 0); c.lineTo(110, 0); c.lineTo(86, 5 * sgn); c.lineTo(30, 10 * sgn); c.lineTo(-8, 9 * sgn); c.closePath();
    c.lineWidth = pass ? 0 : 11; c.strokeStyle = '#F2ECDF'; c.fillStyle = '#16130F'; c.lineJoin = 'miter';
    if (!pass) { shadow(c, 0.25); c.stroke(); noShadow(c); } else c.fill();
    c.beginPath(); c.ellipse(-50, 18 * -sgn, 22, 15, 0.25 * sgn, 0, 2 * PI);
    c.lineWidth = pass ? 9 : 19; c.strokeStyle = pass ? (sgn > 0 ? '#D2261C' : '#16130F') : '#F2ECDF'; c.stroke();
    c.beginPath(); c.moveTo(-4, 0); c.lineTo(-32, 11 * -sgn); c.lineWidth = pass ? 8 : 18; c.stroke();
    c.restore();
  }
  c.beginPath(); c.arc(0, 0, 4, 0, 2 * PI); c.fillStyle = '#F2ECDF'; c.fill();
  c.restore();
}
// fita washi
export function tape(c, img, x, y, w, rot, seed, t) {
  const [jx, jy, jr] = jit(seed, t, 1, 6);
  c.save(); c.translate(x + jx, y + jy); c.rotate(rot + jr); shadow(c, 0, 0.18);
  c.globalAlpha = 0.92; c.drawImage(img, 0, 0, 700, 300, -w / 2, -26 * S, w, 52 * S); c.restore();
}
export function monoText(c, s, x, y, size = 19, color = 'rgba(22,19,15,.82)', ls = 3, align = 'left') {
  c.save(); c.font = `500 ${size * S}px "Plex Mono"`; c.letterSpacing = ls * S + 'px'; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'alphabetic';
  c.fillText(s, x, y); c.restore();
}
// brad de latão (articulação de fantoche)
export function brad(c, x, y, r = 15) {
  c.save(); shadow(c, 0.05, 0.5); r *= S;
  const g = c.createRadialGradient(x - r / 3, y - r / 2.5, 1, x, y, r); g.addColorStop(0, '#FFE9A6'); g.addColorStop(0.35, '#D6A945'); g.addColorStop(1, '#7A5516');
  c.beginPath(); c.arc(x, y, r, 0, 2 * PI); c.fillStyle = g; c.fill(); noShadow(c);
  c.lineWidth = 1.6 * S; c.strokeStyle = 'rgba(60,38,8,.9)'; c.stroke(); c.restore();
}

// ------------------------------------------------------------------ meio-tom (retícula do prep.py do original, em canvas)
// src: canvas em tons (desenho procedural ou foto); devolve canvas com pontos de tinta numa grade girada, sobre papel
export function meioTom(src, o = {}) {
  const period = (o.periodo ?? 6.5) * Math.max(0.7, S), ang = (o.angulo ?? 45) * DEG, w = src.width, h = src.height;
  const sx = src.getContext('2d').getImageData(0, 0, w, h).data, out = off(w, h), ox = out.getContext('2d'), im = ox.createImageData(w, h), d = im.data;
  const ink = o.tinta ?? [28, 24, 20], paper = o.papel ?? [244, 239, 228], ca = Math.cos(ang), sa = Math.sin(ang), aa = 1.6 / period;
  const cor = o.cor;   // modo cor: os pontos levam a cor da fonte (riso CMYK simplificado)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, A = sx[i + 3]; if (A < 8) { d[i + 3] = 0; continue; }
    const r = sx[i], g = sx[i + 1], b = sx[i + 2], L = (r * 0.3 + g * 0.59 + b * 0.11) / 255;
    const u = (x * ca + y * sa) / period, v = (-x * sa + y * ca) / period;
    const T = (Math.cos(2 * PI * u) + Math.cos(2 * PI * v)) * 0.25 + 0.5;
    const cov = clamp(1 - L * (o.claro ?? 1.05)), dot = clamp((cov - T) / aa + 0.5);
    const tone = 0.3, base = paper.map((p) => p * (1 - tone + tone * L));
    const tc = cor ? [r * 0.55, g * 0.55, b * 0.55] : ink;
    d[i] = base[0] * (1 - dot) + tc[0] * dot; d[i + 1] = base[1] * (1 - dot) + tc[1] * dot; d[i + 2] = base[2] * (1 - dot) + tc[2] * dot; d[i + 3] = A;
  }
  ox.putImageData(im, 0, 0);
  return out;
}

// ------------------------------------------------------------------ carregamento
export const I = {};
const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(src); i.src = src; });
export let X = null, cv = null, PAT = {};
export async function iniciar() {
  document.documentElement.style.background = ALPHA ? 'transparent' : '#16130F';
  const st = document.createElement('style'); st.textContent = `html,body{margin:0;overflow:hidden;background:${ALPHA ? 'transparent' : '#16130F'}}canvas{display:block}`; document.head.appendChild(st);
  cv = document.createElement('canvas'); cv.width = W; cv.height = H; document.body.appendChild(cv);
  X = cv.getContext('2d');
  const nomes = { kraft: 'page_kraft.jpg', red: 'page_red.jpg', news_a: 'news_a.png', news_b: 'news_b.png', manicule: 'manicule.png', earth: 'earth.png', wedge: 'space_wedge.png',
    grain: 'grain_film35_2048.png', dust1: 'dust_01_3840x2160.png', dust2: 'dust_03_3840x2160.png', tapeW: 'washi_solid_14.png', tapeK: 'washi_solid_12.png' };
  await Promise.all(Object.entries(nomes).map(async ([k, f]) => { I[k] = await load(D + f); }));
  await Promise.all(Object.values(I).map((i) => i.decode()));
  const ff = [['Anton', 'Anton-Regular.ttf', '400'], ['Bebas', 'BebasNeue-Regular.ttf', '400'], ['Plex Mono', 'IBMPlexMono-Medium.ttf', '500'], ['Plex Mono', 'IBMPlexMono-SemiBold.ttf', '600'],
    ['Instrument', 'InstrumentSerif-Regular.ttf', '400'], ['Instrument', 'InstrumentSerif-Italic.ttf', '400', 'italic']];
  for (const [f, a, w, s] of ff) { const x = new FontFace(f, `url(${D}${a})`, { weight: w, style: s || 'normal' }); document.fonts.add(x); await x.load(); }
  I.maniR = rimmed(I.manicule, 3.5);
  PAT = { red: X.createPattern(I.red, 'repeat'), news: X.createPattern(I.news_a, 'repeat'), kraft: X.createPattern(I.kraft, 'repeat') };
  // a "foto do abismo": o recorte de nebulosa do original virado para azul-petróleo de fundo do mar
  const ab = off(I.wedge.width, I.wedge.height), ax = ab.getContext('2d'); ax.filter = 'hue-rotate(165deg) saturate(0.85) brightness(0.8)'; ax.drawImage(I.wedge, 0, 0); I.abismo = ab;
  I.dust = [I.dust1, I.dust2].map((img) => { const c = off(W, H), x = c.getContext('2d'); x.filter = 'invert(1)'; x.drawImage(img, 0, 0, W, H); return c; });
  return X;
}
// fundo de página (kraft ou vermelho) cobrindo a tela
export function pagina(c, img = I.kraft) {
  const s = Math.max(W / img.width, H / img.height);
  c.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
}
// acabamento: grão de filme, poeira (troca a cada 2 passos), vinheta quente
export function finish(c, t) {
  const k = K(t);
  c.save(); c.globalCompositeOperation = 'overlay'; c.globalAlpha = ALPHA ? 0.12 : 0.26;
  if (!ALPHA) c.drawImage(I.grain, -Math.floor(hash(k, 1) * 120), -Math.floor(hash(k, 2) * 900), Math.max(2048, W + 200), Math.max(2048, H + 1000));
  c.restore();
  if (ALPHA) return;
  c.save(); c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.35; c.drawImage(I.dust[Math.floor(k / 2) % 2], (k % 3) * -3, 0, W + 6, H); c.restore();
  const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.62);
  g.addColorStop(0, 'rgba(40,20,5,0)'); g.addColorStop(1, 'rgba(40,20,5,.28)');
  c.save(); c.globalCompositeOperation = 'multiply'; c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore();
}
// câmera de "rostrum" em degraus de 6 qps: leve aproximação, solavanco nos impactos fortes
export function rostrum(c, t, o = {}) {
  const q6 = Math.floor(t * 6 + 1e-4) / 6;
  let z = 1 + (o.zoom ?? 0.03) * eIO(q6 / DUR), cx = 0, cy = 0;
  for (const tb of o.socos || []) { const k = ks(t, tb); if (k >= 0 && k < 4) { z += [0.05, 0.03, 0.012, 0.004][k]; cx += [10, -6, 3, 0][k] * S; cy += [18, -10, 4, 0][k] * S; } }
  const px = o.px ?? W / 2, py = o.py ?? H / 2;
  c.translate(px + cx, py + cy); c.scale(z, z); c.translate(-px, -py);
}

// ------------------------------------------------------------------ peças de tipografia
const FONTES = [{ f: 'Anton', w: 400, dy: 0.06 }, { f: 'Bebas', w: 400, dy: 0.08 }, { f: 'Instrument', w: 400, dy: 0.08 }, { f: 'Anton', w: 400, dy: 0.06 }, { f: 'Instrument', w: 400, dy: 0.08, it: 1 }];
export const bgOf = (b) => (b === 'kraft' ? PAT.kraft : b === 'news' ? PAT.news : b === 'red' ? PAT.red : b === 'ink' ? '#16130F' : '#F2ECDF');
// bilhete de resgate: cada letra num recorte com fonte/papel próprios. Devolve a lista de chips posicionados.
// caixa: {x, y, w, h} (centro e tamanho máximos), linhas quebradas por palavra
export function ransom(txt, caixa, o = {}) {
  const fundos = o.fundos ?? ['news', 'red', 'ink', 'cream', 'news', 'kraft', 'cream', 'red'];
  const pal = String(txt).split(/\s+/).filter(Boolean);
  const R = (i, k) => hash(o.semente ?? 41, i * 13 + k);
  // tamanho: largura de chip ~0.8 do corpo; procura o corpo que cabe na caixa com quebra por palavras
  let best = null;
  for (let size = (o.max ?? 230) * S; size > 24 * S; size *= 0.93) {
    const cw = size * 0.78, gap = size * 0.08, sp = size * 0.32, lh = size * 1.12;
    const lines = []; let cur = [], lw = 0;
    for (const p of pal) { const w = p.length * (cw + gap) - gap; if (cur.length && lw + sp + w > caixa.w) { lines.push(cur); cur = []; lw = 0; } cur.push(p); lw += (cur.length > 1 ? sp : 0) + w; }
    if (cur.length) lines.push(cur);
    const tooWide = lines.some((l) => l.reduce((a, p) => a + p.length * (cw + gap) - gap, 0) + sp * (l.length - 1) > caixa.w);
    if (!tooWide && lines.length * lh <= caixa.h && lines.length <= (o.maxLinhas ?? 3)) { best = { size, cw, gap, sp, lh, lines }; break; }
  }
  if (!best) best = { size: 24 * S, cw: 19 * S, gap: 2 * S, sp: 8 * S, lh: 27 * S, lines: [pal] };
  const { size, cw, gap, sp, lh, lines } = best, chips = [];
  let i = 0;
  lines.forEach((l, li) => {
    const lw = l.reduce((a, p) => a + p.length * (cw + gap) - gap, 0) + sp * (l.length - 1);
    let x = caixa.x - lw / 2 * (o.alinhar === 'esq' ? 0 : 1) + (o.alinhar === 'esq' ? -caixa.w / 2 : 0), y = caixa.y - (lines.length - 1) * lh / 2 + li * lh;
    l.forEach((p, pi) => {
      for (const ch of [...p]) {
        const f = FONTES[Math.floor(R(i, 1) * FONTES.length)], bg = fundos[Math.floor(R(i, 2) * fundos.length)];
        const fg = bg === 'ink' || bg === 'red' ? '#F2ECDF' : (R(i, 3) < 0.25 ? '#D2261C' : '#16130F');
        chips.push({ ch, f, bg, fg, x: x + cw / 2, y: y + (R(i, 4) - 0.5) * size * 0.12, w: cw * (0.92 + R(i, 5) * 0.16), h: size * (1.0 + R(i, 6) * 0.14), rot: (R(i, 7) - 0.5) * 12 * DEG, seed: 200 + i, size: size * (0.86 + R(i, 8) * 0.18), i });
        x += cw + gap; i++;
      }
      x += sp - gap;
    });
  });
  return { chips, size };
}
export function chip(c, q, t, sl) {
  const [jx, jy, jr] = jit(q.seed, t, sl.lift > 0 ? 2 : 1.1, sl.lift > 0 ? 12 : 6);
  c.save(); c.translate(q.x + jx + 30 * S * sl.lift, q.y + jy - 40 * S * sl.lift); c.rotate(q.rot + jr); c.scale(sl.s, sl.s);
  cutQuad(c, q.w + 10 * S, q.h + 10 * S, q.seed, 5); c.fillStyle = '#F2ECDF'; shadow(c, sl.lift); c.fill(); noShadow(c);
  cutQuad(c, q.w, q.h, q.seed + 9, 4); c.fillStyle = bgOf(q.bg); c.fill();
  if (q.bg === 'news') { c.fillStyle = 'rgba(236,229,214,.55)'; c.fill(); }
  c.fillStyle = q.fg; c.font = `${q.f.it ? 'italic ' : ''}${q.f.w} ${q.size * (q.f.f === 'Instrument' ? 1.05 : 0.9)}px "${q.f.f}"`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(q.ch, 0, q.size * q.f.dy);
  c.restore();
}
// faixa construtivista: tira rasgada preta na diagonal com texto em Anton creme, desliza e bate
export function faixa(c, t, t0, o) {
  const sb = slap(t, t0, 2); if (!sb) return;
  const [jx, jy, jr] = jit(o.seed ?? 15, t, sb.k < 2 ? 2 : 1.1, sb.k < 2 ? 12 : 6);
  const slide = sb.k < 0 ? (-sb.k) * 260 * S : 0;
  c.save(); c.translate(o.x + jx - slide, o.y + jy + slide * 0.18); c.rotate((o.rot ?? -10) * DEG + jr); c.scale(sb.s, sb.s);
  tornStrip(c, o.w, o.h, o.seed ?? 16, 14); shadow(c, sb.lift); c.fillStyle = o.fundo ?? '#16130F'; c.fill(); noShadow(c);
  if (o.fundo === 'news') { c.fillStyle = PAT.news; c.fill(); c.fillStyle = 'rgba(236,229,214,.5)'; c.fill(); }
  c.fillStyle = o.cor ?? '#F2ECDF'; c.font = `${o.peso ?? 400} ${o.fs}px "${o.fonte ?? 'Anton'}"`; c.letterSpacing = (o.ls ?? 2.5) * S + 'px'; c.textBaseline = 'middle'; c.textAlign = o.alinhar ?? 'left';
  c.fillText(o.texto, o.tx ?? -o.w / 2 + 40 * S, (o.dy ?? 0.06) * o.fs);
  c.restore();
}
// mede a largura de um texto numa fonte
export function medir(txt, font, ls = 0) { X.save(); X.font = font; X.letterSpacing = ls + 'px'; const w = X.measureText(txt).width; X.restore(); return w; }
// encolhe a fonte até caber em largura
export function caberFonte(txt, fam, peso, max, larg, ls = 0) { let s = max; while (s > 10 && medir(txt, `${peso} ${s}px "${fam}"`, ls * S) > larg) s *= 0.95; return s; }

// ------------------------------------------------------------------ laço (relógio renderAt)
export function rodar(desenhar) {
  window.renderAt = async (t) => {
    t = clamp(t, 0, DUR - 1e-4);
    X.setTransform(1, 0, 0, 1, 0, 0); noShadow(X); X.globalAlpha = 1; X.globalCompositeOperation = 'source-over'; X.letterSpacing = '0px';
    X.clearRect(0, 0, W, H);
    desenhar(X, t);
    X.setTransform(1, 0, 0, 1, 0, 0); noShadow(X);
    finish(X, t);
  };
  window.DEMO = { width: W, height: H, fps: 30, duration: DUR };
  window.renderAt(0).then(() => { window.__ready = true; });
}

// ------------------------------------------------------------------ recortes do fundo do mar (desenho em tons → meio-tom → borda de tesoura)
// O original usa fotos de domínio público reticuladas; aqui as figuras do tema são desenhadas em tons e passam pela
// mesma retícula e pela mesma borda branca, para parecerem impressas e recortadas.
function sombreado(x, cx, cy, r, claro, escuro) { const g = x.createRadialGradient(cx - r * 0.35, cy - r * 0.45, r * 0.05, cx, cy, r * 1.1); g.addColorStop(0, claro); g.addColorStop(1, escuro); return g; }
export function peixeLanterna() {
  const c = off(640, 460), x = c.getContext('2d');
  x.translate(40, 40);
  // corpo
  x.beginPath(); x.moveTo(60, 200); x.bezierCurveTo(70, 70, 260, 20, 380, 90); x.bezierCurveTo(470, 140, 470, 300, 380, 330);
  x.bezierCurveTo(280, 370, 120, 350, 60, 260); x.closePath(); x.fillStyle = sombreado(x, 250, 180, 230, '#9a9a9a', '#151515'); x.fill();
  // cauda
  x.beginPath(); x.moveTo(400, 170); x.lineTo(540, 90); x.quadraticCurveTo(520, 200, 545, 320); x.lineTo(400, 250); x.closePath(); x.fillStyle = sombreado(x, 470, 200, 120, '#808080', '#1c1c1c'); x.fill();
  // boca aberta + dentes
  x.beginPath(); x.moveTo(60, 200); x.quadraticCurveTo(110, 235, 70, 270); x.quadraticCurveTo(150, 260, 175, 225); x.quadraticCurveTo(140, 190, 60, 200); x.fillStyle = '#050505'; x.fill();
  x.fillStyle = '#efefef'; for (let i = 0; i < 7; i++) { const tx = 72 + i * 15; x.beginPath(); x.moveTo(tx, 205 + i * 2); x.lineTo(tx + 6, 228 + (i % 2) * 6); x.lineTo(tx + 11, 207 + i * 2); x.fill(); }
  for (let i = 0; i < 6; i++) { const tx = 80 + i * 15; x.beginPath(); x.moveTo(tx, 262 - i * 3); x.lineTo(tx + 6, 238); x.lineTo(tx + 11, 260 - i * 3); x.fill(); }
  // olho
  x.beginPath(); x.arc(205, 145, 22, 0, 2 * PI); x.fillStyle = '#f0f0f0'; x.fill(); x.beginPath(); x.arc(210, 147, 11, 0, 2 * PI); x.fillStyle = '#000'; x.fill();
  // nadadeiras
  x.beginPath(); x.moveTo(260, 250); x.quadraticCurveTo(300, 330, 230, 360); x.quadraticCurveTo(250, 300, 220, 270); x.closePath(); x.fillStyle = '#3a3a3a'; x.fill();
  x.beginPath(); x.moveTo(250, 60); x.quadraticCurveTo(300, 10, 340, 70); x.closePath(); x.fillStyle = '#4a4a4a'; x.fill();
  // isca luminosa
  x.strokeStyle = '#2a2a2a'; x.lineWidth = 7; x.beginPath(); x.moveTo(190, 70); x.quadraticCurveTo(120, -10, 40, 40); x.stroke();
  x.beginPath(); x.arc(36, 46, 22, 0, 2 * PI); x.fillStyle = sombreado(x, 36, 46, 22, '#ffffff', '#b8b8b8'); x.fill();
  return rimmed(meioTom(c, { periodo: 6, angulo: 45 }), 4);
}
export function aguaViva() {
  const c = off(360, 560), x = c.getContext('2d');
  x.translate(180, 150);
  for (let i = 0; i < 9; i++) { const ox = -110 + i * 27; x.strokeStyle = i % 2 ? '#c46fd0' : '#e9a5d8'; x.lineWidth = i % 3 ? 7 : 12; x.beginPath(); x.moveTo(ox, 40);
    for (let s = 1; s <= 8; s++) x.quadraticCurveTo(ox + Math.sin(s * 1.3 + i) * 28, 40 + s * 44 - 22, ox + Math.sin(s * 0.9 + i * 2) * 14, 40 + s * 44); x.stroke(); }
  x.beginPath(); x.moveTo(-150, 50); x.bezierCurveTo(-160, -150, 160, -150, 150, 50); x.quadraticCurveTo(100, 30, 50, 55); x.quadraticCurveTo(0, 30, -50, 55); x.quadraticCurveTo(-100, 30, -150, 50); x.closePath();
  x.fillStyle = sombreado(x, 0, -40, 160, '#ffd6f2', '#9b3fb0'); x.fill();
  return rimmed(meioTom(c, { periodo: 6, angulo: 15, cor: true, claro: 0.9 }), 4);
}
export function batiscafo() {
  const c = off(720, 420), x = c.getContext('2d');
  x.translate(20, 30);
  // flutuador (o "charuto" do Trieste)
  x.beginPath(); x.moveTo(40, 120); x.bezierCurveTo(40, 30, 160, 10, 360, 10); x.bezierCurveTo(560, 10, 670, 50, 680, 110); x.bezierCurveTo(670, 175, 560, 200, 360, 200); x.bezierCurveTo(160, 200, 40, 190, 40, 120); x.closePath();
  x.fillStyle = sombreado(x, 340, 90, 320, '#ffe9a6', '#c2571c'); x.fill();
  x.strokeStyle = '#7a3412'; x.lineWidth = 5; for (const sx of [180, 330, 480]) { x.beginPath(); x.moveTo(sx, 14); x.lineTo(sx, 198); x.stroke(); }
  // torre
  x.beginPath(); x.roundRect(300, -20, 90, 40, 8); x.fillStyle = '#d97b2e'; x.fill();
  // gôndola esférica + janela + haste
  x.fillStyle = '#5a5a5a'; x.fillRect(335, 195, 26, 40);
  x.beginPath(); x.arc(348, 290, 70, 0, 2 * PI); x.fillStyle = sombreado(x, 348, 290, 70, '#d9d9d9', '#2a2a2a'); x.fill();
  x.beginPath(); x.arc(320, 300, 17, 0, 2 * PI); x.fillStyle = '#ffe58a'; x.fill(); x.lineWidth = 6; x.strokeStyle = '#111'; x.stroke();
  return rimmed(meioTom(c, { periodo: 6, angulo: 20, cor: true, claro: 0.95 }), 4);
}
// recorte de "foto do abismo": cunha rasgada da foto reticulada em azul-petróleo
export function fotoAbismo(w, h, seed = 3) {
  const c = off(w, h), x = c.getContext('2d');
  x.beginPath();
  const n = 40; for (let i = 0; i <= n; i++) x.lineTo(w * i / n, (hash(seed, i) - 0.5) * 18);
  for (let i = 0; i <= 14; i++) x.lineTo(w + (hash(seed + 1, i) - 0.5) * 18, h * i / 14);
  for (let i = n; i >= 0; i--) x.lineTo(w * i / n, h + (hash(seed + 2, i) - 0.5) * 18);
  for (let i = 14; i >= 0; i--) x.lineTo((hash(seed + 3, i) - 0.5) * 18, h * i / 14);
  x.closePath(); x.save(); x.clip();
  const s = Math.max(w / I.abismo.width, h / I.abismo.height) * 1.3; x.drawImage(I.abismo, (w - I.abismo.width * s) / 2, (h - I.abismo.height * s) * 0.3, I.abismo.width * s, I.abismo.height * s);
  x.restore();
  return rimmed(meioTom(c, { periodo: 5, angulo: 30, cor: true, claro: 0.8 }), 5);
}
