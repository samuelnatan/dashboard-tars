// Ajudante do pacote Orbital: céu em camadas (paralaxe 0,3x), sistemas de órbitas elípticas inclinadas com corpos
// que passam "atrás" do foco, relógio de missão (T+), entrada por zoom gravitacional e saída de partida rápida.
// Tudo andando pela timeline GSAP pausada (o motor posiciona quadro a quadro); aleatório só com semente (PX.aleatorio).
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const O = {};
  O.cor = n => getComputedStyle(document.documentElement).getPropertyValue("--" + n).trim();
  // fontes do pacote carregadas antes de medir texto ou montar a timeline
  O.pronto = () => Promise.all(["700 40px BSC", "500 40px BSC", "300 40px Barlow", "400 40px Barlow"].map(f => document.fonts.load(f)))
    .then(() => document.fonts.ready);
  O.el = (tag, at = {}, pai) => {
    const e = document.createElementNS(NS, tag);
    for (const k in at) e.setAttribute(k, at[k]);
    if (pai) pai.appendChild(e);
    return e;
  };
  // SVG do tamanho da tela, coordenadas em pixels
  O.svg = (pai = document.getElementById("mundo")) => {
    const s = O.el("svg", { class: "orb", width: PX.W, height: PX.H, viewBox: `0 0 ${PX.W} ${PX.H}` });
    pai.appendChild(s);
    return s;
  };
  // três camadas de estrelas; a de trás anda 0,3x da da frente (paralaxe do guia)
  O.ceu = (semente = 11) => {
    const esp = document.getElementById("espaco");
    if (!esp || PX.alpha) return [];
    const rnd = PX.aleatorio(semente), cor = O.cor("texto"), area = (PX.W * PX.H) / (1920 * 1080), k = Math.max(0.8, PX.u(1));
    return [[340, 0.55, 0.32], [130, 0.9, 0.55], [38, 1.4, 0.85]].map(([n, r, a]) => {
      const c = document.createElement("canvas");
      c.className = "camada"; c.width = Math.round(PX.W * 1.3); c.height = Math.round(PX.H * 1.3);
      const g = c.getContext("2d");
      g.fillStyle = cor;
      for (let i = 0; i < n * area; i++) {
        g.globalAlpha = a * (0.25 + 0.75 * rnd());
        g.beginPath(); g.arc(rnd() * c.width, rnd() * c.height, r * k * (0.5 + rnd()), 0, 6.2832); g.fill();
      }
      esp.appendChild(c);
      return c;
    });
  };
  O.derivaCeu = (tl, camadas, dx = -60, dy = -18) => camadas.forEach((c, i) =>
    tl.to(c, { x: PX.u(dx) * [0.3, 0.6, 1][i], y: PX.u(dy) * [0.3, 0.6, 1][i], duration: PX.dur, ease: "sine.inOut" }, 0));

  // posição num anel elíptico inclinado: a = ângulo (rad); "frente" quando sen(a) > 0 (metade de baixo, mais perto)
  O.ponto = (o, a) => {
    const x = o.rx * Math.cos(a), y = o.ry * Math.sin(a), T = o.inc * Math.PI / 180;
    return { x: o.cx + x * Math.cos(T) - y * Math.sin(T), y: o.cy + x * Math.sin(T) + y * Math.cos(T), frente: Math.sin(a) };
  };
  // sistema: anéis + corpos com rastro; atualizar(t) desenha tudo no instante t (chamado pela timeline)
  O.sistema = (svg, cfg) => {
    const g = O.el("g", {}, svg), orbitas = [], corpos = [];
    const { cx, cy, inc = -12 } = cfg;
    if (cfg.planeta) {
      const id = "pl" + Math.round(cx) + "_" + Math.round(cy);
      const def = O.el("defs", {}, g), rg = O.el("radialGradient", { id, cx: "32%", cy: "28%", r: "75%" }, def);
      O.el("stop", { offset: "0%", "stop-color": O.cor("fundo2"), "stop-opacity": 1 }, rg);
      O.el("stop", { offset: "100%", "stop-color": O.cor("fundo1"), "stop-opacity": 1 }, rg);
      const lg = O.el("linearGradient", { id: id + "b", x1: "0", y1: "0", x2: "1", y2: "1" }, def);
      O.el("stop", { offset: "0%", "stop-color": O.cor("texto"), "stop-opacity": 0.45 }, lg);
      O.el("stop", { offset: "55%", "stop-color": O.cor("texto"), "stop-opacity": 0 }, lg);
      cfg._planeta = O.el("circle", { cx, cy, r: cfg.planeta, fill: `url(#${id})`, stroke: `url(#${id}b)`, "stroke-width": Math.max(1, PX.u(1.5)) }, g);
    }
    cfg.aneis.forEach((r, i) => {
      const o = { cx, cy, rx: r, ry: r * (cfg.achat || 0.3), inc };
      o.el = O.el("ellipse", { class: "orbita" + (i % 2 ? " fina" : ""), cx, cy, rx: o.rx, ry: o.ry, transform: `rotate(${inc} ${cx} ${cy})`,
        "stroke-width": Math.max(1, PX.u(1.2)) }, g);
      orbitas.push(o);
    });
    (cfg.corpos || []).forEach(c => {
      const o = orbitas[c.orb], cor = c.sop ? O.cor("acento") : O.cor("texto");
      const rastro = [];
      for (let k = 0; k < 7; k++) rastro.push(O.el("path", { fill: "none", stroke: cor, "stroke-linecap": "round", "stroke-width": PX.u(c.r || 4) * 0.7 }, g));
      corpos.push({ ...c, o, rastro, el: O.el("circle", { r: PX.u(c.r || 4), fill: cor }, g) });
    });
    const sis = { g, orbitas, corpos, cfg };
    sis.atualizar = t => {
      for (const c of corpos) {
        const a = c.a0 + c.vel * t, p = O.ponto(c.o, a), prof = 0.62 + 0.38 * (p.frente + 1) / 2;
        let vis = 1;
        if (cfg.planeta && p.frente < 0 && Math.hypot(p.x - cx, p.y - cy) < cfg.planeta) vis = 0;  // atrás do planeta
        c.el.setAttribute("cx", p.x); c.el.setAttribute("cy", p.y);
        c.el.setAttribute("r", PX.u(c.r || 4) * prof);
        c.el.setAttribute("opacity", vis * (0.35 + 0.65 * prof) * (c.alfa ?? 1));
        // rastro: arco da própria órbita atrás do corpo, em 7 trechos que somem
        c.rastro.forEach((seg, k) => {
          const a1 = a - Math.sign(c.vel) * (k * 0.07), a2 = a - Math.sign(c.vel) * ((k + 1) * 0.07);
          const p1 = O.ponto(c.o, a1), p2 = O.ponto(c.o, a2), pm = O.ponto(c.o, (a1 + a2) / 2);
          seg.setAttribute("d", `M${p1.x},${p1.y} Q${2 * pm.x - (p1.x + p2.x) / 2},${2 * pm.y - (p1.y + p2.y) / 2} ${p2.x},${p2.y}`);
          seg.setAttribute("opacity", vis * 0.5 * (1 - k / 7) * (c.alfa ?? 1));
        });
      }
    };
    sis.atualizar(0);
    return sis;
  };
  // um proxy de tempo dentro da timeline move os sistemas: determinístico em qualquer quadro
  O.mover = (tl, sistemas) => {
    const p = { t: 0 };
    tl.to(p, { t: PX.dur, duration: PX.dur, ease: "none", onUpdate: () => sistemas.forEach(s => s.atualizar(p.t)) }, 0);
  };
  // relógio de missão T+ 00:00:00.00
  O.relogio = (tl, el) => {
    const p = { t: 0 }, f = n => String(Math.floor(n)).padStart(2, "0");
    const escrever = () => { el.innerHTML = `T+ <b>00:00:${f(p.t)}.${f((p.t % 1) * 100)}</b>`; };
    escrever();
    tl.to(p, { t: PX.dur, duration: PX.dur, ease: "none", onUpdate: escrever }, 0);
  };
  // entrada: zoom gravitacional (o espaço vem de 1,4 para 1,0 enquanto acende do preto)
  O.entrada = (tl, alvo, pos = 0, dur = 1.0) => tl.fromTo(alvo, { scale: 1.4, opacity: 0, transformOrigin: "50% 50%" },
    { scale: 1, opacity: 1, duration: dur, ease: "power3.inOut" }, pos);
  // saída: partida rápida (power3.in), atravessando a câmera
  O.saida = (tl, alvo, pos = PX.dur - 0.4) => tl.to(alvo, { scale: 1.15, opacity: 0, duration: 0.38, ease: "power3.in", transformOrigin: "50% 50%" }, pos);
  // título aeroespacial: espaçamento entre letras fecha até 0,06em (power4.out) enquanto a letra acende até 0,9
  O.espacoInicial = (el, larguraMax) => {
    const rg = document.createRange(); rg.selectNodeContents(el);
    const w = rg.getBoundingClientRect().width, fs = parseFloat(getComputedStyle(el).fontSize);
    const maior = Math.max(1, ...el.innerText.split("\n").map(l => l.length));  // a linha mais longa manda
    return Math.max(0.06, Math.min(0.42, 0.06 + (larguraMax - w) / maior / fs));
  };
  // depois de caber(): fixa as quebras de linha (<br>) para o espaçamento animado não refazer a quebra no meio
  O.travarLinhas = el => {
    const palavras = el.textContent.trim().split(/\s+/);
    el.innerHTML = palavras.map(p => `<span>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</span>`).join(" ");
    const linhas = [];
    let topo = null;
    [...el.children].forEach(s => {
      const y = Math.round(s.getBoundingClientRect().top);
      if (topo === null || Math.abs(y - topo) > 4) { linhas.push([]); topo = y; }
      linhas[linhas.length - 1].push(s.textContent);
    });
    el.innerHTML = "";
    linhas.forEach((l, i) => { if (i) el.appendChild(document.createElement("br")); el.appendChild(document.createTextNode(l.join(" "))); });
    el.style.whiteSpace = "nowrap";
    return linhas.length;
  };
  O.revelarTitulo = (tl, el, pos, larguraMax) => {
    const ini = O.espacoInicial(el, larguraMax);
    tl.fromTo(el, { letterSpacing: ini + "em", opacity: 0, y: PX.u(30) }, { letterSpacing: "0.06em", opacity: 0.9, y: 0, duration: 1.3, ease: "power4.out" }, pos);
  };
  // linhas de telemetria: opacity 0→1, x -10→0, 0,15 s entre linhas (power2.out)
  O.telemetria = (tl, els, pos) => tl.fromTo(els, { opacity: 0, x: -PX.u(10) }, { opacity: 1, x: 0, duration: 0.4, stagger: 0.15, ease: "power2.out" }, pos);
  window.O = O;
})();
