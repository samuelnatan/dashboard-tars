import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { Backend, dormir, escreverCenario, esperar, executorFalso, relatorioValido } from './render-helpers.js';
import { hashEditorInput } from '../src/morph/editor-render.js';

// Tudo pela API HTTP do Dashboard real (main.js em processo filho), com SQLite temporário e executor fake.
const curto = { RENDER_LEASE_MS: '600', RENDER_BACKOFF_BASE_MS: '150', RENDER_BACKOFF_MAX_MS: '1200', RENDER_MAX_TENTATIVAS: '3' };

test('API: idempotência, listagem e proteção das rotas do executor', async t => {
  const b = await Backend.criar(t, curto);
  await b.iniciar();
  const a = await b.post('/api/morph/render/jobs', { etapa: 'render', entradas: { projeto: 'p1', ate: 'montagem' } });
  assert.equal(a.status, 201);
  assert.equal(a.corpo.reaproveitado, false);
  const igual = await b.post('/api/morph/render/jobs', { etapa: 'render', entradas: { ate: 'montagem', projeto: 'p1' } });
  assert.equal(igual.status, 200);
  assert.equal(igual.corpo.reaproveitado, true);
  assert.equal(igual.corpo.job.id, a.corpo.job.id);
  const outro = await b.post('/api/morph/render/jobs', { etapa: 'render', entradas: { projeto: 'p2' } });
  assert.notEqual(outro.corpo.job.id, a.corpo.job.id);
  assert.equal((await b.post('/api/morph/render/jobs', { etapa: 'Render!', entradas: {} })).status, 400);

  const lista = await b.get('/api/morph/render');
  assert.equal(lista.status, 200);
  assert.equal(lista.corpo.jobs.length, 2);
  assert.equal(lista.corpo.despachante, null, 'sem executor configurado, a fila só espera');
  const detalhe = await b.get(`/api/morph/render/jobs/${a.corpo.job.id}`);
  assert.equal(detalhe.corpo.job.estado, 'pendente');
  assert.match(detalhe.corpo.logs[0].texto, /enfileirado/);
  assert.equal((await b.get('/api/morph/render/jobs/nao-existe')).status, 404);

  // Executor: sem token, token errado e corpo sem os cabeçalhos de escrita são recusados.
  assert.equal((await b.exec('/reivindicar', { executor: 'x' }, 'f'.repeat(48))).status, 401);
  assert.equal((await b.exec('/reivindicar', { executor: 'x' }, 'curto')).status, 401);
  const semToken = await new Promise<number>(resolver => {
    import('node:http').then(({ request }) => {
      const host = `127.0.0.1:${b.porta}`;
      const req = request({ host: '127.0.0.1', port: b.porta, path: '/api/morph/render/executor/reivindicar', method: 'POST', headers: { Host: host, Origin: `http://${host}`, 'X-Painel': '1', 'Content-Type': 'application/json' } }, res => { res.resume(); resolver(res.statusCode ?? 0); });
      req.end('{"executor":"x"}');
    });
  });
  assert.equal(semToken, 401);
  // O Host estranho continua recusado (o Dashboard só escuta e só atende loopback).
  const { request } = await import('node:http');
  const estranho = await new Promise<number>(resolver => {
    const req = request({ host: '127.0.0.1', port: b.porta, path: '/api/morph/render', headers: { Host: 'example.test' } }, res => { res.resume(); resolver(res.statusCode ?? 0); });
    req.end();
  });
  assert.equal(estranho, 403);
});

