// Mesa de luz comum das cenas do pacote lemo.archive-lighttable (MOTOR MORPH 2.0).
// Adaptado de lemo-opuscar · styles/archive-lighttable/demo/film.js (licença MIT, LemoLab): uma câmera só sobre uma mesa
// de luz; cada objeto é um quadro na mesa (centro, rotação); um shader WebGL2 desenha a mesa iluminada por baixo
// (difusor, moldura de alumínio, mesa escura), o papel retroiluminado, as chapas de vidro em negativo
// (T = 0,035 + 0,9·(1−pos)^1,25, mascaradas pela emulsão) e a lupa (ampliação 2,5×, almofada k≈0,16 com franja de cor
// por canal, aro preto com bisel, saia de acrílico, sombra ao pousar/levantar, frente de revelação negativo→positivo).
// As marcas (anéis, linhas de chamada, placas de leitura) ficam num canvas 2D por cima, na cor-sinal laranja.
// Diferença do demo: sem digitalizações reais — os objetos (fichas, folhas datilografadas, chapas) são gerados aqui com o
// texto do roteiro. Relógio: window.render(t) + READY + DUR.
const P = window.MOTOR_MORPH || {};
export const W = P.largura || 1920, H = P.altura || 1080, V = H > W, ALPHA = !!P.alpha, DUR = P.dur || 5, campos = P.campos || {};
export const t = (n, d = '') => { const v = campos[n]; return v === undefined || v === null || v === '' ? d : String(v); };
export const lista = n => { const v = campos[n]; return Array.isArray(v) ? v.filter(Boolean) : (v ? String(v).split(/\s*[;|]\s*/) : []); };
export const LIM = H * (V ? .62 : .76);
export const K = V ? W / 1080 : H / 1080;               // 1 = 1 px de um quadro de 1080
const cor = (i, d) => (P.cores && P.cores.length === 6 && P.cores[i]) ? P.cores[i] : d;
export const ORANGE = cor(2, '#ff5a1f'), INK = '#15171a', PAPER = 'rgba(250,250,247,0.96)';
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const seg = (x, a, b) => clamp((x - a) / (b - a), 0, 1);
export const ss = x => x * x * (3 - 2 * x);
export const eio = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
export const eo = x => 1 - Math.pow(1 - x, 3);
export const lerp = (a, b, x) => a + (b - a) * x;
export const lerp2 = (a, b, x) => [lerp(a[0], b[0], x), lerp(a[1], b[1], x)];
export function track(keys) {                      // cúbica monótona (Fritsch–Carlson), [t, v] — do demo
  const n = keys.length, d = [], m = [];
  if (n === 1) return () => keys[0][1];
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 || i === n - 1 ? 0 : (d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  return x => {
    if (x <= keys[0][0]) return keys[0][1];
    if (x >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (x > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], u = (x - keys[i][0]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * keys[i][1] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * keys[i + 1][1] + (u3 - u2) * h * m[i + 1];
  };
}
export const track2 = keys => { const x = track(keys.map(k => [k[0], k[1][0]])), y = track(keys.map(k => [k[0], k[1][1]])); return q => [x(q), y(q)]; };
export const rot = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [c * v[0] - s * v[1], s * v[0] + c * v[1]]; };
const mulberry = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let q = Math.imul(s ^ s >>> 15, 1 | s); q = q + Math.imul(q ^ q >>> 7, 61 | q) ^ q; return ((q ^ q >>> 14) >>> 0) / 4294967296; };

// ---------------- a mesa (mundo em unidades = texels) ----------------
export const MW = 3600, MH = 2400;
const paperC = document.createElement('canvas'); paperC.width = MW; paperC.height = MH;
const negC = document.createElement('canvas'); negC.width = MW; negC.height = MH;
const pg = paperC.getContext('2d'), ng = negC.getContext('2d');
export const papel = paperC;   // para recortar a linha real de um documento numa placa
export const OBJ = [];
// texto datilografado com leve desalinhamento por letra (máquina de escrever / impressão antiga)
function datilo(x, s, x0, y0, tam, R, cor = '#26241f') {
  x.font = `500 ${tam}px 'PM'`; x.fillStyle = cor; let cx = x0;
  for (const ch of s) { x.globalAlpha = .78 + R() * .22; x.fillText(ch, cx + (R() - .5) * tam * .04, y0 + (R() - .5) * tam * .05); cx += x.measureText(ch).width; }
  x.globalAlpha = 1; return cx - x0;
}
function papelBase(x, w, h, R, tom = '#efe6cf', borda = .22) {
  x.fillStyle = tom; x.fillRect(-w / 2, -h / 2, w, h);
  const gr = x.createRadialGradient(0, 0, Math.min(w, h) * .3, 0, 0, Math.max(w, h) * .7);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(120,95,50,${borda})`); x.fillStyle = gr; x.fillRect(-w / 2, -h / 2, w, h);
  for (let i = 0; i < w * h / 90; i++) { x.fillStyle = R() < .5 ? 'rgba(110,90,60,.05)' : 'rgba(255,252,240,.06)'; x.fillRect(-w / 2 + R() * w, -h / 2 + R() * h, 1 + R() * 2, 1 + R() * 2); }
  // fibras e manchas: a idade está nos objetos, não na gradação
  for (let i = 0; i < 6; i++) { x.fillStyle = `rgba(150,120,70,${.04 + R() * .05})`; x.beginPath(); x.ellipse(-w / 2 + R() * w, -h / 2 + R() * h, 8 + R() * 40, 6 + R() * 26, R() * 3, 0, 7); x.fill(); }
}
// o = {tipo:'ficha'|'folha'|'placa', c:[x,y], r:graus, w, h, linhas:[...], tam, id, titulo, foto:{sem}}
export const caixa = o => [o.c[0] - o.w / 2, o.c[1] - o.h / 2, o.c[0] + o.w / 2, o.c[1] + o.h / 2];
export function objeto(o) {
  const R = mulberry(o.sem || OBJ.length * 13 + 7), w = o.w, h = o.h, a = (o.r || 0) * Math.PI / 180;
  o.linhasW = [];                            // caixas das linhas no mundo (para acender e medir)
  if (o.tipo === 'placa') {
    // chapa de vidro: canal R = positivo da foto, G = máscara de emulsão (canto quebrado mostra a mesa)
    ng.save(); ng.translate(o.c[0], o.c[1]); ng.rotate(a);
    const f = document.createElement('canvas'); f.width = w; f.height = h; const fx = f.getContext('2d');
    foto(fx, w, h, mulberry(o.sem || 3), o.foto || {});
    // máscara: borda branca da emulsão + um canto lascado
    const m = document.createElement('canvas'); m.width = w; m.height = h; const mx = m.getContext('2d');
    mx.fillStyle = '#000'; mx.fillRect(0, 0, w, h); mx.fillStyle = '#0f0';
    mx.beginPath(); mx.moveTo(w * .03, h * .03); mx.lineTo(w * .97, h * .025); mx.lineTo(w * .975, h * .78); mx.lineTo(w * .9, h * .97); mx.lineTo(w * .025, h * .975); mx.closePath(); mx.fill();
    const comp = document.createElement('canvas'); comp.width = w; comp.height = h; const cx = comp.getContext('2d');
    cx.drawImage(f, 0, 0); cx.globalCompositeOperation = 'lighter'; cx.drawImage(m, 0, 0);
    ng.drawImage(comp, -w / 2, -h / 2); ng.restore();
    // etiqueta de papel colada na borda da chapa
    pg.save(); pg.translate(o.c[0], o.c[1]); pg.rotate(a);
    pg.translate(-w / 2 + w * .06, h / 2 - h * .02); papelBase(pg, w * .34, h * .09, R, '#ede3c6', .1);
    pg.font = `500 ${h * .045}px 'PM'`; pg.fillStyle = '#2a2722'; pg.fillText(o.id || '', -w * .15, h * .016);
    pg.restore();
    OBJ.push(o); return o;
  }
  pg.save(); pg.translate(o.c[0], o.c[1]); pg.rotate(a);
  papelBase(pg, w, h, R, o.tom || (o.tipo === 'ficha' ? '#f1e9d4' : '#ebe2c8'), o.tipo === 'ficha' ? .16 : .26);
  const M = w * .07, tam = o.tam || Math.min(h * .07, 34);
  if (o.tipo === 'ficha') {   // ficha de catálogo: pauta azul clara, linha vermelha no topo, furo embaixo
    pg.strokeStyle = 'rgba(70,110,170,.22)'; pg.lineWidth = 1.2;
    for (let y = -h / 2 + h * .3; y < h / 2 - 10; y += tam * 1.55) { pg.beginPath(); pg.moveTo(-w / 2, y); pg.lineTo(w / 2, y); pg.stroke(); }
    pg.strokeStyle = 'rgba(190,60,60,.35)'; pg.lineWidth = 1.6; pg.beginPath(); pg.moveTo(-w / 2, -h / 2 + h * .22); pg.lineTo(w / 2, -h / 2 + h * .22); pg.stroke();
    pg.fillStyle = 'rgba(0,0,0,.6)'; pg.beginPath(); pg.arc(0, h / 2 - h * .08, h * .035, 0, 7); pg.fill();
  } else {                    // folha: cabeçalho impresso, fio, dobra
    pg.fillStyle = 'rgba(30,28,24,.85)'; pg.font = `600 ${tam * .62}px 'PS'`; pg.fillText(o.cabecalho || 'ARQUIVO · REGISTRO', -w / 2 + M, -h / 2 + M * .9);
    pg.fillRect(-w / 2 + M, -h / 2 + M * 1.1, w - 2 * M, 2);
    pg.fillStyle = 'rgba(0,0,0,.05)'; pg.fillRect(-w / 2, h * .05, w, 3); pg.fillStyle = 'rgba(255,255,255,.3)'; pg.fillRect(-w / 2, h * .05 + 3, w, 2);
  }
  // linhas datilografadas
  let y = -h / 2 + (o.tipo === 'ficha' ? h * .3 - tam * .35 : M * 2.2 + tam);
  (o.linhas || []).forEach((l, i) => {
    const tm = (o.tamLinha && o.tamLinha[i]) || tam;
    const lw = datilo(pg, l, -w / 2 + M, y, tm, R);
    // caixa da linha no mundo (só para objetos sem rotação, que são os lidos de perto)
    o.linhasW.push([o.c[0] - w / 2 + M, o.c[1] + y - tm * .85, o.c[0] - w / 2 + M + lw, o.c[1] + y + tm * .3]);
    y += tm * 1.55;
  });
  // marcas de lápis e carimbo de catálogo (o identificador do acervo)
  if (o.id) {
    pg.save(); pg.translate(w / 2 - M - w * .2, h / 2 - M * 1.3); pg.rotate(-.06);
    pg.strokeStyle = 'rgba(90,50,140,.55)'; pg.lineWidth = 2; pg.strokeRect(-w * .02, -tam * .95, w * .24, tam * 1.35);
    pg.fillStyle = 'rgba(90,50,140,.65)'; pg.font = `500 ${tam * .7}px 'PM'`; pg.fillText(o.id, 0, 0); pg.restore();
  }
  if (o.lapis) { pg.fillStyle = 'rgba(60,60,60,.45)'; pg.font = `italic 400 ${tam * .8}px 'PS'`; pg.fillText(o.lapis, -w / 2 + M, h / 2 - M * .6); }
  pg.restore();
  OBJ.push(o); return o;
}
// fotografia procedural (positivo em tons de cinza): céu, horizonte, terreno, postes e figura distantes
function foto(x, w, h, R, o) {
  const hz = h * (o.horizonte ?? .56);
  const g1 = x.createLinearGradient(0, 0, 0, hz); g1.addColorStop(0, '#d9d9d6'); g1.addColorStop(1, '#efefec'); x.fillStyle = g1; x.fillRect(0, 0, w, hz);
  for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(255,255,255,${.15 + R() * .25})`; x.beginPath(); x.ellipse(R() * w, R() * hz * .8, 40 + R() * 160, 10 + R() * 30, 0, 0, 7); x.fill(); }
  const g2 = x.createLinearGradient(0, hz, 0, h); g2.addColorStop(0, '#9c9a94'); g2.addColorStop(1, '#5d5a54'); x.fillStyle = g2; x.fillRect(0, hz, w, h - hz);
  for (let i = 0; i < 900; i++) { const yy = hz + Math.pow(R(), 1.6) * (h - hz); x.fillStyle = `rgba(${R() < .5 ? '40,38,34' : '210,206,198'},${.08 + R() * .1})`; x.fillRect(R() * w, yy, 2 + (yy - hz) * .05 * R(), 1 + (yy - hz) * .01); }
  x.fillStyle = 'rgba(70,68,64,.8)'; x.fillRect(0, hz - 3, w, 5);
  for (let i = 0; i < 7; i++) { const px = w * (.1 + R() * .8), ph = h * (.05 + R() * .12); x.fillStyle = 'rgba(40,38,35,.85)'; x.fillRect(px, hz - ph, 3 + R() * 3, ph + 3); }
  const fx = w * (.62 + R() * .2), fh = h * .11; x.fillStyle = 'rgba(25,24,22,.92)';
  x.beginPath(); x.ellipse(fx, hz + fh * .1 - fh, fh * .09, fh * .1, 0, 0, 7); x.fill(); x.fillRect(fx - fh * .13, hz + fh * .1 - fh * .88, fh * .26, fh * .5); x.fillRect(fx - fh * .1, hz - fh * .4, fh * .08, fh * .45); x.fillRect(fx + fh * .02, hz - fh * .4, fh * .08, fh * .45);
  x.fillStyle = 'rgba(0,0,0,.35)'; for (let i = 0; i < 12; i++) x.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2);
}

