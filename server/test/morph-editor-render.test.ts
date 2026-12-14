import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import type { EditorRenderSnapshot } from '../../shared/morph.js';
import { EditorRenderErro, EditorRenderJobs, hashEditorInput, validarEditorSnapshot } from '../src/morph/editor-render.js';
import { Despachante } from '../src/morph/despachante.js';
import { FilaRender } from '../src/morph/fila.js';
import { blobDeHash } from '../src/morph/arquivos.js';
import { tratarTimeline } from '../src/morph/timeline-rotas.js';

function setup() {
  const db = new DatabaseSync(':memory:');
  const fila = new FilaRender(db);
  const revision = { id: 'rev-0001', hash: 'a'.repeat(64), ativos: [] as { id: string; sha256: string }[] };
  let head: { id: string; hash: string; atual: boolean; ativos: { id: string; sha256: string }[] } = { ...revision, atual: true };
  const revisoes = {
    abrir: async (_canal: string, _episodio: string, _ref: string) => ({ revisao: revision, timeline: { sequencias: [] } }),
    listar: async () => ({ cabeca: head.id, revisoes: [{ ...head }] }),
  };
  const jobs = new EditorRenderJobs(db, fila, revisoes, { pastaDoCanal: async () => process.cwd() } as never);
  const unsigned: Omit<EditorRenderSnapshot, 'inputHash'> & { snapshot: Record<string, unknown> & { revisionHash: string } } = {
    projectId: 'ep05-validation', revisionId: 'rev-0001', operationId: 'op-0001', operation: 'preview', sceneIds: [], profile: '480p',
    snapshot: { revisionHash: revision.hash, sequencias: [] }, assets: [],
  };
  const editor: EditorRenderSnapshot = { ...unsigned, inputHash: hashEditorInput(unsigned) };
  return { db, fila, jobs, editor, revision, setHead: (id: string, hash: string) => { head = { ...revision, id, hash, atual: true }; } };
}

test('editor snapshot é imutável, allowlisted e exige exatamente uma cena na regeneração', () => {
  const { editor } = setup();
  assert.deepEqual(validarEditorSnapshot(editor), editor);
  assert.throws(() => validarEditorSnapshot({ ...editor, snapshot: { revisionHash: editor.snapshot.revisionHash, sequencias: [{ changed: true }] } }), EditorRenderErro);
  assert.throws(() => validarEditorSnapshot({ ...editor, assets: [{ id: 'asset-one', sha256: 'b'.repeat(64), relativePath: '../../secrets' }] }), /caminho relativo seguro/);
  const badRegen = { ...editor, operation: 'regenerate_scene' as const };
  assert.throws(() => validarEditorSnapshot({ ...badRegen, inputHash: hashEditorInput(badRegen) }), /exatamente uma cena/);
});

test('fila canônica deduplica operationId e status descarta artefato quando a revisão ficou stale', async () => {
  const { db, fila, jobs, editor, revision, setHead } = setup();
  const a = await jobs.criar('jardim-vertical', 'ep05', editor);
  const b = await jobs.criar('jardim-vertical', 'ep05', editor);
  assert.equal(a.reaproveitado, false);
  assert.equal(b.reaproveitado, true);
  assert.equal(a.job.id, b.job.id);
  assert.equal(fila.listar().length, 1, 'retry idempotente não duplica trabalho pesado');
  const claim = fila.reivindicar('sampc')!;
  const sha = 'c'.repeat(64);
  fila.concluir(a.job.id, claim.cerca, { nome: 'preview.mp4', caminho: 'C:\\render\\preview.mp4', sha256: sha, bytes: 500, duracao_s: 10,
    streams: [{ tipo: 'video', codec: 'h264', largura: 854, altura: 480 }, { tipo: 'audio', codec: 'aac', duracao_s: 10 }], volume_medio_db: -20 });
  const recebido = { job_id: a.job.id, nome: 'preview.mp4', sha256: sha, bytes: 500, caminho: 'cc/hash/preview.mp4', recebido_em: new Date().toISOString() };
  const accepted = await jobs.status(a.job.id, recebido);
  assert.equal(accepted.stale, false);
  assert.equal(accepted.recebido?.sha256, recebido.sha256);
  await assert.rejects(() => jobs.status(a.job.id, { ...recebido, sha256: 'f'.repeat(64) }), /Artifact não corresponde/);
  setHead('rev-0002', 'd'.repeat(64));
  const stale = await jobs.status(a.job.id, recebido);
  assert.equal(stale.stale, true);
  assert.equal(stale.recebido, null, 'resultado velho nunca se aplica à revisão nova');
  assert.equal(db.prepare('SELECT estado FROM morph_editor_render_jobs WHERE job_id=?').get(a.job.id)?.estado, 'stale');
});

