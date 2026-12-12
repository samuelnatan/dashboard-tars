// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { ancestors, CASE_TEMPLATE, CHANNEL_STAGES, dateKey, importChannels, monthDate, nameIsValid, newChannel, notePath, parentPath } from './model.js';
import { addChannels, deleteChannel, getRecord, loadAssets, loadChannels, openDatabase, saveRecord } from './storage.js';
import { isImage, prepareScreenshots, prepareVault } from './import.js';
import { decryptAccounts, deriveKey, toTxt } from './credentials.js';
import { accountEditor, assetPreview, briefValues, channelEditor, exportDialog, folderEditor, importDialog, postEditor } from './editors.js';
import { contentList, iconButton, notesTree, portfolioCards, workspace } from './ui.js';
import { formatSelection, noteFolders, noteSaveStatus, startNote } from './note-workspace.js';
import { html } from './markdown.js';
import { icon } from './icons.js';

const app = document.querySelector('#app');
const editor = document.querySelector('#editor');
const notice = document.querySelector('#notice');
const vaultFiles = document.querySelector('#vault-files');
const screenshots = document.querySelector('#screenshots');
const channelFile = document.querySelector('#channel-file');
const sideBreakpoint = matchMedia('(max-width: 1200px)');
const channelBreakpoint = matchMedia('(max-width: 760px)');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const tabs = new Set(['overview', 'contents', 'calendar', 'briefing', 'credentials']);
const state = {
  tab: 'overview', month: monthDate(new Date()),
  view: matchMedia('(max-width: 600px)').matches ? 'agenda' : 'month',
  assets: [], drawer: '', noteQuery: '', openFolders: new Set(['Planejamento', 'Casos de estudo']),
  briefDrafts: new Map(), credential: {}, channelQuery: '', stageFilter: '', contentFilter: '',
};

let db;
let channels = [];
let channel;
let restoreFocus;
let noticeTimeout;
let pending = false;
let selection;
let draggedPost;
let drawerClosing = false;
let noteTimer;
let noteSave;
const previewUrls = new Set();
const notePreviewUrls = new Set();

function showNotice(message, error = false) {
  clearTimeout(noticeTimeout);
  notice.textContent = message;
  notice.classList.toggle('error', error);
  notice.classList.add('visible');
  noticeTimeout = setTimeout(() => notice.classList.remove('visible'), error ? 8500 : 3800);
}

function messageFor(error) {
  return error.name === 'QuotaExceededError'
    ? 'O navegador ficou sem espaço para salvar. Libere espaço e tente novamente.'
    : error.message || 'A operação não pôde ser concluída.';
}

function actionFocus(element = document.activeElement) {
  return element?.dataset.action ? { action: element.dataset.action, id: element.dataset.id, key: element.dataset.key } : undefined;
}

function focusAction(reference) {
  if (!reference) return;
  const match = [...app.querySelectorAll('[data-action]')].find((item) =>
    item.dataset.action === reference.action && (item.dataset.id ?? '') === (reference.id ?? '') &&
    (item.dataset.key ?? '') === (reference.key ?? '') && item.getClientRects().length);
  match?.focus({ preventScroll: true });
}

function render() {
  const focus = actionFocus();
  const focusedNoteField = document.activeElement?.form?.id === 'note-workspace' ? document.activeElement : undefined;
  const treeScroll = app.querySelector('.notes-inner')?.scrollTop ?? 0;
  const calendarScroll = app.querySelector('.calendar-scroll')?.scrollLeft ?? 0;
  clearPreviewUrls(notePreviewUrls);
  app.innerHTML = workspace(channels, channel, state);
  const notesScroll = app.querySelector('.notes-inner');
  if (notesScroll) notesScroll.scrollTop = treeScroll;
  const scroll = app.querySelector('.calendar-scroll');
  if (scroll) scroll.scrollLeft = calendarScroll;
  if (state.drawer) {
    const focusArea = app.querySelector(state.drawer === 'notes' ? '#notes-panel' : '#channels-panel');
    app.querySelector('#main').inert = true;
    app.querySelector('.topbar').inert = true;
    const otherPanel = app.querySelector(state.drawer === 'notes' ? '#channels-panel' : '#notes-panel');
    if (otherPanel) otherPanel.inert = true;
    if (!editor.open) focusArea.querySelector('[data-action="close-drawer"]').focus({ preventScroll: true });
  }
  focusAction(focus);
  if (focusedNoteField?.name) {
    const field = app.querySelector('#note-workspace')?.elements.namedItem(focusedNoteField.name);
    field?.focus({ preventScroll: true });
    if (typeof focusedNoteField.selectionStart === 'number') {
      field?.setSelectionRange(focusedNoteField.selectionStart, focusedNoteField.selectionEnd);
      if (field) field.scrollTop = focusedNoteField.scrollTop;
    }
  }
  const reading = app.querySelector('#note-reading');
  if (reading) attachPreviews(reading, notePreviewUrls).catch((error) => showNotice(messageFor(error), true));
}

