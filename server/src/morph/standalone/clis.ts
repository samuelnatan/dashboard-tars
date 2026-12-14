import { execFile } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join, basename } from 'node:path';
import { promisify } from 'node:util';

/**
 * CLIs de IA que o Standalone Mode usa. A autenticação é sempre o fluxo oficial de cada CLI, feito pela pessoa no terminal:
 * o MORPH não pede, não lê, não guarda e não repassa senha, token nem arquivo de credencial (nem no git, nem no navegador).
 */
export type CliId = 'codex' | 'claude' | 'antigravity';

export interface CliDef {
  id: CliId;
  nome: string;
  /** Nomes do executável no PATH, em ordem. */
  executaveis: string[];
  /** Variável de ambiente que fixa o caminho (equivale ao codex_exe/claude_exe/antigravity_exe do motor externo). */
  variavel: string;
  /** Comando que a PESSOA roda para entrar. O MORPH nunca o executa. */
  loginOficial: string;
  /** Onde procurar as flags da execução (o `exec` do Codex tem a própria ajuda). */
  argsAjuda: string[];
  /** Flags que a execução não interativa precisa; conferidas por --help. */
  flagsDeExecucao: string[];
  /** Argumentos da execução não interativa (o pedido vai pela entrada padrão). */
  argsDeExecucao: string[];
  /** Flags de modelo e esforço (conferidas por --help). Sem elas, um preset autorizado não pode ser honrado. */
  flagsDeModelo: string[];
  /** Monta o argv com o modelo e o esforço autorizados. */
  comModelo(args: string[], modelo: string, esforco: string): string[];
}

export const CLIS: CliDef[] = [
  {
    id: 'codex', nome: 'Codex', argsAjuda: ['exec', '--help'], executaveis: ['codex'], variavel: 'MORPH_CODEX_EXE', loginOficial: 'codex login',
    flagsDeExecucao: ['--skip-git-repo-check', '--ephemeral', '--sandbox'],
    argsDeExecucao: ['exec', '--skip-git-repo-check', '--ephemeral', '--color', 'never', '--sandbox', 'read-only', '-'],
    flagsDeModelo: ['--model', '--config'],
    comModelo: (a, m, e) => ['exec', '--model', m, '-c', `model_reasoning_effort="${e}"`, ...a.slice(1)],
  },
  {
    id: 'claude', nome: 'Claude Code', argsAjuda: ['--help'], executaveis: ['claude'], variavel: 'MORPH_CLAUDE_EXE', loginOficial: 'claude  (depois, /login dentro dele)',
    // Non-interactive plan mode blocks write tools. --permission-prompts none
    // makes every action that would need approval fail closed in headless use.
    flagsDeExecucao: ['--print', '--permission-mode', 'plan', '--permission-prompts', 'none'],
    argsDeExecucao: ['--print', '--permission-mode', 'plan', '--permission-prompts', 'none', '--output-format', 'text'],
    flagsDeModelo: ['--model', '--effort'],
    comModelo: (a, m, e) => ['--model', m, '--effort', e, ...a],
  },
  {
    id: 'antigravity', nome: 'Antigravity', argsAjuda: ['--help'], executaveis: ['agy'], variavel: 'MORPH_ANTIGRAVITY_EXE', loginOficial: 'agy  (entre com a conta pelo próprio Antigravity)',
    // Plan mode is not itself a permission boundary in agy; session-only deny
    // rules block all mutation, command, MCP and browser execution surfaces.
    flagsDeExecucao: ['--input-format', '--output-format', 'stream-json', '--settings', '--mode', 'plan'],
    argsDeExecucao: ['--input-format', 'stream-json', '--output-format', 'stream-json', '--mode', 'plan', '--settings', JSON.stringify({ permissions: { deny: ['write_file(*)', 'command(*)', 'unsandboxed(*)', 'execute_url(*)', 'read_url(*)', 'mcp(*)'] } })],
    flagsDeModelo: ['--model', '--effort'],
    comModelo: (a, m, e) => ['--model', m, '--effort', e, ...a],
  },
];

const arquivo = (c: string) => { try { return statSync(c).isFile(); } catch { return false; } };

