import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { Despachante, LancadorComando, lancadorSsh, type Lancador } from './despachante.js';
import { FilaRender } from './fila.js';
import { Recebedor, TransferidorLocal, TransferidorSsh } from './recebedor.js';

export interface Render {
  modo: 'desligado' | 'local' | 'ssh';
  fila: FilaRender;
  token: string;
  despachante: Despachante | null;
  /** Traz o arquivo validado ao Samnote e o registra no manifesto; ausente quando não há executor. */
  recebedor: Recebedor | null;
  iniciar(): void;
  parar(): void;
}

/** O token do executor nasce uma vez, fica na pasta de dados (0600) e só trafega pela entrada padrão do SSH. */
function garantirToken(pasta: string, env: NodeJS.ProcessEnv): string {
  if (/^[0-9a-f]{48}$/.test(env.RENDER_TOKEN ?? '')) return env.RENDER_TOKEN!;
  const arquivo = join(pasta, 'render-token');
  try {
    const atual = readFileSync(arquivo, 'utf8').trim();
    if (/^[0-9a-f]{48}$/.test(atual)) return atual;
  } catch { /* primeira execução */ }
  const novo = randomBytes(24).toString('hex');
  mkdirSync(pasta, { recursive: true });
  writeFileSync(arquivo, novo + '\n', { mode: 0o600 });
  return novo;
}

const numero = (v: string | undefined) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);

