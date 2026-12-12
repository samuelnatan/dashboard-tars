import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { Backend, escreverCenario, esperar, executorFalso } from './render-helpers.js';

const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const CONTEUDO = 'VIDEO-VALIDADO-NO-SAMPC';

async function montar(t: import('node:test').TestContext, cenario: Record<string, unknown> = {}) {
  const b = await Backend.criar(t, { RENDER_ESPERA_FALHA_MS: '300' });
  const remoto = join(b.pasta, 'sampc-saida');
  const arquivoCenario = join(b.pasta, 'cenario.json');
  await escreverCenario(arquivoCenario, { modo: 'ok', pasta: remoto, conteudo: CONTEUDO, ...cenario });
  Object.assign(b.env, {
    RENDER_EXECUTOR: 'local', RENDER_NOME: 'sampc-falso', EXECUTOR_CENARIO: arquivoCenario, RENDER_SAIDA: remoto,
    RENDER_COMANDO: JSON.stringify([process.execPath, executorFalso]),
  });
  await b.iniciar();
  return { b, remoto, recebidos: join(b.pasta, 'render-recebidos') };
}

test('o arquivo validado vem ao Samnote, endereçado por hash, com manifesto, sem tocar na origem', async t => {
  const { b, remoto, recebidos } = await montar(t);
  const job = await b.enfileirar({ projeto: 'p1' });
  await esperar(async () => (await b.get(`/api/morph/render/jobs/${job.id}`)).corpo.recebido !== null, 15_000);
  const { job: feito, recebido } = (await b.get(`/api/morph/render/jobs/${job.id}`)).corpo;
  assert.equal(feito.estado, 'concluido');
  const destino = join(recebidos, sha(CONTEUDO).slice(0, 2), sha(CONTEUDO), feito.saida.nome);
  assert.equal(recebido.caminho, `${sha(CONTEUDO).slice(0, 2)}/${sha(CONTEUDO)}/${feito.saida.nome}`);
  assert.equal(await readFile(destino, 'utf8'), CONTEUDO);
  assert.equal(await readFile(join(remoto, feito.saida.nome), 'utf8'), CONTEUDO, 'a origem continua onde estava');
  const manifesto = JSON.parse(await readFile(join(recebidos, sha(CONTEUDO).slice(0, 2), sha(CONTEUDO), 'manifesto.json'), 'utf8'));
  assert.equal(manifesto.contract, 'morph-render-recebido');
  assert.deepEqual(manifesto.asset, { asset_id: `render:${job.id}`, sha256: sha(CONTEUDO), path: recebido.caminho });
  assert.equal(manifesto.job.id, job.id);
  assert.equal(manifesto.origem.executor, 'sampc-falso');
  assert.deepEqual(await readdir(join(recebidos, '.parciais')), [], 'nenhum parcial sobrou');
  // Receber de novo é idempotente.
  const outra = await b.post(`/api/morph/render/jobs/${job.id}/receber`);
  assert.equal(outra.status, 200);
  assert.equal(outra.corpo.recebido.recebido_em, recebido.recebido_em);
  assert.equal((await b.get('/api/morph/render')).corpo.recebidos.length, 1);
});

test('nunca sobrescreve: arquivo diferente no destino com o mesmo hash e nome é recusado e preservado', async t => {
  const { b, recebidos } = await montar(t, { nao_gravar: false });
  const job = await b.enfileirar({ projeto: 'p1' });
  await esperar(async () => (await b.get(`/api/morph/render/jobs/${job.id}`)).corpo.recebido !== null, 15_000);
  const { job: feito, recebido } = (await b.get(`/api/morph/render/jobs/${job.id}`)).corpo;
  // Estranho e proposital: apaga o registro e troca o conteúdo no destino por outro.
  const { DatabaseSync } = await import('node:sqlite');
  await b.matar();
  const db = new DatabaseSync(join(b.pasta, 'painel.db'));
  db.prepare('DELETE FROM render_recebido WHERE job_id = ?').run(job.id);
  db.close();
  await writeFile(join(recebidos, recebido.caminho), 'ADULTERADO');
  await b.iniciar();
  const r = await b.post(`/api/morph/render/jobs/${job.id}/receber`);
  assert.equal(r.status, 409);
  assert.equal(r.corpo.codigo, 'conflito');
  assert.equal(await readFile(join(recebidos, recebido.caminho), 'utf8'), 'ADULTERADO', 'nada foi sobrescrito');
  assert.equal(feito.saida.sha256, sha(CONTEUDO));
});

