// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { fileName, parentPath } from './model.js';
import { isImage } from './import.js';

const char = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const html = (value) => String(value ?? '').replace(/[&<>"']/g, (match) => char[match]);

export function resolveTarget(target, from, entries, wiki) {
  if (!target) return undefined;
  const clean = (value) => {
    try { return decodeURIComponent(value); }
    catch { return value; }
  };
  const query = clean(target).trim().replace(/\\/g, '/').normalize().toLowerCase();
  const alternatives = wiki && !/\.md$/i.test(query) ? [query, query + '.md'] : [query];
  const paths = new Map(entries.map((entry) => [entry.path.normalize().toLowerCase(), entry]));
  const origin = from.normalize().toLowerCase();
  for (const alternate of alternatives) {
    const segments = (parentPath(origin) + '/' + alternate).split('/');
    const normalized = [];
    for (const segment of segments) {
      if (segment === '..') normalized.pop();
      else if (segment && segment !== '.') normalized.push(segment);
    }
    if (paths.has(normalized.join('/'))) return paths.get(normalized.join('/'));
  }
  const root = origin.includes('/') ? origin.split('/')[0] : '';
  if (root && wiki) {
    for (const alternate of alternatives) {
      if (paths.has(root + '/' + alternate)) return paths.get(root + '/' + alternate);
    }
  }
  for (const alternate of alternatives) {
    if (paths.has(alternate)) return paths.get(alternate);
  }
  if (wiki) {
    const matches = entries.filter((entry) => alternatives.some((alternate) => {
      const path = entry.path.normalize().toLowerCase();
      return path.endsWith('/' + alternate) || fileName(path) === alternate;
    }));
    const sameRoot = root ? matches.filter((entry) => entry.path.normalize().toLowerCase().startsWith(root + '/')) : [];
    if (sameRoot.length === 1) return sameRoot[0];
    if (matches.length === 1) return matches[0];
  }
  return undefined;
}

function linkMarkup(label, destination, image, wiki, context) {
  const [reference, section] = destination.split(/#(.*)/s);
  if (/^(?:https?:\/\/|mailto:)/i.test(destination) && !image) {
    return `<a href="${html(destination)}" target="_blank" rel="noopener noreferrer">${html(label)}</a>`;
  }
  if (!reference && section && context.from) {
    return `<button type="button" class="text-link" data-action="note-anchor" data-key="${html(section)}">${html(label)}</button>`;
  }
  const target = resolveTarget(reference, context.from, context.entries, wiki);
  if (!target) return `<span class="missing-link">${html(label)}</span>`;
  if (image && 'bytes' in target && isImage(target.path)) {
    return `<img class="obsidian-image" data-blob="${html(target.id)}" alt="${html(label)}">`;
  }
  const action = 'bytes' in target ? 'open-asset' : 'open-note';
  return `<button type="button" class="text-link" data-action="${action}" data-id="${html(target.id)}" data-key="${html(section)}">${html(label)}</button>`;
}

function inline(line, context) {
  const tokens = /`([^`]+)`|(!?)\[\[([^\]]+)\]\]|(!?)\[([^\]]*)\]\(([^)]+)\)|\*\*([^*]+)\*\*|(?:\*([^*]+)\*|(?<![\p{L}\p{N}_])_([^_]+)_(?![\p{L}\p{N}_]))|~~([^~]+)~~|==([^=]+)==/gu;
  let output = '';
  let end = 0;
  for (const match of line.matchAll(tokens)) {
    const [token, code, wikiImage, wikilink, mdImage, label, href, bold, italic, alternative, strike, highlight] = match;
    output += html(line.slice(end, match.index));
    if (code) output += `<code>${html(code)}</code>`;
    else if (wikilink) {
      const [target, alias] = wikilink.split('|');
      output += linkMarkup(alias && !/^\d+(?:x\d+)?$/.test(alias) ? alias : target, target, Boolean(wikiImage), true, context);
    } else if (href) output += linkMarkup(label || href, href.trim().replace(/^<(.*)>$/, '$1'), Boolean(mdImage), false, context);
    else if (bold) output += `<strong>${html(bold)}</strong>`;
    else if (italic || alternative) output += `<em>${html(italic || alternative)}</em>`;
    else if (strike) output += `<del>${html(strike)}</del>`;
    else if (highlight) output += `<mark>${html(highlight)}</mark>`;
    end = match.index + token.length;
  }
  return output + html(line.slice(end));
}

function tableCells(line) {
  return line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
}

const listPrefix = /^\s*(?:([-+*])|\d+[.)])\s+/;
const lineType = /^(?:#{1,6}\s+|\s*```|\s*>|\s*(?:[-+*]|\d+[.)])\s+|\s*(?:-{3,}|\*{3,}|_{3,})\s*$)/;
const tableRule = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;

