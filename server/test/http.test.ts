import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('protege snapshot, SSE e escritas com Host e CSRF', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'painel-http-'));
  process.env.PAINEL_DADOS = pasta;
  const { server } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const enviar = (path: string, headers: Record<string, string>, method = 'GET') =>
    new Promise<number>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: endereco.port, path, headers, method }, res => {
        resolve(res.statusCode ?? 0);
        res.destroy();
      });
      req.on('error', reject);
      req.end(method === 'POST' ? '{}' : undefined);
    });
  try {
    for (const path of ['/api/estado', '/api/eventos']) {
      assert.equal(await enviar(path, { host: 'example.test:4411' }), 403);
      assert.equal(await enviar(path, { host: 'localhost:4411' }), 200);
    }
    const path = '/api/foco/iniciar';
    const headers = { host: '127.0.0.1:4411', 'content-type': 'application/json' };
    assert.equal(await enviar(path, { ...headers, origin: 'http://127.0.0.1:4411' }, 'POST'), 403);
    assert.equal(await enviar(path, { ...headers, origin: 'http://example.test', 'x-painel': '1' }, 'POST'), 403);
    assert.equal(await enviar(path, { ...headers, origin: 'http://127.0.0.1:4411', 'x-painel': '1' }, 'POST'), 404);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    // SQLite stays open until this test process exits on Windows.
    try { await rm(pasta, { recursive: true, force: true }); } catch {}
  }
});
