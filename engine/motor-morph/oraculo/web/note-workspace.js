// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { icon } from './icons.js';
import { html, renderMarkdown } from './markdown.js';
import { CASE_TEMPLATE, NOTE_TYPES, notePath } from './model.js';

export const noteFolders = { note: 'Planejamento', case: 'Casos de estudo', quick: 'Anotações rápidas' };

export function startNote(channel, original, type = 'note') {
  const folder = channel.folders.includes(noteFolders[type]) ? noteFolders[type] : '';
  const existing = (title) => channel.notes.some((note) => note.path.normalize().toLowerCase() === notePath(folder, title).toLowerCase());
  let title = 'Sem título';
  for (let suffix = 2; !original && existing(title); suffix += 1) title = 'Sem título ' + suffix;
  return {
    ...(original ?? { id: '', title, folder, type, markdown: type === 'case' ? CASE_TEMPLATE : '' }),
    version: 0, savedVersion: 0, mode: 'edit', propertiesOpen: false, isNew: !original,
  };
}

const formats = {
  bold: ['Negrito', 'bold', '**', '**', 'texto'],
  italic: ['Itálico', 'italic', '*', '*', 'texto'],
  heading: ['Título', 'heading', '## ', '', 'Título'],
  list: ['Lista', 'list', '- ', '', 'Item'],
  task: ['Tarefa', 'task', '- [ ] ', '', 'Tarefa'],
  link: ['Link de nota', 'link', '[[', ']]', 'Nome da nota'],
};

export function formatSelection(command, text, start, end) {
  const [, , prefix, suffix, example] = formats[command];
  const selected = text.slice(start, end);
  if (suffix) {
    return { from: start, to: end, replacement: prefix + (selected || example) + suffix,
      selectionStart: start + prefix.length, selectionEnd: start + prefix.length + (selected || example).length };
  }
  const from = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1;
  const remainder = text.indexOf('\n', Math.max(start, end - 1));
  const to = remainder < 0 ? text.length : remainder;
  const line = text.slice(from, to);
  const replacement = line ? line.split('\n').map((part) => prefix + part).join('\n') : prefix + example;
  return { from, to, replacement, selectionStart: from + prefix.length, selectionEnd: from + replacement.length };
}

export function noteSaveStatus(note) {
  if (note.error) return note.error;
  if (note.saving) return 'Salvando…';
  if (note.version !== note.savedVersion) return 'Alterações pendentes';
  return note.id ? 'Salvo neste dispositivo' : 'Nova nota';
}

export function noteWorkspace(channel, state) {
  const note = state.note;
  const read = note.mode === 'read';
  const folders = [['', 'Raiz do canal'], ...channel.folders.map((path) => [path, path])];
  const choices = (entries, selected) => entries.map(([value, label]) => `<option value="${html(value)}"${value === selected ? ' selected' : ''}>${html(label)}</option>`).join('');
  const toggle = (key, label, glyph) => `<button type="button" data-action="note-mode" data-key="${key}" class="segment ${note.mode === key ? 'active' : ''}" aria-pressed="${note.mode === key}">${icon(glyph, 15)}${label}</button>`;
  return `<form class="note-workspace" data-form="note" id="note-workspace" aria-label="Editor da nota">
    <div class="note-workspace-head">
      <div class="note-location" title="${html(note.folder || 'Raiz do canal')}">${icon('folder', 15)}<span>${html(note.folder || 'Raiz do canal')}</span></div>
      <div class="segments" role="group" aria-label="Modo da nota">${toggle('edit', 'Editar', 'edit')}${toggle('read', 'Ler', 'eye')}</div>
    </div>
    ${read ? `<div class="note-reading" id="note-reading" tabindex="-1">
      <div class="note-reading-name">${html(note.title)}</div>
      <div class="markdown-preview">${renderMarkdown(note.markdown, note.path ?? notePath(note.folder, note.title), [...channel.notes, ...state.assets]) || '<p class="empty-message">Esta nota está vazia.</p>'}</div>
    </div>` : `<div class="note-editing">
      <input class="note-title" id="note-title" name="title" aria-label="Título da nota" value="${html(note.title)}" maxlength="160" placeholder="Título da nota">
      <details class="note-properties" ${note.propertiesOpen ? 'open' : ''}>
        <summary>${icon('chevronRight', 14)} Propriedades</summary>
        <div class="form-grid"><label>Tipo<select name="type" aria-label="Tipo da nota">${choices(Object.entries(NOTE_TYPES), note.type)}</select></label>
          <label>Pasta<select name="folder" aria-label="Pasta da nota">${choices(folders, note.folder)}</select></label></div>
      </details>
      <div class="note-format" role="group" aria-label="Formatação Markdown">
        ${Object.entries(formats).map(([key, [label, glyph]]) => `<button class="icon-button" type="button" data-action="note-format" data-key="${key}" aria-label="${label}" title="${label}">${icon(glyph, 16)}</button>`).join('')}
      </div>
      <textarea class="markdown-source" id="note-source" name="markdown" aria-label="Texto da nota em Markdown" spellcheck="false" placeholder="Escreva sua nota…">\n${html(note.markdown)}</textarea>
    </div>`}
    <footer class="note-workspace-footer">
      <span class="note-save-status ${note.error ? 'error' : ''}" role="status" id="note-save-status">${html(noteSaveStatus(note))}</span>
      <div class="note-workspace-actions">
        ${note.id ? `<button class="icon-button" type="button" data-action="delete-note" aria-label="Apagar nota" title="Apagar nota">${icon('close', 17)}</button>` : ''}
        <button class="icon-button" type="button" data-action="download-note" aria-label="Baixar Markdown" title="Baixar Markdown">${icon('download', 17)}</button>
        <button class="button secondary" type="submit" aria-keyshortcuts="Control+s Meta+s" title="Salvar nota (Ctrl+S)">Salvar</button>
      </div>
    </footer>
  </form>`;
}
