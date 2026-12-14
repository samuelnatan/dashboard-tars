import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import type { CapacidadesExecucao, ExecutorAutorizado, PedidoDeEtapa, PortaExecucao, ReferenciaExecucao, StatusExecucao } from '../../../../shared/morph-execucao.js';
import { CLIS, SEM_LOGIN, detectarTodas, localizar, type CliDef, type CliDetectada, type CliId } from './clis.js';

export class ErroStandalone extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

export type Lancador = (exe: string, args: string[], opcoes: SpawnOptions) => ChildProcess;

/** Ponte com o lease: a CLI só segue e só grava enquanto a execução ainda é dona da etapa. */
export interface GuardaDoLease {
  /** Batida: renova o lease; false = perdeu (venceu ou outro assumiu). */
  renovar(): boolean;
  /** Confirma o resultado de forma atômica; false = não pode gravar nada. */
  finalizar(): boolean;
}

export interface OpcoesStandalone {
  /** Intervalo da batida que renova o lease enquanto a CLI roda (padrão: 5 min, 1/3 do prazo do lease). */
  batidaMs?: number;
  /** Pasta onde cada execução grava sua saída (dentro dos dados do Dashboard; nunca no git). */
  dados: string;
  /** Execução real de CLI consome a assinatura da pessoa: só liga com MORPH_STANDALONE_EXECUTAR=1. */
  executar: boolean;
  env?: NodeJS.ProcessEnv;
  /** Fixa a CLI (MORPH_STANDALONE_CLI); senão, a primeira pronta. */
  preferida?: CliId | null;
  detectar?: () => Promise<CliDetectada[]>;
  lancar?: Lancador;
  /** Onde está o executável da CLI (testes trocam; o padrão procura no PC). */
  localizarExe?: (def: CliDef) => string | null;
  prazoMs?: number;
}

/** Só o necessário para o CLI achar a própria sessão de login. Nada do ambiente do Dashboard (chaves, tokens) passa adiante. */
const SEGURO = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}$/;
const REPASSE = ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'SYSTEMROOT', 'ComSpec', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA',
  'ProgramData', 'ProgramFiles', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'USER', 'USERNAME'];
export function ambienteMinimo(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const saida: NodeJS.ProcessEnv = {};
  for (const k of REPASSE) if (env[k] !== undefined) saida[k] = env[k];
  return saida;
}

export function promptDoPedido(p: PedidoDeEtapa): string {
  const h = p.handoff;
  return [
    `Você executa a etapa "${p.etapa}" do vídeo ${p.videoId} no MORPH. Faça só o que o handoff pede e responda com o resultado.`,
    `IDs: ${h.ids.join(', ') || '—'}`, `Caminhos: ${h.caminhos.join('; ') || '—'}`, `Delta: ${h.delta}`,
    `Pronto quando: ${h.criterioDePronto}`, `Limites: ${h.limites || '—'}`, `Destino: ${h.destino}`,
  ].join('\n');
}

interface EventoStreamJson {
  event?: string;
  error?: string | { message?: string };
  message?: string | { content?: string };
  result?: { status?: string; response?: string; error?: string | { message?: string }; message?: string };
}

function extrairTextoErro(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (val && typeof val === 'object' && 'message' in val && typeof (val as { message?: unknown }).message === 'string') {
    return (val as { message: string }).message.trim();
  }
  return '';
}

function detalheDoResultado(evento: EventoStreamJson | null): string | null {
  if (!evento) return null;
  const candidatos = [
    extrairTextoErro(evento.result?.error),
    extrairTextoErro(evento.result?.message),
    extrairTextoErro(evento.result?.response),
    extrairTextoErro(evento.error),
    extrairTextoErro(evento.message),
  ];
  return candidatos.find(Boolean) ?? null;
}

function entradaDaCli(def: CliDef, prompt: string): string {
  return def.id === 'antigravity'
    ? `${JSON.stringify({ event: 'user', message: { content: prompt } })}\n`
    : prompt;
}

interface Rodada { estado: StatusExecucao['estado']; detalhe: string | null; cli: CliDef; proc: ChildProcess | null }

