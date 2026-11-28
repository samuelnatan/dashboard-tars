import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { YouTube, YouTubeCallbackError, youtubeCallbackRedirect } from '../src/youtube.js';

test('OAuth state survives a server restart and is consumed only once', async () => {
  const db = new DatabaseSync(':memory:');
  const before = {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    encryptionKey: process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY,
    fetch: globalThis.fetch,
  };
  process.env.GOOGLE_CLIENT_ID = 'test-client-id';
  process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
  process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  globalThis.fetch = async (input) => String(input).includes('oauth2.googleapis.com/token')
    ? new Response(JSON.stringify({ access_token: 'test-access-token', refresh_token: 'test-refresh-token' }), { status: 200 })
    : new Response(JSON.stringify({ items: [{ id: 'channel-test', snippet: { title: 'Canal de teste' } }] }), { status: 200 });
  try {
    const firstServer = new YouTube(db);
    const authorization = new URL(firstServer.start());
    const state = authorization.searchParams.get('state');
    assert.ok(state);

    const restartedServer = new YouTube(db);
    const tentativas = await Promise.allSettled([
      restartedServer.callback('test-code', state!),
      restartedServer.callback('test-code', state!),
    ]);
    assert.equal(tentativas.filter(tentativa => tentativa.status === 'fulfilled').length, 1);
    assert.equal(tentativas.filter(tentativa => tentativa.status === 'rejected').length, 1);
    assert.deepEqual(restartedServer.list(), [{ id: 'channel-test', title: 'Canal de teste', thumbnail: null }]);

    const cancelamento = new URL(firstServer.start());
    await assert.rejects(restartedServer.callback('', cancelamento.searchParams.get('state')!, 'access_denied'), error =>
      error instanceof YouTubeCallbackError && error.category === 'cancelado');
  } finally {
    globalThis.fetch = before.fetch;
    if (before.clientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = before.clientId;
    if (before.clientSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = before.clientSecret;
    if (before.encryptionKey === undefined) delete process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY;
    else process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY = before.encryptionKey;
    db.close();
  }
});

test('OAuth callback redirects into Canais and exposes only safe failure categories', () => {
  assert.equal(youtubeCallbackRedirect(), '/#/canais?youtube=conectado');
  assert.equal(youtubeCallbackRedirect(new YouTubeCallbackError('estado')), '/#/canais?youtube=erro&motivo=estado');
  const redirect = youtubeCallbackRedirect(new Error('code=private-code state=private-state token=private-token secret=private-secret provider detail'));
  assert.equal(redirect, '/#/canais?youtube=erro&motivo=temporario');
  assert.doesNotMatch(redirect, /private|secret|token|code|state|provider detail/);
});
