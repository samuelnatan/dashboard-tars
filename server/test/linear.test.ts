import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avisoLabels, coluna, mapearIssue } from '../src/linear.js';

const base = {
  id: 'uuid', identifier: 'OCE-1', title: 'Exemplo', url: 'https://linear.app/test/issue/OCE-1',
  updatedAt: '2026-11-25T12:00:00Z', state: { name: 'Todo' }, labels: [{ name: 'pessoal' }],
  project: { id: 'p', name: 'YT | Teste' },
};

test('classifica tarefa pessoal, bloqueio e conclusão recente no formato da CLI', () => {
  const agora = Date.parse('2026-11-26T12:00:00Z');
  const issue = mapearIssue(base);
  assert.equal(issue.area_id, 'pessoal');
  assert.equal(coluna(issue, agora), 'a_fazer');
  assert.equal(coluna(mapearIssue(base, ['OCE-2']), agora), 'em_espera');
  assert.equal(coluna(mapearIssue({ ...base, state: { name: 'Done' } }), agora), 'feito');
  assert.equal(coluna(mapearIssue({ ...base, state: { name: 'Canceled' } }), agora), null);
});

test('sinaliza labels ausentes no time', () => {
  assert.match(avisoLabels(['Feature']) ?? '', /pessoal, gate-samuel/);
  assert.equal(avisoLabels(['pessoal', 'gate-samuel']), undefined);
});
