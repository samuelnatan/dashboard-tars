// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
// A lógica do Oráculo que não depende de tela é a MESMA do programa antigo (pasta oraculo/web, com os testes de oraculo/test):
// modelo dos dados, datas e agenda, importação de canais, Markdown das notas e o cofre antigo. Nada disto é copiado: é importado.
export * from "../../../../oraculo/web/model.js";
export { html, renderMarkdown, resolveTarget } from "../../../../oraculo/web/markdown.js";
export { decryptAccounts, deriveKey, toTxt } from "../../../../oraculo/web/credentials.js";
export { formatSelection, noteFolders, noteSaveStatus, startNote } from "../../../../oraculo/web/note-workspace.js";
export { isImage, prepareScreenshots, prepareVault } from "../../../../oraculo/web/import.js";
