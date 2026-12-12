// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// Servidor local por pasta-raiz: demos carregam módulos e texturas por caminho absoluto ("/demos/…", "/core/…") e não
// abrem como file://. Só escuta em 127.0.0.1, só GET/HEAD, e só serve o que, pelo caminho REAL, está dentro da raiz
// (nada de pasta irmã com o mesmo começo de nome, "..\" codificado ou junção apontando para fora).
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";

const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".gif": "image/gif",
  ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf", ".wav": "audio/wav", ".mp3": "audio/mpeg",
  ".mp4": "video/mp4", ".webm": "video/webm", ".glsl": "text/plain", ".frag": "text/plain", ".vert": "text/plain", ".wasm": "application/wasm" };

export function dentroDaRaiz(raizReal, rel) {
  let arq;
  try { arq = fs.realpathSync(path.resolve(raizReal, "." + rel)); } catch { return null; }
  if (arq !== raizReal && !arq.startsWith(raizReal.endsWith(path.sep) ? raizReal : raizReal + path.sep)) return null;
  return fs.statSync(arq).isDirectory() ? null : arq;
}

const servidores = new Map();
export async function servidor(raiz) {
  const raizReal = fs.realpathSync(path.resolve(raiz));
  if (servidores.has(raizReal)) return servidores.get(raizReal);
  const srv = http.createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { res.writeHead(400); return res.end(); }
    const arq = dentroDaRaiz(raizReal, rel);
    if (!arq) {
      // fonte que o repositório não distribui (licença à parte): fonte livre de reserva, para o demo não travar
      const ext = path.extname(rel).toLowerCase();
      if ([".ttf", ".otf", ".woff", ".woff2"].includes(ext)) {
        // Inter para tudo: a fonte chinesa de reserva quebra o opentype.js de alguns demos; texto chinês em HTML cai na fonte do Windows
        const reserva = path.join(process.env.MOTOR_MORPH_DADOS || fileURLToPath(new URL("..", import.meta.url)), "cache", "fontes_reserva", "latin.ttf");
        if (fs.existsSync(reserva)) { console.error("fonte reserva na cena:", rel); res.writeHead(200, { "Content-Type": "font/ttf" }); return fs.createReadStream(reserva).pipe(res); }
      }
      console.error("faltando na cena:", rel); res.writeHead(404); return res.end();
    }
    // sem Access-Control-Allow-Origin: a cena é da mesma origem; outro site aberto no navegador não lê estes arquivos
    res.writeHead(200, { "Content-Type": TIPOS[path.extname(arq).toLowerCase()] || "application/octet-stream" });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(arq).pipe(res);
  });
  await new Promise(ok => srv.listen(0, "127.0.0.1", ok));
  srv.unref();
  const base = `http://127.0.0.1:${srv.address().port}`;
  servidores.set(raizReal, base);
  return base;
}