// ---------------- WebGL ----------------
const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
const ovc = document.createElement('canvas'); ovc.width = W; ovc.height = H;
for (const c of [cv, ovc]) { c.style.cssText = 'position:absolute;left:0;top:0;width:100vw;height:100vh'; document.body.appendChild(c); }
export const ov = ovc.getContext('2d');
const gl = ALPHA ? null : cv.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D tPap, tNeg;
uniform vec2 uRes, uCam; uniform float uZ, uRot, uT, uLight;
uniform vec2 uLensC; uniform float uLensR, uLensOn, uLensA, uLift;
uniform vec2 uIntC; uniform float uS, uK, uDev, uSceneDim;
uniform vec4 uBand, uDimBox; uniform float uBandP, uDim;
out vec4 o;
const vec2 MUNDO = vec2(${MW}., ${MH}.);
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
vec2 rot(vec2 v, float a){ float c=cos(a), s=sin(a); return vec2(c*v.x-s*v.y, s*v.x+c*v.y); }
vec4 tg(sampler2D t, vec2 uv, float fpx){ vec2 f = vec2(fpx)/MUNDO; return textureGrad(t, uv, vec2(f.x, 0.), vec2(0., f.y)); }
bool inside(vec2 uv){ return uv.x > 0. && uv.y > 0. && uv.x < 1. && uv.y < 1.; }
// a mesa de luz: difusor quase branco e frio, moldura de alumínio escovado, mesa escura além
vec3 lightTable(vec2 w){
  vec2 lo = vec2(60.), hi = MUNDO - 60.;
  vec2 d = min(w - lo, hi - w); float e = min(d.x, d.y);
  vec2 cd = (w - MUNDO*.5) / (MUNDO*1.1);
  float L = (1. - 0.14*dot(cd, cd)) + (vn(w*0.015) - 0.5)*0.010 + (vn(w*0.0021) - 0.5)*0.012;
  vec3 lit = vec3(0.968, 0.976, 0.986)*L*uLight + vec3(0.035, 0.037, 0.04)*(1. - uLight);
  vec3 frame = vec3(0.33, 0.34, 0.35) + 0.05*vn(vec2(w.x*0.002, w.y*0.4)) - 0.14*smoothstep(0., 90., e + 90.);
  vec3 desk = vec3(0.055, 0.058, 0.062) + 0.012*vn(w*0.003);
  return e > 0. ? lit : (e > -90. ? frame : desk);
}
float band(vec2 w, vec4 b, float p){
  float ex = smoothstep(b.x - 30., b.x + 10., w.x) * (1. - smoothstep(mix(b.x, b.z, p) - 10., mix(b.x, b.z, p) + 40., w.x));
  float ey = smoothstep(b.y - 10., b.y + 3., w.y) * (1. - smoothstep(b.w - 3., b.w + 10., w.y));
  return ex * ey * step(0.001, p);
}
vec3 paper(vec3 L, vec3 tex, float lit, float dim){
  vec3 base = L * tex * 1.02 + vec3(0.02)*(1. - uLight);
  vec3 ink = L * pow(tex, vec3(1.6)) * 1.18;
  return mix(base * mix(1., 0.62, dim), ink, lit);
}
vec3 negative(vec3 L, float pos, float m, float dev, vec3 col){
  float T = 0.035 + 0.90*pow(clamp(1. - pos, 0., 1.), 1.25);
  vec3 neg = L*T*vec3(0.98, 0.93, 0.84);
  float pc = clamp((pos - .03)/(.94), 0., 1.); pc = pow(pc, 1.12); pc = pc*pc*(3. - 2.*pc)*0.6 + pc*0.4;
  vec3 posc = mix(vec3(0.045, 0.040, 0.036), vec3(0.99, 0.982, 0.962), pc) * (0.25 + 0.75*uLight);
  return mix(col, mix(neg, posc, dev), m);
}
float speck(vec2 p, float cell, float thr){
  vec2 g = floor(p/cell), f = p/cell - g;
  if (h21(g) < thr) return 0.;
  vec2 c = vec2(.2) + .6*vec2(h21(g+3.1), h21(g+7.7)); float r = .05 + .12*h21(g+1.3);
  return smoothstep(r, r*.35, length(f - c));
}
vec3 scene(vec2 w, bool interior, float dev, float fp){
  vec3 L = lightTable(w), col = L;
  vec2 uv = w / MUNDO;
  if (inside(uv)) {
    vec4 pp = tg(tPap, uv, fp);
    // só o objeto lido escurece (uDimBox), para a linha acesa saltar dele
    float noDoc = step(uDimBox.x, w.x) * step(w.x, uDimBox.z) * step(uDimBox.y, w.y) * step(w.y, uDimBox.w);
    if (pp.a > .003) { vec3 tx = pp.rgb / pp.a; float lit = band(w, uBand, uBandP); col = mix(col, paper(L, tx, lit, uDim * noDoc * (1. - lit)), pp.a); }
    vec4 ne = tg(tNeg, uv, fp);
    if (ne.g > .003) col = negative(L, ne.r, ne.g, interior ? dev : 0., col);
  }
  // poeira presa à mesa (escala do mundo daqui: 1 unidade ≈ 0,7 px; o demo usava digitalizações de 5000 px)
  float dd = speck(w*2.6, 70., 0.975)*0.5 + speck(w*2.6 + 31., 19., 0.985)*0.35;
  col *= 1. - dd*(interior ? .4 : .3);
  return col;
}
void main(){
  vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 w = uCam + rot(s - uRes*.5, -uRot) / uZ;
  vec2 dl = s - uLensC; float r = length(dl), rho = r / max(uLensR, 1.);
  vec3 table = scene(w, false, 0., 1. / uZ) * (1. - uSceneDim);
  vec3 col = table;
  if (uLensOn > .5){
    vec2 sd = s - (uLensC + vec2(26., 34.)*(uLift - 1.)*uLensR/120.);
    float sr = length(sd)/uLensR;
    vec3 under = table * (1. - 0.22*(uLift - 1.)/0.35*uLensA*smoothstep(1.55, 1.05, sr));
    vec3 lc;
    if (rho < 1.0){
      float dev = uDev >= 1.25 ? 1. : 1. - smoothstep(uDev - 0.14, uDev, rho);
      vec3 c3;
      for (int i=0;i<3;i++){
        float k = uK*(1. + float(i-1)*0.10);
        vec2 q = dl / (1. + k*rho*rho) * (1. - float(i-1)*0.004*uK/0.16);
        vec2 wi = uIntC + rot(q, -uRot) / uS;
        c3[i] = scene(wi, true, dev, 1. / uS)[i];
      }
      lc = c3;
      float front = (uDev > 0.01 && uDev < 1.15) ? exp(-pow((rho - uDev)/0.022, 2.)) : 0.;
      lc += vec3(1.0, 0.62, 0.36)*0.22*front*smoothstep(0.05, 0.35, uDev);
      lc *= 1. - 0.30*smoothstep(0.78, 1.0, rho);
      vec2 hp = dl/uLensR - vec2(-0.38, -0.46); lc += vec3(0.06)*exp(-dot(hp,hp)*7.);
      vec2 hp2 = dl/uLensR - vec2(0.42, 0.50); lc += vec3(0.025)*exp(-dot(hp2,hp2)*14.);
    } else if (rho < 1.065){
      float u = (rho - 1.0)/0.065; vec2 nd = dl / max(r, 1.);
      float lit = max(0., dot(nd, normalize(vec2(-0.55, -0.83))));
      float bev = exp(-pow((u - 0.18)/0.09, 2.))*0.9 + exp(-pow((u - 0.85)/0.07, 2.))*0.5;
      lc = vec3(0.040, 0.042, 0.046) + vec3(0.62, 0.64, 0.66)*pow(lit, 5.)*bev + 0.05*bev + vn(vec2(atan(dl.y, dl.x)*180., u*4.))*0.02;
    } else if (rho < 1.30){
      float u = (rho - 1.065)/0.235;
      vec2 s2 = uLensC + dl*(0.955 + 0.045*u);
      vec2 w2 = uCam + rot(s2 - uRes*.5, -uRot) / uZ;
      lc = scene(w2, false, 0., 1. / uZ)*0.93 + 0.035*uLight;
      lc *= 1. - 0.45*exp(-pow(u/0.05, 2.));
      lc += vec3(0.20, 0.21, 0.22)*exp(-pow((u - 0.93)/0.035, 2.))*uLight;
      lc *= 1. - 0.25*exp(-pow((u - 1.0)/0.015, 2.));
    } else {
      lc = under * (1. - (0.07*exp(-pow((rho - 1.31)/0.05, 2.)) + 0.03*exp(-pow((rho - 1.3)/0.25, 2.)))*(2. - uLift));
    }
    col = mix(under, lc, uLensA);
  }
  vec2 sv = (s - uRes*.5) / (uRes*vec2(.57, .7));
  col *= 1. - 0.10*dot(sv, sv);
  float g = h21(s + fract(uT*24.*0.6180339)*vec2(311.7, 217.3)) - 0.5;
  col += g*0.02;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;
let U = null;
if (gl) {
  const shd = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, shd(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, shd(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aLoc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(aLoc); gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);
  U = n => gl.getUniformLocation(prog, n);
}
function textura(unit, src) {
  const tx = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tx);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const ext = gl.getExtension('EXT_texture_filter_anisotropic'); if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
}

// ---------------- câmera e lupa ----------------
// keys: [t, [cx, cy], zoom, graus]; zoom em px de um quadro de 1080 por unidade (o 9:16 usa a largura)
export function camera(keys) {
  const c = track2(keys.map(k => [k[0], k[1]])), lz = track(keys.map(k => [k[0], Math.log(k[2])])), r = track(keys.map(k => [k[0], k[3] || 0]));
  return q => ({ c: c(q), z: Math.exp(lz(q)) * K, th: r(q) * Math.PI / 180 });
}
export const w2s = (w, cam) => { const d = rot([(w[0] - cam.c[0]) * cam.z, (w[1] - cam.c[1]) * cam.z], cam.th); return [W / 2 + d[0], H / 2 + d[1]]; };
export const MAG = 2.5, LENS_RW = 380;
// mergulho: onde a lupa pousa (mundo), quando pousa/levanta, e o interior como trilhas (escala S e centro ic)
export function mergulho(cam, lw, tDrop, tLift, keysS = [], keysC = [], R = LENS_RW) {
  const S0 = cam(tDrop).z * MAG, S1 = cam(tLift).z * MAG;
  return { lw, tDrop, tLift, R, S: track([[tDrop, S0], ...keysS.map(([q, s]) => [q, s * K]), [tLift, S1]]), C: track2([[tDrop, lw], ...keysC, [tLift, lw]]) };
}
export function quadro(cam, q, dv, dev = 0) {
  const st = { cam: cam(q), on: 0, A: 0, lift: 1, ls: [0, 0], R: 0, S: 1, ic: [0, 0], k: .16, dev };
  if (dv && q >= dv.tDrop - .4 && q <= dv.tLift + .4) {
    const inn = seg(q, dv.tDrop - .4, dv.tDrop), out = seg(q, dv.tLift, dv.tLift + .4);
    st.on = 1; st.A = eo(inn) * (1 - ss(out)); st.lift = 1 + .35 * (1 - eo(inn)) + .35 * eo(out);
    st.ls = w2s(dv.lw, st.cam); st.R = (dv.R || LENS_RW) * st.cam.z * st.lift;
    const qq = clamp(q, dv.tDrop, dv.tLift);
    st.S = dv.S(qq); st.ic = dv.C(qq);
    if (q < dv.tDrop || q > dv.tLift) { st.S = st.cam.z * MAG * st.lift; st.ic = dv.lw; }
    st.k = .16 * (1 - ss(seg(q, dv.tDrop + .3, dv.tDrop + 1.0))) + .16 * ss(seg(q, dv.tLift - .6, dv.tLift)) + .05;
  }
  return st;
}
// mundo → tela dentro da lente
export function int2s(w, st) { const q = rot([(w[0] - st.ic[0]) * st.S, (w[1] - st.ic[1]) * st.S], st.cam.th); return [st.ls[0] + q[0], st.ls[1] + q[1]]; }

// ---------------- marcas (canvas 2D) ----------------
export const F = { mono: n => `500 ${n}px PM`, mono4: n => `400 ${n}px PM`, sans: n => `500 ${n}px PS`, sans4: n => `400 ${n}px PS`, serif: n => `500 ${n}px SS` };
export function texto(s, x, y, font, color, align = 'left') { ov.font = font; ov.fillStyle = color; ov.textAlign = align; ov.textBaseline = 'alphabetic'; ov.fillText(s, x, y); ov.textAlign = 'left'; }
export const largura = (s, font) => { ov.font = font; return ov.measureText(s).width; };
export function caberFonte(s, f, tam, maxW, min = 12) { while (tam > min && largura(s, f(tam)) > maxW) tam *= .95; return tam; }
export function quebrar(s, font, maxW) { const out = []; let c = ''; for (const p of String(s).split(/\s+/)) { const tt = c ? c + ' ' + p : p; if (largura(tt, font) > maxW && c) { out.push(c); c = p; } else c = tt; } if (c) out.push(c); return out; }
export function wipe(x, y, w, h, k, dir = 1) { ov.beginPath(); dir > 0 ? ov.rect(x, y, w * k, h) : ov.rect(x + w * (1 - k), y, w * k, h); ov.clip(); }
export function anel(p, r, k, lw = 2.2, col = ORANGE) { ov.strokeStyle = col; ov.lineWidth = lw * K; ov.beginPath(); ov.arc(p[0], p[1], r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ov.stroke(); }
export function ponto(p, r = 3, col = ORANGE) { ov.fillStyle = col; ov.beginPath(); ov.arc(p[0], p[1], r * K, 0, Math.PI * 2); ov.fill(); }
export function placa(x, y, w, h, a = 1) { ov.fillStyle = `rgba(14,15,17,${Math.min(.92, .74 * a)})`; ov.beginPath(); ov.roundRect(x, y, w, h, 3 * K); ov.fill(); }
export function linha(a, b, k = 1, col = ORANGE, lw = 2) { ov.strokeStyle = col; ov.lineWidth = lw * K; ov.beginPath(); ov.moveTo(a[0], a[1]); ov.lineTo(lerp(a[0], b[0], k), lerp(a[1], b[1], k)); ov.stroke(); }
// etiqueta presa ao objeto: ponto + anel, linha vertical, depois o texto entra do lado da linha (wipe)
export function etiqueta(q, t0, a, sobe, lado, linhas, { tinta = INK, sai = 99, fundo = null } = {}) {
  const k = seg(q, t0, t0 + .45), out = seg(q, sai, sai + .3); if (k <= 0 || out >= 1) return null;
  ov.save(); ov.globalAlpha = 1 - out;
  const pr = 9 * K * eo(seg(q, t0, t0 + .25)); anel(a, pr, 1, 2); ponto(a, 3);
  const b = [a[0], a[1] - sobe], lk = eo(seg(q, t0 + .08, t0 + .4));
  ov.strokeStyle = tinta; ov.lineWidth = 1.5 * K; ov.beginPath(); ov.moveTo(a[0], a[1] - pr); ov.lineTo(a[0], lerp(a[1] - pr, b[1], lk)); ov.stroke();
  if (lk >= 1) { ov.beginPath(); ov.moveTo(b[0], b[1]); ov.lineTo(b[0] + lado * 34 * K * eo(seg(q, t0 + .4, t0 + .6)), b[1]); ov.stroke(); }
  const tk = eo(seg(q, t0 + .35, t0 + .85));
  if (tk > 0) {
    let y = b[1] - 16 * K; const bl = [];
    for (let i = linhas.length - 1; i >= 0; i--) { const [f, c, s] = linhas[i]; ov.font = f; bl.push([f, c, s, y, ov.measureText(s).width]); const sz = parseFloat(f.split(' ')[1]); y -= (i > 0 ? parseFloat(linhas[i - 1][0].split(' ')[1]) : sz) * 1.05 + 10 * K; }
    const top = y, wm = Math.max(...bl.map(z => z[4]));
    ov.beginPath(); lado > 0 ? ov.rect(b[0] - 4, top - 40 * K, (wm + 10) * tk, b[1] - top + 40 * K) : ov.rect(b[0] + 4 - (wm + 10) * tk, top - 40 * K, (wm + 10) * tk, b[1] - top + 40 * K); ov.clip();
    if (fundo) { ov.fillStyle = fundo; ov.fill(); }   // faixa clara atrás do texto quando ele cai sobre papel escuro
    bl.forEach(([f, c, s, yy, ww]) => texto(s, lado > 0 ? b[0] : b[0] - ww, yy, f, c));
  }
  ov.restore();
  return b;
}

// ---------------- relógio ----------------
// opt: {cam, mergulho, dev(q), luz(q), banda(q) → {box, p, dim}, marcas(q, st), dim(q)}
export async function cena(opt) {
  for (const f of ['400 20px PM', '500 20px PM', '400 20px PS', '500 20px PS', '500 20px SS']) await document.fonts.load(f);
  if (opt.mesa) opt.mesa();
  if (gl) {
    textura(0, paperC); textura(1, negC);
    gl.uniform1i(U('tPap'), 0); gl.uniform1i(U('tNeg'), 1);
  }
  window.DUR = DUR;
  window.render = async q => {
    q = clamp(q, 0, DUR);
    const st = quadro(opt.cam, q, opt.mergulho, opt.dev ? opt.dev(q) : 0);
    if (gl) {
      gl.viewport(0, 0, W, H);
      gl.uniform2f(U('uRes'), W, H); gl.uniform2f(U('uCam'), ...st.cam.c); gl.uniform1f(U('uZ'), st.cam.z); gl.uniform1f(U('uRot'), st.cam.th); gl.uniform1f(U('uT'), q);
      gl.uniform1f(U('uLight'), opt.luz ? opt.luz(q) : 1);
      gl.uniform2f(U('uLensC'), ...st.ls); gl.uniform1f(U('uLensR'), st.R); gl.uniform1f(U('uLensOn'), st.on); gl.uniform1f(U('uLensA'), st.A); gl.uniform1f(U('uLift'), st.lift);
      gl.uniform2f(U('uIntC'), ...st.ic); gl.uniform1f(U('uS'), st.S); gl.uniform1f(U('uK'), st.k); gl.uniform1f(U('uDev'), st.dev);
      const b = opt.banda ? opt.banda(q) : null;
      gl.uniform4f(U('uBand'), ...(b ? b.box : [0, 0, 0, 0])); gl.uniform1f(U('uBandP'), b ? b.p : 0); gl.uniform1f(U('uDim'), b ? b.dim * .75 : 0);
      gl.uniform4f(U('uDimBox'), ...(b && b.doc ? b.doc : [-1e5, -1e5, 1e5, 1e5]));
      gl.uniform1f(U('uSceneDim'), opt.escurece ? opt.escurece(q) : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    ov.setTransform(1, 0, 0, 1, 0, 0); ov.clearRect(0, 0, W, H);
    if (opt.marcas) opt.marcas(q, st);
    if (gl) gl.finish();
  };
  await window.render(0);
  window.READY = true;
}
