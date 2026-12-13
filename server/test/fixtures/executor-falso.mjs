// Executor falso para os testes: fala o protocolo real da fila (HTTP + token), sem motor nem FFmpeg.
// O cenário vem de EXECUTOR_CENARIO (arquivo JSON, relido a cada lançamento): { modo, ... }.
//   ok       reivindica, bate o coração e conclui com um relatório válido
//   sumir    reivindica e morre sem avisar (SamPC desligado no meio do render)
//   invalido conclui com um arquivo sem áudio (deve ser reprovado)
//   lento    reivindica e trabalha `ms` milissegundos antes de concluir
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { request } from 'node:http';

let texto = '';
for await (const p of process.stdin) texto += p;
const cfg = JSON.parse(texto.split(/\r?\n/)[0]);
const cenario = JSON.parse(readFileSync(process.env.EXECUTOR_CENARIO, 'utf8'));

const chamar = (caminho, corpo) => new Promise((resolve, reject) => {
  const dados = JSON.stringify(corpo);
  const alvo = new URL(caminho, cfg.url);
  const req = request({
    host: alvo.hostname, port: alvo.port, path: alvo.pathname, method: 'POST',
    headers: { Host: cfg.host, Origin: `http://${cfg.host}`, 'Content-Type': 'application/json', 'X-Painel': '1', Authorization: `Bearer ${cfg.token}`, 'Content-Length': Buffer.byteLength(dados) },
  }, res => { let t = ''; res.on('data', d => { t += d; }); res.on('end', () => resolve({ status: res.statusCode, corpo: t ? JSON.parse(t) : {} })); });
  req.on('error', reject);
  req.end(dados);
});

const relatorio = (job, extra = {}) => ({
  nome: `${job.id.slice(0, 8)}-fake.mp4`, caminho: `C:\\saida\\${job.id}.mp4`, bytes: 1000, sha256: 'a'.repeat(64), duracao_s: 12.5,
  streams: [{ tipo: 'video', codec: 'h264', largura: 1920, altura: 1080, fps: 30 }, { tipo: 'audio', codec: 'aac', duracao_s: 12.4 }],
  volume_medio_db: -20, ...extra,
});

const r = await chamar('/api/morph/render/executor/reivindicar', { executor: cfg.nome });
const job = r.corpo.job;
if (!job) process.exit(0);
const base = `/api/morph/render/executor/jobs/${job.id}`;
if (cenario.modo === 'sumir') process.exit(0);
await chamar(`${base}/heartbeat`, { cerca: r.corpo.cerca, progresso: 0.3, mensagem: 'fake' });
if (cenario.modo === 'lento') await new Promise(res => setTimeout(res, cenario.ms ?? 500));
// cenario.pasta: grava de verdade o arquivo "renderizado" (conteudo) e declara o hash dele (ou o de `hash_declarado`, para forjar).
const real = (job) => {
  if (!cenario.pasta) return {};
  mkdirSync(cenario.pasta, { recursive: true });
  const nome = `${job.id.slice(0, 8)}-fake.mp4`;
  const caminho = join(cenario.pasta, nome);
  if (!cenario.nao_gravar) writeFileSync(caminho, cenario.conteudo);
  const buf = Buffer.from(cenario.conteudo);
  return { caminho: cenario.caminho_declarado ?? caminho, bytes: buf.length, sha256: cenario.hash_declarado ?? createHash('sha256').update(buf).digest('hex') };
};
const saida = cenario.modo === 'invalido' ? relatorio(job, { streams: [{ tipo: 'video', codec: 'h264', largura: 1280, altura: 720 }], volume_medio_db: null }) : relatorio(job, real(job));
const c = await chamar(`${base}/concluir`, { cerca: r.corpo.cerca, saida });
console.log('concluir', c.status);
process.exit(0);
