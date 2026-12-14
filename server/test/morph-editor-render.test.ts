import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import type { EditorRenderSnapshot } from '../../shared/morph.js';
import { EditorRenderErro, EditorRenderJobs, hashEditorInput, validarEditorSnapshot } from '../src/morph/editor-render.js';
import { Despachante } from '../src/morph/despachante.js';
import { stagearAssetsEditor } from '../src/morph/executor.js';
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
  const unsigned = { ...base, snapshot: { ...base.snapshot, acervo: { 'asset-one': { tipo: 'audio', caminho: 'assets/voice.mp3' } } }, assets: [{ id: 'asset-one', sha256: 'b'.repeat(64), relativePath: 'assets/voice.mp3' }] };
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
    const acervo = Object.fromEntries(assets.map(a => [a.id, { tipo: 'video', caminho: a.relativePath }]));
    const revision = { id: 'rev-0001', hash: 'a'.repeat(64), ativos: activos };
    const timeline = { sequencias: [], acervo };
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

const SHA_A = 'b'.repeat(64);
const acervoDe = (assets: { id: string; relativePath: string }[]) => Object.fromEntries(assets.map(a => [a.id, { tipo: 'video', caminho: a.relativePath }]));
const assinar = (assets: { id: string; sha256: string; relativePath: string }[], snapshot: Record<string, unknown> = { revisionHash: 'a'.repeat(64), sequencias: [], acervo: acervoDe(assets) }) => {
  const unsigned = { projectId: 'ep05', revisionId: 'rev-0001', operationId: 'op-paths', operation: 'preview' as const, sceneIds: [] as string[], profile: '480p' as const, snapshot, assets };
  return { ...unsigned, inputHash: hashEditorInput(unsigned) } as EditorRenderSnapshot;
};

test('contrato aceita os caminhos canônicos do Brain (media/shots/*.mp4, audio/narracao.wav) e os namespaces históricos', () => {
  for (const relativePath of ['media/shots/shot-01.mp4', 'media/shots/cena_02.v2.mp4', 'audio/narracao.wav', 'assets/voice.mp3', 'midia/cena-a.mp4', 'cenas/a/b.mp4', 'saida/video_final.mp4']) {
    const editor = assinar([{ id: 'asset-one', sha256: SHA_A, relativePath }]);
    assert.equal(validarEditorSnapshot(editor).assets[0]!.relativePath, relativePath, relativePath);
  }
});

test('contrato recusa traversal, absoluto, unidade, barra invertida, NUL e prefixos não autorizados', () => {
  const ruins = [
    '../audio/narracao.wav', 'media/shots/../../secrets.mp4', 'media/../audio/narracao.wav', './audio/narracao.wav', 'audio//narracao.wav',
    '/audio/narracao.wav', '/etc/passwd', 'C:/media/shots/a.mp4', 'C:\\media\\shots\\a.mp4', 'media\\shots\\a.mp4', 'media/shots/a.mp4\0',
    'audio/outra.wav', 'audio/narracao.mp3', 'audio/sub/narracao.wav', 'audio/narracao.wav/x', 'media/shots/a.wav', 'media/shots/sub/a.mp4', 'media/shots/.mp4', 'media/shots/.hidden.mp4',
    'media/outros/a.mp4', 'media/a.mp4', 'projetos/x/a.mp4', 'motor-data/a.mp4', 'Media/shots/a.mp4', 'media/shots/a.MP4', 'media/shots/a b.mp4', 'assets', 'saida', '',
  ];
  for (const relativePath of ruins) {
    assert.throws(() => validarEditorSnapshot(assinar([{ id: 'asset-one', sha256: SHA_A, relativePath }])), EditorRenderErro, JSON.stringify(relativePath));
  }
});

