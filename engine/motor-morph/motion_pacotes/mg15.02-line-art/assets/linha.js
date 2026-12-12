// Motor "Desenho em linha" do MOTOR MORPH (pacote mg15.02-line-art).
// Técnica adaptada de Vincentwei1021/mg-styles-15 · demos/02-line-art/film.js, licença MIT,
// Copyright (c) 2026 Vincentwei1021. Do original vêm: Canvas2D redesenhado por renderAt(t) (cada quadro é função
// pura de t); a linha única dourada (#E9D7A5) de largura constante e pontas redondas sobre azul-meia-noite, amostrada
// de caminhos SVG emendados (a cauda de uma figura é o começo da próxima); o tremor de mão por ruído (orgânico treme,
// arquitetura é régua); a caneta que desacelera nas curvas (comprimento pesado pela curvatura), com curva
// cubic-bezier(0.65,0,0.35,1) e pausas de pontuação por spline monótona; segmentos antigos que esmaecem para ~40%;
// brilho em duas passadas (desfoque 16 px e 3 px em "screen") sob o traço; a ponta acesa com rastro; a câmera virtual
// que segue a ponta e no fim recua para revelar o pôster; a passagem linha→preenchimento (moeda de ouro que incha a
// partir do anel, borda derretida, chanfro, brilho e eco); letras finas com espaçamento largo entrando de fora para
// dentro; fios finos assinados por um brilho; grade de pontos, poeira de luz, vinheta e grão.
// Aqui tudo vale para 1920x1080 e 1080x1920, o texto vem de MOTOR MORPH.campos e a paleta pode vir de MOTOR MORPH.cores.
import * as opentype from '/_vendor/lib/opentype.mjs';

const PX = window.PX;
export const W = PX.W, H = PX.H, V = PX.vertical, DUR = PX.dur, ALPHA = PX.alpha;
export const U = Math.min(W / 1920, H / 1080) * (V ? 1.5 : 1);
const RAIZ = '/mg15.02-line-art/assets/';

// ------------------------------------------------------------------ paleta
const ORIG = ['#0B1320', '#1A283E', '#E9D7A5', '#F2E6C4', '#FFF6DC', '#967D50'];
const COR = PX.cores(ORIG) || ORIG;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// fundo1 = meia-noite, fundo2 = luz do centro, acento = ouro da linha, texto = ouro claro das letras, extra1 = ponta quente, extra2 = ouro velho
export const NAVY = rgb(COR[0]), CEN = rgb(COR[1]), GOLD = rgb(COR[2]), TXT = rgb(COR[3]), HOT = rgb(COR[4]), AGED = rgb(COR[5]);
export const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

// ------------------------------------------------------------------ matemática (a do original)
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const inv = (a, b, x) => clamp((x - a) / (b - a));
export const smooth = (a, b, x) => { const t = inv(a, b, x); return t * t * (3 - 2 * t); };
export const smoother = (a, b, x) => { const t = inv(a, b, x); return t * t * t * (t * (t * 6 - 15) + 10); };
export function cubicBezier(p1x, p1y, p2x, p2y) {
  const bx = (t) => 3 * p1x * t * (1 - t) ** 2 + 3 * p2x * t * t * (1 - t) + t ** 3;
  const by = (t) => 3 * p1y * t * (1 - t) ** 2 + 3 * p2y * t * t * (1 - t) + t ** 3;
  return (x) => { if (x <= 0) return 0; if (x >= 1) return 1; let lo = 0, hi = 1; for (let i = 0; i < 28; i++) { const m = (lo + hi) / 2; if (bx(m) < x) lo = m; else hi = m; } return by((lo + hi) / 2); };
}
export const easeIO = cubicBezier(0.65, 0, 0.35, 1);   // a curva assinatura do estilo
export const easeOut = cubicBezier(0.16, 1, 0.3, 1);
export const easeSwell = cubicBezier(0.24, 0.3, 0.2, 1);
const rngN = PX.aleatorio(20260927); const LAT = Array.from({ length: 4096 }, () => rngN() * 2 - 1);
const vnoise = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(LAT[i & 4095], LAT[(i + 1) & 4095], u); };
export function monotone(xs, ys) {
  const n = xs.length, d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else { const h0 = xs[i] - xs[i - 1], h1 = xs[i + 1] - xs[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0]; if (x >= xs[n - 1]) return ys[n - 1];
    let k = 0; while (x > xs[k + 1]) k++;
    const h = xs[k + 1] - xs[k], s = (x - xs[k]) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * ys[k] + (s3 - 2 * s2 + s) * h * m[k] + (-2 * s3 + 3 * s2) * ys[k + 1] + (s3 - s2) * h * m[k + 1];
  };
}

// ------------------------------------------------------------------ telas
export const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.style.cssText = 'display:block';
document.body.style.cssText = `margin:0;overflow:hidden;background:${ALPHA ? 'transparent' : COR[0]}`;
document.documentElement.style.background = ALPHA ? 'transparent' : COR[0];
document.body.appendChild(cv);
export const ctx = cv.getContext('2d');
const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; };
const [lineC, lg] = mk(), [fillC, fg] = mk();
const svgM = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svgM.style.cssText = 'position:absolute;left:-10px;top:-10px;width:1px;height:1px;overflow:hidden';
document.body.appendChild(svgM);
export const LW = 3 * Math.max(0.9, U);   // largura constante da linha (tela)

