import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

// Somente leitura contra o DNA real do Jardim Vertical. Defina MORPH_BRAIN_REAL com a raiz do TARS-BRAIN; sem ela o teste é pulado.
const brain = process.env.MORPH_BRAIN_REAL || '';
const arquivo = brain ? join(brain, '02-projetos', 'CANAIS', '04-jardim-vertical-em-casa', 'canal', 'canal-dna.json') : '';
const disponivel = arquivo !== '' && existsSync(arquivo);

test('DNA real do Jardim Vertical: leitura e compilação sem alterar o TARS-BRAIN', { skip: !disponivel && 'defina MORPH_BRAIN_REAL com um TARS-BRAIN real' }, async t => {
  const antes = createHash('sha256').update(readFileSync(arquivo)).digest('hex');
  const dados = await mkdtemp(join(tmpdir(), 'painel-dna-real-'));
  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = '4418';
  process.env.PAINEL_PUBLIC_URL = '';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'desligado';
  const { server } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(dados, { recursive: true, force: true }).catch(() => undefined);
  });
  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const pedir = (path: string) => new Promise<{ status: number; corpo: any }>((resolve, reject) => {
    request({ host: '127.0.0.1', port: endereco.port, path, headers: { host: '127.0.0.1:4418' } }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: JSON.parse(texto) }));
    }).on('error', reject).end();
  });
  const D = '/api/morph/canais/jardim-vertical-em-casa/dna';
  const atual = (await pedir(D)).corpo;
  assert.deepEqual([atual.origem, atual.somenteLeitura], ['legado', true]);
  assert.ok(Object.keys(atual.secoes).length >= 8, 'o DNA real mapeia para várias seções');
  const roteiro = (await pedir(`${D}/etapas/roteiro/compilar`)).corpo;
  assert.ok(roteiro.prompt.length > 50);
  assert.ok(roteiro.campos.length >= 2);
  const legenda = (await pedir(`${D}/etapas/legenda/compilar`)).corpo;
  assert.ok(Object.keys(legenda.parametros).length >= 1);
  assert.equal(createHash('sha256').update(readFileSync(arquivo)).digest('hex'), antes, 'o DNA real não foi tocado');
});
