import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { MotorFalso } from '../src/morph/fake.js';
import { verificarContrato } from './morph-contrato.js';

test('GET /api/morph/saude e /capacidades pela API HTTP, atrás da validação de Host, com a Engine fake', async t => {
  const pasta = await mkdtemp(join(tmpdir(), 'painel-morph-fake-'));
  process.env.BRAIN_ROOT = pasta;
  process.env.PAINEL_DADOS = pasta; // SQLite temporário
  process.env.PAINEL_PORTA = '4411';
  process.env.PAINEL_PUBLIC_URL = '';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'fake';
  const { server, morph } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(pasta, { recursive: true, force: true }).catch(() => undefined);
  });
  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const pedir = (path: string, host: string) => new Promise<{ status: number; corpo: unknown }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: endereco.port, path, headers: { host } }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', pedaco => { texto += pedaco; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: JSON.parse(texto) }));
    });
    req.on('error', reject);
    req.end();
  });

  assert.equal(morph.modo, 'fake');
  for (const rota of ['/api/morph/saude', '/api/morph/capacidades']) {
    assert.equal((await pedir(rota, 'example.test:4411')).status, 403, 'Host estranho é recusado');
    assert.equal((await pedir(rota, '127.0.0.1:4411')).status, 200);
  }
  const saude = (await pedir('/api/morph/saude', 'localhost:4411')).corpo as { estado: string; reinicios: number };
  assert.equal(saude.estado, 'ligado');
  assert.equal(saude.reinicios, 0);
  const cap = (await pedir('/api/morph/capacidades', '127.0.0.1:4411')).corpo as { omnivoice: boolean; formatos: string[]; estilos: { id: string }[] };
  assert.equal(cap.omnivoice, false);
  assert.deepEqual(cap.formatos, ['16:9']);
  assert.equal(cap.estilos[0]?.id, 'documentario');
});

test('o fake cumpre o contrato da Engine port', async () => {
  const fake = new MotorFalso();
  const id = await verificarContrato(fake);
  assert.ok(id.startsWith('projeto-'));
  assert.deepEqual(fake.chamadas.slice(0, 2), ['criar', 'etapa:tempos']);
});
