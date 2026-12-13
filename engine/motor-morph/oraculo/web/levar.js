// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// Entrega à tela nova do MOTOR MORPH o que o Oráculo antigo guardou neste navegador (IndexedDB "motor_morph-estudio").
// Só responde à página que abriu esta aba, e só se ela for o MOTOR MORPH deste computador (127.0.0.1 ou localhost, na porta que
// o servidor daqui informa em /motor_morph-porta; outra página local, noutra porta, não recebe nada). Não apaga nada aqui.
import { openDatabase } from './storage.js';

const aviso = document.querySelector('#aviso');
const porta = fetch('/motor_morph-porta').then((r) => (r.ok ? r.text() : '4330')).catch(() => '4330');
const local = async (origem) => {
  try { const u = new URL(origem); return u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname) && u.port === (await porta).trim(); }
  catch { return false; }
};
// o cofre antigo guarda bytes (sal, iv e o texto cifrado): viram base64 para caber no JSON do MOTOR_MORPH
const b64 = (bytes) => {
  const v = new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < v.length; i += 0x8000) s += String.fromCharCode(...v.subarray(i, i + 0x8000));
  return btoa(s);
};
const todos = (db, nome) => new Promise((ok, falha) => {
  const pedido = db.transaction([nome], 'readonly').objectStore(nome).getAll();
  pedido.onsuccess = () => ok(pedido.result);
  pedido.onerror = () => falha(pedido.error);
});

async function ler() {
  const db = await openDatabase();
  try {
    const [canais, anexos, cofres] = await Promise.all([todos(db, 'channels'), todos(db, 'assets'), todos(db, 'credentials')]);
    return {
      canais, anexos,  // cada anexo leva o arquivo junto (Blob): a mensagem entre abas copia o arquivo
      cofres: cofres.map((c) => ({ id: c.id, revision: c.revision, salt: b64(c.salt), iv: b64(c.iv), ciphertext: b64(c.ciphertext) })),
    };
  } finally { db.close(); }
}

window.addEventListener('message', async (event) => {
  if (event.source !== window.opener || event.data?.tipo !== 'oraculo:levar' || !(await local(event.origin))) return;
  try {
    const dados = await ler();
    event.source.postMessage({ tipo: 'oraculo:dados', ...dados }, event.origin);
    aviso.textContent = 'Pronto: os canais deste navegador (' + dados.canais.length + ') foram entregues ao MOTOR MORPH. Nada foi apagado aqui. Pode fechar esta aba.';
  } catch (error) {
    const texto = String(error?.message ?? error);
    event.source.postMessage({ tipo: 'oraculo:erro', erro: texto }, event.origin);
    aviso.textContent = 'Não consegui ler os dados deste navegador: ' + texto;
  }
});

if (window.opener) window.opener.postMessage({ tipo: 'oraculo:pronto' }, '*');  // sem dado nenhum: só avisa que já pode pedir
else aviso.textContent = 'Esta página só funciona aberta pelo botão "Trazer os dados do Oráculo antigo", dentro do MOTOR MORPH.';
