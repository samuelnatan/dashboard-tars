// Ajudante do pacote Quente e suave: luzes desfocadas que respiram (escala 1→1,04), varredura de luz quente na
// entrada, transição de seção por desfoque + escala (6 px, 0,98→1), subidas com back.out(1.2) e estalos com
// elastic.out(1, 0.4). Nunca deslocamento lateral brusco; no máximo dois elementos entrando juntos.
(function () {
  const Q = {};
  Q.cor = n => getComputedStyle(document.documentElement).getPropertyValue("--" + n).trim();
  Q.pronto = () => Promise.all(["500 40px QS", "600 40px QS", "700 40px QS", "400 20px Inter", "500 20px Inter"].map(f => document.fonts.load(f))).then(() => document.fonts.ready);
  const raiz = () => document.getElementById("root");
  // luzes de fundo: três bolas desfocadas (terracota, sálvia, creme) em posições com semente
  Q.fundo = (tl, semente = 5) => {
    if (PX.alpha) return;
    const r = PX.aleatorio(semente), cores = [[Q.cor("acento"), 0.22], [Q.cor("extra1"), 0.2], ["#F3D9BE", 0.6]];
    cores.forEach(([c, a], i) => {
      const b = document.createElement("div"), d = PX.u(420 + r() * 260);
      b.className = "bola";
      Object.assign(b.style, { width: d + "px", height: d + "px", left: PX.W * [0.02, 0.62, 0.3][i] + r() * PX.W * 0.12 - d / 4 + "px",
        top: PX.H * [0.05, 0.45, 0.62][i] + r() * PX.H * 0.1 - d / 4 + "px", background: c, opacity: a });
      raiz().prepend(b);
      tl.fromTo(b, { scale: 1 }, { scale: 1.04 + 0.03 * i, y: PX.u(i % 2 ? 24 : -24), duration: PX.dur, ease: "sine.inOut" }, 0);
    });
  };
  // varredura de luz quente (transição padrão do sistema: 0,5 s power2.out)
  Q.varrer = (tl, pos = 0) => {
    if (PX.alpha) return;
    const v = document.createElement("div");
    v.className = "varre";
    raiz().appendChild(v);
    tl.fromTo(v, { left: "-50%" }, { left: "110%", duration: 0.9, ease: "power2.out" }, pos);
  };
  // seção que chega: desfoque 6→0, escala 0,98→1, opacidade (0,6 s sine.inOut)
  Q.chegar = (tl, alvo, pos = 0) => tl.fromTo(alvo, { filter: "blur(6px)", scale: 0.98, opacity: 0 }, { filter: "blur(0px)", scale: 1, opacity: 1, duration: 0.6, ease: "sine.inOut" }, pos);
  // seção que sai: desfoque 0→6, escala 1→1,02 (nos últimos 0,4 s)
  Q.sair = (tl, alvo, pos = PX.dur - 0.42) => tl.to(alvo, { filter: "blur(6px)", scale: 1.02, opacity: 0, duration: 0.4, ease: "power2.in" }, pos);
  Q.subir = (tl, els, pos, stagger = 0.12, dy = 30, dur = 0.6) => tl.fromTo(els, { y: PX.u(dy), opacity: 0 }, { y: 0, opacity: 1, duration: dur, stagger, ease: "back.out(1.2)" }, pos);
  Q.cartoes = (tl, els, pos, stagger = 0.12) => tl.fromTo(els, { y: PX.u(40), opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, stagger, ease: "power2.out" }, pos);
  Q.estalo = (tl, els, pos, stagger = 0.1) => tl.fromTo(els, { scale: 0 }, { scale: 1, duration: 0.9, stagger, ease: "elastic.out(1, 0.4)" }, pos);
  // ênfase: escala 1→1,05→1 (back.out 1.4)
  Q.enfase = (tl, el, pos) => tl.to(el, { keyframes: [{ scale: 1.05, duration: 0.15, ease: "power1.out" }, { scale: 1, duration: 0.3, ease: "back.out(1.4)" }] }, pos);
  Q.palavras = (el, texto) => { el.innerHTML = String(texto).trim().split(/\s+/).map(w => `<span style="display:inline-block">${w.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</span>`).join(" "); return el.children; };
  window.Q = Q;
})();