export function renderMarkdown(markdown, from = '', entries = [], depth = 0) {
  const context = { from, entries };
  const lines = markdown.replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---(?:\n|$)/, '')
    .replace(/%%[\s\S]*?%%/g, '').split('\n');
  let result = '';
  for (let index = 0; index < lines.length;) {
    const line = lines[index];
    index += 1;
    if (!line.trim()) continue;
    const fence = /^\s*```/.test(line);
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const list = listPrefix.exec(line);
    if (fence) {
      const code = [];
      while (index < lines.length && !/^\s*```/.test(lines[index])) code.push(lines[index++]);
      index += 1;
      result += `<pre><code>${html(code.join('\n'))}</code></pre>`;
    } else if (heading) {
      const level = heading[1].length;
      result += `<h${level} data-heading="${html(heading[2])}">${inline(heading[2], context)}</h${level}>`;
    } else if (list) {
      const tag = list[1] ? 'ul' : 'ol';
      const items = [line];
      while (index < lines.length && listPrefix.test(lines[index]) && Boolean(listPrefix.exec(lines[index])[1]) === Boolean(list[1])) {
        items.push(lines[index++]);
      }
      result += `<${tag}>${items.map((item) => {
        const content = item.replace(listPrefix, '');
        const task = /^\[([ xX])\]\s+(.*)$/.exec(content);
        return task
          ? `<li class="task"><input type="checkbox" disabled ${task[1] !== ' ' ? 'checked' : ''} aria-label="Tarefa"> ${inline(task[2], context)}</li>`
          : `<li>${inline(content, context)}</li>`;
      }).join('')}</${tag}>`;
    } else if (/^\s*>/.test(line)) {
      const quoted = [line];
      while (index < lines.length && /^\s*>/.test(lines[index])) quoted.push(lines[index++]);
      const content = quoted.map((part) => part.replace(/^\s*>\s?/, ''));
      const callout = /^\[!([\w-]+)\][+-]?\s*(.*)$/.exec(content[0]);
      result += callout
        ? `<blockquote class="callout"><strong>${html(callout[2] || callout[1])}</strong>${depth > 20 ? html(content.slice(1).join('\n')) : renderMarkdown(content.slice(1).join('\n'), from, entries, depth + 1)}</blockquote>`
        // nota de vault alheio com milhares de ">" seguidos estourava a pilha e derrubava a tela: depois de 20 níveis vira texto
        : `<blockquote>${depth > 20 ? html(content.join('\n')) : renderMarkdown(content.join('\n'), from, entries, depth + 1)}</blockquote>`;
    } else if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      result += '<hr>';
    } else if (line.includes('|') && tableRule.test(lines[index] ?? '')) {
      index += 1;
      const rows = [];
      while (index < lines.length && lines[index].includes('|') && !lineType.test(lines[index])) rows.push(lines[index++]);
      result += `<div class="markdown-table"><table><thead><tr>${tableCells(line).map((cell) => '<th>' + inline(cell, context) + '</th>').join('')}</tr></thead><tbody>${rows.map((row) => '<tr>' + tableCells(row).map((cell) => '<td>' + inline(cell, context) + '</td>').join('') + '</tr>').join('')}</tbody></table></div>`;
    } else {
      const paragraph = [line];
      while (index < lines.length && lines[index].trim() && !lineType.test(lines[index]) && !tableRule.test(lines[index + 1] ?? '')) {
        paragraph.push(lines[index++]);
      }
      result += `<p>${paragraph.map((part) => inline(part, context)).join(' ')}</p>`;
    }
  }
  return result;
}
