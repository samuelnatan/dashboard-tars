import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EstadoDespachante } from '../../../shared/morph.js';
import type { FilaRender } from './fila.js';

/** O que o executor recebe pela entrada padrão (nunca por argumento, para o token não aparecer na lista de processos). */
export interface ConfigExecutor {
  /** URL que o executor usa para falar com o Dashboard (no SamPC, a ponta do túnel SSH). */
  url: string;
  /** Host que o Dashboard espera (ele só aceita 127.0.0.1:<porta> ou localhost:<porta>). */
  host: string;
  token: string;
  nome: string;
  [chave: string]: unknown;
}

export interface ProcessoExecutor {
  encerrado: Promise<{ codigo: number | null; saida: string }>;
  parar(): void;
}

export interface Lancador {
  readonly nome: string;
  /** O executor está ao alcance? (SamPC ligado e com SSH). Sem resposta, os jobs esperam na fila. */
  disponivel(): Promise<{ ok: boolean; motivo?: string }>;
  lancar(base: { token: string; porta: number }): Promise<ProcessoExecutor>;
  /** Os dados oficiais do catálogo de motion estão no root efetivo do executor (sincroniza o que falta, nunca sobrescreve)? */
  verificarCatalogo?(estilos: readonly string[]): Promise<ResultadoVerificacaoCatalogo>;
  cancelarPreparacao?(): void;
}

export interface ResultadoVerificacaoCatalogo { ok: boolean; problemas: string[] }

export interface OpcoesLancadorComando {
  nome: string;
  /** Comando que sai com 0 quando o executor está ao alcance; ausente = sempre disponível. */
  sonda?: string[];
  /** Passo anterior ao lançamento (por exemplo, copiar o executor para o SamPC). */
  preparar?: (sinal?: AbortSignal) => Promise<void>;
  comando: string[] | ((base: { token: string; porta: number }) => string[]);
  /** Monta a configuração que o executor lê na entrada padrão. */
  config: (base: { token: string; porta: number }) => ConfigExecutor;
  env?: NodeJS.ProcessEnv;
  sondaTimeoutMs?: number;
  prepararTimeoutMs?: number;
  inicioTimeoutMs?: number;
  verificarCatalogo?: (estilos: readonly string[]) => Promise<ResultadoVerificacaoCatalogo>;
}

/** Lança o executor como processo filho: local (emergência, testes) ou por SSH (SamPC). Sem processo residente: o filho sai quando a fila esvazia. */
export class LancadorComando implements Lancador {
  readonly nome: string;
  private preparacaoAtiva: AbortController | null = null;
  constructor(private readonly o: OpcoesLancadorComando) { this.nome = o.nome; }

  async disponivel(): Promise<{ ok: boolean; motivo?: string }> {
    if (!this.o.sonda) return { ok: true };
    const [exe, ...args] = this.o.sonda;
    return new Promise(resolve => {
      const filho = spawn(exe!, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
      let erro = '';
      let expirou = false;
      let resolvido = false;
      let forcar: NodeJS.Timeout | undefined;
      const terminar = (resultado: { ok: boolean; motivo?: string }) => {
        if (resolvido) return;
        resolvido = true;
        clearTimeout(prazo);
        if (forcar) clearTimeout(forcar);
        resolve(resultado);
      };
      filho.stderr?.on('data', d => { erro = (erro + String(d)).slice(-300); });
      const prazo = setTimeout(() => { expirou = true; filho.kill(); forcar = setTimeout(() => filho.kill('SIGKILL'), 2000); }, this.o.sondaTimeoutMs ?? 12_000);
      filho.once('error', e => terminar({ ok: false, motivo: e.message }));
      filho.once('close', codigo => {
        terminar(expirou ? { ok: false, motivo: 'sem resposta no prazo' } :
          codigo === 0 ? { ok: true } : { ok: false, motivo: `${this.nome} indisponível (código ${codigo})${erro ? `: ${erro.trim().split(/\r?\n/).at(-1)}` : ''}` });
      });
    });
  }

  async verificarCatalogo(estilos: readonly string[]): Promise<ResultadoVerificacaoCatalogo> {
    return this.o.verificarCatalogo ? this.o.verificarCatalogo(estilos) : { ok: true, problemas: [] };
  }

  async lancar(base: { token: string; porta: number }): Promise<ProcessoExecutor> {
    const controle = new AbortController();
    this.preparacaoAtiva = controle;
    try { await this.o.preparar?.(controle.signal); }
    finally { if (this.preparacaoAtiva === controle) this.preparacaoAtiva = null; }
    const [exe, ...args] = typeof this.o.comando === 'function' ? this.o.comando(base) : this.o.comando;
    const filho = spawn(exe!, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, ...this.o.env } });
    let saida = '';
    const guardar = (d: Buffer) => { saida = (saida + d.toString('utf8')).slice(-2000); };
    filho.stdin?.on('error', () => undefined);
    filho.stdin?.end(JSON.stringify(this.o.config(base)) + '\n');
    const encerrado = new Promise<{ codigo: number | null; saida: string }>(resolve => {
      let pronto = false;
      let prazo: NodeJS.Timeout | undefined;
      let prazoForcado: NodeJS.Timeout | undefined;
      const limpar = () => { if (prazo) clearTimeout(prazo); if (prazoForcado) clearTimeout(prazoForcado); };
      const iniciarPrazo = () => {
        const limite = this.o.inicioTimeoutMs ?? 45_000;
        prazo = setTimeout(() => {
          saida = `${saida}\nExecutor não iniciou em ${limite} ms; processo encerrado.`.slice(-2000);
          filho.kill();
          prazoForcado = setTimeout(() => filho.kill('SIGKILL'), 2000);
        }, limite);
      };
      filho.once('spawn', iniciarPrazo);
      let marcador = '';
      filho.stdout?.on('data', d => {
        guardar(d);
        marcador = (marcador + d.toString('utf8')).slice(-200);
        if (!pronto && marcador.includes('EXECUTOR-READY ')) { pronto = true; if (prazo) clearTimeout(prazo); }
      });
      filho.stderr?.on('data', guardar);
      filho.once('error', e => { limpar(); resolve({ codigo: null, saida: e.message }); });
      filho.once('close', codigo => { limpar(); resolve({ codigo, saida }); });
    });
    return { encerrado, parar: () => {
      try {
        filho.kill();
        const forcar = setTimeout(() => filho.kill('SIGKILL'), 2000);
        void encerrado.finally(() => clearTimeout(forcar));
      } catch { /* já saiu */ }
    } };
  }

  cancelarPreparacao(): void { this.preparacaoAtiva?.abort(); }
}

