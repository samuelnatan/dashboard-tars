// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { icon } from './icons.js';
import { html } from './markdown.js';
import { isImage } from './import.js';
import { noteWorkspace } from './note-workspace.js';
import { ancestors, BRIEF_FIELDS, CHANNEL_STAGES, channelStage, comparePosts, dateKey, isLate, matchingChannels, monthDays, NOTE_TYPES, STATUSES } from './model.js';

const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long' });
const fullDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' });
const shortDate = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', weekday: 'short' });

export const button = (action, label, glyph, cls = '', id = '', key = '') =>
  `<button type="button" class="button ${cls}" data-action="${action}" data-id="${html(id)}" data-key="${html(key)}">${glyph ? icon(glyph) : ''}<span>${html(label)}</span></button>`;

export const iconButton = (action, label, glyph, id = '', key = '') =>
  `<button type="button" class="icon-button" data-action="${action}" data-id="${html(id)}" data-key="${html(key)}" aria-label="${html(label)}" title="${html(label)}">${icon(glyph)}</button>`;

function drawerToggle(side, label, glyph, drawer) {
  return `<button type="button" class="icon-button" data-action="show-${side}" aria-label="${label}" title="${label}" aria-controls="${side}-panel" aria-expanded="${drawer === side}" aria-haspopup="dialog">${icon(glyph)}</button>`;
}

function monogram(channel, size) {
  const words = channel.name.trim().split(/\s+/);
  const initials = (words.length === 1 ? Array.from(words[0]).slice(0, 2) : [Array.from(words[0])[0], Array.from(words.at(-1))[0]]).join('').toLocaleUpperCase('pt-BR');
  const color = ['violet', 'coral', 'teal'].includes(channel.color) ? channel.color : 'violet';
  return `<span class="monogram ${color} ${size}" aria-hidden="true">${html(initials)}</span>`;
}

function sidebar(channels, current, drawer) {
  return `<aside class="sidebar ${drawer === 'channels' ? 'is-open' : ''}" id="channels-panel" aria-label="Canais"${drawer === 'channels' ? ' role="dialog" aria-modal="true"' : ''}>
    <div class="brand"><button type="button" class="brand-home" data-action="portfolio" aria-label="Oráculo, carteira de canais">
      <img src="./marca-motor_morph.webp" width="36" height="36" alt=""><span>Oráculo</span>
    </button>${iconButton('close-drawer', 'Fechar canais', 'close')}</div>
    <div class="side-section">
      ${button('new-channel', 'Novo canal', 'plus', 'primary side-add')}
      <nav class="primary-nav" aria-label="Oráculo"><button type="button" class="channel-index" data-action="portfolio" ${!current ? 'aria-current="page"' : ''}>${icon('grid', 17)}<span>Carteira de canais</span></button></nav>
      <div class="side-heading"><h2>Seus canais</h2></div>
      <nav class="channel-list" aria-label="Selecionar canal">${channels.map((channel) =>
        `<button type="button" class="channel ${channel.id === current?.id ? 'selected' : ''}" data-action="select-channel" data-id="${channel.id}" ${channel.id === current?.id ? 'aria-current="true"' : ''}>
          ${monogram(channel, 'small')}<span class="channel-info"><strong>${html(channel.name)}</strong><span>${html(channel.platform)}</span></span>
          ${channel.id === current?.id ? icon('chevronRight', 15) : ''}
        </button>`).join('')}</nav>
    </div>
    <div class="side-footer"><i></i><span>Dados neste dispositivo</span></div>
  </aside>`;
}

function stageLabel(channel) {
  const stage = channelStage(channel);
  return `<span class="channel-stage ${stage}"><i></i>${CHANNEL_STAGES[stage]}</span>`;
}