function renderTree() {
  const focus = actionFocus();
  const tree = app.querySelector('#notes-tree');
  if (tree) tree.innerHTML = notesTree(channel, state);
  focusAction(focus);
}

function renderPortfolioCards() {
  const cards = app.querySelector('#channel-cards');
  if (cards) cards.innerHTML = portfolioCards(channels, state);
}

function animateView(selector, distance) {
  if (reduceMotion.matches) return;
  app.querySelector(selector)?.animate([
    { opacity: .82, transform: `translateX(${distance}px)` },
    { opacity: 1, transform: 'translateX(0)' },
  ], { duration: 190, easing: 'cubic-bezier(.16, 1, .3, 1)' });
}

function updateLocation() {
  const url = new URL(location.href);
  if (channel) {
    url.searchParams.set('canal', channel.id);
    if (state.tab === 'overview') url.searchParams.delete('area');
    else url.searchParams.set('area', state.tab);
  } else {
    url.searchParams.delete('canal');
    url.searchParams.delete('area');
  }
  if (url.href !== location.href) history.replaceState(null, '', url);
}

async function showPortfolio(focusSearch = false) {
  if (!(await flushNote())) return;
  const fromChannel = Boolean(channel);
  channel = undefined;
  state.note = undefined;
  state.drawer = '';
  state.assets = [];
  resetCredential();
  updateLocation();
  render();
  if (fromChannel) animateView('#main', -10);
  if (focusSearch) app.querySelector('#channel-search')?.focus();
  else app.querySelector('h1')?.focus({ preventScroll: true });
}

function resetCredential() {
  state.credential = { loaded: false, revealed: new Set() };
}

async function readCredentials() {
  const session = state.credential;
  const channelId = channel.id;
  try { session.record = await getRecord(db, 'credentials', channelId); }
  catch (error) { session.error = messageFor(error); }
  session.loaded = true;
  if (state.credential === session && state.tab === 'credentials') render();
}

async function updateAssets(channelId) {
  const assets = await loadAssets(db, channelId);
  if (channel?.id === channelId) {
    state.assets = assets;
    renderTree();
  }
}

async function activateChannel(id, tab = 'overview', animate = true) {
  if (!(await flushNote())) return;
  const next = channels.find((item) => item.id === id);
  if (!next) return;
  channel = next;
  Object.assign(state, {
    tab: tabs.has(tab) ? tab : 'overview', assets: [], drawer: '', noteQuery: '', contentFilter: '', note: undefined,
    openFolders: new Set(['Planejamento', 'Casos de estudo']),
  });
  resetCredential();
  updateLocation();
  render();
  if (animate) {
    animateView('#main', 10);
    app.querySelector('h1').focus({ preventScroll: true });
  }
  await Promise.all([updateAssets(id), state.tab === 'credentials' ? readCredentials() : undefined]);
}

async function persistChannel(record, assets = []) {
  const saved = await saveRecord(db, 'channels', record, assets);
  const index = channels.findIndex((item) => item.id === saved.id);
  if (index < 0) channels.push(saved);
  else channels[index] = saved;
  if (channel?.id === saved.id) channel = saved;
  return saved;
}

function clearPreviewUrls(urls = previewUrls) {
  for (const url of urls) URL.revokeObjectURL(url);
  urls.clear();
}

function openEditor(title, body, wide = false) {
  if (!editor.open) restoreFocus = actionFocus();
  clearPreviewUrls();
  editor.classList.toggle('wide', wide);
  editor.innerHTML = `<div class="modal-header"><h2 id="editor-title">${html(title)}</h2>${iconButton('close-editor', 'Fechar', 'close')}</div>${body}`;
  if (!editor.open) editor.showModal();
  (editor.querySelector('[autofocus]') ?? editor.querySelector('.modal-header button'))?.focus();
}

