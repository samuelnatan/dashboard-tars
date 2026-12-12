// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
export const PLATFORMS = ['YouTube', 'Instagram', 'TikTok', 'Facebook', 'LinkedIn', 'Outro'];
export const CHANNEL_STAGES = {
  organizing: 'Em organização', active: 'Ativo', paused: 'Em pausa',
};
export const FORMATS = ['Vídeo', 'Short', 'Reel', 'Carrossel', 'Post', 'Live'];
export const STATUSES = {
  draft: 'Rascunho',
  production: 'Em produção',
  scheduled: 'Agendado',
  published: 'Publicado',
};
export const NOTE_TYPES = { note: 'Nota', case: 'Caso de estudo', quick: 'Anotação rápida' };
export const BRIEF_FIELDS = {
  niche: 'Nicho', audience: 'Público', voice: 'Tom de voz',
  goals: 'Metas', references: 'Referências', guidelines: 'Diretrizes',
};
export const DEFAULT_FOLDERS = ['Planejamento', 'Casos de estudo', 'Referências', 'Anotações rápidas', 'Prints'];
export const CASE_TEMPLATE = '## Conteúdo de referência\n\n## O que chamou atenção\n\n## Evidências e prints\n\n## Hipótese para testar\n\n## Resultado e próximos passos\n';

export function dateKey(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
}

export function monthDate(date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth() + offset, 1);
}

export function monthDays(month) {
  const year = month.getFullYear();
  const index = month.getMonth();
  const start = (new Date(year, index, 1).getDay() + 6) % 7;
  const length = new Date(year, index + 1, 0).getDate();
  return Array.from({ length: Math.ceil((start + length) / 7) * 7 }, (_, day) => new Date(year, index, day - start + 1));
}

export function newChannel(name, platform, color = 'violet') {
  return { id: crypto.randomUUID(), name, platform, color, stage: 'organizing', posts: [], notes: [], folders: [...DEFAULT_FOLDERS], briefing: {}, createdAt: Date.now() };
}

export function channelStage(channel) {
  return Object.hasOwn(CHANNEL_STAGES, channel.stage) ? channel.stage : 'active';
}

export function matchingChannels(channels, search, stage = '') {
  const normalize = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
  const query = normalize(search.trim());
  return channels.filter((channel) =>
    (!stage || channelStage(channel) === stage) &&
    normalize(channel.name + ' ' + channel.platform).includes(query));
}

export function notePath(folder, title) {
  return (folder ? folder + '/' : '') + title + '.md';
}

export function parentPath(path) {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
}

export function fileName(path) {
  return path.split('/').at(-1);
}

export function ancestors(path) {
  return path ? path.split('/').map((_, index, segments) => segments.slice(0, index + 1).join('/')) : [];
}

export function comparePosts(first, second) {
  return (first.date || '9999').localeCompare(second.date || '9999') || first.time.localeCompare(second.time) || first.title.localeCompare(second.title, 'pt-BR');
}

export function nameIsValid(name) {
  return Boolean(name.trim()) && !/^\.|[\\/:*?"<>|\u0000-\u001F]/u.test(name);
}

// atrasado: a data já passou e o conteúdo ainda não foi publicado
export function isLate(post, today = dateKey(new Date())) {
  return Boolean(post.date) && post.date < today && post.status !== 'published';
}
// arquivo de canais do Oráculo: { "oraculo": "canais", "canais": [{ name, platform, stage, briefing, folders, notes, posts }] }
export function importChannels(text, existing = []) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('O arquivo não é um arquivo de canais do Oráculo.'); }
  if (data?.oraculo !== 'canais' || !Array.isArray(data.canais) || !data.canais.length) throw new Error('O arquivo não é um arquivo de canais do Oráculo.');
  const taken = new Set(existing.map((item) => (item.name + '|' + item.platform).toLowerCase()));
  return data.canais.map((source, index) => {
    const name = String(source.name ?? '').trim();
    const platform = PLATFORMS.includes(source.platform) ? source.platform : 'YouTube';
    if (!name) throw new Error('O canal ' + (index + 1) + ' do arquivo está sem nome.');
    if (taken.has((name + '|' + platform).toLowerCase())) throw new Error('O canal "' + name + '" já está no Oráculo.');
    taken.add((name + '|' + platform).toLowerCase());
    const channel = newChannel(name, platform, ['violet', 'coral', 'teal'][index % 3]);
    if (Object.hasOwn(CHANNEL_STAGES, source.stage)) channel.stage = source.stage;
    channel.briefing = Object.fromEntries(Object.keys(BRIEF_FIELDS).map((key) => [key, String(source.briefing?.[key] ?? '')]));
    const notes = Array.isArray(source.notes) ? source.notes : [];
    const folders = new Set([...channel.folders, ...(Array.isArray(source.folders) ? source.folders : []).map(String)]);
    channel.notes = notes.map((note) => {
      const title = String(note.title ?? '').trim();
      const folder = String(note.folder ?? '');
      if (!nameIsValid(title) || (folder && !folder.split('/').every(nameIsValid))) throw new Error('Nota com nome inválido em "' + name + '": ' + title);
      ancestors(folder).forEach((part) => folders.add(part));
      return { id: crypto.randomUUID(), title, folder, path: notePath(folder, title), type: Object.hasOwn(NOTE_TYPES, note.type) ? note.type : 'note', markdown: String(note.markdown ?? ''), updatedAt: Date.now() };
    });
    if (new Set(channel.notes.map((note) => note.path.toLowerCase())).size !== channel.notes.length) throw new Error('Duas notas com o mesmo nome em "' + name + '".');
    channel.folders = [...folders].filter(Boolean);
    channel.posts = (Array.isArray(source.posts) ? source.posts : []).map((post) => ({
      id: crypto.randomUUID(), title: String(post.title ?? 'Sem título'), date: /^\d{4}-\d{2}-\d{2}$/.test(post.date) ? post.date : '',
      time: String(post.time ?? ''), format: FORMATS.includes(post.format) ? post.format : 'Vídeo',
      status: Object.hasOwn(STATUSES, post.status) ? post.status : 'draft', description: String(post.description ?? ''),
    }));
    return channel;
  });
}