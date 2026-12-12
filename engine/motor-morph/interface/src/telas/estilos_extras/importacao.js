// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// Trazer estilo novo: manda o .zip (ou o caminho de uma pasta) para o servidor conferir e, se a pessoa mandar, instalar.
// A mensagem de erro do servidor (inclusive o 403 do Turbo) vai inteira para a tela.
export async function enviarEstilo({ arquivo, pasta, instalar }) {
  const cab = { "X-Instalar": instalar ? "1" : "0", ...(arquivo ? { "X-Nome": encodeURIComponent(arquivo.name) } : { "X-Pasta": encodeURIComponent(pasta) }) };
  const r = await fetch("/api/estilos/importar", { method: "POST", headers: cab, body: arquivo || undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.erro) throw new Error(j.erro || `erro ${r.status}`);
  return j;
}

export const tamanhoTexto = b => (b >= 2 ** 20 ? `${(b / 2 ** 20).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
