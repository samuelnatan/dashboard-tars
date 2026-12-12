// Ajudante do pacote Vignelli: grade de 6 colunas, cortinas e quebra de título em linhas com máscara.
(function () {
  const VG = {
    col: PX.W / 6,                       // uma coluna da grade (180 px no 1080 do original)
    m: PX.W / 12,                        // margem = meia coluna (os 90 px do original)
    el(tag, cls, pai, txt) {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (txt !== undefined) e.textContent = txt;
      (pai || document.getElementById("root")).appendChild(e);
      return e;
    },
    pos(e, x, y, w, h) {
      if (x !== null) e.style.left = x + "px";
      if (y !== null) e.style.top = y + "px";
      if (w !== undefined && w !== null) e.style.width = w + "px";
      if (h !== undefined && h !== null) e.style.height = h + "px";
      return e;
    },
    caixa(e) {
      const rg = document.createRange(); rg.selectNodeContents(e);
      const r = rg.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom };
    },
    pronto(fn) { (document.fonts ? document.fonts.ready : Promise.resolve()).then(fn); },
    // cortina de tela cheia: entra da esquerda em 0,2 s e sai pela direita em 0,4 s (power2.inOut)
    cortina(tl, t, vermelha, saida = 0.4) {
      const c = VG.el("div", "cortina" + (vermelha ? " vermelha" : ""));
      gsap.set(c, { xPercent: -100 });
      tl.to(c, { xPercent: 0, duration: 0.2, ease: "power2.inOut" }, t);
      if (saida) tl.to(c, { xPercent: 100, duration: saida, ease: "power2.inOut" }, t + 0.2);
      return c;
    },
    // quebra o texto em linhas reais (como o navegador quebrou) e põe cada linha numa máscara, para subir por baixo
    linhas(e) {
      const txt = e.textContent, palavras = txt.split(/\s+/).filter(Boolean);
      e.textContent = "";
      const spans = palavras.map((p, i) => { const s = VG.el("span", "", e, p + (i < palavras.length - 1 ? " " : "")); return s; });
      const grupos = [];
      let topo = null;
      spans.forEach(s => { const y = Math.round(s.offsetTop); if (y !== topo) { grupos.push([]); topo = y; } grupos[grupos.length - 1].push(s.textContent); });
      e.textContent = "";
      return grupos.map(g => { const m = VG.el("span", "mascara", e); const l = VG.el("span", "linha", m, g.join("").trim()); return l; });
    },
  };
  window.VG = VG;
})();