test('lease, heartbeat, expiração com backoff, fencing e conclusão, pela API', async t => {
  const b = await Backend.criar(t, curto, { relogio: true }); // lease e backoff andam no relógio do teste, não no da máquina
  await b.iniciar();
  const job = await b.enfileirar({ projeto: 'p1' });
  const c1 = await b.exec('/reivindicar', { executor: 'sampc-velho' });
  assert.equal(c1.status, 200);
  assert.equal(c1.corpo.job.id, job.id);
  assert.equal(c1.corpo.cerca, 1);
  assert.equal(c1.corpo.lease_ms, 600);
  assert.equal((await b.exec('/reivindicar', { executor: 'outro' })).corpo.job, null, 'lease vivo não é entregue duas vezes');

  for (let i = 0; i < 3; i++) { // heartbeats mantêm o lease além do prazo original
    b.avancar(300); // metade do prazo do lease: sem o heartbeat ele não passaria de 600 ms
    const hb = await b.exec(`/jobs/${job.id}/heartbeat`, { cerca: 1, progresso: 0.2 * (i + 1), mensagem: `etapa ${i}` });
    assert.equal(hb.status, 200);
  }
  assert.equal((await b.job(job.id)).estado, 'executando');
  assert.ok(Math.abs((await b.job(job.id)).progresso - 0.6) < 1e-9);

  // Silêncio: o relógio passa do prazo do lease, ele vence e o job volta com backoff.
  b.avancar(601);
  await esperar(async () => (await b.job(job.id)).estado === 'pendente', 30_000);
  const apos = await b.job(job.id);
  assert.equal(apos.tentativas, 1);
  assert.ok(apos.proxima_em, 'o job espera o backoff');
  assert.equal((await b.exec('/reivindicar', { executor: 'sampc-novo' })).corpo.job, null, 'ainda dentro do backoff');
  b.avancar(1000); // passa o backoff (150 ms)
  assert.notEqual((await b.exec('/reivindicar', { executor: 'sampc-novo' })).corpo.job, null);
  const atual = await b.job(job.id);
  assert.equal(atual.cerca, 2);

  // Fencing: o executor antigo volta e tenta de tudo, e nada é gravado.
  for (const [rota, corpo] of [
    [`/jobs/${job.id}/heartbeat`, { cerca: 1, progresso: 0.99 }],
    [`/jobs/${job.id}/log`, { cerca: 1, texto: 'sou o velho' }],
    [`/jobs/${job.id}/falhar`, { cerca: 1, erro: 'x' }],
    [`/jobs/${job.id}/concluir`, { cerca: 1, saida: relatorioValido(job.id) }],
  ] as const) {
    const r = await b.exec(rota, corpo);
    assert.equal(r.status, 409, rota);
    assert.equal(r.corpo.codigo, 'lease_perdido', rota);
  }
  const intacto = await b.job(job.id);
  assert.equal(intacto.estado, 'executando');
  assert.equal(intacto.executor, 'sampc-novo');
  assert.equal(intacto.saida, null);
  assert.notEqual(intacto.progresso, 0.99);

  const fim = await b.exec(`/jobs/${job.id}/concluir`, { cerca: 2, saida: relatorioValido(job.id) });
  assert.equal(fim.status, 200);
  assert.equal(fim.corpo.job.estado, 'concluido');
  assert.equal(fim.corpo.job.saida.executor, 'sampc-novo');
  assert.equal((await b.exec(`/jobs/${job.id}/concluir`, { cerca: 1, saida: relatorioValido(job.id) })).status, 409);
});

test('limite de tentativas: lease que vence sempre leva o job a "falhou" e ele não volta sozinho', async t => {
  const b = await Backend.criar(t, { ...curto, RENDER_MAX_TENTATIVAS: '2', RENDER_LEASE_MS: '300', RENDER_BACKOFF_BASE_MS: '50' }, { relogio: true });
  await b.iniciar();
  const job = await b.enfileirar({ projeto: 'p1' });
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    b.avancar(100); // passa o backoff da tentativa anterior
    const r = await b.exec('/reivindicar', { executor: 'sampc' });
    assert.notEqual(r.corpo.job, null);
    assert.equal(r.corpo.cerca, tentativa);
    b.avancar(301); // sem heartbeat, o lease vence no relógio do teste
    await esperar(async () => (await b.job(job.id)).estado !== 'executando', 30_000);
  }
  await esperar(async () => (await b.job(job.id)).estado === 'falhou', 30_000);
  const final = await b.job(job.id);
  assert.equal(final.tentativas, 2);
  assert.match(final.erro ?? '', /expirou/);
  assert.equal((await b.exec('/reivindicar', { executor: 'sampc' })).corpo.job, null);
  const retentou = await b.post(`/api/morph/render/jobs/${job.id}/retentar`);
  assert.equal(retentou.corpo.job.estado, 'pendente');
  assert.equal(retentou.corpo.job.tentativas, 0);
});

