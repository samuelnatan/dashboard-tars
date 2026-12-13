// lemo.kino-montage · palco comum das cenas do MOTOR MORPH 2.0.
// Técnica: LemoLab/lemo-opuscar · styles/kino-montage/demo/index.html (MIT, LemoLab) — funções reescritas a partir de lá:
// slam (chegada pelo eixo em 0,08–0.2 s com parada seca), tremor de impacto exp(−14·Δt), faixas no eixo de −18°, janelas
// cortadas no eixo (slant), etiquetas em Space Mono sobre tinta, flash de 1 quadro, cintilação de filme, fibra de papel em multiply.
// O MOTOR MORPH não tem material de arquivo nas cenas: as janelas recebem um "filme" de mar gerado aqui e impresso na mesma
// gradação tinta → papel (S-curve), e a etiqueta diz que é ilustrativo. Relógio: window.render(t) + READY + DUR, grade de 120 BPM.
const P = window.MOTOR_MORPH || {};
export const W = P.largura || 1920, H = P.altura || 1080, V = H > W, ALPHA = !!P.alpha, DUR = P.dur || 5;
export const campos = P.campos || {};
export const txtc = (n, d = '') => { const v = campos[n]; return v === undefined || v === null || v === '' ? d : String(v); };
export const lista = n => { const v = campos[n]; return Array.isArray(v) ? v.filter(Boolean) : (v ? String(v).split(/\s*[;|]\s*/) : []); };
export const MX = W * 0.05, BASE = H * (V ? 0.62 : 0.76);
export const k = V ? W / 1080 : H / 1080;
export const BEAT = .5, OITAVA = .25, FPS = 24;
export const TH = -18 * Math.PI / 180;   // o eixo construtivista
export let RED = '#D52B1E', INK = '#141210', PAPER = '#EDE4D0';
if (P.cores && P.cores.length === 6) { PAPER = P.cores[0]; INK = P.cores[1]; RED = P.cores[2]; }
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
export const seg = (t, a, b) => clamp((t - a) / (b - a)), eo = t => 1 - Math.pow(1 - clamp(t), 3);
export const eio = t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const back = (t, s = 1.8) => { t = clamp(t) - 1; return 1 + t * t * ((s + 1) * t + s); };
export const hash = n => { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); };
export const quadroN = t => Math.floor(t * FPS);

if (ALPHA) document.documentElement.classList.add('alpha');
export const cv = document.createElement('canvas');
cv.width = W; cv.height = H; cv.style.cssText = 'position:absolute;left:0;top:0;width:100vw;height:100vh;display:block';
document.body.appendChild(cv);
export const cx = cv.getContext('2d');

