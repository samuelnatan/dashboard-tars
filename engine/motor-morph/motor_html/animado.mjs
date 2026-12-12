// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// Vídeo 100% animado do MOTOR MORPH (motor "História de palito"): a página do motor desenha cada quadro em WebGL num Chrome sem
// janela COM A PLACA (ANGLE d3d11) e codifica o vídeo no próprio navegador (WebCodecs). Só o codificador da placa é aceito
// (AMF na AMD, NVENC na NVIDIA): sem ele a gravação falha em vez de cair no processador.
//   node animado.mjs <projeto> info | conferir [de ate] | enquadramento [de ate] | eventos
//   node animado.mjs <projeto> quadros <t1,t2,...> [escala]      → PNGs em <projeto>/.suite/quadros/
//   node animado.mjs <projeto> gravar [saida.h264] [fps]
// <projeto>/.suite/local.json = {chrome, motor, pagina}, gravado por motor_morph/nucleo/animado.py.
// Saída: uma linha JSON no stdout; o andamento da gravação sai no stderr ("PROGRESS quadro total segundos").
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { criarPerfil, apagarNoFim } from "./perfil.mjs";

const [proj, acao, ...resto] = process.argv.slice(2);
const PROJ = path.resolve(proj || ".");
const local = JSON.parse(fs.readFileSync(path.join(PROJ, ".suite", "local.json"), "utf8").replace(/^﻿/, ""));
// a página é servida na raiz: primeiro o que é do projeto (project.json, cenas, narração), depois o motor, depois a página
const RAIZES = [PROJ, path.resolve(local.motor), path.resolve(local.pagina)];
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".png": "image/png",
  ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ttf": "font/ttf", ".wav": "audio/wav" };
let destino = path.join(PROJ, "out", "video.h264");

