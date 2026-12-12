// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import assert from 'node:assert/strict';
import test from 'node:test';
import { channelStage, comparePosts, dateKey, importChannels, isLate, matchingChannels, monthDate, monthDays, newChannel } from '../web/model.js';
import { prepareScreenshots, prepareVault } from '../web/import.js';
import { renderMarkdown, resolveTarget } from '../web/markdown.js';
import { decryptAccounts, deriveKey, encryptAccounts, newSalt, toTxt } from '../web/credentials.js';
import { formatSelection, noteSaveStatus, startNote } from '../web/note-workspace.js';

test('calendário inicia na segunda e preserva os limites do mês', () => {
  const month = monthDate(new Date(2026, 10, 23));
  const days = monthDays(month);
  assert.equal(days.length, 42);
  assert.equal(dateKey(days[0]), '2026-10-26');
  assert.equal(dateKey(days.at(-1)), '2026-12-06');
  assert.equal(dateKey(monthDate(month, -1)), '2026-10-01');
  assert.equal(dateKey(monthDate(new Date(2026, 11, 31), 1)), '2027-01-01');
});

test('carteira encontra canais por texto e status e mantém canais legados ativos', () => {
  const first = { ...newChannel('Ação e Cena', 'YouTube'), stage: undefined };
  const second = newChannel('Diário', 'Instagram');
  assert.equal(channelStage(first), 'active');
  assert.deepEqual(matchingChannels([first, second], 'ACAO e cena'), [first]);
  assert.deepEqual(matchingChannels([first, second], 'instagram', 'organizing'), [second]);
  assert.deepEqual(matchingChannels([first, second], 'instagram', 'paused'), []);
  const later = { title: 'Ideia sem data', date: '', time: '' };
  const earlier = { title: 'Conteúdo previsto', date: '2026-11-23', time: '12:00' };
  assert.deepEqual([later, earlier].sort(comparePosts), [earlier, later]);
});

function fixture(path, content) {
  const file = new File([content], path.split('/').at(-1));
  Object.defineProperty(file, 'webkitRelativePath', { value: path });
  return file;
}

test('importação preserva fonte, pastas e anexos e separa cópias repetidas', async () => {
  const channel = newChannel('Teste', 'YouTube');
  const source = '---\ntags: [teste]\n---\n# Caso\n\n![[print.png]]\n';
  const files = [
    fixture('Meu vault/Canais/Arte/Caso.md', source),
    fixture('Meu vault/Canais/Arte/print.png', 'imagem'),
    fixture('Meu vault/Canais/Arte/apoio.txt', 'texto'),
    fixture('Meu vault/.obsidian/app.json', '{}'),
  ];
  const first = await prepareVault(files, channel, []);
  assert.equal(first.notes[0].markdown, source);
  assert.equal(first.assets.length, 2);
  assert.equal(first.skipped, 1);
  assert.ok(first.folders.includes('Meu vault/Canais/Arte'));
  assert.equal(resolveTarget('print.png', first.notes[0].path, first.assets, true).id, first.assets[0].id);
  const second = await prepareVault(files, { ...channel, folders: first.folders, notes: first.notes }, first.assets);
  assert.equal(second.folders[0], 'Meu vault (2)');
  assert.equal(resolveTarget('print.png', second.notes[0].path, [...first.assets, ...second.assets], true).id, second.assets[0].id);
  assert.throws(() => prepareScreenshots([fixture('outra/x.html', 'teste')], channel, []), /Selecione imagens/);
});

