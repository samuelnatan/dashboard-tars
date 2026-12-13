import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import type { JobRender } from '../../shared/morph.js';
import { Amostras, ErroAmostras, type FarmaDeAmostras } from '../src/morph/biblioteca/amostras.js';
import { BibliotecaCriativa } from '../src/morph/biblioteca/biblioteca.js';
import { conferirCatalogoMotor, garantirCatalogoMotor } from '../src/morph/catalogo-motor.js';
import { executar } from '../src/morph/executor.js';

const IDS = ['lemo.archive-lighttable', 'lemo.kino-montage', 'lemo.satellite-briefing', 'motor_morph.arquivo', 'motor_morph.webdoc'];
const programa = resolve('engine', 'motor-morph');
const pasta = () => mkdtempSync(join(tmpdir(), 'catalogo-motor-'));

test('root de dados sem motion_pacotes é reprovado e a sincronização oficial completa só o que falta, sem sobrescrever', () => {
  const dados = pasta();
  try {
    assert.match(conferirCatalogoMotor(dados, IDS)[0]!, /não existe/);
    // dado já existente (divergente) é preservado
    mkdirSync(join(dados, 'motion_pacotes', IDS[0]!), { recursive: true });
    writeFileSync(join(dados, 'motion_pacotes', IDS[0]!, 'pacote.json'), '{"local":true}');
    const r = garantirCatalogoMotor(programa, dados, IDS);
    assert.deepEqual(r.problemas, []);
    assert.equal(r.ok, true);
    assert.ok(r.copiados > 0);
    assert.equal(readFileSync(join(dados, 'motion_pacotes', IDS[0]!, 'pacote.json'), 'utf8'), '{"local":true}');
    assert.ok(r.divergentes.some(d => d.endsWith('pacote.json')));
    for (const id of IDS) assert.ok(existsSync(join(dados, 'motion_pacotes', id, 'pacote.json')), id);
    assert.equal(existsSync(join(dados, 'motion_pacotes', '_previas')), false);
    const de_novo = garantirCatalogoMotor(programa, dados, IDS);
    assert.equal(de_novo.copiados, 0); // idempotente
  } finally { rmSync(dados, { recursive: true, force: true }); }
});

test('sem fonte oficial e sem os pacotes, a conferência falha e aponta o arquivo; id inválido é recusado', () => {
  const dados = pasta();
  try {
    mkdirSync(join(dados, 'motion_pacotes', '_comum'), { recursive: true });
    const r = garantirCatalogoMotor(null, dados, ['lemo.kino-montage', '../fuga']);
    assert.equal(r.ok, false);
    assert.match(r.problemas.join('|'), /lemo\.kino-montage\/pacote\.json ausente/);
    assert.match(r.problemas.join('|'), /id de estilo inválido/);
    writeFileSync(join(dados, 'motion_pacotes', 'catalogo.json'), '{ruim');
    assert.match(conferirCatalogoMotor(dados, []).join('|'), /catalogo\.json não é JSON válido/);
  } finally { rmSync(dados, { recursive: true, force: true }); }
});

function farmaSemJobs(conferir: FarmaDeAmostras['conferirCatalogo']) {
  const jobs: JobRender[] = [];
  const farm: FarmaDeAmostras = {
    enfileirar: () => { throw new Error('não deveria enfileirar'); },
    listar: () => jobs, recebido: () => null, conferirCatalogo: conferir,
  };
  return farm;
}

test('Amostras.gerar: catálogo ausente no executor recusa o envio (409) e nenhum job é enfileirado; alcance perdido é 503', async () => {
  const db = new DatabaseSync(':memory:');
  const b = new BibliotecaCriativa(db, { raizMotor: programa });
  const e = b.obter('estilo:lemo.kino-montage');
  const ausente = new Amostras(db, () => farmaSemJobs(async () => ({ ok: false, problemas: ['motion_pacotes/lemo.kino-montage/pacote.json ausente.'] })));
  await assert.rejects(() => ausente.gerar([e]), (x: unknown) => x instanceof ErroAmostras && x.status === 409 && /nenhum job foi enfileirado/.test(x.message) && /pacote\.json ausente/.test(x.message));
  const fora = new Amostras(db, () => farmaSemJobs(async () => { throw new Error('sem resposta'); }));
  await assert.rejects(() => fora.gerar([e]), (x: unknown) => x instanceof ErroAmostras && x.status === 503);
  let chamados: readonly string[] = [];
  const ok: FarmaDeAmostras = { ...farmaSemJobs(async s => { chamados = s; return { ok: true, problemas: [] }; }), enfileirar: (etapa, entradas) => ({ job: { id: `j-${entradas.tipo}`, estado: 'pendente' } as JobRender, reaproveitado: false }) };
  const r = await new Amostras(db, () => ok).gerar([e]);
  assert.deepEqual(chamados, ['lemo.kino-montage']);
  assert.equal(r[0]!.jobs.length, 2);
  db.close();
});

test('regressão OCE-64 + #54: uma só executar(), com timeout finito e cancelamento por vigia', async () => {
  const fonte = await readFile(join(import.meta.dirname, '..', '..', 'server', 'src', 'morph', 'executor.ts'), 'utf8').catch(() => '');
  if (fonte) assert.equal((fonte.match(/function executar\(/g) ?? []).length, 1);
  const longo = ['-e', 'setTimeout(() => {}, 60000)'];
  const t = await executar(process.execPath, longo, 300);
  assert.equal(t.expirou, true);
  assert.equal(t.cancelado, false);
  const c = await executar(process.execPath, longo, 30_000, { cancelado: () => true, pollMs: 20 });
  assert.equal(c.cancelado, true);
  assert.equal(c.expirou, false);
});
