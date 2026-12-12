// Página do motor "História de palito" dentro do MOTOR MORPH. Carrega o projeto (project.json, a narração com o tempo de cada
// palavra e as cenas escritas pela IA) e entrega window.suite ao programa (motor_html/animado.mjs): lista de planos,
// quadros de conferência, erros, conferência de enquadramento, eventos de som e a gravação do vídeo.
// A página é servida na raiz do projeto: ./engine.js é o mesmo endereço que as cenas importam (../engine.js), então o
// motor é carregado uma vez só e todas as cenas registram os planos na mesma lista.
const erros = [];
const anotar = (nivel, texto) => {   // o mesmo aviso repetido a cada quadro entra uma vez só: não empurra os outros para fora
  const t = String(texto).slice(0, 500);
  if (erros.some(e => e.nivel === nivel && e.texto === t)) return;
  erros.push({ nivel, texto: t }); if (erros.length > 400) erros.shift();
};
window.addEventListener('error', e => anotar('error', e.message || String(e.error)));
window.addEventListener('unhandledrejection', e => anotar('error', String(e.reason?.message || e.reason)));
const avisoDoNavegador = console.warn.bind(console);
// o motor avisa por console.warn o que a cena errou ('say miss', 'cue miss', nome de lugar ou objeto que não existe)
console.warn = (...a) => { anotar('warn', a.map(String).join(' ')); avisoDoNavegador(...a); };

let R = null, P = null, FIM = 0;
const pausa = () => new Promise(ok => setTimeout(ok, 0));

async function abrir() {
  P = await (await fetch('./project.json', { cache: 'no-store' })).json();
  // o motor lê estes dois na hora em que é importado (lib/core.js)
  globalThis.__MOTOR_MORPH_SETTINGS = P.settings || {};
  globalThis.__MOTOR_MORPH_LANG = P.language || 'pt-BR';
  // as fontes entram antes do motor: ele desenha rostos e letreiros em textura logo ao carregar
  const { FONT_FILES } = await import('./lib/ui.js');
  await Promise.all(FONT_FILES.map(async ([familia, arquivo, peso, estilo]) => {
    try { document.fonts.add(await new FontFace(familia, `url(./${arquivo})`, { weight: peso, style: estilo }).load()); }
    catch (e) { anotar('warn', `fonte ${arquivo} não carregou: ${e.message}`); }
  }));
  R = await import('./engine.js');
  R.SUITE.base = '';   // a gravação envia os pedaços para /append/<nome> (animado.mjs)
  await R.loadTimeline('./' + (P.timeline || 'audio/timeline.json'));   // antes das cenas: cada plano acha a sua fala ao ser importado
  await R.loadImages(P.images || {});
  for (const nome of P.scenes || []) {
    R.SUITE.module = `scenes/${nome}.js`;
    try { await import(`./scenes/${nome}.js`); } catch (e) { anotar('error', `a cena scenes/${nome}.js não carregou: ${e.message}`); }
  }
  R.SUITE.module = null;
  FIM = +P.end;
  R.finalizeShots(FIM);
  document.body.appendChild(R.outCanvas);
  if (R.SHOTS.length) R.compose(0);
}

const planos = () => R.SHOTS.map((s, i) => ({ n: i + 1, t0: +s.t0.toFixed(3), t1: +(s.t1 ?? FIM).toFixed(3),
  fala: String(s.say ?? s.name ?? '').slice(0, 60), arquivo: s._file, linha: s._line }));
const planoEm = t => { const p = planos(); return p[R.activeIndex(t)] || null; };

window.suite = {
  info: () => ({ fim: FIM, tamanho: [R.FW, R.FH], planos: planos() }),
  erros: () => erros.slice(),
  // quadros de conferência (PNG em data URL), no tamanho pedido
  async quadros(tempos, escala = .5) {
    const c = document.createElement('canvas'); c.width = Math.round(R.FW * escala); c.height = Math.round(R.FH * escala);
    const x = c.getContext('2d'), saida = [];
    for (const t of tempos) {
      try { R.compose(Math.max(0, Math.min(FIM, t))); x.drawImage(R.outCanvas, 0, 0, c.width, c.height); saida.push(c.toDataURL('image/png')); }
      catch (e) { anotar('error', `plano ${planoEm(t)?.n} aos ${t.toFixed(2)} s: ${e.message}`); saida.push(null); }
      await pausa();
    }
    return saida;
  },
  // desenha o vídeo (ou só de `de` a `ate` segundos) de passo em passo e devolve o primeiro erro de cada plano
  async varrer(porSegundo = 4, de = null, ate = null) {
    const achados = new Map(); let n = 0;
    for (let q = Math.floor(Math.max(0, de ?? 0) * porSegundo); q <= Math.min(FIM, ate ?? FIM) * porSegundo; q++) {
      const t = q / porSegundo;
      try { R.compose(t); } catch (e) { const p = planoEm(t), k = `${p?.n}|${e.message}`;
        if (!achados.has(k)) achados.set(k, { t: +t.toFixed(2), plano: p?.n, arquivo: p?.arquivo, linha: p?.linha, erro: e.message }); }
      if (++n % 24 === 0) await pausa();
    }
    return { quadros: n, erros: [...achados.values()] };
  },
  // conferência de enquadramento do motor (fora do quadro, cortado, coberto, atravessando, flutuando, escuro, vazio)
  async enquadramento(de, ate) {
    const achados = [];
    for (const t of R.checkTimes(de ?? -Infinity, ate ?? Infinity)) {
      try { achados.push(...R.layoutIssues(t)); } catch (e) { achados.push({ t, type: 'error', detail: e.message }); }
      await pausa();
    }
    return achados;
  },
  eventos: () => R.collectEvents(FIM),
  gravar: fps => R.exportVideo({ name: 'video', fps, from: 0, to: FIM, onProgress: (q, n, s) => console.log(`PROGRESS ${q} ${n} ${s.toFixed(0)}`) }),
};

abrir().then(() => { window.pronta = true; }).catch(e => { window.falhaAoAbrir = String(e?.message || e); window.pronta = true; });
