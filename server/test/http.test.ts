import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import type { SessaoFoco } from '../../shared/contrato.js';

test('protege snapshot, SSE e escritas com Host e CSRF e exige a label pessoal ao iniciar foco', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'painel-http-'));
  process.env.BRAIN_ROOT = pasta;
  process.env.PAINEL_DADOS = pasta;
  process.env.PAINEL_PORTA = '4411';
  process.env.PAINEL_PUBLIC_URL = '';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.PAINEL_LABEL_PESSOAL = 'meu-trabalho';
  const db = new DatabaseSync(join(pasta, 'painel.db'));
  db.exec('CREATE TABLE cache (fonte TEXT PRIMARY KEY, payload TEXT NOT NULL)');
  const issue = (id: string, identificador: string, area_id: string, labels: string[]) => ({
    id, identificador, area_id, labels, estado: 'Todo', relacoes: { bloqueada_por: [] },
  });
  db.prepare('INSERT INTO cache VALUES (?, ?)').run('linear', JSON.stringify({
    projetos: [],
    issues: [
      issue('p', 'OCE-1', 'pessoal', ['meu-trabalho']),
      issue('s', 'OCE-2', 'pessoal', ['pessoal']),
      issue('c', 'OCE-3', 'canais', ['meu-trabalho']),
    ],
  }));
  db.close();
  const { server } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const enviar = (path: string, headers: Record<string, string>, method = 'GET', body = {}, ler = false) =>
    new Promise<{ status: number; dados?: SessaoFoco }>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: endereco.port, path, headers, method }, res => {
        const status = res.statusCode ?? 0;
        if (!ler) {
          resolve({ status });
          res.destroy();
          return;
        }
        let texto = '';
        res.setEncoding('utf8');
        res.on('data', chunk => { texto += chunk; });
        res.on('end', () => resolve({ status, dados: JSON.parse(texto) }));
      });
      req.on('error', reject);
      req.end(method === 'POST' ? JSON.stringify(body) : undefined);
    });
  try {
    for (const path of ['/api/estado', '/api/eventos']) {
      assert.equal((await enviar(path, { host: 'example.test:4411' })).status, 403);
      assert.equal((await enviar(path, { host: 'localhost:4411' })).status, 200);
    }
    const callback = await new Promise<{ status: number; location: string | undefined }>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: endereco.port, path: '/api/youtube/callback?code=private-code&state=private-state', headers: { host: '127.0.0.1:4411' } }, res => {
        resolve({ status: res.statusCode ?? 0, location: res.headers.location });
        res.resume();
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(callback.status, 302);
    assert.equal(callback.location, '/#/canais?youtube=erro&motivo=estado');
    assert.ok(!callback.location?.includes('private-code'));

    const path = '/api/foco/iniciar';
    const headers = { host: '127.0.0.1:4411', 'content-type': 'application/json' };
    assert.equal((await enviar(path, { ...headers, origin: 'http://127.0.0.1:4411' }, 'POST')).status, 403);
    assert.equal((await enviar(path, { ...headers, origin: 'http://example.test', 'x-painel': '1' }, 'POST')).status, 403);
    const permitido = { ...headers, origin: 'http://127.0.0.1:4411', 'x-painel': '1' };
    assert.equal((await enviar(path, permitido, 'POST')).status, 404);
    for (const tipo of ['pomodoro', 'livre']) {
      assert.equal((await enviar(path, permitido, 'POST', {
        tarefa_id: 's', tipo, mover_para_em_andamento: true,
      })).status, 403);
    }
    for (const [tarefa_id, id] of [['p', 'p'], ['OCE-3', 'c']]) {
      const iniciada = await enviar(path, permitido, 'POST', { tarefa_id }, true);
      assert.equal(iniciada.status, 201);
      assert.ok(iniciada.dados);
      assert.equal(iniciada.dados.tarefa_id, id);
      assert.equal(iniciada.dados.duracao_planejada_s, 1500);
      const concluida = await enviar('/api/foco/concluir', permitido, 'POST', { id: iniciada.dados.id }, true);
      assert.equal(concluida.status, 200);
      assert.ok(concluida.dados);
      assert.ok(concluida.dados.foco_liquido_s < 1500);
    }
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    // SQLite stays open until this test process exits on Windows.
    try { await rm(pasta, { recursive: true, force: true }); } catch {}
  }
});