// ---- golpes ----
export const slam = (t, t0, d = .12) => 1 - eo(seg(t, t0, t0 + d));   // 1 → 0 com parada seca
export const HITS = [];   // [tempo, amplitude px]
export function tremor(t) {
  let x = 0, y = 0;
  for (const [th, amp] of HITS) { const d = t - th; if (d < 0 || d > .35) continue; const e = Math.exp(-d * 14) * amp * k; x += Math.sin(d * 90) * e; y += Math.cos(d * 77) * e * .7; }
  return [x, y];
}
// ---- geometria ----
export function poly(pts) { cx.beginPath(); pts.forEach(([x, y], i) => i ? cx.lineTo(x, y) : cx.moveTo(x, y)); cx.closePath(); }
export function withClip(pts, fn) { cx.save(); poly(pts); cx.clip(); fn(); cx.restore(); }
export function band(x, y, L, T_, a, fill) { cx.save(); cx.translate(x, y); cx.rotate(a); cx.fillStyle = fill; cx.fillRect(-L / 2, -T_ / 2, L, T_); cx.restore(); }
export function slant(x0, x1, yTop, yBot, a = TH) { const kk = Math.tan(a); return [[x0, yTop + kk * (x0 - x1)], [x1, yTop], [x1, yBot], [x0, yBot + kk * (x0 - x1)]]; }
// ---- texto: Oswald para números e linhas, Space Mono para etiquetas ----
export function medir(s, font, size, wt, ls = 0) { cx.save(); cx.font = `${wt} ${size}px ${font}`; cx.letterSpacing = ls + 'px'; const w = cx.measureText(s).width; cx.restore(); return w; }
export function txt(s, x, y, o = {}) {
  const size = o.size || 60, font = o.font || 'Osw', wt = o.wt || 700;
  cx.save(); cx.translate(x, y); cx.rotate(o.ang || 0); if (o.alpha != null) cx.globalAlpha = o.alpha;
  cx.font = `${wt} ${size}px ${font}`; cx.textBaseline = 'alphabetic'; cx.letterSpacing = (o.ls || 0) + 'px';
  const tw = cx.measureText(s).width, asc = size * (/[ÁÀÂÃÉÊÍÓÔÕÚÇ]/.test(s) ? .98 : .8), desc = size * .08;   // caixa cobre o acento das maiúsculas
  const ax = o.align === 'right' ? -tw : o.align === 'center' ? -tw / 2 : 0, pad = o.pad ?? 0;
  if (o.bg) { cx.fillStyle = o.bg; cx.fillRect(ax - pad, -asc - pad, tw + pad * 2, asc + desc + pad * 2); }
  cx.fillStyle = o.fill || INK; cx.fillText(s, ax, 0);
  cx.restore();
  return tw;
}
export function caber(s, font, wt, size, maxW, ls = 0, min = 12) { for (let i = 0; i < 80 && size > min; i++) { if (medir(s, font, size, wt, ls * size) <= maxW) break; size *= .95; } return size; }
export function quebrar(texto, font, wt, size, maxW, n = 2, ls = 0, min = 12) {
  const pal = String(texto).split(/\s+/).filter(Boolean);
  for (let it = 0; it < 80; it++) {
    const linhas = []; let l = '';
    for (const p of pal) { const tt = l ? l + ' ' + p : p; if (medir(tt, font, size, wt, ls * size) <= maxW || !l) l = tt; else { linhas.push(l); l = p; } }
    if (l) linhas.push(l);
    if ((linhas.length <= n && linhas.every(x => medir(x, font, size, wt, ls * size) <= maxW)) || size <= min) return { linhas, size };
    size *= .95;
  }
}
export function etiqueta(s, x, y, o = {}) { return txt(s, x, y, { font: 'Mono', wt: 700, size: (o.size || 18) * k, fill: o.fill || PAPER, bg: o.bg || INK, pad: 6 * k, ang: o.ang || 0, ls: 1, align: o.align }); }
export function flash(t, t0, x = 0, y = 0, w = W, h = H, a = .6) { if (t >= t0 && t < t0 + 1.5 / FPS) { cx.fillStyle = `rgba(237,228,208,${a})`; cx.fillRect(x, y, w, h); } }
export function cintila(t, x, y, w, h, kk = .05) { const f = hash(quadroN(t) * 3.1) - .5; cx.fillStyle = f > 0 ? `rgba(237,228,208,${f * kk})` : `rgba(20,18,16,${-f * kk})`; cx.fillRect(x, y, w, h); }

// ---- fibra de papel: um ruído semeado fixo multiplicado sobre o quadro ----
const fibra = document.createElement('canvas'); fibra.width = Math.ceil(W / 2); fibra.height = Math.ceil(H / 2);
{ const c = fibra.getContext('2d'), im = c.createImageData(fibra.width, fibra.height), d = im.data;
  for (let y = 0; y < fibra.height; y++) for (let x = 0; x < fibra.width; x++) {
    const i = (y * fibra.width + x) * 4, n = hash(x * 12.9898 + y * 78.233) * .5 + hash(Math.floor(x / 7) * 3.1 + y * .37) * .3 + hash(x * .21 + Math.floor(y / 9) * 5.7) * .2;
    const v = 255 - Math.round(n * 38); d[i] = v; d[i + 1] = v - 2; d[i + 2] = v - 6; d[i + 3] = 255;
  }
  c.putImageData(im, 0, 0); }