const servidor = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  let p;
  try { p = decodeURIComponent(url.pathname).replace(/^\/+/, ""); } catch { res.writeHead(400); return res.end(); }
  if (req.method === "POST" && /^append\/[\w-]+$/.test(p)) {  // pedaços do vídeo, na ordem; o primeiro zera o arquivo
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    const f = fs.createWriteStream(destino, { flags: url.searchParams.get("reset") ? "w" : "a" });
    req.pipe(f); f.on("finish", () => { res.writeHead(200); res.end("ok"); });
    f.on("error", e => { res.writeHead(500); res.end(e.code || String(e)); });
    return;
  }
  for (const raiz of RAIZES) {
    const arq = path.resolve(raiz, p);
    if (!arq.startsWith(raiz + path.sep) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) continue;
    res.writeHead(200, { "Content-Type": MIME[path.extname(arq).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" });
    return fs.createReadStream(arq).on("error", () => res.end()).pipe(res);
  }
  res.writeHead(404); res.end();
});
await new Promise(ok => servidor.listen(0, "127.0.0.1", ok));

// só o codificador da placa: o motor tenta hardware → sem preferência → processador e configura o primeiro aceito
const SO_PLACA = () => {
  if (!globalThis.VideoEncoder) return;
  const ok = VideoEncoder.isConfigSupported.bind(VideoEncoder);
  VideoEncoder.isConfigSupported = async c => c?.hardwareAcceleration === "prefer-hardware" ? ok(c) : { supported: false, config: c };
  const conf = VideoEncoder.prototype.configure;
  VideoEncoder.prototype.configure = function (c) {
    if (c?.hardwareAcceleration !== "prefer-hardware") throw new Error("SEM_CODIFICADOR_DA_PLACA: o navegador não aceitou o codificador da placa para " + c?.width + "x" + c?.height);
    return conf.call(this, c);
  };
};

let saida = {}, nav = null;
const num = x => (x == null || x === "" ? null : +x);
try {
  const perfil = criarPerfil();  // na pasta de dados do MOTOR MORPH, nunca na temporária do Windows
  nav = await puppeteer.launch({ userDataDir: perfil, executablePath: local.chrome, headless: true, protocolTimeout: 0,
    args: ["--use-angle=d3d11", "--enable-gpu-rasterization", "--ignore-gpu-blocklist", "--enable-zero-copy",
           "--force-device-scale-factor=1", "--hide-scrollbars", "--mute-audio", "--window-size=1920,1080"] }).finally(() => apagarNoFim(perfil));
  const pg = await nav.newPage();
  const logs = [];
  pg.on("console", m => { const t = m.text(); if (t.startsWith("PROGRESS")) process.stderr.write(t + "\n"); else if (m.type() === "error") logs.push(t.slice(0, 400)); });
  pg.on("pageerror", e => logs.push("erro na página: " + String(e.message || e).slice(0, 400)));
  await pg.evaluateOnNewDocument(SO_PLACA);
  const resposta = await pg.goto(`http://127.0.0.1:${servidor.address().port}/palito.html`, { waitUntil: "load" });
  if (!resposta?.ok()) throw new Error("a página do motor não foi achada em " + local.pagina);
  await pg.waitForFunction("window.pronta === true", { timeout: 180000, polling: 200 });
  const placa = await pg.evaluate(() => { const g = document.createElement("canvas").getContext("webgl2"); const e = g && g.getExtension("WEBGL_debug_renderer_info"); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : "?"; });
  if (/swiftshader|llvmpipe|software|basic render/i.test(placa)) throw new Error("SEM_PLACA: o navegador desenhou no processador (" + placa + ")");
  const falha = await pg.evaluate(() => window.falhaAoAbrir || null);
  if (falha) throw new Error("a página do motor não abriu: " + falha);
  if (acao === "info") saida = await pg.evaluate(() => window.suite.info());
  else if (acao === "conferir") saida = { varredura: await pg.evaluate((a, b) => window.suite.varrer(4, a, b), num(resto[0]), num(resto[1])), planos: (await pg.evaluate(() => window.suite.info())).planos.length };
  else if (acao === "enquadramento") saida = { enquadramento: await pg.evaluate((a, b) => window.suite.enquadramento(a, b), num(resto[0]), num(resto[1])) };
  else if (acao === "eventos") saida = { eventos: await pg.evaluate(() => window.suite.eventos()) };
  else if (acao === "quadros") {
    const ts = String(resto[0] || "").split(",").map(Number).filter(x => isFinite(x));
    const imgs = await pg.evaluate((t, e) => window.suite.quadros(t, e), ts, +(resto[1] || 0.5));
    const pasta = path.join(PROJ, ".suite", "quadros");
    fs.mkdirSync(pasta, { recursive: true });
    saida = { quadros: imgs.map((d, i) => {
      if (!d) return { t: ts[i], erro: "a cena deu erro neste instante (veja conferir)" };
      const f = path.join(pasta, `t${ts[i].toFixed(2)}.png`);
      fs.writeFileSync(f, Buffer.from(d.split(",")[1], "base64"));
      return { t: ts[i], arquivo: f };
    }) };
  } else if (acao === "gravar") {
    if (resto[0]) destino = path.resolve(resto[0]);
    saida = { ...(await pg.evaluate(fps => window.suite.gravar(fps), +(resto[1] || 30))), arquivo: destino };
  } else throw new Error("ação desconhecida: " + acao);
  // avisos do motor ('say miss', 'cue miss', nome que não existe) e erros das cenas, mais o que o navegador reclamou
  saida.avisos = [...(await pg.evaluate(() => window.suite.erros())).map(e => `${e.nivel}: ${e.texto}`), ...logs].slice(0, 80);
  saida.placa = placa;
} catch (e) {
  saida = { falhou: String(e.message || e) };
} finally {
  await nav?.close().catch(() => {});
  servidor.close();
}
console.log(JSON.stringify(saida));
process.exit(saida.falhou ? 1 : 0);
