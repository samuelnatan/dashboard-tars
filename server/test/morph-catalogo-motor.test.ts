import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, symlinkSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import type { JobRender } from '../../shared/morph.js';
import { Amostras, ErroAmostras, type FarmaDeAmostras } from '../src/morph/biblioteca/amostras.js';
import { BibliotecaCriativa } from '../src/morph/biblioteca/biblioteca.js';
import { conferirCatalogoMotor, conferirFontesDoEstilo, garantirCatalogoMotor } from '../src/morph/catalogo-motor.js';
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
    assert.equal(r.ok, false); // divergência de conteúdo falha fechado (OCE-64)
    assert.match(r.problemas.join('|'), /Conteúdo divergente do oficial em lemo\.archive-lighttable\/pacote\.json/);
    assert.ok(r.copiados > 0);
    assert.equal(readFileSync(join(dados, 'motion_pacotes', IDS[0]!, 'pacote.json'), 'utf8'), '{"local":true}');
    assert.ok(r.divergentes.some(d => d.endsWith('pacote.json')));
    for (const id of IDS) assert.ok(existsSync(join(dados, 'motion_pacotes', id, 'pacote.json')), id);
    assert.equal(existsSync(join(dados, 'motion_pacotes', '_previas')), false);
    const de_novo = garantirCatalogoMotor(programa, dados, IDS);
    assert.equal(de_novo.copiados, 0); // idempotente
    assert.equal(de_novo.ok, false); // a divergência persiste até alguém restaurar o arquivo oficial
  } finally { rmSync(dados, { recursive: true, force: true }); }
});

test('origem oficial resolve tanto engine/motor-morph quanto o root engine com ctr_motor/motor-morph', () => {
  const dados = pasta();
  try {
    const rootEngine = resolve('engine');
    const r = garantirCatalogoMotor(rootEngine, dados, ['lemo.kino-montage']);
    assert.equal(r.ok, true, r.problemas.join('; '));
    assert.ok(existsSync(join(dados, 'motion_pacotes', 'lemo.kino-montage', 'pacote.json')));
  } finally { rmSync(dados, { recursive: true, force: true }); }
});

test('junction de destino para a fonte oficial é reconhecida por realpath e só conferida em leitura', t => {
  const dados = pasta(), pacotes = join(dados, 'motion_pacotes');
  try {
    mkdirSync(dados, { recursive: true });
    symlinkSync(join(programa, 'motion_pacotes'), pacotes, 'junction');
    const r = garantirCatalogoMotor(programa, dados, ['lemo.kino-montage']);
    assert.equal(r.ok, true, r.problemas.join('; '));
    assert.equal(r.copiados, 0);
  } catch (e) { if (process.platform === 'win32' && ['EPERM', 'EACCES', 'ENOSYS'].includes((e as NodeJS.ErrnoException).code ?? '')) t.skip(`junction indisponível: ${(e as Error).message}`); else throw e; }
  finally { rmSync(dados, { recursive: true, force: true }); }
});

test('links no destino, inclusive quebrados e em subdiretórios, falham fechado sem alterar o alvo', t => {
  const dados = pasta(), fora = pasta(), pacotes = join(dados, 'motion_pacotes');
  try {
    mkdirSync(join(fora, 'lemo.kino-montage'), { recursive: true });
    writeFileSync(join(fora, 'lemo.kino-montage', 'pacote.json'), 'preservar');
    mkdirSync(pacotes, { recursive: true });
    symlinkSync(join(fora, 'lemo.kino-montage'), join(pacotes, 'lemo.kino-montage'), 'junction');
    const r = garantirCatalogoMotor(programa, dados, ['lemo.kino-montage']);
    assert.equal(r.ok, false);
    assert.match(r.problemas.join('|'), /inseguro|não arquivo/i);
    assert.equal(readFileSync(join(fora, 'lemo.kino-montage', 'pacote.json'), 'utf8'), 'preservar');
  } catch (e) { if (process.platform === 'win32' && ['EPERM', 'EACCES', 'ENOSYS'].includes((e as NodeJS.ErrnoException).code ?? '')) t.skip(`junction indisponível: ${(e as Error).message}`); else throw e; }
  finally { rmSync(dados, { recursive: true, force: true }); rmSync(fora, { recursive: true, force: true }); }
});