export function papelFibra() { if (ALPHA) return; cx.save(); cx.globalCompositeOperation = 'multiply'; cx.globalAlpha = .5; cx.drawImage(fibra, 0, 0, W, H); cx.restore(); }

// ---- "filme" ilustrativo do mar, impresso na gradação do estilo (tinta → papel, curva S, cintilação ±2,5 %) ----
const FW = 256, FH = 144, fc = document.createElement('canvas'); fc.width = FW; fc.height = FH;
const fg = fc.getContext('2d'), fim = fg.createImageData(FW, FH);
const rgb = h => { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), h2 = (a, b) => hash(a * 157.3 + b * 311.7); return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v); };
export function filme(t, tipo = 'mar') {
  const tf = quadroN(t) / FPS, I = rgb(INK), Pp = rgb(PAPER), d = fim.data, fl = 1 + (hash(quadroN(t) * 1.7) - .5) * .05;
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    let l;
    if (tipo === 'mar') {   // mar visto do convés: céu claro, horizonte, ondas que se aproximam
      const hz = FH * .34;
      if (y < hz) l = .78 - y / hz * .12 + vn(x * .03 + tf * .2, y * .08) * .1;
      else { const p = (y - hz) / (FH - hz), z = 1 / (p + .05); l = .32 + .36 * Math.pow(vn(x * .05 * z * .25 + tf * .3, y * .9 * z * .08 - tf * 1.4), 2) + .18 * Math.sin(x * .02 * z + y * .5 * z - tf * 3) * (1 - p) * .5 - p * .12; }
    } else {   // água funda: fachos de luz de cima, partículas que descem
      const sh = Math.max(0, Math.sin(x * .045 + y * .012 + Math.sin(tf * .7) * .6)) ** 6 * (1 - y / FH);
      l = .12 + .22 * (1 - y / FH) + sh * .45 + (hash(Math.floor(x / 2) * 7.1 + Math.floor((y - tf * 14) / 2) * 3.3) > .992 ? .5 : 0);
    }
    l = clamp(l * fl); l = l + .32 * (l - .5) * (1 - Math.abs(2 * l - 1)) * 2;   // curva S do demo, s = 0,32
    const i = (y * FW + x) * 4; d[i] = I[0] + (Pp[0] - I[0]) * l; d[i + 1] = I[1] + (Pp[1] - I[1]) * l; d[i + 2] = I[2] + (Pp[2] - I[2]) * l; d[i + 3] = 255;
  }
  fg.putImageData(fim, 0, 0);
  // riscos e poeira de película
  const r = hash(quadroN(t) * 9.7); if (r > .55) { fg.fillStyle = `rgba(237,228,208,.5)`; fg.fillRect(Math.floor(hash(quadroN(t)) * FW), 0, 1, FH); }
  return fc;
}
// cobre um retângulo com o filme (ponto de foco + zoom), sem esticar
export function cobrir(im, x, y, w, h, zoom = 1) {
  const s = Math.max(w / im.width, h / im.height) * zoom, iw = im.width * s, ih = im.height * s;
  cx.save(); cx.imageSmoothingQuality = 'high'; cx.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); cx.restore();
}

export const fontesProntas = Promise.all(['700 100px Osw', '500 100px Osw', '700 20px Mono'].map(f => document.fonts.load(f)));
export async function cena(desenhar) {
  await fontesProntas;
  window.DUR = DUR;
  window.render = t => {
    t = Math.max(0, Math.min(DUR, t));
    const [sx, sy] = tremor(t);
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, W, H); cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; cx.letterSpacing = '0px';
    cx.setTransform(1, 0, 0, 1, sx, sy);
    desenhar(t);
    cx.setTransform(1, 0, 0, 1, 0, 0);
    papelFibra();
  };
  window.render(0);
  window.READY = true;
}
