import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { Barramento } from '../src/eventos.js';
import { ConflitoFoco, Foco } from '../src/foco.js';

test('persiste sessão e pausas, calcula tempo líquido e exclui descarte do total', () => {
  const db = new DatabaseSync(':memory:');
  const bus = new Barramento(db);
  let agora = new Date(2026, 10, 25, 10).getTime();
  let foco = new Foco(db, bus, () => agora);
  const { id } = foco.iniciar({ tarefa_id: 'OCE-1' });
  assert.throws(() => foco.iniciar({ tarefa_id: 'OCE-2' }), ConflitoFoco);
  agora += 10000;
  foco.transicionar(id, 'pausar');
  agora += 60000;
  foco = new Foco(db, bus, () => agora);
  assert.equal(foco.ativa()?.foco_liquido_s, 10);
  foco.transicionar(id, 'retomar');
  agora += 5000;
  assert.equal(foco.transicionar(id, 'concluir').foco_liquido_s, 15);
  assert.equal(foco.ativa(), null);
  const descartada = foco.iniciar({ tarefa_id: 'OCE-1' });
  agora += 10000;
  foco.transicionar(descartada.id, 'descartar');
  assert.equal(foco.totais().hoje_s, 15);
  assert.equal(foco.totais().porTarefa.get('OCE-1'), 15);
  assert.deepEqual(bus.replay(0).map(evento => evento.tipo), [
    'foco.iniciado', 'foco.pausado', 'foco.retomado', 'foco.concluido', 'foco.iniciado', 'foco.descartado',
  ]);
  db.close();
});

test('pausa na ultima observacao e encerra no teto planejado', () => {
  const db = new DatabaseSync(':memory:');
  const bus = new Barramento(db);
  let agora = Date.parse('2026-11-25T12:00:00Z');
  let foco = new Foco(db, bus, () => agora);
  const { id } = foco.iniciar({ tarefa_id: 'OCE-1', duracao_planejada_s: 10 });
  agora += 5000;
  foco.verificar();
  agora += 60000;
  foco = new Foco(db, bus, () => agora);
  foco.verificar(true);
  assert.equal(foco.ativa()?.foco_liquido_s, 5);
  assert.equal(foco.totais().hoje_s, 0);
  foco.transicionar(id, 'retomar');
  agora += 6000;
  foco.verificar();
  assert.equal(foco.ativa(), null);
  assert.equal(foco.totais().hoje_s, 10);
  db.close();
});
