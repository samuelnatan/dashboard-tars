// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { icon } from './icons.js';
import { html } from './markdown.js';
import { BRIEF_FIELDS, CHANNEL_STAGES, channelStage, FORMATS, PLATFORMS, STATUSES } from './model.js';
import { button } from './ui.js';

const options = (pairs, current) => pairs.map(([value, label]) =>
  `<option value="${html(value)}" ${current === value ? 'selected' : ''}>${html(label)}</option>`).join('');
const values = (labels) => labels.map((label) => [label, label]);

function folders(channel, current) {
  return options([['', 'Raiz do canal'], ...values(channel.folders)], current);
}

function field(label, name, value = '', attributes = '') {
  return `<label>${label}<input name="${name}" value="${html(value)}" ${attributes}></label>`;
}

function form(name, fields, id = '', submit = 'Salvar') {
  return `<form data-form="${name}" data-id="${html(id)}" class="modal-form">
    <div class="modal-body">${fields}<p class="form-error" role="alert" hidden></p></div>
    <div class="modal-footer">${button('close-editor', 'Cancelar', '', 'secondary')}<button type="submit" class="button primary">${submit}</button></div>
  </form>`;
}

export function channelEditor(channel) {
  return form('channel', field('Nome do canal', 'name', channel?.name, 'required autofocus maxlength="65" placeholder="Ex. Diário Visual"') +
    `<div class="form-grid"><label>Plataforma<select name="platform" aria-label="Plataforma">${options(values(PLATFORMS), channel?.platform ?? 'YouTube')}</select></label>
    <label>Status do canal<select name="stage" aria-label="Status do canal">${options(Object.entries(CHANNEL_STAGES), channel ? channelStage(channel) : 'organizing')}</select></label></div>` +
    (channel ? button('delete-channel', 'Apagar canal', 'close', 'secondary danger-action', channel.id) : ''),
  channel?.id, channel ? 'Salvar canal' : 'Criar canal');
}

// channels: só na página inicial, para escolher em qual canal entra o conteúdo novo
export function postEditor(post = {}, date, channels, ownerId = '') {
  const pick = !channels ? '' : post.id ? `<input type="hidden" name="channel" value="${html(ownerId)}">`
    : `<label>Canal<select name="channel" aria-label="Canal" required>${options(channels.map((item) => [item.id, item.name]), ownerId)}</select></label>`;
  const fields = pick + field('Título do conteúdo', 'title', post.title, 'required autofocus maxlength="160"') +
    `<div class="form-grid"><label>Data prevista<input type="date" name="date" value="${html(post.date ?? date)}"></label>
    <label>Horário<input type="time" name="time" value="${html(post.time)}"></label>
    <label>Formato<select name="format" aria-label="Formato">${options(values(FORMATS), post.format)}</select></label>
    <label>Status<select name="status" aria-label="Status">${options(Object.entries(STATUSES), post.status)}</select></label></div>
    <label>Descrição<textarea name="description" aria-label="Descrição" rows="4" placeholder="Ideia, roteiro ou link de referência">${html(post.description)}</textarea></label>` +
    (post.id ? button('delete-post', 'Apagar conteúdo', 'close', 'secondary danger-action', post.id, ownerId) : '');
  return form('post', fields, post.id);
}

export function folderEditor(channel, current) {
  return form('folder', field('Nome da pasta', 'name', '', 'required autofocus maxlength="96"') +
    `<label>Dentro de<select name="folder" aria-label="Dentro de">${folders(channel, current)}</select></label>`, '', 'Criar pasta');
}

export function assetPreview(asset, image) {
  const size = asset.bytes < 1024 * 1024 ? Math.max(1, Math.round(asset.bytes / 1024)) + ' KB' : (asset.bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return `<div class="modal-body">
    <div class="note-path">${icon('folder', 16)}<span>${html(asset.path)}</span><span>·</span><span>${size}</span></div>
    ${image ? `<img class="asset-preview" data-blob="${asset.id}" alt="${html(asset.name)}">` : '<p>O arquivo está disponível para download.</p>'}
  </div><div class="modal-footer">${button('download-asset', 'Baixar anexo', 'download', 'primary', asset.id)}</div>`;
}

export function accountEditor(account = {}) {
  const fields = field('Serviço', 'service', account.service, 'required autofocus maxlength="80" placeholder="Ex. YouTube Studio"') +
    field('E-mail', 'email', account.email, 'type="email" maxlength="240" autocomplete="off" placeholder="Ex. canal@gmail.com"') +
    field('Usuário', 'username', account.username, 'maxlength="240" autocomplete="off" placeholder="Ex. @nomedocanal"') +
    `<div class="labeled-control"><label for="account-password">Senha</label><span class="password-field"><input id="account-password" name="password" type="password" value="${html(account.password)}" autocomplete="off">
    <button class="icon-button" type="button" data-action="toggle-editor-password" aria-label="Mostrar senha">${icon('eye')}</button></span></div>
    <label>Observações<textarea name="notes" aria-label="Observações" rows="3">${html(account.notes)}</textarea></label>` +
    (account.id ? button('delete-account', 'Apagar login', 'close', 'secondary danger-action', account.id) : '');
  return form('account', fields, account.id);
}

export function importDialog() {
  return `<div class="modal-body prose">
    <p>Selecione a pasta raiz do seu vault do Obsidian. O Oráculo cria uma cópia das notas Markdown e dos anexos no canal atual e mantém a estrutura de pastas.</p>
    <p>As pastas ocultas, como .obsidian e .git, ficam de fora. Os arquivos importados ficam no navegador e podem conter dados sensíveis. Use a aba Logins para guardar senhas.</p>
  </div><div class="modal-footer">${button('close-editor', 'Cancelar', '', 'secondary')}${button('pick-vault', 'Selecionar pasta', 'folder', 'primary')}</div>`;
}

export function exportDialog() {
  return `<div class="modal-body prose"><p>O TXT inclui as senhas em texto aberto. Guarde o arquivo em um local seguro e apague-o quando terminar de usar.</p></div>
  <div class="modal-footer">${button('close-editor', 'Cancelar', '', 'secondary')}${button('confirm-txt', 'Baixar TXT', 'download', 'primary')}</div>`;
}

export function briefValues(data) {
  return Object.fromEntries(Object.keys(BRIEF_FIELDS).map((field) => [field, data.get(field)]));
}
