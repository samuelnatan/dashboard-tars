// code2mp4 · Editorial: ritmo de leitura. Curvas do MOTION.md: manchete y 50→0 + opacidade 0,7 s power2.out (linha a linha),
// apoio y 30→0 0,5 s; corpo só opacidade, linha a linha a cada 0,15 s; fios scaleX 0→1 0,5 s power2.out; acento expo.out;
// câmera em empurrão lento (≤ 5%, power3.inOut); saída em fusão com desfoque (blur 0→12 + opacidade, sine.inOut).
(function () {
  const ED = {};
  ED.pronto = fn => Promise.all(['700 80px "Playfair"', '400 80px "Playfair"', 'italic 400 80px "Playfair"', '400 30px "Source Serif"', 'italic 400 30px "Source Serif"', '400 20px "JB Mono"']
    .map(f => document.fonts.load(f, "ÁÉÍÓÚÃÕÇáéíóúãõç0123456789")))
    .catch(() => {}).then(() => document.fonts.ready).then(() => { PX.cores(); fn(); });
  // cabeçalho corrido (fio duplo + rubrica à esquerda + fólio à direita), aberto da esquerda para a direita
  ED.cabeca = (tl, rubrica, folio) => {
    if (PX.alpha) return;
    const c = document.createElement("div");
    c.className = "cabeca meta";
    c.innerHTML = "<span></span><span></span>";
    c.children[0].textContent = rubrica; c.children[1].textContent = folio;
    document.getElementById("pagina").appendChild(c);
    tl.fromTo(c, { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 0.9, ease: "power2.out" }, 0);
  };
  // quebra em linhas mascaradas (SplitText) para a manchete subir linha a linha
  ED.linhas = el => new SplitText(el, { type: "lines", mask: "lines", linesClass: "lin" }).lines;
  ED.manchete = (tl, linhas, t, y = 50, dur = 0.7, stagger = 0.12) =>
    tl.fromTo(linhas, { y: PX.u(y), opacity: 0 }, { y: 0, opacity: 1, duration: dur, ease: "power2.out", stagger }, t);
  ED.apoio = (tl, el, t) => tl.fromTo(el, { y: PX.u(30), opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ease: "power2.out" }, t);
  ED.corpo = (tl, linhas, t) => tl.fromTo(linhas, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: "power1.out", stagger: 0.15 }, t);
  ED.fio = (tl, el, t, dur = 0.5, ease = "power2.out") => tl.fromTo(el, { scaleX: 0 }, { scaleX: 1, duration: dur, ease }, t);
  ED.vfio = (tl, el, t, dur = 0.6) => tl.fromTo(el, { scaleY: 0 }, { scaleY: 1, duration: dur, ease: "power2.out" }, t);
  // empurrão de câmera lento na página inteira (nunca escala no texto isolado)
  ED.camera = (tl, alvo = "#pagina", ate = 1.045) => tl.fromTo(alvo, { scale: 1 }, { scale: ate, duration: PX.dur, ease: "power3.inOut" }, 0);
  ED.fim = (tl, alvo = "#pagina") => {
    tl.to(alvo, { filter: `blur(${PX.u(12)}px)`, opacity: 0, duration: 0.45, ease: "sine.inOut" }, PX.dur - 0.45);
    tl.to({}, { duration: Math.max(0, PX.dur - tl.duration()) });
    PX.registrar(tl);
  };
  window.ED = ED;
})();