function channelCard(channel) {
  const today = dateKey(new Date());
  const upcoming = channel.posts.filter((post) => post.date >= today && post.status !== 'published').sort(comparePosts).slice(0, 2);
  const guidelines = channel.briefing.guidelines?.trim();
  const count = channel.posts.length;
  const notes = channel.notes.length;
  return `<article class="channel-card">
    <header class="card-header">${monogram(channel, 'small')}<div><h2>${html(channel.name)}</h2><p>${html(channel.platform)} <span>·</span> ${count} ${count === 1 ? 'conteúdo' : 'conteúdos'} <span>·</span> ${notes} ${notes === 1 ? 'nota' : 'notas'}</p></div>${stageLabel(channel)}</header>
    <div class="card-section upcoming"><h3>${icon('calendar', 16)}Próximos conteúdos</h3>
      ${upcoming.length ? `<ul>${upcoming.map((post) => `<li><span>${html(post.title)}</span><time datetime="${post.date}">${shortDate.format(new Date(post.date + 'T12:00:00'))}</time></li>`).join('')}</ul>` : '<p>Nenhum conteúdo com data prevista.</p>'}
    </div>
    <div class="card-section guidelines"><h3>${icon('doc', 16)}Diretrizes do canal</h3>
      <p>${html(guidelines || 'Adicione as diretrizes no briefing.')}</p>
    </div>
    <footer class="card-footer">${button('select-channel', 'Abrir canal', 'arrow', 'secondary open-channel', channel.id)}
      <div>${button('select-channel', 'Briefing', '', 'quiet-button', channel.id, 'briefing')}${iconButton('edit-channel', 'Editar canal ' + channel.name, 'edit', channel.id)}</div></footer>
  </article>`;
}

export function portfolioCards(channels, state) {
  const matches = matchingChannels(channels, state.channelQuery, state.stageFilter);
  if (!matches.length) return '<div class="empty portfolio-empty"><div class="empty-icon">' + icon('search', 25) + '</div><h2>Nenhum canal encontrado</h2><p>Altere a busca ou o filtro de status.</p></div>';
  return matches.map(channelCard).join('');
}

function portfolio(channels, state) {
  if (!channels.length) {
    return `<main class="main portfolio-main" id="main">
      <header class="portfolio-heading"><div><h1 tabindex="-1">Canais</h1><p>Organize a estratégia, as referências e os conteúdos de cada canal.</p></div></header>
      <div class="empty"><div class="empty-icon">${icon('grid', 25)}</div><h2>Crie seu primeiro canal</h2>
        <p>Ou traga canais prontos de um arquivo do Oráculo.</p>
        <div class="empty-actions">${button('new-channel', 'Novo canal', 'plus', 'primary')}${button('import-channels', 'Importar canais', 'upload', 'secondary')}</div></div>
    </main>`;
  }
  const owners = new Map(channels.flatMap((item) => item.posts.map((post) => [post.id, item])));
  const posts = channels.flatMap((item) => item.posts);
  return `<main class="main portfolio-main" id="main">
    <header class="portfolio-heading"><div><h1 tabindex="-1">Canais</h1><p>Organize a estratégia, as referências e os conteúdos de cada canal.</p></div>
      <div class="portfolio-actions">${button('import-channels', 'Importar canais', 'upload', 'secondary')}${button('new-channel', 'Novo canal', 'plus', 'primary portfolio-add')}</div></header>
    <div class="general-calendar">${calendarView(posts, state, owners, 'Calendário de todos os canais')}</div>
    <div class="portfolio-toolbar">
      <label class="search portfolio-search">${icon('search', 17)}<input id="channel-search" type="search" value="${html(state.channelQuery)}" placeholder="Canal ou plataforma" aria-label="Buscar canais" aria-keyshortcuts="Control+k Meta+k"><kbd aria-hidden="true">Ctrl K</kbd></label>
      <select id="stage-filter" aria-label="Status dos canais"><option value="">Todos os status</option>${Object.entries(CHANNEL_STAGES).map(([value, label]) => `<option value="${value}" ${state.stageFilter === value ? 'selected' : ''}>${label}</option>`).join('')}</select>
    </div>
    <div class="portfolio-grid" id="channel-cards">${portfolioCards(channels, state)}</div>
  </main>`;
}

