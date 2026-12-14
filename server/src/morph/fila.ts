import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { EstadoJobRender, JobRender, LogRender, RelatorioArquivo, SaidaRender } from '../../../shared/morph.js';
import { transacao } from '../banco.js';
import { canonico, chaveJob, problemasDoRelatorio } from './validacao.js';
import { ehVertical, problemasEntradasVertical } from './vertical.js';
import { validarEditorSnapshot } from './editor-contract.js';

export { canonico, chaveJob, problemasDoRelatorio } from './validacao.js';

/** Erro com código HTTP: o rótulo `codigo` é o que o executor usa para decidir (409 = pare, perdeu o lease). */
export class ErroFila extends Error {
  constructor(readonly status: number, readonly codigo: string, mensagem: string) { super(mensagem); }
}

export interface OpcoesFila {
  /** Duração do lease sem heartbeat. */
  leaseMs?: number;
  maxTentativas?: number;
  /** Espera depois da tentativa n: min(base × 2^(n-1), máximo). */
  backoffBaseMs?: number;
  backoffMaxMs?: number;
  agora?: () => number;
}

interface Linha {
  id: string; chave: string; etapa: string; entradas: string; estado: EstadoJobRender; tentativas: number; max_tentativas: number;
  proxima_em: number; executor: string | null; cerca: number; lease_expira: number | null; progresso: number;
  mensagem: string | null; erro: string | null; saida: string | null; criado: number; atualizado: number;
}

export class FilaRender {
  readonly leaseMs: number;
  readonly maxTentativas: number;
  readonly backoffBaseMs: number;
  readonly backoffMaxMs: number;
  agora: () => number;

  constructor(private readonly db: DatabaseSync, opcoes: OpcoesFila = {}) {
    this.leaseMs = opcoes.leaseMs ?? 90_000;
    this.maxTentativas = opcoes.maxTentativas ?? 5;
    this.backoffBaseMs = opcoes.backoffBaseMs ?? 30_000;
    this.backoffMaxMs = opcoes.backoffMaxMs ?? 10 * 60_000;
    this.agora = opcoes.agora ?? Date.now;
    db.exec(`
      CREATE TABLE IF NOT EXISTS render_job (
        id TEXT PRIMARY KEY, chave TEXT NOT NULL, etapa TEXT NOT NULL, entradas TEXT NOT NULL,
        estado TEXT NOT NULL, tentativas INTEGER NOT NULL DEFAULT 0, max_tentativas INTEGER NOT NULL,
        proxima_em INTEGER NOT NULL DEFAULT 0, executor TEXT, cerca INTEGER NOT NULL DEFAULT 0, lease_expira INTEGER,
        progresso REAL NOT NULL DEFAULT 0, mensagem TEXT, erro TEXT, saida TEXT, saida_caminho TEXT,
        criado INTEGER NOT NULL, atualizado INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS render_job_chave ON render_job(chave);
      CREATE UNIQUE INDEX IF NOT EXISTS render_job_saida ON render_job(saida_caminho) WHERE saida_caminho IS NOT NULL;
      CREATE INDEX IF NOT EXISTS render_job_estado ON render_job(estado, proxima_em);
      CREATE TABLE IF NOT EXISTS render_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT, job_id TEXT NOT NULL, em INTEGER NOT NULL, nivel TEXT NOT NULL, texto TEXT NOT NULL, cerca INTEGER
      );
      CREATE INDEX IF NOT EXISTS render_log_job ON render_log(job_id, id);
    `);
  }

  backoff(tentativas: number): number {
    return Math.min(this.backoffBaseMs * 2 ** Math.max(0, tentativas - 1), this.backoffMaxMs);
  }

  private iso(ms: number | null): string | null { return ms === null ? null : new Date(ms).toISOString(); }

  private paraJob(l: Linha): JobRender {
    return {
      id: l.id, chave: l.chave, etapa: l.etapa, entradas: JSON.parse(l.entradas), estado: l.estado, tentativas: l.tentativas,
      max_tentativas: l.max_tentativas, proxima_em: l.estado === 'pendente' && l.proxima_em > 0 ? this.iso(l.proxima_em) : null,
      executor: l.executor, cerca: l.cerca, lease_expira_em: l.estado === 'executando' ? this.iso(l.lease_expira) : null,
      progresso: l.progresso, mensagem: l.mensagem, erro: l.erro, saida: l.saida ? JSON.parse(l.saida) as SaidaRender : null,
      criado_em: this.iso(l.criado)!, atualizado_em: this.iso(l.atualizado)!,
    };
  }

