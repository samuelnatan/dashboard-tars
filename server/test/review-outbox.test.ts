import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { ReviewOutbox } from '../src/review-outbox.js';
import { postarDecisao } from '../src/review-webhook.js';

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
    return { result: '2xx', http_status: 200 };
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

test('envia a referência relativa e o hash pelo webhook, sem vazar o destino em falhas', async t => {
  const pasta = await mkdtemp(join(tmpdir(), 'review-webhook-'));
  const arquivo = join(pasta, 'e2e-fixture.json');
  const recebidos: { body: object; id?: string }[] = [];
  const receptor = createServer(async (req, res) => {
    const partes = [];
    for await (const chunk of req) partes.push(chunk);
    recebidos.push({ body: JSON.parse(Buffer.concat(partes).toString()), id: req.headers['idempotency-key'] as string });
    res.writeHead(recebidos.length === 1 ? 503 : 200).end('conteúdo do endpoint não vai para a API');
  });
  await new Promise<void>(resolve => receptor.listen(0, '127.0.0.1', resolve));
  const endereco = receptor.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const url = new URL(`http://127.0.0.1:${endereco.port}/fixture`);
  const db = new DatabaseSync(':memory:');
  t.after(async () => {
    await new Promise<void>(resolve => receptor.close(() => resolve()));
    db.close();
    await rm(pasta, { recursive: true, force: true });
  });
  const outbox = new ReviewOutbox(db, linha => postarDecisao(url, pasta, linha));
  const id = 'e2e-review-fixture-20261205T201500Z-00000a';
  const conteudo = JSON.stringify({ decision_id: id, test: true });
  assert.ok(outbox.reservar('http-1', { id, revisao: 'review-fixture', arquivo, conteudo }));
  await outbox.executar(10_000);
  assert.equal(outbox.listar('review-fixture')[0]?.estado, 'falha_envio');
  await outbox.executar(15_000);
  const linha = outbox.listar('review-fixture')[0]!;
  assert.equal(linha.estado, 'enviada');
  assert.equal(recebidos.length, 2);
  assert.deepEqual(recebidos[0], recebidos[1]);
  assert.equal(recebidos[0]?.id, id);
  assert.equal((recebidos[0]?.body as { event: string }).event, 'review.decision');
  assert.equal((recebidos[0]?.body as { decision_path: string }).decision_path, 'e2e-fixture.json');
  assert.deepEqual(JSON.parse(linha.attempts).map((a: { result: string }) => a.result), ['http_erro', '2xx']);
  assert.ok(!linha.attempts.includes(url.href));
});