test('reinício do backend: fila preservada, lease em aberto vence e o job é retomado; o token do executor continua valendo', async t => {
  const b = await Backend.criar(t, curto, { relogio: true }); // o arquivo do relógio sobrevive à queda, como o banco
  await b.iniciar();
  const a = await b.enfileirar({ projeto: 'a' });
  const c = await b.enfileirar({ projeto: 'c' });
  const tokenAntes = await b.token;
  const r = await b.exec('/reivindicar', { executor: 'sampc' });
  assert.equal(r.corpo.job.id, a.id);
  await b.exec(`/jobs/${a.id}/log`, { cerca: 1, texto: 'metade do render feita' });

  await b.matar(); // queda abrupta
  await b.iniciar();

  assert.equal(await b.token, tokenAntes);
  const lista = (await b.get('/api/morph/render')).corpo.jobs as { id: string; estado: string }[];
  assert.deepEqual(lista.map(j => j.id).sort(), [a.id, c].map(x => (typeof x === 'string' ? x : x.id)).sort());
  assert.equal((await b.job(c.id)).estado, 'pendente');
  const logs = (await b.get(`/api/morph/render/jobs/${a.id}`)).corpo.logs.map((l: { texto: string }) => l.texto);
  assert.ok(logs.some((x: string) => /metade do render/.test(x)), 'logs preservados');

  // O executor que ficou com o lease antigo é barrado depois do vencimento...
  b.avancar(601);
  await esperar(async () => (await b.job(a.id)).estado === 'pendente', 30_000);
  assert.equal((await b.exec(`/jobs/${a.id}/heartbeat`, { cerca: 1 })).status, 409);
  // ...e a fila segue: o job é retomado com cerca nova.
  b.avancar(1000); // passa o backoff
  const x = await b.exec('/reivindicar', { executor: 'sampc' });
  assert.equal(x.corpo.job?.id, a.id);
  const retomado = x.corpo.cerca;
  assert.equal(retomado, 2);
  assert.equal((await b.exec(`/jobs/${a.id}/concluir`, { cerca: 2, saida: relatorioValido(a.id) })).status, 200);
});

test('validação pela API: arquivo reprovado não fica disponível e o job volta para a fila', async t => {
  const b = await Backend.criar(t, curto, { relogio: true });
  await b.iniciar();
  const job = await b.enfileirar({ projeto: 'p1', duracao_esperada_s: 42.7 });
  await b.exec('/reivindicar', { executor: 'sampc' });
  const defeitos: [string, Record<string, unknown>, RegExp][] = [
    ['sem áudio', { streams: [{ tipo: 'video', codec: 'h264', largura: 1920, altura: 1080 }], volume_medio_db: null }, /sem stream de áudio/],
  ];
  const [, extra, esperado] = defeitos[0]!;
  const ruim = await b.exec(`/jobs/${job.id}/concluir`, { cerca: 1, saida: relatorioValido(job.id, extra) });
  assert.equal(ruim.status, 422);
  assert.equal(ruim.corpo.codigo, 'validacao');
  assert.match(ruim.corpo.erro, esperado);
  const depois = await b.job(job.id);
  assert.equal(depois.estado, 'pendente');
  assert.equal(depois.saida, null);

  b.avancar(1000); // passa o backoff do job reprovado
  assert.notEqual((await b.exec('/reivindicar', { executor: 'sampc' })).corpo.job, null);
  const curtoDemais = await b.exec(`/jobs/${job.id}/concluir`, { cerca: 2, saida: relatorioValido(job.id, { duracao_s: 12 }) });
  assert.equal(curtoDemais.status, 422);
  assert.match(curtoDemais.corpo.erro, /fora do esperado/);
  b.avancar(2000);
  assert.notEqual((await b.exec('/reivindicar', { executor: 'sampc' })).corpo.job, null);
  const ok = await b.exec(`/jobs/${job.id}/concluir`, { cerca: 3, saida: relatorioValido(job.id) });
  assert.equal(ok.status, 200);
  assert.equal(ok.corpo.job.saida.nome, `${job.id.slice(0, 8)}-saida.mp4`);
});