function channelOverview(channel) {
  const sample = Object.entries(BRIEF_FIELDS).filter(([key]) => channel.briefing[key]?.trim()).slice(0, 4);
  const open = channel.posts.filter((post) => post.status !== 'published').sort(comparePosts);
  return `<div class="overview">
    <section class="surface overview-section">
      <div class="surface-header"><div><h2>Estratégia do canal</h2><p>As informações de referência do briefing.</p></div>${button('tab', 'Abrir briefing', 'arrow', 'secondary', '', 'briefing')}</div>
      ${sample.length ? `<dl class="strategy-fields">${sample.map(([key, label]) => `<div><dt>${label}</dt><dd>${html(channel.briefing[key])}</dd></div>`).join('')}</dl>` : '<p class="empty-message inset">Preencha o briefing para registrar a estratégia deste canal.</p>'}
    </section>
    <section class="surface overview-section">
      <div class="surface-header"><div><h2>Conteúdos em aberto</h2><p>${open.length ? open.length + (open.length === 1 ? ' conteúdo para acompanhar.' : ' conteúdos para acompanhar.') : 'Veja as pautas da ideia à publicação.'}</p></div>${button('tab', 'Ver conteúdos', 'arrow', 'secondary', '', 'contents')}</div>
      ${open.length ? contentRows(open.slice(0, 5)) : '<p class="empty-message inset">Nenhum conteúdo em aberto neste canal.</p>'}
    </section>
  </div>`;
}

function contentRows(posts) {
  return `<div class="content-rows">${posts.map((post) => `<button type="button" class="content-row ${post.status}" data-action="edit-post" data-id="${post.id}">
      <span class="content-mark">${icon('video', 17)}</span><span class="content-name"><strong>${html(post.title)}</strong><span>${html(post.format)} · ${post.date ? shortDate.format(new Date(post.date + 'T12:00:00')) : 'Sem data prevista'}</span></span>
      <span class="content-status"><i class="status-dot"></i>${STATUSES[post.status]}${isLate(post) ? ' <b class="late-tag">Atrasado</b>' : ''}</span>${icon('chevronRight', 16)}
    </button>`).join('')}</div>`;
}

export function contentList(channel, status) {
  const posts = channel.posts.filter((post) => !status || post.status === status).sort(comparePosts);
  return posts.length ? contentRows(posts) : `<div class="empty"><div class="empty-icon">${icon('video', 25)}</div><h3>${status ? 'Nenhum conteúdo com esse status' : 'Nenhum conteúdo neste canal'}</h3><p>${status ? 'Selecione outro status para ver mais conteúdos.' : 'Adicione uma ideia ou um conteúdo em produção.'}</p></div>`;
}

function contents(channel, state) {
  return `<section class="surface">
    <div class="surface-header"><div><h2>Conteúdos do canal</h2><p>Ideias, conteúdos em produção e publicações.</p></div>
      <select class="content-filter" id="content-filter" aria-label="Status dos conteúdos"><option value="">Todos os status</option>${Object.entries(STATUSES).map(([key, label]) => `<option value="${key}" ${state.contentFilter === key ? 'selected' : ''}>${label}</option>`).join('')}</select>
    </div>
    <div id="content-list">${contentList(channel, state.contentFilter)}</div>
  </section>`;
}

function postCard(post, compact, owner) {
  const detail = [post.time, post.format].filter(Boolean).join(' · ');
  const status = STATUSES[post.status] + (isLate(post) ? ' · Atrasado' : '');
  const color = ['violet', 'coral', 'teal'].includes(owner?.color) ? owner.color : 'violet';
  return `<button type="button" class="post ${post.status} ${isLate(post) ? 'late' : ''} ${compact ? 'compact' : ''}" draggable="${compact}" data-action="edit-post" data-id="${post.id}" data-key="${owner ? owner.id : ''}"
    aria-label="${html((owner ? owner.name + ': ' : '') + post.title + ', ' + status + (detail ? ', ' + detail : ''))}"
    title="${html((owner ? owner.name + ' · ' : '') + post.title + ' · ' + status)}">
    ${owner ? `<span class="post-channel ${color}">${html(owner.name)}</span>` : ''}
    <span class="post-title">${compact ? '' : '<span class="status-dot"></span>'}<span>${html(post.title)}</span></span>
    ${compact ? `<span class="post-meta"><span class="post-state"><span class="status-dot"></span>${status}</span>${post.time ? `<span>${html(post.time)}</span>` : ''}</span>`
      : `<span class="post-meta">${html(detail + ' · ' + status)}</span>`}
  </button>`;
}

