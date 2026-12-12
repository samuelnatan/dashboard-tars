import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { BrainArquivos, BrainConflito, type PortaBrain } from '../src/morph/brain-port.js';

/** Contrato do Brain port: qualquer implementação (esta ou a do M04-DNA) deve passar por aqui. */
export async function verificarContratoBrain(brain: PortaBrain): Promise<void> {
  assert.equal(await brain.lerJson('a/b.json'), null, 'arquivo ausente lê como null');
  await brain.escreverJson('a/b.json', { v: 1 }, { criar: true });
  assert.deepEqual(await brain.lerJson('a/b.json'), { v: 1 });
  await assert.rejects(brain.escreverJson('a/b.json', { v: 2 }, { criar: true }), BrainConflito, 'criar não sobrescreve');
  await brain.escreverJson('a/b.json', { v: 3 });
  assert.deepEqual(await brain.lerJson('a/b.json'), { v: 3 });
  await brain.escreverJson('a/c/d.json', { ok: true });
  assert.deepEqual(await brain.listarPastas('a'), ['c']);
  assert.deepEqual(await brain.listarPastas('nao/existe'), []);
  for (const ruim of ['../fora.json', '/abs.json', 'C:/x.json', 'a\\b.json', '']) {
    await assert.rejects(brain.escreverJson(ruim, {}), () => true, ruim);
  }
}

test('Brain port sobre uma raiz de TARS-BRAIN de fixture: contrato, escrita atômica e confinamento', async t => {
  const raiz = await mkdtemp(join(tmpdir(), 'painel-brain-'));
  const fora = await mkdtemp(join(tmpdir(), 'painel-brain-fora-'));
  t.after(async () => { for (const p of [raiz, fora]) await rm(p, { recursive: true, force: true }).catch(() => undefined); });
  const brain = new BrainArquivos(() => raiz);
  await verificarContratoBrain(brain);
  assert.deepEqual((await readdir(join(raiz, 'a'))).filter(n => n.endsWith('.tmp')), [], 'nenhum temporário sobra');
  assert.match(await readFile(join(raiz, 'a', 'b.json'), 'utf8'), /"v": 3/);

  // Link para fora da raiz: nem leitura nem escrita atravessam.
  await writeFile(join(fora, 'segredo.json'), '{"s":1}');
  await mkdir(join(raiz, 'x'), { recursive: true });
  await symlink(fora, join(raiz, 'x', 'ext'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(brain.lerJson('x/ext/segredo.json'));
  await assert.rejects(brain.escreverJson('x/ext/novo.json', {}));
  await assert.rejects(readFile(join(fora, 'novo.json')), 'nada foi escrito fora da raiz');
});
