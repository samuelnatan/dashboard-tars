import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { LancadorComando } from '../src/morph/despachante.js';

const config = (base: { token: string; porta: number }) => ({
  url: `http://127.0.0.1:${base.porta}`, host: `127.0.0.1:${base.porta}`, token: base.token, nome: 'teste',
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
