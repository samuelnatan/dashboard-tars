import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentesWorkspace, mapearBot } from '../src/orca.js';

test('mapeia vínculos de workspace e omite conteúdo dos terminais', () => {
  const [agent] = agentesWorkspace([{
    displayName: 'Painel', linkedLinearIssue: 'OCE-23',
    agents: [{ orcaSessionId: 'ses', agentType: 'codex', state: 'working', stateStartedAt: 1000, prompt: 'privado' }],
  }]);
  assert.equal(agent?.tarefa_id, 'OCE-23');
  assert.equal(agent?.desde, '1970-01-01T00:00:01.000Z');
  assert.equal(Object.hasOwn(agent!, 'prompt'), false);
});

test('mapeia pergunta pendente e worker bloqueado nas respostas do bot', () => {
  const estado = mapearBot({ id: 'bot', name: 'TARS' }, [
    { state: 'blocked', id: 'worker', title: 'Validação' },
  ], [
    { uid: 'open', title: 'Pergunta', status: 'needs_you', question: { text: 'Aprovar?' }, chat: { id: 'chat' } },
    { uid: 'done', status: 'done', question: { text: 'Encerrada' } },
  ]);
  assert.equal(estado.agents.length, 2);
  assert.equal(estado.agents[0]?.estado, 'blocked');
  assert.deepEqual(estado.perguntas.map(item => item.titulo), ['Aprovar?']);
  assert.equal(new URL(estado.perguntas[0]!.url!).searchParams.get('item'), 'open');
});
