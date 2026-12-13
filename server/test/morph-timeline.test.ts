import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { MotorFalso } from '../src/morph/fake.js';
import { MotorHttp } from '../src/morph/motor-http.js';
import { CABECALHO_CHAVE } from '../src/morph/supervisor.js';

const PORTA = '4431';

test('API Timeline encaminha edição persistida ao motor e desfazer/refazer relê o documento único', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'painel-morph-timeline-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-morph-timeline-db-'));
  process.env.BRAIN_ROOT = brain; process.env.PAINEL_DADOS = dados; process.env.PAINEL_PORTA = PORTA;
  process.env.PAINEL_PUBLIC_URL = ''; process.env.PAINEL_REVIEW_TEST = '0'; process.env.MORPH_MOTOR = 'fake';
  process.env.MORPH_EXECUCAO = 'fake'; process.env.MORPH_CONEXOES = 'fake';
  const { server, morph } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, 'localhost', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });
  const addr = server.address(); assert.ok(addr && typeof addr !== 'string');
  const pedir = (metodo: string, path: string, corpo?: unknown) => new Promise<{ status: number; corpo: any; headers: import('node:http').IncomingHttpHeaders }>((resolve, reject) => {
    const headers: Record<string, string> = { host: `localhost:${PORTA}` };
    if (metodo !== 'GET') Object.assign(headers, { 'x-painel': '1', origin: `http://localhost:${PORTA}`, 'content-type': 'application/json' });
    const req = request({ host: 'localhost', port: addr.port, path, method: metodo, headers }, res => {
      let texto = ''; res.setEncoding('utf8'); res.on('data', chunk => { texto += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: JSON.parse(texto), headers: res.headers }));
    });
    req.on('error', reject); req.end(corpo === undefined ? undefined : JSON.stringify(corpo));
  });

  const projeto = await morph.porta.criarProjeto({ titulo: 'Fixture timeline' });
  const motor = morph.porta as MotorFalso;
  const canalDir = join(brain, '02-projetos', 'CANAIS', '01-canal');
  const episodioDir = join(canalDir, 'episodios', 'ep-001');
  await mkdir(join(canalDir, 'canal'), { recursive: true }); await mkdir(episodioDir, { recursive: true });
  await writeFile(join(canalDir, 'canal', 'canal.json'), JSON.stringify({ channel_id: 'canal-a', name: 'Canal A' }));
  await writeFile(join(episodioDir, 'episodio.json'), JSON.stringify({ contract: 'morph-episodio', schema_version: 2, channel_id: 'canal-a', episode_id: 'ep-001', motor: { project_id: projeto.id } }));
  const base = '/api/morph/timeline/canal-a/ep-001';

  const inicial = await pedir('GET', base);
  assert.equal(inicial.status, 200, JSON.stringify(inicial.corpo));
  assert.equal(inicial.headers['cache-control'], 'no-store');
  assert.equal(inicial.corpo.documento.sequencias[0].clipes.length, 3);

  const propriedades = await pedir('POST', `${base}/op`, { op: 'editar', args: { clipe: 'c_cena001', nome: 'Cena B editada', volume: 0.6, velocidade: 1.25, fade_in: 6, fade_out: 7, midia: 'cena_a' } });
  assert.equal(propriedades.status, 200, JSON.stringify(propriedades.corpo));
  const editado = propriedades.corpo.documento.sequencias[0].clipes.find((c: any) => c.id === 'c_cena001');
  assert.deepEqual({ nome: editado.nome, volume: editado.volume, velocidade: editado.velocidade, fade_in: editado.fade_in, fade_out: editado.fade_out, midia: editado.midia },
    { nome: 'Cena B editada', volume: 0.6, velocidade: 1.25, fade_in: 6, fade_out: 7, midia: 'cena_a' });
  const renomear = await pedir('POST', `${base}/op`, { op: 'editar', args: { clipe: 'c_cena001', nome: 'Rótulo ajustado' } });
  assert.equal(renomear.corpo.invalidacao.render, 'nao_afetado', 'alterar só o rótulo não invalida a montagem');
  const duracao = await pedir('POST', `${base}/op`, { op: 'aparar', args: { clipe: 'c_cena001', lado: 'dir', quadro: 150 } });
  assert.equal(duracao.corpo.documento.sequencias[0].clipes.find((c: any) => c.id === 'c_cena001')?.dur, 60);

  const corte = await pedir('POST', `${base}/op`, { op: 'dividir', args: { clipe: 'c_cena000', quadro: 3 } });
  assert.equal(corte.status, 200, JSON.stringify(corte.corpo));
  assert.equal(corte.corpo.documento.sequencias[0].clipes.length, 4);
  assert.equal(corte.corpo.documento.sequencias[0].clipes.find((c: any) => c.id === 'c_cena000')?.dur, 3);
  assert.deepEqual(corte.corpo.invalidacao.projecoes, ['storyboard', 'blocos', 'timeline']);
  assert.equal(corte.corpo.pode_desfazer, true);

  const reload = await pedir('GET', base);
  assert.equal(reload.corpo.documento.versao, corte.corpo.documento.versao, 'a edição segue no documento lido numa nova requisição');
  assert.equal(reload.corpo.documento.sequencias[0].clipes.length, 4);
  const undo = await pedir('POST', `${base}/desfazer`, {});
  assert.equal(undo.status, 200); assert.equal(undo.corpo.documento.sequencias[0].clipes.length, 3);
  const redo = await pedir('POST', `${base}/refazer`, {});
  assert.equal(redo.status, 200); assert.equal(redo.corpo.documento.sequencias[0].clipes.length, 4);
  assert.ok(motor.chamadas.includes('linha:dividir') && motor.chamadas.includes('linha:desfazer') && motor.chamadas.includes('linha:refazer'));
});