  private linha(id: string): Linha {
    const l = this.db.prepare('SELECT * FROM render_job WHERE id = ?').get(id) as Linha | undefined;
    if (!l) throw new ErroFila(404, 'nao_encontrado', 'Job de render inexistente.');
    return l;
  }

  private anotar(id: string, nivel: LogRender['nivel'], texto: string, cerca: number | null = null): void {
    this.db.prepare('INSERT INTO render_log (job_id, em, nivel, texto, cerca) VALUES (?, ?, ?, ?, ?)').run(id, this.agora(), nivel, texto.slice(0, 2000), cerca);
    this.db.prepare('DELETE FROM render_log WHERE job_id = ? AND id <= (SELECT id FROM render_log WHERE job_id = ? ORDER BY id DESC LIMIT 1 OFFSET 1000)').run(id, id);
  }

  /** Mesma etapa e mesmas entradas = mesmo job (idempotência); nunca duplica nem sobrescreve. */
  enfileirar(etapa: string, entradas: Record<string, unknown>): { job: JobRender; reaproveitado: boolean } {
    if (typeof etapa !== 'string' || !/^[a-z][a-z0-9_]{0,40}$/.test(etapa)) throw new ErroFila(400, 'invalido', 'Etapa inválida.');
    if (!entradas || typeof entradas !== 'object' || Array.isArray(entradas) || canonico(entradas).length > (etapa === 'editor' ? 2_100_000 : 20_000)) {
      throw new ErroFila(400, 'invalido', 'Entradas inválidas.');
    }
    if (etapa === 'editor') {
      try { validarEditorSnapshot(entradas.editor); }
      catch (erro) {
        const e = erro as Error & { status?: number; codigo?: string };
        throw new ErroFila(e.status ?? 400, e.codigo ?? 'editor_invalido', e.message);
      }
    }
    if (ehVertical(entradas)) {
      const problemas = problemasEntradasVertical(entradas);
      if (etapa !== 'render') problemas.unshift('o perfil 9:16 só existe na etapa render');
      if (problemas.length) throw new ErroFila(400, 'invalido', `Entradas do perfil 9:16 inválidas: ${problemas.join('; ')}.`);
    }
    const chave = chaveJob(etapa, entradas);
    return transacao(this.db, () => {
      const existente = this.db.prepare('SELECT * FROM render_job WHERE chave = ?').get(chave) as Linha | undefined;
      if (existente) return { job: this.paraJob(existente), reaproveitado: true };
      const id = randomUUID();
      const t = this.agora();
      this.db.prepare(`INSERT INTO render_job (id, chave, etapa, entradas, estado, max_tentativas, criado, atualizado)
        VALUES (?, ?, ?, ?, 'pendente', ?, ?, ?)`).run(id, chave, etapa, canonico(entradas), this.maxTentativas, t, t);
      this.anotar(id, 'info', 'Job enfileirado.');
      return { job: this.paraJob(this.linha(id)), reaproveitado: false };
    });
  }

  obter(id: string): JobRender { this.expirar(); return this.paraJob(this.linha(id)); }

  listar(limite = 100): JobRender[] {
    this.expirar();
    return (this.db.prepare('SELECT * FROM render_job ORDER BY criado DESC, rowid DESC LIMIT ?').all(limite) as unknown as Linha[]).map(l => this.paraJob(l));
  }

  logs(id: string, limite = 200): LogRender[] {
    this.linha(id);
    const linhas = this.db.prepare('SELECT * FROM render_log WHERE job_id = ? ORDER BY id DESC LIMIT ?').all(id, limite) as unknown as
      { id: number; job_id: string; em: number; nivel: LogRender['nivel']; texto: string; cerca: number | null }[];
    return linhas.reverse().map(l => ({ id: l.id, job_id: l.job_id, em: this.iso(l.em)!, nivel: l.nivel, texto: l.texto, cerca: l.cerca }));
  }

  /** Há job que um executor pode pegar agora? É o que decide se vale ligar o SamPC. */
  temTrabalho(): boolean {
    this.expirar();
    return this.db.prepare("SELECT 1 FROM render_job WHERE estado = 'pendente' AND proxima_em <= ? LIMIT 1").get(this.agora()) !== undefined;
  }

  /** Quando o próximo job pendente fica elegível (ms desde a época), ou null. */
  proximaElegibilidade(): number | null {
    const l = this.db.prepare("SELECT MIN(proxima_em) AS t FROM render_job WHERE estado = 'pendente'").get() as { t: number | null };
    return l.t;
  }