/** Código compilado que o executor precisa no SamPC (relativo a `dist/`). Um teste confere que o fecho dos imports cabe aqui. */
export const ARQUIVOS_EXECUTOR = [
  'server/src/morph/executor-main.js', 'server/src/morph/executor.js', 'server/src/morph/editor-contract.js', 'server/src/morph/validacao.js', 'server/src/morph/vertical.js', 'server/src/morph/arquivos-seguranca.js', 'server/src/morph/motor-http.js',
  'server/src/morph/porta.js', 'server/src/morph/supervisor.js', 'server/src/morph/catalogo-motor.js', 'server/src/morph/catalogo-cli.js', 'shared/morph.js', 'shared/morph-editor-paths.js',
] as const;

export interface OpcoesSsh {
  /** Alias do ~/.ssh/config (chave já configurada). */
  alvo: string;
  /** Porta, no SamPC, onde o túnel reverso escuta (apenas 127.0.0.1). */
  tunelPorta: number;
  /** Pasta do código do executor no SamPC. */
  pastaExecutor: string;
  /** Como o executor sobe o Motor MORPH no SamPC. */
  motor: { python: string; cwd: string; dados: string; script: string };
  saida: string;
  ocioso_s?: number;
  prepararTimeoutMs?: number;
  verificarTimeoutMs?: number;
  /** Injeção de executáveis para regressões locais; produção usa os clientes OpenSSH padrão. */
  scpComando?: string[];
  sshComando?: string[];
}

