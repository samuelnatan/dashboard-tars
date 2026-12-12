// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// As moradoras andam pela cidade. Um laço só (requestAnimationFrame) move todas por "translate" e troca o quadro da folha
// com o DOM direto: o React não redesenha nada a cada quadro. Aba escondida: o navegador para o laço sozinho.
//
// O chão do mapa é isométrico: um passo "a" anda ao longo da rua (na tela: para a direita e para baixo) e um passo "b" sai da
// casa em direção à rua (na tela: para a esquerda e para baixo). Tela: sx = a - b, sy = (a + b) / 2.
//
// Folha (8 colunas x 3 linhas de 55x62): linha 0 de frente, 1 de costas, 2 de lado olhando para a direita (espelha para a esquerda);
// colunas 0 a 2 andar (ciclo 0, 1, 2, 1), 3 e 4 trabalhar, 5 falando, 6 e 7 parada.
// Pose pela direção do passo no chão (as quatro diagonais da tela):
//   ao longo da rua, para o lado de "a" crescente (descendo à direita): de lado, sem espelhar;
//   ao longo da rua, para o outro lado (subindo à esquerda): de lado, espelhada;
//   saindo da casa para a rua (descendo à esquerda): de frente, vindo para quem olha;
//   voltando para a casa (subindo à direita): de costas, indo embora.
// Quando os dois eixos andam juntos, vale o eixo que anda mais.

const agentes = new Set();
let laco = 0, antes = 0;

const VEL = 20; // passos do chão por segundo
const FPS_ANDAR = 6; // quadros do ciclo de andar por segundo
const MARCA = (t, n) => Math.floor(t * n);

// faixa do passeio ao redor do lugar da moradora: a = ao longo da rua, b = para fora da casa
function faixa(estado, chave) {
  if (chave === "guarda") return { a: [0, 20], b: [0, 8] }; // o portão fica na ponta da rua: só para o lado da rua
  if (estado === "trabalhando") return { a: [-34, 34], b: [0, 12] }; // vai e volta pela frente da casa, bem à vista
  return { a: [-30, 30], b: [4, 16] }; // passeia pela rua, perto da própria casa (não cruza as vizinhas)
}

