// PANDORA (versão gratuita) - Copyright (C) 2026 Suavi
// SPDX-License-Identifier: LicenseRef-PANDORA-Gratuito
import { useSyncExternalStore } from "react";
import { api } from "../../api.js";
import { estaFora } from "../../dados.js";

export const U = encodeURIComponent;

// cada IA: nome, símbolo e cor do selo (os mesmos da tela atual)
export const CER = {
  claude: ["Claude", "✳", "#d97757"], codex: ["Codex", "◎", "#e9e6e1"], antigravity: ["Antigravity", "▲", "#6aa0ff"],
  opencode: ["OpenCode", "⌗", "#9aa0a6"], agente: ["IA guia", "◉", "#9b7bff"], openai: ["OpenAI", "○", "#74aa9c"],
  openrouter: ["OpenRouter", "⇄", "#8b8bf5"], local: ["Modelo local", "▣", "#c9c2b6"],
};
export const OPS_IA = [["claude", "Claude"], ["fable", "Claude Fable"], ["sonnet", "Claude Sonnet"], ["opus", "Claude Opus"], ["haiku", "Claude Haiku"], ["codex", "Codex"],
  ["antigravity", "Antigravity"], ["opencode", "OpenCode"], ["agente", "IA guia (MCP)"], ["openai", "OpenAI"], ["openrouter", "OpenRouter"], ["local", "Modelo local"]];
export const PAPEL = { escrita: "Roteirista", direcao: "Diretor de cena", motion: "Motion", busca: "Busca de mídia", visao: "Olhar imagens", mimico: "Mímico", diretor: "Diretor" };
export const PRESET_NOME = { pre_selecionado: "Automático (recomendado): quem respondeu neste PC vai na frente", tudo_claude: "Tudo no Claude", economizar: "Economizar cotas", economica: "IA econômica (GPT, Gemini e OpenCode na frente)" };
// uma IA para tudo: o motion fica na base recomendada (Claude); as outras IAs entram nele de reserva sozinhas (11/12)
export const PARA = { codex: ["escrita", "direcao", "busca", "visao", "diretor"], antigravity: ["escrita", "direcao", "busca", "diretor"],
  opencode: ["escrita", "direcao", "busca", "diretor"] };
export const QUE = { escrita: "roteiro, pesquisa, título, humanizar", direcao: "cenas, cortes, miniatura, pedidos de imagem", motion: "animações e gráficos feitos por código · recomendado: Claude",
  busca: "vídeos e imagens reais, receitas de busca", visao: "conferir se o material bate com a fala", mimico: "estudar e imitar um estilo", "3d": "bibliotecas 3D" };
export const PRECISA = { web: "precisa pesquisar na web", imagens: "precisa enxergar imagens" };
export const CARTOES = {
  claude: ["Claude Code · sua assinatura", ["já funciona hoje", "ótimo em roteiro longo"]],
  codex: ["Codex · a sua conta", ["bom em código de motion", "revisa o roteiro"]],
  antigravity: ["abro o seu Antigravity", ["agente do Google", "lê pastas e repositórios"]],
  opencode: ["OpenCode + DeepSeek", ["modelo aberto", "roda sem assinatura"]],
};
export const PROGRAMAS = ["claude", "codex", "antigravity", "opencode"];
// uma IA como principal de tudo o que ela faz, o Claude de reserva (a tela Configurar e a janela "a IA parou a produção")
export const corpoUmaIA = ia => ia === "claude" ? { ia_preset: "tudo_claude" }
  : { ia_preset: "personalizado", ...Object.fromEntries(PARA[ia].map(f => ["ia_" + f, [ia, "claude"]])) };

export const prog = m => !m ? "" : ["claude", "fable", "sonnet", "opus", "haiku"].includes(m) ? "claude" : m.split(":")[0];
// os modelos do Claude que podem ser o padrão (os mesmos de MODELOS_CLAUDE no servidor)
export const MODELOS_CLAUDE = OPS_IA.filter(o => o[0] !== "claude" && prog(o[0]) === "claude");
export const nomeOp = m => { const o = OPS_IA.find(x => x[0] === m); return o ? o[1] : m; };
export const nomeCer = k => (CER[k] || [k])[0];
export const seg = s => String(s).replace(".", ",");
export const juntar = l => l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " e " + l[l.length - 1];

// valor da caixa (principal = 0, reserva = 1); "claude" = o modelo padrão do Claude
export const valor = (c, f, i) => {
  const l = c["ia_" + f.id] || [], ef = f.efetiva || [];
  const v = l.length ? l[i] : ef[i] === c.modelo_llm ? "claude" : ef[i];
  return v || "";
};
export const principal = (c, f) => { const p = valor(c, f, 0) || (f.id === "diretor" ? "" : c.modelo_llm); return p === "claude" ? c.modelo_llm : p; };
// função de área que esta versão não tem (Shorts, Cortes, Mímico) não aparece, como na tela anterior
export const funcoes = c => (c.inteligencia.funcoes || []).filter(f => !f.a_implementar && !estaFora(f.id));
// a IA que faz tudo hoje, ou "personalizar" quando cada função tem uma
export const atual = c => { const ps = [...new Set(funcoes(c).map(f => prog(principal(c, f))).filter(Boolean))]; return ps.length === 1 ? ps[0] : "personalizar"; };

// o que as caixas mostram: sem valor, a caixa sem opção vazia mostra o Claude (como a tela atual)
export const escolhasDe = c => Object.fromEntries(funcoes(c).map(f => [f.id, [valor(c, f, 0) || (f.id === "diretor" ? "" : "claude"), valor(c, f, 1)]]));