// ------------------------------------------------------------------ câmera
export const cam0 = () => ({ cx: W / 2, cy: H / 2, z: 1 });
export const aplicar = (g, c) => { g.setTransform(1, 0, 0, 1, 0, 0); g.translate(W / 2, H / 2); g.scale(c.z, c.z); g.translate(-c.cx, -c.cy); };
export const tela = (c, x, y) => [W / 2 + (x - c.cx) * c.z, H / 2 + (y - c.cy) * c.z];

// ------------------------------------------------------------------ a caneta: uma linha contínua feita de peças
// pecas: [{d: 'M..' ou continuação, a: tremor em px}]; chaves: [[t, fração do traçado 0..1], ...] (repetir a fração = pausa)
export function caneta(pecas, { chaves, piso = 0.4, cauda = 130 * U, step = 0.6 } = {}) {
  const X = [], Y = [], S = [], Pi = [];
  const ini = {}, fim = {};
  let s0 = 0, last = null;
  pecas.forEach((pc, pi) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const d = pc.d.trim().startsWith('M') ? pc.d : `M${last[0]},${last[1]} ${pc.d}`;
    el.setAttribute('d', d); svgM.appendChild(el);
    const L = el.getTotalLength(), n = Math.max(2, Math.ceil(L / (step * Math.max(1, U))));
    ini[pc.n ?? pi] = s0;
    for (let k = pi === 0 ? 0 : 1; k <= n; k++) { const p = el.getPointAtLength((L * k) / n); X.push(p.x); Y.push(p.y); S.push(s0 + (L * k) / n); Pi.push(pi); }
    s0 += L; fim[pc.n ?? pi] = s0; last = [X[X.length - 1], Y[Y.length - 1]]; el.remove();
  });
  const N = X.length, TOTAL = S[N - 1];
  // tremor de mão (amplitude suavizada entre peças)
  const AMP = new Float32Array(N); for (let i = 0; i < N; i++) AMP[i] = (pecas[Pi[i]].a ?? 0.1) * U;
  { const tmp = Float32Array.from(AMP), R = 40; for (let i = 0; i < N; i++) { let acc = 0, c = 0; for (let k = -R; k <= R; k += 4) { acc += tmp[clamp(i + k, 0, N - 1)]; c++; } AMP[i] = acc / c; } }
  const WX = new Float32Array(N), WY = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - 2), b = Math.min(N - 1, i + 2); let tx = X[b] - X[a], ty = Y[b] - Y[a]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const w = AMP[i] * (0.75 * vnoise(S[i] / (17 * U)) + 0.45 * vnoise(S[i] / (5.5 * U) + 300));
    WX[i] = X[i] - ty * w; WY[i] = Y[i] + tx * w;
  }
  // densidade de curva → a caneta desacelera nas curvas (tau = comprimento pesado)
  const ANG = new Float32Array(N), TURN = new Float32Array(N), CORN = new Float32Array(N);
  for (let i = 0; i < N; i++) { const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1); ANG[i] = Math.atan2(Y[b] - Y[a], X[b] - X[a]); }
  for (let i = 1; i < N; i++) { let d = ANG[i] - ANG[i - 1]; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; TURN[i] = Math.abs(d); }
  { const st = TOTAL / N, sig = (7 * U) / st, R = Math.ceil(sig * 3), ker = []; for (let k = -R; k <= R; k++) ker.push(Math.exp((-k * k) / (2 * sig * sig)));
    const ks = ker.reduce((a, b) => a + b, 0); for (let i = 0; i < N; i++) { let acc = 0; for (let k = -R; k <= R; k++) { const j = i + k; if (j >= 0 && j < N) acc += TURN[j] * ker[k + R]; } CORN[i] = acc / ks / st * U; } }
  const TAU = new Float64Array(N); for (let i = 1; i < N; i++) TAU[i] = TAU[i - 1] + (S[i] - S[i - 1]) * (1 + 9 * Math.min(CORN[i], 0.3));
  const idxS = (s) => { let lo = 0, hi = N - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; } return lo; };
  const sTau = (tau) => { if (tau <= 0) return 0; if (tau >= TAU[N - 1]) return TOTAL; let lo = 0, hi = N - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (TAU[m] <= tau) lo = m; else hi = m; } return lerp(S[lo], S[hi], (tau - TAU[lo]) / (TAU[hi] - TAU[lo] || 1)); };
  const tauS = (s) => { const i = idxS(s), j = Math.min(N - 1, i + 1); return lerp(TAU[i], TAU[j], S[j] > S[i] ? (s - S[i]) / (S[j] - S[i]) : 0); };
  // chaves: fração (0..1 do tau) ou nome de peça ('nome>' = fim da peça)
  const marc = (m) => typeof m === 'number' ? m * TAU[N - 1] : tauS(m.endsWith('>') ? fim[m.slice(0, -1)] : ini[m]);
  const CH = chaves || [[0, 0], [1, 1]];
  const tauT = CH.length === 2 ? (t) => lerp(marc(CH[0][1]), marc(CH[1][1]), easeIO(inv(CH[0][0], CH[1][0], t))) : monotone(CH.map((k) => k[0]), CH.map((k) => marc(k[1])));
  const T0 = CH[0][0], T1 = CH[CH.length - 1][0];
  const cabeca = (t) => sTau(tauT(clamp(t, T0, T1)));
  const TD = new Float32Array(N); { let j = 0; for (let t = T0; t <= T1 + 1e-3; t += 1 / 600) { const s = cabeca(t); while (j < N && S[j] <= s) TD[j++] = t; } for (; j < N; j++) TD[j] = T1; }
  const ponto = (s) => { const i = idxS(s), j = Math.min(N - 1, i + 1), f = S[j] > S[i] ? clamp((s - S[i]) / (S[j] - S[i])) : 0; return [lerp(WX[i], WX[j], f), lerp(WY[i], WY[j], f)]; };
  return {
    N, TOTAL, ini, fim, T0, T1, X: WX, Y: WY,
    ponta: (t) => ponto(cabeca(t)),
    sAt: (t) => cabeca(t),
    tempoDe: (s) => TD[idxS(s)],
    // desenha a parte já traçada no contexto da linha (já com a câmera aplicada)
    desenhar(g, t, c, { brilho = 0, larg = 1, ate = null } = {}) {
      const sH = ate ?? cabeca(t), iH = idxS(sH);
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (let i0 = 0; i0 < iH; i0 += 12) {
        const i1 = Math.min(iH, i0 + 12), im = (i0 + i1) >> 1, age = t - TD[im];
        let b = piso + (1 - piso) * (1 - smooth(0.2, 1.5, age)) + brilho;
        const tp = cauda > 0 ? smooth(0, cauda, S[im]) : 1;
        const col = b <= 1 ? AGED.map((v, k) => lerp(v, GOLD[k], clamp((b - 0.4) / 0.6))) : GOLD.map((v, k) => lerp(v, HOT[k], clamp((b - 1) / 0.6)));
        const cc = ALPHA ? col : col.map((v, k) => lerp(NAVY[k], v, tp));
        g.lineWidth = (LW / c.z) * larg * (0.35 + 0.65 * tp); g.strokeStyle = ALPHA ? css(cc, 0.2 + 0.8 * tp) : css(cc);
        g.beginPath(); g.moveTo(WX[i0], WY[i0]); for (let i = i0 + 1; i <= i1; i++) g.lineTo(WX[i], WY[i]);
        if (i1 === iH) { const p = ponto(sH); g.lineTo(p[0], p[1]); }
        g.stroke();
      }
    },
  };
}