const calendar = (channel, state) => calendarView(channel.posts, state);

// owners (só na página inicial): conteúdo → canal, para mostrar o nome do canal e editar no canal certo
function calendarView(posts, state, owners, title = '') {
  const month = state.month;
  const today = dateKey(new Date());
  const monthKey = dateKey(month).slice(0, 7);
  const monthPosts = posts.filter((post) => post.date.startsWith(monthKey)).sort(comparePosts);
  const postsByDay = new Map();
  for (const post of [...posts].sort(comparePosts)) {
    if (!postsByDay.has(post.date)) postsByDay.set(post.date, []);
    postsByDay.get(post.date).push(post);
  }
  const viewButton = (view, glyph, label) =>
    `<button type="button" data-action="calendar-view" data-key="${view}" aria-pressed="${state.view === view}" title="${label}" class="segment ${state.view === view ? 'active' : ''}">${icon(glyph, 16)}<span>${label}</span></button>`;
  return `<section class="calendar-card" aria-label="Calendário editorial">
    <div class="calendar-top">
      <div class="calendar-heading">${title ? `<small class="calendar-kicker">${title}</small>` : ''}<h2>${monthName.format(month)} <span>${month.getFullYear()}</span></h2>
        <p>${monthPosts.length} ${monthPosts.length === 1 ? 'conteúdo' : 'conteúdos'} no mês</p></div>
      <div class="calendar-controls">
        <div class="segments" aria-label="Visualização">${viewButton('month', 'grid', 'Mês')}${viewButton('agenda', 'list', 'Agenda')}</div>
        ${button('today', 'Hoje', '', 'secondary today')}
        <div class="arrows">${iconButton('month-change', 'Mês anterior', 'chevronLeft', '', '-1')}${iconButton('month-change', 'Próximo mês', 'chevronRight', '', '1')}</div>
      </div>
    </div>
    ${state.view === 'month' ? `<div class="calendar-scroll"><div class="calendar-grid" aria-label="Dias do mês">
      ${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((day) => `<div class="weekday">${day}</div>`).join('')}
      ${monthDays(month).map((day) => {
        const date = dateKey(day);
        const posts = postsByDay.get(date) ?? [];
        const description = fullDate.format(day);
        return `<div class="day ${day.getMonth() !== month.getMonth() ? 'outside' : ''} ${date === today ? 'current-day' : ''}" data-date="${date}">
          <div class="day-top"><button type="button" class="day-number" data-action="new-post" data-key="${date}" aria-label="Novo conteúdo em ${description}" ${date === today ? 'aria-current="date"' : ''}>${day.getDate()}</button>
          <button class="day-add" type="button" tabindex="-1" aria-label="Adicionar em ${description}" data-action="new-post" data-key="${date}">${icon('plus', 14)}</button></div>
          ${(postsByDay.get(date) ?? []).map((post) => postCard(post, true, owners?.get(post.id))).join('')}
        </div>`;
      }).join('')}
    </div></div>` : `<div class="agenda">${monthPosts.length
      ? Array.from(new Set(monthPosts.map((post) => post.date))).map((date) =>
        `<div class="agenda-day"><h3>${shortDate.format(new Date(date + 'T12:00:00'))}</h3><div>${postsByDay.get(date).map((post) => postCard(post, false, owners?.get(post.id))).join('')}</div></div>`).join('')
      : `<div class="empty"><div class="empty-icon">${icon('calendar', 25)}</div><h3>Nenhum conteúdo neste mês</h3>${owners ? '' : button('new-post', 'Criar conteúdo', 'plus', 'secondary')}</div>`}</div>`}
    <footer class="calendar-foot"><div class="legend" aria-label="Status dos conteúdos">${Object.entries(STATUSES).map(([key, value]) =>
      `<span class="${key}"><i class="status-dot"></i>${value}</span>`).join('')}</div>
      ${state.view === 'month' ? `<span class="drag-hint">${icon('grip', 14)} Arraste para reagendar</span>` : ''}</footer>
  </section>`;
}

