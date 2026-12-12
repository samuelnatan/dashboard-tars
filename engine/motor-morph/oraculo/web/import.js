// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { ancestors, fileName, parentPath } from './model.js';

export const isImage = (path) => /\.(?:png|jpe?g|webp|gif|avif|bmp)$/i.test(path);

function unusedPath(path, occupied) {
  // comparação sem maiúsculas, igual à que o app usa ao criar pasta ou nota
  if (!occupied.has(path.toLowerCase())) return path;
  const name = fileName(path);
  const extension = name.lastIndexOf('.') > 0 ? name.slice(name.lastIndexOf('.')) : '';
  const base = extension ? path.slice(0, -extension.length) : path;
  let counter = 2;
  while (occupied.has((base + ' (' + counter + ')' + extension).toLowerCase())) counter += 1;
  return base + ' (' + counter + ')' + extension;
}

function assetFromFile(file, path, channelId) {
  return {
    id: crypto.randomUUID(), channelId, path, name: fileName(path),
    bytes: file.size, mime: file.type, blob: file, createdAt: Date.now(),
  };
}

export async function prepareVault(files, channel, existingAssets) {
  const entries = Array.from(files).map((file) => ({ file, parts: file.webkitRelativePath.split('/') }));
  if (!entries.length || entries.some(({ parts }) => parts.length < 2 || parts[0] !== entries[0].parts[0])) {
    throw new Error('Selecione a pasta raiz do vault do Obsidian.');
  }
  const occupied = new Set([...channel.folders, ...channel.notes.map((note) => note.path), ...existingAssets.map((asset) => asset.path)].map((path) => path.toLowerCase()));
  const root = unusedPath(entries[0].parts[0], occupied);
  const folders = new Set([root]);
  const notes = [];
  const assets = [];
  let skipped = 0;
  for (const { file, parts } of entries) {
    const inside = parts.slice(1);
    if (inside.some((part) => !part || part.startsWith('.'))) {
      skipped += 1;
      continue;
    }
    const path = [root, ...inside].join('/');
    const folder = parentPath(path);
    for (const ancestor of ancestors(folder)) folders.add(ancestor);
    if (/\.md$/i.test(file.name)) {
      notes.push({
        id: crypto.randomUUID(), folder, path, title: file.name.slice(0, -3),
        type: 'note', markdown: await file.text(), updatedAt: file.lastModified,
      });
    } else {
      assets.push(assetFromFile(file, path, channel.id));
    }
  }
  if (!notes.length && !assets.length) throw new Error('Não há notas ou anexos visíveis nessa pasta.');
  return { folders: [...folders], notes, assets, skipped };
}

export function prepareScreenshots(files, channel, existingAssets) {
  const occupied = new Set([...channel.folders, ...channel.notes.map((note) => note.path), ...existingAssets.map((asset) => asset.path)].map((path) => path.toLowerCase()));
  return Array.from(files).map((file) => {
    if (!isImage(file.name)) throw new Error('Selecione imagens PNG, JPG, WebP, GIF, AVIF ou BMP.');
    const path = unusedPath('Prints/' + file.name, occupied);
    occupied.add(path.toLowerCase());
    return assetFromFile(file, path, channel.id);
  });
}