/** Adaptador Standalone da Execution port: uma CLI de IA autenticada pela própria pessoa executa a etapa, sem Orca. */
export class AdaptadorStandalone implements PortaExecucao {
  readonly honraExecutorAutorizado = true;
  private readonly rodadas = new Map<string, Rodada>();
  constructor(private readonly o: OpcoesStandalone) {}

  private detectadas(): Promise<CliDetectada[]> { return (this.o.detectar ?? (() => detectarTodas(this.o.env ?? process.env)))(); }

  /** Qual CLI executaria agora; é também o "executor" do lease. */
  async escolher(autorizado?: ExecutorAutorizado): Promise<CliId> {
    const lista = await this.detectadas();
    const prontas = lista.filter(c => c.prontaParaExecutar);
    if (autorizado) {
      // Preset autorizado: o provedor é ele ou nada. MORPH_STANDALONE_CLI e "a primeira pronta" nunca o substituem.
      if (this.o.preferida && this.o.preferida !== autorizado.provedor) {
        throw new ErroStandalone(409, `MORPH_STANDALONE_CLI (${this.o.preferida}) diverge do provedor autorizado (${autorizado.provedor}). Nada foi executado.`);
      }
      const def = CLIS.find(c => c.id === autorizado.provedor);
      const alvo = prontas.find(c => c.id === autorizado.provedor);
      if (!def || !alvo) throw new ErroStandalone(503, `A CLI do provedor autorizado (${autorizado.provedor}) não está pronta; nenhuma outra CLI será usada no lugar. Nada foi executado.`);
      const faltam = def.flagsDeModelo.filter(f => !(alvo.flagsModeloPresentes ?? []).includes(f));
      if (faltam.length) throw new ErroStandalone(422, `A CLI ${def.nome} não expõe ${faltam.join(', ')}; não consigo honrar ${autorizado.modelo}/${autorizado.esforco}. Nada foi executado.`);
      if (!SEGURO.test(autorizado.modelo) || !SEGURO.test(autorizado.esforco)) throw new ErroStandalone(422, 'Modelo ou esforço autorizado com caracteres inválidos. Nada foi executado.');
      return alvo.id;
    }
    const alvo = this.o.preferida ? prontas.find(c => c.id === this.o.preferida) : prontas[0];
    if (!alvo) throw new ErroStandalone(503, 'Nenhuma CLI pronta para executar (Codex, Claude Code ou Antigravity). Instale e entre pelo fluxo oficial da CLI.');
    return alvo.id;
  }

  async capabilities(): Promise<CapacidadesExecucao> {
    const lista = await this.detectadas();
    const prontas = lista.filter(c => c.prontaParaExecutar);
    return {
      modo: 'standalone', disponivel: prontas.length > 0 && this.o.executar,
      agenteCentral: { nome: 'CLI direta', encontrado: lista.some(c => c.instalado), pausado: null },
      versaoCli: prontas[0]?.versao ?? lista.find(c => c.instalado)?.versao ?? null,
      comandos: lista.map(c => ({ comando: c.nome, disponivel: c.prontaParaExecutar, flags: c.flagsPresentes })),
      clis: lista,
      limites: [
        'O login é o fluxo oficial de cada CLI, feito por você no terminal. O MORPH nunca pede, lê, guarda nem repassa senha, token ou arquivo de credencial.',
        'Detectar só roda --version e --help. Executar uma etapa consome a assinatura da CLI e só liga com MORPH_STANDALONE_EXECUTAR=1.',
        'Sem pergunta ao Samuel no meio da etapa: a CLI roda não interativa; dúvida vira falha com o motivo.',
      ],
      ...(this.o.executar ? {} : { aviso: 'Execução real desligada (MORPH_STANDALONE_EXECUTAR). Só a detecção funciona.' }),
    };
  }

