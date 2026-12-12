import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

// Somente leitura contra o manifesto real do Jardim Vertical (EP01). Sem TARS-BRAIN local, o teste é pulado.
const brain = process.env.MORPH_BRAIN_REAL || (process.platform === 'win32' ? 'T:\\TARS-BRAIN' : '');
const manifesto = brain ? join(brain, '02-projetos', 'CANAIS', '04-jardim-vertical-em-casa', 'episodios', '01-teste-da-mao', 'episodio.json') : '';
const disponivel = manifesto !== '' && existsSync(manifesto);

test('manifesto real do Jardim Vertical (EP01) lê e valida sem alterar o TARS-BRAIN', { skip: !disponivel && 'TARS-BRAIN real indisponível' }, async t => {
  const antes = { hash: createHash('sha256').update(readFileSync(manifesto)).digest('hex'), mtime: statSync(manifesto).mtimeMs };
  const dados = await mkdtemp(join(tmpdir(), 'painel-arquivos-real-'));
  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = '4413';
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
    const req = request({ host: '127.0.0.1', port: endereco.port, path, headers: { host: '127.0.0.1:4413' } }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: JSON.parse(texto) }));
    });
    req.on('error', reject);
    req.end();
  });
  const base = '/api/morph/arquivos/canais/jardim-vertical-em-casa/episodios';
  const ep = (await pedir(`${base}/jvc-ep001`)).corpo;
  assert.equal(ep.schema, 'legado-v1');
  assert.equal(ep.versaoAtiva.id, 'v006');
  assert.equal(ep.versaoAtiva.caminho, 'episodios/01-teste-da-mao/_WORK/v006/versao.json');
  assert.ok(ep.ativos.length >= 1);
  const val = (await pedir(`${base}/jvc-ep001/validacao?hashes=1`)).corpo;
  assert.deepEqual(val.problemas.filter((p: { nivel: string }) => p.nivel === 'erro'), [], 'manifesto real sem erros de estrutura, caminhos ou hashes');
  const plano = (await pedir(`${base}/jvc-ep001/plano-migracao?destino=episodios/V001`)).corpo;
  assert.equal(plano.somenteLeitura, true);
  assert.ok(plano.mapa.length > 0);
  const depois = { hash: createHash('sha256').update(readFileSync(manifesto)).digest('hex'), mtime: statSync(manifesto).mtimeMs };
  assert.deepEqual(depois, antes, 'o manifesto real não foi tocado');
});
