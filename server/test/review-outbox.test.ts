import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { ReviewOutbox } from '../src/review-outbox.js';

test('publica a fixture antes do POST e retoma a mesma decisão depois de reiniciar', async t => {
  const pasta = await mkdtemp(join(tmpdir(), 'review-outbox-'));
  const caminhoBanco = join(pasta, 'painel.db');
  const arquivo = join(pasta, 'dec-fixture.json');
  const conteudo = JSON.stringify({ test: true, decision_id: 'dec-fixture' });
  const linha = { id: 'dec-fixture', revisao: 'review-fixture', arquivo, conteudo };
  const chamadas: string[] = [];
  const ack = new Set<string>();
  let db = new DatabaseSync(caminhoBanco);
  t.after(async () => { db.close(); await rm(pasta, { recursive: true, force: true }); });
  const primeiro = new ReviewOutbox(db, async enviada => {
    assert.equal(await readFile(arquivo, 'utf8'), conteudo);
    chamadas.push(enviada.id);
    // A aplicação recebeu o evento, mas a resposta foi perdida.
    ack.add(enviada.id);
    throw new Error('Resposta indisponível');
  });
  assert.equal(primeiro.reservar('requisicao-1', linha)?.id, linha.id);
  assert.equal(primeiro.reservar('requisicao-1', linha)?.id, linha.id);
  assert.equal(primeiro.reservar('requisicao-2', { ...linha, id: 'duplicada' }), null);
  await primeiro.executar(10_000);
  assert.equal(primeiro.listar(linha.revisao)[0]?.estado, 'falha_envio');
  assert.deepEqual(chamadas, [linha.id]);
  db.close();

  db = new DatabaseSync(caminhoBanco);
  const segundo = new ReviewOutbox(db, async enviada => {
    chamadas.push(enviada.id);
    ack.add(enviada.id);
    return true;
  });
  await segundo.executar(12_000);
  assert.deepEqual(chamadas, [linha.id]);
  await segundo.executar(15_000);
  assert.equal(segundo.listar(linha.revisao)[0]?.estado, 'enviada');
  assert.equal(segundo.reenviar(linha.revisao, linha.id), false);
  assert.deepEqual(chamadas, [linha.id, linha.id]);
  assert.deepEqual([...ack], [linha.id]);
  assert.equal(await readFile(arquivo, 'utf8'), conteudo);
});
