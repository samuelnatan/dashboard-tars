import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { LancadorComando, lancadorSsh } from '../src/morph/despachante.js';
import { validarCaminhoSamPc } from '../src/morph/render.js';

const config = (base: { token: string; porta: number }) => ({
  url: `http://127.0.0.1:${base.porta}`, host: `127.0.0.1:${base.porta}`, token: base.token, nome: 'teste',
});

test('upload SCP assíncrono mantém o event loop ativo durante a cópia', async () => {
  const lancador = lancadorSsh({
    alvo: 'fake-host', tunelPorta: 47411, pastaExecutor: 'C:\\farm\\executor',
    motor: { python: 'C:\\python.exe', cwd: 'C:\\ctr_motor\\motor-morph', dados: 'C:\\farm\\dados', script: 'C:\\ctr_motor\\iniciar-motor.py' },
    saida: 'C:\\farm\\saida', prepararTimeoutMs: 2000,
    scpComando: [process.execPath, '-e', "if (!process.argv.includes('-s')) process.exit(12); setTimeout(() => process.exit(0), 150)", '--'],
    sshComando: [process.execPath, '-e', "console.log('EXECUTOR-READY fake'); setTimeout(() => process.exit(0), 20)", '--'],
  });
  let batidas = 0;
  const timer = setInterval(() => batidas++, 10);
  let processo: Awaited<ReturnType<LancadorComando['lancar']>>;
  try { processo = await lancador.lancar({ token: 'a'.repeat(48), porta: 4321 }); }
  finally { clearInterval(timer); }
  await processo.encerrado;
  assert.ok(batidas >= 3, `event loop só avançou ${batidas} vezes durante a preparação`);
});

test('preparação aceita cancelamento antes de iniciar o executor', async () => {
  const lancador = new LancadorComando({
    nome: 'cancelável',
    preparar: sinal => new Promise<void>((_resolve, reject) => sinal?.addEventListener('abort', () => reject(new Error('cancelado')), { once: true })),
    comando: [process.execPath], config,
  });
  const lancamento = lancador.lancar({ token: 'a'.repeat(48), porta: 4321 });
  lancador.cancelarPreparacao();
  await assert.rejects(lancamento, /cancelado/);
});

test('caminhos SamPC aceitam espaços e normalizam separadores finais, mas rejeitam aspas e shell syntax', () => {
  assert.equal(validarCaminhoSamPc('RENDER_SAMPC_DADOS', 'C:\\MORPH com espaço\\dados\\'), 'C:\\MORPH com espaço\\dados');
  assert.equal(validarCaminhoSamPc('RENDER_SAMPC_BASE', 'D:/MORPH/'), 'D:\\MORPH');
  assert.throws(() => validarCaminhoSamPc('RENDER_SAMPC_DADOS', 'C:\\dados\\" & whoami'), /sem aspas ou metacaracteres/);
  assert.throws(() => validarCaminhoSamPc('RENDER_SAMPC_DADOS', 'C:\\dados\\$env:PATH'), /sem aspas ou metacaracteres/);
});

test('preparar faz upload assíncrono limitado via SCP em modo SFTP', async () => {
  const fs = await import('node:fs/promises');
  const fonte = await fs.readFile(join(import.meta.dirname, '..', '..', '..', 'server', 'src', 'morph', 'despachante.ts'), 'utf8');
  const preparar = fonte.slice(fonte.indexOf('const prepararUnico'), fonte.indexOf('const preparar ='));
  assert.doesNotMatch(preparar, /spawnSync/);
  assert.match(preparar, /await rodarLimitado\(exe!, args/);
  assert.match(preparar, /'-s'/);
  assert.match(preparar, /prepararTimeoutMs \?\? 75_000/);
  assert.match(preparar, /undefined, sinal, area/);
});

test('sonda do executor encerra processo que não responde dentro do prazo', async () => {
  const lancador = new LancadorComando({
    nome: 'lento', sonda: [process.execPath, '-e', 'setTimeout(() => {}, 10000)'], sondaTimeoutMs: 100,
    comando: [process.execPath], config,
  });
  const inicio = Date.now();
  const resultado = await lancador.disponivel();
  assert.deepEqual(resultado, { ok: false, motivo: 'sem resposta no prazo' });
  assert.ok(Date.now() - inicio < 3000, 'a sonda precisa encerrar e liberar o despacho');
});

test('SSH/executor que não inicia tem limite e entrega o encerramento ao despachante', async () => {
  const lancador = new LancadorComando({
    nome: 'lento', comando: [process.execPath, '-e', 'console.log("SSH warning"); setTimeout(() => {}, 10000)'], inicioTimeoutMs: 100,
    config,
  });
  const processo = await lancador.lancar({ token: 'a'.repeat(48), porta: 4321 });
  const resultado = await processo.encerrado;
  assert.notEqual(resultado.codigo, 0);
  assert.match(resultado.saida, /não iniciou em 100 ms/);
});

test('script de rótulos do motor HTML é JavaScript válido', () => {
  const arquivo = join(import.meta.dirname, '..', '..', '..', 'engine', 'motor-morph', 'motor_html', 'rotulos.mjs');
  const resultado = spawnSync(process.execPath, ['--check', arquivo], { encoding: 'utf8', windowsHide: true });
  assert.equal(resultado.status, 0, resultado.stderr);
});
