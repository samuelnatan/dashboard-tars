// Câmera do MOTOR MORPH por cima de qualquer cena de pacote (o motor_html/render.mjs carrega quando MOTOR_MORPH.camera existe).
// MOTOR_MORPH.camera = { modo: "estatica" | "dinamica", n: índice da cena no vídeo, mov?: movimento escolhido }
// Estática: zoom e deslize 2D, um movimento por cena e diferente da cena anterior.
// Dinâmica: o módulo opcional window.__motorMorphCameraDinamica, se a instalação tiver; sem ele, a dinâmica própria abaixo
// (guias/diretor_motion/camera-shorts.md: "parado ou voando", segura ~1,9 s, voa 0,6 s com curva de golpe, um voo a cada ~2,5 s).
// A câmera nunca empurra o texto para fora da tela, na estática e na dinâmica (texto cortado é defeito, não estilo;
// onde não há texto o zoom forte continua): mede a caixa do texto com a cena montada (sem a câmera, uma vez por cena) e
// limita o zoom e o deslize de cada enquadramento para a caixa caber com margem. Sem isso o zoom de 10 a 12% comia a
// margem das cenas (7% da largura) e o título saía colado ou cortado na borda (14/11).
(function () {
  const C = (window.MOTOR MORPH || {}).camera;
  if (!C) return;
  const MOVS = ["zoom_in", "pan_dir", "zoom_out", "pan_esq", "sobe", "desce"];
  const ESTATICA = {  // [escala, x %, y %] no início e no fim; escala >= 1,08 cobre o deslize sem mostrar borda
    zoom_in: [[1.0, 0, 0], [1.12, 0, 0]], zoom_out: [[1.12, 0, 0], [1.0, 0, 0]],
    pan_dir: [[1.1, 3, 0], [1.1, -3, 0]], pan_esq: [[1.1, -3, 0], [1.1, 3, 0]],
    sobe: [[1.1, 0, 3], [1.1, 0, -3]], desce: [[1.1, 0, -3], [1.1, 0, 3]],
  };
  const suave = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  const mistura = (a, b, p) => a.map((v, i) => v + (b[i] - v) * p);
  const mov = C.mov in ESTATICA ? C.mov : MOVS[(C.n || 0) % MOVS.length];
  // enquadramentos [escala, x %, y %]: a borda cobre o deslize porque (escala - 1) / 2 > |x| e |y|
  const PONTOS = [[1.0, 0, 0], [1.18, -3, -2], [1.08, 2, 1], [1.3, 4, -4], [1.12, -2, 3], [1.24, 3, 2]];
  const SEGURA = 1.9, VOO = 0.6;
  const golpe = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);  // acelera, pico no meio, freia e para

  const MARGEM = 0.04;                      // do texto até a borda, em fração da tela em cada eixo
  const AMOSTRAS = [0.4, 0.55, 0.7, 0.82];  // momentos do plano (fração) em que o texto da cena é medido: já montada, antes da saída
  // Limita UM enquadramento [escala, x %, y %] para a caixa do texto cx = [x0, y0, x1, y1] (px, cena sem a câmera) caber
  // na tela W x H com a margem. A cena (raiz r = {x, y, w, h}) continua cobrindo a tela: quando as duas regras brigam,
  // vale a de cobrir (texto que já passa da margem sem a câmera é defeito da cena). Sem texto medido: fica como está.
  const limitar = ([s, x, y], cx, r, W, H) => {
    if (!cx) return [s, x, y];
    s = Math.max(1, Math.min(s, W * (1 - 2 * MARGEM) / (cx[2] - cx[0]), H * (1 - 2 * MARGEM) / (cx[3] - cx[1])));
    const eixo = (v, c, lado, tela, p0, p1) => {  // v em % do lado da raiz; c = centro da raiz; p0 a p1 = o texto neste eixo
      const m = tela * MARGEM, lo = (m - c - s * (p0 - c)) * 100 / lado, hi = (tela - m - c - s * (p1 - c)) * 100 / lado;
      v = lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));  // texto maior que a área segura: fica no meio dela
      return Math.min((s * lado / 2 - c) * 100 / lado, Math.max((tela - c - s * lado / 2) * 100 / lado, v));
    };
    return [s, eixo(x, r.x + r.w / 2, r.w, W, cx[0], cx[2]), eixo(y, r.y + r.h / 2, r.h, H, cx[1], cx[3])];
  };
  // a caixa que junta todo o texto visível da cena neste instante; texto inteiro fora da tela (entrando ou saindo) não conta
  const caixaDoTexto = () => {
    let cx = null;
    for (const el of document.querySelectorAll("body *")) {
      if (["SCRIPT", "STYLE"].includes(el.tagName) || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
      let visivel = true;
      for (let p = el; visivel && p && p.nodeType === 1; p = p.parentElement) {
        const cs = getComputedStyle(p);
        visivel = cs.visibility !== "hidden" && cs.display !== "none" && parseFloat(cs.opacity) >= 0.05;
      }
      if (!visivel) continue;
      const rg = document.createRange(); rg.selectNodeContents(el);
      const b = rg.getBoundingClientRect();
      if (b.width < 1 || b.height < 1 || b.right <= 0 || b.bottom <= 0 || b.left >= innerWidth || b.top >= innerHeight) continue;
      cx = cx ? [Math.min(cx[0], b.left), Math.min(cx[1], b.top), Math.max(cx[2], b.right), Math.max(cx[3], b.bottom)] : [b.left, b.top, b.right, b.bottom];
    }
    return cx;
  };
  const junta = (a, b) => (!a || !b ? a || b : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);

  const css = ([s, x, y]) => `translate(${x.toFixed(3)}%, ${y.toFixed(3)}%) scale(${s.toFixed(4)})`;
  const dinamica = (t, n, pontos) => {  // shortcut: o voo cai no relógio da cena, não na palavra de virada; ligar aos tempos da fala quando a cena os receber
    const ciclo = SEGURA + VOO, k = Math.floor(t / ciclo), dentro = t - k * ciclo;
    const ponto = (i) => pontos[(i + (n || 0) * 2) % pontos.length];
    return dentro < SEGURA ? ponto(k) : mistura(ponto(k), ponto(k + 1), golpe((dentro - SEGURA) / VOO));
  };
  // Transformação pronta (a dinâmica do módulo pessoal, fora do git): se ela leva a caixa do texto para fora da área
  // segura, a cena encolhe em volta do centro e desliza só o que falta.
  // shortcut: aqui não se confere se a cena continua cobrindo a tela (o fundo da página tem a cor da cena); passar para a
  // conta dos enquadramentos (limitar) se o módulo pessoal devolver [escala, x, y] em vez da transformação pronta
  const conter = (el, tf, cx, r) => {
    el.style.transform = tf;
    if (!cx) return;
    const cs = getComputedStyle(el), m = cs.transform === "none" ? new DOMMatrix() : new DOMMatrix(cs.transform);
    const [ox, oy] = cs.transformOrigin.split(" ").map(parseFloat), X = r.x + ox, Y = r.y + oy;
    const ps = [[cx[0], cx[1]], [cx[2], cx[1]], [cx[0], cx[3]], [cx[2], cx[3]]].map(([x, y]) => {
      const p = m.transformPoint(new DOMPoint(x - X, y - Y));
      return [X + p.x / p.w, Y + p.y / p.w];
    });
    let x0 = Math.min(...ps.map(p => p[0])), x1 = Math.max(...ps.map(p => p[0])), y0 = Math.min(...ps.map(p => p[1])), y1 = Math.max(...ps.map(p => p[1]));
    const W = innerWidth, H = innerHeight, mx = W * MARGEM, my = H * MARGEM;
    const k = Math.min(1, (W - 2 * mx) / (x1 - x0), (H - 2 * my) / (y1 - y0));
    [x0, x1, y0, y1] = [X + k * (x0 - X), X + k * (x1 - X), Y + k * (y0 - Y), Y + k * (y1 - Y)];
    const dx = x0 < mx ? mx - x0 : x1 > W - mx ? W - mx - x1 : 0, dy = y0 < my ? my - y0 : y1 > H - my ? H - my - y1 : 0;
    if (k < 1 || dx || dy) el.style.transform = `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) scale(${k.toFixed(4)}) ${tf}`;
  };
  let medida = null, medindo = false;  // a caixa do texto desta cena e os enquadramentos (estática e dinâmica) já limitados por ela
  window.__motorMorphCamera = async (t) => {
    if (medindo) return;  // a própria medição reposiciona a cena
    const el = document.getElementById("root") || document.body, dur = (window.MOTOR MORPH || {}).dur || 5;
    el.style.transformOrigin = "50% 50%";
    if (!medida) {
      medindo = true;
      let cx = null;
      try {
        el.style.transform = "none";
        if (typeof window.__motorMorphPos === "function") {
          const [a, b] = window.__motorMorphTrecho || [0, dur];  // o trecho da timeline que este plano mostra (render.mjs)
          for (const k of AMOSTRAS) { await window.__motorMorphPos(a + (b - a) * k); cx = junta(cx, caixaDoTexto()); }
          await window.__motorMorphPos(t);
        } else cx = caixaDoTexto();
      } finally { medindo = false; }
      const b = el.getBoundingClientRect(), r = b.width > 1 && b.height > 1 ? { x: b.left, y: b.top, w: b.width, h: b.height } : { x: 0, y: 0, w: innerWidth, h: innerHeight };
      const lim = (k) => limitar(k, cx, r, innerWidth, innerHeight);
      medida = { cx, r, estatica: (ESTATICA[mov] || ESTATICA.zoom_in).map(lim), pontos: PONTOS.map(lim) };
    }
    if (C.modo !== "dinamica") { el.style.transform = css(mistura(medida.estatica[0], medida.estatica[1], suave(t / dur))); return; }
    const pronta = window.__motorMorphCameraDinamica && window.__motorMorphCameraDinamica(t, dur, C);
    if (pronta) conter(el, pronta, medida.cx, medida.r);
    else el.style.transform = css(dinamica(t, C.n, medida.pontos));
  };
  window.__motorMorphCamera.limitar = limitar;  // a conta, para o teste (testes/test_camera_texto.py)
})();