export function validarCaminhoSamPc(nome: string, valor: string): string {
  const v = valor.trim().replaceAll('/', '\\').replace(/[\\]+$/, '');
  // Paths go to Windows OpenSSH's command parser; spaces are quoted, shell syntax is rejected.
  const partes = v.slice(3).split('\\');
  if (!/^[A-Za-z]:\\/.test(v) || partes.some(p => !p || p === '.' || p === '..' || /[. ]$/.test(p) || /[\x00-\x1f<>:"|?*$%&'`()^!;#]/.test(p))) throw new Error(`${nome} deve ser caminho Windows absoluto sem aspas ou metacaracteres de shell.`);
  return v;
}

/**
 * RENDER_EXECUTOR: "desligado" (padrão: a fila existe, mas ninguém liga executor), "ssh" (SamPC por SSH a partir do Samnote)
 * ou "local" (processo local; testes e emergência). O Dashboard continua só em loopback nos três modos.
 */
/**
 * Relógio de teste: `RENDER_RELOGIO_ARQUIVO` aponta para um arquivo com o instante atual em ms, que o teste avança à mão.
 * Sem a variável, vale o relógio real. Leitura inválida (arquivo sendo trocado) repete o último instante lido.
 */
function relogioDoArquivo(arquivo: string): () => number {
  let ultimo = Date.now();
  return () => {
    try { const n = Number(readFileSync(arquivo, 'utf8').trim()); if (Number.isFinite(n) && n > 0) ultimo = n; } catch { /* mantém o último */ }
    return ultimo;
  };
}

export function criarRender(db: DatabaseSync, porta: number, pasta: string, env: NodeJS.ProcessEnv = process.env): Render {
  const fila = new FilaRender(db, {
    leaseMs: numero(env.RENDER_LEASE_MS), maxTentativas: numero(env.RENDER_MAX_TENTATIVAS),
    backoffBaseMs: numero(env.RENDER_BACKOFF_BASE_MS), backoffMaxMs: numero(env.RENDER_BACKOFF_MAX_MS),
    ...(env.RENDER_RELOGIO_ARQUIVO ? { agora: relogioDoArquivo(env.RENDER_RELOGIO_ARQUIVO) } : {}),
  });
  const token = garantirToken(pasta, env);
  const modo = env.RENDER_EXECUTOR === 'ssh' || env.RENDER_EXECUTOR === 'local' ? env.RENDER_EXECUTOR : 'desligado';
  let lancador: Lancador | null = null;
  if (modo === 'ssh') {
    const base = env.RENDER_SAMPC_BASE ?? '';
    const alvo = (env.RENDER_SSH_ALVO ?? '').trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(alvo)) throw new Error('RENDER_EXECUTOR=ssh exige RENDER_SSH_ALVO: o alias do SamPC no ~/.ssh/config. Veja .env.example.');
    if (!base.trim()) throw new Error('RENDER_EXECUTOR=ssh exige RENDER_SAMPC_BASE: a pasta de trabalho do MORPH no SamPC (caminho absoluto no SamPC, sem barra final). Veja .env.example.');
    const baseSeguro = validarCaminhoSamPc('RENDER_SAMPC_BASE', base);
    const motorRaiz = validarCaminhoSamPc('RENDER_SAMPC_MOTOR', env.RENDER_SAMPC_MOTOR || `${baseSeguro}\\ctr_motor\\motor-morph`);
    lancador = lancadorSsh({
      alvo, tunelPorta: numero(env.RENDER_TUNEL_PORTA) ?? 47411,
      pastaExecutor: validarCaminhoSamPc('RENDER_SAMPC_EXECUTOR', env.RENDER_SAMPC_EXECUTOR || `${baseSeguro}\\render-farm\\executor`),
      motor: {
        python: validarCaminhoSamPc('RENDER_SAMPC_PYTHON', env.RENDER_SAMPC_PYTHON || `${baseSeguro}\\baseline\\venv_main\\Scripts\\python.exe`),
        cwd: motorRaiz,
        dados: validarCaminhoSamPc('RENDER_SAMPC_DADOS', env.RENDER_SAMPC_DADOS || `${baseSeguro}\\render-farm\\dados`),
        script: validarCaminhoSamPc('RENDER_SAMPC_SCRIPT', env.RENDER_SAMPC_SCRIPT || `${baseSeguro}\\ctr_motor\\iniciar-motor.py`),
      },
      saida: validarCaminhoSamPc('RENDER_SAMPC_SAIDA', env.RENDER_SAMPC_SAIDA || `${baseSeguro}\\render-farm\\saida`),
    });
  } else if (modo === 'local') {
    const comando = JSON.parse(env.RENDER_COMANDO ?? '[]') as string[];
    const sonda = env.RENDER_SONDA ? JSON.parse(env.RENDER_SONDA) as string[] : undefined;
    if (!comando.length || !comando.every(p => typeof p === 'string')) throw new Error('RENDER_EXECUTOR=local exige RENDER_COMANDO (lista JSON).');
    const motor = env.RENDER_MOTOR ? JSON.parse(env.RENDER_MOTOR) : undefined;
    if (env.RENDER_SAIDA && !isAbsolute(env.RENDER_SAIDA)) throw new Error('RENDER_SAIDA deve ser absoluto.');
    lancador = new LancadorComando({
      nome: env.RENDER_NOME || 'local', comando, sonda, sondaTimeoutMs: 5000,
      config: base => ({
        url: `http://127.0.0.1:${base.porta}`, host: `127.0.0.1:${base.porta}`, token: base.token, nome: env.RENDER_NOME || 'local',
        motor, saida: env.RENDER_SAIDA, ocioso_s: numero(env.RENDER_OCIOSO_S) ?? 5, poll_ms: numero(env.RENDER_POLL_MS),
      }),
    });
  }
  const despachante = lancador ? new Despachante(fila, lancador, { token, porta }, {
    intervaloMs: numero(env.RENDER_INTERVALO_MS), esperaIndisponivelMs: numero(env.RENDER_ESPERA_INDISPONIVEL_MS), esperaFalhaMs: numero(env.RENDER_ESPERA_FALHA_MS),
  }) : null;
  const saidaRemota = env.RENDER_SAMPC_SAIDA || `${env.RENDER_SAMPC_BASE ?? ''}\\render-farm\\saida`;
  const recebedor = modo === 'desligado' ? null : new Recebedor(db, fila,
    modo === 'ssh' ? new TransferidorSsh(env.RENDER_SSH_ALVO ?? '') : new TransferidorLocal(), join(pasta, 'render-recebidos'),
    { prefixoOrigem: modo === 'ssh' ? saidaRemota : env.RENDER_SAIDA, intervaloMs: numero(env.RENDER_INTERVALO_MS), esperaFalhaMs: numero(env.RENDER_ESPERA_FALHA_MS) });
  return { modo, fila, token, despachante, recebedor, iniciar: () => { despachante?.iniciar(); recebedor?.iniciar(); }, parar: () => { despachante?.parar(); recebedor?.parar(); } };
}