test('prévia trata Markdown importado como conteúdo e resolve links do Obsidian', () => {
  const entries = [{ id: 'note-id', path: 'Planejamento/Pauta.md' }];
  const source = '# Tema\n\n[[Pauta|Pauta de hoje]]\n\n- [x] Feito\n\n> [!tip] Dica\n> Texto de apoio\n\n<img src=x onerror=alert(1)>\n\n[Link](javascript:alert)';
  const markup = renderMarkdown(source, 'Planejamento/Tema.md', entries);
  assert.match(markup, /data-id="note-id"[^>]*>Pauta de hoje/);
  assert.match(markup, /type="checkbox" disabled checked/);
  assert.match(markup, /class="callout"/);
  assert.match(markup, /&lt;img/);
  assert.doesNotMatch(markup, /href="javascript:|<img src=/);
});

test('editor formata a seleção sem alterar o restante e preserva o Markdown original', () => {
  const apply = (format, text, start, end) => {
    const result = formatSelection(format, text, start, end);
    return text.slice(0, result.from) + result.replacement + text.slice(result.to);
  };
  assert.equal(apply('bold', 'um exemplo claro', 3, 10), 'um **exemplo** claro');
  assert.equal(apply('link', 'Referência', 0, 10), '[[Referência]]');
  assert.equal(apply('task', 'A\nB\nC', 0, 3), '- [ ] A\n- [ ] B\nC');
  assert.equal(apply('heading', '\noriginal', 0, 0), '## Título\noriginal');

  const channel = newChannel('Teste', 'YouTube');
  const existing = { id: '1', title: 'Sem título', folder: 'Planejamento', type: 'note', path: 'Planejamento/Sem título.md', markdown: '\n# Original\n' };
  channel.notes.push(existing);
  assert.equal(startNote(channel).title, 'Sem título 2');
  const draft = startNote(channel, existing);
  assert.equal(draft.markdown, existing.markdown);
  assert.equal(noteSaveStatus(draft), 'Salvo neste dispositivo');
  assert.equal(noteSaveStatus({ ...draft, version: 1 }), 'Alterações pendentes');
});

test('cofre cifra um TXT com acentos e quebras de linha e rejeita chaves incorretas', async () => {
  const salt = newSalt();
  const key = await deriveKey('teste de senha mestra', salt);
  const accounts = [{ id: '1', service: 'Serviço', email: 'canal@exemplo.test', username: '@canal', password: '"a1&z"', notes: 'linha 1\n\nlinha 2' }];
  const payload = await encryptAccounts(key, 'canal-a', accounts);
  const again = await encryptAccounts(key, 'canal-a', accounts);
  assert.notDeepEqual(payload.iv, again.iv);
  assert.match(toTxt(accounts), /Serviço: "Serviço"/);
  assert.deepEqual(await decryptAccounts(key, { ...payload, id: 'canal-a' }), accounts);
  await assert.rejects(decryptAccounts(key, { ...payload, id: 'canal-b' }));
  const wrong = await deriveKey('outra senha qualquer', salt);
  await assert.rejects(decryptAccounts(wrong, { ...payload, id: 'canal-a' }), /senha mestra está incorreta/);
  const broken = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: payload.iv, additionalData: new TextEncoder().encode('canal-a') }, key, new TextEncoder().encode('Oráculo\n\n[Conta]\nquebrado'));
  await assert.rejects(decryptAccounts(key, { id: 'canal-a', iv: payload.iv, ciphertext: broken }), /lista de contas do cofre está danificada/);
  // cofre antigo (até 24/11) tinha 'Login' e não tinha 'Usuário': o login vira o e-mail
  const old = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: payload.iv, additionalData: new TextEncoder().encode('canal-a') }, key, new TextEncoder().encode('Oráculo — Credenciais\n\n[Conta]\nID: "9"\nServiço: "YouTube"\nLogin: "a@b.test"\nSenha: "x"\nObservações: ""\n'));
  assert.deepEqual(await decryptAccounts(key, { id: 'canal-a', iv: payload.iv, ciphertext: old }), [{ id: '9', service: 'YouTube', email: 'a@b.test', username: '', password: 'x', notes: '' }]);
});

test('consertos de 24/11: itálico dentro de palavra e importação sem diferenciar maiúsculas', async () => {
  assert.doesNotMatch(renderMarkdown('meu_nome_de_arquivo', 'a.md', []), /<em>/);
  assert.match(renderMarkdown('um _destaque_ aqui', 'a.md', []), /<em>destaque<\/em>/);
  const channel = { ...newChannel('Teste', 'YouTube'), folders: ['Planejamento'] };
  const vault = await prepareVault([fixture('planejamento/nota.md', 'x')], channel, []);
  assert.equal(vault.folders[0], 'planejamento (2)');
});

test('atrasado: data passada e ainda não publicado', () => {
  assert.equal(isLate({ date: '2026-11-20', status: 'scheduled' }, '2026-11-24'), true);
  assert.equal(isLate({ date: '2026-11-20', status: 'published' }, '2026-11-24'), false);
  assert.equal(isLate({ date: '2026-11-24', status: 'draft' }, '2026-11-24'), false);
  assert.equal(isLate({ date: '', status: 'draft' }, '2026-11-24'), false);
});

test('arquivo de canais: importa canal, pastas e notas e recusa repetido ou arquivo errado', () => {
  const file = JSON.stringify({ oraculo: 'canais', canais: [{ name: 'Canal Teste', platform: 'YouTube', stage: 'active',
    briefing: { niche: 'Nicho' }, notes: [{ title: 'Ideias', folder: 'Planejamento/Semana', markdown: '# Ideias' }] }] });
  const [channel] = importChannels(file, []);
  assert.equal(channel.name, 'Canal Teste');
  assert.equal(channel.stage, 'active');
  assert.equal(channel.briefing.niche, 'Nicho');
  assert.equal(channel.notes[0].path, 'Planejamento/Semana/Ideias.md');
  assert.ok(channel.folders.includes('Planejamento/Semana'));
  assert.throws(() => importChannels(file, [channel]), /já está no Oráculo/);
  assert.throws(() => importChannels('{"x":1}', []), /não é um arquivo de canais/);
  assert.throws(() => importChannels(JSON.stringify({ oraculo: 'canais', canais: [{ name: 'A', notes: [{ title: 'a/b' }] }] }), []), /nome inválido/);
});