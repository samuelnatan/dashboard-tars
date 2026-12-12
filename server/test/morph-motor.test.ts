import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { createConnection } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { CABECALHO_CHAVE, SupervisorMotor } from '../src/morph/supervisor.js';
import { MotorHttp } from '../src/morph/motor-http.js';
import { verificarContrato } from './morph-contrato.js';

const falso = resolve('server', 'test', 'fixtures', 'motor-falso.mjs');
const esperar = async (condicao: () => boolean | Promise<boolean>, ms = 10_000) => {
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    if (await condicao()) return;
    await new Promise(resolver => setTimeout(resolver, 50));
  }
  assert.fail('Condição não atendida a tempo.');
};
const http = (porta: number, caminho: string, headers: Record<string, string>, metodo = 'GET') =>
  new Promise<number>((resolver, rejeitar) => {
    const req = request({ host: '127.0.0.1', port: porta, path: caminho, method: metodo, headers }, res => { res.resume(); resolver(res.statusCode ?? 0); });
    req.on('error', rejeitar);
    req.end();
  });

async function montar(t: import('node:test').TestContext, extra: Partial<ConstructorParameters<typeof SupervisorMotor>[0]> = {}) {
  const pasta = await mkdtemp(join(tmpdir(), 'painel-morph-motor-'));
  const supervisor = new SupervisorMotor({
    comando: [process.execPath, falso], cwd: process.cwd(), dados: join(pasta, 'motor'), arquivoToken: join(pasta, 'token'),
    esperaReinicio: () => 50, ...extra,
  });
  t.after(async () => { await supervisor.parar(); await rm(pasta, { recursive: true, force: true }).catch(() => undefined); });
  return { pasta, supervisor };
}

test('o adaptador real cumpre o mesmo contrato da Engine port que o fake', async t => {
  const { supervisor } = await montar(t);
  await supervisor.iniciar();
  assert.equal(supervisor.saude().estado, 'ligado');
  const porta = new MotorHttp({ porta: () => supervisor.porta, token: () => supervisor.token, saude: () => supervisor.saude() }, 'teste');
  await verificarContrato(porta);
  await assert.rejects(() => porta.estado('../fora'), /inválido/);
  assert.equal((await porta.capacidades()).versao, 'teste');
});

test('o motor recusa pedido sem token, com token errado e com Host fora de 127.0.0.1', async t => {
  const { pasta, supervisor } = await montar(t);
  await supervisor.iniciar();
  const porta = supervisor.porta!;
  const token = (await readFile(join(pasta, 'token'), 'utf8')).trim();
  assert.match(token, /^[0-9a-f]{48}$/);
  assert.equal(await http(porta, '/api/versao', {}), 401, 'sem token');
  assert.equal(await http(porta, '/api/versao', { [CABECALHO_CHAVE]: 'errado' }), 401, 'token errado');
  assert.equal(await http(porta, '/api/versao', { [CABECALHO_CHAVE]: token, host: `example.test:${porta}` }), 403, 'Host estranho');
  assert.equal(await http(porta, '/api/versao', { [CABECALHO_CHAVE]: token, host: `localhost:${porta}` }), 200);
  assert.equal(await http(porta, '/api/versao', { [CABECALHO_CHAVE]: token }), 200);
  const externo = Object.values(networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal)?.address;
  if (externo) {
    const erro = await new Promise<string>(resolver => {
      const socket = createConnection({ host: externo, port: porta, timeout: 2000 });
      socket.once('connect', () => { socket.destroy(); resolver('conectou'); });
      socket.once('timeout', () => { socket.destroy(); resolver('timeout'); });
      socket.once('error', e => resolver((e as NodeJS.ErrnoException).code ?? 'erro'));
    });
    assert.notEqual(erro, 'conectou', 'o motor não escuta fora do loopback');
  }
});

test('o token é gerado uma vez e reaproveitado em reinícios e em novas instâncias', async t => {
  const { pasta, supervisor } = await montar(t);
  await supervisor.iniciar();
  const primeiro = supervisor.token;
  await supervisor.parar();
  const outro = new SupervisorMotor({ comando: [process.execPath, falso], cwd: process.cwd(), dados: join(pasta, 'motor'), arquivoToken: join(pasta, 'token') });
  t.after(() => outro.parar());
  await outro.iniciar();
  assert.equal(outro.token, primeiro);
});

test('reinício do motor: o supervisor religa, reconecta e o projeto continua lá (complemento B)', async t => {
  const { supervisor } = await montar(t);
  await supervisor.iniciar();
  const porta = new MotorHttp({ porta: () => supervisor.porta, token: () => supervisor.token, saude: () => supervisor.saude() });
  const projeto = await porta.criarProjeto({ titulo: 'Sobrevive ao reinício' });
  await porta.rodarEtapa(projeto.id, 'voz');
  const pidAntes = supervisor.saude().pid;
  const portaAntes = supervisor.porta;

  assert.equal(await http(supervisor.porta!, '/api/_cair', { [CABECALHO_CHAVE]: supervisor.token }, 'POST'), 200);
  await esperar(() => supervisor.saude().estado !== 'ligado');
  await esperar(() => supervisor.saude().estado === 'ligado');

  const depois = supervisor.saude();
  assert.equal(depois.reinicios, 1);
  assert.notEqual(depois.pid, pidAntes);
  assert.ok(portaAntes !== null && depois.porta !== null);
  const reaberto = await porta.abrirProjeto(projeto.id);
  assert.ok(reaberto, 'o estado do projeto vive no disco do motor, não no processo');
  assert.equal(reaberto.titulo, 'Sobrevive ao reinício');
  assert.deepEqual(reaberto.etapas.filter(e => e.status === 'ok').map(e => e.nome), ['roteiro', 'voz']);
});

