import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function pastaDados(): string {
  return process.env.PAINEL_DADOS || join(process.env.LOCALAPPDATA || homedir(), 'dashboard-tars');
}

export function abrirBanco(): DatabaseSync {
  const pasta = pastaDados();
  mkdirSync(pasta, { recursive: true });
  const db = new DatabaseSync(join(pasta, 'painel.db'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  return db;
}

export function transacao<T>(db: DatabaseSync, executar: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const valor = executar();
    db.exec('COMMIT');
    return valor;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
