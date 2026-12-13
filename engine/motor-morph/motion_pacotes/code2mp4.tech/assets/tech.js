// Ajudante do pacote Tecnológico: dissolução em grade 4×3, decodificação de texto (scramble com semente: o mesmo
// quadro sempre mostra os mesmos caracteres), digitação com cursor de bloco que pisca em degraus, glitch cromático
// usado uma vez (steps(4)), revelação de linhas por clip-path. Relógio: timeline GSAP pausada.
(function () {
  const T = {};
  T.cor = n => getComputedStyle(document.documentElement).getPropertyValue("--" + n).trim();
  T.pronto = () => Promise.all(["700 40px JBM", "500 40px JBM", "400 40px JBM", "400 20px Inter"].map(f => document.fonts.load(f))).then(() => document.fonts.ready);
  const raiz = () => document.getElementById("root");
  // fundo: grade de pontos que desliza devagar + varredura; ladrilhos da transição por cima
  T.base = () => {
    if (PX.alpha) return;
    const g = document.createElement("div"); g.id = "grade"; raiz().prepend(g);
    const s = document.createElement("div"); s.id = "scan"; raiz().appendChild(s);
    const l = document.createElement("div"); l.id = "ladrilhos";
    for (let i = 0; i < 12; i++) l.appendChild(document.createElement("i"));
    raiz().appendChild(l);
  };
  const ordem = (n, semente) => { const r = PX.aleatorio(semente), a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // entrada: ladrilhos somem em ordem embaralhada (0,25 s, power2.inOut); saída: voltam nos últimos 0,3 s
  T.dissolver = (tl, pos = 0, semente = 3) => {
    const ls = [...document.querySelectorAll("#ladrilhos i")];
    if (!ls.length) return;
    ordem(12, semente).forEach((k, i) => tl.fromTo(ls[k], { opacity: 1, scale: 1 }, { opacity: 0, scale: 0.94, duration: 0.14, ease: "power2.inOut" }, pos + i * 0.022));
    ordem(12, semente + 1).forEach((k, i) => tl.to(ls[k], { opacity: 1, scale: 1, duration: 0.1, ease: "power2.inOut" }, PX.dur - 0.32 + i * 0.018));
  };
  T.deriva = tl => { if (!PX.alpha) tl.fromTo("#grade", { x: 0, y: 0 }, { x: -PX.u(36), y: -PX.u(18), duration: PX.dur, ease: "none" }, 0); };
  const SIMB = "01<>/\\{}[]#$%&*+=-_|:;?!ABCDEF";
  const sorteio = (i, k) => { let h = Math.imul(i + 1, 73856093) ^ Math.imul(k + 7, 19349663); h = Math.imul(h ^ (h >>> 13), 1274126177); return SIMB[(h >>> 0) % SIMB.length]; };
  // decodificação: começa embaralhado, as letras certas fixam da esquerda para a direita
  T.decodificar = (tl, el, texto, pos, dur = 0.9, revela = 0.3) => {
    const p = { v: 0 }, n = texto.length;
    const pintar = () => {
      const fixas = Math.floor(Math.max(0, (p.v - revela) / (1 - revela)) * n), k = Math.floor(p.v * dur * 30);
      let s = "";
      for (let i = 0; i < n; i++) s += i < fixas || /\s/.test(texto[i]) ? texto[i] : sorteio(i, k);
      el.textContent = s;
    };
    tl.fromTo(p, { v: 0 }, { v: 1, duration: dur, ease: "none", onUpdate: pintar, onStart: pintar }, pos);
    return tl;
  };
  // digitação: os caracteres entram um a um (o texto final já ocupa o espaço medido)
  T.digitar = (tl, el, texto, pos, cps = 38) => {
    const p = { n: 0 };
    tl.fromTo(p, { n: 0 }, { n: texto.length, duration: Math.max(0.2, texto.length / cps), ease: "none",
      onUpdate: () => { el.textContent = texto.slice(0, Math.round(p.n)); } }, pos);
    return Math.max(0.2, texto.length / cps);
  };
  // cursor de bloco piscando em degraus (530 ms), do instante ini até o fim
  T.piscar = (tl, el, ini = 0, fim = PX.dur) => { for (let t = ini, k = 0; t < fim; t += 0.53, k++) tl.set(el, { opacity: k % 2 ? 0 : 1 }, t); };
  // glitch cromático (uma vez, no herói): deslocamentos [0,05 −0,05 0,02 −0,03]em em steps(4)
  T.glitch = (tl, el, pos) => {
    el.classList.add("glitch");
    el.dataset.t = el.innerText;
    const k = [["0.05em", "18%", "52%"], ["-0.05em", "60%", "8%"], ["0.02em", "34%", "40%"], ["-0.03em", "5%", "70%"]];
    tl.set(el, { "--ga": 0.9 }, pos);
    k.forEach(([g, c1, c2], i) => tl.set(el, { "--g": g, "--c1": c1, "--c2": c2, x: (i % 2 ? -1 : 1) * PX.u(6) }, pos + i * 0.075));
    tl.set(el, { "--ga": 0, "--g": "0em", x: 0 }, pos + 0.3);
  };
  // linhas de código: clip-path inset(0 0 100% 0) → inset(0 0 0% 0), 0,4 s power2.out, 0,1 s entre linhas
  T.linhas = (tl, els, pos, stagger = 0.1) => tl.fromTo(els, { clipPath: "inset(0% 0% 100% 0%)", y: PX.u(8) }, { clipPath: "inset(0% 0% 0% 0%)", y: 0, duration: 0.4, stagger, ease: "power2.out" }, pos);
  // título: y 40→0, opacidade, 0,5 s power3.out (nunca escala em monoespaçada)
  T.entrar = (tl, els, pos, stagger = 0.08) => tl.fromTo(els, { y: PX.u(40), opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, stagger, ease: "power3.out" }, pos);
  T.relogio = (tl, el) => {
    const p = { t: 0 }, f = n => String(Math.floor(n)).padStart(2, "0");
    const w = () => { el.textContent = `${f(p.t / 60)}:${f(p.t % 60)}:${f((p.t % 1) * 30)}`; };
    w();
    tl.to(p, { t: PX.dur, duration: PX.dur, ease: "none", onUpdate: w }, 0);
  };
  T.hex = (semente, n = 7) => { const r = PX.aleatorio(semente); let s = ""; for (let i = 0; i < n; i++) s += "0123456789abcdef"[Math.floor(r() * 16)]; return s; };
  window.T = T;
})();
