import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Barramento } from '../src/eventos.js';
import { FeedbackReview } from '../src/review-service.js';
import { Revisoes, enviarArtefato } from '../src/revisoes.js';

test('indexa manifestos idempotentemente e serve a revisão exata com Range', async t => {
  const pasta = await mkdtemp(join(tmpdir(), 'dashboard-review-'));
  const anterior = process.env.BRAIN_ROOT;
  process.env.BRAIN_ROOT = pasta;
  t.after(async () => {
    if (anterior === undefined) delete process.env.BRAIN_ROOT;
    else process.env.BRAIN_ROOT = anterior;
    await rm(pasta, { recursive: true, force: true });
  });
  const canal = join(pasta, '02-projetos', 'CANAIS', 'jardim-vertical-em-casa');
  const episodio = join(canal, 'episodios', '04-custo-para-comecar');
  const revisoes = join(episodio, 'revisoes');
  await mkdir(revisoes, { recursive: true });
  await writeFile(join(episodio, 'episodio.json'), JSON.stringify({ channel_id: 'jardim-vertical-em-casa', episode_id: 'jvc-ep004' }));
  const conteudo = Buffer.from('video-range-payload');
  const media = join(episodio, 'preview.mp4');
  await writeFile(media, conteudo);
  const manifest = {
    schema_version: 1, review_id: 'review-jvc-ep004-v001', channel_id: 'jardim-vertical-em-casa',
    video_id: 'jvc-ep004', title: 'EP04', stage: 'preview_480p', version: 'v001',
    status: 'aguardando_revisao', human_decision_required: true, created_at: new Date().toISOString(),
    source_manifest: 'episodios/04-custo-para-comecar/episodio.json',
    artifacts: [{ id: 'preview-480p', role: 'preview', version: 'v001', path: 'episodios/04-custo-para-comecar/preview.mp4',
      mime: 'video/mp4', sha256: createHash('sha256').update(conteudo).digest('hex') }],
  };
  const manifestPath = join(revisoes, 'rev-review-jvc-ep004-v001.json');
  await writeFile(manifestPath, JSON.stringify(manifest));
  const db = new DatabaseSync(':memory:');
  const events = new Barramento(db);
  const index = new Revisoes(db, events);
  await index.reconciliar();
  await index.reconciliar();
  assert.equal(index.listar().length, 1);
  assert.equal(events.cursor, 1);

  const rangeServer = createServer(async (req, res) => {
    const artifact = await index.arquivo(manifest.review_id, 'preview-480p');
    if (!artifact) { res.writeHead(404).end(); return; }
    enviarArtefato(req, res, artifact);
  });
  rangeServer.listen(0, '127.0.0.1');
  await once(rangeServer, 'listening');
  t.after(async () => { rangeServer.closeAllConnections(); rangeServer.close(); await once(rangeServer, 'close'); db.close(); });
  const port = (rangeServer.address() as { port: number }).port;
  const partial = await fetch(`http://127.0.0.1:${port}/preview`, { headers: { Range: 'bytes=2-6' } });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-range'), `bytes 2-6/${conteudo.length}`);
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()), conteudo.subarray(2, 7));
  const invalid = await fetch(`http://127.0.0.1:${port}/preview`, { headers: { Range: 'bytes=500-' } });
  assert.equal(invalid.status, 416);

  const old = index.obter(manifest.review_id)!;
  const next = { ...manifest, review_id: 'review-jvc-ep004-v002', version: 'v002',
    created_at: new Date(Date.now() + 1000).toISOString(),
    artifacts: [{ ...manifest.artifacts[0]!, id: 'preview-480p-v002', version: 'v002' }] };
  await writeFile(join(revisoes, 'rev-review-jvc-ep004-v002.json'), JSON.stringify(next));
  await index.reconciliar();
  assert.equal(index.listar().length, 2);
  assert.equal(events.cursor, 2);
  assert.equal(events.replay(1)[0]?.tipo, 'revisao.mudou');
  assert.equal(index.obter(old.id)?.versao, 'v001');
  assert.equal(index.obter(old.id)?.estado, 'substituida');
  assert.ok(await index.arquivo(old.id, 'preview-480p'));

  const moderna = join(episodio, 'DOCS', 'revisoes', next.review_id);
  await mkdir(moderna, { recursive: true });
  const caminhoModerno = join(moderna, `rev-${next.review_id}.json`);
  await writeFile(caminhoModerno, JSON.stringify(next));
  await index.reconciliar();
  assert.equal(index.listar().length, 2);
  assert.equal(index.obter(next.review_id)?.diagnostico, undefined);
  assert.ok(await index.arquivo(next.review_id, 'preview-480p-v002'));
  await writeFile(join(revisoes, `rev-${next.review_id}.json`), JSON.stringify({ ...next, title: 'Cópia divergente' }));
  await index.reconciliar();
  assert.equal(index.listar().length, 2);
  assert.equal(index.obter(next.review_id)?.diagnostico, 'manifesto_divergente');
  await writeFile(join(episodio, 'episodio.json'), JSON.stringify({
    channel_id: 'jardim-vertical-em-casa', episode_id: 'jvc-ep004',
    current: { review_id: next.review_id, line: 'principal', stage: 'previa', version: 'v002' },
    test: true,
  }));
  await index.reconciliar();
  assert.equal(await index.alvoDecisao(old.id, 'preview-480p', old.manifesto_sha256!), null);
  assert.equal(await index.alvoDecisao(next.review_id, 'preview-480p-v002', index.obter(next.review_id)!.manifesto_sha256!), null);

  const changed = { ...manifest, title: 'Tentativa de alterar versão antiga' };
  await writeFile(manifestPath, JSON.stringify(changed));
  await index.reconciliar();
  assert.equal(index.obter(manifest.review_id)?.titulo, 'EP04');

  const escaped = { ...manifest, review_id: 'review-escape', artifacts: [{ ...manifest.artifacts[0]!, id: 'escape', path: '../../outside.mp4' }] };
  await writeFile(join(revisoes, 'rev-review-escape.json'), JSON.stringify(escaped));
  await index.reconciliar();
  assert.equal(index.obter('review-escape'), null);
  const outside = join(pasta, 'outside');
  await mkdir(outside);
  await writeFile(join(outside, 'media.mp4'), 'outside-root');
  let junction = false;
  try { await symlink(outside, join(episodio, 'junction'), 'junction'); junction = true; } catch { /* Host sem privilégio para criar junction. */ }
  if (junction) {
    const symlinkEscape = { ...manifest, review_id: 'review-junction-escape', artifacts: [{ ...manifest.artifacts[0]!,
      id: 'junction-escape', path: 'episodios/04-custo-para-comecar/junction/media.mp4' }] };
    await writeFile(join(revisoes, 'rev-review-junction-escape.json'), JSON.stringify(symlinkEscape));
    await index.reconciliar();
    assert.equal(index.obter('review-junction-escape'), null);
  }
  assert.equal(JSON.parse(await readFile(join(episodio, 'episodio.json'), 'utf8')).active_version, undefined);
});

