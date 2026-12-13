// Base comum das cenas lemo-opuscar no MOTOR MORPH 2.0: campos do roteiro, relógio window.render(t) + READY + DUR,
// medida de texto pela altura da maiúscula (legibilidade), números do roteiro e funções de tempo.
// Funções de tempo e ruído iguais a lemo-opuscar/core/lib.js (MIT, LemoLab).
const P = window.MOTOR_MORPH || {};
export const W = P.largura || 1920, H = P.altura || 1080, V = H > W, ALPHA = !!P.alpha;
export const DUR = P.dur || 5;
export const campos = P.campos || {};
export const CORES = P.cores && P.cores.length === 6 ? P.cores : null;
export const t = (n, d = '') => { const v = campos[n]; return v === undefined || v === null || v === '' ? d : String(v); };
export const lista = n => { const v = campos[n]; return Array.isArray(v) ? v.filter(Boolean) : (v ? String(v).split(/\s*[;|]\s*/) : []); };
export const marcos = () => lista('itens').map(x => typeof x === 'object' ? { data: String(x.data ?? ''), texto: String(x.texto ?? '') } : { data: String(x).split(/\s*[:–-]\s*/)[0], texto: String(x).split(/\s*[:–-]\s*/).slice(1).join(' ') }).slice(0, 4);

export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, u) => a + (b - a) * u;
export const seg = (x, a, b) => clamp((x - a) / (b - a));
export const ss = x => { x = clamp(x); return x * x * (3 - 2 * x); };
export const eio = x => { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
export const eo = x => 1 - Math.pow(1 - clamp(x), 3);
export const ei = x => Math.pow(clamp(x), 3);
export const back = (x, s = 1.8) => { x = clamp(x) - 1; return 1 + x * x * ((s + 1) * x + s); };
export const spring = (x, k = 7, z = .35) => { x = Math.max(0, x); return 1 - Math.exp(-z * k * x) * Math.cos(k * Math.sqrt(1 - z * z) * x * 1.6); };
export function mulberry(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let q = Math.imul(s ^ s >>> 15, 1 | s); q = q + Math.imul(q ^ q >>> 7, 61 | q) ^ q; return ((q ^ q >>> 14) >>> 0) / 4294967296; }; }
export const hash = n => { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); };
export const vnoise = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u); };
export const TAU = Math.PI * 2;
export const rgba = (hex, a) => { let h = String(hex).replace('#', ''); if (h.length === 3) h = h.replace(/./g, c => c + c); const n = parseInt(h.slice(0, 6), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };

export const cv = document.createElement('canvas');
cv.width = W; cv.height = H;
cv.style.cssText = 'position:absolute;left:0;top:0;width:100vw;height:100vh;display:block';
document.body.appendChild(cv);
export const g = cv.getContext('2d');
export const tela = (w = W, h = H) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };

// ——— texto medido pela altura da maiúscula ———
const _m = tela(8, 8).getContext('2d');
const _cap = {};
// razão altura-da-maiúscula / tamanho da fonte (medida no 'H' da própria fonte)
export function capR(fam, peso = 400, estilo = '') { const k = estilo + peso + fam; if (!_cap[k]) { _m.font = `${estilo} ${peso} 200px ${fam}`; _cap[k] = (_m.measureText('H').actualBoundingBoxAscent || 140) / 200; } return _cap[k]; }
// tamanho de fonte que dá a altura de maiúscula pedida
export const porCap = (fam, peso, cap, estilo = '') => cap / capR(fam, peso, estilo);
export function tw(s, font, ls = 0) { g.font = font; g.letterSpacing = ls + 'px'; const w = g.measureText(s).width; g.letterSpacing = '0px'; return w; }
export function text(s, x, y, font, color, align = 'left', ls = 0, base = 'alphabetic') {
  g.font = font; g.fillStyle = color; g.textAlign = align; g.textBaseline = base; g.letterSpacing = ls + 'px'; g.fillText(s, x, y); g.letterSpacing = '0px';
}
// maior tamanho (até tam, nunca abaixo de min) em que o texto cabe em maxW
export function caber(s, fonte, maxW, tam, min = 10, ls = 0) { for (let i = 0; i < 90 && tam > min; i++) { if (tw(s, fonte(tam), ls) <= maxW) break; tam = Math.max(min, tam * .96); } return tam; }
// quebra em linhas que cabem em maxW (null se passar de n)
export function quebrar(s, font, maxW, n = 3, ls = 0) {
  const pal = String(s).split(/\s+/).filter(Boolean), out = []; let l = '';
  for (const p of pal) { const tt = l ? l + ' ' + p : p; if (tw(tt, font, ls) <= maxW || !l) l = tt; else { out.push(l); l = p; } }
  if (l) out.push(l);
  return out.length <= n ? out : null;
}
// texto em bloco: tenta o tamanho ideal em até n linhas; se não couber, diminui até o mínimo legível (e então aceita mais linhas)
export function bloco(s, fonte, maxW, tam, min, n = 3, ls = 0) {
  for (let z = tam; z >= min - .01; z = z > min ? Math.max(min, z * .95) : min - 1) { const L = quebrar(s, fonte(z), maxW, n, ls); if (L) return { z, L }; }
  return { z: min, L: quebrar(s, fonte(min), maxW, 9, ls) || [s] };
}

// ——— números do roteiro ———
export function numero(txt) {
  const m = String(txt).match(/^(\D*?)(\d{1,3}(?:[.\s]\d{3})+|\d+)(?:([,.])(\d+))?(.*)$/);
  if (!m) return null;
  const sep = /[.\s]/.test(m[2]) ? m[2].match(/[.\s]/)[0] : '.';
  const casas = m[4] ? m[4].length : 0;
  return { pre: m[1], n: parseInt(m[2].replace(/[.\s]/g, ''), 10) + (casas ? parseInt(m[4], 10) / 10 ** casas : 0), casas, sep, dec: m[3] || ',', suf: m[5] || '' };
}
export function formatar(v, e) { const [i, d] = Math.abs(v).toFixed(e.casas).split('.'); return e.pre + i.replace(/\B(?=(\d{3})+(?!\d))/g, e.sep) + (d ? e.dec + d : '') + e.suf; }
// texto do número contando de 0 até o valor (u de 0 a 1)
export const contando = (txt, u) => { const e = numero(txt); return e ? formatar(e.n * u, e) : txt; };
// "11.034 m" → ["11.034", " m"]
export const partes = txt => { const e = numero(txt); return e ? [formatar(e.n, { ...e, pre: e.pre, suf: '' }), e.suf] : [txt, '']; };

// ——— relógio ———
// desenhar(t) é uma função pura do tempo; fontes = lista de 'peso tam família' para carregar antes de tudo
export async function cena(desenhar, { fundo = null } = {}) {
  window.DUR = DUR;
  window.render = async tempo => {
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.letterSpacing = '0px';
    g.clearRect(0, 0, W, H);
    if (!ALPHA && fundo) { g.fillStyle = fundo; g.fillRect(0, 0, W, H); }
    await desenhar(Math.max(0, Math.min(DUR, tempo)));
  };
  await window.render(0);
  window.READY = true;
}
export const carregar = fontes => Promise.all(fontes.map(f => document.fonts.load(f, 'HÁãçé0123456789')));