async function attachPreviews(root = editor, urls = previewUrls) {
  const channelId = channel.id;
  await Promise.all([...root.querySelectorAll('[data-blob]')].map(async (image) => {
    const asset = await getRecord(db, 'assets', image.dataset.blob);
    if (!image.isConnected || (root === editor && !editor.open) || asset?.channelId !== channelId) return;
    const url = URL.createObjectURL(asset.blob);
    urls.add(url);
    image.src = url;
  }));
}

function goToHeading(key) {
  if (!key) return;
  const normalize = (value) => value.trim().toLocaleLowerCase('pt-BR').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  const heading = [...app.querySelectorAll('#note-reading [data-heading]')].find((item) =>
    normalize(item.dataset.heading) === normalize(key));
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'nearest' });
  }
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function defaultDate() {
  const today = new Date();
  return dateKey(monthDate(today)) === dateKey(state.month) ? dateKey(today) : dateKey(state.month);
}

async function closeDrawer() {
  const old = state.drawer;
  if (!old || drawerClosing) return;
  drawerClosing = true;
  if (old === 'notes' && !(await flushNote())) {
    drawerClosing = false;
    return;
  }
  const panel = app.querySelector(old === 'notes' ? '#notes-panel' : '#channels-panel');
  const overlay = app.querySelector('.drawer-overlay');
  if (!reduceMotion.matches && panel?.getClientRects().length) {
    const horizontalExit = old === 'notes' ? '100%' : '-100%';
    const exit = { duration: 145, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' };
    const slide = panel.animate([{ transform: getComputedStyle(panel).transform }, { transform: `translateX(${horizontalExit})` }], exit);
    const fade = overlay?.animate([{ opacity: getComputedStyle(overlay).opacity }, { opacity: 0 }], exit);
    await Promise.allSettled([slide.finished, fade?.finished]);
  }
  drawerClosing = false;
  if (state.drawer !== old) return;
  state.drawer = '';
  render();
  focusAction({ action: old === 'notes' ? 'show-notes' : 'show-channels' });
}

function openFilePicker(input) {
  selection = { input, channelId: channel.id };
  input.value = '';
  if (editor.open) editor.close();
  input.click();
}

function refreshNoteStatus() {
  const note = state.note;
  const status = app.querySelector('#note-save-status');
  if (!note || !status) return;
  const text = noteSaveStatus(note);
  if (status.textContent !== text) status.textContent = text;
  status.classList.toggle('error', Boolean(note.error));
}

function scheduleNoteSave() {
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => {
    if (pending) scheduleNoteSave();
    else saveOpenNote(false, true);
  }, 650);
}

function noteChanged() {
  state.note.version += 1;
  state.note.error = '';
  refreshNoteStatus();
  scheduleNoteSave();
}

async function saveOpenNote(explicit = false, automatic = false) {
  while (noteSave) await noteSave;
  const draft = state.note;
  if (!draft || (draft.version === draft.savedVersion && (draft.id || !explicit))) return true;
  if (automatic && pending) { scheduleNoteSave(); return true; }
  clearTimeout(noteTimer);
  const version = draft.version;
  const current = channel;
  const original = current.notes.find((note) => note.id === draft.id);
  const title = draft.title.trim();
  const folder = draft.folder;
  const path = title === original?.title && folder === original.folder ? original.path : notePath(folder, title);
  const note = {
    id: draft.id || crypto.randomUUID(), title, folder, path,
    type: draft.type, markdown: draft.markdown, updatedAt: Date.now(),
  };
  draft.error = '';
  draft.saving = true;
  refreshNoteStatus();
  const save = (async () => {
    try {
      // título importado com ":" etc. continua salvando o texto; só um título novo precisa ser válido
      if (title !== original?.title && !nameIsValid(title)) throw new Error('Informe um título válido para salvar a nota.');
      uniquePath(path, draft.id);
      await persistChannel({ ...current, notes: replaceItem(current.notes, note) });
      Object.assign(draft, { id: note.id, path, savedVersion: version });
      for (const part of ancestors(folder)) state.openFolders.add(part);
      return true;
    } catch (error) {
      draft.error = messageFor(error);
      return false;
    } finally {
      draft.saving = false;
      if (state.note === draft) refreshNoteStatus();
    }
  })();
  noteSave = save;
  try { return await save; }
  finally { if (noteSave === save) noteSave = undefined; }
}

async function flushNote() {
  const draft = state.note;
  while (draft && state.note === draft && draft.version !== draft.savedVersion) {
    if (!(await saveOpenNote())) {
      // sem isso, trocar de canal ou de nota não fazia nada e não dizia por quê
      showNotice(draft.error, true);
      return window.confirm('A nota não foi salva: ' + draft.error + '\n\nQuer descartar as alterações e continuar?');
    }
  }
  return true;
}

