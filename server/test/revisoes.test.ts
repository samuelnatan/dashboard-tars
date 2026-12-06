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
