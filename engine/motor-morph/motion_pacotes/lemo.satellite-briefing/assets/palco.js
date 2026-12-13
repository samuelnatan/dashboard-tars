// Palco do pacote lemo.satellite-briefing (MOTOR MORPH 2.0).
// Técnica de lemo-opuscar · styles/satellite-briefing (MIT, LemoLab): o chão é uma imagem vista de cima, em cinza de
// analista (luminância com contraste local, ombro que segura o sal e as nuvens abaixo do branco, tom azul-preto → prata
// fria até ~65 %, um quinto do croma); por cima, a camada do analista: linhas finas brancas (1,2–2,6 px) com halo escuro,
// colchetes de mira que estalam com sobra, linhas de distância com marcas, contornos que "imprimem" atrás da varredura,
// rótulos presos ao chão por linha-guia, UMA leitura âmbar (Barlow Condensed leve) no terço direito; instrumentos na
// tela (altitude, barra de escala) em mono. Câmera nunca para: distância interpolada em escala log, deriva de 2–5 %.
// Diferença honesta: sem as placas Landsat do original (não estão no repositório e a cena serve a qualquer tema), o chão
// é um terreno sintético em shader (fBm com relevo sombreado, drenagem, lavouras e um corpo d'água) com a mesma gradação.
import * as B from './base.js';
export * from './base.js';
const { W, H, V, ALPHA, DUR, g, clamp, lerp } = B;

export const C = { ink: '#F2F5F6', dim: 'rgba(242,245,246,.62)', amber: '#FFBE55', halo: 'rgba(3,6,8,.85)', mapa: 'rgb(46,112,206)', fundo: '#030507' };
if (B.CORES) { C.amber = B.CORES[2]; C.ink = B.CORES[3]; }
export const F = { leitura: z => `300 ${z}px BC`, cond: z => `500 ${z}px BC`, mono: z => `500 ${z}px PM`, sans: z => `500 ${z}px SA`, sans6: z => `600 ${z}px SA`, serif: z => `600 ${z}px SE` };
await B.carregar(['300 100px BC', '500 60px BC', '500 40px PM', '500 50px SA', '600 50px SA', '600 80px SE']);
export const zL = c => B.porCap('BC', 300, c), zC = c => B.porCap('BC', 500, c), zM = c => B.porCap('PM', 500, c), zS = c => B.porCap('SA', 500, c), zS6 = c => B.porCap('SA', 600, c), zE = c => B.porCap('SE', 600, c);

// ——— chão em WebGL (camada de baixo) ———
const glc = document.createElement('canvas'); glc.width = W; glc.height = H;
if (!ALPHA) document.body.insertBefore(glc, B.cv);
const gl = ALPHA ? null : glc.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
const VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform vec2 uC; uniform float uSpan, uRot, uGrey, uT, uNuvem;
uniform vec4 uLago;            // centro (km), raio base (km), nível atual (fração do raio)
uniform vec4 uAmp, uFase;      // forma do lago: harmônicos 2..5
uniform vec3 uScan;            // y da frente de varredura (px), nível antes da varredura, largura do brilho (px)
uniform vec3 uCor;             // a cor verdadeira volta num círculo (px): x, y, raio
uniform vec4 uMapa; uniform float uMapaX;   // retângulo do mapa impresso (px) e a borda da varredura que o arranca
out vec4 o;
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), f.x), f.y); }
// fBm em escala: cada oitava entra suave quando a célula passa de ~3 px (detalhe novo a cada altitude, sem cintilar)
float fbm(vec2 p, float px, float f0){
  float a = .5, s = 0., f = f0; mat2 R = mat2(.8, -.6, .6, .8);
  for (int i = 0; i < 18; i++){ float cell = 1. / f; float fd = smoothstep(1.5 * px, 4. * px, cell); if (fd <= 0.) break;
    s += a * fd * (vn(p * f + float(i) * 17.31) - .5); f *= 2.03; a *= .52; p = R * p; }
  return s;
}
float ridge(vec2 p, float px){ float r = 1. - abs(fbm(p + 91.7, px, 1. / 300.) * 2.6); return r * r; }
float relevo(vec2 p, float px){ vec2 w = vec2(fbm(p + 13.1, px, 1. / 900.), fbm(p - 7.7, px, 1. / 900.)) * 260.;
  return fbm(p + w, px, 1. / 1400.) + .55 * ridge(p + w * .4, px) * smoothstep(-.05, .2, fbm(p * .5 + 40., px, 1. / 2000.)); }
