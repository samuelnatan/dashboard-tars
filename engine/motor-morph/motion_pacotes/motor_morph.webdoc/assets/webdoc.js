// Ajudante do pacote Documentário Noir. Tudo na timeline do GSAP (determinístico): nada de relógio próprio.
(function () {
  const WD = {
    // chão carvão + grade + grão + vinheta + cintilação (só nas cenas que cobrem a tela)
    fundo(papel = false) {
      const raiz = document.getElementById("root");
      if (!PX.alpha) {
        raiz.insertAdjacentHTML("afterbegin", papel ? '<div class="papel"></div>' : '<div class="chao"></div><div class="grade"></div>');
        raiz.insertAdjacentHTML("beforeend", '<div class="grao"></div><div class="vinheta"></div><div class="filme"></div>');
      }
    },
    // cintilação de projetor e grão andando, por saltos de 1/12 s com semente
    cintilar(tl) {
      if (PX.alpha) return;
      const r = PX.aleatorio(11), f = document.querySelector(".filme"), g = document.querySelector(".grao");
      for (let t = 0; t < PX.dur; t += 1 / 12) {
        tl.set(f, { opacity: 0.02 + r() * 0.05 }, t);
        tl.set(g, { x: (r() - 0.5) * PX.u(80), y: (r() - 0.5) * PX.u(80) }, t);
      }
    },
    // datilografa o texto letra a letra com cursor; depois o cursor pisca até o fim
    datilografar(tl, el, texto, ini, lps = 24, piscar = true) {
      el.innerHTML = '<span class="txt"></span><span class="cursor"></span>';
      const txt = el.firstChild, cur = el.lastChild, o = { k: 0 }, dur = Math.max(0.2, texto.length / lps);
      tl.set(cur, { opacity: 0 }, 0).set(cur, { opacity: 1 }, ini);
      tl.to(o, { k: texto.length, duration: dur, ease: "none",
        onUpdate: () => { txt.textContent = texto.slice(0, Math.round(o.k)); } }, ini);
      for (let t = ini + dur + 0.25, on = false; t < PX.dur - 0.1; t += 0.5, on = !on)
        tl.set(cur, { opacity: piscar && on ? 1 : 0 }, t);
      return ini + dur;
    },
    esc(s) { return s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); },
    // traço desenhado (círculo à mão, sublinhado, seta): anima o stroke-dashoffset
    tracar(tl, caminho, ini, dur = 0.7) {
      const L = caminho.getTotalLength();
      caminho.style.strokeDasharray = L; caminho.style.strokeDashoffset = L;
      tl.to(caminho, { strokeDashoffset: 0, duration: dur, ease: "power2.inOut" }, ini);
    },
    // círculo de caneta irregular em volta de um retângulo (svg em coordenadas da página)
    circulo(svg, r, folga = 0.18) {
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2, rx = r.width / 2 * (1 + folga), ry = r.height / 2 * (1 + folga * 2);
      let d = "";
      for (let i = 0; i <= 64; i++) {
        const a = -2.2 + i / 64 * Math.PI * 2.12, w = 1 + 0.035 * Math.sin(i * 0.9);
        d += (i ? "L" : "M") + (cx + Math.cos(a) * rx * w).toFixed(1) + " " + (cy + Math.sin(a) * ry * w).toFixed(1);
      }
      const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
      p.setAttribute("d", d); p.setAttribute("stroke-width", PX.u(7)); svg.appendChild(p);
      return p;
    },
    // linha de scanner varrendo de cima a baixo
    varrer(tl, ini, dur = 1.1) {
      const s = document.createElement("div"); s.className = "scan"; document.getElementById("root").appendChild(s);
      tl.fromTo(s, { top: "0%", opacity: 0.9 }, { top: "100%", duration: dur, ease: "none" }, ini);
      tl.to(s, { opacity: 0, duration: 0.15 }, ini + dur - 0.15);
    },
  };
  window.WD = WD;
})();
