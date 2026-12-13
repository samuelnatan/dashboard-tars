// Ajudante do pacote Orgânico: formas que respiram (contorno por ruído simplex com semente), caules desenhados por
// DrawSVG com folhas que se abrem (power3.out, "flor desabrochando"), vazamento de luz dourada, palavra em itálico
// com sublinhado de ouro que corre da esquerda para a direita. Relógio: timeline GSAP pausada; nada de Math.random.
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const G = {};
  G.cor = n => getComputedStyle(document.documentElement).getPropertyValue("--" + n).trim();
  G.pronto = async () => {
    await Promise.all(["600 40px Lora", "400 40px Lora", "italic 600 40px Lora", "italic 400 40px Lora", "500 20px Inter"].map(f => document.fonts.load(f)));
    await document.fonts.ready;
    G.createNoise2D = (await import("/_vendor/lib/simplex-noise.js")).createNoise2D;
  };
  G.el = (tag, at = {}, pai) => {
    const e = document.createElementNS(NS, tag);
    for (const k in at) e.setAttribute(k, at[k]);
    if (pai) pai.appendChild(e);
    return e;
  };
  G.svg = (pai = document.getElementById("root")) => {
    const s = G.el("svg", { class: "org", width: PX.W, height: PX.H, viewBox: `0 0 ${PX.W} ${PX.H}` });
    pai.appendChild(s);
    return s;
  };
  // texto todo em maiúsculas vira "Título de Livro" (serifa orgânica não grita); nomes próprios continuam com maiúscula
  const MIUDAS = new Set(["de", "do", "da", "dos", "das", "e", "o", "a", "os", "as", "em", "no", "na", "nos", "nas", "um", "uma", "por", "para", "com", "ao", "à"]);
  G.caixa = s => {
    s = String(s || "");
    if (s !== s.toUpperCase() || !/[A-ZÀ-Ú]{2}/.test(s)) return s;
    return s.toLowerCase().split(" ").map((w, i) => (i && MIUDAS.has(w)) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  };
  const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  // palavras em <span>; a última palavra (ou a indicada) em itálico verde — ênfase de uma palavra só, nunca a linha toda
  G.palavras = (el, texto, enfase = -1) => {
    const ws = String(texto).trim().split(/\s+/), k = enfase < 0 ? ws.length - 1 : enfase;
    el.innerHTML = ws.map((w, i) => i === k && ws.length > 1 ? `<em class="palavra">${esc(w)}</em>` : `<span class="palavra">${esc(w)}</span>`).join(" ");
    return el.querySelector("em");
  };
  // curvas suaves (Catmull-Rom → Bézier cúbica)
  const cr = (p, fechada) => {
    const n = p.length, P = i => fechada ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))];
    let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
    for (let i = 0; i < (fechada ? n : n - 1); i++) {
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    return fechada ? d + "Z" : d;
  };
  G.curva = pts => cr(pts, false);
  G.fechada = pts => cr(pts, true);
  // forma que respira: raio modulado por ruído simplex (semente) que anda no tempo + respiração senoidal de ~3,6 s
  G.blob = (svg, c) => {
    const ruido = G.createNoise2D(PX.aleatorio(c.semente || 5)), N = 40, el = G.el("path", {
      fill: c.fill || "none", "fill-opacity": c.opac ?? 1, stroke: c.stroke || "none", "stroke-width": c.sw || 1, "stroke-opacity": c.sop ?? 1 }, svg);
    const b = { el, c, cresce: 1 };
    b.atualizar = t => {
      const pts = [], amp = c.amp ?? 0.14, f = c.freq ?? 0.9, v = c.vel ?? 0.18, resp = 1 + (c.resp ?? 0.03) * Math.sin(t * 6.2832 / 3.6 + (c.fase || 0));
      for (let i = 0; i < N; i++) {
        const a = i / N * 6.2832, n = ruido(Math.cos(a) * f + t * v, Math.sin(a) * f + t * v * 0.7);
        const r = c.r * b.cresce * resp * (1 + amp * n);
        pts.push([c.cx + Math.cos(a) * r * (c.sx || 1), c.cy + Math.sin(a) * r]);
      }
      el.setAttribute("d", G.fechada(pts));
    };
    b.atualizar(0);
    return b;
  };
  G.mover = (tl, formas) => {
    const p = { t: 0 };
    tl.to(p, { t: PX.dur, duration: PX.dur, ease: "none", onUpdate: () => formas.forEach(f => f.atualizar(p.t)) }, 0);
  };
  // folha: base no ponto (x, y), apontando para o ângulo; abre por escala a partir da base
  G.folha = (svg, x, y, L, ang, cor = G.cor("acento"), opac = 0.85) => {
    const g = G.el("g", { transform: `translate(${x},${y}) rotate(${ang})` }, svg), w = L * 0.3;
    const dentro = G.el("g", {}, g);
    G.el("path", { d: `M0,0 C${L * 0.25},${-w * 1.25} ${L * 0.72},${-w * 1.05} ${L},0 C${L * 0.72},${w * 0.95} ${L * 0.25},${w * 1.05} 0,0Z`, fill: cor, "fill-opacity": opac }, dentro);
    G.el("path", { d: `M${L * 0.04},0 Q${L * 0.5},${-w * 0.12} ${L * 0.92},0`, fill: "none", stroke: G.cor("fundo1"), "stroke-opacity": 0.55, "stroke-width": Math.max(1, L * 0.02) }, dentro);
    return dentro;
  };
  G.abrirFolhas = (tl, folhas, pos, stagger = 0.12) => tl.fromTo(folhas, { scale: 0, rotation: -35, transformOrigin: "0% 50%" },
    { scale: 1, rotation: 0, duration: 1.1, stagger, ease: "power3.out" }, pos);
  // luz dourada que atravessa devagar (vazamento de luz)
  G.luz = (tl, x0 = 0.55, y0 = -0.2) => {
    if (PX.alpha) return;
    const l = document.createElement("div");
    l.className = "luz";
    document.getElementById("root").insertBefore(l, document.getElementById("grao"));
    tl.fromTo(l, { xPercent: x0 * 100 - 30, yPercent: y0 * 100, opacity: 0 }, { xPercent: x0 * 100 - 10, yPercent: y0 * 100 + 12, opacity: 1, duration: PX.dur, ease: "sine.inOut" }, 0);
  };
  // entrada da tipografia: sobe 20 px, desfoque 4 px → nítido, 0,7 s power2.out (nunca escala em serifa)
  G.entrar = (tl, els, pos, stagger = 0.08, dy = 20) => tl.fromTo(els, { opacity: 0, y: PX.u(dy), filter: "blur(4px)" },
    { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.8, stagger, ease: "power2.out" }, pos);
  G.sair = (tl, alvo, pos = PX.dur - 0.45) => tl.to(alvo, { opacity: 0, filter: "blur(4px)", duration: 0.42, ease: "power1.in" }, pos);
  // sublinhado de ouro sob a palavra (corre da esquerda para a direita, 0,6 s power2.out) — o único ouro da cena
  G.sublinhado = (tl, el, pos) => {
    if (!el) return;
    const d = document.createElement("i");  // filho da palavra: acompanha a deriva e a saída dela
    el.style.position = "relative";
    Object.assign(d.style, { position: "absolute", left: "0.02em", right: "0.06em", bottom: "0.02em", height: Math.max(2, PX.u(5)) + "px", borderRadius: "99px",
      background: "var(--extra1)", boxShadow: "0 2px 8px rgba(212,168,83,0.15)", transformOrigin: "0% 50%" });
    el.appendChild(d);
    tl.fromTo(d, { scaleX: 0 }, { scaleX: 1, duration: 0.8, ease: "power2.out" }, pos);
    return d;
  };
  window.G = G;
})();