async function openNote(id, type = 'note', read = false, heading = '') {
  if (!(await flushNote()) || !channel) return;
  const original = channel.notes.find((note) => note.id === id);
  if (id && !original) return;
  const draft = startNote(channel, original, type);
  if (read || heading) draft.mode = 'read';
  const opening = !state.note;
  state.note = draft;
  render();
  // a barra de notas se estica da direita para a esquerda, por cima do meio (escolha de design)
  const panel = app.querySelector('#notes-panel');
  if (opening && !reduceMotion.matches && getComputedStyle(panel).position === 'fixed' && !state.drawer) {
    panel.animate([{ clipPath: `inset(0 0 0 ${panel.offsetWidth - 320}px)` }, { clipPath: 'inset(0)' }], { duration: 240, easing: 'cubic-bezier(.16, 1, .3, 1)' });
  } else animateView('.note-workspace', 8);
  if (heading) goToHeading(heading);
  const entry = app.querySelector(read || heading ? '#note-reading' : id ? '#note-source' : '#note-title');
  if (!app.querySelector('#note-reading [data-heading]:focus')) entry?.focus({ preventScroll: true });
  if (!id) entry?.select?.();
}

function toggleNoteMode(mode) {
  if (state.note.mode === mode) return;
  const source = app.querySelector('#note-source');
  if (source) state.note.selection = [source.selectionStart, source.selectionEnd, source.scrollTop];
  state.note.mode = mode;
  render();
  if (mode === 'edit') {
    const field = app.querySelector('#note-source');
    const selection = state.note.selection;
    if (selection) {
      field.setSelectionRange(selection[0], selection[1]);
      field.scrollTop = selection[2];
    }
    field.focus({ preventScroll: true });
  }
}

function applyNoteFormat(command) {
  const field = app.querySelector('#note-source');
  if (!field) return;
  const format = formatSelection(command, field.value, field.selectionStart, field.selectionEnd);
  field.setRangeText(format.replacement, format.from, format.to);
  field.focus();
  field.setSelectionRange(format.selectionStart, format.selectionEnd);
  state.note.markdown = field.value;
  noteChanged();
}