  /**
   * Lease vencido: o job volta para a fila com backoff, ou falha de vez ao esgotar as tentativas.
   * Chamado antes de qualquer leitura ou escrita, então um executor atrasado nunca encontra o lease "meio vivo".
   */
  expirar(): number {
    const agora = this.agora();
    const vencidos = this.db.prepare("SELECT * FROM render_job WHERE estado = 'executando' AND lease_expira <= ?").all(agora) as unknown as Linha[];
    for (const l of vencidos) {
      transacao(this.db, () => {
        const atual = this.db.prepare("SELECT * FROM render_job WHERE id = ? AND estado = 'executando' AND lease_expira <= ?").get(l.id, agora) as Linha | undefined;
        if (atual) this.registrarFalha(atual, `Lease do executor ${atual.executor} expirou sem heartbeat (cerca ${atual.cerca}).`, false, atual.lease_expira ?? agora);
      });
    }
    return vencidos.length;
  }

  /** `base`: de onde conta o backoff (no lease vencido, é o instante em que o lease venceu, não o da detecção). */
  private registrarFalha(l: Linha, motivo: string, definitivo: boolean, base = this.agora()): void {
    const t = this.agora();
    const esgotou = definitivo || l.tentativas >= l.max_tentativas;
    if (esgotou) {
      this.db.prepare("UPDATE render_job SET estado = 'falhou', erro = ?, executor = NULL, lease_expira = NULL, atualizado = ? WHERE id = ?").run(motivo.slice(0, 500), t, l.id);
      this.anotar(l.id, 'erro', `${motivo} Sem novas tentativas (${l.tentativas}/${l.max_tentativas}).`, l.cerca);
    } else {
      const espera = this.backoff(l.tentativas);
      this.db.prepare("UPDATE render_job SET estado = 'pendente', erro = ?, executor = NULL, lease_expira = NULL, proxima_em = ?, atualizado = ? WHERE id = ?")
        .run(motivo.slice(0, 500), base + espera, t, l.id);
      this.anotar(l.id, 'aviso', `${motivo} Nova tentativa em ${Math.round(espera / 1000)} s (${l.tentativas}/${l.max_tentativas}).`, l.cerca);
    }
  }

  /** Entrega o job mais antigo elegível e abre um lease novo, com cerca maior que todas as anteriores. */
  reivindicar(executor: string): { job: JobRender; cerca: number } | null {
    if (typeof executor !== 'string' || !/^[A-Za-z0-9._-]{1,64}$/.test(executor)) throw new ErroFila(400, 'invalido', 'Nome de executor inválido.');
    this.expirar();
    return transacao(this.db, () => {
      const t = this.agora();
      const l = this.db.prepare("SELECT * FROM render_job WHERE estado = 'pendente' AND proxima_em <= ? ORDER BY criado, rowid LIMIT 1").get(t) as Linha | undefined;
      if (!l) return null;
      const cerca = l.cerca + 1;
      this.db.prepare(`UPDATE render_job SET estado = 'executando', executor = ?, cerca = ?, tentativas = tentativas + 1, lease_expira = ?,
        progresso = 0, mensagem = NULL, atualizado = ? WHERE id = ?`).run(executor, cerca, t + this.leaseMs, t, l.id);
      this.anotar(l.id, 'info', `Reivindicado por ${executor} (cerca ${cerca}, tentativa ${l.tentativas + 1}/${l.max_tentativas}).`, cerca);
      return { job: this.paraJob(this.linha(l.id)), cerca };
    });
  }

  /** Só o dono do lease vivo e com a cerca atual passa; qualquer outro recebe 409. */
  private exigirLease(id: string, cerca: unknown): Linha {
    const l = this.linha(id);
    if (l.estado === 'cancelado' && l.cerca === cerca) throw new ErroFila(409, 'cancelado', 'O job foi cancelado.');
    if (l.estado !== 'executando' || !Number.isSafeInteger(cerca) || l.cerca !== cerca || (l.lease_expira ?? 0) <= this.agora()) {
      throw new ErroFila(409, 'lease_perdido', 'Este executor não tem mais o lease do job.');
    }
    return l;
  }

  /** Checks the current fencing token and the immutable editor allowlist before serving one asset blob. */
  validarAssetEditor(id: string, cerca: unknown, assetId: string, sha256: string): void {
    this.expirar();
    const l = this.exigirLease(id, cerca);
    const entradas = JSON.parse(l.entradas) as { editor?: { assets?: { id: string; sha256: string }[] } };
    if (l.etapa !== 'editor' || !entradas.editor?.assets?.some(a => a.id === assetId && a.sha256 === sha256)) {
      throw new ErroFila(403, 'asset_nao_allowlisted', 'Asset não pertence ao snapshot deste job.');
    }
  }