test('link quebrado no destino é reportado e não interrompe o lote', t => {
  const dados = pasta(), pacotes = join(dados, 'motion_pacotes');
  try {
    mkdirSync(pacotes, { recursive: true });
    symlinkSync(join(dados, 'inexistente'), join(pacotes, 'lemo.kino-montage'), 'junction');
    const r = garantirCatalogoMotor(programa, dados, ['lemo.kino-montage', 'lemo.archive-lighttable']);
    assert.equal(r.ok, false);
    assert.match(r.problemas.join('|'), /inseguro|link/i);
    assert.ok(existsSync(join(pacotes, 'lemo.archive-lighttable', 'pacote.json')));
  } catch (e) { if (process.platform === 'win32' && ['EPERM', 'EACCES', 'ENOSYS'].includes((e as NodeJS.ErrnoException).code ?? '')) t.skip(`junction indisponível: ${(e as Error).message}`); else throw e; }
  finally { rmSync(dados, { recursive: true, force: true }); }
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

test('regressão OCE-64: fonte declarada no CSS do estilo e ausente no root de dados é nomeada antes do motor abrir o navegador', () => {
  const dados = pasta();
  try {
    const r0 = garantirCatalogoMotor(programa, dados, ['lemo.archive-lighttable']);
    assert.equal(r0.ok, true, r0.problemas.join('; ')); // o catálogo (texto) está completo; os binários nunca vêm do git
    const faltas = conferirFontesDoEstilo(dados, ['lemo.archive-lighttable', '../fuga']);
    assert.deepEqual(faltas.map(f => f.match(/assets\/(\S+) ausente/)![1]).sort(),
      ['IBMPlexMono-400.ttf', 'IBMPlexMono-500.ttf', 'IBMPlexSans-400.ttf', 'IBMPlexSans-500.ttf', 'IBMPlexSerif-500.ttf']);
    assert.match(faltas[0]!, /provisionar_binarios\.py/);
    // provisionadas, a conferência passa; caminho absoluto, URL e fuga do diretório de assets são ignorados
    const assets = join(dados, 'motion_pacotes', 'lemo.archive-lighttable', 'assets');
    for (const n of ['IBMPlexMono-400', 'IBMPlexMono-500', 'IBMPlexSans-400', 'IBMPlexSans-500', 'IBMPlexSerif-500']) writeFileSync(join(assets, `${n}.ttf`), 'x');
    writeFileSync(join(assets, 'extra.css'), "@font-face{src:url(https://x/a.ttf)}@font-face{src:url(/etc/b.ttf)}@font-face{src:url('../../c.ttf')}");
    assert.deepEqual(conferirFontesDoEstilo(dados, ['lemo.archive-lighttable']), []);
    assert.deepEqual(conferirFontesDoEstilo(join(dados, 'nao-existe'), ['lemo.archive-lighttable']), []);
  } finally { rmSync(dados, { recursive: true, force: true }); }
});

test('regressão OCE-64 (P1): conteúdo diferente com o MESMO tamanho reprova o catálogo, não é sobrescrito e nenhum job é enfileirado', async () => {
  const dados = pasta();
  try {
    const id = 'lemo.kino-montage';
    const oficial = readFileSync(join(programa, 'motion_pacotes', id, 'pacote.json'));
    const adulterado = Buffer.from(oficial);
    const i = adulterado.findIndex(b => b >= 0x61 && b <= 0x79); // uma letra minúscula: troca por outra, tamanho idêntico
    adulterado[i] = adulterado[i]! + 1;
    assert.equal(adulterado.length, oficial.length);
    assert.notDeepEqual(adulterado, oficial);
    mkdirSync(join(dados, 'motion_pacotes', id), { recursive: true });
    const alvo = join(dados, 'motion_pacotes', id, 'pacote.json');
    writeFileSync(alvo, adulterado);

    const r = garantirCatalogoMotor(programa, dados, [id]);
    assert.equal(r.ok, false);
    assert.deepEqual(r.divergentes, [`${id}/pacote.json`]);
    assert.match(r.problemas.join('|'), /Conteúdo divergente do oficial.*sha256 oficial [0-9a-f]{12}….*não sobrescrito/);
    assert.deepEqual(readFileSync(alvo), adulterado); // bytes do destino intactos

    // o gate de POST /amostras: 409, com 0 jobs enfileirados
    const db = new DatabaseSync(':memory:');
    const b = new BibliotecaCriativa(db, { raizMotor: programa });
    const e = b.obter(`estilo:${id}`);
    let enfileirados = 0;
    const farm: FarmaDeAmostras = {
      enfileirar: () => { enfileirados++; throw new Error('não deveria enfileirar'); },
      listar: () => [], recebido: () => null,
      conferirCatalogo: async estilos => { const c = garantirCatalogoMotor(programa, dados, estilos); return { ok: c.ok, problemas: c.problemas }; },
    };
    await assert.rejects(() => new Amostras(db, () => farm).gerar([e]), (x: unknown) => x instanceof ErroAmostras && x.status === 409 && /nenhum job foi enfileirado/.test(x.message) && /Conteúdo divergente/.test(x.message));
    assert.equal(enfileirados, 0);
    db.close();

    // restaurado o oficial, o mesmo gate passa
    writeFileSync(alvo, oficial);
    const ok = garantirCatalogoMotor(programa, dados, [id]);
    assert.equal(ok.ok, true, ok.problemas.join('; '));
    assert.deepEqual(ok.divergentes, []);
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