const actionHandlers = {
  'show-channels': () => { state.drawer = 'channels'; render(); },
  'show-notes': () => { state.drawer = 'notes'; render(); },
  'close-drawer': closeDrawer,
  portfolio: () => showPortfolio(),
  'select-channel': ({ id, key }) => activateChannel(id, key || 'overview'),
  'new-channel': () => openEditor('Novo canal', channelEditor()),
  'import-channels': () => { channelFile.value = ''; channelFile.click(); },
  'edit-channel': ({ id }) => {
    const target = channels.find((item) => item.id === id);
    if (target) openEditor('Editar canal', channelEditor(target));
  },
  'close-editor': () => editor.close(),
  'new-post': ({ key }) => openEditor('Novo conteúdo', postEditor(undefined, key || (state.tab === 'calendar' ? defaultDate() : ''), channel ? undefined : channels)),
  'edit-post': ({ id, key }) => {
    const owner = channel ?? channels.find((item) => item.id === key);
    const post = owner?.posts.find((item) => item.id === id);
    if (post) openEditor('Editar conteúdo', postEditor(post, undefined, channel ? undefined : channels, owner.id));
  },
  'delete-post': async ({ id, key }) => {
    const owner = channel ?? channels.find((item) => item.id === key);
    const post = owner?.posts.find((item) => item.id === id);
    if (!post || !window.confirm('Apagar o conteúdo "' + post.title + '"? Isso não pode ser desfeito.')) return;
    await persistChannel({ ...owner, posts: owner.posts.filter((item) => item.id !== id) });
    editor.close();
    render();
    showNotice('Conteúdo apagado.');
  },
  'delete-note': async () => {
    const draft = state.note;
    if (!draft?.id || !window.confirm('Apagar a nota "' + draft.title + '"? Isso não pode ser desfeito.')) return;
    while (noteSave) await noteSave;
    clearTimeout(noteTimer);
    await persistChannel({ ...channel, notes: channel.notes.filter((item) => item.id !== draft.id) });
    state.note = undefined;
    render();
    showNotice('Nota apagada.');
  },
  'delete-folder': async ({ key }) => {
    const inside = (path) => path === key || path.startsWith(key + '/');
    if ([...channel.notes, ...state.assets].some((entry) => inside(parentPath(entry.path)))) throw new Error('A pasta tem arquivos. Apague ou mova os arquivos antes.');
    if (!window.confirm('Apagar a pasta "' + key + '"?')) return;
    await persistChannel({ ...channel, folders: channel.folders.filter((path) => !inside(path)) });
    renderTree();
    showNotice('Pasta apagada.');
  },
  'delete-channel': async ({ id }) => {
    const target = channels.find((item) => item.id === id);
    if (!target || !window.confirm('Apagar o canal "' + target.name + '" com todos os conteúdos, notas, prints e logins dele? Isso não pode ser desfeito.')) return;
    await deleteChannel(db, id);
    channels.splice(channels.indexOf(target), 1);
    editor.close();
    if (channel?.id === id) await showPortfolio();
    else render();
    showNotice('Canal apagado.');
  },
  'calendar-view': ({ key }) => { state.view = key; render(); },
  'month-change': ({ key }) => { state.month = monthDate(state.month, Number(key)); render(); },
  today: () => { state.month = monthDate(new Date()); render(); },
  tab: ({ key }) => {
    if (!tabs.has(key) || state.tab === key) return;
    state.tab = key;
    resetCredential();
    updateLocation();
    render();
    animateView('#channel-view', 5);
    if (key === 'credentials') return readCredentials();
  },
  'toggle-folder': ({ key }) => {
    if (state.noteQuery.trim()) {
      state.noteQuery = '';
      app.querySelector('#note-search').value = '';
      state.openFolders.delete(key);
    } else if (state.openFolders.has(key)) state.openFolders.delete(key);
    else state.openFolders.add(key);
    renderTree();
  },
  'new-folder': () => openEditor('Nova pasta', folderEditor(channel)),
  'new-note': () => openNote(''),
  'quick-note': () => openNote('', 'quick'),
  'open-note': ({ id, key }, target) => openNote(id, 'note', Boolean(target.closest('#note-reading')), key),
  'note-files': async () => {
    const draft = state.note;
    if (!draft) return;
    if (!(await flushNote())) return;
    if (state.note !== draft) return;
    clearTimeout(noteTimer);
    state.note = undefined;
    render();
    focusAction({ action: 'open-note', id: draft.id });
    if (!app.querySelector('.notes-inner button:focus')) app.querySelector('#note-search')?.focus();
  },
  'note-anchor': ({ key }) => goToHeading(key),
  'note-mode': ({ key }) => toggleNoteMode(key),
  'note-format': ({ key }) => applyNoteFormat(key),
  'download-note': () => {
    const note = state.note;
    const title = note.title.trim();
    download(new Blob([note.markdown], { type: 'text/markdown;charset=utf-8' }), (nameIsValid(title) ? title : 'Nota') + '.md');
  },
  'open-asset': async ({ id }) => {
    const asset = state.assets.find((item) => item.id === id);
    if (!asset) return;
    const image = isImage(asset.path);
    openEditor(asset.name, assetPreview(asset, image), image);
    await attachPreviews();
  },
  'download-asset': async ({ id }) => {
    const asset = await getRecord(db, 'assets', id);
    if (asset?.channelId === channel.id) download(asset.blob, asset.name);
  },
  'upload-screenshot': () => openFilePicker(screenshots),
  'import-vault': () => openEditor('Importar vault do Obsidian', importDialog()),
  'pick-vault': () => openFilePicker(vaultFiles),
  'new-account': () => openEditor('Adicionar login', accountEditor()),
  'edit-account': ({ id }) => {
    const account = channel.logins?.find((item) => item.id === id);
    if (account) openEditor('Editar login', accountEditor(account));
  },
  'copy-password': async ({ id }) => {
    const account = channel.logins?.find((item) => item.id === id);
    if (!account) return;
    try { await navigator.clipboard.writeText(account.password); }
    catch { throw new Error('Não deu para copiar. Clique na janela do Oráculo e tente de novo.'); }
    showNotice('Senha copiada.');
  },
  'delete-account': async ({ id }) => {
    const account = channel.logins?.find((item) => item.id === id);
    if (!account || !window.confirm('Apagar o login de ' + account.service + '? Isso não pode ser desfeito.')) return;
    await persistChannel({ ...channel, logins: channel.logins.filter((item) => item.id !== id) });
    editor.close();
    render();
    showNotice('Login apagado.');
  },
  'toggle-password': ({ id }) => {
    const revealed = state.credential.revealed;
    if (revealed.has(id)) revealed.delete(id);
    else revealed.add(id);
    render();
  },
  'toggle-editor-password': (_, button) => {
    const input = editor.querySelector('[name="password"]');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.innerHTML = icon(show ? 'eyeOff' : 'eye');
    button.setAttribute('aria-label', show ? 'Ocultar senha' : 'Revelar senha');
  },

  'export-txt': () => openEditor('Exportar logins', exportDialog()),
  'confirm-txt': () => {
    const blob = new Blob([toTxt(channel.logins ?? [])], { type: 'text/plain;charset=utf-8' });
    download(blob, 'logins-' + channel.name.replace(/[^\p{L}\p{N}-]+/gu, '-').toLowerCase() + '.txt');
    editor.close();
  },
};

