import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('rotas HTTP do Standalone: capacidades, modo global, trocas e execução real desligada por padrão', async t => {
  const pasta = await mkdtemp(join(tmpdir(), 'painel-standalone-http-'));
  Object.assign(process.env, {
    BRAIN_ROOT: pasta, PAINEL_DADOS: pasta, PAINEL_PORTA: '4416', PAINEL_PUBLIC_URL: '', PAINEL_REVIEW_TEST: '0', MORPH_MOTOR: 'desligado',
    MORPH_EXECUCAO: 'standalone', MORPH_CLAUDE_EXE: process.execPath, MORPH_CODEX_EXE: join(pasta, 'nao-existe'), MORPH_ANTIGRAVITY_EXE: join(pasta, 'nao-existe'),
  });
  delete process.env.MORPH_STANDALONE_EXECUTAR;
  const { server } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise<void>(resolve => server.close(() => resolve())); await rm(pasta, { recursive: true, force: true }).catch(() => undefined); });
  const porta = (server.address() as { port: number }).port;
  const pedir = (metodo: string, caminho: string, corpo?: unknown) => new Promise<{ status: number; corpo: any }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: porta, path: caminho, method: metodo, headers: {
      host: 'localhost:4416', ...(corpo ? { 'content-type': 'application/json', 'x-painel': '1', origin: 'http://localhost:4416' } : {}),
    } }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: texto ? JSON.parse(texto) : null }));
    });
    req.on('error', reject);
    req.end(corpo ? JSON.stringify(corpo) : undefined);
  });

  const cap = (await pedir('GET', '/api/morph/execucao/capacidades')).corpo;
  assert.equal(cap.modo, 'standalone');
  assert.equal(cap.disponivel, false, 'sem MORPH_STANDALONE_EXECUTAR a execução real fica desligada');
  assert.match(cap.aviso, /MORPH_STANDALONE_EXECUTAR/);
  const claude = cap.clis.find((c: { id: string }) => c.id === 'claude');
  assert.equal(claude.instalado, true);
  assert.equal(claude.login, 'nao_verificado');
  assert.equal(cap.clis.find((c: { id: string }) => c.id === 'codex').instalado, false);
  assert.ok(!JSON.stringify(cap).includes(pasta), 'nenhum caminho completo na resposta');

  assert.equal((await pedir('GET', '/api/morph/execucao/modo')).corpo.modo, 'standalone');
  assert.equal((await pedir('POST', '/api/morph/execucao/modo', { modo: 'standalone' })).status, 200);
  assert.equal((await pedir('POST', '/api/morph/execucao/modo', { modo: 'orca' })).status, 409, 'sem Orca configurado não há como voltar ao modo Orca');
  assert.equal((await pedir('POST', '/api/morph/execucao/modo', { modo: 'xyz' })).status, 400);
  assert.deepEqual((await pedir('GET', '/api/morph/execucao/trocas')).corpo, { trocas: [] });

  const run = await pedir('POST', '/api/morph/execucao/execucoes', {
    videoId: 'video-1', etapa: 'roteiro', titulo: 'x', handoff: { ids: [], caminhos: [], delta: 'd', criterioDePronto: 'c', limites: '', destino: 'canais/x' },
  });
  assert.equal(run.status, 503, 'sem flags reais de modo somente leitura, o provider não fica pronto');
  assert.match(run.corpo.erro, /CLI.*pronta/);
});
