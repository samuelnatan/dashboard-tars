// Ajudante comum das cenas dos pacotes de motion (docs/MOTION-PACOTES.md). Opcional: a cena pode fazer tudo sozinha.
// Uso: <script src="/_comum/motor_morph.js"></script> depois do gsap.
(function () {
  const P = window.MOTOR MORPH || {};
  const PX = {
    campos: P.campos || {},
    W: P.largura || 1920,
    H: P.altura || 1080,
    dur: P.dur || 5,
    alpha: !!P.alpha,
    vertical: (P.altura || 1080) > (P.largura || 1920),
    // valor do campo ou o padrão (cena nunca mostra texto de demonstração fixo: o padrão serve só para abrir a cena à mão)
    t(nome, padrao = "") { const v = PX.campos[nome]; return v === undefined || v === null || v === "" ? padrao : v; },
    lista(nome, padrao = []) { const v = PX.campos[nome]; return Array.isArray(v) ? v.filter(Boolean) : (v ? String(v).split(/\s*[;|]\s*/) : padrao); },
    // paleta: variáveis CSS --fundo1 … --extra2 (a cena define as originais; MOTOR_MORPH.cores sobrescreve)
    cores(padrao) {
      const nomes = ["fundo1", "fundo2", "acento", "texto", "extra1", "extra2"], c = (P.cores && P.cores.length === 6) ? P.cores : padrao;
      nomes.forEach((n, i) => c && c[i] && document.documentElement.style.setProperty("--" + n, c[i]));
      return c;
    },
    // aleatório com semente (mulberry32): mesma semente, mesmos valores em todos os quadros
    aleatorio(semente = 7) {
      let a = semente >>> 0;
      return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    },
    // diminui a fonte do elemento até o texto caber em larguraMax × alturaMax (px); devolve o tamanho final
    // mede o TEXTO (não a caixa): uma div de bloco tem a largura do pai mesmo com texto curto
    caber(el, larguraMax, alturaMax, min = 12) {
      let tam = parseFloat(getComputedStyle(el).fontSize) || 40;
      el.style.fontSize = tam + "px";
      const estoura = () => {
        const rg = document.createRange(); rg.selectNodeContents(el);
        const r = rg.getBoundingClientRect();
        return r.width > larguraMax + 1 || r.height > alturaMax + 1 || el.scrollWidth > el.clientWidth + 1;
      };
      for (let i = 0; i < 60 && estoura() && tam > min; i++) { tam *= 0.94; el.style.fontSize = tam + "px"; }
      return tam;
    },
    // escala de tamanho: 1 em 1920x1080; no 9:16 os textos usam a largura menor como base
    u(px) { return px * Math.min(PX.W / 1920, PX.H / 1080) * (PX.vertical ? 1.55 : 1); },
    // "11.034 m" → {pre:"", n:11034, casas:0, sep:".", dec:",", suf:" m"}; formata de volta durante a contagem
    numero(txt) {
      // ano (1923, "em 1899") não é contador: aparece parado e sem ponto de milhar ("1.399" no meio da contagem, 04/11)
      if (/^\D{0,4}\b(1[0-9]|20|21)\d{2}\b\D{0,4}$/.test(String(txt).trim())) return null;
      const m = String(txt).match(/^(\D*?)(\d{1,3}(?:[.\s]\d{3})+|\d+)(?:([,.])(\d+))?(.*)$/);
      if (!m) return null;
      const sep = /[.\s]/.test(m[2]) ? m[2].match(/[.\s]/)[0] : "";  // escrito sem ponto ("2500"), conta sem ponto
      const inteiro = parseInt(m[2].replace(/[.\s]/g, ""), 10), casas = m[4] ? m[4].length : 0;
      return { pre: m[1], n: inteiro + (casas ? parseInt(m[4], 10) / 10 ** casas : 0), casas, sep, dec: m[3] || ",", suf: m[5] || "" };
    },
    formatar(v, e) {
      if (!e) return String(v);
      const fixo = Math.abs(v).toFixed(e.casas), [i, d] = fixo.split(".");
      return e.pre + i.replace(/\B(?=(\d{3})+(?!\d))/g, e.sep) + (d ? e.dec + d : "") + e.suf;
    },
    // conta de 0 até o valor do texto no elemento (determinístico: é um tween comum da timeline)
    contar(tl, el, txt, pos, dur = 1.0, ease = "power2.out") {
      const e = PX.numero(txt);
      if (!e) { el.textContent = txt; return tl; }
      const o = { v: 0 };
      el.textContent = PX.formatar(0, e);
      return tl.to(o, { v: e.n, duration: dur, ease, onUpdate: () => { el.textContent = PX.formatar(o.v, e); } }, pos);
    },
    // registra a timeline pausada no contrato Hyperframes/MOTOR_MORPH
    registrar(tl, id = "cena") {
      const raiz = document.getElementById("root");
      if (raiz && !raiz.dataset.compositionId) raiz.dataset.compositionId = id;
      window.__timelines = window.__timelines || {};
      window.__timelines[(raiz && raiz.dataset.compositionId) || id] = tl.paused(true);
      return tl;
    },
    // segura a cena viva até o fim pedido (deriva sutil), com saída opcional nos últimos 0,4 s
    completar(tl, saida) {
      const fimEntrada = tl.duration();
      if (fimEntrada < PX.dur - 0.45) tl.to({}, { duration: PX.dur - 0.45 - fimEntrada });
      if (saida) saida(tl, PX.dur - 0.4); else tl.to({}, { duration: Math.max(0, PX.dur - tl.duration()) });
      return tl;
    },
  };
  document.documentElement.classList.toggle("vertical", PX.vertical);
  document.documentElement.classList.toggle("alpha", PX.alpha);
  document.documentElement.style.setProperty("--W", PX.W + "px");
  document.documentElement.style.setProperty("--H", PX.H + "px");
  document.documentElement.style.setProperty("--u", PX.u(1) + "px");  // 1 px do desenho em 1920x1080, ajustado ao formato
  window.PX = PX;
})();