function requireText(data, field, error) {
  const value = data.get(field).trim();
  if (!value) throw new Error(error);
  return value;
}

function replaceItem(items, item) {
  return items.some((existing) => existing.id === item.id)
    ? items.map((existing) => existing.id === item.id ? item : existing)
    : [...items, item];
}

function uniquePath(path, id) {
  const matches = (other) => other.normalize().toLowerCase() === path.normalize().toLowerCase();
  if (channel.folders.some(matches) || state.assets.some((asset) => matches(asset.path)) ||
      channel.notes.some((note) => note.id !== id && matches(note.path))) {
    throw new Error('Já existe um arquivo ou pasta com esse nome nesse local.');
  }
}

// logins sem trava: o cofre antigo abre uma última vez e vira a lista do canal
async function removeOldLock(data) {
  const record = state.credential.record;
  const key = await deriveKey(data.get('master'), record.salt);
  const logins = await decryptAccounts(key, record);
  await persistChannel({ ...channel, logins });
  render();
  showNotice('Trava tirada. Os logins agora abrem direto.');
}

const formHandlers = {
  channel: async (data, id) => {
    const name = requireText(data, 'name', 'Informe o nome do canal.');
    const platform = data.get('platform');
    const stage = data.get('stage');
    if (!Object.hasOwn(CHANNEL_STAGES, stage)) throw new Error('Escolha um status para o canal.');
    if (channels.some((item) => item.id !== id && item.name.toLowerCase() === name.toLowerCase() && item.platform === platform)) {
      throw new Error('Já existe um canal com esse nome nessa plataforma.');
    }
    const previous = channels.find((item) => item.id === id);
    if (id && !previous) throw new Error('O canal não foi encontrado.');
    const saved = await persistChannel({ ...(previous ?? newChannel(name, platform)), name, platform, stage });
    editor.close();
    if (previous) render();
    else await activateChannel(saved.id);
    showNotice(previous ? 'Canal atualizado.' : 'Canal criado.');
  },
  post: async (data, id) => {
    const date = data.get('date');
    if (!date && data.get('status') === 'scheduled') throw new Error('Informe a data prevista para agendar este conteúdo.');
    const post = {
      id: id || crypto.randomUUID(), title: requireText(data, 'title', 'Informe o título do conteúdo.'),
      date, time: date ? data.get('time') : '', format: data.get('format'), status: data.get('status'),
      description: data.get('description'),
    };
    const owner = channel ?? channels.find((item) => item.id === data.get('channel'));
    if (!owner) throw new Error('Escolha o canal deste conteúdo.');
    await persistChannel({ ...owner, posts: replaceItem(owner.posts, post) });
    if (date) state.month = monthDate(new Date(date + 'T12:00:00'));
    editor.close();
    render();
    showNotice(id ? 'Conteúdo atualizado.' : 'Conteúdo criado.');
  },
  folder: async (data) => {
    const name = requireText(data, 'name', 'Informe o nome da pasta.');
    if (!nameIsValid(name)) throw new Error('Use um nome de pasta válido, sem barras ou caracteres reservados.');
    const parent = data.get('folder');
    const path = parent ? parent + '/' + name : name;
    uniquePath(path);
    await persistChannel({ ...channel, folders: [...channel.folders, path] });
    for (const folder of ancestors(path)) state.openFolders.add(folder);
    editor.close();
    renderTree();
    showNotice('Pasta criada.');
  },
  note: () => saveOpenNote(true),
  briefing: async (data) => {
    await persistChannel({ ...channel, briefing: briefValues(data) });
    state.briefDrafts.delete(channel.id);
    showNotice('Briefing salvo.');
  },
  'unlock-vault': (data) => removeOldLock(data),
  account: async (data, id) => {
    const account = {
      id: id || crypto.randomUUID(),
      service: requireText(data, 'service', 'Informe o serviço.'),
      email: data.get('email').trim(),
      username: data.get('username').trim(),
      password: data.get('password'),
      notes: data.get('notes'),
    };
    await persistChannel({ ...channel, logins: replaceItem(channel.logins ?? [], account) });
    state.credential.revealed.delete(account.id);
    editor.close();
    render();
    showNotice('Login salvo.');
  },
};

