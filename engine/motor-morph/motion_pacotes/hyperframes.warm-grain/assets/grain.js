// Ajudante do pacote Warm Grain: textura de papel com grão (canvas com semente), tremor em degraus, chegadas orgânicas.
(function () {
  const u = PX.u;
  let cacheTextura = null;
  const WG = {
    BLOB: "M20,20 Q50,0 80,20 Q100,50 80,80 Q50,100 20,80 Q0,50 20,20",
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
    pronto(fn) {
      const f = document.fonts;
      (f ? Promise.all(['700 40px "OutfitWG"', '400 40px "OutfitWG"', '300 40px "OutfitWG"', '600 40px "InterWG"', '400 40px "InterWG"', '700 40px "InterWG"'].map(x => f.load(x))).then(() => f.ready) : Promise.resolve()).then(fn);
    },
    // ícone orgânico do original (a "gota" de curvas quadráticas)
    icone(pai, tam, cor) {
      pai.insertAdjacentHTML("beforeend", `<svg class="icone" viewBox="0 0 100 100" width="${tam}" height="${tam}" style="color:${cor || "rgba(255,255,255,0.9)"}"><path d="${WG.BLOB}"/></svg>`);
      return pai.lastElementChild;
    },
    // textura de papel natural: pontos claros e escuros + fibras curtas, tudo com semente (mesmo grão em todos os quadros)
    textura(semente = 5, tam = 320) {
      if (cacheTextura) return cacheTextura;
      const c = document.createElement("canvas"); c.width = c.height = tam;
      const g = c.getContext("2d"), img = g.createImageData(tam, tam), r = PX.aleatorio(semente);
      for (let i = 0; i < tam * tam; i++) {
        const v = r(), escuro = v < 0.55, a = Math.pow(Math.abs(v - 0.55) / 0.55, 1.5);
        img.data[i * 4] = escuro ? 70 : 255; img.data[i * 4 + 1] = escuro ? 52 : 250; img.data[i * 4 + 2] = escuro ? 34 : 236;
        img.data[i * 4 + 3] = Math.min(255, a * (escuro ? 210 : 150));
      }
      g.putImageData(img, 0, 0);
      g.lineCap = "round";
      for (let k = 0; k < 170; k++) {
        const x = r() * tam, y = r() * tam, ang = r() * Math.PI * 2, l = 5 + r() * 26, curva = (r() - 0.5) * 1.2;
        g.strokeStyle = r() < 0.7 ? `rgba(95,72,48,${0.06 + r() * 0.14})` : `rgba(255,252,240,${0.1 + r() * 0.2})`;
        g.lineWidth = 0.5 + r() * 1.3;
        for (const dx of [-tam, 0, tam]) for (const dy of [-tam, 0, tam]) {   // repete nas bordas: o ladrilho emenda sem costura
          g.beginPath(); g.moveTo(x + dx, y + dy);
          g.quadraticCurveTo(x + dx + Math.cos(ang + curva) * l / 2, y + dy + Math.sin(ang + curva) * l / 2, x + dx + Math.cos(ang) * l, y + dy + Math.sin(ang) * l);
          g.stroke();
        }
      }
      return (cacheTextura = c.toDataURL());
    },
    // camada de grão (tela inteira ou dentro de uma forma, com local=true)
    grao(pai, local) {
      const d = WG.el("div", "grao" + (local ? " local" : ""), pai || document.getElementById("root"));
      d.style.backgroundImage = `url(${WG.textura()})`;
      d.style.backgroundSize = `${u(560)}px ${u(560)}px`;
      return d;
    },
    // tremor do original: 10 posições, troca a cada 0,05 s (animation: grain-noise 0.5s steps(1))
    tremer(tl, d) {
      const P = [[0, 0], [-5, -5], [-10, 5], [5, -10], [-5, 15], [-10, 5], [15, 0], [0, 10], [-15, 0], [10, 5]];
      const o = { k: 0 }, aplicar = () => { const p = P[Math.floor(o.k) % 10]; d.style.transform = `translate(${p[0]}%, ${p[1]}%)`; };
      aplicar();
      tl.to(o, { k: PX.dur / 0.05, duration: PX.dur, ease: "none", onUpdate: aplicar }, 0);
    },
    // "deriva até o lugar e assenta": de um deslocamento pequeno, escala 0,8 → 1 em back.out(1.7) e 1,2 s
    chegar(tl, el, dx, dy, t, dur = 1.2) {
      tl.fromTo(el, { opacity: 0, x: dx, y: dy, scale: 0.8 }, { opacity: 1, x: 0, y: 0, scale: 1, duration: dur, ease: "back.out(1.7)" }, t);
    },
    // depois de assentar, a forma ainda respira devagar (um só movimento longo, sine.inOut)
    boiar(tl, el, dx, dy, t) {
      tl.to(el, { x: dx, y: dy, duration: Math.max(0.6, PX.dur - 0.45 - t), ease: "sine.inOut" }, t);
    },
    // saída do original: some encolhendo para 0,8 em 0,3 s (power2.in)
    sair(tl, els, t = PX.dur - 0.4) {
      tl.to(els.filter(Boolean), { opacity: 0, scale: 0.8, duration: 0.3, ease: "power2.in", stagger: 0.04 }, t);
    },
  };
  window.WG = WG;
})();
