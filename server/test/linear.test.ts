import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avisoLabels, bloqueadores, coluna, criarTarefa, mapearIssue } from '../src/linear.js';
import { readFile } from 'node:fs/promises';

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
  assert.match(avisoLabels(['Feature']) ?? '', /pessoal, blocked/);
  assert.equal(avisoLabels(['pessoal', 'blocked']), undefined);
});

test('mapeia relações inbound e exclui relações que não bloqueiam', () => {
  assert.deepEqual(bloqueadores([
    { type: 'blocks', relationship: 'blockedBy', direction: 'inbound', relatedIssue: { identifier: 'OCE-2' } },
    { type: 'blocks', relationship: 'blocks', direction: 'outbound', relatedIssue: { identifier: 'OCE-3' } },
  ]), ['OCE-2']);
});

test('cria tarefa pessoal no Linear com argumentos e arquivo de descrição', async () => {
  const tarefa = await criarTarefa('Revisar manhã', 'Texto de teste', async (...args) => {
    assert.deepEqual(args.slice(0, 5), ['linear', 'save-issue', '--team', 'OCE', '--title=Revisar manhã']);
    assert.equal(await readFile(args[6]!, 'utf8'), 'Texto de teste');
    assert.deepEqual(args.slice(7, 12), ['--state', 'Todo', '--label=pessoal', '--assignee', 'me']);
    assert.equal(args[12], '--write-id');
    assert.match(args[13] ?? '', /^[0-9a-f-]{36}$/);
    return { issue: base };
  });
  assert.equal(coluna(tarefa), 'a_fazer');
});