float forma(float th){ return 1. + uAmp.x * sin(2. * th + uFase.x) + uAmp.y * sin(3. * th + uFase.y) + uAmp.z * sin(4. * th + uFase.z) + uAmp.w * sin(5. * th + uFase.w); }
float lum(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
void main(){
  vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float px = uSpan / uRes.x;
  vec2 q = (fc - uRes * .5) * px; float cr = cos(uRot), sr = sin(uRot);
  vec2 p = uC + vec2(cr * q.x - sr * q.y, sr * q.x + cr * q.y);
  // relevo sombreado (luz de noroeste), derivada a 1 px
  float e = relevo(p, px), ex = relevo(p + vec2(px, 0.), px), ey = relevo(p + vec2(0., px), px);
  vec3 n = normalize(vec3(-(ex - e) / px * 210., -(ey - e) / px * 210., 1.));
  float sh = clamp(dot(n, normalize(vec3(-.6, -.7, .55))) * 1.25, 0., 1.4);
  // albedo: chão seco, drenagem, manchas de vegetação e lavouras em planícies
  float a1 = fbm(p * 1.7 + 5., px, 1. / 700.), a2 = fbm(p * 3.1 - 9., px, 1. / 260.);
  vec3 seco = vec3(.62, .57, .48), mato = vec3(.30, .36, .24), rocha = vec3(.48, .45, .42);
  vec3 c = mix(seco, rocha, smoothstep(.1, .5, e));
  c = mix(c, mato, smoothstep(.02, .18, a1) * (1. - smoothstep(.0, .35, e)) * .8);
  c *= .86 + a2 * .5;
  // lavouras: quadras giradas com brilho próprio (só onde é plano e baixo)
  vec2 lq = mat2(.94, .34, -.34, .94) * p / 1.6; vec2 li = floor(lq), lf = fract(lq);
  float lav = smoothstep(.09, -.05, e) * smoothstep(.02, -.06, a1 - .05) * smoothstep(px * 6., px * 2., .02);
  float bord = smoothstep(.0, .06, min(min(lf.x, lf.y), min(1. - lf.x, 1. - lf.y)));
  c = mix(c, mix(vec3(.55, .52, .40), vec3(.33, .40, .26), h12(li)) * (.8 + .2 * bord), lav * .35);
  // rios: linha de nível de um ruído largo, só nas terras baixas
  float rv = abs(fbm(p * .9 + 222., px, 1. / 500.));
  float rio = smoothstep(.012 + px * .0006, .004, rv) * smoothstep(.15, -.05, e);
  c = mix(c, vec3(.10, .13, .14), rio * .9);
  // o corpo d'água: forma por harmônicos (a mesma conta dos contornos desenhados por cima)
  vec2 d = p - uLago.xy; float th = atan(d.y, d.x), rr = length(d) / (uLago.z * forma(th));
  float nivel = fc.y < uScan.x ? uLago.w : uScan.y;
  float costa = rr - nivel + fbm(p * 2.5 + 3., px, 1. / 60.) * .05;
  float agua = smoothstep(px / uLago.z * 2., -px / uLago.z * 2., costa);
  float sal = smoothstep(.0, -.03, rr - max(uLago.w, uScan.y) - .06) * (1. - agua);
  c = mix(c, vec3(.86, .85, .80) * (.85 + a2), sal * .7);
  vec3 cAgua = mix(vec3(.02, .05, .08), vec3(.05, .10, .14), smoothstep(-.4, 0., costa));
  c = mix(c * sh, cAgua, agua);
  // nuvens finas na órbita (somem na descida)
  float nv = smoothstep(.0, .35, fbm(p * .6 + uT * .3, px, 1. / 1800.) + .05) * uNuvem;
  c = mix(c, vec3(.93), nv * .75);
  // cinza de analista (com ombro) e a cor verdadeira voltando só no círculo da história
  float L = clamp(lum(c) * 1.05, 0., 1.); L = (1. - exp(-1.9 * L)) / (1. - exp(-1.9)); L = L * L * (3. - 2. * L) * .3 + L * .7; L = pow(L, 1.12);
  vec3 cinza = mix(vec3(.026, .036, .044), vec3(.63, .655, .665), L) + (c - lum(c)) * .22;
  float corV = uCor.z > 0. ? smoothstep(uCor.z, uCor.z * .82, length(fc - uCor.xy)) : 0.;
  vec3 col = mix(c, cinza, uGrey * (1. - corV));
  // brilho suave da passagem do satélite (nunca uma linha dura)
  if (uScan.z > 0.) col += vec3(.10, .11, .12) * exp(-pow((fc.y - uScan.x) / uScan.z, 2.));
  // o mapa impresso (a promessa): papel, mar em meio-tom azul, linhas d'água e graticulado, arrancado pela varredura
  if (uMapa.z > uMapa.x && fc.x > uMapaX && fc.x > uMapa.x && fc.x < uMapa.z && fc.y > uMapa.y && fc.y < uMapa.w){
    float papel = .9 + vn(fc * .7) * .06 + vn(fc * .05) * .04;
    vec3 m = vec3(.93, .91, .86) * papel;
    float mar = smoothstep(.0, -.02, rr - 1.15);
    vec2 cel = fract(fc / 7.) - .5; float dot0 = smoothstep(.36, .30, length(cel));
    m = mix(m, mix(vec3(.18, .44, .81), vec3(.30, .55, .88), dot0) * papel, mar);
    for (int k = 1; k < 4; k++){ float lv = 1.15 + float(k) * .09; m = mix(m, vec3(.18, .44, .81), smoothstep(px / uLago.z * 2.5, 0., abs(rr - lv)) * .8); }
    vec2 gr = abs(fract(p / 40.) - .5); m = mix(m, vec3(.40, .55, .75), smoothstep(px / 40. * 1.5, 0., min(gr.x, gr.y)) * .45);
    float borda = smoothstep(14., 2., fc.x - uMapaX) * step(uMapa.x + 1., uMapaX);
    col = mix(m, vec3(1.), borda * .6);
  }
  // grão leve e vinheta
  col += (h12(fc + fract(uT * 7.) * 91.) - .5) * .03;
  vec2 v = fc / uRes - .5; col *= 1. - .55 * dot(v, v);
  o = vec4(col, 1.);
}`;
let prog = null; const U = {};
if (gl) {
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  for (const n of ['uRes', 'uC', 'uSpan', 'uRot', 'uGrey', 'uT', 'uNuvem', 'uLago', 'uAmp', 'uFase', 'uScan', 'uCor', 'uMapa', 'uMapaX']) U[n] = gl.getUniformLocation(prog, n);
}
// o corpo d'água padrão: 14 km de raio, forma irregular fixa
export const LAGO = { x: 0, y: 0, r: 14, amp: [.16, .09, .06, .04], fase: [.7, 2.1, 4.0, 1.3] };
export const formaLago = th => 1 + LAGO.amp[0] * Math.sin(2 * th + LAGO.fase[0]) + LAGO.amp[1] * Math.sin(3 * th + LAGO.fase[1]) + LAGO.amp[2] * Math.sin(4 * th + LAGO.fase[2]) + LAGO.amp[3] * Math.sin(5 * th + LAGO.fase[3]);
// desenha o chão. s = {x, y, span (km na largura), rot, cinza, nuvem, nivel, scan:[y, nivelAntes, brilho], cor:[x,y,r], mapa:[x0,y0,x1,y1], mapaX}
export function chao(t, s) {
  if (!gl) return;
  gl.viewport(0, 0, W, H);
  gl.uniform2f(U.uRes, W, H); gl.uniform2f(U.uC, s.x || 0, s.y || 0); gl.uniform1f(U.uSpan, s.span); gl.uniform1f(U.uRot, s.rot || 0);
  gl.uniform1f(U.uGrey, s.cinza ?? 1); gl.uniform1f(U.uT, t); gl.uniform1f(U.uNuvem, s.nuvem || 0);
  gl.uniform4f(U.uLago, LAGO.x, LAGO.y, LAGO.r, s.nivel ?? 1); gl.uniform4f(U.uAmp, ...LAGO.amp); gl.uniform4f(U.uFase, ...LAGO.fase);
  const sc = s.scan || [-1e5, s.nivel ?? 1, 0]; gl.uniform3f(U.uScan, sc[0], sc[1], sc[2]);
  const co = s.cor || [0, 0, 0]; gl.uniform3f(U.uCor, co[0], co[1], co[2]);
  const mp = s.mapa || [0, 0, 0, 0]; gl.uniform4f(U.uMapa, ...mp); gl.uniform1f(U.uMapaX, s.mapaX ?? 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
// câmera: mundo (km) → tela (px)
export function tela(cam, x, y) { const k = W / cam.span, c = Math.cos(-(cam.rot || 0)), s = Math.sin(-(cam.rot || 0)), dx = x - cam.x, dy = y - cam.y; return [W / 2 + (c * dx - s * dy) * k, H / 2 + (s * dx + c * dy) * k]; }
// distância em escala log entre dois vãos
export const logSpan = (a, b, u) => Math.exp(lerp(Math.log(a), Math.log(b), u));

// ——— camada do analista (2D) ———
export function texto(s, x, y, font, { cor = C.ink, al = 'left', ls = 0, halo = 9, a = 1, base = 'alphabetic' } = {}) {
  if (a <= .003 || !s) return 0;
  g.save(); g.globalAlpha *= Math.min(1, a); g.font = font; g.textAlign = al; g.textBaseline = base; g.letterSpacing = ls + 'px';
  const w = g.measureText(s).width;
  if (halo) { g.shadowColor = C.halo; g.shadowBlur = halo; }
  g.fillStyle = cor; g.fillText(s, x, y);
  if (halo) { g.shadowBlur = halo * .35; g.fillText(s, x, y); }
  g.restore(); return w;
}
export function fio(path, { w = 1.8, cor = C.ink, a = 1, halo = 3.4, tr = null, off = 0 } = {}) {
  if (a <= .003) return;
  g.save(); g.globalAlpha *= Math.min(1, a); g.lineJoin = 'round'; g.lineCap = 'butt';
  if (tr) { g.setLineDash(tr); g.lineDashOffset = off; }
  if (halo) { g.beginPath(); path(); g.strokeStyle = 'rgba(3,6,8,.5)'; g.lineWidth = w + halo; g.stroke(); }
  g.beginPath(); path(); g.strokeStyle = cor; g.lineWidth = w; g.stroke(); g.restore();
}
// colchetes de mira: estalam com sobra (back-ease) do tamanho r0 para r1
export function mira(x, y, rx, ry, { a = 1, len = 30, w = 2.2, cor = C.ink } = {}) {
  const x0 = x - rx, x1 = x + rx, y0 = y - ry, y1 = y + ry, L = Math.min(len, rx, ry);
  fio(() => {
    g.moveTo(x0, y0 + L); g.lineTo(x0, y0); g.lineTo(x0 + L, y0); g.moveTo(x1 - L, y0); g.lineTo(x1, y0); g.lineTo(x1, y0 + L);
    g.moveTo(x1, y1 - L); g.lineTo(x1, y1); g.lineTo(x1 - L, y1); g.moveTo(x0 + L, y1); g.lineTo(x0, y1); g.lineTo(x0, y1 - L);
  }, { w, a, cor, halo: 2.6 });
}
export function cruz(x, y, r, a = 1) { fio(() => { g.moveTo(x - r, y); g.lineTo(x - r * .35, y); g.moveTo(x + r * .35, y); g.lineTo(x + r, y); g.moveTo(x, y - r); g.lineTo(x, y - r * .35); g.moveTo(x, y + r * .35); g.lineTo(x, y + r); }, { w: 1.6, a }); }
// anel: contorno que se desenha (frac 0..1)
export function anel(x, y, r, frac = 1, o = {}) { fio(() => { g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); }, o); }
// leitura: rótulo em cima, valor âmbar leve, filete, nota embaixo; o contador rola e pousa com um pequeno "pop"
export function leitura(x, y, { rotulo = [], valor = '', z = 170, zr = 58, nota = '', a = 1, pop = 0, cor = C.amber, al = 'left' } = {}) {
  const capV = B.capR('BC', 300) * z;
  rotulo.forEach((l, i) => texto(l, x + (al === 'left' ? 4 : 0), y - capV - 34 - (rotulo.length - 1 - i) * zr * 1.15, F.sans(zr), { a, ls: .5, al }));
  g.save(); g.translate(x, y); g.scale(1 + pop, 1 + pop); g.translate(-x, -y);
  const w = texto(valor, x, y, F.leitura(z), { cor, a, halo: 16, ls: -1, al });
  g.restore();
  const x0 = al === 'left' ? x + 4 : al === 'right' ? x - Math.max(260, w) : x - Math.max(260, w) / 2;
  fio(() => { g.moveTo(x0, y + 26); g.lineTo(x0 + Math.max(260, w + 40), y + 26); }, { w: 1.2, a: a * .6, halo: 0 });
  if (nota) texto(nota, x + (al === 'left' ? 4 : 0), y + 26 + B.porCap('PM', 500, 28) * 1.3, F.mono(B.porCap('PM', 500, 28)), { a: a * .9, cor: C.dim, al });
  return w;
}
// instrumentos fixos na tela: altitude e barra de escala (canto de cima à direita)
export function instrumentos(cam, a = 1) {
  const zm = zM(28), alt = cam.span * .55, x = W - (V ? 60 : 70), y = V ? 120 : 80;
  const str = alt >= 100 ? Math.round(alt).toLocaleString('pt-BR') : alt >= 10 ? alt.toFixed(0) : alt.toFixed(1);
  texto('ALT', x - B.tw(` ${str} km`, F.mono(zm)) - 18, y, F.mono(zm), { a: a * .75, al: 'right', cor: C.dim });
  texto(`${str} km`, x, y, F.mono(zm), { a, al: 'right' });
  // barra: maior valor "redondo" que cabe em ~220 px
  const kmpx = cam.span / W, alvo = 220 * kmpx, e = Math.pow(10, Math.floor(Math.log10(alvo))), passo = [1, 2, 5].map(m => m * e).filter(v => v <= alvo).pop() || e;
  const bw = passo / kmpx, by = y + zm * 1.25 + 18;
  fio(() => { g.moveTo(x - bw, by - 10); g.lineTo(x - bw, by); g.lineTo(x, by); g.lineTo(x, by - 10); }, { w: 1.8, a });
  texto(`${passo >= 1 ? passo : passo.toFixed(1)} km`, x - bw - 16, by + 2, F.mono(zm), { a: a * .9, al: 'right' });
}
export async function cena(desenhar) {
  await B.cena(async tt => { desenhar(tt); }, { fundo: null });
}
// tela (px) → mundo (km)
export function mundo(cam, sx, sy) { const k = cam.span / W, c = Math.cos(cam.rot || 0), s = Math.sin(cam.rot || 0), dx = (sx - W / 2) * k, dy = (sy - H / 2) * k; return [cam.x + c * dx - s * dy, cam.y + s * dx + c * dy]; }
// contorno do corpo d'água num nível (fração do raio), como polilinha na tela
export function contorno(cam, nivel, n = 220) { const out = []; for (let i = 0; i <= n; i++) { const th = i / n * Math.PI * 2, r = LAGO.r * nivel * formaLago(th); out.push(tela(cam, LAGO.x + Math.cos(th) * r, LAGO.y + Math.sin(th) * r)); } return out; }
export const linha = pts => () => { pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); };
// véu escuro suave atrás de um bloco de texto (sem caixa dura)
export function veu(x0, y0, x1, y1, a = .38) { const gr = g.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, `rgba(4,7,10,${a})`); gr.addColorStop(.8, `rgba(4,7,10,${a * .8})`); gr.addColorStop(1, 'rgba(4,7,10,0)'); g.fillStyle = gr; g.filter = 'blur(18px)'; g.fillRect(x0, y0, x1 - x0, y1 - y0); g.filter = 'none'; }
