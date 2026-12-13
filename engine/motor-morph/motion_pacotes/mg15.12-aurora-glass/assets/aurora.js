// Motor "Aurora e vidro" do MOTOR MORPH (pacote mg15.12-aurora-glass).
// Técnica adaptada de Vincentwei1021/mg-styles-15 · demos/12-aurora-glass (main.js + shaders.js), licença MIT,
// Copyright (c) 2026 Vincentwei1021. Do original vêm: aurora de 7 manchas gaussianas em laço de Bézier com
// deformação por simplex noise e "seda" vertical, partículas de luz, cartões de vidro fosco em perspectiva real
// (SDF analítico do retângulo arredondado, refração da borda, brilho diagonal, traço de 1 px aceso do lado da luz,
// luz que corre pelo chanfro), sombra dos cartões sobre a luz, lente de vidro líquido com dispersão em 7 comprimentos
// de onda, bloom, grão e vinheta. Cada quadro é função pura de t (relógio renderAt).
// Aqui o espaço de desenho vale para qualquer formato (1920x1080 ou 1080x1920) e o texto vem de MOTOR_MORPH.campos.

const PX = window.PX;
const W = PX.W, H = PX.H, U = PX.u(1), ALPHA = PX.alpha, DUR = PX.dur;
const RAIZ = '/mg15.12-aurora-glass/assets/';

// ------------------------------------------------------------------ matemática e curvas (as do original)
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const inv = (a, b, x) => clamp((x - a) / (b - a));
export const eSine = (t) => -(Math.cos(Math.PI * clamp(t)) - 1) / 2;
export const eOutCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
export const eOutQuint = (t) => 1 - Math.pow(1 - clamp(t), 5);
export const eInOutCubic = (t) => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const seg = (t, a, b, e = eSine) => e(inv(a, b, t));
const TAU = Math.PI * 2, D2R = Math.PI / 180;

function rotM(rx, ry, rz) { // R = Rz * Ry * Rx (graus); colunas = imagens da base
  const a = rx * D2R, b = ry * D2R, c = rz * D2R;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  const Rx = [[1, 0, 0], [0, ca, -sa], [0, sa, ca]], Ry = [[cb, 0, sb], [0, 1, 0], [-sb, 0, cb]], Rz = [[cc, -sc, 0], [sc, cc, 0], [0, 0, 1]];
  const mul = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  const M = mul(Rz, mul(Ry, Rx));
  return { U: [M[0][0], M[1][0], M[2][0]], V: [M[0][1], M[1][1], M[2][1]], N: [M[0][2], M[1][2], M[2][2]] };
}
const F = 2000; // distância focal (px)

// ------------------------------------------------------------------ paleta (original) + versão própria do usuário
const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const ORIG = ['#040312', '#3320A8', '#7050FF', '#FFFFFF', '#34CFF0', '#B653F0'];
const COR = (PX.cores(ORIG) || ORIG);
// fundo1 = base índigo, fundo2 = índigo das manchas, acento = violeta, texto, extra1 = ciano, extra2 = magenta
const PAL = { base: COR[0], indigo: COR[1], violet: COR[2], texto: COR[3], cyan: COR[4], magenta: COR[5], blue: '#2F46F2', peri: '#8C8CFF' };
if (PX.campos && window.MOTOR_MORPH && window.MOTOR_MORPH.cores) { PAL.blue = COR[2]; PAL.peri = COR[4]; }
export const CORES = PAL;

// manchas da aurora: caminhos de Bézier fechados (20–40 s por volta; a cena vê um trecho), em fração da tela
function loopBezier(pts, period, phase) {
  const n = pts.length;
  return (t) => {
    const u = ((t / period + phase) % 1 + 1) % 1 * n, i = Math.floor(u), s = u - i;
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    const a = 1 - s;
    return [0, 1].map((k) => a * a * a * p1[k] + 3 * a * a * s * c1[k] + 3 * a * s * s * c2[k] + s * s * s * p2[k]);
  };
}
const V = PX.vertical;
const P_ = (x, y) => V ? [y / 1080 * W, x / 1920 * H] : [x / 1920 * W, y / 1080 * H];   // no 9:16 a composição gira (as poças seguem o lado longo)
const RS = Math.sqrt(W * H / (1920 * 1080)) * (V ? 1.12 : 1);
const BLOBS = [
  { col: PAL.violet, rx: 470, ry: 300, ang: 18, i: 1.15, path: [[600, 300], [780, 240], [840, 420], [560, 460]], per: 30, ph: 0.05 },
  { col: PAL.magenta, rx: 400, ry: 230, ang: -28, i: 0.9, path: [[1560, 170], [1720, 330], [1380, 360], [1300, 130]], per: 34, ph: 0.6 },
  { col: PAL.cyan, rx: 360, ry: 260, ang: 32, i: 1.0, path: [[1500, 860], [1320, 700], [1160, 660], [1420, 980]], per: 26, ph: 0.12 },
  { col: PAL.blue, rx: 500, ry: 250, ang: -8, i: 0.95, path: [[820, 880], [560, 800], [700, 980], [1060, 920]], per: 36, ph: 0.5 },
  { col: PAL.indigo, rx: 560, ry: 380, ang: 0, i: 0.32, path: [[1020, 540], [1160, 470], [1080, 640], [880, 600]], per: 40, ph: 0.3 },
  { col: PAL.peri, rx: 240, ry: 170, ang: 10, i: 0.45, path: [[1180, 420], [1060, 520], [900, 560], [1120, 360]], per: 24, ph: 0.1 },
  { col: '#3036D8', rx: 460, ry: 210, ang: -6, i: 0.55, path: [[1180, 1090], [1320, 1040], [1060, 1010], [980, 1080]], per: 32, ph: 0.2 },
].map((b) => ({ ...b, ang: V ? b.ang + 90 : b.ang, f: loopBezier(b.path.map((p) => P_(p[0], p[1])), b.per, b.ph) }));