test('API não cria uma timeline paralela para episódio sem projeto de motor vinculado', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'painel-morph-timeline-missing-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-morph-timeline-missing-db-'));
  process.env.BRAIN_ROOT = brain; process.env.PAINEL_DADOS = dados; process.env.PAINEL_PORTA = PORTA;
  process.env.PAINEL_PUBLIC_URL = ''; process.env.PAINEL_REVIEW_TEST = '0'; process.env.MORPH_MOTOR = 'fake';
  process.env.MORPH_EXECUCAO = 'fake'; process.env.MORPH_CONEXOES = 'fake';
  const { server } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, 'localhost', resolve));
  t.after(async () => { await new Promise<void>(resolve => server.close(() => resolve())); for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined); });
  const addr = server.address(); assert.ok(addr && typeof addr !== 'string');
  const canalDir = join(brain, '02-projetos', 'CANAIS', '01-canal');
  const episodioDir = join(canalDir, 'episodios', 'ep-001');
  await mkdir(join(canalDir, 'canal'), { recursive: true }); await mkdir(episodioDir, { recursive: true });
  await writeFile(join(canalDir, 'canal', 'canal.json'), JSON.stringify({ channel_id: 'canal-a', name: 'Canal A' }));
  await writeFile(join(episodioDir, 'episodio.json'), JSON.stringify({ contract: 'morph-episodio', schema_version: 2, channel_id: 'canal-a', episode_id: 'ep-001' }));
  const resposta = await new Promise<{ status: number; corpo: any }>((resolve, reject) => {
    const req = request({ host: 'localhost', port: addr.port, path: '/api/morph/timeline/canal-a/ep-001', headers: { host: `localhost:${PORTA}` } }, res => {
      let texto = ''; res.setEncoding('utf8'); res.on('data', p => { texto += p; }); res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: JSON.parse(texto) }));
    }); req.on('error', reject); req.end();
  });
  assert.equal(resposta.status, 409); assert.equal(resposta.corpo.codigo, 'MOTOR_NAO_VINCULADO');
});

test('MotorHttp encaminha apenas operações permitidas à API local autenticada do motor', async t => {
  const chamadas: { path: string; metodo: string; chave: string | undefined; corpo: unknown }[] = [];
  const motorHttp = createServer(async (req, res) => {
    let texto = ''; for await (const parte of req) texto += parte;
    chamadas.push({ path: req.url ?? '', metodo: req.method ?? '', chave: req.headers[CABECALHO_CHAVE.toLowerCase()] as string | undefined, corpo: texto ? JSON.parse(texto) : null });
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, documento: { versao: 1 } }));
  });
  await new Promise<void>(resolve => motorHttp.listen(0, '127.0.0.1', resolve));
  t.after(async () => new Promise<void>(resolve => motorHttp.close(() => resolve())));
  const addr = motorHttp.address(); assert.ok(addr && typeof addr !== 'string');
  const porta = new MotorHttp({ porta: () => addr.port, token: () => 'token-fixture', saude: () => ({ estado: 'ligado', reinicios: 0, porta: addr.port, pid: null, desde: null }) });
  await porta.lerLinha('projeto-1');
  await porta.operarLinha('projeto-1', 'dividir', { clipe: 'c1', quadro: 3 });
  await porta.historicoLinha('projeto-1', 'desfazer');
  await porta.regenerarCenaLinha('projeto-1', 2);
  await porta.regenerarBlocoLinha('projeto-1', 3, 'voz');
  assert.deepEqual(chamadas.map(c => `${c.metodo} ${c.path}`), [
    'GET /api/linha/projeto-1', 'POST /api/linha/projeto-1/op', 'POST /api/linha/projeto-1/desfazer',
    'POST /api/linha/projeto-1/peca', 'POST /api/blocos/projeto-1/3/reprovar',
  ]);
  assert.ok(chamadas.every(c => c.chave === 'token-fixture'), 'a porta HTTP local exige a chave do motor');
  assert.deepEqual(chamadas[1]?.corpo, { op: 'dividir', args: { clipe: 'c1', quadro: 3 }, origem: 'mao' });
  await assert.rejects(() => porta.regenerarBlocoLinha('projeto-1', 0, 'voz'), /Bloco inválido/);
});