test('SamPC desligado: os jobs esperam na fila; ao ligar, o coordenador lança o executor e o job termina', async t => {
  const b = await Backend.criar(t);
  const ligado = join(b.pasta, 'sampc-ligado');
  const cenario = join(b.pasta, 'cenario.json');
  await escreverCenario(cenario, { modo: 'ok' });
  Object.assign(b.env, {
    RENDER_EXECUTOR: 'local', RENDER_NOME: 'sampc-falso', EXECUTOR_CENARIO: cenario, RENDER_ESPERA_INDISPONIVEL_MS: '200', RENDER_ESPERA_FALHA_MS: '200',
    RENDER_COMANDO: JSON.stringify([process.execPath, executorFalso]),
    RENDER_SONDA: JSON.stringify([process.execPath, '-e', `process.exit(require('fs').existsSync(${JSON.stringify(ligado)}) ? 0 : 1)`]),
  });
  await b.iniciar();
  const job = await b.enfileirar({ projeto: 'p1' });
  await esperar(async () => (await b.get('/api/morph/render')).corpo.despachante?.estado === 'indisponivel', 30_000);
  await dormir(600);
  const parado = await b.job(job.id);
  assert.equal(parado.estado, 'pendente', 'sem o SamPC, o job espera');
  assert.equal(parado.tentativas, 0, 'esperar na fila não gasta tentativa');
  assert.match((await b.get('/api/morph/render')).corpo.despachante.ultimo_erro, /indisponível/);

  const { writeFile } = await import('node:fs/promises');
  await writeFile(ligado, 'ligado');
  await esperar(async () => (await b.job(job.id)).estado === 'concluido', 60_000);
  const feito = await b.job(job.id);
  assert.equal(feito.saida?.executor, 'sampc-falso');
  assert.equal(feito.tentativas, 1);
  assert.ok((await b.get('/api/morph/render')).corpo.despachante.lancamentos >= 1);
});

test('API genérica da Render Farm recusa editor sem validação da revisão OCE-67', async t => {
  const b = await Backend.criar(t);
  await b.iniciar();
  const unsigned = { projectId: 'ep05-validation', revisionId: 'rev-0001', operationId: 'guarded-editor-1', operation: 'preview' as const, sceneIds: [] as string[], profile: '480p' as const,
    snapshot: { revisionHash: 'a'.repeat(64), sequencias: [] }, assets: [] as { id: string; sha256: string; relativePath: string }[] };
  const editor = { ...unsigned, inputHash: hashEditorInput(unsigned) };
  const resposta = await b.post('/api/morph/render/jobs', { etapa: 'editor', entradas: { editor } });
  assert.equal(resposta.status, 403);
  assert.equal((await b.get('/api/morph/render')).corpo.jobs.length, 0);
});

