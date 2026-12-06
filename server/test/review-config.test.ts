import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { carregarWebhookReview } from '../src/review-config.js';
import { postarDecisao } from '../src/review-webhook.js';

test('o transporte da suíte recusa destinos externos mesmo quando a URL é passada diretamente', async t => {
  const chamada = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }));
  const linha = { id: 'dec-fixture', revisao: 'review-fixture', arquivo: resolve('dec-fixture.json'), conteudo: '{}' };
  const resultado = await postarDecisao(new URL('https://fixture.invalid/webhook'), process.cwd(), linha);
  assert.equal(resultado.result, 'rede');
  assert.equal(chamada.mock.callCount(), 0);
});

test('a suíte ignora review.env e o webhook real mesmo com opt-in E2E herdado', t => {
  const arquivo = resolve('review-env-fixture-nao-ler.env');
  const valores = {
    PAINEL_REVIEW_ENV_FILE: arquivo,
    PAINEL_REVIEW_TEST: '1',
    PAINEL_REVIEW_E2E_REAL: '1',
    PAINEL_REVIEW_TEST_WEBHOOK_URL: undefined,
    ORCA_REVIEW_WEBHOOK_URL: undefined,
  };
  const originais = Object.fromEntries(Object.keys(valores).map(chave => [chave, process.env[chave]]));
  function aplicar(env: Record<string, string | undefined>) {
    for (const [chave, valor] of Object.entries(env)) {
      if (valor === undefined) delete process.env[chave];
      else process.env[chave] = valor;
    }
  }
  const ler = fs.readFileSync;
  let leituras = 0;
  const leitura = t.mock.method(fs, 'readFileSync', (...args: Parameters<typeof fs.readFileSync>) => {
    if (args[0] === arquivo) {
      leituras++;
      return 'ORCA_REVIEW_WEBHOOK_URL=https://fixture.invalid/real';
    }
    return ler(...args);
  });
  syncBuiltinESMExports();
  t.after(() => { leitura.mock.restore(); syncBuiltinESMExports(); aplicar(originais); });
  aplicar(valores);

  assert.equal(carregarWebhookReview(), null);
  process.env.ORCA_REVIEW_WEBHOOK_URL = 'http://127.0.0.1:40200/real';
  assert.equal(carregarWebhookReview(), null);
  process.env.PAINEL_REVIEW_TEST_WEBHOOK_URL = 'https://fixture.invalid/teste';
  assert.equal(carregarWebhookReview(), null);
  process.env.PAINEL_REVIEW_TEST_WEBHOOK_URL = 'http://127.0.0.1:40201/teste';
  assert.equal(carregarWebhookReview()?.href, 'http://127.0.0.1:40201/teste');
  assert.equal(leituras, 0);
});