// ------------------------------------------------------------------ contorno de letras traçado pela caneta (Cormorant, opentype)
let FONTE = null;
export async function carregarFonte() {
  const ff = new FontFace('Cormorant Garamond', `url(${RAIZ}CormorantGaramond-VF.ttf)`, { weight: '300 700' });
  document.fonts.add(ff); await ff.load();
  for (const w of [400, 500, 600]) await document.fonts.load(`${w} 40px "Cormorant Garamond"`, 'ÁÃÇÉÊÍÓÕÚáãçéêíóõú');
  await document.fonts.load('italic 500 40px "Cormorant Garamond"', 'á').catch(() => {});
  const buf = await (await fetch(RAIZ + 'CormorantGaramond-VF.ttf')).arrayBuffer();
  FONTE = opentype.parse(buf);
}
// contornos (polilinhas fechadas) de um texto, com espaçamento extra (em em) e alinhamento
export function contornos(txt, { x, y, size, track = 0.04, alinhar = 'meio' }) {
  const ch = [...txt], adv = ch.map((c) => FONTE.charToGlyph(c).advanceWidth * (size / FONTE.unitsPerEm));
  const larg = adv.reduce((a, b) => a + b, 0) + track * size * (ch.length - 1);
  let xx = alinhar === 'meio' ? x - larg / 2 : alinhar === 'dir' ? x - larg : x;
  const out = [];
  ch.forEach((c, gi) => {
    const p = FONTE.charToGlyph(c).getPath(xx, y, size);
    let cur = [], lx = 0, ly = 0;
    const fecha = () => { if (cur.length > 2) { const L = cur.reduce((a, q, i) => a + (i ? Math.hypot(q[0] - cur[i - 1][0], q[1] - cur[i - 1][1]) : 0), 0) + Math.hypot(cur[0][0] - cur.at(-1)[0], cur[0][1] - cur.at(-1)[1]); out.push({ pts: [...cur, cur[0]], L, gi, x0: xx }); } cur = []; };
    for (const m of p.commands) {
      if (m.type === 'M') { fecha(); cur = [[m.x, m.y]]; lx = m.x; ly = m.y; }
      else if (m.type === 'L') { cur.push([m.x, m.y]); lx = m.x; ly = m.y; }
      else if (m.type === 'Q') { for (let k = 1; k <= 8; k++) { const u = k / 8, a = (1 - u) ** 2, b = 2 * u * (1 - u), cc = u * u; cur.push([a * lx + b * m.x1 + cc * m.x, a * ly + b * m.y1 + cc * m.y]); } lx = m.x; ly = m.y; }
      else if (m.type === 'C') { for (let k = 1; k <= 10; k++) { const u = k / 10, a = (1 - u) ** 3, b = 3 * u * (1 - u) ** 2, cc = 3 * u * u * (1 - u), d = u ** 3; cur.push([a * lx + b * m.x1 + cc * m.x2 + d * m.x, a * ly + b * m.y1 + cc * m.y2 + d * m.y]); } lx = m.x; ly = m.y; }
      else if (m.type === 'Z') fecha();
    }
    fecha();
    xx += adv[gi] + track * size;
  });
  return { contornos: out, larg, size, nG: ch.length };
}
export const larguraTexto = (txt, size, track = 0.04) => [...txt].reduce((a, c) => a + FONTE.charToGlyph(c).advanceWidth * (size / FONTE.unitsPerEm), 0) + track * size * ([...txt].length - 1);
// traça os contornos: cada um tem a própria caneta, todas na mesma velocidade, começando letra a letra
export function tracar(g, obj, t, c, { t0, stag = 0.05, vel = 900 * U, larg = 0.8 }) {
  const pontas = [];
  g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = (LW * larg) / c.z;
  for (const k of obj.contornos) {
    const ti = t0 + k.gi * stag, s = (t - ti) * vel;
    if (s <= 0) continue;
    const age = t - ti - k.L / vel, b = 0.62 + 0.38 * (1 - smooth(0.1, 1.2, age));
    g.strokeStyle = css(GOLD.map((v, i) => lerp(AGED[i], v, clamp((b - 0.4) / 0.6))));
    g.beginPath(); g.moveTo(k.pts[0][0], k.pts[0][1]);
    let acc = 0, ult = k.pts[0];
    for (let i = 1; i < k.pts.length; i++) {
      const q = k.pts[i], d = Math.hypot(q[0] - ult[0], q[1] - ult[1]);
      if (acc + d >= s) { const f = (s - acc) / (d || 1); const p = [lerp(ult[0], q[0], f), lerp(ult[1], q[1], f)]; g.lineTo(p[0], p[1]); pontas.push(p); break; }
      g.lineTo(q[0], q[1]); acc += d; ult = q;
    }
    g.stroke();
  }
  return pontas;
}
export const fimTraco = (obj, t0, stag = 0.05, vel = 900 * U) => Math.max(...obj.contornos.map((k) => t0 + k.gi * stag + k.L / vel));
// preenchimento das letras (linha → superfície): ouro com brilho diagonal
export function preencher(g, obj, a, { y0, y1 } = {}) {
  if (a <= 0.001) return;
  const p = new Path2D(); for (const k of obj.contornos) { p.moveTo(k.pts[0][0], k.pts[0][1]); for (const q of k.pts) p.lineTo(q[0], q[1]); p.closePath(); }
  const ys = obj.contornos.flatMap((k) => k.pts.map((q) => q[1])), ya = y0 ?? Math.min(...ys), yb = y1 ?? Math.max(...ys);
  const gr = g.createLinearGradient(0, ya, 0, yb);
  gr.addColorStop(0, css(HOT, a)); gr.addColorStop(0.45, css(GOLD, a)); gr.addColorStop(1, css(AGED.map((v, i) => lerp(v, GOLD[i], 0.45)), a));
  g.fillStyle = gr; g.fill(p, 'nonzero');
}