function briefing(channel, draft) {
  return `<section class="surface">
    <div class="surface-header"><div><h2>Briefing do canal</h2><p>O que guia os conteúdos de ${html(channel.name)}.</p></div></div>
    <form class="brief-form" data-form="briefing">
      <div class="brief-fields">${Object.entries(BRIEF_FIELDS).map(([field, label]) =>
        `<label>${label}<textarea name="${field}" aria-label="${label}" rows="4" placeholder="Adicionar ${label.toLowerCase()}…">${html((draft ?? channel.briefing)[field])}</textarea></label>`).join('')}</div>
      <div class="form-footer"><span>As alterações ficam neste canal.</span><button class="button primary" type="submit">Salvar briefing</button></div>
    </form>
  </section>`;
}

function credentials(channel, state) {
  const vault = state.credential;
  const introduction = '<h2>Logins do canal</h2><p>E-mail, usuário e senha de cada conta de ' + html(channel.name) + '.</p>';
  if (!vault.loaded || vault.error) return `<section class="surface"><div class="surface-header"><div>${introduction}</div></div><p class="loading">${vault.error ? html(vault.error) : 'Abrindo logins…'}</p></section>`;
  if (!channel.logins && vault.record) {
    // canal com o cofre antigo (com trava): a senha antiga abre uma última vez e os logins passam para a lista sem trava
    return `<section class="surface">
      <div class="surface-header"><div>${introduction}</div></div>
      <div class="vault-locked"><div class="empty-icon">${icon('lock', 27)}</div>
        <h3>Tirar a trava antiga</h3>
        <p>Este canal tem logins guardados com a senha mestra antiga. Digite essa senha uma última vez; depois os logins abrem direto.</p>
        <form class="vault-form" data-form="unlock-vault">
          <label>Senha mestra antiga<input required name="master" type="password" autocomplete="off"></label>
          <p class="form-error" role="alert" hidden></p>
          <button type="submit" class="button primary">Tirar a trava</button>
        </form>
      </div>
    </section>`;
  }
  const accounts = channel.logins ?? [];
  const line = (label, value) => value ? `<div><small>${label}</small> ${html(value)}</div>` : '';
  return `<section class="surface">
    <div class="surface-header"><div>${introduction}</div></div>
    <div class="vault-body">
      <div class="vault-actions">${button('new-account', 'Adicionar login', 'plus', 'primary')}${accounts.length ? button('export-txt', 'Exportar TXT', 'download', 'secondary') : ''}</div>
      ${accounts.length ? `<div class="accounts">${accounts.map((account) => {
        const shown = vault.revealed.has(account.id);
        return `<article class="account"><div class="account-icon">${icon('key')}</div><div class="account-detail">
          <h3>${html(account.service)}</h3>${line('E-mail', account.email)}${line('Usuário', account.username)}
          ${account.password ? `<div class="account-password"><small>Senha</small> ${shown ? html(account.password) : '••••••••••••'}</div>` : ''}
          ${account.notes ? `<p>${html(account.notes)}</p>` : ''}</div>
          <div class="account-actions">${account.password ? iconButton('toggle-password', shown ? 'Ocultar senha' : 'Mostrar senha', shown ? 'eyeOff' : 'eye', account.id) + iconButton('copy-password', 'Copiar senha', 'copy', account.id) : ''}${iconButton('edit-account', 'Editar login', 'edit', account.id)}</div>
        </article>`;
      }).join('')}</div>` : '<p class="empty-message">Adicione o primeiro login deste canal (YouTube, e-mail do canal…).</p>'}
    </div>
    <div class="surface-footer">${icon('info', 16)} Os logins ficam guardados só neste computador, sem trava. O TXT exportado também fica em texto aberto.</div>
  </section>`;
}

