import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { habilitarPreviewExternoScratch, LABEL_PREVIEW_EXTERNO, PreviewExterno, PreviewExternoErro, tratarPreviewExterno, type ContextoPreviewExterno } from '../src/morph/preview-externo.js';

const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const base = '/api/morph/timeline/canal-a/video-a/external-preview';
function box(type: string, payload?: Uint8Array): Buffer {
  const data = Buffer.from(payload ?? Buffer.alloc(0));
  const header = Buffer.alloc(8); header.writeUInt32BE(data.length + 8, 0); header.write(type, 4, 'ascii');
  return Buffer.concat([header, data]);
}
function word(value: number): Buffer { const bytes = Buffer.alloc(4); bytes.writeUInt32BE(value); return bytes; }
function sampleTableBox(type: string, entry: Buffer): Buffer {
  return box(type, Buffer.concat([Buffer.alloc(4), word(1), entry]));
}
function mp4Fixture(): Buffer {
  const ftyp = box('ftyp', Buffer.from('isom\0\0\x02\0isomiso2', 'binary'));
  const makeMovie = (chunkOffset: number) => {
    const videoHandler = Buffer.alloc(24); videoHandler.write('vide', 8, 'ascii');
    const stsd = box('stsd', Buffer.concat([Buffer.alloc(4), word(1), box('avc1', Buffer.alloc(78))]));
    const stsz = box('stsz', Buffer.concat([Buffer.alloc(4), word(0), word(1), word(4)]));
    const stbl = box('stbl', Buffer.concat([stsd,
      sampleTableBox('stts', Buffer.concat([word(1), word(3000)])),
      sampleTableBox('stsc', Buffer.concat([word(1), word(1), word(1)])), stsz,
      sampleTableBox('stco', word(chunkOffset))]));
    const minf = box('minf', stbl);
    const mdia = box('mdia', Buffer.concat([box('mdhd', Buffer.alloc(24)), box('hdlr', videoHandler), minf]));
    const trak = box('trak', Buffer.concat([box('tkhd', Buffer.alloc(84)), mdia]));
    return box('moov', Buffer.concat([box('mvhd', Buffer.alloc(100)), trak]));
  };
  const preliminaryMovie = makeMovie(0);
  const chunkOffset = ftyp.length + preliminaryMovie.length + 8;
  const moov = makeMovie(chunkOffset);
  return Buffer.concat([ftyp, moov, box('mdat', Buffer.from([1, 2, 3, 4]))]);
}