test('operationId não pode ser reutilizado com outro hash e revisão deve corresponder ao snapshot', async () => {
  const { jobs, editor } = setup();
  await jobs.criar('jardim-vertical', 'ep05', editor);
  const { inputHash: _oldHash, ...base } = editor;
  const unsigned = { ...base, operation: 'regenerate_scene' as const, sceneIds: ['0'] };
  const diferente = { ...unsigned, inputHash: hashEditorInput(unsigned) };
  await assert.rejects(() => jobs.criar('jardim-vertical', 'ep05', diferente), /operationId já usado/);
});

test('staging de asset exige allowlist e cerca ativa; cancelamento fences novas leituras', () => {
  const { fila, editor } = setup();
  const { inputHash: _oldHash, ...base } = editor;
  const unsigned = { ...base, assets: [{ id: 'asset-one', sha256: 'b'.repeat(64), relativePath: 'assets/voice.mp3' }] };
  const staged = { ...unsigned, inputHash: hashEditorInput(unsigned) };
  const { job } = fila.enfileirar('editor', { editor: staged });
  const lease = fila.reivindicar('sampc')!;
  assert.doesNotThrow(() => fila.validarAssetEditor(job.id, lease.cerca, 'asset-one', 'b'.repeat(64)));
  assert.throws(() => fila.validarAssetEditor(job.id, lease.cerca, 'other', 'b'.repeat(64)), /não pertence ao snapshot/);
  assert.throws(() => fila.validarAssetEditor(job.id, lease.cerca + 1, 'asset-one', 'b'.repeat(64)), /lease/);
  fila.cancelar(job.id);
  assert.throws(() => fila.validarAssetEditor(job.id, lease.cerca, 'asset-one', 'b'.repeat(64)), /cancelado/);
  assert.throws(() => fila.concluir(job.id, lease.cerca, { nome: 'late.mp4', caminho: 'late.mp4', sha256: 'c'.repeat(64), bytes: 1,
    duracao_s: 1, streams: [{ tipo: 'video', codec: 'h264', largura: 854, altura: 480 }], volume_medio_db: null }), /cancelado/);
});

test('API do editor cria, consulta e cancela pela mesma fila canônica', async () => {
  const { jobs, fila, editor } = setup();
  const render = { fila, despachante: { acordar() {} }, recebedor: null } as never;
  const chamada = async (method: string, path: string, body?: unknown) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify({ editor: body }))]) as Readable & { method: string };
    req.method = method;
    let resposta: { status: number; dados: any } | null = null;
    const handled = await tratarTimeline({} as never, {} as never, {} as never, {} as never, {} as never, jobs, render,
      req as never, path, (status, dados) => { resposta = { status, dados }; });
    assert.equal(handled, true);
    return resposta!;
  };
  const base = '/api/morph/timeline/jardim-vertical/ep05/editor-jobs';
  const created = await chamada('POST', base, editor);
  assert.equal(created.status, 202);
  const jobId = created.dados.job.id as string;
  const status = await chamada('GET', `${base}/${jobId}`);
  assert.equal(status.dados.job.id, jobId);
  assert.equal(status.dados.previsualizacaoUrl, null);
  const canceled = await chamada('POST', `${base}/${jobId}`);
  assert.equal(canceled.dados.job.estado, 'cancelado');
  assert.equal(fila.obter(jobId).tentativas, 0);
});

test('editor idempotente aguarda executor offline sem reivindicar nem consumir tentativa', async () => {
  const { fila, jobs, editor } = setup();
  const first = await jobs.criar('jardim-vertical', 'ep05', editor);
  const retry = await jobs.criar('jardim-vertical', 'ep05', editor);
  assert.equal(retry.reaproveitado, true);
  let launches = 0;
  const dispatcher = new Despachante(fila, {
    nome: 'sampc-offline',
    async disponivel() { return { ok: false, motivo: 'offline' }; },
    async lancar() { launches++; throw new Error('não deveria lançar'); },
  }, { token: 'test', porta: 1 });
  await dispatcher.verificar();
  assert.equal(dispatcher.estado().estado, 'indisponivel');
  assert.equal(launches, 0);
  assert.equal(fila.obter(first.job.id).tentativas, 0);
});