export function notesTree(channel, state) {
  const comparison = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
  const query = state.noteQuery.trim().toLocaleLowerCase('pt-BR');
  const notes = [...channel.notes, ...state.assets].filter((entry) =>
    !query || entry.path.toLocaleLowerCase('pt-BR').includes(query));
  const byName = (a, b) => comparison.compare(a.name, b.name);
  const root = { folders: new Map(), files: [], count: 0 };
  function folder(path) {
    let level = root;
    for (const prefix of ancestors(path)) {
      const name = prefix.split('/').at(-1);
      if (!level.folders.has(name)) level.folders.set(name, { name, path: prefix, folders: new Map(), files: [], count: 0 });
      level = level.folders.get(name);
    }
    return level;
  }
  if (!query) channel.folders.forEach((path) => folder(path));
  for (const entry of notes) {
    const path = entry.path.slice(0, Math.max(0, entry.path.lastIndexOf('/')));
    folder(path).files.push(entry);
  }
  function countEntries(node) {
    node.count = node.files.length + [...node.folders.values()].reduce((sum, nested) => sum + countEntries(nested), 0);
    return node.count;
  }
  countEntries(root);
  function display(node, top = false) {
    const subfolders = [...node.folders.values()];
    if (!top) subfolders.sort(byName);
    const files = [...node.files].sort((a, b) => comparison.compare(a.title ?? a.name, b.title ?? b.name));
    return subfolders.map((item) => {
      const expanded = Boolean(query) || state.openFolders.has(item.path);
      const indent = item.path.includes('/') ? '' : ' folder-top';
      return `<div class="folder${indent}">
        <button class="tree-row folder-row ${expanded ? 'expanded' : ''}" type="button" data-action="toggle-folder" data-key="${html(item.path)}" aria-expanded="${expanded}">
          ${icon(expanded ? 'chevronDown' : 'chevronRight', 14)}${icon('folder', 17)}<span>${html(item.name)}</span><small>${item.count}</small>
        </button>${item.count || query ? '' : iconButton('delete-folder', 'Apagar pasta ' + item.name, 'close', '', item.path)}
        ${expanded ? `<div class="folder-content">${display(item) || '<p class="tree-empty">Pasta vazia</p>'}</div>` : ''}
      </div>`;
    }).join('') + files.map((entry) => {
      const asset = 'bytes' in entry;
      const name = entry.title ?? entry.name;
      const title = asset ? 'Anexo' : NOTE_TYPES[entry.type];
      const glyph = asset ? (isImage(entry.path) ? 'image' : 'attach') : entry.type === 'quick' ? 'bolt' : 'doc';
      return `<button type="button" class="tree-row file-row" data-action="${asset ? 'open-asset' : 'open-note'}" data-id="${entry.id}" title="${html(title + ' · ' + entry.path)}">${icon(glyph, 16)}<span>${html(name)}</span></button>`;
    }).join('');
  }
  return display(root, true) || '<p class="tree-empty">Nenhum arquivo encontrado.</p>';
}

