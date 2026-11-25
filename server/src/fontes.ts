import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { DatabaseSync } from 'node:sqlite';
import type { SaudeFonte } from '../../shared/contrato.js';
import { transacao } from './banco.js';
import type { Barramento } from './eventos.js';

export type Linha = Record<string, any>;
export type Cli = (...args: string[]) => Promise<Linha>;
export const orca: Cli = async (...args) => {
  const arquivo = process.env.PAINEL_ORCA || (process.platform === 'win32' ? 'orca.exe' : 'orca');
  const { stdout } = await promisify(execFile)(arquivo, [...args, '--json'], {
    timeout: 30000, maxBuffer: 24 * 1024 * 1024, windowsHide: true,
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

type Fonte = 'linear' | 'orca' | 'brain';
export class Cache<T> {
  valor: T;
  saude: SaudeFonte = { estado: 'atrasado', aviso: 'Aguardando sincronização.' };

  constructor(private db: DatabaseSync, private eventos: Barramento, private fonte: Fonte, inicial: T) {
    db.exec('CREATE TABLE IF NOT EXISTS cache (fonte TEXT PRIMARY KEY, payload TEXT NOT NULL)');
    const row = db.prepare('SELECT payload FROM cache WHERE fonte = ?').get(fonte);
    this.valor = row ? JSON.parse(String(row.payload)) : inicial;
  }

  atualizar(valor: T, tipo: 'tarefa.mudou' | 'agent.estado', extras: Parameters<Barramento['registrar']>[0][] = []) {
    const payload = JSON.stringify(valor);
    if (payload === JSON.stringify(this.valor)) return;
    const publicados = transacao(this.db, () => {
      this.db.prepare('INSERT OR REPLACE INTO cache VALUES (?, ?)').run(this.fonte, payload);
      return [
        this.eventos.registrar({ fonte: this.fonte, tipo, entidade: this.fonte, entidade_id: this.fonte, dados: {} }),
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
      fonte: this.fonte, tipo: 'fonte.saude', entidade: 'fonte', entidade_id: this.fonte, dados: { ...saude },
    });
  }

  monitorar(ms: number, ler: () => Promise<void | string>, aviso: string) {
    let intervalo = ms;
    const poll = async () => {
      try {
        const avisoLeitura = await ler();
        this.sinalizar(avisoLeitura ? { estado: 'atrasado', aviso: avisoLeitura } : { estado: 'ok', aviso: null });
        intervalo = ms;
      } catch {
        this.sinalizar({ estado: 'erro', aviso });
        intervalo = Math.min(intervalo * 2, ms * 2);
      }
      setTimeout(poll, intervalo).unref();
    };
    void poll();
  }
}