export const corpoSalvar = (c, escolhas, tarefa) => {
  const corpo = { ia_preset: "personalizado", modelo_pela_tarefa: tarefa };
  funcoes(c).forEach(f => { const v = escolhas[f.id] || ["", ""]; corpo["ia_" + f.id] = v[0] ? v.filter(Boolean) : []; });  // principal vazio (só o Diretor) = desligado
  return corpo;
};

// grava e devolve o que precisa ser testado: só as funções cuja IA principal mudou
export async function gravar(c, corpo) {
  const antes = Object.fromEntries(funcoes(c).map(f => [f.id, principal(c, f)]));
  await api("/api/config", corpo);
  const novo = await api("/api/config");
  const dir = (novo.inteligencia.funcoes || []).find(f => f.id === "diretor");
  const dirMudou = !!dir && principal(novo, dir) !== antes.diretor;
  const testes = funcoes(novo).filter(f => principal(novo, f) && principal(novo, f) !== antes[f.id])
    .map(f => ({ funcao: f.id, modelo: principal(novo, f), nome: nomeOp(principal(novo, f)) }));
  return { dirMudou, testes };
}

// as funções ligadas e também as IAs instaladas que não estão em nenhuma função
export const listaValidar = c => {
  const lista = funcoes(c).filter(f => principal(c, f)).map(f => ({ funcao: f.id, modelo: principal(c, f), nome: nomeOp(principal(c, f)) }));
  const usadas = new Set(lista.map(x => prog(x.modelo))), pr = c.inteligencia.programas || {};
  for (const k of PROGRAMAS) if (pr[k] && !usadas.has(k)) lista.push({ funcao: "escrita", modelo: k, nome: nomeCer(k) });
  return lista;
};

// guardado fora das telas para os avisos e logins sobreviverem à troca de tela, como na tela atual
function loja(v) {
  const ouv = new Set();
  return { ler: () => v, por: n => { v = n; ouv.forEach(f => f()); }, ouvir: f => { ouv.add(f); return () => ouv.delete(f); } };
}
export const lojaAV = loja([]);
export const lojaLogin = loja({});
export const useLoja = l => useSyncExternalStore(l.ouvir, l.ler);
const porLogin = (k, v) => lojaLogin.por({ ...lojaLogin.ler(), [k]: v });
let seq = 0;

// cada programa é testado uma vez por rodada e vira um aviso só (o login é do programa); quem falhou ganha a troca
export async function confirmar(lista) {
  const grupos = new Map();
  for (const x of lista) { const k = prog(x.modelo) || x.modelo; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(x); }
  const res = [], porProg = {};
  for (const [k, itens] of grupos) {
    const papeis = [...new Set(itens.map(x => PAPEL[x.funcao] || x.funcao))], nome = (CER[k] || [itens[0].nome])[0], id = ++seq;
    lojaAV.por([{ id, estado: "testando", prog: k, msg: `Testando o ${nome} (${juntar(papeis)})…` }, ...lojaAV.ler().filter(a => a.prog !== k)].slice(0, 8));
    let r;
    try { r = await api("/api/inteligencia/confirmar", { funcao: itens[0].funcao, modelo: itens[0].modelo }); }
    catch (e) { r = { ok: false, msg: `✗ O ${nome} não respondeu: ${e.message}` }; }
    porProg[k] = r;
    const mud = { estado: r.ok ? "ok" : "erro", abrir: r.abrir, msg: r.ok ? `✓ ${nome} respondeu em ${seg(r.segundos)} s: vale como ${juntar(papeis)}.` : `${r.msg} (${juntar(papeis)})` };
    lojaAV.por(lojaAV.ler().map(a => a.id === id ? { ...a, ...mud } : a));
    itens.forEach(() => res.push(r));
  }
  const bons = Object.keys(porProg).filter(k => porProg[k].ok && PARA[k]);
  lojaAV.por(lojaAV.ler().map(a => a.estado === "erro" && porProg[a.prog] ? { ...a, trocar: bons.filter(k => k !== a.prog) } : a));
  return res;
}

export async function verificarLogin(k) {
  const antes = lojaLogin.ler()[k];
  porLogin(k, { ...(antes || {}), estado: antes && antes.estado === "esperando" ? "esperando" : "testando", msg: "" });
  let r;
  try { r = await api("/api/inteligencia/login", { programa: k }); } catch (e) { r = { estado: "erro", msg: e.message }; }
  if (r.estado === "conectado") lojaAV.por(lojaAV.ler().filter(a => !(a.prog === k && a.estado === "erro")));
  porLogin(k, r);
  return r;
}

const espera = ms => new Promise(ok => setTimeout(ok, ms));
// abre a janela de login da própria IA e confere sozinho a cada 10 s, até 5 min; a senha nunca passa por aqui
// aoAbrir (opcional): avisado assim que a janela de login abre (r) ou falha (null, erro); a conferência segue sozinha
export async function entrar(k, avisar, aoAbrir) {
  let r;
  try { r = await api("/api/inteligencia/abrir", { programa: k }); } catch (e) { avisar(e.message, "erro"); if (aoAbrir) aoAbrir(null, e); return; }
  if (aoAbrir) aoAbrir(r);
  avisar(r.msg); porLogin(k, { estado: "esperando", msg: r.msg });
  for (let t = 0; t < 30; t++) {
    await espera(10000);
    const l = lojaLogin.ler()[k];
    if (!l || l.estado !== "esperando") return;
    const v = await api("/api/inteligencia/login", { programa: k }).catch(() => null);
    if (v && v.estado === "conectado") { await verificarLogin(k); avisar(`Login do ${nomeCer(k)} conferido: está conectado.`); return; }
  }
  porLogin(k, { estado: "vencido", msg: "Não deu para conferir em 5 min. Entre na janela da IA e clique em Verificar login." });
}