// ------------------------------------------------------------------ GLSL (adaptado de shaders.js do original)
const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); gl_Position = vec4(p*2.-1., 0., 1.); }`;
const HEAD = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform vec2 uSize;
out vec4 o;
vec2 designP(){ return vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * uSize / uRes; }
vec2 toUV(vec2 p){ return vec2(p.x / uSize.x, 1. - p.y / uSize.y); }
float sdRoundBox(vec2 p, vec2 b, float r){ r = min(r, min(b.x, b.y)); vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;
const SNOISE = `
vec3 mod289(vec3 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x){ return mod289(((x*34.0)+10.0)*x); }
vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0); const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy)); vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz); vec3 l = 1.0 - g; vec3 i1 = min(g.xyz, l.zxy); vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx; vec3 x2 = x0 - i2 + C.yyy; vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857; vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z); vec4 x_ = floor(j * ns.z); vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy; vec4 y = y_ * ns.x + ns.yyyy; vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy); vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0; vec4 s1 = floor(b1)*2.0 + 1.0; vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy; vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x); vec3 p1 = vec3(a0.zw, h.y); vec3 p2 = vec3(a1.xy, h.z); vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0); m = m * m;
  return 105.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}`;
const CAM = `
uniform vec3 uCamO; uniform float uF;
vec3 rayDir(vec2 p){ return normalize(vec3(p - uSize * 0.5, uF)); }
vec2 planeLocal(vec2 p, vec3 C, vec3 U, vec3 V, vec3 N){
  vec3 d = rayDir(p); float tt = dot(C - uCamO, N) / dot(d, N); vec3 P = uCamO + d * tt; vec3 r = P - C;
  return vec2(dot(r, U), dot(r, V));
}`;
const FS_AURORA = HEAD + SNOISE + CAM + `
uniform float uT, uU;
uniform vec4 uBlob[7]; uniform vec2 uBlobE[7]; uniform vec3 uBlobC[7];
uniform vec3 uBase; uniform float uGain, uWarp; uniform vec4 uRipple;
uniform vec3 uSC[4]; uniform vec3 uSU[4]; uniform vec3 uSV[4]; uniform vec3 uSN[4]; uniform vec4 uSH[4];
uniform float uMotes;
void main(){
  vec2 p = designP();
  vec2 q = p / (1080. * uU);
  float t = uT;
  vec2 w = vec2(snoise(vec3(q * 0.9, t * 0.05)), snoise(vec3(q * 0.9 + vec2(5.2, 1.3), t * 0.05 + 11.)));
  vec2 w2 = vec2(snoise(vec3(q * 2.1 + 3.1, t * 0.08)), snoise(vec3(q * 2.1 + 8.4, t * 0.08 + 4.)));
  vec2 pw = p + (w * uWarp + w2 * uWarp * 0.3) * uU;
  vec2 rd = p - uRipple.xy; float rl = length(rd);
  float ring = exp(-pow((rl - uRipple.z) / (170. * uU), 2.)) * uRipple.w;
  pw += rd / max(rl, 1.) * ring * 46. * uU;
  vec3 acc = vec3(0.); float ws = 0.;
  for (int i = 0; i < 7; i++){
    vec2 d = pw - uBlob[i].xy;
    float ca = cos(uBlobE[i].y), sa = sin(uBlobE[i].y);
    d = vec2(ca * d.x + sa * d.y, -sa * d.x + ca * d.y) / vec2(uBlob[i].z, uBlobE[i].x);
    float g = exp(-dot(d, d)) * uBlob[i].w;
    acc += uBlobC[i] * g; ws += g;
  }
  vec3 mixc = acc / max(ws, 1e-4);
  float cov = pow(1. - exp(-ws * 1.5), 1.3);
  vec3 col = mix(uBase, mixc, cov) + acc * 0.07;
  float core = smoothstep(0.75, 2.1, ws);
  col = mix(col, col * 1.22 + vec3(0.035, 0.03, 0.07), core * 0.55);
  col *= uGain * (1. + ring * 0.2);
  col += vec3(0.50, 0.36, 1.0) * ring * 0.045 * cov;
  float silk = snoise(vec3(p.x / (260. * uU) + w.x * 0.8, p.y / (1400. * uU), t * 0.07));
  col *= 1. + silk * 0.06 * cov;
  if (uMotes > 0.){
    vec3 m = vec3(0.);
    for (int i = 0; i < 12; i++){
      float fi = float(i);
      vec2 h = hash22(vec2(fi * 1.37 + 0.2, fi * 7.11 + 0.7));
      vec2 vel = ((hash22(vec2(fi, 3.1)) - .5) * vec2(14., 9.) + vec2(3., -4.)) * uU;
      vec2 pos = h * (uSize - 40.) + vec2(20.) + vel * t;
      float sig = mix(3., 5., hash12(vec2(fi, 4.4))) * uU;
      float amp = mix(0.12, 0.25, hash12(vec2(fi, 5.5)));
      float tw = 0.8 + 0.2 * sin(t * (0.5 + hash12(vec2(fi, 2.2))) * 2. + fi * 2.1);
      float d = length(p - pos);
      m += vec3(0.86, 0.9, 1.) * exp(-d * d / (2. * sig * sig)) * amp * tw;
    }
    col += m * uMotes * (0.55 + 0.45 * cov);
  }
  for (int k = 0; k < 4; k++){
    if (uSH[k].w <= 0.) continue;
    vec2 L = planeLocal(p - vec2(0., 34. * uU), uSC[k], uSU[k], uSV[k], uSN[k]);
    float sd = sdRoundBox(L, uSH[k].xy, uSH[k].z);
    float sh = 1. - smoothstep(-46. * uU, 84. * uU, sd);
    col *= 1. - sh * 0.34 * uSH[k].w;
  }
  o = vec4(max(col, 0.), 1.);
}`;
const FS_DOWN = HEAD + `
uniform sampler2D uSrc; uniform vec2 uSrcTexel; uniform float uThresh;
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec4 c = texture(uSrc, uv + uSrcTexel * vec2(-1., -1.)) + texture(uSrc, uv + uSrcTexel * vec2(1., -1.))
         + texture(uSrc, uv + uSrcTexel * vec2(-1., 1.)) + texture(uSrc, uv + uSrcTexel * vec2(1., 1.));
  c *= 0.25;
  if (uThresh > 0.) { float l = luma(c.rgb); c *= smoothstep(uThresh, uThresh + 0.35, l); }
  o = c;
}`;
const FS_BLUR = HEAD + `
uniform sampler2D uSrc; uniform vec2 uDir; uniform float uOff[16]; uniform float uW[16]; uniform int uN;
void main(){
  vec2 uv = gl_FragCoord.xy / uRes; vec2 tx = uDir / uRes;
  vec4 c = texture(uSrc, uv) * uW[0];
  for (int i = 1; i < 16; i++){ if (i >= uN) break; c += (texture(uSrc, uv + tx * uOff[i]) + texture(uSrc, uv - tx * uOff[i])) * uW[i]; }
  o = c;
}`;
// cartão de vidro fosco em perspectiva (SDF analítico) — como FS_CARD do original
const FS_CARD = HEAD + CAM + `
uniform vec3 uC, uU3, uV3, uN; uniform vec2 uHalf; uniform float uRad, uUU;
uniform float uOpacity, uContentA, uLod, uFrost, uDefocus;
uniform sampler2D uBlurTex; uniform sampler2D uContent;
uniform vec2 uLight; uniform float uSheen; uniform vec2 uGlint; uniform float uEdge; uniform vec2 uCatch; uniform float uTint;
void main(){
  vec2 p = designP();
  vec2 L = planeLocal(p, uC, uU3, uV3, uN);
  float sd = sdRoundBox(L, uHalf, uRad);
  float pxw = max(fwidth(sd), 1e-4);
  float sdS = sd / pxw;
  float dw = max(uDefocus, 0.5);
  float cov = clamp(0.5 - sdS / (2. * dw), 0., 1.);
  if (cov <= 0.) discard;
  float r = min(uRad, min(uHalf.x, uHalf.y));
  vec2 qq = abs(L) - uHalf + r;
  vec2 g = qq.x > 0. && qq.y > 0. ? normalize(qq) : (qq.x > qq.y ? vec2(1., 0.) : vec2(0., 1.));
  g *= sign(L + 1e-6);
  float inside = -sdS;
  float rim = 1. - smoothstep(0., 13. * uUU, inside);
  vec2 offs = -g * pow(rim, 1.3) * 24. * uUU;
  vec3 bb = texture(uBlurTex, toUV(p + offs)).rgb;
  float l = luma(bb);
  bb = max(mix(vec3(l), bb, 1.0 + 0.38 * uFrost), 0.);
  vec3 col = bb * 1.02 + vec3(0.085) * uFrost + vec3(0.012, 0.012, 0.03) + vec3(0.02, 0.016, 0.05) * uTint;
  float facing = clamp(dot(g, uLight) * 0.5 + 0.5, 0., 1.);
  col += vec3(1.) * (1. - smoothstep(0., 26. * uUU, inside)) * (0.018 + 0.05 * pow(facing, 2.));
  vec2 uvn = L / uHalf;
  float band = dot(uvn, normalize(vec2(0.8, 0.6)));
  col += vec3(1.) * 0.045 * exp(-pow((band - uSheen) / 0.45, 2.));
  col += vec3(0.93, 0.95, 1.) * uGlint.y * exp(-pow((band - uGlint.x) / 0.16, 2.)) * (0.6 + 0.4 * smoothstep(0., 30., inside));
  col += vec3(1.) * 0.035 * (1. - clamp((uvn.y + uvn.x * 0.4 + 1.) * 0.5, 0., 1.));
  vec2 cuv = (L + uHalf) / (2. * uHalf);
  vec4 c = texture(uContent, cuv, uLod) * uContentA;
  col = col * (1. - c.a) + c.rgb;
  float sw = 0.9 + (dw - 0.5) * 1.5;
  float stroke = clamp(1. - abs(inside - sw) / sw, 0., 1.) * (0.9 / sw);
  float sa = min(mix(0.14, 0.7, pow(facing, 1.6)) * uEdge, 0.95);
  col = mix(col, vec3(1.), stroke * sa);
  if (uCatch.y > 0.) {
    vec2 cc = vec2(uHalf.x - r, -uHalf.y + r);
    float sP = L.x < cc.x ? L.x - cc.x : (L.y > cc.y ? r * 1.5708 + (L.y - cc.y) : r * (atan(L.y - cc.y, L.x - cc.x) + 1.5708));
    float dd = (sP - uCatch.x) / uUU;
    float along = exp(-dd * dd / 180.) + 0.4 * exp(dd / 55.) * step(dd, 0.);
    float bandC = clamp(1. - abs(inside - sw) / (sw + 0.35), 0., 1.);
    col += vec3(1., 0.97, 0.93) * along * uCatch.y * (bandC * 1.2 + 0.22 * exp(-inside / 6.));
  }
  o = vec4(col, 1.) * cov * uOpacity;
}`;
const FS_OVER = HEAD + `
uniform sampler2D uTex; uniform float uA;
void main(){ vec2 p = designP(); o = texture(uTex, vec2(p.x / uSize.x, p.y / uSize.y)) * uA; }`;
// lente de vidro líquido: placa SDF, chanfro "squircle", refração espectral (7 amostras), fresnel, especular, aro aceso
const FS_LENS = HEAD + `
uniform sampler2D uScene; uniform sampler2D uBlur;
uniform vec2 uLC; uniform vec2 uLH; uniform float uLR; uniform float uOn, uUU;
uniform float uBezel, uDepth, uIor, uDisp, uMag, uMaxDisp, uRingW, uGlint;
uniform vec3 uLight3;
float outerSDF(vec2 p){ return sdRoundBox(p - uLC, uLH, uLR); }
float lensSDF(vec2 p){ float d = outerSDF(p); return uRingW > 0. ? max(d, -d - uRingW) : d; }
float heightAt(vec2 p){ float d = -lensSDF(p); float x = clamp(d / uBezel, 0., 1.); return pow(1. - pow(1. - x, 3.), 1. / 3.); }
vec4 sceneAt(vec2 p){
  vec4 c = texture(uScene, toUV(p));
  float s = lensSDF(p - vec2(0., 18. * uUU));
  float sh = (1. - smoothstep(-20. * uUU, 40. * uUU, s)) * 0.22 * uOn;
  return vec4(c.rgb * (1. - sh), c.a);
}
void main(){
  vec2 p = designP();
  vec4 base = sceneAt(p);
  if (uOn <= 0.) { o = texture(uScene, toUV(p)); return; }
  float sd = lensSDF(p);
  if (sd > 2.) { o = base; return; }
  float e = 0.75;
  float hx = heightAt(p + vec2(e, 0.)) - heightAt(p - vec2(e, 0.));
  float hy = heightAt(p + vec2(0., e)) - heightAt(p - vec2(0., e));
  float hC = heightAt(p);
  vec3 N = normalize(vec3(-hx / (2. * e) * uDepth, -hy / (2. * e) * uDepth, 1.));
  vec2 gN = length(N.xy) > 1e-4 ? normalize(N.xy) : vec2(0.);
  float edgeX = clamp(-sd / uBezel, 0., 1.);
  vec3 I = vec3(0., 0., -1.);
  vec3 acc = vec3(0.);
  const vec3 SW[7] = vec3[7](vec3(0.00, 0.00, 0.30), vec3(0.00, 0.10, 0.40), vec3(0.00, 0.25, 0.25), vec3(0.05, 0.35, 0.05),
                             vec3(0.25, 0.25, 0.00), vec3(0.40, 0.05, 0.00), vec3(0.30, 0.00, 0.00));
  for (int i = 0; i < 7; i++){
    float k = (3. - float(i)) / 3.;
    float ior = uIor + uDisp * k;
    vec3 R = refract(I, N, 1. / ior);
    vec2 disp = R.xy / max(-R.z, 0.25) * uDepth;
    float dl = length(disp);
    disp *= min(1., uMaxDisp * (1. + 0.25 * uDisp * k * 10.) / max(dl, 1e-3));
    float mag = uMag * (1. + uDisp * 0.04 * k);
    vec2 s = uLC + (p - uLC) / mag + disp;
    acc += sceneAt(s).rgb * SW[i];
  }
  vec3 col = acc;
  vec3 bl = texture(uBlur, toUV(p - gN * 24. * uUU)).rgb;
  col = mix(col, bl * 1.1 + 0.03, 0.35 * pow(1. - edgeX, 3.));
  col = mix(vec3(luma(col)), col, 1.08) * 1.035 + 0.01;
  float Fr = pow(1. - N.z, 1.6);
  vec3 refl = texture(uBlur, toUV(p + gN * 120. * uUU)).rgb * 1.35 + 0.1;
  col = mix(col, refl, clamp(Fr * 0.9, 0., 0.5));
  vec3 Vv = vec3(0., 0., 1.);
  vec3 Lk = normalize(uLight3), Lb = normalize(vec3(-uLight3.x, -uLight3.y, uLight3.z));
  col += vec3(1.) * pow(max(dot(reflect(-Lk, N), Vv), 0.), 18.) * 0.75 + vec3(0.85, 0.92, 1.) * pow(max(dot(reflect(-Lb, N), Vv), 0.), 26.) * 0.28;
  float facing = dot(gN, normalize(uLight3.xy));
  float lit = pow(max(facing, 0.), 2.) + 0.55 * pow(max(-facing, 0.), 2.);
  float line = clamp(1. - abs(-sd - 0.8) / 1.0, 0., 1.);
  col = mix(col, vec3(1.), line * (0.28 + 0.62 * lit));
  col += vec3(1.) * exp(-(-sd) / (5. * uUU)) * (0.05 + 0.14 * lit);
  col *= 1. - 0.08 * (1. - edgeX) * max(-facing, 0.) * (1. - lit);
  vec2 lp = (p - uLC) / max(uLH, vec2(1.));
  col += exp(-pow((dot(lp, normalize(vec2(1., -0.4))) - uGlint) / 0.1, 2.)) * edgeX * 0.06;
  float cov = clamp(0.5 - sd, 0., 1.) * uOn;
  o = vec4(mix(base.rgb, col, cov), max(base.a, cov));
}`;
const FS_FINAL = HEAD + `
uniform sampler2D uSrc; uniform sampler2D uBloom;
uniform float uBloomAmt, uGrainAmt, uFrame, uVig, uFade, uAlpha, uUU;
void main(){
  vec2 p = designP();
  vec2 uv = toUV(p);
  vec4 s = texture(uSrc, uv);
  vec3 c = s.rgb;
  vec3 bl = texture(uBloom, uv).rgb * uBloomAmt;
  c += bl;
  vec3 hi = max(c - 0.82, 0.);
  c = c - hi + hi / (1. + hi * 2.2);
  vec2 v = (p - uSize * vec2(0.5, 0.52)) / (uSize * vec2(0.65, 0.83));
  c *= 1. - uVig * pow(clamp(dot(v, v), 0., 1.6), 1.25);
  // grão de filme (semente por quadro), mais forte nos meios-tons; ~1,5 px
  vec2 gp = floor(gl_FragCoord.xy / 1.5) + hash22(vec2(uFrame * 0.618, uFrame * 1.303)) * 512.;
  float g = (hash12(gp) + hash12(gp + 17.3) - 1.) * 0.5;
  float l = luma(c);
  c += g * uGrainAmt * (0.55 + 0.9 * l * (1.4 - l));
  float d = hash12(gl_FragCoord.xy + uFrame * 17.31) + hash12(gl_FragCoord.xy * 1.37 + uFrame * 3.1) - 1.;
  c += d / 255.;
  if (uAlpha > 0.5) {
    float a = clamp(max(s.a, luma(bl) * 1.4), 0., 1.) * uFade;
    o = vec4(clamp(c, 0., 1.) * uFade, a);
    o.rgb = min(o.rgb, vec3(o.a));
  } else o = vec4(clamp(c * uFade, 0., 1.), 1.);
}`;

// ------------------------------------------------------------------ WebGL
const canvas = document.createElement('canvas');
canvas.width = W; canvas.height = H;
canvas.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;display:block`;
document.body.appendChild(canvas);
if (!ALPHA) document.documentElement.style.background = document.body.style.background = PAL.base;
const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, alpha: ALPHA, premultipliedAlpha: true, powerPreference: 'high-performance' });
if (!gl) throw new Error('WebGL2 indisponível');
const hasFloat = !!gl.getExtension('EXT_color_buffer_float');
gl.getExtension('OES_texture_float_linear');
const IFMT = hasFloat ? gl.RGBA16F : gl.RGBA8, TYPE = hasFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
const QW = Math.max(8, Math.round(W / 4)), QH = Math.max(8, Math.round(H / 4));

