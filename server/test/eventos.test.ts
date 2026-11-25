import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { Barramento } from '../src/eventos.js';

test('reproduz eventos em ordem e sinaliza cursor inválido ou expirado', () => {
  const db = new DatabaseSync(':memory:');
  const bus = new Barramento(db);
  const evento = {
    tipo: 'tarefa.mudou', fonte: 'linear', entidade: 'tarefa', entidade_id: 'OCE-1', dados: {},
  } as const;
  for (let index = 0; index < 1001; index++) bus.emitir(evento);
  assert.equal(bus.replay(0)[0]?.tipo, 'reset');
  assert.equal(bus.replay(1002)[0]?.tipo, 'reset');
  assert.equal(bus.replay(NaN)[0]?.tipo, 'reset');
  assert.deepEqual(bus.replay(998).map(({ id }) => id), [999, 1000, 1001]);
  assert.equal(new Barramento(db).cursor, 1001);
  db.close();
});