test('quedas em sequência passam do limite: estado "falhou" com aviso, sem laço infinito', async t => {
  const { supervisor } = await montar(t, { comando: [process.execPath, '-e', 'process.exit(3)'], maxReinicios: 2, prontoMs: 3000 });
  await supervisor.iniciar().catch(() => undefined);
  await esperar(() => supervisor.saude().estado === 'falhou');
  const saude = supervisor.saude();
  assert.ok(saude.reinicios >= 2 && saude.reinicios <= 3);
  assert.match(saude.aviso ?? '', /caiu/);
  assert.equal(saude.porta, null);
  const porta = new MotorHttp({ porta: () => supervisor.porta, token: () => supervisor.token, saude: () => supervisor.saude() });
  await assert.rejects(() => porta.capacidades(), /não está ligado/);
});

test('HTTP do servidor com SQLite temporário e o motor real em processo: saúde e capacidades atravessam o supervisor', async t => {
  const pasta = await mkdtemp(join(tmpdir(), 'painel-morph-real-'));
  process.env.BRAIN_ROOT = pasta;
  process.env.PAINEL_DADOS = pasta;
  process.env.PAINEL_PORTA = '4411';
  process.env.PAINEL_PUBLIC_URL = '';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'real';
  process.env.MORPH_DADOS = join(pasta, 'motor');
  process.env.MORPH_COMANDO = JSON.stringify([process.execPath, falso]);
  process.env.MORPH_REINICIO_MS = '50';
  const db = new DatabaseSync(join(pasta, 'painel.db'));
  db.close();
  const { server, morph } = await import('../src/main.js');
  await new Promise<void>(resolver => server.listen(0, '127.0.0.1', resolver));
  t.after(async () => {
    await morph.parar();
    await new Promise<void>(resolver => server.close(() => resolver()));
    await rm(pasta, { recursive: true, force: true }).catch(() => undefined);
  });
  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const pegar = (caminho: string) => new Promise<{ status: number; corpo: Record<string, unknown> }>((resolver, rejeitar) => {
    const req = request({ host: '127.0.0.1', port: endereco.port, path: caminho, headers: { host: '127.0.0.1:4411' } }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', pedaco => { texto += pedaco; });
      res.on('end', () => resolver({ status: res.statusCode ?? 0, corpo: JSON.parse(texto) }));
    });
    req.on('error', rejeitar);
    req.end();
  });

  assert.equal(morph.modo, 'real');
  assert.equal((await pegar('/api/morph/capacidades')).status, 503, 'antes de ligar, o motor está indisponível');
  await morph.iniciar();
  const saude = await pegar('/api/morph/saude');
  assert.equal(saude.status, 200);
  assert.equal(saude.corpo.estado, 'ligado');
  assert.equal(typeof saude.corpo.porta, 'number');
  const cap = await pegar('/api/morph/capacidades');
  assert.equal(cap.status, 200);
  assert.equal(cap.corpo.omnivoice, false);
  assert.deepEqual((cap.corpo.estilos as { id: string }[]).map(e => e.id), ['documentario', 'misterio']);
  assert.ok(!JSON.stringify(saude.corpo).includes(morph.supervisor!.token), 'o token nunca aparece na resposta');
});

test('o aviso de saúde não vaza token, caminhos nem variáveis de ambiente do stderr do motor', async t => {
  const vaza = resolve('server', 'test', 'fixtures', 'motor-vaza.mjs');
  const { pasta, supervisor } = await montar(t, {
    comando: [process.execPath, vaza], maxReinicios: 1, prontoMs: 3000, env: { SEGREDO_X: 'valor-super-secreto' },
  });
  const registros: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => { registros.push(args.join(' ')); };
  t.after(() => { console.error = original; });
  await supervisor.iniciar().catch(() => undefined);
  await esperar(() => supervisor.saude().estado === 'falhou');
  console.error = original;
  const token = (await readFile(join(pasta, 'token'), 'utf8')).trim();
  const resposta = JSON.stringify(supervisor.saude());
  assert.match(resposta, /Detalhes no log do servidor/);
  for (const segredo of [token, 'valor-super-secreto', 'segredo', 'alguem', 'motor.py']) assert.ok(!resposta.includes(segredo), `resposta vazou ${segredo}`);
  const log = registros.join('\n');
  assert.ok(log.includes('[token]') || log.includes('[caminho]'), 'o log guarda o detalhe redigido');
  for (const segredo of [token, 'valor-super-secreto', 'alguem']) assert.ok(!log.includes(segredo), `log vazou ${segredo}`);
});
