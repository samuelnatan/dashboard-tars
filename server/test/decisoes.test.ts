import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filaDecisao } from '../src/decisoes.js';
import { mapearIssue } from '../src/linear.js';

test('ordena a fila combinada e exclui portões concluídos', () => {
  const issue = mapearIssue({
    id: '1', identifier: 'OCE-1', title: 'Portão', url: 'https://linear.app/test/issue/OCE-1',
    createdAt: '2026-11-25T12:00:00Z', state: { name: 'Todo' }, labels: [{ name: 'gate-samuel' }],
  });
  const fila = filaDecisao([issue, { ...issue, id: '2', estado: 'Done' }], {
    agents: [],
    perguntas: [{ id: '1', titulo: 'Pergunta', criado_em: '2026-11-24T12:00:00Z', url: null, tarefa_id: null }],
  });
  assert.deepEqual(fila.map(item => item.id), ['pergunta:1', 'linear:1']);
});
