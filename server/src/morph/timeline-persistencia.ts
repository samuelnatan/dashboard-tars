import type { DatabaseSync } from 'node:sqlite';

export interface InvalidacaoTimeline {
  versao: number;
  escopo: 'documento' | 'cena' | 'bloco';
  alvo?: number;
  dependencias: string[];
  estado: 'pendente' | 'nao_afetado';
  vistoEm: string | null;
  atualizadoEm: string;
}

/** Estado local do Dashboard; não grava no TARS-BRAIN nem altera fila/render artifacts. */
export class TimelinePersistencia {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS morph_timeline_invalidacoes (
      canal TEXT NOT NULL, episodio TEXT NOT NULL, projeto TEXT NOT NULL, versao INTEGER NOT NULL,
      escopo TEXT NOT NULL, alvo INTEGER, dependencias TEXT NOT NULL, estado TEXT NOT NULL,
      visto_em TEXT, atualizado_em TEXT NOT NULL, PRIMARY KEY (canal, episodio)
    )`);
  }

  ler(canal: string, episodio: string): InvalidacaoTimeline | null {
    const row = this.db.prepare('SELECT versao, escopo, alvo, dependencias, estado, visto_em, atualizado_em FROM morph_timeline_invalidacoes WHERE canal = ? AND episodio = ?').get(canal, episodio) as {
      versao: number; escopo: InvalidacaoTimeline['escopo']; alvo: number | null; dependencias: string; estado: InvalidacaoTimeline['estado']; visto_em: string | null; atualizado_em: string;
    } | undefined;
    if (!row) return null;
    return { versao: row.versao, escopo: row.escopo, ...(row.alvo === null ? {} : { alvo: row.alvo }), dependencias: JSON.parse(row.dependencias) as string[], estado: row.estado, vistoEm: row.visto_em, atualizadoEm: row.atualizado_em };
  }

  gravar(canal: string, episodio: string, projeto: string, valor: Omit<InvalidacaoTimeline, 'vistoEm' | 'atualizadoEm'>): InvalidacaoTimeline {
    const agora = new Date().toISOString();
    const anterior = this.ler(canal, episodio);
    const anteriorPendente = anterior?.estado === 'pendente' && anterior.dependencias.length > 0;
    const dependencias = [...new Set([...(anteriorPendente ? anterior.dependencias : []), ...valor.dependencias])];
    const mesmoAlvo = anteriorPendente && anterior.escopo === valor.escopo && anterior.alvo === valor.alvo;
    const escopo: InvalidacaoTimeline['escopo'] = anteriorPendente && !mesmoAlvo ? 'documento' : valor.escopo;
    const alvo = mesmoAlvo ? valor.alvo : undefined;
    const estado = dependencias.length ? 'pendente' : 'nao_afetado';
    const vistoEm = anteriorPendente && valor.dependencias.length === 0 ? anterior.vistoEm : null;
    this.db.prepare(`INSERT INTO morph_timeline_invalidacoes (canal, episodio, projeto, versao, escopo, alvo, dependencias, estado, visto_em, atualizado_em)
      VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(canal, episodio) DO UPDATE SET projeto=excluded.projeto, versao=excluded.versao, escopo=excluded.escopo, alvo=excluded.alvo, dependencias=excluded.dependencias, estado=excluded.estado, visto_em=excluded.visto_em, atualizado_em=excluded.atualizado_em`)
      .run(canal, episodio, projeto, valor.versao, escopo, alvo ?? null, JSON.stringify(dependencias), estado, vistoEm, agora);
    return this.ler(canal, episodio)!;
  }

  marcarVista(canal: string, episodio: string): InvalidacaoTimeline | null {
    this.db.prepare('UPDATE morph_timeline_invalidacoes SET visto_em = ?, atualizado_em = ? WHERE canal = ? AND episodio = ?')
      .run(new Date().toISOString(), new Date().toISOString(), canal, episodio);
    return this.ler(canal, episodio);
  }
}
