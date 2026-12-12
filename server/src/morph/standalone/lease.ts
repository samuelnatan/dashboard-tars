import type { DatabaseSync } from 'node:sqlite';
import { transacao } from '../../banco.js';

export type Executor = 'orca' | 'codex' | 'claude' | 'antigravity';

export interface Lease { videoId: string; etapa: string; executor: Executor; token: number; expiraEm: number }

export class LeaseNegado extends Error {
  readonly codigo = 'lease_negado';
  constructor(mensagem: string) { super(mensagem); }
}

export interface TrocaRegistrada {
  em: string; videoId: string; etapa: string; de: Executor | null; para: Executor; token: number; motivo: string; reconciliada: boolean; resumo: string | null;
}

/**
 * Lease de executor por etapa de vídeo. Um dono por vez, com token crescente (fencing): quem perdeu o lease não consegue confirmar
 * resultado, então uma etapa nunca é concluída (nem gravada) duas vezes. Só etapas pré-autorizadas, reversíveis, trocam de dono.
 */
export class Leases {
  constructor(private readonly db: DatabaseSync, private readonly agora: () => number = Date.now, readonly ttlMs = 15 * 60_000) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS morph_lease (video_id TEXT NOT NULL, etapa TEXT NOT NULL, executor TEXT NOT NULL, token INTEGER NOT NULL, expira_em INTEGER NOT NULL,
        estado TEXT NOT NULL, PRIMARY KEY (video_id, etapa));
      CREATE TABLE IF NOT EXISTS morph_troca (id INTEGER PRIMARY KEY AUTOINCREMENT, em TEXT NOT NULL, video_id TEXT NOT NULL, etapa TEXT NOT NULL,
        de_executor TEXT, para_executor TEXT NOT NULL, token INTEGER NOT NULL, motivo TEXT NOT NULL, reconciliada INTEGER NOT NULL DEFAULT 0, resumo TEXT, tentativas INTEGER NOT NULL DEFAULT 0);
    `);
  }

  atual(videoId: string, etapa: string): (Lease & { estado: string }) | null {
    const l = this.db.prepare('SELECT executor, token, expira_em, estado FROM morph_lease WHERE video_id = ? AND etapa = ?').get(videoId, etapa) as { executor: Executor; token: number; expira_em: number; estado: string } | undefined;
    return l ? { videoId, etapa, executor: l.executor, token: l.token, expiraEm: l.expira_em, estado: l.estado } : null;
  }

  /** O dono atual está vivo (lease ativo e dentro do prazo). */
  vivo(videoId: string, etapa: string): boolean {
    const l = this.atual(videoId, etapa);
    return !!l && l.estado === 'ativo' && l.expiraEm > this.agora();
  }

  /**
   * Pega o lease. Sem dono, ou com dono liberado/expirado, entra o novo. Com dono vivo de outro executor, recusa.
   * Trocar de executor (havia dono anterior) só vale com `troca.autorizada`; fica no log com o motivo.
   */
  adquirir(videoId: string, etapa: string, executor: Executor, troca: { autorizada: boolean; motivo: string } = { autorizada: true, motivo: 'primeiro dono' }): Lease {
    return transacao(this.db, () => {
      const l = this.atual(videoId, etapa);
      const agora = this.agora();
      if (l && l.estado === 'concluido') throw new LeaseNegado('A etapa já foi concluída: não executa de novo.');
      if (l && l.estado === 'ativo' && l.expiraEm > agora && l.executor !== executor) throw new LeaseNegado(`A etapa tem dono vivo (${l.executor}). Espere o lease vencer ou ser liberado.`);
      const trocou = !!l && l.executor !== executor;
      if (trocou && !troca.autorizada) throw new LeaseNegado('Trocar de executor nesta etapa não está pré-autorizado.');
      const token = (l?.token ?? 0) + 1;
      const expiraEm = agora + this.ttlMs;
      this.db.prepare(`INSERT INTO morph_lease (video_id, etapa, executor, token, expira_em, estado) VALUES (?,?,?,?,?, 'ativo')
        ON CONFLICT(video_id, etapa) DO UPDATE SET executor = excluded.executor, token = excluded.token, expira_em = excluded.expira_em, estado = 'ativo'`)
        .run(videoId, etapa, executor, token, expiraEm);
      this.db.prepare('INSERT INTO morph_troca (em, video_id, etapa, de_executor, para_executor, token, motivo) VALUES (?,?,?,?,?,?,?)')
        .run(new Date(agora).toISOString(), videoId, etapa, l?.executor ?? null, executor, token, trocou ? troca.motivo : (l ? 'mesmo executor, novo lease' : troca.motivo));
      return { videoId, etapa, executor, token, expiraEm };
    });
  }

  /** Renova só quem ainda é o dono (mesmo executor e token) e ainda dentro do prazo: lease vencido não ressuscita. */
  renovar(videoId: string, etapa: string, executor: Executor, token: number): boolean {
    const r = this.db.prepare("UPDATE morph_lease SET expira_em = ? WHERE video_id = ? AND etapa = ? AND executor = ? AND token = ? AND estado = 'ativo' AND expira_em > ?")
      .run(this.agora() + this.ttlMs, videoId, etapa, executor, token, this.agora());
    return Number(r.changes) === 1;
  }

  /** Confirma o resultado. Só o dono do token atual, dentro do prazo, e só uma vez: duplicata, vencido e executor antigo recebem false. */
  concluir(videoId: string, etapa: string, executor: Executor, token: number): boolean {
    const r = this.db.prepare("UPDATE morph_lease SET estado = 'concluido' WHERE video_id = ? AND etapa = ? AND executor = ? AND token = ? AND estado = 'ativo' AND expira_em > ?")
      .run(videoId, etapa, executor, token, this.agora());
    return Number(r.changes) === 1;
  }

  /** O executor desiste (falha ou cancelamento): o lease fica liberado para outro. */
  liberar(videoId: string, etapa: string, executor: Executor, token: number): boolean {
    const r = this.db.prepare("UPDATE morph_lease SET estado = 'liberado' WHERE video_id = ? AND etapa = ? AND executor = ? AND token = ? AND estado = 'ativo'")
      .run(videoId, etapa, executor, token);
    return Number(r.changes) === 1;
  }

  /** O lease é desta execução agora? (mesmo executor e token, ativo e dentro do prazo) */
  eDono(videoId: string, etapa: string, executor: Executor, token: number): boolean {
    const l = this.atual(videoId, etapa);
    return !!l && l.executor === executor && l.token === token && l.estado === 'ativo' && l.expiraEm > this.agora();
  }

  /** Reabre uma etapa concluída (refazer de propósito). O token continua crescendo. */
  reabrir(videoId: string, etapa: string): void {
    this.db.prepare("UPDATE morph_lease SET estado = 'liberado' WHERE video_id = ? AND etapa = ? AND estado = 'concluido'").run(videoId, etapa);
  }

  trocas(videoId?: string): TrocaRegistrada[] {
    const linhas = (videoId
      ? this.db.prepare('SELECT * FROM morph_troca WHERE video_id = ? ORDER BY id').all(videoId)
      : this.db.prepare('SELECT * FROM morph_troca ORDER BY id').all()) as unknown as { em: string; video_id: string; etapa: string; de_executor: Executor | null; para_executor: Executor; token: number; motivo: string; reconciliada: number; resumo: string | null }[];
    return linhas.map(l => ({ em: l.em, videoId: l.video_id, etapa: l.etapa, de: l.de_executor, para: l.para_executor, token: l.token, motivo: l.motivo, reconciliada: l.reconciliada === 1, resumo: l.resumo }));
  }

  /** Contingência a reconciliar: execuções feitas por CLI direta enquanto o Orca estava fora. */
  pendentesDeReconciliacao(): (TrocaRegistrada & { id: number })[] {
    return (this.db.prepare("SELECT id, em, video_id, etapa, de_executor, para_executor, token, motivo, resumo FROM morph_troca WHERE reconciliada = 0 AND para_executor != 'orca' AND motivo LIKE 'contingência:%' ORDER BY id").all() as unknown as
      { id: number; em: string; video_id: string; etapa: string; de_executor: Executor | null; para_executor: Executor; token: number; motivo: string; resumo: string | null }[])
      .map(l => ({ id: l.id, em: l.em, videoId: l.video_id, etapa: l.etapa, de: l.de_executor, para: l.para_executor, token: l.token, motivo: l.motivo, reconciliada: false, resumo: l.resumo }));
  }
  registrarResumo(videoId: string, etapa: string, token: number, resumo: string): void {
    this.db.prepare('UPDATE morph_troca SET resumo = ? WHERE video_id = ? AND etapa = ? AND token = ?').run(resumo.slice(0, 2000), videoId, etapa, token);
  }
  /** Conta a tentativa de entrega antes de enviar: a chave não muda entre tentativas, o receptor ignora repetição. */
  contarTentativa(id: number): number {
    this.db.prepare('UPDATE morph_troca SET tentativas = tentativas + 1 WHERE id = ?').run(id);
    return (this.db.prepare('SELECT tentativas FROM morph_troca WHERE id = ?').get(id) as { tentativas: number }).tentativas;
  }
  marcarReconciliada(id: number): void { this.db.prepare('UPDATE morph_troca SET reconciliada = 1 WHERE id = ?').run(id); }
}
