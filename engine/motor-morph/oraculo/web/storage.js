// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
const stores = ['channels', 'assets', 'credentials'];

export function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('motor_morph-estudio', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('channels', { keyPath: 'id' });
      db.createObjectStore('assets', { keyPath: 'id' }).createIndex('channel', 'channelId');
      db.createObjectStore('credentials', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Feche as outras abas do Oráculo para abrir os dados locais.'));
  });
}

function transaction(db, names, mode, work) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, mode);
    let result;
    let failure;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('A operação foi interrompida.'));
    const finish = (value) => { result = value; };
    const abort = (error) => { failure = error; tx.abort(); };
    work(tx, finish, abort);
  });
}

export function loadChannels(db) {
  return transaction(db, ['channels'], 'readonly', (tx, finish) => {
    const request = tx.objectStore('channels').getAll();
    request.onsuccess = () => {
      const channels = request.result;
      finish(channels.sort((a, b) => a.createdAt - b.createdAt || Number(b.notes.length > 0) - Number(a.notes.length > 0) || a.name.localeCompare(b.name, 'pt-BR')));
    };
  });
}

export function getRecord(db, name, id) {
  return transaction(db, [name], 'readonly', (tx, finish) => {
    const request = tx.objectStore(name).get(id);
    request.onsuccess = () => finish(request.result);
  });
}

export function loadAssets(db, channelId) {
  return transaction(db, ['assets'], 'readonly', (tx, finish) => {
    const request = tx.objectStore('assets').index('channel').getAll(channelId);
    request.onsuccess = () => {
      finish(request.result.map(({ blob, ...asset }) => asset));
    };
  });
}

export function saveRecord(db, name, record, assets = []) {
  if (!stores.includes(name)) throw new Error('Área de dados inválida.');
  const names = assets.length ? [name, 'assets'] : [name];
  return transaction(db, names, 'readwrite', (tx, finish, abort) => {
    const store = tx.objectStore(name);
    const request = store.get(record.id);
    request.onsuccess = () => {
      const current = request.result;
      if (current?.revision !== record.revision || (name === 'channels' && !current && record.revision !== undefined)) {
        abort(new Error('Outra aba alterou esses dados. Recarregue a página antes de repetir a ação.'));
        return;
      }
      const next = { ...record, revision: (record.revision ?? 0) + 1 };
      store.put(next);
      if (assets.length) assets.forEach((asset) => tx.objectStore('assets').add(asset));
      finish(next);
    };
  });
}

// apaga o canal com os anexos e o cofre antigo dele, tudo na mesma transação
export function deleteChannel(db, id) {
  return transaction(db, ['channels', 'assets', 'credentials'], 'readwrite', (tx) => {
    tx.objectStore('channels').delete(id);
    tx.objectStore('credentials').delete(id);
    const assets = tx.objectStore('assets');
    const request = assets.index('channel').getAllKeys(id);
    request.onsuccess = () => request.result.forEach((key) => assets.delete(key));
  });
}

// soma canais de um arquivo; recusa quem já existe com o mesmo id para nunca sobrescrever
export function addChannels(db, list) {
  return transaction(db, ['channels'], 'readwrite', (tx, finish, abort) => {
    const store = tx.objectStore('channels');
    list.forEach((channel) => { store.add({ ...channel, revision: 1 }).onerror = (event) => { event.preventDefault(); abort(new Error('O canal "' + channel.name + '" já está no Oráculo.')); }; });
    finish(list.map((channel) => ({ ...channel, revision: 1 })));
  });
}