// ------------------------------------------------------------------ texto fino de espaçamento largo (entra de fora para dentro)
export const fonteCSS = (peso, s, it = false) => `${it ? 'italic ' : ''}${peso} ${s}px "Cormorant Garamond"`;
export function medir(txt, peso, s, track = 0, it = false) { ctx.save(); ctx.font = fonteCSS(peso, s, it); const w = [...txt].reduce((a, ch) => a + ctx.measureText(ch).width, 0) + track * s * Math.max(0, [...txt].length - 1); ctx.restore(); return w; }
export function caber(txt, { peso = 500, size, min = 14, maxW, maxH = 1e9, linhas = 2, lh = 1.2, track = 0, it = false }) {
  const pal = String(txt).trim().split(/\s+/).filter(Boolean);
  const quebra = (s, mw) => { const L = []; let cur = ''; for (const p of pal) { const tt = cur ? cur + ' ' + p : p; if (medir(tt, peso, s, track, it) <= mw || !cur) cur = tt; else { L.push(cur); cur = p; } } if (cur) L.push(cur); return L; };
  for (let s = size; ; s *= 0.95) {
    let L = quebra(s, maxW);
    if (L.length > 1) { let lo = 0, hi = maxW; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (quebra(s, m).length <= L.length) hi = m; else lo = m; } L = quebra(s, hi + 1); }
    const ok = L.length <= linhas && L.every((l) => medir(l, peso, s, track, it) <= maxW) && L.length * s * lh <= maxH;
    if (ok || s <= min) return { s, linhas: L, lh: s * lh, larg: Math.max(...L.map((l) => medir(l, peso, s, track, it))), peso, track, it };
  }
}
// letras entram com espaçamento aberto, do centro para fora, subindo 6 px (como a assinatura do original)
export function letreiro(g, fit, { x, y, alinhar = 'meio', t0, t, stag = 0.04, dur = 0.9, cor = TXT, alpha = 0.95, abre = 0.22 }) {
  g.font = fonteCSS(fit.peso, fit.s, fit.it); g.textBaseline = 'alphabetic';
  fit.linhas.forEach((ln, li) => {
    const ch = [...ln], ws = ch.map((c) => g.measureText(c).width), tot = ws.reduce((a, b) => a + b, 0) + fit.track * fit.s * (ch.length - 1);
    let xx = alinhar === 'meio' ? x - tot / 2 : alinhar === 'dir' ? x - tot : x;
    const mid = (ch.length - 1) / 2, yy = y + li * fit.lh;
    ch.forEach((c, i) => {
      const u = inv(t0 + li * 0.15 + Math.abs(i - mid) * stag, t0 + li * 0.15 + Math.abs(i - mid) * stag + dur, t), e = easeOut(u);
      if (u > 0) { g.globalAlpha = smooth(0, 0.8, u) * alpha; g.fillStyle = css(cor); g.fillText(c, xx + (1 - e) * abre * fit.s * (i - mid), yy + (1 - e) * 6 * U); }
      xx += ws[i] + fit.track * fit.s;
    });
  });
  g.globalAlpha = 1;
}
// texto revelado por uma máscara que anda da esquerda para a direita (a caneta "escreve" passando)
export function revelar(g, fit, { x, y, alinhar = 'meio', prog, cor = TXT, alpha = 0.95 }) {
  g.font = fonteCSS(fit.peso, fit.s, fit.it); g.textBaseline = 'alphabetic';
  fit.linhas.forEach((ln, li) => {
    const p = clamp(prog * fit.linhas.length - li); if (p <= 0) return;
    const w = medir(ln, fit.peso, fit.s, fit.track, fit.it), x0 = alinhar === 'meio' ? x - w / 2 : alinhar === 'dir' ? x - w : x, yy = y + li * fit.lh;
    g.save(); const fe = 40 * U, gr = g.createLinearGradient(x0 + (w + fe) * p - fe, 0, x0 + (w + fe) * p, 0);
    gr.addColorStop(0, css(cor, alpha)); gr.addColorStop(1, css(cor, 0)); g.fillStyle = gr;
    if (fit.track) { let xx = x0; for (const c of ln) { g.fillText(c, xx, yy); xx += g.measureText(c).width + fit.track * fit.s; } } else g.fillText(ln, x0, yy);
    g.restore();
  });
}
// fio fino de 1 px que sai do texto para os lados, assinado por um brilho na ponta
export function fios(g, c, { cx, y, meio, comp, t0, t1, t }) {
  const ru = easeIO(inv(t0, t1, t)), hl = comp * ru; if (ru <= 0) return;
  g.globalAlpha = 0.55; g.fillStyle = css(TXT); const rh = Math.max(1, U) / c.z;
  g.fillRect(cx - meio - hl, y - rh / 2, hl, rh); g.fillRect(cx + meio, y - rh / 2, hl, rh);
  g.globalAlpha = 1;
  const gv = smooth(t0 - 0.08, t0 + 0.02, t) * (1 - smooth(t1 - 0.05, t1 + 0.15, t));
  if (gv > 0) { const a = tela(c, cx - meio - hl, y), b = tela(c, cx + meio + hl, y); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'lighter';
    for (const [sx, sy] of [a, b]) { brilho(sx, sy, 12 * U, 0.3 * gv, '240,214,160'); brilho(sx, sy, 2.2 * U, 0.9 * gv, '255,250,236'); } ctx.restore(); }
}

