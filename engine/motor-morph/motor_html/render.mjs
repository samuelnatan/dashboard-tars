// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// Motor de motion em HTML (composições HyperFrames/GSAP) do MOTOR MORPH.
// O Chrome sem janela desenha cada quadro com a GPU ligada; a timeline GSAP é posicionada quadro a quadro
// (determinístico). Cada quadro copiado do navegador (única parte no processador, autorizada pelo usuário)
// vai direto para o codificador da placa (AMD AMF ou NVIDIA NVENC); overlays saem em PNG com transparência para o compositor da GPU.
// Uso: node render.mjs <trabalho.json>
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import puppeteer from "puppeteer-core";
import { instalar as instalarRotulos } from "./rotulos.mjs";
import { servidor } from "./servidor.mjs";
import { criarPerfil, apagarNoFim } from "./perfil.mjs";

// diag-erro:inicio
// Diagnóstico de erro (OCE-64): o Puppeteer devolve só "Waiting failed" e deixa o motivo real em error.cause. A linha
// {falhou, erro} segue string; ganha no fim a cadeia de causas (até 3 níveis, 300 caracteres no total), sempre redigida.
const redigir = t => String(t)
  .replace(/\b(bearer|basic)\s+[^\s"',;}]+/gi, "$1 [redigido]")
  .replace(/\b(authorization|proxy-authorization|cookie|set-cookie|x-api-key)\s*(["']?)\s*[:=]\s*(["'])(?:\\.|(?!\3).)*\3/gi, '$1$2: "[redigido]"')
  .replace(/\b(authorization|proxy-authorization|cookie|set-cookie|x-api-key)\s*[:=]\s*[^\r\n,}]+/gi, "$1: [redigido]")
  .replace(/\b(token|access[_-]?token|api[_-]?key|key|secret|password|passwd|senha|sig|signature)(["']?)\s*[:=]\s*(["'])(?:\\.|(?!\3).)*\3/gi, '$1$2: "[redigido]"')
  .replace(/\b(token|access[_-]?token|api[_-]?key|key|secret|password|passwd|senha|sig|signature)=[^&\s"',;}]+/gi, "$1=[redigido]")
  .replace(/\b(?:sk|pk|ghp|gho|ghs|github_pat|xox[abp]|AIza)[-_A-Za-z0-9]{12,}/g, "[redigido]")
  .replace(/\/\/[^\/\s:@]+:[^@\s\/]+@/g, "//[redigido]@")
  .replace(/(Users[\\/])[^\\/\s]+/gi, "$1[usuario]")
  .replace(/(\/home\/)[^\/\s]+/g, "$1[usuario]");
const textoDe = x => redigir(x instanceof Error ? x.message : typeof x === "string" ? x : (() => { try { return JSON.stringify(x); } catch { return String(x); } })());
const descreverErro = e => {
  const principal = textoDe(e?.message || e).slice(0, 400);
  const causas = [];
  const vistos = new Set();
  for (let c = e?.cause; c != null && causas.length < 3 && !vistos.has(c); c = c?.cause) { vistos.add(c); causas.push(textoDe(c?.message || c)); }
  return causas.length ? `${principal} | causa: ${causas.join(" <- ").slice(0, 300)}` : principal;
};
// diag-erro:fim
const job = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const FPS = job.fps || 30;
// relógio próprio (render/renderAt): o modelo lê a duração injetada como a de projeto dele, e a cena mais curta que ela
// era cortada no meio em vez de acelerar ("28 set" parava em 27, 10/12). A cena de conteúdo recebe no mínimo os 5 s de
// projeto dos modelos (DUR = P.dur || 5); a mais longa, a moldura, a transição e a demonstração seguem com a duração dela
const DUR_PROJETO = 5;
const relogioProprio = html => {
  try { return /[\\/]cenas[\\/][^\\/]+\.html$/i.test(html) && !/__timelines|gsap/.test(fs.readFileSync(html, "utf8")); } catch { return false; }
};
// codificador da placa escolhido em motor_morph/util.py (AMF na AMD, NVENC na NVIDIA); trabalho antigo sem ele: AMF
const CODIFICADOR = job.codificador || ["-c:v", "h264_amf", "-quality", "quality", "-rc", "vbr_peak"];

// Vagas da máquina: a cópia de quadros do navegador e o JPEG→NV12 do ffmpeg ficam no processador, então no máximo
// MOTOR_MORPH_VAGAS_HTML gravações (padrão 2) rodam ao mesmo tempo; as outras esperam na fila. Vaga = pasta criada atomicamente.
const pastaVagas = path.join(process.env.LOCALAPPDATA || path.dirname(process.argv[2]), "motor_morph_motor_html");
async function pegarVaga() {
  const vagas = Math.max(1, Number(process.env.MOTOR_MORPH_VAGAS_HTML || 2));
  fs.mkdirSync(pastaVagas, { recursive: true });
  for (;;) {
    for (let i = 0; i < vagas; i++) {
      const d = path.join(pastaVagas, `vaga${i}`);
      try { fs.mkdirSync(d); fs.writeFileSync(path.join(d, "pid"), String(process.pid)); return d; } catch (e) {
        try { process.kill(Number(fs.readFileSync(path.join(d, "pid"), "utf8")), 0); } catch (e2) {  // dono morto = vaga órfã
          try { if (e2.code === "ESRCH" || (e2.code !== "EPERM" && Date.now() - fs.statSync(d).mtimeMs > 60000)) fs.rmSync(d, { recursive: true, force: true }); } catch { /* outro liberou */ }
        }
      }
    }
    await new Promise(ok => setTimeout(ok, 2000));
  }
}
const vaga = await pegarVaga();
process.on("exit", () => { try { fs.rmSync(vaga, { recursive: true, force: true }); } catch { /* já liberada */ } });
for (const s of ["SIGINT", "SIGTERM", "SIGBREAK"]) process.on(s, () => process.exit(130));

const perfil = criarPerfil();  // na pasta de dados, não na temporária do Windows (perfil.mjs)
const navegador = await puppeteer.launch({
  userDataDir: perfil,
  // C03 (Beta, Chrome 158): com 300 s fixos, uma pintura que nunca vinha segurava 345 s antes do caminho de sempre.
  // Teto curto (30 s); a gravação rápida da cena inteira é uma chamada só, então cresce com a maior cena (0,2 s por quadro)
  executablePath: job.chrome, headless: true, protocolTimeout: Math.max(30000, ...job.cenas.map(c => (c.quadros || 0) * 200)),
  args: [...(process.env.MOTOR_MORPH_SEM_GPU ? [] : ["--use-angle=d3d11", "--enable-gpu-rasterization", "--ignore-gpu-blocklist", "--enable-zero-copy"]),
         "--force-device-scale-factor=1", "--enable-blink-features=CanvasDrawElement", "--hide-scrollbars", "--mute-audio", "--autoplay-policy=no-user-gesture-required"],
}).finally(() => apagarNoFim(perfil));  // também quando o navegador nem abre

function codificador(destino, w, h) {
  // abrir o JPEG do Chrome é a parte no processador: 2 núcleos acompanham a captura (sem isso usava ~9 e engasgava o PC)
  const p = spawn(job.ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-threads", "2", "-filter_threads", "1",
    "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
    ...CODIFICADOR, "-b:v", "16M", "-maxrate", "24M", "-bufsize", "32M",
    "-pix_fmt", "nv12", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-s", `${w}x${h}`, "-r", String(FPS), "-an", destino], { stdio: ["pipe", "ignore", "pipe"] });
  let erro = "";
  p.stderr.on("data", d => { erro += d; });
  return { escrever: b => new Promise(ok => (p.stdin.write(b) ? ok() : p.stdin.once("drain", ok))),
           fechar: () => new Promise((ok, falha) => { p.on("close", c => (c === 0 ? ok() : falha(new Error(CODIFICADOR[1] + " falhou: " + redigir(erro).slice(-400))))); p.stdin.end(); }) };
}

// troca os textos de demonstração pelos do roteiro, do maior para o menor, sem estourar o layout
const TROCAR_TEXTOS = (textos) => {
  const txt = el => el.textContent.replace(/ /g, " ");
  const maiusc = s => s === s.toUpperCase() && /[A-ZÀ-Ú]/.test(s);
  let fila = textos.map(t => String(t || "").trim()).filter(Boolean), trocados = 0;
  // 1) frases animadas letra a letra (um elemento por caractere, às vezes dentro de envoltórios de arco/giro):
  //    as letras são agrupadas por linha visual na posição final da animação; o texto do roteiro entra nos mesmos
  //    elementos, então a timeline GSAP (que já guardou esses elementos) continua animando cada letra
  const letras = [...document.querySelectorAll("#root *")].filter(el => el.children.length === 0 && txt(el).length === 1 && el.tagName !== "SCRIPT");
  const info = letras.map(l => { const r = l.getBoundingClientRect(); return { l, x: r.left + r.width / 2, y: r.top + r.height / 2, f: parseFloat(getComputedStyle(l).fontSize) || 10 }; });
  const linhasV = [];
  for (const i of info.sort((a, b) => a.y - b.y)) {
    const ln = linhasV.find(L => Math.abs(L.y - i.y) < Math.max(L.f, i.f) * 0.6 && Math.abs(L.f - i.f) < L.f * 0.25);
    if (ln) { ln.itens.push(i); ln.y += (i.y - ln.y) / ln.itens.length; } else linhasV.push({ y: i.y, f: i.f, itens: [i] });
  }
  // cada linha vira "vagas de palavra": o modelo deixa espaço fixo entre as palavras de exemplo, então uma palavra do
  // roteiro não pode atravessar esse vão (ficaria "sécu lo")
  const vagasDe = itens => {
    const v = [[]];
    itens.forEach((i, k) => { if (k && i.x - itens[k - 1].x > i.f * 0.95) v.push([]); v[v.length - 1].push(i.l); });
    return v;
  };
  const linhas = linhasV.filter(L => L.itens.length >= 4).map(L => { const it = L.itens.sort((a, b) => a.x - b.x); return { f: L.f, y: L.y, vagas: vagasDe(it) }; });
  // linhas de tamanho parecido formam uma frase (título em 2 linhas); frases diferentes recebem textos diferentes
  const frases = [];
  for (const L of [...linhas].sort((a, b) => b.f - a.f)) {
    const fr = frases.find(F => Math.abs(F.f - L.f) < F.f * 0.25);
    if (fr) fr.linhas.push(L); else frases.push({ f: L.f, linhas: [L] });
  }
  for (const F of frases) {
    F.linhas.sort((a, b) => a.y - b.y);
    const vagas = F.linhas.flatMap(L => L.vagas), caps = vagas.map(v => v.length);
    const original = vagas.map(v => v.map(txt).join("")).join(" ");
    const texto = fila.shift();
    const out = caps.map(() => "");
    if (texto) {
      const novo = maiusc(original) ? texto.toUpperCase() : texto;
      const palavras = novo.split(/\s+/);
      let vi = 0;
      for (let p = 0; p < palavras.length && vi < caps.length; p++) {
        const w = palavras[p];
        if (out[vi] && out[vi].length + 1 + w.length <= caps[vi]) { out[vi] += " " + w; continue; }  // cabe junto na mesma vaga
        if (out[vi]) vi++;
        while (vi < caps.length && w.length > caps[vi] && caps.slice(vi).some(c => c >= w.length)) vi++;  // pula vagas curtas
        if (vi >= caps.length) break;
        if (w.length <= caps[vi]) { out[vi] = w; continue; }
        // palavra maior que qualquer vaga restante: atravessa as vagas seguintes (melhor que cortar a palavra)
        let resto = w;
        while (resto && vi < caps.length) { out[vi] = resto.slice(0, caps[vi]); resto = resto.slice(caps[vi]); if (resto) vi++; }
      }
      trocados++;
    }  // sem texto do roteiro: a frase de demonstração some (as letras ficam em branco)
    vagas.forEach((v, i) => v.forEach((c, k) => { const ch = out[i][k]; c.textContent = !ch || ch === " " ? " " : ch; }));
  }
  const dentroDeLinha = () => false;
  // 2) blocos de texto: folhas soltas ou frases feitas de uma palavra por elemento (irmãos), do maior para o menor
  const folhas = [...document.querySelectorAll("#root *")].filter(el => {
    if (["SCRIPT", "STYLE"].includes(el.tagName) || dentroDeLinha(el)) return false;
    const proprio = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
    return proprio.length > 1 && [...el.children].every(c => !c.textContent.trim());
  });
  const tamanho = el => parseFloat(getComputedStyle(el).fontSize) || 0;
  const blocos = [], usados = new Set();
  for (const el of folhas) {  // irmãos-folha do mesmo pai = uma frase só
    if (usados.has(el)) continue;
    const irmaos = el.parentElement ? folhas.filter(f => f.parentElement === el.parentElement) : [el];
    irmaos.forEach(f => usados.add(f));
    blocos.push({ partes: irmaos, tam: Math.max(...irmaos.map(tamanho)), texto: irmaos.map(f => f.textContent.trim()).join(" ") });
  }
  const vistos = new Set();
  const ordem = blocos.sort((a, b) => b.tam - a.tam).filter(b => { if (vistos.has(b.texto)) return false; vistos.add(b.texto); return true; });
  ordem.forEach((b, i) => {
    const novo = fila[i];
    if (!novo) {  // sem texto do roteiro para este bloco: texto grande de demonstração não pode aparecer no vídeo
      if (b.texto.replace(/\s/g, "").length > 3) b.partes.forEach(f => { f.textContent = "\u00a0"; });  // rótulos curtos (VS, %, Nº) ficam
      return;
    }
    const alta = maiusc(b.texto), palavras = (alta ? novo.toUpperCase() : novo).split(/\s+/), n = b.partes.length;
    const porParte = Math.ceil(palavras.length / n);
    b.partes.forEach((f, k) => {
      const pedaco = palavras.slice(k * porParte, (k + 1) * porParte).join(" ");
      const antigo = f.textContent.trim();
      f.textContent = pedaco || " ";
      if (pedaco.length > antigo.length * 1.25) f.style.fontSize = (tamanho(f) * Math.max(0.45, Math.sqrt(antigo.length / pedaco.length))) + "px";
    });
    trocados++;
  });
  return trocados;
};

// preenche os campos escritos pelo diretor nos nós exatos do mapa de slots; o que sobrar de texto de exemplo some
const PREENCHER = (slots) => {
  const feitos = new Set();
  const letraDe = x => x.children.length === 0 && x.textContent.length === 1 && x.textContent.trim();
  for (const s of slots) {
    let el = null;
    try { el = document.querySelector(s.seletor); } catch (e) { el = null; }
    if (!el) continue;
    feitos.add(el); el.querySelectorAll("*").forEach(x => feitos.add(x));
    if (s.data_t) el.setAttribute("data-t", s.texto);
    const letras = [...el.querySelectorAll("*")].filter(letraDe);
    if (letras.length >= 2) {
      // uma letra por elemento (a timeline anima esses nós): linhas e palavras do desenho saem da posição na tela, em ordem de leitura
      const pos = letras.map(l => { const r = l.getBoundingClientRect(); return { l, x0: r.left, x1: r.right, y: r.top + r.height / 2, f: parseFloat(getComputedStyle(l).fontSize) || 10 }; });
      const linhas = [[[pos[0]]]];
      for (let k = 1; k < pos.length; k++) {
        const a = pos[k - 1], b = pos[k], L = linhas[linhas.length - 1];
        if (b.x0 < a.x0 - b.f * 0.5 || Math.abs(b.y - a.y) > b.f * 0.8) linhas.push([[b]]);  // voltou à esquerda / desceu: linha nova
        else if (b.x0 - a.x1 > b.f * 0.18) L.push([b]);  // vão entre palavras
        else L[L.length - 1].push(b);
      }
      const pedacos = s.texto.split("/").map(t => t.trim()).filter(Boolean);
      const porLinha = linhas.length > 1 && pedacos.length > 1
        ? linhas.map((_, i) => i < linhas.length - 1 ? (pedacos[i] || "") : pedacos.slice(i).join(" "))
        : [pedacos.join(" ")];
      const grupos = porLinha.length > 1 ? linhas : [linhas.flat()];  // sem "/": as palavras correm por todas as linhas
      grupos.forEach((vagas, gi) => {
        const caps = vagas.map(v => v.length), out = caps.map(() => "");
        let vi = 0;
        for (const w of (porLinha[gi] || "").split(/\s+/).filter(Boolean)) {
          if (out[vi] && out[vi].length + 1 + w.length <= caps[vi]) { out[vi] += " " + w; continue; }
          if (out[vi]) vi++;
          while (vi < caps.length - 1 && w.length > caps[vi] && caps.slice(vi).some(c => c >= w.length)) vi++;  // pula vaga curta
          if (vi >= caps.length) { out[caps.length - 1] += " " + w; continue; }
          out[vi] = w;
        }
        vagas.forEach((v, i) => {
          const ch = [...out[i]];
          v.forEach((p, k) => { p.l.textContent = k < ch.length ? (ch[k] === " " ? " " : ch[k]) : ""; });
          if (ch.length > v.length) v[v.length - 1].l.textContent += ch.slice(v.length).join("");  // sobra entra junto na última letra
        });
      });
    } else {
      let alvo = el;
      while (alvo.children.length === 1 && ![...alvo.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) alvo = alvo.children[0];  // <text><textPath>
      if (alvo.children.length === 0) alvo.textContent = s.texto;
      else {  // contêiner com texto próprio e filhos (ex.: "Farol de <b id=sc-lg>…</b>"): troca só o texto dele, os filhos têm slot próprio
        const nos = [...alvo.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim());
        nos.forEach((n, k) => { n.textContent = k ? " " : s.texto + " "; });
      }
    }
    // texto maior que o desenho calculado para o exemplo: encolhe até caber na tela, num envoltório novo (o GSAP não o conhece)
    const rg = document.createRange(); rg.selectNodeContents(el);
    const t = rg.getBoundingClientRect(), larg = window.innerWidth * 0.92;
    if (t.width > larg) {
      const caixa = el.getBoundingClientRect(), env = document.createElement("div");
      // linha nowrap larga demais estoura só para a direita: além de encolher, traz o centro do texto ao centro da caixa
      env.style.transform = `translateX(${caixa.left + caixa.width / 2 - (t.left + t.width / 2)}px) scale(${larg / t.width})`;
      env.style.transformOrigin = `${t.left + t.width / 2 - caixa.left}px ${t.top + t.height / 2 - caixa.top}px`;
      while (el.firstChild) env.appendChild(el.firstChild);
      el.appendChild(env);
    }
  }
  // texto de exemplo fora dos slots (o mapa liga 88% dos campos): apagado, menos rótulos curtos (VS, %, Nº)
  for (const x of document.querySelectorAll("#root *")) {
    if (feitos.has(x) || ["SCRIPT", "STYLE"].includes(x.tagName)) continue;
    for (const n of x.childNodes) if (n.nodeType === 3 && n.textContent.replace(/\s/g, "").length > 3) n.textContent = " ";
  }
  return slots.length;
};

// Relógios aceitos (cada repositório anima de um jeito; todos são posicionados quadro a quadro, deterministas):
//   gsap      window.__timelines (Hyperframes, code2mp4, pacotes do MOTOR MORPH)
//   renderAt  window.renderAt(t) async + window.__ready (mg-styles-15)
//   render    window.render(t) + window.READY (lemo-opuscar)
// Em todos, animações CSS/WAAPI também vão para o instante t.
const RELOGIO = () => {
  if (window.__timelines && Object.keys(window.__timelines).length) return "gsap";
  if (typeof window.renderAt === "function" && window.__ready === true) return "renderAt";
  if (typeof window.render === "function" && window.READY === true) return "render";
  return null;
};
// Subcomposições do Hyperframes (data-composition-src): o template é inserido no hospedeiro e os scripts rodam em
// ordem, como faz o runtime deles. Cada subtimeline anda no tempo local (t - data-start do hospedeiro).
const MONTAR_SUBCOMPOSICOES = async () => {
  const hosts = [...document.querySelectorAll("[data-composition-src]")];
  for (const h of hosts) {
    const html = await (await fetch(new URL(h.getAttribute("data-composition-src"), location.href))).text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    const tpl = doc.querySelector("template");
    const nos = tpl ? [...tpl.content.childNodes] : [...doc.body.childNodes];
    for (const n of nos) {
      const copia = document.importNode(n, true);
      const scripts = copia.querySelectorAll ? [...copia.querySelectorAll("script")] : [];
      scripts.forEach(sc => sc.remove());
      h.appendChild(copia);
      for (const sc of (copia.tagName === "SCRIPT" ? [copia] : scripts)) {
        const novo = document.createElement("script");
        if (sc.src) { novo.src = sc.src; await new Promise(ok => { novo.onload = novo.onerror = ok; document.head.appendChild(novo); }); }
        else { novo.textContent = `(function(){\n${sc.textContent}\n})();`; document.head.appendChild(novo); }  // escopo próprio, como no runtime
      }
    }
  }
  return hosts.length;
};

// Texto do roteiro dentro de uma caixa com fundo (tarja, chip, faixa) menor que a tela: precisa de folga dentro dela. r e j =
// {left, right} do texto e da caixa; px = tamanho da fonte. Devolve o lado encostado ou "" (ex.: um preço
// deslizava dentro da tarja parada e o último dígito encostava na borda amarela; a câmera não tem como consertar isso)
const ENCOSTA = (r, j, px) => {
  const folga = Math.max(2, 0.06 * px);
  return r.right > j.right - folga ? "direita" : r.left < j.left + folga ? "esquerda" : "";
};

// Janela (overflow) menor que a tela que corta o texto do roteiro ou a caixa dele (chip, tarja), nos DOIS eixos. r e j =
// {left, right, top, bottom}; ox/oy = a janela corta naquele eixo; fy = folga vertical (a caixa da letra passa do desenho
// dela: 0,15 da letra para texto, 0 para caixa). Devolve os lados cortados (17/11, caso real: o chip torto acima do
// número subia além da janela e a etiqueta saía cortada em cima em ~6 cenas; antes só se via o eixo x)
const CORTE_JANELA = (r, j, W, H, ox, oy, tol, fy = 0) => {
  const out = [];
  if (ox && j.right - j.left < W - tol) {
    if (r.left < j.left - tol) out.push("esquerda");
    if (r.right > j.right + tol) out.push("direita");
  }
  if (oy && j.bottom - j.top < H - tol) {
    if (r.top < j.top - tol - fy) out.push("cima");
    if (r.bottom > j.bottom + tol + fy) out.push("baixo");
  }
  return out;
};

// Palavra do roteiro partida entre duas linhas. cs = [{c: caractere, top, h, b: id do bloco}] na ordem do texto. Devolve as
// palavras partidas (17/11, caso real: uma palavra longa saiu em duas linhas na frase letra a letra). Japonês e
// chinês quebram entre quaisquer letras e ficam de fora.
const QUEBRADAS = (cs) => {
  const letra = c => /[\p{L}\p{N}]/u.test(c) && !/[　-鿿가-힯＀-￯]/.test(c);
  const out = [];
  let palavra = "", partida = false;
  const fecha = () => { if (partida && palavra.length > 1) out.push(palavra); palavra = ""; partida = false; };
  for (let i = 0; i < cs.length; i++) {
    const a = cs[i - 1], b = cs[i];
    if (!letra(b.c) || (a && a.b !== b.b)) fecha();
    if (!letra(b.c)) continue;
    if (palavra && Math.abs(b.top - a.top) > 0.6 * Math.max(a.h, b.h, 1)) partida = true;
    palavra += b.c;
  }
  fecha();
  return [...new Set(out)];
};

const POSICIONAR = async (t) => {
  if (window.__motorMorphTls) for (const x of window.__motorMorphTls) x.tl.seek(Math.max(0, t - x.ini), false);
  else if (window.__motorMorphTl) window.__motorMorphTl.seek(t, false);
  else if (window.__motorMorphRelogio === "renderAt") await window.renderAt(t);
  else if (window.__motorMorphRelogio === "render") await window.render(t);
  if (window.__motorMorphCamera) await window.__motorMorphCamera(t);  // câmera do MOTOR MORPH por cima da cena (motion_pacotes/_comum/camera.js)
  for (const a of document.getAnimations()) { try { a.pause(); a.currentTime = t * 1000; } catch (e) { /* animação já removida */ } }
};


// MODO RÁPIDO (teste): a página vai para dentro de um canvas "layoutsubtree"; cada quadro o Chrome desenha o HTML no
// canvas (drawElementImage) e codifica na placa (WebCodecs H.264): sem foto JPEG, sem conversão no processador.
const EMBRULHAR = (w, h, alpha) => {
  const cs = getComputedStyle(document.body), ch = getComputedStyle(document.documentElement);
  const cv = document.createElement("canvas"); cv.id = "__motorMorphCv"; cv.width = w; cv.height = h; cv.setAttribute("layoutsubtree", "");
  cv.setAttribute("content", "drawable");  // Chrome 155+: o canvas declara que desenha HTML (C03 do relatório da Beta)
  cv.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;margin:0;z-index:2147483647`;
  const box = document.createElement("div"); box.id = "__motorMorphBox";
  box.setAttribute("drawable", "");  // Chrome 155+: só a caixa é marcada; os filhos não, senão viram pinturas separadas
  for (const p of cs) box.style.setProperty(p, cs.getPropertyValue(p));  // o corpo da página vira a caixa: fonte, cor, flex...
  const transparente = c => c.backgroundColor === "rgba(0, 0, 0, 0)" && c.backgroundImage === "none";
  if (alpha) box.style.background = "transparent";  // cena por cima da filmagem: o fundo é o alfa
  else if (transparente(cs)) { box.style.backgroundColor = transparente(ch) ? "#000" : ch.backgroundColor; if (!transparente(ch)) box.style.backgroundImage = ch.backgroundImage; }
  box.style.cssText += `;position:relative;left:0;top:0;width:${w}px;height:${h}px;margin:0;overflow:hidden;contain:paint;transform:translateZ(0)`;
  for (const n of [...document.body.childNodes]) if (n.nodeName !== "SCRIPT") box.appendChild(n);
  // canvas WebGL dentro do canvas "layoutsubtree" nunca é apresentado e fica congelado na 1ª pintura: no lugar dele entra
  // um espelho 2D (mesmo tamanho e estilo), copiado da placa a cada quadro (drawImage de WebGL é cópia na GPU)
  window.__motorMorphEspelhos = [];
  for (const gl of [...box.querySelectorAll("canvas")]) {
    if (gl.getContext("2d")) continue;  // é 2D (ou estava sem uso): atualiza sozinho
    const esp = document.createElement("canvas"); esp.width = gl.width; esp.height = gl.height;
    esp.style.cssText = gl.style.cssText; esp.className = gl.className;
    gl.after(esp); gl.style.visibility = "hidden";
    window.__motorMorphEspelhos.push([gl, esp]);
  }
  cv.appendChild(box); document.body.appendChild(cv);
  return true;
};
// uma pintura do canvas; se o Chrome recusar (API mudou) ou o evento não vier em 5 s, falha na hora (antes a promessa
// nunca resolvia e a espera ia até o protocolTimeout: a causa dos 345 s do C03)
const PINTAR = (cv, box, ctx) => new Promise((res, falha) => {
  const prazo = setTimeout(() => falha(new Error("o Chrome não pintou o canvas em 5 s")), 5000);
  cv.addEventListener("paint", () => {
    clearTimeout(prazo);
    try { ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawElementImage(box, 0, 0); res(); } catch (e) { falha(e); }
  }, { once: true });
  cv.requestPaint();
});
const GRAVAR_RAPIDO = async (n, fps, t0, escala, dur, alpha) => {
  const cv = document.getElementById("__motorMorphCv"), box = document.getElementById("__motorMorphBox"), ctx = cv.getContext("2d");
  let pend = [], bytes = 0, erro = null;
  const espelhos = window.__motorMorphEspelhos || [];
  const enviar = async (forca) => {
    if (!pend.length || (!forca && bytes < 4e6)) return;
    const tudo = new Uint8Array(bytes); let o = 0; for (const b of pend) { tudo.set(b, o); o += b.length; }
    pend = []; bytes = 0;
    let bin = ""; for (let i = 0; i < tudo.length; i += 0x8000) bin += String.fromCharCode.apply(null, tudo.subarray(i, i + 0x8000));
    await window.__motorMorphBloco(btoa(bin));
  };
  const guardar = (pedaco) => { const copia = new Uint8Array(pedaco.byteLength); pedaco.copyTo(copia); pend.push(copia); bytes += copia.byteLength; };
  const codificador = new VideoEncoder({ output: guardar, error: (falha) => { erro = String(falha); } });
  // cena transparente: um quadro com o dobro da altura, cor já multiplicada pelo alfa (sobre preto) em cima e o alfa em
  // cinza embaixo; o H.264 não guarda alfa e o render_gpu separa as metades na placa (um vídeo no lugar de um PNG por quadro)
  const W = cv.width, H = cv.height, pilha = alpha ? new OffscreenCanvas(W, H * 2) : null, masc = alpha ? new OffscreenCanvas(W, H) : null;
  const px = pilha && pilha.getContext("2d"), mx = masc && masc.getContext("2d");
  // união do alfa dos mesmos 5 quadros que o render_gpu usava nos PNG (onde a caixa pode ficar sem cobrir rostos): sai em
  // alfa.png, para ele não decodificar o vídeo inteiro só para decidir o lugar
  const amostras = new Set([0, 1, 2, 3, 4].map(i => Math.floor((n - 1) * i / 4)));
  const uniao = alpha ? new OffscreenCanvas(W, H) : null, ux = uniao && uniao.getContext("2d");
  if (ux) { ux.fillStyle = "#000"; ux.fillRect(0, 0, W, H); ux.globalCompositeOperation = "lighten"; }
  const config = { codec: alpha ? "avc1.640033" : "avc1.640028", width: W, height: alpha ? H * 2 : H, bitrate: alpha ? 20e6 : 16e6, framerate: fps,
    hardwareAcceleration: "prefer-hardware", latencyMode: "quality", avc: { format: "annexb" } };
  if (!(await VideoEncoder.isConfigSupported(config)).supported) throw new Error(`codificador de hardware recusou ${config.width}x${config.height}`);
  codificador.configure(config);
  const empilhar = () => {
    px.globalCompositeOperation = "source-over"; px.fillStyle = "#000"; px.fillRect(0, 0, W, H * 2); px.drawImage(cv, 0, 0);
    mx.globalCompositeOperation = "source-over"; mx.clearRect(0, 0, W, H); mx.drawImage(cv, 0, 0);
    mx.globalCompositeOperation = "source-in"; mx.fillStyle = "#fff"; mx.fillRect(0, 0, W, H);  // branco onde há desenho, na medida do alfa
    px.drawImage(masc, 0, H);
  };
  const usPorQuadro = 1e6 / fps, quadrosEntreChaves = Math.max(1, Math.round(fps * 2));  // quadro-chave a cada 2 s
  // fila do codificador cheia: espera ele soltar um quadro (evento "dequeue"), sem ficar perguntando em laço
  // (50 ms de reserva: se o codificador falhar, o evento não vem e o erro aparece no próximo quadro)
  const folga = async () => { while (!erro && codificador.encodeQueueSize > 6) await new Promise(ok => { codificador.addEventListener("dequeue", ok, { once: true }); setTimeout(ok, 50); }); };
  const pintar = () => window.__motorMorphPintar(cv, box, ctx);
  for (let q = 0; q < n; q++) {
    if (erro) throw new Error(erro);
    await window.__motorMorphPos(Math.min(dur - 0.001, t0 + (q / fps) * escala));
    for (const [gl, esp] of espelhos) { const e = esp.getContext("2d"); e.clearRect(0, 0, esp.width, esp.height); e.drawImage(gl, 0, 0); }
    await pintar();
    if (alpha) { empilhar(); if (amostras.has(q)) ux.drawImage(masc, 0, 0); }
    const quadro = new VideoFrame(alpha ? pilha : cv, { timestamp: Math.round(q * usPorQuadro), duration: Math.round(usPorQuadro) });
    try { codificador.encode(quadro, { keyFrame: q % quadrosEntreChaves === 0 }); } finally { quadro.close(); }
    await folga();
    if (q % 30 === 0) await enviar(false);
  }
  await codificador.flush(); codificador.close(); await enviar(true);
  if (erro) throw new Error(erro);
  if (!uniao) return true;
  const png = new Uint8Array(await (await uniao.convertToBlob({ type: "image/png" })).arrayBuffer());
  let bin = ""; for (let i = 0; i < png.length; i += 0x8000) bin += String.fromCharCode.apply(null, png.subarray(i, i + 0x8000));
  return btoa(bin);
};

// desfaz o EMBRULHAR (a cena não passou na conferência): tudo volta para o corpo da página como estava
const DESEMBRULHAR = () => {
  const cv = document.getElementById("__motorMorphCv"), box = document.getElementById("__motorMorphBox");
  for (const [gl, esp] of window.__motorMorphEspelhos || []) { esp.remove(); gl.style.visibility = ""; }
  window.__motorMorphEspelhos = [];
  box.removeAttribute("drawable");
  for (const n of [...box.childNodes]) document.body.insertBefore(n, cv);
  cv.remove();
};
// conferência: o quadro do meio desenhado no canvas × a foto da página de hoje (PNG), em 480x270; devolve a diferença média 0-255
const CONFERIR = async (fotoB64, t) => {
  const cv = document.getElementById("__motorMorphCv"), box = document.getElementById("__motorMorphBox"), ctx = cv.getContext("2d");
  await window.__motorMorphPos(t);
  for (const [gl, esp] of window.__motorMorphEspelhos || []) { const e = esp.getContext("2d"); e.clearRect(0, 0, esp.width, esp.height); e.drawImage(gl, 0, 0); }
  await window.__motorMorphPintar(cv, box, ctx);
  const bin = atob(fotoB64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const foto = await createImageBitmap(new Blob([u8], { type: "image/png" }));
  const px = src => { const c = new OffscreenCanvas(480, 270), x = c.getContext("2d"); x.drawImage(src, 0, 0, 480, 270); return x.getImageData(0, 0, 480, 270).data; };
  const a = px(cv), b = px(foto), S = 16, blocos = new Float64Array((480 / S) * Math.ceil(270 / S));
  let soma = 0;
  for (let y = 0; y < 270; y++) for (let x = 0; x < 480; x++) {
    const i = (y * 480 + x) * 4, aa = a[i + 3] / 255, ab = b[i + 3] / 255;
    const d = (Math.abs(a[i] * aa - b[i] * ab) + Math.abs(a[i + 1] * aa - b[i + 1] * ab) + Math.abs(a[i + 2] * aa - b[i + 2] * ab) + 255 * Math.abs(aa - ab)) / 3;
    soma += d; blocos[Math.floor(y / S) * (480 / S) + Math.floor(x / S)] += d / (S * S);
  }
  return { media: soma / (480 * 270), bloco: Math.max(...blocos) };  // um erro grande numa área pequena some na média
};
let blocoFd = null;
// vereditos do modo rápido por modelo de cena (cache/motor_html_rapido.json): reprovado não paga a conferência de novo
const arqVereditos = path.join(process.env.MOTOR_MORPH_DADOS || fileURLToPath(new URL("..", import.meta.url)), "cache", "motor_html_rapido.json");
let vereditos = {};
try { vereditos = JSON.parse(fs.readFileSync(arqVereditos, "utf8")); } catch { /* primeira vez */ }
const navegadorVersao = await navegador.version();
const anotar = (chave, ok) => {
  let atual = {};
  try { atual = JSON.parse(fs.readFileSync(arqVereditos, "utf8")); } catch { /* primeira vez */ }
  atual[chave] = ok; vereditos[chave] = ok;
  fs.mkdirSync(path.dirname(arqVereditos), { recursive: true });
  const tmp = `${arqVereditos}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(atual, null, 1)); fs.renameSync(tmp, arqVereditos);
};
const pagina = await navegador.newPage();
// vídeo em outro idioma: os textos fixos das cenas (escritos em português no HTML) saem no idioma do roteiro
if (job.rotulos && Object.keys(job.rotulos).length) await pagina.evaluateOnNewDocument(instalarRotulos, job.rotulos);
await pagina.exposeFunction("__motorMorphBloco", b64 => { fs.writeSync(blocoFd, Buffer.from(b64, "base64")); });
pagina.on("pageerror", e => console.error("erro na cena:", descreverErro(e).slice(0, 300)));
let falhas = 0;
for (const c of job.cenas) {
 try {
  const w = c.largura || 1920, h = c.altura || 1080;
  await pagina.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  // dados do MOTOR MORPH (textos do roteiro, paleta, duração, formato) chegam antes de qualquer script da cena
  const durDado = c.acelerar === false ? c.quadros / FPS : Math.max(c.quadros / FPS, relogioProprio(c.html) ? DUR_PROJETO : 0);
  const dados = { ...(c.dados || {}), largura: w, altura: h, dur: durDado, fps: FPS, alpha: !!(c.alpha || (c.dados && c.dados.alpha)) };
  const injecao = await pagina.evaluateOnNewDocument(`window.MOTOR_MORPH = ${JSON.stringify(dados)};`);
  if (c.conferir) await pagina.evaluateOnNewDocument(() => {  // validador: anota o tamanho real do texto desenhado em canvas 2D
    window.__motorMorphCanvas = [];
    for (const nome of ["fillText", "strokeText"]) {
      const orig = CanvasRenderingContext2D.prototype[nome];
      CanvasRenderingContext2D.prototype[nome] = function (s, ...r) {
        try {
          const m = this.getTransform(), cv = this.canvas, rect = cv.getBoundingClientRect ? cv.getBoundingClientRect() : null;
          const css = rect && cv.width ? rect.width / cv.width : 1;
          const px = parseFloat((this.font.match(/([\d.]+)px/) || [0, 0])[1]) * Math.hypot(m.a, m.b) * css;
          if (window.__motorMorphCanvas.length < 4000) window.__motorMorphCanvas.push([String(s), px]);
        } catch (e) { /* medir nunca pode quebrar a cena */ }
        return orig.call(this, s, ...r);
      };
    }
  });
  const url = c.raiz ? (await servidor(c.raiz)) + "/" + path.relative(path.resolve(c.raiz), path.resolve(c.html)).split(path.sep).map(encodeURIComponent).join("/")
    + (c.consulta ? "?" + c.consulta : "")
    : pathToFileURL(c.html).href;
  await pagina.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });
  await pagina.removeScriptToEvaluateOnNewDocument(injecao.identifier);
  const subs = await pagina.evaluate(MONTAR_SUBCOMPOSICOES);
  await pagina.waitForFunction(RELOGIO, { timeout: c.espera_ms || 120000, polling: 100 });  // WebGL/texturas podem demorar
  const relogio = await pagina.evaluate(RELOGIO);
  if (c.dados?.camera) {  // a dinâmica é pessoal (fica fora do git): sem o arquivo, a cena fica com a estática
    for (const rel of ["../motion_pacotes/pessoal.3d-educativo/assets/camera_dinamica.js", "../motion_pacotes/_comum/camera.js"]) {
      const arq = fileURLToPath(new URL(rel, import.meta.url));
      if (fs.existsSync(arq)) await pagina.addScriptTag({ path: arq });
    }
  }
  await pagina.evaluate(() => Promise.race([document.fonts ? document.fonts.ready : null, new Promise(r => setTimeout(r, 5000))]));  // fontes da web: no máximo 5 s
  if (c.alpha) await pagina.addStyleTag({ content: "html,body{background:transparent!important}" });
  // validador: cena "sobre a filmagem" gravada sobre um fundo que imita filmagem, para conferir legibilidade
  if (c.fundo_teste) await pagina.addStyleTag({ content: "html{min-height:100vh;background:linear-gradient(160deg,#6d8fa8 0%,#2f4a5c 45%,#8a6f4e 100%)!important}body{min-height:100vh}" });
  let info;
  if (relogio === "gsap") {
    await pagina.evaluate(`window.TROCAR_TEXTOS = ${TROCAR_TEXTOS.toString()}`);
    await pagina.evaluate(`window.PREENCHER = ${PREENCHER.toString()}`);
    await pagina.evaluate(() => {  // mede o texto na posição final da animação (as letras já estão no lugar)
      const r = document.querySelector("#root"), tl = r && window.__timelines && window.__timelines[r.dataset.compositionId];
      if (tl) tl.seek(Math.max(0, tl.duration() - 0.05), false);
    });
    info = await pagina.evaluate((textos, slots) => {
      const raiz = document.querySelector("[data-composition-id]") || document.querySelector("#root"), id = raiz && raiz.dataset.compositionId;
      const tl = (id && window.__timelines[id]) || Object.values(window.__timelines)[0];
      window.__motorMorphTl = tl;
      // composição com subcomposições: todas as timelines andam juntas, cada uma a partir do seu data-start
      const outras = Object.entries(window.__timelines).filter(([k, x]) => x !== tl);
      if (outras.length) {
        window.__motorMorphTls = [{ tl, ini: 0 }, ...outras.map(([k, x]) => {
          const h = document.querySelector(`[data-composition-id="${k}"]`)?.closest("[data-composition-src]") || document.querySelector(`[data-composition-id="${k}"]`);
          return { tl: x, ini: parseFloat(h?.getAttribute("data-start") || "0") };
        })];
      }
      const durTotal = Math.max(tl ? tl.duration() : 0, ...(window.__motorMorphTls || []).map(x => x.ini + x.tl.duration()));
      return { id, dur: durTotal || parseFloat(raiz?.dataset.duration || "0"),
               textos: slots ? window.PREENCHER(slots) : textos.length ? window.TROCAR_TEXTOS(textos) : 0 };
    }, c.textos || [], c.slots || null);
  } else {
    info = await pagina.evaluate(r => {
      window.__motorMorphRelogio = r;
      return { dur: r === "renderAt" ? (window.DEMO && window.DEMO.duration) || 0 : window.DUR || 0, textos: 0 };
    }, relogio);
    info.dur = info.dur || c.dur_template || c.quadros / FPS;
  }
  if (!info.dur) throw new Error(`cena sem duração: ${c.html} ${await pagina.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(window.__timelines || {}).map(([k, x]) => [k, x.duration()]))))} subs=${subs}`);
  // cena de produção: mais curta que o modelo acelera, mais longa segura o fim; trecho de demonstração (acelerar=false)
  // roda em tempo real a partir de inicio_s
  const n = c.quadros, durCena = n / FPS, t0 = c.inicio_s || 0;
  const escala = c.acelerar === false ? 1 : Math.max(1, (info.dur - t0) / durCena);
  // o veredito vale para este modelo, neste modo (por cima da filmagem ou tela inteira) e neste Chrome
  const chave = `${path.resolve(c.html)}|${c.alpha ? "alfa" : "opaca"}|${(navegadorVersao || "").trim()}`;
  // cena transparente só vira vídeo empilhado (rgba.mp4) quando quem pediu sabe ler (video_alfa: render_gpu); moldura,
  // transição de pacote e a apresentação leem PNG
  const versaoChrome = (navegadorVersao || "").trim(), chaveChrome = `chrome|${versaoChrome}`;  // API falhou uma vez: vale para toda cena deste Chrome
  let motivoLento = c.alpha && !c.video_alfa ? null : process.env.MOTOR_MORPH_SEM_RAPIDO ? "modo rápido desligado (MOTOR_MORPH_SEM_RAPIDO)"
    : vereditos[chaveChrome] === false ? `o modo rápido não funciona neste Chrome (${versaoChrome}), medido antes`
    : vereditos[chave] === false ? "esta cena já reprovou na conferência do modo rápido neste Chrome" : null;
  let rapido = (!c.alpha || !!c.video_alfa) && !process.env.MOTOR_MORPH_SEM_RAPIDO && vereditos[chave] !== false && vereditos[chaveChrome] !== false
    && await pagina.evaluate(() => typeof VideoEncoder === "function" && typeof CanvasRenderingContext2D.prototype.drawElementImage === "function");
  if (!rapido && !motivoLento && (!c.alpha || c.video_alfa)) motivoLento = "este Chrome não tem a pintura de HTML no canvas (drawElementImage/VideoEncoder)";
  let enc = c.alpha || rapido ? null : codificador(c.destino, w, h);
  if (c.alpha) {  // pasta da cena transparente: sai o que outra rodada deixou (PNG de um caminho ou rgba.mp4 do outro)
    fs.mkdirSync(c.destino, { recursive: true });
    for (const a of fs.readdirSync(c.destino)) if (a.endsWith(".png") || a.startsWith("rgba.mp4")) fs.rmSync(path.join(c.destino, a), { force: true });  // alfa.png também
  }
  const saida = c.alpha ? path.join(c.destino, "rgba.mp4") : c.destino;  // gravação rápida da cena transparente: um vídeo empilhado
  await pagina.evaluate(`window.__motorMorphPos = ${POSICIONAR.toString()}; window.__motorMorphEncosta = ${ENCOSTA.toString()}; window.__motorMorphCorte = ${CORTE_JANELA.toString()}; window.__motorMorphQuebradas = ${QUEBRADAS.toString()}`);
  await pagina.evaluate((a, b) => { window.__motorMorphTrecho = [a, b]; }, t0, t0 + durCena * escala);  // o trecho da timeline que o plano mostra: a câmera mede o texto nele
  let fora = null, pequenos = null, reserva = null;
  if (c.conferir && c.reservar) {  // validador: o assunto do plano (alvo da lente do kit) não entra na área da personagem
    const R = c.reservar;
    reserva = [];
    for (const f of [.1, .3, .5, .7, .9]) {
      const t = Math.min(info.dur - 0.001, t0 + (n / FPS) * escala * f);
      await pagina.evaluate(t => window.__motorMorphPos(t), t);
      const b = await pagina.evaluate(() => window.__motorMorphAlvoTela || null);
      if (!b) break;  // cena sem a lente do kit: não dá para medir
      const ix = Math.max(0, Math.min(b[2], R.x + R.w) - Math.max(b[0], R.x)), iy = Math.max(0, Math.min(b[3], R.y + R.h) - Math.max(b[1], R.y));
      // shortcut: só o alvo da lente conta, e plano que enquadra o palco inteiro (alvo > 90% da largura) fica de fora
      if (b[2] - b[0] < .9 && ix * iy > .15 * R.w * R.h) reserva.push(`o assunto do plano entra na área reservada da personagem aos ${(f * n / FPS).toFixed(1)} s`);
    }
  }
  if (c.conferir) {  // validador: com a cena montada (meio da duração), algum texto passou da borda ou ficou pequeno?
    await pagina.evaluate(() => { if (window.__motorMorphCanvas) window.__motorMorphCanvas.length = 0; });
    await pagina.evaluate(t => window.__motorMorphPos(t), Math.min(info.dur - 0.001, t0 + (n / FPS) * escala * 0.6));
    const textosRoteiro = [];  // só o texto que veio do roteiro é medido (decoração do estilo pode ser miúda)
    (function junta(v) { if (typeof v === "string") textosRoteiro.push(v.toLowerCase()); else if (v && typeof v === "object") Object.values(v).forEach(junta); })(c.dados?.campos);
    pequenos = await pagina.evaluate((campos) => {
      const W = innerWidth, H = innerHeight, base = Math.min(W, H) / 1080, out = [];
      for (const el of document.querySelectorAll("body *")) {
        if (["SCRIPT", "STYLE"].includes(el.tagName)) continue;
        const proprio = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
        if (proprio.length < 3 || !campos.some(f => f.includes(proprio.toLowerCase()))) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || cs.display === "none" || parseFloat(cs.opacity) < 0.05) continue;
        let esc = 1;  // escala de câmera/transformações acumuladas até a tela
        if (el instanceof SVGGraphicsElement && el.getScreenCTM()) { const m = el.getScreenCTM(); esc = Math.hypot(m.a, m.b); }
        else for (let p = el; p && p.nodeType === 1; p = p.parentElement) { const tf = getComputedStyle(p).transform; if (tf && tf !== "none") { const m = new DOMMatrix(tf); esc *= Math.hypot(m.a, m.b); } }
        const px = parseFloat(cs.fontSize) * esc / base;
        if (px < 40) out.push(`"${proprio.slice(0, 30)}" com ${Math.round(px)} px (mínimo 40 a 1080)`);
        const rg = document.createRange(); rg.selectNodeContents(el);
        const r = rg.getBoundingClientRect(), m = Math.min(W, H) * 0.025;  // margem mínima: 2,5% do lado menor
        if (r.width > 1 && r.right > 0 && r.left < W && (r.left < m || r.right > W - m))
          out.push(`"${proprio.slice(0, 30)}" encostado na borda (x ${Math.round(r.left)}–${Math.round(r.right)} de ${W})`);
      }
      const vistos = new Set();  // texto desenhado em canvas 2D no quadro medido
      for (const [s, px0] of window.__motorMorphCanvas || []) {
        const t = s.trim(), px = px0 / base;
        if (t.length < 3 || px <= 0 || vistos.has(t) || !campos.some(f => f.includes(t.toLowerCase()))) continue;
        vistos.add(t);
        if (px < 40) out.push(`"${t.slice(0, 30)}" (canvas) com ${Math.round(px)} px (mínimo 40 a 1080)`);
      }
      return out.slice(0, 8);
    }, textosRoteiro);
    fora = [];  // medido no meio (0,6) e perto do fim (0,9) do plano: a deriva contínua só aparece no fim
    for (const k of [0.6, 0.9]) {
    await pagina.evaluate(t => window.__motorMorphPos(t), Math.min(info.dur - 0.001, t0 + (n / FPS) * escala * k));
    fora.push(...await pagina.evaluate((campos) => {
      const W = innerWidth, H = innerHeight, tol = 2, out = [];
      for (const el of document.querySelectorAll("body *")) {
        if (["SCRIPT", "STYLE"].includes(el.tagName) || el.closest("svg defs")) continue;
        const proprio = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
        if (!proprio) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || cs.display === "none" || parseFloat(cs.opacity) < 0.05) continue;
        const rg = document.createRange(); rg.selectNodeContents(el);
        const r = rg.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        if (r.left < -tol || r.top < -tol || r.right > W + tol || r.bottom > H + tol)
          out.push(`"${el.textContent.trim().slice(0, 30)}" em x ${Math.round(r.left)}–${Math.round(r.right)}, y ${Math.round(r.top)}–${Math.round(r.bottom)} (tela ${W}x${H})`);
        // texto do roteiro dentro de uma janela (overflow) menor que a tela e que já passou dela para o lado: a palavra perde
        // a ponta. É o texto que continua deslizando ou crescendo dentro da janela depois de montado (14/11, caso real)
        if (proprio.length >= 3 && campos.some(f => f.includes(proprio.toLowerCase()))) {
          // a caixa do texto (chip, tarja: o primeiro com fundo, menor que a tela) também não pode ser cortada pela janela
          let caixa = null;
          for (let p = el; p && p !== document.documentElement && !caixa; p = p.parentElement) {
            const pc = getComputedStyle(p), b = p.getBoundingClientRect();
            if ((pc.backgroundImage !== "none" || !/^(transparent|rgba\(.*,\s*0\))$/.test(pc.backgroundColor)) && b.width < W - tol) caixa = { el: p, r: b };
          }
          for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
            const pc = getComputedStyle(p), ox = pc.overflowX !== "visible", oy = pc.overflowY !== "visible";
            if (!ox && !oy) continue;
            const j = p.getBoundingClientRect();
            if (j.width >= W - tol && j.height >= H - tol) break;  // a janela é a própria tela: isso é o "fora da tela" acima
            const lados = window.__motorMorphCorte(r, j, W, H, ox, oy, 2 * tol, 0.15 * parseFloat(cs.fontSize));
            const lc = caixa && p.contains(caixa.el) && p !== caixa.el ? window.__motorMorphCorte(caixa.r, j, W, H, ox, oy, 2 * tol) : [];
            if (lados.length || lc.length) {
              out.push(`"${proprio.slice(0, 30)}" ${lados.length ? "cortado" : "com a caixa cortada"} pela janela (${[...new Set([...lados, ...lc])].join(", ")}) em x ${Math.round(j.left)}–${Math.round(j.right)}, y ${Math.round(j.top)}–${Math.round(j.bottom)}: a janela tem de caber o texto e a caixa inteiros (giro e deriva incluídos); o movimento contínuo vai na janela, não no texto dentro dela`);
              break;
            }
          }
        }
        if (proprio.length >= 3 && campos.some(f => f.includes(proprio.toLowerCase())))
          // começa no próprio elemento: a tarja que É o texto (com a folga dela) é a caixa; antes media a tarja contra o
          // papel de baixo e acusava "encostado" o título da lista que sai de propósito pela borda do papel (caso real, 18/11)
          for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
            const pc = getComputedStyle(p), fundo =pc.backgroundImage !== "none" || !/^(transparent|rgba\(.*,\s*0\))$/.test(pc.backgroundColor);
            if (!fundo) continue;
            const j = p.getBoundingClientRect();
            if (j.width >= W - tol) break;  // o fundo da própria cena: não é caixa
            const lado = window.__motorMorphEncosta(r, j, parseFloat(cs.fontSize));
            if (lado) out.push(`"${proprio.slice(0, 30)}" encostado na borda ${lado} da caixa em x ${Math.round(j.left)}–${Math.round(j.right)} (o texto vai de ${Math.round(r.left)} a ${Math.round(r.right)}): o movimento contínuo vai na caixa, não no texto dentro dela`);
            break;
          }
      }
      return out.slice(0, 8);
    }, textosRoteiro));
    }
    fora.push(...await pagina.evaluate((campos) => {  // palavra do roteiro partida entre linhas (também a separada letra a letra)
      const cs = [], blocos = new Map();
      const bloco = n => { let e = n.parentElement; while (e && getComputedStyle(e).display.startsWith("inline")) e = e.parentElement; if (!blocos.has(e)) blocos.set(e, blocos.size); return blocos.get(e); };
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const pe = n.parentElement;
        if (!pe || ["SCRIPT", "STYLE"].includes(pe.tagName) || pe.closest("svg defs")) continue;
        const cs0 = getComputedStyle(pe);
        if (cs0.visibility === "hidden" || cs0.display === "none") continue;
        const b = bloco(n), s = n.textContent;
        for (let i = 0; i < s.length; i++) {
          const rg = document.createRange(); rg.setStart(n, i); rg.setEnd(n, i + 1);
          const q = rg.getBoundingClientRect();
          cs.push({ c: s[i], top: q.top + q.height / 2, h: q.height, b });
        }
      }
      return window.__motorMorphQuebradas(cs).filter(p => campos.some(f => f.includes(p.toLowerCase())))
        .map(p => `palavra "${p.slice(0, 30)}" partida entre duas linhas: a palavra não pode quebrar no meio (diminua a letra até ela caber inteira na linha)`);
    }, textosRoteiro));
    fora = [...new Set(fora)].slice(0, 8);
  }
  let difRapido = null;
  if (rapido) {
    const bruto = saida + ".h264";
    blocoFd = fs.openSync(bruto, "w");
    try {
      await pagina.evaluate(`window.__motorMorphEmbrulhar = ${EMBRULHAR.toString()}; window.__motorMorphGravar = ${GRAVAR_RAPIDO.toString()}; window.__motorMorphPintar = ${PINTAR.toString()}`);
      // conferência antes de gravar: foto da página no meio da cena × o mesmo quadro desenhado no canvas
      // 3 quadros (25/50/75%): reprova se a média passar de 4 ou se QUALQUER bloco de 16 px passar de 12 (0-255);
      // calibrado em 05/11 em 34 pacotes: cena fiel fica abaixo de 6 por bloco; cor perdida em texto passa de 20
      const tempos = [0.25, 0.5, 0.75].map(k => Math.min(info.dur - 0.001, t0 + (n / FPS) * escala * k));
      const fotos = [];
      for (const t of tempos) {
        await pagina.evaluate(t => window.__motorMorphPos(t), t);
        fotos.push(Buffer.from(await pagina.screenshot({ type: "png", omitBackground: !!c.alpha })).toString("base64"));  // a versão nova devolve Uint8Array
      }
      await pagina.evaluate((w, h, a) => window.__motorMorphEmbrulhar(w, h, a), w, h, !!c.alpha);
      await pagina.evaluate(`window.__motorMorphDesembrulhar = ${DESEMBRULHAR.toString()}; window.__motorMorphConferir = ${CONFERIR.toString()}`);
      difRapido = { media: 0, bloco: 0 };
      for (let k = 0; k < tempos.length; k++) {
        // 15 s no máximo: se o Chrome mudar a API de desenho, a pintura nunca chega e antes se esperavam 300 s (C03 da Beta)
        const d = await Promise.race([pagina.evaluate((f, t) => window.__motorMorphConferir(f, t), fotos[k], tempos[k]),
          new Promise((_, nao) => setTimeout(() => nao(new Error("conferência do modo rápido sem resposta em 15 s")), 15000))]);
        difRapido = { media: Math.max(difRapido.media, +d.media.toFixed(2)), bloco: Math.max(difRapido.bloco, +d.bloco.toFixed(1)) };
      }
      const aprovado = !(difRapido.media > 4 || difRapido.bloco > 12);
      anotar(chave, aprovado);
      if (!aprovado) {
        motivoLento = `no modo rápido a cena saiu diferente da página (diferença ${difRapido.media} na média e ${difRapido.bloco} num bloco; limite 4 e 12)`;
        await pagina.evaluate(() => window.__motorMorphDesembrulhar()); throw new Error("NAO_CONFERE");
      }
      const uniaoAlfa = await pagina.evaluate((n, fps, t0, escala, dur, a) => window.__motorMorphGravar(n, fps, t0, escala, dur, a), n, FPS, t0, escala, info.dur, !!c.alpha);
      if (c.alpha) fs.writeFileSync(path.join(c.destino, "alfa.png"), Buffer.from(uniaoAlfa, "base64"));
    } catch (e) {  // não conferiu ou falhou no meio: a cena volta inteira para o caminho de sempre (foto por quadro)
      fs.closeSync(blocoFd); blocoFd = null; fs.rmSync(bruto, { force: true });
      if (!String(e.message || e).includes("NAO_CONFERE")) {
        console.error(`modo rápido falhou na cena ${redigir(path.basename(c.destino))}: ${descreverErro(e).slice(0, 200)}`);
        motivoLento = `o modo rápido falhou neste Chrome (${redigir(versaoChrome)}): ${descreverErro(e).slice(0, 160)}`;
        // a pintura HTML no canvas é que quebrou (API do Chrome mudou): nenhuma cena deste Chrome tenta de novo
        if (/drawElementImage|drawable|não pintou/i.test(String(e.message || e))) anotar(chaveChrome, false);
        await pagina.evaluate(() => { if (document.getElementById("__motorMorphCv") && window.__motorMorphDesembrulhar) window.__motorMorphDesembrulhar(); }).catch(() => {});
      }
      rapido = false; enc = c.alpha ? null : codificador(c.destino, w, h);
    } finally { if (blocoFd !== null) { fs.closeSync(blocoFd); blocoFd = null; } }
  }
  if (rapido) {
    const bruto = saida + ".h264";
    const { spawnSync } = await import("node:child_process");
    const r = spawnSync(job.ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-f", "h264", "-r", String(FPS), "-i", bruto, "-c", "copy",
      "-bsf:v", "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0", "-r", String(FPS), saida]);
    fs.unlinkSync(bruto);
    if (r.status !== 0) throw new Error("embalar MP4 falhou: " + redigir(r.stderr).slice(-300));
  }
  for (let q = 0; q < (rapido ? 0 : n); q++) {
    const t = Math.min(info.dur - 0.001, t0 + (q / FPS) * escala);
    await pagina.evaluate(t => window.__motorMorphPos(t), t);  // sem retorno: a timeline não é serializável
    if (c.alpha) await pagina.screenshot({ path: path.join(c.destino, `f${String(q).padStart(5, "0")}.png`), omitBackground: true, type: "png" });
    else await enc.escrever(await pagina.screenshot({ type: "jpeg", quality: 92, optimizeForSpeed: true }));
  }
  if (enc) await enc.fechar();
  console.log(JSON.stringify({ ok: c.destino, quadros: n, rapido, motivo_lento: rapido ? null : motivoLento, conferencia: difRapido, relogio, dur_template: info.dur, textos_trocados: info.textos, fora_da_tela: fora, texto_pequeno: pequenos, reserva }));
 } catch (e) {  // uma cena com defeito não derruba o lote: registra e segue (a produção confere cada arquivo depois)
  falhas++;
  console.log(JSON.stringify({ falhou: c.destino, erro: descreverErro(e) }));
 }
}
await navegador.close();
process.exit(falhas ? 3 : 0);  // servidores locais ainda abertos não seguram o processo
