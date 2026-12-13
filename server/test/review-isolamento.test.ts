import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { Barramento } from '../src/eventos.js';
import { FeedbackReview } from '../src/review-service.js';
import { sha256 } from '../src/review-outbox.js';
import { Revisoes } from '../src/revisoes.js';
import { prepararFixtureLeitor } from './review-fixture-data.js';

test('a fixture do leitor é indexada a partir de uma raiz de teste recém-criada', async t => {
  const pasta = await mkdtemp(join(tmpdir(), 'dashboard-reader-isolado-'));
  const anterior = process.env.BRAIN_ROOT;
  process.env.BRAIN_ROOT = pasta;
  const db = new DatabaseSync(':memory:');
  t.after(async () => {
    db.close();
    if (anterior === undefined) delete process.env.BRAIN_ROOT;
    else process.env.BRAIN_ROOT = anterior;
    await rm(pasta, { recursive: true, force: true });
  });
  const { projeto, revisao, artefatos } = await prepararFixtureLeitor(pasta);
  const indice = new Revisoes(db, new Barramento(db), true);
  await indice.reconciliar();
  assert.equal(indice.obter(revisao)?.artefato_principal, 'narrado');
  assert.ok(indice.fixture(revisao, projeto));
  for (const item of artefatos) {
    const arquivo = await indice.arquivo(revisao, item.id);
    assert.ok(arquivo?.buffer);
    assert.equal(sha256(arquivo.buffer), item.sha256);
  }
});

test('restringe fixtures e manifestos removidos em todos os índices, inclusive com SQLite reaproveitado', async t => {
  const pasta = await mkdtemp(join(tmpdir(), 'dashboard-review-isolamento-'));
  process.env.BRAIN_ROOT = pasta;
  process.env.PAINEL_DADOS = pasta;
  process.env.PAINEL_PORTA = '4411';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.PAINEL_PUBLIC_URL = 'https://painel-fixture.ts.net';
  process.env.PAINEL_REVIEW_OWNER = 'revisor-fixture@example.invalid';
  const db = new DatabaseSync(join(pasta, 'painel.db'));
  t.after(async () => {
    db.close();
    await rm(pasta, { recursive: true, force: true }).catch(() => undefined);
  });

  const conteudo = '# Documento de teste';
  async function criar(projeto: string) {
    const id = `review-${projeto}`;
    const trabalho = join(pasta, '02-projetos', projeto, 'doc');
    const pastaRevisao = join(trabalho, 'DOCS', 'revisoes', id);
    const manifesto = join(pastaRevisao, `rev-${id}.json`);
    await mkdir(pastaRevisao, { recursive: true });
    await writeFile(join(trabalho, 'trabalho.json'), JSON.stringify({ project: projeto, work_id: 'doc' }));
    await writeFile(join(trabalho, 'DOCS', 'arquivo.md'), conteudo);
    await writeFile(manifesto, JSON.stringify({
      schema_version: 1, review_id: id, project: projeto, channel_id: projeto, video_id: 'doc',
      title: projeto, stage: 'roteiro', version: 'v001', status: 'aguardando_revisao',
      human_decision_required: true, created_at: '2026-12-05T15:00:00Z', source_manifest: 'doc/trabalho.json',
      primary_artifact: 'roteiro', routing: { responsible_bot: 'TESTE', linear_issue: 'TEST-0', next_stage: 'teste' },
      artifacts: [{ id: 'roteiro', role: 'roteiro', version: 'v001', path: 'doc/DOCS/arquivo.md', sha256: sha256(conteudo) }],
    }));
    return { id, manifesto, trabalho };
  }

  const fixture = await criar('e2e-generico');
  const removido = await criar('revisao-removida');
  const vigente = await criar('revisao-vigente');
  const eventosTeste = new Barramento(db);
  const indiceTeste = new Revisoes(db, eventosTeste, true);
  await indiceTeste.reconciliar();
  assert.ok(indiceTeste.obter(fixture.id));
  assert.ok(await indiceTeste.arquivo(fixture.id, 'roteiro'));
  await rename(removido.manifesto, removido.manifesto + '.backup');

  const eventosReais: Barramento = new Barramento(db, evento => indiceReal.eventoVisivel(evento));
  const indiceReal = new Revisoes(db, eventosReais);
  await indiceReal.reconciliar();
  assert.deepEqual(indiceReal.listar().map(revisao => revisao.id), [vigente.id]);
  assert.deepEqual(eventosReais.replay(0).map(evento => evento.entidade_id), [vigente.id]);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM revisao_manifesto').get()?.total, 3);

  const feedback = new FeedbackReview(db, indiceReal, async () => {
    assert.fail('A outbox real não deve enviar decisões de fixture.');
  }, texto => texto, false, pasta, 1000);
  const id = 'dec-fixture-pendente';
  const arquivo = join(fixture.trabalho, id + '.json');
  for (const modo of [false, true]) {
    db.prepare('INSERT INTO review_outbox(id, revisao, requisicao, arquivo, conteudo) VALUES (?,?,?,?,?)')
      .run(`${id}-${modo}`, fixture.id, `requisicao-${modo}`, arquivo, JSON.stringify({ test: modo }));
  }
  await feedback.processar();
  assert.equal(db.prepare('SELECT SUM(tentativa) AS tentativas FROM review_outbox').get()?.tentativas, 0);

  const { server } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const get = (path: string, headers: Record<string, string> = { host: '127.0.0.1:4411' }) =>
    new Promise<{ status: number; dados: string }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: endereco.port, path, headers }, res => {
      let dados = '';
      res.setEncoding('utf8');
      res.on('data', parte => { dados += parte; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, dados }));
    });
    req.on('error', reject);
    req.end();
  });
  for (const path of ['/api/revisoes', '/api/revisoes-recentes', '/api/atividade']) {
    const resposta = await get(path);
    assert.equal(resposta.status, 200);
    assert.ok(resposta.dados.includes(vigente.id));
    assert.ok(!resposta.dados.includes(fixture.id));
    assert.ok(!resposta.dados.includes(removido.id));
  }
  for (const { id } of [fixture, removido]) {
    const path = `/api/revisoes/${id}`;
    for (const sufixo of ['', '/artefatos/roteiro', '/artefatos/roteiro/feedback', '/artefatos/roteiro/referencia?path=capa.png']) {
      assert.equal((await get(path + sufixo)).status, 404);
    }
  }
  for (const sufixo of ['revisoes', 'contexto-revisao']) {
    assert.equal((await get(`/api/canais/e2e-generico/videos/doc/${sufixo}`)).status, 404);
  }
  const resposta = await get(`/api/revisoes/${vigente.id}/artefatos/roteiro/feedback`);
  assert.equal(resposta.status, 200);
  assert.equal(JSON.parse(resposta.dados).pode_decidir, false);
  assert.equal(JSON.parse(resposta.dados).test, false);
  const outroUsuario = await get(`/api/revisoes/${vigente.id}/artefatos/roteiro/feedback`, {
    host: 'painel-fixture.ts.net', 'tailscale-user-login': 'outra-conta@example.invalid',
  });
  assert.equal(outroUsuario.status, 200);
  assert.equal(JSON.parse(outroUsuario.dados).pode_decidir, false);
  await rename(removido.manifesto + '.backup', removido.manifesto);
  assert.ok(indiceReal.obter(removido.id));
});