test('API de staging (criar) aceita o manifesto canônico e guarda os mesmos caminhos no snapshot do job', async t => {
  const root = await mkdtemp(join(tmpdir(), 'morph-editor-canon-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const db = new DatabaseSync(':memory:');
  const fila = new FilaRender(db);
  const arquivos = [{ id: 'shot-01', relativePath: 'media/shots/shot-01.mp4', bytes: Buffer.from('video') }, { id: 'narracao', relativePath: 'audio/narracao.wav', bytes: Buffer.from('voz') }];
  const assets = [] as { id: string; sha256: string; relativePath: string }[];
  for (const a of arquivos) {
    const sha256 = createHash('sha256').update(a.bytes).digest('hex');
    const destino = join(root, blobDeHash(sha256));
    await mkdir(join(destino, '..'), { recursive: true });
    await writeFile(destino, a.bytes);
    assets.push({ id: a.id, sha256, relativePath: a.relativePath });
  }
  const revision = { id: 'rev-0001', hash: 'a'.repeat(64), ativos: assets.map(({ id, sha256 }) => ({ id, sha256 })) };
  const timeline = { acervo: { 'shot-01': { caminho: 'media/shots/shot-01.mp4' }, narracao: { caminho: 'audio/narracao.wav' } } };
  const revisoes = { abrir: async () => ({ revisao: revision, timeline }), listar: async () => ({ cabeca: revision.id, revisoes: [{ ...revision, atual: true }] }) };
  const jobs = new EditorRenderJobs(db, fila, revisoes, { pastaDoCanal: async () => root } as never);
  const editor = assinar(assets, { ...timeline, revisionHash: revision.hash });
  const { job } = await jobs.criar('jardim-vertical', 'ep05', editor);
  const guardado = validarEditorSnapshot(fila.obter(job.id).entradas.editor);
  assert.deepEqual(guardado.assets.map(a => a.relativePath), ['media/shots/shot-01.mp4', 'audio/narracao.wav']);
  const acervo = (guardado.snapshot as typeof timeline).acervo as Record<string, { caminho: string }>;
  for (const a of guardado.assets) assert.equal(acervo[a.id]!.caminho, a.relativePath, `snapshot referencia ${a.id} no mesmo caminho do manifesto`);
  const proibido = assinar([{ ...assets[0]!, relativePath: 'projetos/x/shot-01.mp4' }], { ...timeline, revisionHash: revision.hash });
  await assert.rejects(() => jobs.criar('jardim-vertical', 'ep05', proibido), EditorRenderErro);
});

test('staging grava cada asset exatamente em snapshot.acervo[*].caminho (path preservado) e recusa símbolos/escapes', async t => {
  const base = await mkdtemp(join(tmpdir(), 'morph-editor-stage-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const copia = join(base, 'copia');
  await mkdir(copia, { recursive: true });
  const conteudo: Record<string, Buffer> = { 'media/shots/shot-01.mp4': Buffer.from('VIDEO-1'), 'audio/narracao.wav': Buffer.from('NARRACAO') };
  const assets = Object.entries(conteudo).map(([relativePath, bytes]) => ({ id: relativePath.replace(/\W/g, '-'), sha256: createHash('sha256').update(bytes).digest('hex'), relativePath }));
  const snapshot = { acervo: Object.fromEntries(assets.map(a => [a.id, { caminho: a.relativePath }])) };
  const baixados: string[] = [];
  const staged = await stagearAssetsEditor(copia, assets, async a => { baixados.push(a.id); return conteudo[a.relativePath]!; });
  assert.deepEqual(staged, Object.values(snapshot.acervo).map(m => m.caminho), 'o caminho gravado é o caminho referenciado pelo snapshot');
  for (const [rel, bytes] of Object.entries(conteudo)) assert.deepEqual(await readFile(join(copia, ...rel.split('/'))), bytes, rel);
  assert.equal(baixados.length, 2);
  // Reexecução é idempotente: arquivo igual preexistente não rebaixa.
  await stagearAssetsEditor(copia, assets, async () => { throw new Error('não deveria baixar'); });
  // Caminhos fora do contrato nunca tocam o disco.
  for (const relativePath of ['../fora.mp4', '/abs/a.mp4', 'C:/a.mp4', 'media\\shots\\a.mp4', 'projetos/x.mp4', 'media/shots/../../x.mp4']) {
    await assert.rejects(() => stagearAssetsEditor(copia, [{ id: 'x', sha256: SHA_A, relativePath }], async () => Buffer.from('x')), /contrato editor/, relativePath);
  }
  // Symlink/junction que aponta para fora da cópia é recusado antes de gravar.
  const fora = join(base, 'fora');
  await mkdir(fora, { recursive: true });
  try { await symlink(fora, join(copia, 'media', 'link'), 'junction'); await rm(join(copia, 'media', 'shots'), { recursive: true }); await symlink(fora, join(copia, 'media', 'shots'), 'junction'); } catch { return; }
  const bytes = Buffer.from('ESCAPE');
  await assert.rejects(() => stagearAssetsEditor(copia, [{ id: 'esc', sha256: createHash('sha256').update(bytes).digest('hex'), relativePath: 'media/shots/escape.mp4' }], async () => bytes));
  await assert.rejects(() => readFile(join(fora, 'escape.mp4')), 'nada foi gravado fora da cópia');
});

// ---- Autoridade: snapshot.acervo[*].caminho ↔ manifesto allowlisted (id + relativePath + SHA) ----
async function montarAutoridade(t: { after(fn: () => unknown): void }, sufixo: string) {
  const root = await mkdtemp(join(tmpdir(), `morph-editor-bind-${sufixo}-`));
  t.after(() => rm(root, { recursive: true, force: true }));
  const db = new DatabaseSync(':memory:');
  const fila = new FilaRender(db);
  const arquivos = [{ id: 'shot-01', relativePath: 'media/shots/shot-01.mp4', bytes: Buffer.from('video') }, { id: 'narracao', relativePath: 'audio/narracao.wav', bytes: Buffer.from('voz') }];
  const assets = [] as { id: string; sha256: string; relativePath: string }[];
  for (const a of arquivos) {
    const sha256 = createHash('sha256').update(a.bytes).digest('hex');
    const destino = join(root, blobDeHash(sha256));
    await mkdir(join(destino, '..'), { recursive: true });
    await writeFile(destino, a.bytes);
    assets.push({ id: a.id, sha256, relativePath: a.relativePath });
  }
  const revision = { id: 'rev-0001', hash: 'a'.repeat(64), ativos: assets.map(({ id, sha256 }) => ({ id, sha256 })) };
  const contadores = { abrir: 0, revisoesCriadas: 0 };
  const montar = (timeline: Record<string, unknown>) => {
    const revisoes = { abrir: async () => { contadores.abrir++; return { revisao: revision, timeline }; }, listar: async () => ({ cabeca: revision.id, revisoes: [{ ...revision, atual: true }] }) };
    return new EditorRenderJobs(db, fila, revisoes, { pastaDoCanal: async () => root } as never);
  };
  const acervoOk = acervoDe(assets);
  const enviar = async (timeline: Record<string, unknown>, manifesto = assets, op = 'op-bind') => {
    const jobs = montar(timeline);
    const unsigned = { projectId: 'ep05', revisionId: revision.id, operationId: op, operation: 'preview' as const, sceneIds: [] as string[], profile: '480p' as const, snapshot: { ...timeline, revisionHash: revision.hash }, assets: manifesto };
    const editor = { ...unsigned, inputHash: hashEditorInput(unsigned) } as EditorRenderSnapshot;
    const render = { fila, despachante: { acordar() {} }, recebedor: null } as never;
    const req = Readable.from([Buffer.from(JSON.stringify({ editor }))]) as Readable & { method: string };
    req.method = 'POST';
    let resposta: { status: number; dados: any } | null = null;
    await tratarTimeline({} as never, {} as never, {} as never, {} as never, {} as never, jobs, render, req as never,
      '/api/morph/timeline/jardim-vertical/ep05/editor-jobs', (status, dados) => { resposta = { status, dados }; });
    return resposta!;
  };
  const jobsNaFila = () => (db.prepare('SELECT COUNT(*) AS n FROM render_job').get() as { n: number }).n;
  const linhasEditor = () => (db.prepare('SELECT COUNT(*) AS n FROM morph_editor_render_jobs').get() as { n: number }).n + (db.prepare('SELECT COUNT(*) AS n FROM morph_editor_render_assets').get() as { n: number }).n;
  return { assets, acervoOk, enviar, jobsNaFila, linhasEditor, contadores, fila };
}

test('API: referência exata (caminho + id + SHA) do acervo ao manifesto enfileira o job editor', async t => {
  const c = await montarAutoridade(t, 'ok');
  const timeline = { sequencias: [], acervo: { 'shot-01': { tipo: 'video', caminho: 'media/shots/shot-01.mp4', sha256: c.assets[0]!.sha256.toUpperCase() }, narracao: { tipo: 'audio', caminho: 'audio/narracao.wav' }, efeito: { tipo: 'som', som: 'whoosh' } } };
  const r = await c.enviar(timeline);
  assert.equal(r.status, 202, JSON.stringify(r.dados));
  assert.equal(c.jobsNaFila(), 1);
});

test('API: referência ausente, divergente, duplicada, traversal ou não autorizada não cria job, linhas editor nem enfileira', async t => {
  const c = await montarAutoridade(t, 'bad');
  const [shot, voz] = c.assets as [typeof c.assets[0], typeof c.assets[0]];
  const casos: [string, Record<string, unknown>, typeof c.assets][] = [
    ['acervo referencia caminho fora do manifesto', { 'shot-01': { caminho: 'media/shots/shot-01.mp4' }, narracao: { caminho: 'audio/narracao.wav' }, extra: { caminho: 'media/shots/outro.mp4' } }, c.assets],
    ['asset do manifesto sem referência no acervo', { 'shot-01': { caminho: 'media/shots/shot-01.mp4' } }, c.assets],
    ['acervo sem nenhuma referência (manifesto não vazio)', {}, c.assets],
    ['caminho do acervo diferente do relativePath do manifesto', { 'shot-01': { caminho: 'media/shots/shot-02.mp4' }, narracao: { caminho: 'audio/narracao.wav' } }, c.assets],
    ['id do acervo diverge do id do asset (caminho certo)', { 'shot-01': { caminho: 'audio/narracao.wav' }, narracao: { caminho: 'media/shots/shot-01.mp4' } }, c.assets],
    ['SHA do item do acervo diverge', { 'shot-01': { caminho: 'media/shots/shot-01.mp4', sha256: 'c'.repeat(64) }, narracao: { caminho: 'audio/narracao.wav' } }, c.assets],
    ['dois itens apontam para o mesmo caminho', { 'shot-01': { caminho: 'media/shots/shot-01.mp4' }, 'shot-02': { caminho: 'media/shots/shot-01.mp4' }, narracao: { caminho: 'audio/narracao.wav' } }, c.assets],
    ['colisão de caixa entre dois itens do acervo', { 'shot-01': { caminho: 'assets/A.mp4' }, 'shot-02': { caminho: 'assets/a.mp4' } }, [{ ...shot, id: 'shot-01', relativePath: 'assets/A.mp4' }, { ...shot, id: 'shot-02', relativePath: 'assets/a.mp4' }]],
    ['manifesto repete relativePath', { 'shot-01': { caminho: 'media/shots/shot-01.mp4' }, narracao: { caminho: 'media/shots/shot-01.mp4' } }, [shot, { ...voz, relativePath: 'media/shots/shot-01.mp4' }]],
    ['caminho com traversal', { 'shot-01': { caminho: 'media/shots/../../segredo.mp4' }, narracao: { caminho: 'audio/narracao.wav' } }, c.assets],
    ['caminho absoluto', { 'shot-01': { caminho: '/etc/passwd' }, narracao: { caminho: 'audio/narracao.wav' } }, c.assets],
    ['caminho com unidade e barra invertida', { 'shot-01': { caminho: 'C:\\Windows\\a.mp4' }, narracao: { caminho: 'audio/narracao.wav' } }, c.assets],
    ['caminho vazio', { 'shot-01': { caminho: '' }, narracao: { caminho: 'audio/narracao.wav' } }, c.assets],
    ['caminho não string', { 'shot-01': { caminho: 7 }, narracao: { caminho: 'audio/narracao.wav' } }, c.assets],
    ['caminho nulo', { 'shot-01': { caminho: null }, narracao: { caminho: 'audio/narracao.wav' } }, c.assets],
    ['caminho fora dos prefixos autorizados', { 'shot-01': { caminho: 'projetos/x/a.mp4' }, narracao: { caminho: 'audio/narracao.wav' } }, c.assets],
  ];
  let i = 0;
  for (const [nome, acervo, manifesto] of casos) {
    const r = await c.enviar({ sequencias: [], acervo }, manifesto, `op-bad-${i++}`);
    assert.ok(r.status >= 400 && r.status < 500, `${nome}: status ${r.status}`);
    assert.equal(c.jobsNaFila(), 0, `${nome}: nenhum job na fila`);
    assert.equal(c.linhasEditor(), 0, `${nome}: nenhuma linha editor`);
    assert.equal(c.contadores.abrir, 0, `${nome}: nenhuma revisão sequer aberta/criada`);
  }
});

test('contrato: o vínculo vale também no executor (validarEditorSnapshot), que revalida o job gravado', async t => {
  const c = await montarAutoridade(t, 'exec');
  const acervoMau = { 'shot-01': { caminho: 'media/shots/shot-01.mp4' }, narracao: { caminho: 'audio/narracao.wav' }, extra: { caminho: 'assets/outro.bin' } };
  assert.throws(() => validarEditorSnapshot(assinar(c.assets, { revisionHash: 'a'.repeat(64), sequencias: [], acervo: acervoMau })), (e: unknown) => e instanceof EditorRenderErro && e.codigo === 'EDITOR_ACERVO_DIVERGENTE');
  assert.doesNotThrow(() => validarEditorSnapshot(assinar(c.assets, { revisionHash: 'a'.repeat(64), sequencias: [], acervo: c.acervoOk })));
});