test('SamPC desligado durante o processamento: o job volta para a fila e é retomado quando o SamPC volta', async t => {
  const b = await Backend.criar(t, { RENDER_LEASE_MS: '800', RENDER_BACKOFF_BASE_MS: '200', RENDER_MAX_TENTATIVAS: '4' }, { relogio: true });
  const ligado = join(b.pasta, 'sampc-ligado');
  const cenario = join(b.pasta, 'cenario.json');
  const { writeFile, rm } = await import('node:fs/promises');
  await writeFile(ligado, 'ligado');
  await escreverCenario(cenario, { modo: 'sumir' }); // reivindica e a máquina "morre"
  Object.assign(b.env, {
    RENDER_EXECUTOR: 'local', RENDER_NOME: 'sampc-falso', EXECUTOR_CENARIO: cenario, RENDER_ESPERA_INDISPONIVEL_MS: '200', RENDER_ESPERA_FALHA_MS: '200',
    RENDER_COMANDO: JSON.stringify([process.execPath, executorFalso]),
    RENDER_SONDA: JSON.stringify([process.execPath, '-e', `process.exit(require('fs').existsSync(${JSON.stringify(ligado)}) ? 0 : 1)`]),
  });
  await b.iniciar();
  const job = await b.enfileirar({ projeto: 'p1' });
  await esperar(async () => (await b.job(job.id)).tentativas === 1, 10_000);
  await rm(ligado); // SamPC desligado: a sonda passa a falhar
  b.avancar(801); // o executor "morreu": o relógio passa do lease e o job volta para a fila
  await esperar(async () => (await b.job(job.id)).estado === 'pendente', 30_000);
  b.avancar(1000); // passa o backoff (200 ms): agora há trabalho para o coordenador, e a sonda diz que o SamPC está fora
  await esperar(async () => (await b.get('/api/morph/render')).corpo.despachante?.estado === 'indisponivel', 30_000);
  assert.equal((await b.job(job.id)).estado, 'pendente');
  assert.equal((await b.job(job.id)).tentativas, 1, 'enquanto o SamPC está fora, não há nova tentativa');
  b.avancar(10_000); // o backoff já passou: só a ausência do SamPC segura o job
  const sondas = async () => (await b.get('/api/morph/render')).corpo.despachante.desde as string;
  const antes = await sondas();
  await esperar(async () => (await sondas()) !== antes || (await b.get('/api/morph/render')).corpo.despachante.estado === 'indisponivel', 30_000);
  assert.equal((await b.job(job.id)).tentativas, 1);
  assert.equal((await b.job(job.id)).estado, 'pendente');

  await escreverCenario(cenario, { modo: 'ok' });
  await writeFile(ligado, 'ligado'); // SamPC volta
  b.avancar(10_000);
  await esperar(async () => (await b.job(job.id)).estado === 'concluido', 15_000);
  const feito = await b.job(job.id);
  assert.equal(feito.tentativas, 2);
  assert.equal(feito.cerca, 2);
  const logs = (await b.get(`/api/morph/render/jobs/${job.id}`)).corpo.logs.map((l: { texto: string }) => l.texto).join('\n');
  assert.match(logs, /expirou sem heartbeat/);
  assert.match(logs, /Reivindicado por sampc-falso \(cerca 2/);
});

test('executor fake que devolve arquivo sem áudio: o coordenador não o libera', async t => {
  const b = await Backend.criar(t, { RENDER_MAX_TENTATIVAS: '1' });
  const cenario = join(b.pasta, 'cenario.json');
  await escreverCenario(cenario, { modo: 'invalido' });
  Object.assign(b.env, { RENDER_EXECUTOR: 'local', EXECUTOR_CENARIO: cenario, RENDER_COMANDO: JSON.stringify([process.execPath, executorFalso]) });
  await b.iniciar();
  const job = await b.enfileirar({ projeto: 'p1' });
  await esperar(async () => (await b.job(job.id)).estado === 'falhou', 15_000);
  const f = await b.job(job.id);
  assert.equal(f.saida, null);
  assert.match(f.erro ?? '', /Validação do arquivo reprovou/);
});