  async run(pedido: PedidoDeEtapa, ref: ReferenciaExecucao, guarda?: GuardaDoLease): Promise<{ item: number | null; mensagem: string | null }> {
    if (!this.o.executar) throw new ErroStandalone(403, 'A execução real de CLI está desligada (MORPH_STANDALONE_EXECUTAR). Nada foi enviado à CLI.');
    const id = await this.escolher(pedido.executorAutorizado);
    const def = CLIS.find(c => c.id === id)!;
    const exe = (this.o.localizarExe ?? (d => localizar(d, this.o.env ?? process.env)))(def);
    if (!exe) throw new ErroStandalone(503, `${def.nome} não está mais instalado.`);
    const pasta = join(this.o.dados, 'standalone', ref.id);
    await mkdir(pasta, { recursive: true });
    const argv = pedido.executorAutorizado ? def.comModelo(def.argsDeExecucao, pedido.executorAutorizado.modelo, pedido.executorAutorizado.esforco) : def.argsDeExecucao;
    const proc = (this.o.lancar ?? ((e, a, op) => spawn(e, a, op)))(exe, argv, {
      cwd: pasta, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: ambienteMinimo(this.o.env ?? process.env),
    });
    const r: Rodada = { estado: 'rodando', detalhe: null, cli: def, proc };
    this.rodadas.set(ref.id, r);
    let saida = '', erro = '', linhaPendente = '', ultimosTrechos = '';
    let ultimoResult: EventoStreamJson | null = null;
    const decOut = new StringDecoder('utf8');
    const decErr = new StringDecoder('utf8');
    const processarLinhaStream = (linha: string) => {
      const limpa = linha.trim();
      if (!limpa) return;
      ultimosTrechos = `${ultimosTrechos}\n${limpa}`.slice(-4000);
      try {
        const evento = JSON.parse(limpa) as EventoStreamJson;
        if (evento.event === 'result') ultimoResult = evento;
      } catch { /* ignora eventos de progresso incompletos ou desconhecidos */ }
    };
    const alimentarStream = (chunk: string) => {
      linhaPendente += chunk;
      let idx = linhaPendente.indexOf('\n');
      while (idx !== -1) {
        processarLinhaStream(linhaPendente.slice(0, idx));
        linhaPendente = linhaPendente.slice(idx + 1);
        idx = linhaPendente.indexOf('\n');
      }
      if (linhaPendente.length > 1_000_000) linhaPendente = linhaPendente.slice(-1_000_000);
    };
    proc.stdout?.on('data', (d: Buffer) => {
      const chunk = decOut.write(d);
      if (def.id === 'antigravity') alimentarStream(chunk);
      else if (saida.length < 1_000_000) saida += chunk.slice(0, 1_000_000 - saida.length);
    });
    proc.stderr?.on('data', (d: Buffer) => {
      const chunk = decErr.write(d);
      if (erro.length < 100_000) erro += chunk.slice(0, 100_000 - erro.length);
    });
    const perder = () => { if (r.estado === 'rodando') { r.estado = 'cancelada'; r.detalhe = 'Lease perdido: a CLI foi encerrada e nada foi gravado.'; } try { proc.kill(); } catch { /* já saiu */ } };
    const batida = guarda ? setInterval(() => { if (r.estado === 'rodando' && !guarda.renovar()) perder(); }, this.o.batidaMs ?? 5 * 60_000) : null;
    batida?.unref();
    const prazo = setTimeout(() => { if (r.estado === 'rodando') { r.estado = 'falhou'; r.detalhe = 'A CLI estourou o prazo.'; try { proc.kill(); } catch { /* já saiu */ } } }, this.o.prazoMs ?? 20 * 60_000);
    prazo.unref();
    proc.once('error', e => { clearTimeout(prazo); if (batida) clearInterval(batida); r.estado = 'falhou'; r.detalhe = `Falha ao abrir ${def.nome}: ${e.message.slice(0, 120)}`; r.proc = null; });
    proc.once('close', async code => {
      clearTimeout(prazo);
      if (batida) clearInterval(batida);
      r.proc = null;
      const restoOut = decOut.end();
      const restoErr = decErr.end();
      if (restoErr && erro.length < 100_000) erro += restoErr.slice(0, 100_000 - erro.length);
      if (def.id === 'antigravity') {
        if (restoOut) alimentarStream(restoOut);
        if (linhaPendente.trim()) processarLinhaStream(linhaPendente);
        linhaPendente = '';
      } else if (restoOut && saida.length < 1_000_000) {
        saida += restoOut.slice(0, 1_000_000 - saida.length);
      }
      if (r.estado !== 'rodando') return; // cancelada ou já falhou por prazo
      const detalheFalha = def.id === 'antigravity' ? detalheDoResultado(ultimoResult) : null;
      const temSemLogin = SEM_LOGIN.test(erro.slice(-4000)) || (detalheFalha ? SEM_LOGIN.test(detalheFalha) : false)
        || SEM_LOGIN.test((def.id === 'antigravity' ? ultimosTrechos : saida).slice(-4000));
      if (code === 0) {
        const resposta = def.id === 'antigravity'
          ? (ultimoResult?.result?.status === 'SUCCESS' && typeof ultimoResult.result.response === 'string' ? ultimoResult.result.response.trim() || null : null)
          : (saida.trim() || null);
        if (!resposta) {
          if (temSemLogin) {
            r.estado = 'falhou'; r.detalhe = `${def.nome} sem login válido. Entre pelo fluxo oficial: ${def.loginOficial}. O MORPH não faz login.`;
          } else {
            const motivo = (detalheFalha || erro.trim()).slice(0, 400);
            r.estado = 'falhou'; r.detalhe = motivo ? `${def.nome} encerrou sem resultado bem-sucedido: ${motivo}` : `${def.nome} encerrou sem resultado bem-sucedido.`;
          }
          return;
        }
        if (guarda && !guarda.renovar()) { r.estado = 'cancelada'; r.detalhe = 'Lease perdido: o resultado foi descartado e nada foi gravado.'; return; }
        const arquivoSaida = join(pasta, 'saida.txt');
        try {
          await writeFile(arquivoSaida, resposta);
        } catch (err) {
          if (r.estado === 'rodando') {
            r.estado = 'falhou';
            r.detalhe = `Falha ao gravar saída de ${def.nome}: ${(err as Error).message.slice(0, 200)}`;
          }
          return;
        }
        if (r.estado !== 'rodando') {
          await rm(arquivoSaida, { force: true }).catch(() => undefined);
          return;
        }
        if (guarda && !guarda.finalizar()) {
          await rm(arquivoSaida, { force: true }).catch(() => undefined);
          r.estado = 'cancelada'; r.detalhe = 'Lease perdido: o resultado foi descartado e nada foi gravado.';
          return;
        }
        r.estado = 'concluida'; r.detalhe = resposta.slice(0, 500);
      } else if (temSemLogin) {
        r.estado = 'falhou'; r.detalhe = `${def.nome} sem login válido. Entre pelo fluxo oficial: ${def.loginOficial}. O MORPH não faz login.`;
      } else {
        const motivo = (detalheFalha || erro.trim()).slice(0, 300);
        r.estado = 'falhou'; r.detalhe = motivo ? `${def.nome} terminou com código ${code ?? 'sinal'}: ${motivo}` : `${def.nome} terminou com código ${code ?? 'sinal'}.`;
      }
    });
    proc.stdin?.on('error', () => undefined);
    proc.stdin?.end(entradaDaCli(def, promptDoPedido(pedido)));
    return { item: null, mensagem: null };
  }

