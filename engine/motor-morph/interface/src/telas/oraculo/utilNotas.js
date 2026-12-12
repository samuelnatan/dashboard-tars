// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// contas pequenas das notas e dos logins que o Oráculo antigo fazia dentro do app.js (replaceItem, uniquePath, download)
export const trocar = (lista, item) => (lista.some(x => x.id === item.id) ? lista.map(x => (x.id === item.id ? item : x)) : [...lista, item]);

const igual = (a, b) => a.normalize().toLowerCase() === b.normalize().toLowerCase();

export function caminhoLivre(canal, anexos, caminho, id) {
  if (canal.folders.some(p => igual(p, caminho)) || anexos.some(a => igual(a.path, caminho)) ||
      canal.notes.some(n => n.id !== id && igual(n.path, caminho))) {
    throw new Error("Já existe um arquivo ou pasta com esse nome nesse local.");
  }
}

export function baixar(conteudo, tipo, nome) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  document.body.append(link);
  link.click();
  link.remove();
  // o endereço temporário fica vivo só o tempo de o navegador começar a baixar
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export const tamanho = b => (b < 1048576 ? Math.max(1, Math.round(b / 1024)) + " KB" : (b / 1048576).toFixed(1).replace(".", ",") + " MB");