function compile(fs) {
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
  const loc = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i); loc[u.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, u.name); }
  return { p, loc };
}
const P = { aurora: compile(FS_AURORA), down: compile(FS_DOWN), blur: compile(FS_BLUR), card: compile(FS_CARD), over: compile(FS_OVER), lens: compile(FS_LENS), final: compile(FS_FINAL) };
const vao = gl.createVertexArray();
function makeTarget(w, h) {
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, IFMT, w, h, 0, gl.RGBA, TYPE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  return { tex, fb, w, h };
}
const T = { A: makeTarget(W, H), B: makeTarget(W, H), C: makeTarget(W, H), q1: makeTarget(QW, QH), q2: makeTarget(QW, QH), qF: makeTarget(QW, QH), qL: makeTarget(QW, QH), qB: makeTarget(QW, QH) };
function canvasTex(mip) {
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}
function upload(tex, cv, mip) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  if (mip) gl.generateMipmap(gl.TEXTURE_2D);
}
function gaussTaps(sigma) {
  const R = Math.min(29, Math.max(1, Math.ceil(sigma * 3)));
  const w = []; let sum = 0;
  for (let i = 0; i <= R; i++) { const v = Math.exp(-i * i / (2 * sigma * sigma)); w.push(v); sum += i ? 2 * v : v; }
  for (let i = 0; i <= R; i++) w[i] /= sum;
  const offs = [0], ws = [w[0]];
  for (let i = 1; i <= R; i += 2) { const a = w[i], b = i + 1 <= R ? w[i + 1] : 0, s = a + b; offs.push(s > 0 ? (i * a + (i + 1) * b) / s : i); ws.push(s); }
  while (offs.length < 16) { offs.push(0); ws.push(0); }
  return { offs: new Float32Array(offs.slice(0, 16)), ws: new Float32Array(ws.slice(0, 16)), n: Math.min(16, Math.ceil(R / 2) + 1) };
}
const TAPS_FROST = gaussTaps(30 * U / 4), TAPS_LENS = gaussTaps(22 * U / 4), TAPS_BLOOM = gaussTaps(40 * U / 4);
function use(prog, target) {
  gl.useProgram(prog.p);
  if (target) { gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb); gl.viewport(0, 0, target.w, target.h); }
  else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); }
  if (prog.loc.uRes) gl.uniform2f(prog.loc.uRes, target ? target.w : W, target ? target.h : H);
  if (prog.loc.uSize) gl.uniform2f(prog.loc.uSize, W, H);
  return prog.loc;
}
function bindTex(unit, tex, loc) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); }
function draw() { gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3); }
function blurInto(src, dst, taps, thresh = 0) {
  let L = use(P.down, T.q2); bindTex(0, src.tex, L.uSrc); gl.uniform2f(L.uSrcTexel, 1 / src.w, 1 / src.h); gl.uniform1f(L.uThresh, thresh); draw();
  L = use(P.blur, T.q1); bindTex(0, T.q2.tex, L.uSrc); gl.uniform2f(L.uDir, 1, 0); gl.uniform1fv(L.uOff, taps.offs); gl.uniform1fv(L.uW, taps.ws); gl.uniform1i(L.uN, taps.n); draw();
  L = use(P.blur, dst); bindTex(0, T.q1.tex, L.uSrc); gl.uniform2f(L.uDir, 0, 1); gl.uniform1fv(L.uOff, taps.offs); gl.uniform1fv(L.uW, taps.ws); gl.uniform1i(L.uN, taps.n); draw();
}