document.addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]');
  if (!target || pending) return;
  try { await actionHandlers[target.dataset.action]?.(target.dataset, target); }
  catch (error) { showNotice(messageFor(error), true); }
});

document.addEventListener('submit', async (event) => {
  const form = event.target;
  event.preventDefault();
  if (pending || !form.dataset.form) return;
  pending = true;
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  const inlineError = form.querySelector('.form-error');
  if (inlineError) inlineError.hidden = true;
  try {
    await noteSave;
    await formHandlers[form.dataset.form](new FormData(form), form.dataset.id);
  } catch (error) {
    if (inlineError) {
      inlineError.textContent = messageFor(error);
      inlineError.hidden = false;
    } else showNotice(messageFor(error), true);
  } finally {
    if (submit) submit.disabled = false;
    pending = false;
  }
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'channel-search') {
    state.channelQuery = event.target.value;
    renderPortfolioCards();
  }
  if (event.target.id === 'note-search') {
    state.noteQuery = event.target.value;
    renderTree();
  }
  const form = event.target.form;
  if (form?.dataset.form === 'briefing') state.briefDrafts.set(channel.id, briefValues(new FormData(form)));
  if (form?.dataset.form === 'note' && ['title', 'markdown', 'type', 'folder'].includes(event.target.name)) {
    const { name, value } = event.target;
    const note = state.note;
    note[name] = value;
    if (name === 'type' && note.isNew) {
      note.folder = channel.folders.includes(noteFolders[value]) ? noteFolders[value] : '';
      form.elements.folder.value = note.folder;
      if (value === 'case' && !note.markdown.trim()) {
        note.markdown = CASE_TEMPLATE;
        form.elements.markdown.value = note.markdown;
      }
    }
    if (name === 'type' || name === 'folder') {
      const location = form.querySelector('.note-location');
      location.title = note.folder || 'Raiz do canal';
      location.querySelector('span').textContent = location.title;
    }
    noteChanged();
  }
});

app.addEventListener('change', (event) => {
  if (event.target.id === 'stage-filter') {
    state.stageFilter = event.target.value;
    renderPortfolioCards();
  }
  if (event.target.id === 'content-filter') {
    state.contentFilter = event.target.value;
    app.querySelector('#content-list').innerHTML = contentList(channel, state.contentFilter);
  }
});

app.addEventListener('toggle', (event) => {
  if (state.note && event.target.matches('.note-properties')) state.note.propertiesOpen = event.target.open;
}, true);

window.addEventListener('beforeunload', (event) => {
  if (state.note && state.note.version !== state.note.savedVersion) {
    event.preventDefault();
    event.returnValue = true;
  }
});

editor.addEventListener('close', () => {
  if (editor.open) return;
  clearPreviewUrls();
  editor.replaceChildren();
  focusAction(restoreFocus);
  restoreFocus = undefined;
});

editor.addEventListener('cancel', (event) => {
  if (pending) event.preventDefault();
});

