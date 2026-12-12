// code2mp4 · Brutalist: ferramentas comuns das cenas. Curvas só power*.in, steps() e none (MOTION.md: "nada de power*.out,
// sine, back, elastic"); saída é corte seco; ritmo por cortes, estrobo e degraus, nunca por deriva suave.
(function () {
  const BR = {};
  const Q = 1 / 30;  // um quadro
  BR.Q = Q;
  BR.pronto = fn => Promise.all(['900 80px "Inter Tight"', '400 80px "Inter Tight"', '400 24px "JB Mono"', '700 24px "JB Mono"']
    .map(f => document.fonts.load(f, "ÁÉÍÓÚÃÕÇáéíóúãõç0123456789")))
    .catch(() => {}).then(() => document.fonts.ready).then(() => { PX.cores(); fn(); });

  // largura (em em) de um texto na grotesca; artigos e preposições vão no peso 400 (pesos misturados no mesmo título)
  BR.leve = w => /^(O|A|OS|AS|DO|DA|DOS|DAS|DE|E|EM|NO|NA|NOS|NAS|UM|UMA|À|AO|AOS|É|SE|POR|COM|PARA)$/i.test(w);
  BR.medir = (txt, peso = 900) => {
    const c = BR._c || (BR._c = document.createElement("canvas").getContext("2d"));
    c.font = `${peso} 100px "Inter Tight"`;
    return c.measureText(txt).width / 100 - 0.035 * txt.length;
  };
  const largLinha = l => l.reduce((s, w, i) => s + BR.medir(w.toUpperCase(), BR.leve(w) ? 400 : 900) + (i ? 0.24 : 0), 0);
  // quebra o título no conjunto de linhas que deixa a letra MAIOR dentro de maxW × maxH (testa todas as quebras contíguas)
  BR.quebrar = (txt, maxW, maxH, maxLinhas = 4, lh = 0.9) => {
    const ws = String(txt).trim().split(/\s+/).filter(Boolean), n = ws.length;
    let melhor = { linhas: [ws], tam: Math.min(maxW / Math.max(0.1, largLinha(ws)), maxH / lh) };
    const rec = (i, ls) => {
      if (i === n) {
        const tam = Math.min(maxW / Math.max(...ls.map(largLinha)), maxH / (ls.length * lh));
        if (tam > melhor.tam) melhor = { linhas: ls, tam };
        return;
      }
      if (ls.length >= maxLinhas) return;
      for (let j = i + 1; j <= n; j++) rec(j, [...ls, ws.slice(i, j)]);
    };
    if (n <= 14) rec(0, []);
    return melhor;
  };
  // monta as linhas em el (spans por palavra, peso leve nos artigos) e devolve os elementos das linhas
  BR.montarLinhas = (el, linhas) => {
    el.innerHTML = "";
    return linhas.map(l => {
      const d = document.createElement("div");
      d.className = "linha";
      l.forEach((w, i) => {
        const s = document.createElement("span");
        s.className = "w" + (BR.leve(w) ? " leve" : "");
        s.textContent = (i ? " " : "") + w;
        d.appendChild(s);
      });
      el.appendChild(d);
      return d;
    });
  };

  // estrobo: preto, branco, some (um quadro cada)
  BR.estrobo = (tl, t, el = document.getElementById("estrobo")) => {
    tl.set(el, { autoAlpha: 1, backgroundColor: "#000" }, t).set(el, { backgroundColor: "#fff" }, t + Q).set(el, { autoAlpha: 0 }, t + 2 * Q);
  };
  // pulso de inversão do palco inteiro (dois quadros em negativo)
  BR.inverter = (tl, t, alvo = "#palco") => { tl.set(alvo, { filter: "grayscale(1) invert(1) contrast(4)" }, t).set(alvo, { filter: "none" }, t + 2 * Q); };
  // máquina de escrever: recorte que anda em degraus, um por letra (steps)
  BR.digitar = (tl, el, t, porLetra = 0.026) => {
    const n = Math.max(1, el.textContent.length);
    tl.fromTo(el, { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 -2%)", duration: n * porLetra, ease: `steps(${n})` }, t);
    return t + n * porLetra;
  };
  // letreiro de terminal: texto repetido que anda aos trancos a cena toda
  BR.letreiro = (tl, el, texto, vertical = false) => {
    const b = document.createElement("b");
    b.dataset.txt = (String(texto).toUpperCase() + "  ■  ").repeat(16);
    el.appendChild(b);
    if (vertical) {
      gsap.set(b, { rotation: 90, transformOrigin: "0 0" });
      tl.fromTo(b, { y: 0 }, { y: -PX.u(1100), duration: PX.dur, ease: `steps(${Math.round(PX.dur * 7)})` }, 0);
    } else tl.fromTo(b, { x: 0 }, { x: -PX.u(1100), duration: PX.dur, ease: `steps(${Math.round(PX.dur * 7)})` }, 0);
  };
  // relógio de quadros que avança quadro a quadro (segundos:quadros)
  BR.timecode = (tl, el, prefixo = "■ REC ") => {
    const o = { t: 0 };
    const pinta = () => { const f = Math.floor(o.t * 30 + 1e-6); el.textContent = prefixo + String(Math.floor(f / 30)).padStart(2, "0") + ":" + String(f % 30).padStart(2, "0"); };
    pinta();
    tl.to(o, { t: PX.dur, duration: PX.dur, ease: "none", onUpdate: pinta }, 0);
  };
  // cursor em bloco que pisca em degraus duros
  BR.cursor = (tl, el, t) => {
    tl.set(el, { visibility: "visible" }, t);
    for (let k = t + 0.27; k < PX.dur - 0.2; k += 0.53) tl.set(el, { visibility: "hidden" }, k).set(el, { visibility: "visible" }, k + 0.27);
  };
  // pancada: escala 1.3→1, opacidade 0→1, power3.in (entra acelerando e para seco, sem assentar)
  BR.pancada = (tl, alvos, t, extra = {}) =>
    tl.fromTo(alvos, { scale: 1.3, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.3, ease: "power3.in", stagger: 0.08, ...extra }, t);
  // glitch do título (uma vez, no herói): rotação [-3, 5, -2, 0] e opacidade [0, 1, 0, 1] em 3 degraus de 0,1 s
  BR.glitch = (tl, el, t) => { [[-3, 0], [5, 1], [-2, 0], [0, 1]].forEach(([r, o], i) => tl.set(el, { rotation: r, autoAlpha: o }, t + i * 0.1)); };
  // desregistro de impressão: chapa vermelha deslocada (sobreimpressão multiply) que volta ao registro aos trancos
  BR.registro = (tl, el, t) => {
    const c = el.cloneNode(true);
    c.removeAttribute("id");
    c.querySelectorAll("[id]").forEach(x => x.removeAttribute("id"));
    c.classList.add("chapa");
    c.style.width = el.offsetWidth + "px";
    c.style.height = el.offsetHeight + "px";
    el.appendChild(c);
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    const d = PX.u(16);
    tl.set(c, { visibility: "visible", x: d, y: -d * 0.6 }, t)
      .set(c, { x: -d * 0.55, y: d * 0.3 }, t + 2 * Q)
      .set(c, { x: d * 0.25, y: 0 }, t + 4 * Q)
      .set(c, { visibility: "hidden" }, t + 6 * Q);
  };
  // corte seco final: tudo some no mesmo quadro; a timeline termina exatamente em PX.dur
  BR.fim = (tl, alvo = "#palco") => {
    tl.set(alvo, { autoAlpha: 0 }, PX.dur - 0.1);
    tl.to({}, { duration: Math.max(0, PX.dur - tl.duration()) });
    PX.registrar(tl);
  };
  window.BR = BR;
})();
