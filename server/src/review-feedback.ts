import type { DatabaseSync } from 'node:sqlite';
import type { ComentarioRevisao } from '../../shared/contrato.js';
import { transacao } from './banco.js';

export class ComentariosRevisao {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS review_comentario (
      revisao TEXT NOT NULL, artefato TEXT NOT NULL, sha256 TEXT NOT NULL, autor TEXT NOT NULL,
      numero INTEGER NOT NULL, texto TEXT NOT NULL, heading TEXT,
      PRIMARY KEY (revisao, artefato, sha256, autor, numero)
    )`);
  }

  listar(revisao: string, artefato: string, sha256: string, autor: string): ComentarioRevisao[] {
    const rows = this.db.prepare(
      'SELECT numero, texto, heading FROM review_comentario WHERE revisao = ? AND artefato = ? AND sha256 = ? AND autor = ? ORDER BY numero',
    ).all(revisao, artefato, sha256, autor) as { numero: number; texto: string; heading: string | null }[];
    return rows.map(({ numero, texto, heading }) => ({
      id: `c${String(numero).padStart(3, '0')}`, text: texto, ...(heading ? { kind: 'secao', anchor: { heading } } : { kind: 'geral' }),
    }));
  }

  adicionar(revisao: string, artefato: string, sha256: string, autor: string, texto: string, heading: string | null) {
    return transacao(this.db, () => {
      const atual = this.db.prepare(
        'SELECT COALESCE(MAX(numero), 0) AS numero FROM review_comentario WHERE revisao = ? AND artefato = ? AND sha256 = ? AND autor = ?',
      ).get(revisao, artefato, sha256, autor) as { numero: number };
      if (atual.numero >= 999) return false;
      this.db.prepare('INSERT INTO review_comentario VALUES (?,?,?,?,?,?,?)').run(
        revisao, artefato, sha256, autor, atual.numero + 1, texto, heading,
      );
      return true;
    });
  }
}
