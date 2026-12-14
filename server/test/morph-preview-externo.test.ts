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
function box(type: string, payload = Buffer.alloc(0)): Buffer {
  const header = Buffer.alloc(8); header.writeUInt32BE(payload.length + 8, 0); header.write(type, 4, 'ascii');
  return Buffer.concat([header, payload]);
}
function mp4Fixture(): Buffer {
  const ftyp = box('ftyp', Buffer.from('isom\0\0\2\0isomiso2', 'binary'));
  const moov = box('moov', Buffer.concat([box('mvhd'), box('trak')]));
  return Buffer.concat([ftyp, moov, box('mdat', Buffer.from([1, 2, 3, 4]))]);
}

async function fixture(t: import('node:test').TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'morph-preview-externo-'));
  const project = join(root, 'motor-data', 'projetos', 'proj-a');
  const output = join(project, 'render', 'preview.mp4');
  await mkdir(join(project, 'render'), { recursive: true });
  const bytes = mp4Fixture(); await writeFile(output, bytes);
  const db = new DatabaseSync(':memory:');
  let current: ContextoPreviewExterno = { projectId: 'proj-a', revisionId: 'rev-0002', revisionHash: 'a'.repeat(64), snapshotHash: 'b'.repeat(64) };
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
  assert.equal(record.revisionId, 'rev-0002');
  assert.equal(record.revisionHash, 'a'.repeat(64));
  assert.equal(record.snapshotHash, 'b'.repeat(64));
  assert.deepEqual((f.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map(x => x.name), ['morph_preview_externo']);
  assert.equal((await f.service.consultar('canal-a', 'video-a', 'samuel')).playbackUrl, `${base}/${record.id}/arquivo`);
  assert.equal((await f.service.arquivo('canal-a', 'video-a', record.id, 'samuel')).size, f.bytes.length);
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