  heartbeat(id: string, cerca: unknown, progresso?: unknown, mensagem?: unknown): { lease_expira_em: string } {
    this.expirar();
    return transacao(this.db, () => {
      const l = this.exigirLease(id, cerca);
      const t = this.agora();
      const p = typeof progresso === 'number' && Number.isFinite(progresso) ? Math.min(1, Math.max(0, progresso)) : l.progresso;
      const m = typeof mensagem === 'string' ? mensagem.slice(0, 300) : l.mensagem;
      this.db.prepare('UPDATE render_job SET lease_expira = ?, progresso = ?, mensagem = ?, atualizado = ? WHERE id = ?').run(t + this.leaseMs, p, m, t, id);
      return { lease_expira_em: this.iso(t + this.leaseMs)! };
    });
  }

  registrar(id: string, cerca: unknown, texto: unknown, nivel: unknown = 'info'): void {
    if (typeof texto !== 'string' || !texto.trim()) throw new ErroFila(400, 'invalido', 'Texto de log obrigatório.');
    this.expirar();
    transacao(this.db, () => {
      this.exigirLease(id, cerca);
      this.anotar(id, nivel === 'erro' || nivel === 'aviso' ? nivel : 'info', texto, cerca as number);
    });
  }

  /** O arquivo só fica disponível aqui, depois de o relatório passar na política de validação. */
  concluir(id: string, cerca: unknown, relatorio: unknown, executor?: string): JobRender {
    this.expirar();
    return transacao(this.db, () => {
      const l = this.exigirLease(id, cerca);
      const r = (relatorio ?? {}) as RelatorioArquivo;
      const problemas = problemasDoRelatorio(r, JSON.parse(l.entradas));
      if (!problemas.length) {
        const duplicado = this.db.prepare('SELECT id FROM render_job WHERE saida_caminho = ?').get(r.caminho) as { id: string } | undefined;
        if (duplicado) problemas.push('o arquivo já pertence a outro job (nunca sobrescreve master nem revisão)');
      }
      if (problemas.length) {
        this.registrarFalha(l, `Validação do arquivo reprovou: ${problemas.join('; ')}.`, false);
        return this.paraJob(this.linha(id));
      }
      const t = this.agora();
      const saida: SaidaRender = {
        nome: r.nome, caminho: r.caminho, bytes: r.bytes, sha256: r.sha256, duracao_s: r.duracao_s, streams: r.streams,
        volume_medio_db: r.volume_medio_db, executor: l.executor ?? executor ?? 'desconhecido', validado_em: this.iso(t)!,
      };
      this.db.prepare(`UPDATE render_job SET estado = 'concluido', saida = ?, saida_caminho = ?, progresso = 1, erro = NULL,
        executor = NULL, lease_expira = NULL, atualizado = ? WHERE id = ?`).run(JSON.stringify(saida), r.caminho, t, id);
      this.anotar(id, 'info', `Arquivo validado e disponível: ${r.nome} (${r.sha256.slice(0, 12)}).`, l.cerca);
      return this.paraJob(this.linha(id));
    });
  }

  /** Falha informada pelo executor: tenta de novo com backoff, ou desiste ao esgotar as tentativas (ou se for definitiva). */
  falhar(id: string, cerca: unknown, erro: unknown, definitivo = false): JobRender {
    this.expirar();
    return transacao(this.db, () => {
      const l = this.exigirLease(id, cerca);
      this.registrarFalha(l, typeof erro === 'string' && erro.trim() ? erro : 'O executor informou falha.', definitivo === true);
      return this.paraJob(this.linha(id));
    });
  }

  cancelar(id: string): JobRender {
    return transacao(this.db, () => {
      const l = this.linha(id);
      if (l.estado === 'concluido' || l.estado === 'falhou' || l.estado === 'cancelado') throw new ErroFila(409, 'estado', `O job já está ${l.estado}.`);
      this.db.prepare("UPDATE render_job SET estado = 'cancelado', executor = NULL, lease_expira = NULL, atualizado = ? WHERE id = ?").run(this.agora(), id);
      this.anotar(id, 'aviso', 'Job cancelado.', l.cerca);
      return this.paraJob(this.linha(id));
    });
  }

  /** Falhou ou foi cancelado: volta para a fila com as tentativas zeradas (a cerca continua crescendo). */
  retentar(id: string): JobRender {
    return transacao(this.db, () => {
      const l = this.linha(id);
      if (l.estado !== 'falhou' && l.estado !== 'cancelado') throw new ErroFila(409, 'estado', 'Só job que falhou ou foi cancelado volta para a fila.');
      this.db.prepare("UPDATE render_job SET estado = 'pendente', tentativas = 0, proxima_em = 0, erro = NULL, atualizado = ? WHERE id = ?").run(this.agora(), id);
      this.anotar(id, 'info', 'Job devolvido à fila.', l.cerca);
      return this.paraJob(this.linha(id));
    });
  }
}
