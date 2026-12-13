import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('API da Creative Library: lista, filtra, conta por estado, aplica estado com autor e recusa destravar item indisponível', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'painel-bib-brain-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-bib-dados-'));
  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = '4431';
  process.env.PAINEL_PUBLIC_URL = '';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'desligado';
  process.env.MORPH_EXECUCAO = 'fake';
  const { server } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, 'localhost', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });
  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const host = 'localhost:4431';
  const pedir = (metodo: string, path: string, corpo?: unknown) => new Promise<{ status: number; corpo: any }>((resolve, reject) => {
    const headers: Record<string, string> = { host };
    if (metodo === 'POST') Object.assign(headers, { 'x-painel': '1', origin: `http://${host}`, 'content-type': 'application/json' });
    const req = request({ host: 'localhost', port: endereco.port, path, method: metodo, headers }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: JSON.parse(texto) }));
    });
    req.on('error', reject);
    req.end(corpo === undefined ? undefined : JSON.stringify(corpo));
  });
  const B = '/api/morph/biblioteca';
  const todos = await pedir('GET', B);
  assert.equal(todos.status, 200);
  assert.equal(todos.corpo.itens.length, 18);
  assert.equal((await pedir('GET', `${B}?formato=9:16&estado=funcional`)).corpo.itens.length, 0, 'nenhum pacote sem amostra real vira funcional');
  assert.equal((await pedir('GET', `${B}?familia=herk`)).corpo.itens.length, 1);
  const c = await pedir('GET', `${B}/contagem`);
  assert.deepEqual([c.corpo.total, c.corpo.porEstado.importado, c.corpo.porEstado.funcional, c.corpo.porEstado.falhou, c.corpo.indisponiveis], [18, 18, 0, 0, 0]);

  const id = encodeURIComponent('estilo:code2mp4.brutalist');
  const um = await pedir('GET', `${B}/${id}`);
  assert.equal(um.status, 200);
  assert.equal(um.corpo.licenca.texto, 'Apache-2.0');
  assert.equal(um.corpo.estado, 'importado');
  assert.equal(um.corpo.amostrasRender.funcional, false);
  assert.equal((await pedir('POST', `${B}/${id}/estado`, { estado: 'funcional', detalhe: 'forçado', autor: 'Revisor' })).status, 409, 'sem amostras o estado não pode ser forçado');
  assert.equal((await pedir('POST', `${B}/amostras`, { estilos: ['estilo:code2mp4.brutalist'] })).status, 503, 'amostras reais exigem o executor SSH');
  assert.equal((await pedir('GET', `${B}/${encodeURIComponent('estilo:nao-existe')}`)).status, 404);

  assert.equal((await pedir('POST', `${B}/${id}/estado`, { estado: 'falhou', detalhe: 'render cortou o texto' })).status, 400, 'sem autor');
  assert.equal((await pedir('POST', `${B}/${id}/estado`, { estado: 'falhou', autor: 'Revisor' })).status, 400, 'sem motivo');
  const ap = await pedir('POST', `${B}/${id}/estado`, { estado: 'falhou', detalhe: 'render cortou o texto', autor: 'Revisor' });
  assert.equal(ap.status, 200);
  assert.equal(ap.corpo.estado, 'falhou');
  const c2 = (await pedir('GET', `${B}/contagem`)).corpo;
  assert.deepEqual([c2.porEstado.importado, c2.porEstado.funcional, c2.porEstado.falhou], [17, 0, 1]);
});
