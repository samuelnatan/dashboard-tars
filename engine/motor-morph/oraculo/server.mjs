// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const types = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', ttf: 'font/ttf', webp: 'image/webp' };
const port = Number(process.argv[2] ?? 4173);
const motor_morph = String(Number(process.argv[3] ?? 4330));  // porta do MOTOR MORPH que pode pedir os dados (web/levar.js)

createServer(async (request, response) => {
  response.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Cache-Control', 'no-store');
  try {
    // pedido com endereço malformado derrubava o servidor; agora é só 404
    const path = new URL(request.url, 'http://localhost').pathname;
    if (path === '/motor_morph-porta') { response.setHeader('Content-Type', 'text/plain'); response.end(motor_morph); return; }
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (!/^[\w-]+\.(html|css|js|ttf|webp)$/.test(file)) throw new Error('fora da lista');
    const contents = await readFile(new URL('./web/' + file, import.meta.url));
    response.setHeader('Content-Type', types[file.split('.').at(-1)]);
    response.end(contents);
  } catch {
    response.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', () => console.log('Oráculo em http://127.0.0.1:' + port));