document.addEventListener('keydown', (event) => {
  const command = event.ctrlKey || event.metaKey;
  if (command && event.key.toLowerCase() === 's' && app.querySelector('#note-workspace')?.getClientRects().length && !editor.open) {
    event.preventDefault();
    if (!pending) app.querySelector('#note-workspace').requestSubmit();
  }
  if (command && event.key.toLowerCase() === 'b' && event.target.id === 'note-source') {
    event.preventDefault();
    applyNoteFormat('bold');
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !editor.open && !pending) {
    event.preventDefault();
    if (channel || state.drawer) showPortfolio(true);
    else app.querySelector('#channel-search')?.focus();
  }
  if (event.key === 'Escape' && state.drawer && !editor.open && !event.defaultPrevented && !pending) closeDrawer();
  if (event.key === 'Tab' && state.drawer && !editor.open) {
    const panel = app.querySelector('#' + state.drawer + '-panel');
    const controls = [...panel.querySelectorAll('button, input, select, textarea, a[href]')]
      .filter((control) => !control.disabled && control.tabIndex >= 0 && control.getClientRects().length);
    const boundary = event.shiftKey ? controls[0] : controls.at(-1);
    if (document.activeElement === boundary) {
      event.preventDefault();
      (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
    }
  }
});

for (const input of [vaultFiles, screenshots]) {
  input.addEventListener('change', async () => {
    const context = selection;
    selection = undefined;
    if (!input.files.length || context?.input !== input || context.channelId !== channel?.id || pending) return;
    const files = Array.from(input.files);
    input.value = '';
    pending = true;
    try {
      await noteSave;
      const vault = input === vaultFiles;
      showNotice(vault ? 'Importando arquivos do vault…' : 'Salvando prints…');
      const batch = vault
        ? await prepareVault(files, channel, state.assets)
        : { folders: ['Prints'], notes: [], assets: prepareScreenshots(files, channel, state.assets), skipped: 0 };
      await persistChannel({
        ...channel,
        folders: [...new Set([...channel.folders, ...batch.folders])],
        notes: [...channel.notes, ...batch.notes],
      }, batch.assets);
      state.openFolders.add(batch.folders[0]);
      await updateAssets(context.channelId);
      const feedback = vault ? `${batch.notes.length} nota(s) e ${batch.assets.length} anexo(s) importados.` : `${batch.assets.length} print(s) adicionado(s).`;
      showNotice(feedback + (batch.skipped ? ` ${batch.skipped} arquivo(s) oculto(s) ignorado(s).` : ''));
    } catch (error) { showNotice(messageFor(error), true); }
    finally { pending = false; }
  });
}

channelFile.addEventListener('change', async () => {
  const [file] = channelFile.files;
  if (!file || pending) return;
  pending = true;
  try {
    const added = await addChannels(db, importChannels(await file.text(), channels));
    channels.push(...added);
    render();
    showNotice(added.length + (added.length === 1 ? ' canal importado.' : ' canais importados.'));
  } catch (error) { showNotice(messageFor(error), true); }
  finally { pending = false; }
});

app.addEventListener('dragstart', (event) => {
  const post = event.target.closest('.post');
  if (!post || state.view !== 'month' || pending) return;
  draggedPost = { id: post.dataset.id, channelId: channel?.id ?? post.dataset.key };
  event.dataTransfer.setData('text/plain', post.dataset.id);
  event.dataTransfer.effectAllowed = 'move';
  post.classList.add('dragging');
});

app.addEventListener('dragover', (event) => {
  const cell = event.target.closest('.day');
  if (!cell || !draggedPost || pending) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  app.querySelector('.drop-target')?.classList.remove('drop-target');
  cell.classList.add('drop-target');
});

app.addEventListener('dragleave', (event) => {
  const cell = event.target.closest('.day');
  if (cell && !cell.contains(event.relatedTarget)) cell.classList.remove('drop-target');
});

function endDrag() {
  app.querySelector('.dragging')?.classList.remove('dragging');
  app.querySelector('.drop-target')?.classList.remove('drop-target');
  draggedPost = undefined;
}

app.addEventListener('dragend', endDrag);
app.addEventListener('drop', async (event) => {
  const cell = event.target.closest('.day');
  if (!cell || !draggedPost || (channel && draggedPost.channelId !== channel.id) || pending) return;
  event.preventDefault();
  const owner = channels.find((item) => item.id === draggedPost.channelId);
  const post = owner?.posts.find((item) => item.id === draggedPost.id);
  endDrag();
  if (!post || post.date === cell.dataset.date) return;
  pending = true;
  try {
    await noteSave;
    await persistChannel({ ...owner, posts: replaceItem(owner.posts, { ...post, date: cell.dataset.date }) });
    render();
    showNotice('Conteúdo reagendado.');
  } catch (error) { showNotice(messageFor(error), true); }
  finally { pending = false; }
});

sideBreakpoint.addEventListener('change', () => {
  if (!sideBreakpoint.matches && state.drawer === 'notes') closeDrawer();
});
channelBreakpoint.addEventListener('change', () => {
  if (!channelBreakpoint.matches && state.drawer === 'channels') closeDrawer();
});

try {
  db = await openDatabase();
  channels = await loadChannels(db);
  const query = new URLSearchParams(location.search);
  const requested = channels.find((item) => item.id === query.get('canal'));
  if (requested) await activateChannel(requested.id, query.get('area'), false);
  else {
    updateLocation();
    render();
  }
} catch (error) {
  app.innerHTML = `<p class="loading" role="alert">Não foi possível abrir o espaço local. ${html(messageFor(error))}</p>`;
}