test('hash divergente (arquivo mudou depois de validado): descartado, nada entra no manifesto', async t => {
  const { b, recebidos } = await montar(t, { hash_declarado: sha('OUTRA-COISA') });
  const job = await b.enfileirar({ projeto: 'p1' });
  await esperar(async () => (await b.job(job.id)).estado === 'concluido', 15_000);
  await esperar(async () => (await b.get('/api/morph/render')).corpo.erro_recebimento !== null, 10_000);
  assert.match((await b.get('/api/morph/render')).corpo.erro_recebimento, /hash/);
  assert.equal((await b.get(`/api/morph/render/jobs/${job.id}`)).corpo.recebido, null);
  assert.deepEqual(await readdir(recebidos).then(x => x.filter(n => n !== '.parciais')), []);
});

test('origem fora da pasta de saída do executor é recusada', async t => {
  const { b } = await montar(t, { caminho_declarado: '/etc/passwd' });
  const job = await b.enfileirar({ projeto: 'p1' });
  await esperar(async () => (await b.job(job.id)).estado === 'concluido', 15_000);
  const r = await b.post(`/api/morph/render/jobs/${job.id}/receber`);
  assert.equal(r.status, 422);
  assert.equal(r.corpo.codigo, 'origem');
});

test('SamPC fora na hora de trazer: o arquivo espera e vem quando a origem volta', async t => {
  const { b, remoto, recebidos } = await montar(t, { nao_gravar: true });
  const job = await b.enfileirar({ projeto: 'p1' });
  await esperar(async () => (await b.job(job.id)).estado === 'concluido', 15_000);
  await esperar(async () => (await b.get('/api/morph/render')).corpo.erro_recebimento !== null, 10_000);
  assert.equal((await b.get(`/api/morph/render/jobs/${job.id}`)).corpo.recebido, null);
  await mkdir(remoto, { recursive: true });
  await writeFile(join(remoto, `${job.id.slice(0, 8)}-fake.mp4`), CONTEUDO); // o SamPC voltou
  await esperar(async () => (await b.get(`/api/morph/render/jobs/${job.id}`)).corpo.recebido !== null, 15_000);
  assert.equal(await readFile(join(recebidos, sha(CONTEUDO).slice(0, 2), sha(CONTEUDO), `${job.id.slice(0, 8)}-fake.mp4`), 'utf8'), CONTEUDO);
});

test('caminho remoto com metacaracteres de shell, ou dentro da pasta mas diferente do nome validado, é recusado antes de qualquer scp', async t => {
  for (const sufixo of ['x;touch pwned.mp4', 'a b.mp4', '$(id).mp4', 'x`id`.mp4', 'sub/../outro.mp4', '../fora.mp4']) {
    const { b, remoto } = await montar(t, { caminho_declarado: `${'__REMOTO__'}/${sufixo}` });
    await escreverCenario(join(b.pasta, 'cenario.json'), { modo: 'ok', pasta: remoto, conteudo: CONTEUDO, caminho_declarado: `${remoto}/${sufixo}` });
    const job = await b.enfileirar({ projeto: `p-${sufixo.length}` });
    await esperar(async () => (await b.job(job.id)).estado === 'concluido', 15_000);
    const r = await b.post(`/api/morph/render/jobs/${job.id}/receber`);
    assert.equal(r.status, 422, sufixo);
    assert.equal(r.corpo.codigo, 'origem', sufixo);
    assert.equal((await b.get(`/api/morph/render/jobs/${job.id}`)).corpo.recebido, null, sufixo);
    await b.parar();
  }
});
