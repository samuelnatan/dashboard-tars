// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// Mesma regra da tela atual (P.api em app.js): mesma origem, o cookie da credencial vai sozinho.
export async function api(caminho, corpo) {
  const op = corpo === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) };
  const r = await fetch(caminho, op);
  const j = await r.json().catch(() => ({ erro: `resposta inválida (${r.status})` }));
  // um projeto traz o campo erro da etapa que falhou: só é erro da chamada quando a resposta é apenas {erro}
  const soErro = j && typeof j === "object" && !Array.isArray(j) && j.erro && Object.keys(j).length === 1;
  if (!r.ok || soErro) throw new Error((j && j.erro) || r.statusText || `erro ${r.status}`);
  return j;
}

export async function enviarArquivo(caminho, arquivo) {
  const r = await fetch(caminho, { method: "POST", headers: { "X-Nome": encodeURIComponent(arquivo.name) }, body: arquivo });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.erro) throw new Error(j.erro || r.statusText || `erro ${r.status}`);
  return j;
}
