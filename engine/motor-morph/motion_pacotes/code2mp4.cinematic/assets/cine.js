// code2mp4 · Cinematic: atmosfera e revelações por luz. Curvas do MOTION.md: herói power4.out (escala 1.05→1, nunca y),
// apoio power3.out, ênfase expo.out, câmera power3.inOut, saída power3.in e fade para o preto power2.in.
(function () {
  const CN = {};
  CN.pronto = fn => Promise.all(['600 80px "Cormorant"', '400 80px "Cormorant"', 'italic 400 80px "Cormorant"', '300 30px "Inter C"', '400 20px "JB Mono"']
    .map(f => document.fonts.load(f, "ÁÉÍÓÚÃÕÇáéíóúãõç0123456789")))
    .catch(() => {}).then(() => document.fonts.ready).then(() => { PX.cores(); fn(); });
  const raiz = () => document.getElementById("root");
  const div = (cls, pai = raiz()) => { const d = document.createElement("div"); d.className = cls; pai.appendChild(d); return d; };

  // grão de filme: 4 quadros de ruído com semente, trocados a 24 por segundo (degraus)
  CN.grao = tl => {
    const g = div("grao"), r = PX.aleatorio(91), tiles = [];
    for (let k = 0; k < 4; k++) {
      const c = document.createElement("canvas"); c.width = c.height = 220;
      const x = c.getContext("2d"), im = x.createImageData(220, 220);
      for (let i = 0; i < im.data.length; i += 4) { const v = 120 + r() * 135; im.data[i] = v; im.data[i + 1] = v * .97; im.data[i + 2] = v * .9; im.data[i + 3] = r() < .5 ? r() * 34 : 0; }
      x.putImageData(im, 0, 0); tiles.push(`url(${c.toDataURL()})`);
    }
    const o = { f: 0 }, pinta = () => { const f = Math.floor(o.f); g.style.backgroundImage = tiles[f % 4]; g.style.backgroundPosition = `${(f * 37) % 220}px ${(f * 91) % 220}px`; };
    pinta();
    tl.to(o, { f: PX.dur * 24, duration: PX.dur, ease: "none", onUpdate: pinta }, 0);
  };
  // poeira no facho de luz: partículas com semente, subindo devagar e cintilando
  CN.poeira = (tl, n = 46, semente = 5) => {
    const box = div("poeira"), r = PX.aleatorio(semente);
    box.style.cssText = "position:absolute;inset:0;pointer-events:none";
    for (let i = 0; i < n; i++) {
      const p = div("po", box), s = PX.u(1.5 + r() * 3.5), perto = r() < .18;
      Object.assign(p.style, { width: s * (perto ? 2.4 : 1) + "px", height: s * (perto ? 2.4 : 1) + "px", left: r() * 100 + "%", top: r() * 100 + "%",
        filter: `blur(${perto ? PX.u(3) : r() * PX.u(1.2)}px)` });
      const a = .12 + r() * .45;
      tl.fromTo(p, { opacity: 0 }, { opacity: a, duration: 0.8 + r(), ease: "power2.inOut" }, r() * 0.6);
      tl.to(p, { y: -PX.u(40 + r() * 110), x: PX.u((r() - .5) * 60), duration: PX.dur, ease: "none" }, 0);
      const t0 = 1 + r() * 1.5, d = .5 + r() * .6, rep = Math.floor((PX.dur - 0.6 - t0) / d) - 1;  // cintila sem passar do fim da cena
      if (rep >= 1) tl.to(p, { opacity: a * .25, duration: d, ease: "sine.inOut", yoyo: true, repeat: rep }, t0);
    }
  };
  // vinheta + halo de luz que respira + câmera em deriva (escala 1→1.03, power3.inOut)
  CN.atmosfera = (tl, { halo = true, poeira = true, tarja = true } = {}) => {
    const r = raiz(), cam = document.getElementById("cam");
    if (!PX.alpha) r.insertBefore(Object.assign(document.createElement("div"), { className: "vinheta" }), r.firstChild);
    if (halo) {
      const h = document.createElement("div"); h.className = "halo"; h.id = "halo"; r.insertBefore(h, cam);
      tl.fromTo(h, { opacity: 0, scale: .8 }, { opacity: 1, scale: 1, duration: 1.6, ease: "power3.out" }, 0);
      tl.to(h, { scale: 1.14, x: PX.u(40), duration: PX.dur - 1.6, ease: "power3.inOut" }, 1.6);
    }
    if (cam) tl.fromTo(cam, { scale: 1 }, { scale: 1.035, duration: PX.dur, ease: "power3.inOut" }, 0);
    if (!PX.alpha) {
      if (poeira) CN.poeira(tl);
      CN.grao(tl);
      if (tarja) CN.tarja(tl);
      CN.preto = div("preto");
    }
  };
  // tarja de cinema 2.39:1 que abre como uma pálpebra (no 9:16, tarjas finas)
  CN.tarja = tl => {
    const alt = PX.vertical ? PX.H * 0.055 : (PX.H - PX.W / 2.39) / 2;
    const a = div("tarja"), b = div("tarja");
    a.style.top = 0; b.style.bottom = 0; a.style.height = b.style.height = PX.H * 0.5 + 1 + "px";
    tl.fromTo([a, b], { height: PX.H * 0.5 + 1 }, { height: alt, duration: 0.8, ease: "power3.inOut" }, 0);
    CN.alturaTarja = alt;
  };
  // flare anamórfico: risco horizontal com véu e ponto quente que atravessa a tela (power2.inOut)
  CN.flare = (tl, t, y, { cor = "rgba(212,168,83,.95)", dur = 1.1, de = -0.55, ate = 0.55, forca = 1 } = {}) => {
    const f = div("flare", document.getElementById("cam") || raiz());
    f.style.top = y + "px"; f.style.setProperty("--c1", cor);
    f.innerHTML = '<i class="veu"></i><i class="nucleo"></i><i class="ponto"></i>';
    gsap.set(f, { opacity: 0 });
    tl.fromTo(f, { xPercent: de * 100 / 1.8 }, { xPercent: ate * 100 / 1.8, duration: dur, ease: "power2.inOut" }, t);
    tl.to(f, { opacity: forca, duration: dur * 0.3, ease: "power2.out" }, t).to(f, { opacity: 0, duration: dur * 0.4, ease: "power2.in" }, t + dur * 0.6);
    return f;
  };
  // herói: escala 1.05→1 + foco (desfoque→nítido) + opacidade, power4.out (lente, não deslize)
  CN.foco = (tl, el, t, dur = 1.2, de = 1.05) =>
    tl.fromTo(el, { scale: de, opacity: 0, filter: `blur(${PX.u(14)}px)` }, { scale: 1, opacity: 1, filter: "blur(0px)", duration: dur, ease: "power4.out" }, t);
  // revelação por luz: máscara de borda macia que varre o texto da esquerda para a direita
  CN.revelar = (tl, el, t, dur = 1.3, ease = "power3.inOut") => {
    const o = { p: 100 }, pinta = () => { el.style.webkitMaskPosition = el.style.maskPosition = `${o.p}% 0`; };
    el.style.webkitMaskImage = el.style.maskImage = "linear-gradient(90deg, #000 0%, #000 42%, transparent 58%, transparent 100%)";
    el.style.webkitMaskSize = el.style.maskSize = "260% 100%";
    el.style.webkitMaskRepeat = el.style.maskRepeat = "no-repeat";
    pinta();
    tl.to(o, { p: 0, duration: dur, ease, onUpdate: pinta }, t);
  };
  // brilho especular que passa uma vez pela letra
  CN.brilho = (tl, el, t, dur = 1.4) => {
    const s = el.cloneNode(true); s.removeAttribute("id"); s.classList.add("sheen");
    Object.assign(s.style, { left: "0", top: "0", right: "auto", margin: "0", width: el.clientWidth + "px", letterSpacing: "inherit", fontSize: "inherit", webkitMaskImage: "none", maskImage: "none", filter: "none", transform: "none" });
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    el.appendChild(s);
    tl.fromTo(s, { backgroundPosition: "100% 0" }, { backgroundPosition: "0% 0", duration: dur, ease: "power2.inOut" }, t);
  };
  // letras se afastando devagar durante a espera (abertura de filme); mede no tamanho final antes
  CN.respirar = (tl, el, de, ate, t) => tl.fromTo(el, { letterSpacing: de + "em" }, { letterSpacing: ate + "em", duration: PX.dur - t, ease: "power1.out" }, t);
  // fim: fade para o preto (tela inteira) ou saída digna power3.in (sobre a filmagem); timeline termina em PX.dur
  CN.fim = (tl, alvo = "#cam") => {
    if (!PX.alpha && CN.preto) tl.to(CN.preto, { opacity: 1, duration: 0.5, ease: "power2.in" }, PX.dur - 0.5);
    else tl.to(alvo, { opacity: 0, duration: 0.4, ease: "power3.in" }, PX.dur - 0.4);
    tl.to({}, { duration: Math.max(0, PX.dur - tl.duration()) });
    PX.registrar(tl);
  };
  window.CN = CN;
})();