test('resolve as revisões de roteiro e locução de forma independente no mesmo episodio.json', async t => {
  const raiz = await mkdtemp(join(tmpdir(), 'dashboard-review-gates-'));
  const brainAnterior = process.env.BRAIN_ROOT;
  process.env.BRAIN_ROOT = raiz;
  const db = new DatabaseSync(':memory:');
  t.after(async () => {
    db.close();
    if (brainAnterior === undefined) delete process.env.BRAIN_ROOT;
    else process.env.BRAIN_ROOT = brainAnterior;
    await rm(raiz, { recursive: true, force: true });
  });

  const canal = 'jardim-fixture';
  const episodio = 'ep003';
  const pasta = join(raiz, '02-projetos', 'CANAIS', canal, 'episodios', episodio);
  await mkdir(pasta, { recursive: true });
  const conteudo = 'Artefato de teste';
  const sha256 = createHash('sha256').update(conteudo).digest('hex');
  const roteiroAntigo = 'review-roteiro-v001';
  const roteiro = 'review-roteiro-v002-final';
  const voz = 'review-locucao-v002-final';
  const vozAntiga = 'review-locucao-v001';
  const vozHistorica = 'review-locucao-historica';
  const origem = {
    channel_id: canal, episode_id: episodio, test: true,
    current: { line: 'reboot', stage: 'editorial' },
    lines: {
      historica: { status: 'congelada', gates: { G03: { status: 'aprovado', review_id: vozHistorica } } },
      reboot: {
        status: 'ativa',
        stages: { editorial: { current_version: 'v002' }, voz: { current_version: 'v002' } },
        gates: { G02: { status: 'aguardando_samuel', review_id: roteiro }, G03: { status: 'aguardando_samuel', review_id: voz } },
      },
    },
  };
  const caminhoOrigem = join(pasta, 'episodio.json');
  await writeFile(caminhoOrigem, JSON.stringify(origem));

  async function publicar(id: string, stage: 'roteiro' | 'locucao', version: string,
    created_at: string, supersedes?: string, line = 'reboot') {
    const destino = join(pasta, 'DOCS', 'revisoes', id);
    await mkdir(destino, { recursive: true });
    const ext = stage === 'locucao' ? 'mp3' : 'md';
    await writeFile(join(destino, `artefato.${ext}`), conteudo);
    await writeFile(join(destino, `rev-${id}.json`), JSON.stringify({
      schema_version: 1, review_id: id, channel_id: canal, video_id: episodio,
      title: id, stage, version, created_at, status: 'aguardando_revisao', human_decision_required: true,
      source_manifest: `episodios/${episodio}/episodio.json`, primary_artifact: 'principal',
      routing: { responsible_bot: 'TESTE', linear_issue: 'TEST-1', next_stage: 'estatico' },
      studio: { line, stage_key: stage === 'locucao' ? 'voz' : 'editorial', gate: stage === 'locucao' ? 'G03' : 'G02', supersedes },
      artifacts: [{ id: 'principal', role: stage, version, path: `episodios/${episodio}/DOCS/revisoes/${id}/artefato.${ext}`, sha256 }],
    }));
  }
  await publicar(roteiroAntigo, 'roteiro', 'roteiro-v001', '2026-12-05T00:00:00Z');
  await publicar(roteiro, 'roteiro', 'roteiro-v002-final', '2026-12-06T00:00:00Z', roteiroAntigo);
  await publicar(vozAntiga, 'locucao', 'locucao-v001', '2026-12-07T00:00:00Z');
  await publicar(voz, 'locucao', 'locucao-v002-final', '2026-12-06T00:00:00Z');
  await publicar(vozHistorica, 'locucao', 'locucao-v001', '2026-12-05T00:00:00Z', voz, 'historica');
  const index = new Revisoes(db, new Barramento(db), true);
  const feedback = new FeedbackReview(db, index, async () => assert.fail('Comentário não envia webhook.'),
    texto => texto, true, raiz, 1000);
  const autor = { kind: 'humana' as const, id: 'fixture', name: 'Revisor', role: 'revisor' };
  await index.reconciliar();

  for (const id of [roteiro, voz]) {
    assert.equal(index.obter(id)?.vigente, true);
    assert.equal(index.obter(id)?.estado, 'aguardando_revisao');
    assert.equal((await feedback.obter(id, 'principal', autor)).pode_decidir, true);
    assert.ok(await index.alvoDecisao(id, 'principal', index.obter(id)!.manifesto_sha256!));
  }
  for (const [anterior, atual, versao] of [[roteiroAntigo, roteiro, 'roteiro-v002-final'], [vozAntiga, voz, 'locucao-v002-final']]) {
    assert.equal(index.obter(anterior!)?.estado, 'substituida');
    assert.deepEqual(index.obter(anterior!)?.revisao_atual, { id: atual, versao, artefato_principal: 'principal' });
    assert.equal(await index.alvoDecisao(anterior!, 'principal', index.obter(anterior!)!.manifesto_sha256!), null);
  }
  assert.equal(index.obter(vozHistorica)?.vigente, false);
  assert.equal(index.obter(vozHistorica)?.revisao_atual, undefined);

  const comentario = await feedback.alterar(voz, 'principal', autor, { acao: 'comentar', kind: 'geral', texto: 'aprovado' });
  assert.equal(comentario.comentarios[0]?.text, 'aprovado');
  assert.deepEqual(comentario.decisoes, []);
  assert.equal(comentario.pode_decidir, true);
  await feedback.processar();
  assert.deepEqual(db.prepare('SELECT id FROM review_outbox').all(), []);

  await writeFile(caminhoOrigem, JSON.stringify({
    ...origem,
    current: { ...origem.current, review_id: roteiro },
    lines: { ...origem.lines, reboot: { ...origem.lines.reboot, gates: { G02: origem.lines.reboot.gates.G02 } } },
  }));
  await index.reconciliar();
  assert.equal(index.obter(voz)?.vigente, true, 'current_version da voz funciona sem ponteiro de G03');
  assert.ok(await index.alvoDecisao(voz, 'principal', index.obter(voz)!.manifesto_sha256!));

  origem.lines.reboot.gates.G02.status = 'aprovado';
  origem.lines.reboot.gates.G03.status = 'aprovado';
  await writeFile(caminhoOrigem, JSON.stringify(origem));
  await index.reconciliar();
  for (const id of [roteiro, voz]) {
    assert.equal(index.obter(id)?.vigente, true);
    assert.equal(index.obter(id)?.estado, 'aprovada');
    assert.equal((await feedback.obter(id, 'principal', autor)).pode_decidir, false);
    assert.equal(await index.alvoDecisao(id, 'principal', index.obter(id)!.manifesto_sha256!), null);
  }
});