/** Onde o executável está. Regras herdadas do motor externo: o Claude Code de dentro do app desktop (Claude-Data) nunca serve. */
export function localizar(def: CliDef, env: NodeJS.ProcessEnv = process.env): string | null {
  const fixo = env[def.variavel]?.trim();
  if (fixo) return arquivo(fixo) ? fixo : null;
  const exts = process.platform === 'win32' ? (env.PATHEXT ?? '.EXE;.CMD').split(';').filter(Boolean).filter(e => e.toLowerCase() !== '.cmd' && e.toLowerCase() !== '.bat').concat(['']) : [''];
  const candidatos: string[] = [];
  for (const pasta of (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean)) {
    for (const nome of def.executaveis) for (const e of exts) candidatos.push(join(pasta, nome + e.toLowerCase()), join(pasta, nome + e));
  }
  const casa = env.USERPROFILE ?? env.HOME ?? homedir();
  if (def.id === 'claude') for (const e of ['.exe', '']) candidatos.push(join(casa, '.local', 'bin', `claude${e}`));
  if (def.id === 'antigravity') candidatos.push(join(env.LOCALAPPDATA ?? join(casa, 'AppData', 'Local'), 'agy', 'bin', 'agy.exe'));
  return candidatos.find(c => !(def.id === 'claude' && c.includes('Claude-Data')) && existsSync(c) && arquivo(c)) ?? null;
}

export interface CliDetectada {
  id: CliId;
  nome: string;
  instalado: boolean;
  /** Só o nome do arquivo: o caminho completo não sai do servidor. */
  executavel: string | null;
  versao: string | null;
  /** Flags da execução não interativa presentes no --help. */
  flagsPresentes: string[];
  /** Flags de modelo/esforço presentes no --help; sem elas a CLI não pode honrar um preset autorizado. */
  flagsModeloPresentes?: string[];
  prontaParaExecutar: boolean;
  loginOficial: string;
  /** Detectar não faz login e não sabe se há conta: o estado de login só aparece numa execução (ver `loginVencido`). */
  login: 'nao_verificado';
}

const sh = promisify(execFile);
async function saida(exe: string, args: string[]): Promise<string> {
  const { stdout, stderr } = await sh(exe, args, { timeout: 20_000, maxBuffer: 2 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] } as never);
  return `${stdout}\n${stderr}`;
}

/** Detecta e lista o que está instalado: roda só `--version` e `--help`. Nunca faz login nem abre conta. */
export async function detectar(
  def: CliDef,
  env: NodeJS.ProcessEnv = process.env,
  exec: (exe: string, args: string[]) => Promise<string> = saida,
): Promise<CliDetectada> {
  const base = { id: def.id, nome: def.nome, loginOficial: def.loginOficial, login: 'nao_verificado' as const };
  const exe = localizar(def, env);
  if (!exe) return { ...base, instalado: false, executavel: null, versao: null, flagsPresentes: [], prontaParaExecutar: false };
  let versao: string | null = null;
  try { versao = /\d+(\.\d+){1,3}[^\s]*/.exec(await exec(exe, ['--version']))?.[0] ?? null; } catch { /* sem --version */ }
  let ajuda = '';
  try { ajuda = await exec(exe, def.argsAjuda); } catch { /* sem --help */ }
  const flagsPresentes = def.flagsDeExecucao.filter(f => ajuda.includes(f));
  const flagsModeloPresentes = def.flagsDeModelo.filter(f => ajuda.includes(f));
  return { ...base, instalado: true, executavel: basename(exe), versao, flagsPresentes, flagsModeloPresentes, prontaParaExecutar: flagsPresentes.length === def.flagsDeExecucao.length };
}

export const detectarTodas = (env: NodeJS.ProcessEnv = process.env) => Promise.all(CLIS.map(c => detectar(c, env)));

/** Mesma régua do motor externo (llm.py `_SEM_LOGIN`): o texto do erro diz que o login venceu ou não existe. */
export const SEM_LOGIN = /not (logged|signed) in|log ?in required|please (log|sign) ?in|unauthori[sz]ed|\b401\b|not authenticated|fail(ed|ure)? to authenticate|authentication (failed|error|required|expired)|(invalid|expired|missing|no) (api key|credentials)|credentials (are |have )?(invalid|expired|missing|not found)|oauth (session|token)[^.\n]{0,40}(expired|revoked|invalid)|session expired|token (has )?expired|re-?login/i;