async function fixture(t: import('node:test').TestContext, legacySchema = false, productionColumnWithoutBackfill = false) {
  const root = await mkdtemp(join(tmpdir(), 'morph-preview-externo-'));
  const project = join(root, 'motor-data', 'projetos', 'proj-a');
  const output = join(project, 'render', 'preview.mp4');
  await mkdir(join(project, 'render'), { recursive: true });
  const bytes = mp4Fixture(); await writeFile(output, bytes);
  const db = new DatabaseSync(':memory:');
  if (legacySchema) db.exec(`CREATE TABLE morph_preview_externo (
    id TEXT PRIMARY KEY, canal TEXT NOT NULL, video_id TEXT NOT NULL, project_id TEXT NOT NULL,
    revision_id TEXT NOT NULL, revision_hash TEXT NOT NULL, snapshot_hash TEXT NOT NULL,
    relative_path TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL,
    label TEXT NOT NULL, state TEXT NOT NULL, registered_by TEXT NOT NULL, registered_at TEXT NOT NULL,
    UNIQUE(canal, video_id, revision_id, sha256)
  )`);
  if (productionColumnWithoutBackfill) db.exec('ALTER TABLE morph_preview_externo ADD COLUMN production_id TEXT');
  let current: ContextoPreviewExterno = { productionId: 'video-a', projectId: 'proj-a', revisionId: 'rev-0002', revisionHash: 'a'.repeat(64), snapshotHash: 'b'.repeat(64) };
  if (legacySchema) db.prepare(`INSERT INTO morph_preview_externo
    (id,canal,video_id,project_id,revision_id,revision_hash,snapshot_hash,relative_path,sha256,bytes,label,state,registered_by,registered_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('legacy-id', 'canal-a', 'video-a', 'proj-a', 'rev-0002', 'a'.repeat(64), 'b'.repeat(64),
    'render/preview.mp4', hash(bytes), bytes.length, LABEL_PREVIEW_EXTERNO, 'scratch_preview_externo', 'samuel', '2026-12-14T00:00:00.000Z');
  const service = new PreviewExterno(db, root, { atual: async () => current }, true);
  const body = { ...current, relativePath: 'render/preview.mp4', sha256: hash(bytes), bytes: bytes.length };
  t.after(async () => { db.close(); await rm(root, { recursive: true, force: true }); });
  return { root, project, output, bytes, db, service, body, setCurrent: (value: ContextoPreviewExterno) => { current = value; } };
}

test('registers an existing MP4 against the current OCE-67 revision without creating render or Review state', async t => {
  const f = await fixture(t);
  const record = await f.service.registrar('canal-a', 'video-a', f.body, 'samuel');
  assert.equal(record.state, 'scratch_preview_externo');
  assert.equal(record.label, LABEL_PREVIEW_EXTERNO);
  assert.equal(record.videoId, 'video-a');
  assert.equal(record.productionId, 'video-a');
  assert.equal(record.revisionId, 'rev-0002');
  assert.equal(record.revisionHash, 'a'.repeat(64));
  assert.equal(record.snapshotHash, 'b'.repeat(64));
  assert.deepEqual((f.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map(x => x.name), ['morph_preview_externo']);
  assert.equal((await f.service.consultar('canal-a', 'video-a', 'samuel')).playbackUrl, `${base}/${record.id}/arquivo`);
  assert.equal((await f.service.arquivo('canal-a', 'video-a', record.id, 'samuel')).size, f.bytes.length);
});

test('migrates an existing scratch preview table to the production binding idempotently', async t => {
  const f = await fixture(t, true);
  const record = await f.service.registrar('canal-a', 'video-a', f.body, 'samuel');
  assert.equal(record.productionId, 'video-a');
  assert.ok((f.db.prepare('PRAGMA table_info(morph_preview_externo)').all() as { name: string }[]).some(c => c.name === 'production_id'));
  new PreviewExterno(f.db, f.root, { atual: async () => f.body }, true);
  assert.equal((f.db.prepare('SELECT production_id FROM morph_preview_externo WHERE id=?').get(record.id) as { production_id: string }).production_id, 'video-a');
});

test('completes an interrupted production_id backfill on the next startup', async t => {
  const f = await fixture(t, true, true);
  const migrated = new PreviewExterno(f.db, f.root, { atual: async () => f.body }, true);
  const row = f.db.prepare('SELECT production_id FROM morph_preview_externo WHERE id=?').get('legacy-id') as { production_id: string };
  assert.equal(row.production_id, 'video-a');
  assert.equal((await migrated.consultar('canal-a', 'video-a', 'samuel')).stale, false);
});

test('rejects an unauthenticated route and keeps the feature disabled when not explicitly enabled', async t => {
  const f = await fixture(t);
  const req = Object.assign(new Readable({ read() { this.push(null); } }), { method: 'GET', headers: {} }) as IncomingMessage;
  const res = {} as ServerResponse;
  const replies: { status: number; body: any }[] = [];
  const handled = await tratarPreviewExterno(f.service, req, res, base, (status, body) => replies.push({ status, body }), () => null);
  assert.equal(handled, true); assert.equal(replies[0]?.status, 403);

  const disabled = new PreviewExterno(f.db, f.root, { atual: async () => f.body }, false);
  await assert.rejects(() => disabled.consultar('canal-a', 'video-a', 'samuel'), (e: unknown) => e instanceof PreviewExternoErro && e.status === 404);
});

test('feature gate requires explicit preview opt-in and both roots inside the same temp scratch', () => {
  const args = { preview: true, explicitOptIn: true, root: 'C:/Temp/morph-scratch', dataDir: 'C:/Temp/morph-scratch/state', tempRoot: 'C:/Temp' };
  assert.equal(habilitarPreviewExternoScratch(args), true);
  assert.equal(habilitarPreviewExternoScratch({ ...args, explicitOptIn: false }), false);
  assert.equal(habilitarPreviewExternoScratch({ ...args, preview: false }), false);
  assert.equal(habilitarPreviewExternoScratch({ ...args, root: 'C:/Users/Sam/TARS-BRAIN', dataDir: 'C:/Users/Sam/TARS-BRAIN/state' }), false);
  assert.equal(habilitarPreviewExternoScratch({ ...args, dataDir: 'C:/Other/state' }), false);
});

test('rejects stale revision or snapshot on registration and playback', async t => {
  const f = await fixture(t);
  await assert.rejects(() => f.service.registrar('canal-a', 'video-a', { ...f.body, snapshotHash: 'c'.repeat(64) }, 'samuel'),
    (e: unknown) => e instanceof PreviewExternoErro && e.codigo === 'PREVIEW_REVISAO_OBSOLETA');
  const record = await f.service.registrar('canal-a', 'video-a', f.body, 'samuel');
  f.setCurrent({ ...f.body, revisionId: 'rev-0003', revisionHash: 'd'.repeat(64), snapshotHash: 'e'.repeat(64) });
  const current = await f.service.consultar('canal-a', 'video-a', 'samuel');
  assert.equal(current.stale, true); assert.equal(current.playbackUrl, null);
  await assert.rejects(() => f.service.arquivo('canal-a', 'video-a', record.id, 'samuel'),
    (e: unknown) => e instanceof PreviewExternoErro && e.codigo === 'PREVIEW_REVISAO_OBSOLETA');
});

test('rejects path traversal, symlink traversal, and a mismatched content hash', async t => {
  const f = await fixture(t);
  await assert.rejects(() => f.service.registrar('canal-a', 'video-a', { ...f.body, relativePath: '../outside.mp4' }, 'samuel'), PreviewExternoErro);
  await assert.rejects(() => f.service.registrar('canal-a', 'video-a', { ...f.body, sha256: 'f'.repeat(64) }, 'samuel'),
    (e: unknown) => e instanceof PreviewExternoErro && e.codigo === 'PREVIEW_HASH_DIVERGENTE');
  const outside = join(f.root, 'outside'); await mkdir(outside); await writeFile(join(outside, 'preview.mp4'), f.bytes);
  try {
    await rm(join(f.project, 'render'), { recursive: true }); await symlink(outside, join(f.project, 'render'), 'junction');
  } catch (e) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes((e as NodeJS.ErrnoException).code ?? '')) { t.skip('Windows symlink privilege unavailable'); return; }
    throw e;
  }
  await assert.rejects(() => f.service.registrar('canal-a', 'video-a', f.body, 'samuel'),
    (e: unknown) => e instanceof PreviewExternoErro && e.codigo === 'PREVIEW_SYMLINK');
});

test('rejects MP4 signatures whose movie and sample table boxes are malformed', async t => {
  const f = await fixture(t);
  const invalid = Buffer.concat([box('ftyp', Buffer.from('isom\0\0\x02\0isomiso2', 'binary')),
    box('moov', Buffer.concat([box('mvhd'), box('trak')])), box('mdat', Buffer.from([1]))]);
  await writeFile(f.output, invalid);
  await assert.rejects(() => f.service.registrar('canal-a', 'video-a', {
    ...f.body, bytes: invalid.length, sha256: hash(invalid),
  }, 'samuel'), (e: unknown) => e instanceof PreviewExternoErro && e.codigo === 'PREVIEW_NAO_MP4');
});

test('rejects MP4 tracks without an audio or video handler and empty sample tables', async t => {
  const f = await fixture(t);
  for (const marker of ['vide', 'stts']) {
    const invalid = Buffer.from(f.bytes);
    if (marker === 'vide') invalid.write('    ', invalid.indexOf('vide'), 'ascii');
    else invalid.writeUInt32BE(0, invalid.indexOf('stts') + 8);
    await writeFile(f.output, invalid);
    await assert.rejects(() => f.service.registrar('canal-a', 'video-a', {
      ...f.body, bytes: invalid.length, sha256: hash(invalid),
    }, 'samuel'), (e: unknown) => e instanceof PreviewExternoErro && e.codigo === 'PREVIEW_NAO_MP4');
  }
});

test('rejects chunks outside mdat or whose complete sample does not fit', async t => {
  const f = await fixture(t);
  const mdat = f.bytes.indexOf('mdat');
  for (const chunkOffset of [f.bytes.length + 100, mdat + 7]) {
    const invalid = Buffer.from(f.bytes);
    invalid.writeUInt32BE(chunkOffset, invalid.indexOf('stco') + 12);
    await writeFile(f.output, invalid);
    await assert.rejects(() => f.service.registrar('canal-a', 'video-a', {
      ...f.body, bytes: invalid.length, sha256: hash(invalid),
    }, 'samuel'), (e: unknown) => e instanceof PreviewExternoErro && e.codigo === 'PREVIEW_NAO_MP4');
  }
});

test('bounds an oversized chunked registration body', async t => {
  const f = await fixture(t);
  const req = Object.assign(new Readable({ read() {
    this.push(Buffer.alloc(12_000, 0x61)); this.push(Buffer.alloc(12_000, 0x62)); this.push(Buffer.alloc(12_000, 0x63)); this.push(null);
  } }), { method: 'POST', headers: {} }) as IncomingMessage;
  const replies: { status: number; body: any }[] = [];
  const handled = await tratarPreviewExterno(f.service, req, {} as ServerResponse, base,
    (status, body) => replies.push({ status, body }), () => 'samuel');
  assert.equal(handled, true); assert.equal(replies[0]?.status, 413);
  assert.equal((f.db.prepare("SELECT count(*) AS n FROM morph_preview_externo").get() as { n: number }).n, 0);
});
