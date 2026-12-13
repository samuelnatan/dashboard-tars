// Vox Explainer: ajudantes do pacote (papel, câmera, tinta desenhada à mão e relógio de stop-motion).
// Uso: depois de gsap, DrawSVGPlugin e /_comum/motor_morph.js.
(function () {
  gsap.registerPlugin(DrawSVGPlugin);
  const NS = "http://www.w3.org/2000/svg";
  const VOX = {
    // espera as fontes do pacote antes de medir texto (Fraunces/Archivo/Caveat com acentos)
    async pronto(fn) {
      const fs = ["300 50px Fraunces", "900 50px Fraunces", "italic 900 50px Fraunces", "700 50px Archivo", "900 50px Archivo", "700 50px Caveat"];
      try { await Promise.all(fs.map(f => document.fonts.load(f, "AÁãçéõú"))); await document.fonts.ready; } catch (e) { /* segue com a reserva */ }
      PX.cores();
      fn();
    },
    // papel + grade + vinheta + grão (só na tela inteira); devolve o palco (a câmera)
    montar(root) {
      if (!PX.alpha) {
        root.insertAdjacentHTML("afterbegin", '<div class="papel"></div><div class="grade"></div>');
        root.insertAdjacentHTML("beforeend", '<div class="vinheta"></div><div class="grao"></div>');
      }
      return root.querySelector(".palco");
    },
    // quebra o texto em até n linhas equilibradas por palavras (a mais longa fica o mais curta possível)
    linhas(texto, n) {
      const p = String(texto).trim().split(/\s+/);
      n = Math.max(1, Math.min(n, p.length));
      let melhor = null;
      const tenta = (ini, resto, acc) => {
        if (resto === 1) { const l = acc.concat([p.slice(ini).join(" ")]); const m = Math.max(...l.map(x => x.length)); if (!melhor || m < melhor.m) melhor = { l, m }; return; }
        for (let k = ini + 1; k <= p.length - resto + 1; k++) tenta(k, resto - 1, acc.concat([p.slice(ini, k).join(" ")]));
      };
      tenta(0, n, []);
      return melhor.l;
    },
    // retângulo do elemento relativo a outro (medir ANTES de criar os tweens: os from() já aplicam o estado inicial)
    rel(el, base) {
      const a = el.getBoundingClientRect(), b = base.getBoundingClientRect();
      return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height, cx: a.left - b.left + a.width / 2, cy: a.top - b.top + a.height / 2,
        r: a.right - b.left, b: a.bottom - b.top };
    },
    tinta(palco) {
      const s = document.createElementNS(NS, "svg");
      s.setAttribute("class", "tinta"); s.setAttribute("width", PX.W); s.setAttribute("height", PX.H);
      palco.appendChild(s);
      return s;
    },
    // traço de caneta: Catmull-Rom pelos pontos (já tremidos)
    traco(svg, pts, cor = "var(--extra1)", larg = PX.u(7)) {
      let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
        d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
      }
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", d); p.style.stroke = cor; p.style.strokeWidth = larg;
      svg.appendChild(p);
      return p;
    },
    // seta à mão de a até b, curvada para o lado de "curva" (fração do comprimento); devolve [corpo, ponta]
    seta(svg, a, b, { cor = "var(--extra1)", larg = PX.u(6), curva = 0.22, semente = 3 } = {}) {
      const r = PX.aleatorio(semente), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
      const nx = -dy / L, ny = dx / L, pts = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8, k = Math.sin(Math.PI * t) * curva * L, j = (i && i < 8) ? (r() - 0.5) * PX.u(5) : 0;
        pts.push([a[0] + dx * t + nx * (k + j), a[1] + dy * t + ny * (k + j)]);
      }
      const corpo = VOX.traco(svg, pts, cor, larg);
      const [u, v] = pts[7], ang = Math.atan2(b[1] - v, b[0] - u), s = PX.u(30);
      const ponta = VOX.traco(svg, [[b[0] - s * Math.cos(ang - 0.5), b[1] - s * Math.sin(ang - 0.5)], b,
        [b[0] - s * Math.cos(ang + 0.55) + PX.u(2), b[1] - s * Math.sin(ang + 0.55)]], cor, larg);
      return [corpo, ponta];
    },
    // círculo de caneta vermelha que dá 1,15 volta e não fecha certinho
    circulo(svg, cx, cy, rx, ry, { cor = "var(--extra1)", larg = PX.u(7), semente = 5, voltas = 1.16 } = {}) {
      const r = PX.aleatorio(semente), a0 = -2.2 + r() * 0.4, n = 34, f = r() * 6, pts = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n, a = a0 + t * voltas * Math.PI * 2, m = 1 + 0.045 * Math.sin(3 * a + f) + t * 0.06;
        pts.push([cx + Math.cos(a) * rx * m, cy + Math.sin(a) * ry * m]);
      }
      return VOX.traco(svg, pts, cor, larg);
    },
    // sublinhado tremido
    sublinhar(svg, x1, x2, y, { cor = "var(--extra1)", larg = PX.u(7), semente = 9 } = {}) {
      const r = PX.aleatorio(semente), pts = [];
      for (let i = 0; i <= 6; i++) pts.push([x1 + (x2 - x1) * i / 6, y + (r() - 0.5) * PX.u(9) + (i / 6) * PX.u(4)]);
      return VOX.traco(svg, pts, cor, larg);
    },
    // grão do papel tremendo em degraus (fixo pela semente do turbulence)
    grao(tl) {
      if (!PX.alpha) tl.fromTo(".grao", { backgroundPosition: "0px 0px" }, { backgroundPosition: "150px 140px", duration: 0.5, ease: "steps(4)", repeat: Math.ceil(PX.dur / 0.5), yoyo: true }, 0);
    },
    // relógio do estilo: a cena anda "em dois" (15 quadros por segundo, stop-motion) e os recortes .ferv tremem a cada
    // quadro desenhado; a câmera desliza contínua por baixo. Registra o mestre no contrato do MOTOR MORPH.
    filme(cena, camera, fps = 15) {
      const mestre = gsap.timeline({ paused: true }), p = { t: 0 }, fv = [...document.querySelectorAll(".ferv")];
      const h = n => { n = Math.imul(n ^ (n >>> 15), 2246822507); n = Math.imul(n ^ (n >>> 13), 3266489909); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
      mestre.to(p, { t: PX.dur, duration: PX.dur, ease: "none", onUpdate() {
        const q = Math.floor(p.t * fps + 1e-6);
        cena.seek(Math.min(q / fps, cena.duration()), false);
        if (camera) camera.seek(Math.min(p.t, camera.duration()), false);
        fv.forEach((el, i) => {
          el.style.rotate = ((h(q * 97 + i * 13 + 1) - 0.5) * 0.7).toFixed(3) + "deg";
          el.style.translate = `${((h(q * 31 + i * 7 + 2) - 0.5) * PX.u(3)).toFixed(2)}px ${((h(q * 17 + i * 5 + 3) - 0.5) * PX.u(3)).toFixed(2)}px`;
        });
      } }, 0);
      return PX.registrar(mestre);
    },
    // câmera padrão: empurrão lento com leve deriva lateral, contínuo
    camera(palco, { escala = 1.06, x = -14, y = 0, origem = "50% 48%" } = {}) {
      const c = gsap.timeline({ paused: true });
      if (palco) c.fromTo(palco, { scale: 1, x: 0, y: 0, transformOrigin: origem }, { scale: escala, x: PX.u(x), y: PX.u(y), duration: PX.dur, ease: "none" }, 0);
      else c.to({}, { duration: PX.dur });
      return c;
    },
  };
  window.VOX = VOX;
})();