// ------------------------------------------------------------------ luzes
export const brilho = (sx, sy, r, a, col) => { if (a <= 0.002 || r <= 0) return; const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, r); gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`); ctx.fillStyle = gr; ctx.fillRect(sx - r, sy - r, 2 * r, 2 * r); };
// a ponta da caneta: halo + núcleo quente, com rastro entre o quadro anterior e o atual
export function ponta(c, p, q, { vis = 1, t = 0, extra = 0 } = {}) {
  if (vis <= 0) return;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'lighter';
  const [sx, sy] = tela(c, p[0], p[1]), [qx, qy] = tela(c, q[0], q[1]);
  const fl = 1 + 0.05 * Math.sin(t * 29) + 0.04 * Math.sin(t * 13.7);
  brilho(sx, sy, 56 * U * fl, 0.09 * vis, '214,178,112');
  brilho(sx, sy, 40 * U, 0.3 * extra, '232,200,138');
  const ns = Math.min(8, Math.max(1, Math.ceil(Math.hypot(sx - qx, sy - qy) / 5)));
  for (let j = 0; j < ns; j++) { const f = j / ns, x = lerp(sx, qx, f), y = lerp(sy, qy, f), wj = (ns > 1 ? 1.6 / ns : 1) * (1 - 0.5 * f);
    brilho(x, y, 15 * U * fl, 0.34 * vis * wj, '238,210,150'); brilho(x, y, 3.2 * U, 0.95 * vis * (j === 0 ? 1 : wj * 0.6), '255,250,236'); }
  ctx.restore();
}

// ------------------------------------------------------------------ moeda: o anel incha em disco de ouro (linha → superfície)
export function moeda(c, t, { cx, cy, r, t0, inch = 0.24 }) {
  if (t < t0) return 0;
  const u = clamp((t - t0) / inch), e = easeSwell(u), ri = Math.max(0, r * (1 - Math.min(1, e)));
  const ov = t < t0 + 0.3 ? smooth(t0 + 0.12, t0 + 0.3, t) : 1 - smooth(t0 + 0.3, t0 + 0.45, t);
  const ro = r + 1.5 / c.z + r * 0.04 * ov;
  fg.setTransform(1, 0, 0, 1, 0, 0); fg.clearRect(0, 0, W, H); aplicar(fg, c);
  const lgr = fg.createLinearGradient(cx - r * 0.8, cy - r * 0.9, cx + r * 0.8, cy + r * 0.9);
  lgr.addColorStop(0, '#F2E0AE'); lgr.addColorStop(0.42, '#DDC284'); lgr.addColorStop(0.7, '#CCAB6C'); lgr.addColorStop(1, '#A8874E');
  fg.beginPath(); fg.arc(cx, cy, ro, 0, Math.PI * 2); if (ri > 0.3) { fg.moveTo(cx + ri, cy); fg.arc(cx, cy, ri, 0, Math.PI * 2, true); }
  fg.fillStyle = lgr; fg.fill('evenodd');
  fg.globalCompositeOperation = 'source-atop';
  const ra = 1 - smooth(0.62, 1, u);   // borda derretida que corre na frente do preenchimento
  if (ra > 0.01 && ri > 0.5) { const w6 = 6 * U / c.z, rim = fg.createRadialGradient(cx, cy, Math.max(0, ri - 0.5), cx, cy, ri + w6 + 22 * U / c.z), k6 = w6 / (w6 + 22 * U / c.z);
    rim.addColorStop(0, `rgba(255,246,220,${ra})`); rim.addColorStop(k6, `rgba(255,246,220,${0.85 * ra})`); rim.addColorStop(Math.min(0.99, k6 + 0.25), `rgba(233,215,165,${0.3 * ra})`); rim.addColorStop(1, 'rgba(233,215,165,0)');
    fg.fillStyle = rim; fg.fillRect(cx - r * 1.3, cy - r * 1.3, r * 2.6, r * 2.6); }
  { const cg = fg.createConicGradient(-Math.PI / 4 + 0.25 * smooth(t0, t0 + 3, t), cx, cy);   // brilho anisotrópico de metal batido
    [[0, 0.1], [0.12, 0], [0.37, -0.08], [0.5, 0.1], [0.62, 0], [0.87, -0.08], [1, 0.1]].forEach(([k, a]) => cg.addColorStop(k, a >= 0 ? `rgba(255,248,230,${a})` : `rgba(60,40,15,${-a})`));
    fg.fillStyle = cg; fg.fillRect(cx - r * 1.3, cy - r * 1.3, r * 2.6, r * 2.6); }
  const sh = clamp((t - t0 - 1.2) / 0.76);   // faixa de brilho que atravessa no fim
  if (sh > 0 && sh < 1) { const x = lerp(cx - r * 1.2, cx + r * 1.2, easeIO(sh)), nx = Math.cos(0.314), ny = -Math.sin(0.314), hw = 20 * U / c.z;
    const sg = fg.createLinearGradient(x - nx * hw, cy - ny * hw, x + nx * hw, cy + ny * hw), sa = 0.35 * Math.sin(Math.PI * sh) ** 0.5;
    sg.addColorStop(0, 'rgba(255,250,235,0)'); sg.addColorStop(0.5, `rgba(255,250,235,${sa})`); sg.addColorStop(1, 'rgba(255,250,235,0)'); fg.fillStyle = sg; fg.fillRect(cx - r * 1.3, cy - r * 1.3, r * 2.6, r * 2.6); }
  const bev = smooth(t0 + 0.25, t0 + 0.55, t);   // chanfro: luz de cima-esquerda
  if (bev > 0) { fg.globalCompositeOperation = 'source-over';
    const gl = fg.createLinearGradient(cx - r * 0.7, cy - r * 0.7, cx + r * 0.45, cy + r * 0.45); gl.addColorStop(0, `rgba(255,246,220,${0.8 * bev})`); gl.addColorStop(0.55, `rgba(255,246,220,${0.35 * bev})`); gl.addColorStop(1, 'rgba(255,246,220,0)');
    fg.lineWidth = 1.5 * U / c.z; fg.strokeStyle = gl; fg.beginPath(); fg.arc(cx, cy, ro - 0.75 / c.z, Math.PI * 0.86, Math.PI * 1.86); fg.stroke();
    const gd = fg.createLinearGradient(cx + r * 0.7, cy + r * 0.7, cx - r * 0.45, cy - r * 0.45); gd.addColorStop(0, `rgba(110,84,40,${0.95 * bev})`); gd.addColorStop(0.6, `rgba(110,84,40,${0.4 * bev})`); gd.addColorStop(1, 'rgba(110,84,40,0)');
    fg.lineWidth = 1 * U / c.z; fg.strokeStyle = gd; fg.beginPath(); fg.arc(cx, cy, ro - 0.5 / c.z, Math.PI * 1.86, Math.PI * 2.86); fg.stroke(); }
  fg.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(fillC, 0, 0);
  // bloom do impacto + halo que assenta
  const fb = 0.1 + 0.36 * Math.exp(-(((t - t0 - 0.033) / 0.11) ** 2));
  ctx.globalCompositeOperation = 'screen'; ctx.filter = `blur(${28 * U}px)`; ctx.globalAlpha = clamp(fb); ctx.drawImage(fillC, 0, 0);
  ctx.filter = `blur(${80 * U}px)`; ctx.globalAlpha = clamp(0.3 * Math.exp(-(((t - t0 - 0.05) / 0.2) ** 2))); ctx.drawImage(fillC, 0, 0);
  ctx.restore();
  // eco: anel de 1 px que sai da borda
  const eq = clamp((t - t0 - 0.05) / 0.9);
  if (eq > 0 && eq < 1) { ctx.save(); aplicar(ctx, c); ctx.lineWidth = Math.max(1, U) / c.z; ctx.strokeStyle = `rgba(240,222,176,${(0.75 * (1 - eq) ** 1.4).toFixed(3)})`; ctx.beginPath(); ctx.arc(cx, cy, r * (1 + 0.6 * (1 - (1 - eq) ** 2)), 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
  return u;
}

// ------------------------------------------------------------------ fundo, poeira de luz, acabamento
const MOTES = Array.from({ length: 44 }, (_, i) => { const r = PX.aleatorio(4000 + i * 17); return { x: r() * (W + 400) - 200, y: r() * (H + 200) - 80, d: 0.3 + r() * 1.3, s: 0.7 + r() * 1.6, a: 0.05 + r() * 0.11, ph: r() * 6.283, sp: 3 + r() * 9 }; });
export function fundo(c, t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.filter = 'none';
  if (ALPHA) { ctx.clearRect(0, 0, W, H); return; }
  ctx.fillStyle = css(NAVY); ctx.fillRect(0, 0, W, H);
  const rg = ctx.createRadialGradient(W * 0.5, H * 0.46, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.62);
  rg.addColorStop(0, css(CEN, 0.55)); rg.addColorStop(0.55, css(CEN.map((v, i) => lerp(v, NAVY[i], 0.5)), 0.25)); rg.addColorStop(1, 'rgba(4,8,14,0)');
  ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
  // grade de pontos (parallax de 55% da câmera)
  const gz = 1 + (c.z - 1) * 0.55, gcx = lerp(W / 2, c.cx, 0.55), gcy = lerp(H / 2, c.cy, 0.55), sp = 48 * U, r = 1.05 * U;
  ctx.fillStyle = `rgba(160,180,210,${0.075 + 0.05 * (1 - smooth(0.2, 0.5, t))})`;
  const x0 = gcx - W / 2 / gz, x1 = gcx + W / 2 / gz, y0 = gcy - H / 2 / gz, y1 = gcy + H / 2 / gz;
  for (let gx = Math.floor(x0 / sp) * sp; gx <= x1; gx += sp) for (let gy = Math.floor(y0 / sp) * sp; gy <= y1; gy += sp) { const sx = W / 2 + (gx - gcx) * gz, sy = H / 2 + (gy - gcy) * gz; ctx.fillRect(sx - r, sy - r, 2 * r, 2 * r); }
  // poeira de luz que sobe devagar, com profundidade
  ctx.globalCompositeOperation = 'screen';
  for (const m of MOTES) {
    const zl = 1 + (c.z - 1) * m.d, lx = lerp(W / 2, c.cx, m.d), ly = lerp(H / 2, c.cy, m.d);
    const wx = m.x + 12 * U * Math.sin(t * 0.37 + m.ph), wy = m.y - t * m.sp * U + 6 * U * Math.sin(t * 0.61 + m.ph * 1.7);
    const sx = W / 2 + (wx - lx) * zl, sy = H / 2 + (wy - ly) * zl; if (sx < -60 || sx > W + 60 || sy < -60 || sy > H + 60) continue;
    const rr = m.s * U * (0.7 + 0.8 * m.d) * Math.sqrt(zl) * (m.d > 1.1 ? 3.2 : 1.6), a = m.a * (m.d > 1.1 ? 0.55 : 1) * (0.8 + 0.2 * Math.sin(t * 1.3 + m.ph));
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr); g.addColorStop(0, `rgba(226,196,138,${a})`); g.addColorStop(1, 'rgba(226,196,138,0)'); ctx.fillStyle = g; ctx.fillRect(sx - rr, sy - rr, 2 * rr, 2 * rr);
  }
  ctx.globalCompositeOperation = 'source-over';
}
// véu escuro atrás do texto quando a cena entra sobre a filmagem (legibilidade do ouro fino)
export function veu(x, y, rx, ry, a) {
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.translate(x, y); ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx); g.addColorStop(0, css(NAVY, 0.72 * a)); g.addColorStop(0.6, css(NAVY, 0.5 * a)); g.addColorStop(1, css(NAVY, 0));
  ctx.fillStyle = g; ctx.fillRect(-rx, -rx, 2 * rx, 2 * rx); ctx.restore();
}
const grao = (() => { const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), im = g.createImageData(512, 512), r = PX.aleatorio(99);
  for (let i = 0; i < im.data.length; i += 4) { const v = 128 + (r() + r() + r() - 1.5) * 90; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); return c; })();
export function acabamento(t) {
  if (ALPHA) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.filter = 'none';
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.66);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.5)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  const f = Math.floor(t * 30 + 1e-4), r = PX.aleatorio(f * 7919 + 13), ox = Math.floor(r() * 512), oy = Math.floor(r() * 512);
  ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = 0.1;
  for (let x = -ox; x < W; x += 512) for (let y = -oy; y < H; y += 512) ctx.drawImage(grao, x, y);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
// compõe a camada da linha com o brilho quente por baixo (duas passadas de desfoque em "screen")
export function linhaInicio() { lg.setTransform(1, 0, 0, 1, 0, 0); lg.clearRect(0, 0, W, H); return lg; }
export function linhaCompor() {
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = ALPHA ? 'source-over' : 'screen';
  ctx.filter = `blur(${16 * U}px)`; ctx.globalAlpha = 0.2; ctx.drawImage(lineC, 0, 0);
  ctx.filter = `blur(${3 * U}px)`; ctx.globalAlpha = 0.3; ctx.drawImage(lineC, 0, 0);
  ctx.filter = 'none'; ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(lineC, 0, 0);
  ctx.restore();
}
// câmera que segue a ponta (média gaussiana à frente) e recua para o pôster entre tSolta[0] e tSolta[1]
export function seguir(pen, t, { z0 = 1.5, tSolta = [1.5, 2.6], lead = 0.12, sigma = 0.25, centro = [W / 2, H / 2] } = {}) {
  let cx = 0, cy = 0, ws = 0;
  for (let k = -12; k <= 12; k++) { const dt = k * 0.05, w = Math.exp((-dt * dt) / (2 * sigma * sigma)); const p = pen.ponta(t + lead + dt); cx += p[0] * w; cy += p[1] * w; ws += w; }
  cx /= ws; cy /= ws;
  const e = easeIO(inv(tSolta[0], tSolta[1], t)), z = Math.exp(lerp(Math.log(z0), 0, e));
  // limita a câmera para não mostrar fora do pôster
  const hx = W / 2 / z, hy = H / 2 / z;
  cx = clamp(cx, hx, W - hx); cy = clamp(cy, hy, H - hy);
  const pz = clamp(t - tSolta[1], 0, 10), push = 1 + 0.025 * (pz < 0.25 ? (pz * pz) / 0.5 : pz - 0.125) / 2;   // leve avanço contínuo no fim
  return { cx: lerp(cx, centro[0], e), cy: lerp(cy, centro[1], e), z: z * push };
}
export async function iniciar(montar) {
  await carregarFonte();
  const cena = await montar();
  window.renderAt = async (t) => { cena(t); };
  window.DEMO = { width: W, height: H, fps: 30, duration: DUR };
  await window.renderAt(Math.min(2, DUR * 0.5));
  window.__ready = true;
}
export { lg, fg };

// título em contorno: escolhe tamanho e linhas (equilibradas) para caber em maxW; devolve um objeto de contornos
export function tituloContorno(txt, { cx, y, size, maxW, linhas = 2, lh = 1.05, track = 0.04, alinhar = 'meio' }) {
  const pal = String(txt).trim().split(/\s+/).filter(Boolean);
  const quebra = (s, mw) => { const L = []; let cur = ''; for (const p of pal) { const tt = cur ? cur + ' ' + p : p; if (larguraTexto(tt, s, track) <= mw || !cur) cur = tt; else { L.push(cur); cur = p; } } if (cur) L.push(cur); return L; };
  let s = size, L = [pal.join(' ')];
  for (; s > 10; s *= 0.95) {
    L = larguraTexto(pal.join(' '), s, track) <= maxW ? [pal.join(' ')] : quebra(s, maxW);
    if (L.length > 1) { let lo = 0, hi = maxW; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (quebra(s, m).length <= L.length) hi = m; else lo = m; } L = quebra(s, hi + 1); }
    if (L.length <= linhas && L.every((l) => larguraTexto(l, s, track) <= maxW)) break;
  }
  const y0 = y - (L.length - 1) * s * lh;
  const objs = L.map((l, i) => contornos(l, { x: cx, y: y0 + i * s * lh, size: s, track, alinhar }));
  let gi = 0; const todos = [];
  objs.forEach((o) => { o.contornos.forEach((k) => todos.push({ ...k, gi: k.gi + gi })); gi += o.nG; });
  return { contornos: todos, size: s, linhas: L, y0, larg: Math.max(...objs.map((o) => o.larg)), nG: gi };
}

// laço de mão (como o caracol da onda do original): parte de (x - 1.8r) na direção `dir`, dá uma volta para o lado
// "cima" e segue; dir = [dx, dy] unitário; devolve a continuação de caminho SVG (começa onde a linha já está)
export function laco(x, y, r, dir = [1, 0], lado = 1) {
  const [dx, dy] = dir, nx = lado * dy, ny = lado * -dx;   // normal: lado 1 = "cima" de quem anda em dir
  const P = (u, v) => `${(x + u * dx * r + v * nx * r).toFixed(2)},${(y + u * dy * r + v * ny * r).toFixed(2)}`;
  return `C${P(-0.9, 0)} ${P(0.2, 0.4)} ${P(0.3, 1.2)} C${P(0.4, 2.1)} ${P(-0.9, 2.2)} ${P(-0.8, 1.2)} C${P(-0.7, 0.2)} ${P(0.6, 0)} ${P(1.8, 0)}`;
}
// amostra uma cúbica (para preencher folhas/formas desenhadas pela linha)
export function cubica(p0, p1, p2, p3, n = 16) { const o = []; for (let i = 0; i <= n; i++) { const u = i / n, a = (1 - u) ** 3, b = 3 * u * (1 - u) ** 2, c = 3 * u * u * (1 - u), d = u ** 3; o.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]); } return o; }
// preenche um polígono de ouro (linha → superfície) com clarão curto
export function ouro(c, pts, a, { flash = 0 } = {}) {
  if (a <= 0.002) return;
  ctx.save(); aplicar(ctx, c); const p = new Path2D(); pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); p.closePath();
  const ys = pts.map((q) => q[1]), gr = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
  gr.addColorStop(0, css(HOT, a)); gr.addColorStop(0.5, css(GOLD, a)); gr.addColorStop(1, css(AGED.map((v, i) => lerp(v, GOLD[i], 0.5)), a));
  ctx.fillStyle = gr; ctx.fill(p);
  if (flash > 0.01) { ctx.globalCompositeOperation = 'screen'; ctx.filter = `blur(${18 * U * c.z}px)`; ctx.fillStyle = css(HOT, flash); ctx.fill(p); }
  ctx.restore();
}
