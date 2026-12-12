// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
const text = new TextEncoder();
const decode = new TextDecoder();
const FIELDS = { service: 'Serviço', email: 'E-mail', username: 'Usuário', password: 'Senha', notes: 'Observações' };
// lê pelo nome da linha; "Login" é o nome antigo do e-mail (cofre com trava, até 24/11)
const LABELS = { ID: 'id', Login: 'email', ...Object.fromEntries(Object.entries(FIELDS).map(([key, label]) => [label, key])) };

export function toTxt(accounts) {
  return ['Oráculo — Logins', ...accounts.map((account) => [
    '[Conta]',
    'ID: ' + JSON.stringify(account.id),
    ...Object.entries(FIELDS).map(([key, label]) => label + ': ' + JSON.stringify(account[key] ?? '')),
  ].join('\n'))].join('\n\n') + '\n';
}

function fromTxt(value) {
  return value.trim().split('\n\n').slice(1).map((block) => {
    const account = { id: '', service: '', email: '', username: '', password: '', notes: '' };
    for (const line of block.split('\n').slice(1)) {
      const at = line.indexOf(': ');
      const key = LABELS[line.slice(0, at)];
      if (at < 0 || !key) throw new Error('Linha desconhecida no cofre.');
      account[key] = JSON.parse(line.slice(at + 2)) ?? '';
    }
    return account;
  });
}

export function newSalt() {
  return crypto.getRandomValues(new Uint8Array(16));
}

export async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', text.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

export async function encryptAccounts(key, channelId, accounts) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: text.encode(channelId) }, key, text.encode(toTxt(accounts)),
  );
  return { iv, ciphertext };
}

export async function decryptAccounts(key, record) {
  let plaintext;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: record.iv, additionalData: text.encode(record.id) }, key, record.ciphertext,
    );
  } catch { throw new Error('A senha mestra está incorreta.'); }
  // a senha estava certa: um erro aqui é do arquivo de contas, não da senha
  try { return fromTxt(decode.decode(plaintext)); }
  catch { throw new Error('A senha está certa, mas a lista de contas do cofre está danificada.'); }
}
