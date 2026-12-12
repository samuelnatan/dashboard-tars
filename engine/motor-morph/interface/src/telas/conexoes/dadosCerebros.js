// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { api } from "../../api.js";

// as três IAs em que o MOTOR MORPH sabe gravar o plugue (a mesma lista da tela atual)
export const ALVOS = [
  ["claude", "Claude Code", "sua assinatura · é quem conversa aqui"],
  ["codex", "Codex", "revisa o roteiro e pode operar o MOTOR MORPH"],
  ["antigravity", "Antigravity", "pode operar o MOTOR MORPH"],
];
export const LOGINS = [["claude", "Claude"], ["codex", "Codex"], ["antigravity", "Antigravity"], ["opencode", "OpenCode"]];
export const PEDIDO = "Conecte-se ao MOTOR MORPH (servidor MCP 'motor_morph'), leia as instruções com motor_morph_instrucoes e produza um vídeo sobre: ";

// lê o plugue e os programas do PC; da config só sai a lista de programas (nada de chave vem para a tela)
export async function carregar() {
  const [g, c] = await Promise.all([api("/api/ia-guia"), api("/api/config")]);
  const pr = (c && c.inteligencia && c.inteligencia.programas) || {};
  const base = g || {};
  return { g: { ...base, instalado: base.instalado || {}, tarefas: base.tarefas || [], args: base.args || [] }, pr };
}

export const instalar = alvo => api("/api/ia-guia/instalar", { alvo });
export const mudarEscreve = escreve => api("/api/ia-guia/modo", { escreve });

export const horaDe = ts => (ts ? new Date(ts * 1000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");

// o servidor diz só o nome do cliente ligado; a IA conta como ligada quando a primeira palavra do nome bate
export const estaConectada = (g, nome) => !!g.conectada && String(g.cliente || "").toLowerCase().includes(nome.split(" ")[0].toLowerCase());

export const jsonPlugue = g => JSON.stringify({ mcpServers: { motor_morph: { command: g.comando, args: g.args } } }, null, 2);
export const tomlPlugue = g => `[mcp_servers.motor_morph]\ncommand = '${g.comando}'\nargs = [ ${g.args.map(a => `'${a}'`).join(", ")} ]`;

export async function copiarTexto(texto) {
  if (!navigator.clipboard) throw new Error("Este navegador não deixou copiar: abra o plugue e copie o texto à mão.");
  try { await navigator.clipboard.writeText(texto); }
  catch { throw new Error("Não deu para copiar: abra o plugue e copie o texto à mão."); }
}

// entrada em cascata curta; quem pediu menos movimento recebe tudo parado
export const cascata = (menos, i) => (menos ? {} : {
  initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 },
  transition: { delay: i * 0.04, duration: 0.3, ease: [0.2, 0.7, 0.2, 1] },
});
export const altura = menos => (menos ? {} : {
  initial: { height: 0, opacity: 0 }, animate: { height: "auto", opacity: 1 }, exit: { height: 0, opacity: 0 },
  transition: { duration: 0.25, ease: [0.4, 0, 0.2, 1] },
});
export const suave = menos => (menos ? {} : {
  initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 },
});
