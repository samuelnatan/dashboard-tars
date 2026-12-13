import type { DatabaseSync } from 'node:sqlite';
import type { ModoExecucao } from '../../../../shared/morph-execucao.js';

/**
 * Modo global (Orca ou Standalone), persistido no SQLite. Trocar de modo só muda esta linha e grava o histórico: canais, projetos,
 * presets, estilos e revisões vivem em outras tabelas e no TARS-BRAIN e não são tocados.
 */
export class ModoGlobal {
  constructor(private readonly db: DatabaseSync, private readonly padrao: ModoExecucao) {
    db.exec(`CREATE TABLE IF NOT EXISTS morph_modo (id INTEGER PRIMARY KEY CHECK (id = 1), modo TEXT NOT NULL, atualizado_em TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_modo_historico (id INTEGER PRIMARY KEY AUTOINCREMENT, de_modo TEXT, para_modo TEXT NOT NULL, por TEXT NOT NULL, em TEXT NOT NULL)`);
  }
  atual(): ModoExecucao {
    const l = this.db.prepare('SELECT modo FROM morph_modo WHERE id = 1').get() as { modo: ModoExecucao } | undefined;
    return l?.modo ?? this.padrao;
  }
  definir(modo: ModoExecucao, por: string): ModoExecucao {
    if (modo !== 'orca' && modo !== 'standalone') throw new Error('Modo inválido.');
    const antes = this.atual();
    const em = new Date().toISOString();
    this.db.prepare('INSERT INTO morph_modo (id, modo, atualizado_em) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET modo = excluded.modo, atualizado_em = excluded.atualizado_em').run(modo, em);
    if (antes !== modo) this.db.prepare('INSERT INTO morph_modo_historico (de_modo, para_modo, por, em) VALUES (?,?,?,?)').run(antes, modo, por.slice(0, 80), em);
    return modo;
  }
  historico(): { de: string | null; para: string; por: string; em: string }[] {
    return (this.db.prepare('SELECT de_modo, para_modo, por, em FROM morph_modo_historico ORDER BY id').all() as unknown as { de_modo: string | null; para_modo: string; por: string; em: string }[])
      .map(l => ({ de: l.de_modo, para: l.para_modo, por: l.por, em: l.em }));
  }
}