/** Roda um comando com prazo finito: no estouro encerra (SIGTERM, depois SIGKILL) e devolve `expirou`. */
function rodarLimitado(exe: string, args: string[], timeoutMs: number, entrada?: string, sinal?: AbortSignal, cwd?: string): Promise<{ codigo: number | null; saida: string; erro: string; expirou: boolean; cancelado: boolean }> {
  return new Promise(resolve => {
    const filho = spawn(exe, args, { stdio: [entrada === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32', ...(cwd ? { cwd } : {}) });
    let saida = '', erro = '', expirou = false, cancelado = false, feito = false;
    let forcar: NodeJS.Timeout | undefined;
    const fim = (codigo: number | null, extra = '') => {
      if (feito) return;
      feito = true; clearTimeout(prazo); if (forcar) clearTimeout(forcar); sinal?.removeEventListener('abort', abortar);
      resolve({ codigo, saida, erro: erro + extra, expirou, cancelado });
    };
    const encerrarArvore = () => {
      if (process.platform === 'win32' && filho.pid) {
        const killer = spawn('taskkill', ['/PID', String(filho.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
        killer.once('error', () => filho.kill());
        killer.unref();
        forcar = setTimeout(() => filho.kill(), 2000);
      } else {
        try { if (filho.pid) process.kill(-filho.pid, 'SIGTERM'); else filho.kill(); } catch { filho.kill(); }
        forcar = setTimeout(() => { try { if (filho.pid) process.kill(-filho.pid, 'SIGKILL'); else filho.kill('SIGKILL'); } catch { filho.kill('SIGKILL'); } }, 2000);
      }
    };
    const abortar = () => { cancelado = true; encerrarArvore(); };
    filho.stdout?.on('data', d => { saida = (saida + d).slice(-20_000); });
    filho.stderr?.on('data', d => { erro = (erro + d).slice(-2000); });
    if (sinal?.aborted) abortar(); else sinal?.addEventListener('abort', abortar, { once: true });
    if (entrada !== undefined) filho.stdin?.end(entrada);
    const prazo = setTimeout(() => { expirou = true; encerrarArvore(); }, timeoutMs);
    filho.once('error', e => fim(null, e.message));
    filho.once('close', c => fim(c));
  });
}

/**
 * Executor no SamPC por SSH, a partir do Samnote:
 * - `ssh -R 127.0.0.1:<tunelPorta>:127.0.0.1:<porta>` abre um túnel reverso: o Dashboard continua só em loopback e
 *   o SamPC enxerga a API dele em 127.0.0.1 do próprio SamPC, enquanto a sessão SSH existir;
 * - o token segue pela entrada padrão do SSH; o processo remoto é `node executor-main.js`.
 */
export function lancadorSsh(o: OpcoesSsh, raizDist = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')): LancadorComando {
  const opcoes = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3'];
  const ssh = (...args: string[]) => [...(o.sshComando ?? ['ssh']), ...args];
  const scp = (...args: string[]) => [...(o.scpComando ?? ['scp']), ...args];
  let preparando: Promise<void> | null = null;
  const prepararUnico = async (sinal?: AbortSignal) => {
    // Copia só o código compilado do executor (e o contrato compartilhado). Nada de segredo.
    const area = mkdtempSync(join(tmpdir(), 'painel-executor-'));
    try {
      for (const f of ARQUIVOS_EXECUTOR) {
        mkdirSync(dirname(join(area, f)), { recursive: true });
        copyFileSync(join(raizDist, f), join(area, f));
      }
      writeFileSync(join(area, 'package.json'), '{"type":"module"}\n');
      // SFTP transport consumes this as a path value; no remote shell quoting or interpolation occurs.
      const destino = `${o.alvo}:${o.pastaExecutor.replaceAll('\\', '/')}/`;
      const [exe, ...args] = scp(...opcoes, '-s', '-r', '--', '.', destino);
      const r = await rodarLimitado(exe!, args, o.prepararTimeoutMs ?? 75_000, undefined, sinal, area);
      if (r.cancelado) throw new Error('Cópia do executor cancelada.');
      if (r.expirou || r.codigo !== 0) throw new Error(`Falha ao copiar o executor para ${o.alvo}${r.expirou ? ' (tempo esgotado)' : ''}: ${(r.erro || r.saida).trim().split(/\r?\n/).at(-1) ?? `código ${r.codigo}`}`);
    } finally { rmSync(area, { recursive: true, force: true }); }
  };
  const preparar = async (sinal?: AbortSignal) => {
    if (!preparando) preparando = prepararUnico(sinal).finally(() => { preparando = null; });
    return preparando;
  };
  /** Confere (e completa, sem sobrescrever) os pacotes oficiais no root de dados do executor, antes de aceitar amostras. */
  const verificarCatalogo = async (estilos: readonly string[]): Promise<ResultadoVerificacaoCatalogo> => {
    if (!estilos.every(e => /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(e))) return { ok: false, problemas: ['Id de estilo inválido.'] };
    await preparar(); // o conferidor viaja com o executor (mesmo scp limitado)
    const cli = `${o.pastaExecutor}\\server\\src\\morph\\catalogo-cli.js`;
    const comando = `node "${cli}"`;
    const [exe, ...args] = ssh(...opcoes, o.alvo, comando);
    const r = await rodarLimitado(exe!, args, o.verificarTimeoutMs ?? 60_000,
      JSON.stringify({ programa: o.motor.cwd, dados: o.motor.dados, estilos }) + '\n');
    if (r.expirou) throw new Error(`Conferência do catálogo em ${o.alvo} excedeu o prazo.`);
    const linha = r.saida.trim().split(/\r?\n/).at(-1) ?? '';
    try {
      const j = JSON.parse(linha) as { ok?: unknown; problemas?: unknown };
      if (typeof j.ok === 'boolean' && Array.isArray(j.problemas)) return { ok: j.ok && r.codigo === 0, problemas: j.problemas.map(String).slice(0, 20) };
    } catch { /* resposta fora do contrato */ }
    throw new Error(`Conferência do catálogo em ${o.alvo} não respondeu: ${(r.erro || linha || `código ${r.codigo}`).trim().split(/\r?\n/).at(-1)}`.slice(0, 300));
  };
  return new LancadorComando({
    nome: o.alvo,
    verificarCatalogo,
    inicioTimeoutMs: 45_000,
    sonda: ssh(...opcoes, o.alvo, 'exit'),
    preparar,
    comando: base => ssh(...opcoes, '-o', 'ExitOnForwardFailure=yes', '-R', `127.0.0.1:${o.tunelPorta}:127.0.0.1:${base.porta}`, o.alvo,
      `node "${o.pastaExecutor}\\server\\src\\morph\\executor-main.js"`),
    config: base => ({
      url: `http://127.0.0.1:${o.tunelPorta}`, host: `127.0.0.1:${base.porta}`, token: base.token, nome: o.alvo,
      motor: o.motor, saida: o.saida, ocioso_s: o.ocioso_s ?? 30,
    }),
  });
}

export interface OpcoesDespachante { intervaloMs?: number; esperaIndisponivelMs?: number; esperaFalhaMs?: number }

/**
 * Coordenador no Samnote: quando há job elegível, liga o executor (SamPC); quando o SamPC não responde,
 * os jobs ficam na fila. Não há processo nem agente de IA parado esperando render.
 */
export class Despachante {
  private temporizador: NodeJS.Timeout | null = null;
  private processo: ProcessoExecutor | null = null;
  private esperaAte = 0;
  private verificando = false;
  private _estado: EstadoDespachante;

  constructor(
    private readonly fila: FilaRender,
    private readonly lancador: Lancador,
    private readonly ctx: { token: string; porta: number },
    private readonly opcoes: OpcoesDespachante = {},
  ) {
    this._estado = { executor: lancador.nome, estado: 'ocioso', desde: new Date().toISOString(), ultimo_erro: null, lancamentos: 0 };
  }

  estado(): EstadoDespachante { return { ...this._estado }; }

  /** Pergunta ao executor se o catálogo de motion está completo no root efetivo. Falha de alcance é erro (nada é presumido). */
  verificarCatalogo(estilos: readonly string[]): Promise<ResultadoVerificacaoCatalogo> {
    return this.lancador.verificarCatalogo ? this.lancador.verificarCatalogo(estilos) : Promise.resolve({ ok: true, problemas: [] });
  }

  iniciar(): void {
    if (this.temporizador) return;
    this.temporizador = setInterval(() => { void this.verificar(); }, this.opcoes.intervaloMs ?? 5000);
    this.temporizador.unref();
    void this.verificar();
  }

  parar(): void {
    if (this.temporizador) clearInterval(this.temporizador);
    this.temporizador = null;
    this.lancador.cancelarPreparacao?.();
    this.processo?.parar();
    this._estado = { ...this._estado, estado: 'desligado', desde: new Date().toISOString() };
  }

  /** Chamado quando entra job novo: não espera o próximo ciclo. */
  acordar(): void { this.esperaAte = 0; void this.verificar(); }

  private mudar(estado: EstadoDespachante['estado'], erro?: string | null): void {
    this._estado = { ...this._estado, estado, desde: new Date().toISOString(), ...(erro !== undefined ? { ultimo_erro: erro } : {}) };
  }

  async verificar(): Promise<void> {
    if (this.verificando || this.processo || this._estado.estado === 'desligado') return;
    this.verificando = true;
    try {
      if (!this.fila.temTrabalho()) { if (this._estado.estado !== 'ocioso') this.mudar('ocioso'); return; }
      if (Date.now() < this.esperaAte) return;
      const alcance = await this.lancador.disponivel();
      if (!alcance.ok) {
        this.mudar('indisponivel', alcance.motivo ?? 'executor indisponível');
        this.esperaAte = Date.now() + (this.opcoes.esperaIndisponivelMs ?? 15_000);
        return;
      }
      let processo: ProcessoExecutor;
      try {
        processo = await this.lancador.lancar(this.ctx);
      } catch (erro) {
        this.mudar('indisponivel', (erro as Error).message);
        this.esperaAte = Date.now() + (this.opcoes.esperaFalhaMs ?? 30_000);
        return;
      }
      this.processo = processo;
      this._estado = { ...this._estado, estado: 'executando', desde: new Date().toISOString(), lancamentos: this._estado.lancamentos + 1 };
      void processo.encerrado.then(({ codigo, saida }) => {
        this.processo = null;
        if (this._estado.estado === 'desligado') return;
        const falhou = codigo !== 0;
        this.mudar('ocioso', falhou ? `O executor saiu com código ${codigo}: ${saida.trim().split(/\r?\n/).at(-1) ?? ''}`.slice(0, 300) : null);
        if (falhou) this.esperaAte = Date.now() + (this.opcoes.esperaFalhaMs ?? 30_000);
      });
    } finally { this.verificando = false; }
  }
}