function notesPanel(channel, state) {
  const editing = Boolean(state.note);
  return `<aside class="notes-panel ${editing ? 'has-note' : ''} ${state.drawer === 'notes' ? 'is-open' : ''}" id="notes-panel" aria-label="Notas do canal"${state.drawer === 'notes' ? ' role="dialog" aria-modal="true"' : ''}>
    <header class="notes-header"><div class="notes-identity">${icon('note', 20)}<h2>Notas do canal</h2></div>${iconButton('new-note', 'Criar nota', 'plus')}
      ${editing ? button('note-files', 'Concluir', 'check', 'primary note-done') : ''}${iconButton('close-drawer', 'Fechar notas', 'close')}</header>
    ${editing ? `<div class="notes-split"><div class="notes-inner">
      <label class="search">${icon('search', 17)}<input type="search" id="note-search" placeholder="Buscar arquivos…" aria-label="Buscar arquivos" value="${html(state.noteQuery)}"></label>
      <div id="notes-tree" class="notes-tree">${notesTree(channel, state)}</div>
    </div>${noteWorkspace(channel, state)}</div>` : `<div class="notes-inner">
      <label class="search">${icon('search', 17)}<input type="search" id="note-search" placeholder="Buscar arquivos…" aria-label="Buscar arquivos" value="${html(state.noteQuery)}"></label>
      <div class="tree-header"><h3>Arquivos</h3>${iconButton('new-folder', 'Criar pasta', 'folderPlus')}</div>
      <div id="notes-tree" class="notes-tree">${notesTree(channel, state)}</div>
      ${button('quick-note', 'Anotação rápida', 'bolt', 'quick-action')}
    </div>
    <footer class="notes-footer">
      ${button('upload-screenshot', 'Adicionar prints', 'image', 'secondary')}
      ${button('import-vault', 'Importar vault', 'upload', 'secondary import-action')}
    </footer>`}
  </aside>`;
}

export function workspace(channels, channel, state) {
  const tabs = [
    ['overview', 'Visão geral', 'grid'], ['contents', 'Conteúdos', 'video'], ['calendar', 'Agenda', 'calendar'], ['briefing', 'Briefing', 'doc'], ['credentials', 'Logins', 'key'],
  ];
  const views = {
    overview: channelOverview, contents, calendar,
    briefing: (item) => briefing(item, state.briefDrafts.get(item.id)),
    credentials,
  };
  const current = channel ? views[state.tab](channel, state) : '';
  return `<div class="workspace ${channel ? 'has-channel' : 'has-portfolio'}">
    ${sidebar(channels, channel, state.drawer)}
    ${state.drawer ? '<div class="drawer-overlay" data-action="close-drawer" aria-hidden="true"></div>' : ''}
    <div class="workspace-body">
      <header class="topbar">
        <div class="bread">${drawerToggle('channels', 'Abrir canais', 'menu', state.drawer)}${channel ? `<button type="button" class="bread-back" data-action="portfolio">${icon('grid', 16)} Canais</button>${icon('chevronRight', 13)}<strong>${html(channel.name)}</strong>` : `<span class="bread-title">${icon('grid', 16)} Canais</span>`}</div>
        <div class="top-actions">${(channel ? channel.demo : channels.some((item) => item.demo)) ? '<span class="demo-badge"><i></i> Dados de exemplo</span>' : ''}${channel ? drawerToggle('notes', 'Abrir notas', 'panel', state.drawer) : ''}</div>
      </header>
      ${channel ? `<div class="work-grid ${state.note ? 'with-note' : ''}">
        <main class="main" id="main">
          <div class="channel-header">
            <div class="channel-identity">${monogram(channel, 'large')}<div><h1 tabindex="-1">${html(channel.name)}</h1><div class="channel-subtitle">${html(channel.platform)}${stageLabel(channel)}</div></div></div>
            <div class="channel-header-actions">${iconButton('edit-channel', 'Editar canal', 'edit', channel.id)}
            ${['overview', 'contents', 'calendar'].includes(state.tab) ? button('new-post', 'Novo conteúdo', 'plus', 'primary') : ''}</div>
          </div>
          <nav class="view-nav" aria-label="Área de trabalho">${tabs.map(([id, label, glyph]) =>
            `<button type="button" data-action="tab" data-key="${id}" ${state.tab === id ? 'aria-current="page"' : ''}>${icon(glyph, 17)}${label}</button>`).join('')}</nav>
          <div id="channel-view">${current}</div>
        </main>
        ${notesPanel(channel, state)}
      </div>` : portfolio(channels, state)}
    </div>
  </div>`;
}