  async status(ref: ReferenciaExecucao): Promise<Omit<StatusExecucao, 'ref'>> {
    const r = this.rodadas.get(ref.id);
    if (!r) return { estado: 'falhou', item: null, pergunta: null, detalhe: 'O Dashboard reiniciou e perdeu esta execução da CLI. Rode a etapa de novo.', workers: [] };
    return { estado: r.estado, item: null, pergunta: null, detalhe: r.detalhe, workers: [{ id: r.cli.id, estado: r.estado, encerrado: !r.proc || r.proc.exitCode !== null || r.proc.signalCode !== null }] };
  }

  /** Texto completo gravado em `saida.txt` quando a execução concluiu (até 20 mil caracteres); `null` se não concluiu ou não há arquivo. */
  async resultado(ref: ReferenciaExecucao): Promise<string | null> {
    if (this.rodadas.get(ref.id)?.estado !== 'concluida') return null;
    try { return (await readFile(join(this.o.dados, 'standalone', ref.id, 'saida.txt'), 'utf8')).slice(0, 20_000); } catch { return null; }
  }

  async answer(): Promise<void> { throw new ErroStandalone(409, 'O Standalone não faz perguntas no meio da etapa.'); }

  async cancel(ref: ReferenciaExecucao): Promise<void> {
    const r = this.rodadas.get(ref.id);
    if (!r) return;
    if (r.estado === 'rodando') { r.estado = 'cancelada'; r.detalhe = 'Cancelada no MORPH.'; }
    try { r.proc?.kill(); } catch { /* já saiu */ }
  }
}