test('edição nova cancela job editor ainda pendente ou executando e fences seu resultado', async () => {
  const { fila, jobs, editor, setHead } = setup();
  const { job } = await jobs.criar('jardim-vertical', 'ep05', editor);
  const lease = fila.reivindicar('sampc')!;
  setHead('rev-0002', 'e'.repeat(64));
  const status = await jobs.status(job.id, null);
  assert.equal(status.stale, true);
  assert.equal(status.job.estado, 'cancelado');
  assert.throws(() => fila.concluir(job.id, lease.cerca, { nome: 'late.mp4', caminho: 'late.mp4', sha256: 'c'.repeat(64), bytes: 1,
    duracao_s: 1, streams: [{ tipo: 'video', codec: 'h264', largura: 854, altura: 480 }], volume_medio_db: null }), /cancelado/);
});

test('fetch do artefato revalida a revisão e recusa URL antiga antes de abrir o arquivo', async () => {
  const { jobs, fila, editor, setHead } = setup();
  const { job } = await jobs.criar('jardim-vertical', 'ep05', editor);
  const lease = fila.reivindicar('sampc')!;
  const sha = 'c'.repeat(64);
  fila.concluir(job.id, lease.cerca, { nome: 'preview.mp4', caminho: 'preview.mp4', sha256: sha, bytes: 123,
    duracao_s: 1, streams: [{ tipo: 'video', codec: 'h264', largura: 854, altura: 480 }, { tipo: 'audio', codec: 'aac', duracao_s: 1 }], volume_medio_db: -20 });
  const recebido = { job_id: job.id, nome: 'preview.mp4', sha256: sha, bytes: 123, caminho: 'received/hash/preview.mp4', recebido_em: new Date().toISOString() };
  setHead('rev-0002', 'd'.repeat(64));
  let opened = 0;
  const response: { value?: { status: number; body: any } } = {};
  const req = Readable.from([]) as Readable & { method: string };
  req.method = 'GET';
  const res = { writeHead() { opened++; return this; }, end() { opened++; return this; } };
  await tratarTimeline({} as never, {} as never, {} as never, {} as never, {} as never, jobs,
    { fila, despachante: null, recebedor: { obter: () => recebido, receber: async () => recebido, arquivoRecebido: () => { opened++; return 'preview.mp4'; } } as never } as never,
    req as never, `/api/morph/timeline/jardim-vertical/ep05/editor-jobs/${job.id}/arquivo`,
    (status, body) => { response.value = { status, body }; }, res as never);
  assert.equal(response.value?.status, 409);
  assert.equal(response.value?.body.codigo, 'PREVIEW_STALE');
  assert.equal(opened, 0, 'no stale artifact file is opened or streamed');
});

test('staging aplica limite individual e agregado antes de criar job ou codificar base64', async t => {
  const root = await mkdtemp(join(tmpdir(), 'morph-editor-size-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const validarTamanhos = async (sizes: number[]) => {
    const db = new DatabaseSync(':memory:');
    const fila = new FilaRender(db);
    const activos = [] as { id: string; sha256: string }[];
    const assets = [] as { id: string; sha256: string; relativePath: string }[];
    for (let i = 0; i < sizes.length; i++) {
      const bytes = Buffer.alloc(sizes[i]!, i + 1);
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      const id = `asset-${i}`;
      const destino = join(root, blobDeHash(sha256));
      await mkdir(join(destino, '..'), { recursive: true });
      await writeFile(destino, bytes);
      activos.push({ id, sha256 });
      assets.push({ id, sha256, relativePath: `assets/${id}.bin` });
    }
    const revision = { id: 'rev-0001', hash: 'a'.repeat(64), ativos: activos };
    const timeline = { sequencias: [] };
    const revisoes = { abrir: async () => ({ revisao: revision, timeline }), listar: async () => ({ cabeca: revision.id, revisoes: [{ ...revision, atual: true }] }) };
    const jobs = new EditorRenderJobs(db, fila, revisoes, { pastaDoCanal: async () => root } as never, { porAsset: 10, total: 15 });
    const unsigned = { projectId: 'scratch', revisionId: revision.id, operationId: `cap-${sizes.join('-')}`, operation: 'preview' as const, sceneIds: [] as string[], profile: '480p' as const,
      snapshot: { ...timeline, revisionHash: revision.hash }, assets };
    const editor = { ...unsigned, inputHash: hashEditorInput(unsigned) };
    return jobs.criar('jardim-vertical', 'ep05', editor);
  };
  await assert.rejects(() => validarTamanhos([11]), /per-file byte limit/);
  await assert.rejects(() => validarTamanhos([8, 8]), /aggregate byte limit/);
});