// ------------------------------------------------------------------ fontes (Sora = marca/títulos, Inter = interface)
const fontes = [new FontFace('Sora', `url(${RAIZ}Sora-VF.ttf)`, { weight: '100 800' }), new FontFace('Inter', `url(${RAIZ}Inter-VF.ttf)`, { weight: '100 900' })];
await Promise.all(fontes.map((f) => f.load().then((x) => document.fonts.add(x))));
await document.fonts.load('200 100px Sora', 'Áçõ'); await document.fonts.load('500 30px Inter', 'Áçõ');

// ------------------------------------------------------------------ ajudantes 2D (interface dos cartões)
export const FONT_UI = "'Inter'", FONT_WORD = "'Sora'";
export const WHITE = (a) => `rgba(255,255,255,${a})`;
export function rr(g, x, y, w, h, r) { r = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
export function font(g, w, s, fam = FONT_UI) { g.font = `${w} ${s}px ${fam}`; }
// entrada do texto: opacidade + subida de 8 px (assinatura do original), sem quique
export function riseA(t, t0, dur = 0.75) { const k = inv(t0, t0 + dur, t); return { a: eSine(k), dy: 8 * U * (1 - eOutCubic(k)) }; }
export function orb(g, x, y, r) {
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  gr.addColorStop(0, '#E9E4FF'); gr.addColorStop(0.35, '#9A7CFF'); gr.addColorStop(0.75, '#3F55F0'); gr.addColorStop(1, '#35C8EE');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.strokeStyle = WHITE(0.5); g.lineWidth = 1; g.beginPath(); g.arc(x, y, r - 0.5, 0, TAU); g.stroke();
}
// orbe vivo da voz (halo ciano) — do cartão "Listening" do original
export function orbVivo(g, x, y, r, on, pulso = 0) {
  const pr = r * (0.92 + 0.14 * pulso) * (0.3 + 0.7 * on);
  const halo = g.createRadialGradient(x, y, 0, x, y, pr * 4.6);
  halo.addColorStop(0, `rgba(120,228,255,${0.95 * on})`); halo.addColorStop(0.28, `rgba(67,211,242,${0.64 * on})`); halo.addColorStop(0.6, `rgba(67,211,242,${0.26 * on})`); halo.addColorStop(1, 'rgba(67,211,242,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(x, y, pr * 4.6, 0, TAU); g.fill();
  const core = g.createRadialGradient(x - pr * 0.3, y - pr * 0.35, 0, x, y, pr);
  core.addColorStop(0, '#FFFFFF'); core.addColorStop(0.35, '#BFF4FF'); core.addColorStop(1, '#43D3F2');
  const a0 = g.globalAlpha; g.globalAlpha = a0 * on; g.fillStyle = core; g.beginPath(); g.arc(x, y, pr, 0, TAU); g.fill(); g.globalAlpha = a0;
}
export function toggle(g, x, y, w, h, p, a = 1) {
  rr(g, x, y, w, h, h / 2); g.fillStyle = WHITE(0.16); g.fill();
  if (p > 0) { const a0 = g.globalAlpha; g.globalAlpha = a0 * p; const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, '#5B7CFF'); gr.addColorStop(1, '#43D3F2');
    rr(g, x, y, w, h, h / 2); g.fillStyle = gr; g.fill(); g.globalAlpha = a0; }
  rr(g, x + 0.5, y + 0.5, w - 1, h - 1, h / 2); g.strokeStyle = WHITE(0.22); g.lineWidth = 1; g.stroke();
  const e = eInOutCubic(p), R = h * 0.42, kx = x + h / 2 + e * (w - h), st = 1 + 0.22 * Math.sin(Math.PI * clamp(p));
  g.save(); g.translate(kx, y + h / 2); g.scale(st, 1); g.shadowColor = 'rgba(10,5,40,0.35)'; g.shadowBlur = 8; g.shadowOffsetY = 2;
  g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill(); g.restore();
}
export function slider(g, x0, x1, y, v, esp = 4) {
  rr(g, x0, y - esp / 2, x1 - x0, esp, esp / 2); g.fillStyle = WHITE(0.18); g.fill();
  const gr2 = g.createLinearGradient(x0, 0, x1, 0); gr2.addColorStop(0, '#7A5CFF'); gr2.addColorStop(1, '#43D3F2');
  if (v > 0.001) { rr(g, x0, y - esp / 2, (x1 - x0) * v, esp, esp / 2); g.fillStyle = gr2; g.fill(); }
  g.save(); g.shadowColor = 'rgba(10,5,40,0.35)'; g.shadowBlur = 6; g.shadowOffsetY = 1;
  g.fillStyle = '#fff'; g.beginPath(); g.arc(x0 + (x1 - x0) * v, y, esp * 2.5, 0, TAU); g.fill(); g.restore();
}
// envelope sintético da voz (determinístico) e barras da forma de onda saindo do orbe
export const envAt = (t) => clamp(0.45 + 0.25 * Math.sin(t * 5.1) * Math.sin(t * 1.7 + 1) + 0.15 * Math.sin(t * 11.3));
export function ondas(g, x0, x1, ox, cy, maxH, t, on, bw = 6, passo = 11.5) {
  const bar = (x, dist, a) => {
    const tt = t - dist * 0.0042 / U, e = envAt(Math.max(0, tt));
    const shape = Math.exp(-Math.pow(dist / (150 * U), 2)) * 0.8 + 0.2, jitter = 0.72 + 0.28 * Math.sin(x * 0.37 / U + tt * 3.1);
    const h = Math.max(5 * U, maxH * on * (0.1 + 0.9 * Math.pow(e, 0.75) * shape * jitter));
    const gr = g.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
    gr.addColorStop(0, `rgba(170,238,255,${a})`); gr.addColorStop(0.5, `rgba(255,255,255,${a})`); gr.addColorStop(1, `rgba(196,176,255,${a})`);
    g.fillStyle = gr; rr(g, x - bw / 2, cy - h / 2, bw, h, bw / 2); g.fill();
  };
  for (let x = ox - 34 * U, i = 0; x > x0; x -= passo, i++) bar(x, ox - x, 0.5 + 0.45 * Math.exp(-i / 6));
  for (let x = ox + 34 * U; x < x1; x += passo) bar(x, x - ox, 0.95);
}
// quebra o texto em linhas que caibam em maxW; diminui a fonte até caber em maxLinhas
export function caber(g, txt, peso, tam, maxW, maxLinhas = 1, fam = FONT_UI, min = 10) {
  txt = String(txt || '');
  for (let s = tam; ; s *= 0.95) {
    font(g, peso, s, fam);
    const linhas = quebrar(g, txt, maxW);
    if ((linhas.length <= maxLinhas && linhas.every((l) => g.measureText(l).width <= maxW)) || s < min) return { tam: s, linhas };
  }
}
export function quebrar(g, txt, maxW) {
  const pal = String(txt).split(/\s+/).filter(Boolean), out = []; let cur = '';
  for (const p of pal) { const tent = cur ? cur + ' ' + p : p; if (g.measureText(tent).width <= maxW || !cur) cur = tent; else { out.push(cur); cur = p; } }
  if (cur) out.push(cur);
  return out.length ? out : [''];
}
// texto que chega palavra por palavra (resposta em fluxo do original): cada palavra opacidade + 8 px
export function fluxo(g, linhas, x, y0, lh, t, t0, passo = 0.06, cor = WHITE(0.94)) {
  let k = 0;
  linhas.forEach((ln, li) => {
    let cx = x;
    ln.split(' ').forEach((wd) => {
      const r = riseA(t, t0 + k * passo, 0.7), ww = g.measureText(wd + ' ').width;
      if (r.a > 0) { const a0 = g.globalAlpha; g.globalAlpha = a0 * r.a; g.fillStyle = cor; g.fillText(wd, cx, y0 + li * lh + r.dy); g.globalAlpha = a0; }
      cx += ww; k++;
    });
  });
  return k;
}

// ------------------------------------------------------------------ cartões
const S = 2; // escala da textura do conteúdo
const CARDS = [];
// def: { w, h, r, pos:[x,y,z], rot:[rx,ry], tin, drift:[x,y,z], prot:[rx,ry], ph, desenhar(g,t,c), catch:bool, tint }
export function cartao(def) {
  const w = Math.round(def.w), h = Math.round(def.h);
  const cv = document.createElement('canvas'); cv.width = Math.round(w * S); cv.height = Math.round(h * S);
  const c = { r: 40 * U, rot: [2, 6], drift: [0, 0, 0], prot: [0, 0], ph: 0, tint: 0, saida: true, ...def, w, h, cv, g: cv.getContext('2d'), tex: canvasTex(true) };
  CARDS.push(c); return c;
}
const TOUT = DUR - 0.5;   // saída: o vidro se abre como cortina nos últimos 0,5 s
function cardState(c, t, cam) {
  const k = inv(c.tin, c.tin + 1.9, t), e = eOutQuint(k);
  const tout = c.tout ?? TOUT, pd = c.pdur ?? (DUR - TOUT);
  const kp = inv(tout, tout + pd, t), eo = c.saida ? eInOutCubic(kp) : 0;
  const tau = Math.max(0, t - c.tin);
  const tilt = 20 * Math.exp(-3.2 * tau) * Math.cos(3.6 * tau);
  const fl = [Math.sin(TAU * t / 5.4 + c.ph) * 5 * U, Math.sin(TAU * t / 6.3 + c.ph * 1.3) * 0.9, Math.sin(TAU * t / 7.7 + c.ph * 0.7) * 1.1];
  let x = c.pos[0] + c.drift[0] * eo, y = c.pos[1] + 70 * U * (1 - e) + fl[0] + c.drift[1] * eo, z = c.pos[2] + 560 * U * (1 - e) + c.drift[2] * eo;
  let rx = c.rot[0] + (k > 0 ? tilt : 20) + fl[1] + c.prot[0] * eo, ry = c.rot[1] + fl[2] + c.prot[1] * eo;
  // órbita lenta do conjunto (paralaxe real e perspectiva mudando no vidro)
  const yaw = lerp(8, 0, eOutCubic(inv(-0.8, DUR * 0.9, t))) - 2.5 * eSine(inv(DUR * 0.6, DUR + 2, t)), pitch = lerp(-4, 0, eOutCubic(inv(-0.8, DUR * 0.9, t)));
  { const cy = Math.cos(yaw * D2R), sy = Math.sin(yaw * D2R), cp = Math.cos(pitch * D2R), sp = Math.sin(pitch * D2R);
    const dx = x - W / 2, dy = y - H / 2, dz = z - 80 * U; let nx = cy * dx + sy * dz, nz = -sy * dx + cy * dz; const ny = cp * dy - sp * nz; nz = sp * dy + cp * nz;
    x = W / 2 + nx; y = H / 2 + ny; z = 80 * U + nz; ry += yaw; rx -= pitch; }
  const op = eSine(inv(c.tin, c.tin + 0.8, t)) * (1 - seg(t, tout + pd * 0.6, tout + pd) * (c.saida ? 1 : 0));
  const contentA = 1 - 0.75 * eSine(inv(tout - 0.05, tout + pd, t)) * (c.saida ? 1 : 0);
  const dfk = c.saida ? eSine(inv(tout, tout + pd * 0.8, t)) : 0;
  const lod = 3.2 * (1 - eOutCubic(inv(c.tin, c.tin + 1.1, t))) + 3.2 * dfk;
  let glint = [0, 0];
  const g1 = inv(c.tin + 0.3, c.tin + 1.7, t), g2 = c.onda ? inv(c.onda, c.onda + 1.0, t) : -1;
  if (g1 > 0 && g1 < 1) glint = [lerp(-1.9, 1.9, eSine(g1)), 0.11 * Math.sin(Math.PI * g1)];
  else if (g2 > 0 && g2 < 1) glint = [lerp(-1.9, 1.9, eSine(g2)), 0.085 * Math.sin(Math.PI * g2)];
  const R = rotM(rx, ry, 0);
  const kc = inv(c.tin + 0.05, c.tin + 0.5, t);
  const catchL = c.catch && kc > 0 && kc < 1 ? [lerp(-90 * U, c.r * 1.5708 + 80 * U, eSine(kc)), Math.sin(Math.PI * kc)] : [0, 0];
  const edge = c.catch ? 1 + 0.25 * seg(t, c.tin, c.tin + 0.4) * (1 - seg(t, c.tin + 1.3, c.tin + 2.1)) : 1;
  return { C: [x, y, z], ...R, op, contentA, lod, defocus: 0.5 + 16 * dfk, glint, edge, catchL, sheen: -0.7 + 1.2 * inv(-1, DUR * 2, t) + (rx - c.rot[0]) * 0.07 + (ry - c.rot[1]) * 0.05 };
}
// câmera: empurrão lento (dolly) + deriva; a cena define cam(t) se quiser outro movimento
export const cena = {
  cam: (t) => ({ x: lerp(-14, 10, eSine(t / DUR)) * U, y: lerp(10, -6, eSine(t / DUR)) * U, z: lerp(0, 90, eSine(t / DUR)) * U }),
  sobre: null,        // (g, t) desenha texto/elementos em tela cheia (refratados pela lente)
  sobreAntes: false,  // true = o texto fica ATRÁS do vidro (os cartões o desfocam)
  lente: null,        // (t) => {cx, cy, hw, hh, r, on, anel, glint}
  onda: null,         // (t) => [x, y, raio, amplitude] onda de luz na aurora
  ganho: (t) => 1,
  particulas: 1,
  bloom: 0.55,
};
function camO(cam) { return [W / 2 + cam.x, H / 2 + cam.y, -F + cam.z]; }
export function projetar(P, t) { const O = camO(cena.cam(t)), dz = P[2] - O[2]; return [W / 2 + F * (P[0] - O[0]) / dz, H / 2 + F * (P[1] - O[1]) / dz, F / dz]; }
// ponto local de um cartão (relativo ao centro, y para baixo) -> tela
export function noCartao(c, t, lx, ly) { const st = cardState(c, t); return projetar([0, 1, 2].map((i) => st.C[i] + st.U[i] * lx + st.V[i] * ly), t); }

const overCv = document.createElement('canvas'); overCv.width = W; overCv.height = H;
const og = overCv.getContext('2d');
const overTex = canvasTex(false);

function desenharSobre(t, alvo) {
  og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(0, 0, W, H); og.globalAlpha = 1; og.filter = 'none';
  cena.sobre(og, t); upload(overTex, overCv, false);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const L = use(P.over, alvo); bindTex(0, overTex, L.uTex); gl.uniform1f(L.uA, 1); draw(); gl.disable(gl.BLEND);
}
// ------------------------------------------------------------------ render
const hx = (h) => hex(h);
async function render(t) {
  t = clamp(t, 0, DUR);
  const cam = cena.cam(t), O = camO(cam);
  const sts = CARDS.map((c) => ({ c, st: cardState(c, t) })).filter((x) => x.st.op > 0.002);
  sts.sort((a, b) => b.st.C[2] - a.st.C[2]);   // de trás para a frente
  // 1. aurora (+ sombras dos cartões)
  let L = use(P.aurora, T.A);
  gl.uniform1f(L.uT, t + 3.0); gl.uniform1f(L.uU, U);
  const bl = new Float32Array(28), be = new Float32Array(14), bc = new Float32Array(21);
  BLOBS.forEach((b, i) => { const p = b.f(t + 3); bl.set([p[0], p[1], b.rx * RS, b.i], i * 4); be.set([b.ry * RS, b.ang * D2R], i * 2); bc.set(hx(b.col), i * 3); });
  gl.uniform4fv(L.uBlob, bl); gl.uniform2fv(L.uBlobE, be); gl.uniform3fv(L.uBlobC, bc);
  gl.uniform3fv(L.uBase, hx(PAL.base)); gl.uniform1f(L.uGain, cena.ganho(t)); gl.uniform1f(L.uWarp, 120);
  const rp = cena.onda ? cena.onda(t) : [0, 0, 0, 0]; gl.uniform4f(L.uRipple, rp[0], rp[1], rp[2], rp[3]);
  gl.uniform3f(L.uCamO, O[0], O[1], O[2]); gl.uniform1f(L.uF, F); gl.uniform1f(L.uMotes, cena.particulas);
  const SC = new Float32Array(12), SU = new Float32Array(12), SV = new Float32Array(12), SN = new Float32Array(12), SH = new Float32Array(16);
  sts.slice(-4).forEach(({ c, st }, k) => { SC.set(st.C, k * 3); SU.set(st.U, k * 3); SV.set(st.V, k * 3); SN.set(st.N, k * 3); SH.set([c.w / 2, c.h / 2, c.r, ALPHA ? 0 : st.op], k * 4); });
  gl.uniform3fv(L.uSC, SC); gl.uniform3fv(L.uSU, SU); gl.uniform3fv(L.uSV, SV); gl.uniform3fv(L.uSN, SN); gl.uniform4fv(L.uSH, SH);
  draw();
  if (cena.sobre && cena.sobreAntes) desenharSobre(t, T.A);
  // 2. desfoque do fundo (backdrop-filter: blur(30px))
  blurInto(T.A, T.qF, TAPS_FROST);
  // destino dos cartões: sobre a aurora (tela cheia) ou num alvo transparente (sobre a filmagem)
  const alvo = ALPHA ? T.C : T.A;
  if (ALPHA) { gl.bindFramebuffer(gl.FRAMEBUFFER, T.C.fb); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  // 3. cartões, de trás para a frente; cada um desfoca o que já está atrás dele
  sts.forEach(({ c, st }, i) => {
    c.g.setTransform(S, 0, 0, S, 0, 0); c.g.clearRect(0, 0, c.w, c.h); c.g.globalAlpha = 1;
    c.desenhar(c.g, t, c); upload(c.tex, c.cv, true);
    if (i > 0 && !ALPHA) blurInto(T.A, T.qF, TAPS_FROST);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    L = use(P.card, alvo);
    gl.uniform3f(L.uCamO, O[0], O[1], O[2]); gl.uniform1f(L.uF, F);
    gl.uniform3fv(L.uC, st.C); gl.uniform3fv(L.uU3, st.U); gl.uniform3fv(L.uV3, st.V); gl.uniform3fv(L.uN, st.N);
    gl.uniform2f(L.uHalf, c.w / 2, c.h / 2); gl.uniform1f(L.uRad, c.r); gl.uniform1f(L.uUU, U);
    gl.uniform1f(L.uOpacity, st.op); gl.uniform1f(L.uContentA, st.contentA); gl.uniform1f(L.uLod, st.lod); gl.uniform1f(L.uFrost, 1); gl.uniform1f(L.uDefocus, st.defocus);
    gl.uniform2f(L.uLight, -0.6, -0.8); gl.uniform1f(L.uSheen, st.sheen); gl.uniform2f(L.uGlint, st.glint[0], st.glint[1]); gl.uniform1f(L.uEdge, st.edge);
    gl.uniform2f(L.uCatch, st.catchL[0], st.catchL[1]); gl.uniform1f(L.uTint, c.tint);
    bindTex(0, T.qF.tex, L.uBlurTex); bindTex(1, c.tex, L.uContent);
    draw(); gl.disable(gl.BLEND);
  });
  // 4. texto/elementos em tela cheia (Sora fina, branca: brilha no bloom)
  if (cena.sobre && !cena.sobreAntes) desenharSobre(t, alvo);
  // 5. lente de vidro líquido
  let fonte = alvo;
  const ln = cena.lente ? cena.lente(t) : null;
  if (ln && ln.on > 0.001) {
    blurInto(alvo, T.qL, TAPS_LENS);
    L = use(P.lens, T.B);
    bindTex(0, alvo.tex, L.uScene); bindTex(1, T.qL.tex, L.uBlur);
    gl.uniform2f(L.uLC, ln.cx, ln.cy); gl.uniform2f(L.uLH, ln.hw, ln.hh); gl.uniform1f(L.uLR, ln.r); gl.uniform1f(L.uOn, ln.on); gl.uniform1f(L.uUU, U);
    gl.uniform1f(L.uBezel, ln.bezel ?? 22 * U); gl.uniform1f(L.uDepth, ln.depth ?? 30 * U); gl.uniform1f(L.uIor, 1.45); gl.uniform1f(L.uDisp, ln.disp ?? 0.03);
    gl.uniform1f(L.uMag, ln.mag || 1.18); gl.uniform1f(L.uMaxDisp, ln.maxDisp ?? 34 * U); gl.uniform1f(L.uRingW, ln.anel || 0); gl.uniform1f(L.uGlint, ln.glint ?? -2);
    gl.uniform3f(L.uLight3, -0.55, -0.7, 0.62);
    draw(); fonte = T.B;
  }
  // 6. bloom + grão + vinheta + saída
  blurInto(fonte, T.qB, TAPS_BLOOM, ALPHA ? 0.45 : 0.62);
  L = use(P.final, null);
  bindTex(0, fonte.tex, L.uSrc); bindTex(1, T.qB.tex, L.uBloom);
  gl.uniform1f(L.uBloomAmt, cena.bloom); gl.uniform1f(L.uGrainAmt, 0.05); gl.uniform1f(L.uFrame, Math.round(t * 30));
  gl.uniform1f(L.uVig, ALPHA ? 0 : 0.5); gl.uniform1f(L.uFade, 1); gl.uniform1f(L.uAlpha, ALPHA ? 1 : 0); gl.uniform1f(L.uUU, U);
  if (ALPHA) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  draw();
}

// liga a cena ao relógio renderAt do motor (contrato mg-styles-15)
export async function iniciar() {
  window.renderAt = render;
  window.DEMO = { width: W, height: H, fps: 30, duration: DUR };
  await render(Math.min(1.5, DUR / 2));
  window.__ready = true;
}
export { W, H, U, DUR, ALPHA, TOUT };
