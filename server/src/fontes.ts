import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { DatabaseSync } from 'node:sqlite';
import type { SaudeFonte } from '../../shared/contrato.js';
import { transacao } from './banco.js';
import type { Barramento } from './eventos.js';

export type Linha = Record<string, any>;
export type Cli = (...args: string[]) => Promise<Linha>;
/** Prazo de cada chamada ao Orca; `PAINEL_ORCA_TIMEOUT_MS` aumenta em máquina sob carga (testes). Padrão 30 s. */
export const timeoutOrcaMs = (): number => Number(process.env.PAINEL_ORCA_TIMEOUT_MS) > 0 ? Number(process.env.PAINEL_ORCA_TIMEOUT_MS) : 30000;

export const orca: Cli = async (...args) => {
  const arquivo = process.env.PAINEL_ORCA || (process.platform === 'win32' ? 'orca.exe' : 'orca');
  const { stdout } = await promisify(execFile)(arquivo, [...args, '--json'], {
    timeout: timeoutOrcaMs(), maxBuffer: 12 * 1024 * 1024, windowsHide: true,
  });
  const resposta = JSON.parse(stdout);
  if (resposta.ok !== true || !resposta.result) throw new Error('Falha na CLI do Orca.');
  return resposta.result;
};

export function lista(valor: unknown): Linha[] {
  if (!Array.isArray(valor) || valor.some(item => !item || typeof item !== 'object')) {
    throw new Error('Resposta inesperada da CLI.');
  }
  return valor;
}

export function agendar(ms: number, ler: () => Promise<void>, falhou: () => void | Promise<void>, atraso = 0) {
  let intervalo = ms;
  const poll = async () => {
    const inicio = Date.now();
    try {
      await ler();
      intervalo = ms;
    } catch {
      try { await falhou(); } catch { /* O pr?ximo ciclo recupera o monitor. */ }
      intervalo = Math.min(intervalo * 2, ms * 2);
    }
    setTimeout(poll, Math.max(500, intervalo - (Date.now() - inicio))).unref();
  };
  setTimeout(poll, atraso).unref();
}

type Fonte = 'linear' | 'orca' | 'brain';
export class Cache<T> {
  valor: T;
  saude: SaudeFonte = { estado: 'atrasado', aviso: 'Aguardando sincronização.' };

  constructor(private db: DatabaseSync, private eventos: Barramento, private fonte: Fonte, inicial: T) {
    db.exec('CREATE TABLE IF NOT EXISTS cache (fonte TEXT PRIMARY KEY, payload TEXT NOT NULL)');
    const row = db.prepare('SELECT payload FROM cache WHERE fonte = ?').get(fonte);
    this.valor = row ? JSON.parse(String(row.payload)) : inicial;
  }

  atualizar(valor: T, tipo: 'tarefa.mudou' | 'agent.estado' | 'brain.mudou', extras: Parameters<Barramento['registrar']>[0][] = []) {
    const payload = JSON.stringify(valor);
    if (payload === JSON.stringify(this.valor)) return;
    const publicados = transacao(this.db, () => {
      this.db.prepare('INSERT OR REPLACE INTO cache VALUES (?, ?)').run(this.fonte, payload);
      return [
        this.eventos.registrar({ fonte: this.fonte, tipo, entidade: this.fonte, entidade_id: this.fonte,
          dados: { nome: this.fonte, resumo: 'Dados atualizados' } }),
        ...extras.map(extra => this.eventos.registrar(extra)),
      ];
    });
    this.valor = valor;
    for (const evento of publicados) this.eventos.publicar(evento);
  }

  sinalizar(saude: SaudeFonte) {
    if (this.saude.estado === saude.estado && this.saude.aviso === saude.aviso) return;
    this.saude = saude;
    this.eventos.emitir({
      fonte: this.fonte, tipo: 'fonte.saude', entidade: 'fonte', entidade_id: this.fonte, dados: { ...saude, nome: this.fonte, resumo: saude.aviso ?? 'Fonte sincronizada' },
    });
  }

  monitorar(ms: number, ler: () => Promise<void | string>, aviso: string) {
    agendar(ms, async () => {
      const avisoLeitura = await ler();
      this.sinalizar(avisoLeitura ? { estado: 'atrasado', aviso: avisoLeitura } : { estado: 'ok', aviso: null });
    }, () => this.sinalizar({ estado: 'erro', aviso }));
  }
}