const dentro = (x, y, poli) => {
  if (!poli) return true;
  let r = false;
  for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
    const [xi, yi] = poli[i], [xj, yj] = poli[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
};
const entre = ([a, b]) => a + Math.random() * (b - a);

// O desenho do mapa é uma imagem só: a casa da frente não esconde a moradora, ela é que ficaria pintada por cima do telhado.
// Por isso a moradora não pisa onde os pés ou o corpo dela cairiam no desenho de OUTRA casa que está mais perto de quem olha
// (o "pé" da casa, o ponto mais baixo do desenho dela, fica abaixo do pé da moradora). A casa dela mesma não conta.
const ALTURA_CORPO = 30; // pixels do desenho: um ponto no meio do corpo, além dos pés
export const livreDeCasas = (x, y, p, corpo = true, n = 0) => { // n = qual dos 4 tamanhos do contorno das casas (0 é o inteiro)
  const outras = p.outras || [];
  for (let i = 0; i < outras.length; i++) {
    const o = outras[i];
    if (o.dono === p.propria || o.pe <= y) continue;
    const c = o.c[n];
    if (dentro(x, y, c) || dentro(x - 12, y, c) || dentro(x + 12, y, c) || (corpo && dentro(x, y - ALTURA_CORPO, c))) return false; // os pés têm largura: 12 px para cada lado
  }
  return true;
};

function novoAlvo(g) {
  const r = procurarAlvo(g);
  // sem lugar para passear com este contorno das casas da frente, usa o próximo, mais folgado (e começa de novo pelo ponto livre)
  if (r || g.n >= 3 || ++g.falhas < 4) return r;
  g.n++; g.falhas = 0; g.corpo = true; g.solta = false; acharPontoLivre(g);
  return procurarAlvo(g);
}

function procurarAlvo(g) {
  const f = faixa(g.p.estado, g.p.chave);
  for (let i = 0; i < 8; i++) {
    const a = entre(f.a), b = entre(f.b);
    // só pisa em chão da rua: o ponto precisa cair dentro do desenho do chão dela (a rua é convexa: o trecho reto também cabe)
    if (Math.hypot(a - g.a, b - g.b) > 6 && [0.25, 0.5, 0.75, 1].every(k => {
      const pa = g.a + (a - g.a) * k, pb = g.b + (b - g.b) * k;
      const x = g.p.x + pa - pb, y = g.p.y + (pa + pb) / 2;
      return dentro(x, y, g.p.poli) && (g.solta || livreDeCasas(x, y, g.p, g.corpo, g.n));
    })) return { a, b }; // o ponto de chegada e o caminho até ele precisam cair no chão da rua
  }
  return null;
}

// Quem já nasce com os pés ou o corpo no desenho de uma casa da frente (a porta dela fica colada na vizinha) sai do lugar
// para o ponto livre mais perto da porta, na primeira batida do laço; se não houver nenhum, passeia sem essa regra.
function acharPontoLivre(g) {
  const px = (a, b) => [g.p.x + a - b, g.p.y + (a + b) / 2];
  if (livreDeCasas(...px(0, 0), g.p, true, g.n)) return;
  for (let n = g.n; n <= 3; n++) for (const corpo of [true, false]) { // sem ponto com o corpo livre, basta ter os pés livres
    let melhor = null;
    for (let a = -48; a <= 48; a += 3) for (let b = -14; b <= 16; b += 3) {
      const [x, y] = px(a, b);
      if (dentro(x, y, g.p.poli) && livreDeCasas(x, y, g.p, corpo, n) && (!melhor || Math.hypot(a, b) < melhor.d)) melhor = { a, b, d: Math.hypot(a, b) };
    }
    if (melhor) { g.a = melhor.a; g.b = melhor.b; g.corpo = corpo; g.n = n; return; }
  }
  g.solta = true;
}

function escolherColuna(g, andando, t, calmo) {
  if (andando) return [0, 1, 2, 1][MARCA(t, calmo ? 1.5 : FPS_ANDAR) % 4];
  const e = g.p.estado; // modo calmo ("Deixar parado" ou movimento reduzido): pose fixa, nada se mexe
  if (e === "trabalhando") return calmo ? 3 : 3 + (MARCA(t, 1000 / 350) % 2);
  if (e === "esperando" || e === "concluida") return 5;
  return 6;
}

function pintar(g, col, linha, espelho) {
  const chave = col + "|" + linha + "|" + espelho;
  if (g.chave === chave) return;
  g.chave = chave;
  g.quadro.style.backgroundPosition = `calc(${-col * 55} * var(--z) * 1px) calc(${-linha * 62} * var(--z) * 1px)`;
  g.quadro.style.transform = espelho ? "scaleX(-1)" : "";
}

function passo(g, dt) {
  const calmo = g.p.calmo;
  g.t += dt;
  if (!g.iniciado) { g.iniciado = true; acharPontoLivre(g); }
  let andando = false;
  if (g.preso || calmo) { /* o mouse está em cima dela (para dar para clicar) ou o modo calmo está ligado: fica parada */ }
  else if (g.pausa > 0) {
    g.pausa -= dt;
    if (g.pausa <= 0) { g.alvo = novoAlvo(g); if (!g.alvo) g.pausa = 1 + Math.random() * 2; }
  } else if (g.alvo) {
    const da = g.alvo.a - g.a, db = g.alvo.b - g.b, d = Math.hypot(da, db), s = VEL * (calmo ? 0.3 : 1) * dt;
    andando = true;
    if (Math.abs(da) >= Math.abs(db)) { g.linha = 2; g.espelho = da < 0; } else { g.linha = db > 0 ? 0 : 1; g.espelho = false; }
    if (d <= s) { g.a = g.alvo.a; g.b = g.alvo.b; g.alvo = null; g.pausa = 1.5 + Math.random() * 3; andando = false; }
    else { g.a += (da / d) * s; g.b += (db / d) * s; }
  } else { g.alvo = novoAlvo(g); if (!g.alvo) g.pausa = 1 + Math.random() * 2; }
  const sx = Math.round(g.a - g.b), sy = Math.round((g.a + g.b) / 2);
  if (sx !== g.sx || sy !== g.sy) {
    g.sx = sx; g.sy = sy;
    g.el.style.setProperty("--ox", sx);
    g.el.style.setProperty("--oy", sy);
  }
  pintar(g, escolherColuna(g, andando, g.t, calmo), g.linha, g.espelho);
}

function ciclo(agora) {
  const dt = Math.min(0.1, (agora - antes) / 1000); // depois de a aba voltar, não pula
  antes = agora;
  agentes.forEach(g => passo(g, dt));
  laco = agentes.size ? requestAnimationFrame(ciclo) : 0;
}

// el = a caixa da moradora, quadro = o desenho dentro dela; ler() devolve as props de agora (estado, calmo, chave, x, y, poli, propria, outras).
// Devolve o agente (g.preso = true para a moradora parar) e uma função que o retira.
export function registrar(el, quadro, ler, linha, espelho) {
  const g = {
    el, quadro, linha, espelho: !!espelho, a: 0, b: 0, sx: 0, sy: 0, alvo: null, corpo: true, n: 0, falhas: 0, pausa: Math.random() * 2.5, t: Math.random() * 10, preso: false, chave: "",
    get p() { return ler(); },
  };
  pintar(g, escolherColuna(g, false, 0, g.p.calmo), g.linha, g.espelho);
  agentes.add(g);
  if (!laco) { antes = performance.now(); laco = requestAnimationFrame(ciclo); }
  return [g, () => { agentes.delete(g); if (!agentes.size && laco) { cancelAnimationFrame(laco); laco = 0; } }];
}
