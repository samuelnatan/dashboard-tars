import type { DatabaseSync } from 'node:sqlite';
import type { JobRender, RecebidoRender } from '../../../../shared/morph.js';
import type { EntradaBiblioteca } from '../../../../shared/morph-biblioteca.js';
import { problemasDoRelatorio } from '../validacao.js';

/** O que a Creative Library precisa da Render Farm: enfileirar, listar e saber o que o recebedor já trouxe. */
export interface FarmaDeAmostras {
  enfileirar(etapa: string, entradas: Record<string, unknown>): { job: JobRender; reaproveitado: boolean };
  listar(limite?: number): JobRender[];
  recebido(jobId: string): RecebidoRender | null;
  /** Os dados oficiais do catálogo existem no root efetivo do executor? Ausente = o ambiente não precisa dessa conferência. */
  conferirCatalogo?(estilos: readonly string[]): Promise<{ ok: boolean; problemas: string[] }>;
}

export type TipoAmostra = 'animada' | 'estatica';
export const tiposAmostra: readonly TipoAmostra[] = ['animada', 'estatica'];

export interface AmostraRegistrada {
  tipo: TipoAmostra;
  jobId: string;
  sha256: string;
  /** Caminho relativo dentro do armazenamento do recebedor, nunca um caminho absoluto do host. */
  caminho: string;
  nome: string;
  bytes: number;
  /** Resumo do ffprobe feito no executor (codec, dimensões, duração). */
  tecnico: { duracao_s: number; streams: { tipo: string; codec: string; largura?: number; altura?: number; fps?: number }[]; volume_medio_db: number | null };
  registradaEm: string;
}

export interface VerificacaoVisual { resultado: 'aprovada' | 'reprovada'; autor: string; observacao: string; shaAnimada: string; shaEstatica: string; registradaEm: string }
export interface FalhaDeRender { tipo: TipoAmostra; jobId: string; erro: string; registradaEm: string }

export interface SituacaoAmostras {
  animada: AmostraRegistrada | null;
  estatica: AmostraRegistrada | null;
  visual: VerificacaoVisual | null;
  falhas: FalhaDeRender[];
  /** Estado funcional por render: as duas amostras recebidas e conferidas, e a verificação visual aprovada sobre elas. */
  funcional: boolean;
}

export class ErroAmostras extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

/** Id do pacote no motor a partir do id do catálogo (`estilo:<pacote>`). */
export const pacoteDoId = (id: string): string => id.replace(/^estilo:/, '');

/**
 * Amostras reais por estilo: o arquivo fica fora do git no executor e no armazenamento do recebedor; a Creative Library guarda só o
 * hash, o resumo do ffprobe e a verificação visual. Sem amostra recebida e verificada, o estilo nunca é funcional.
 */
export class Amostras {
  constructor(private readonly db: DatabaseSync, private readonly farm: () => FarmaDeAmostras | null, private readonly agora: () => string = () => new Date().toISOString()) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS morph_biblioteca_amostra (
        estilo_id TEXT NOT NULL, tipo TEXT NOT NULL, job_id TEXT NOT NULL, sha256 TEXT NOT NULL, nome TEXT NOT NULL, caminho TEXT NOT NULL DEFAULT '', bytes INTEGER NOT NULL,
        tecnico TEXT NOT NULL, registrada_em TEXT NOT NULL, PRIMARY KEY (estilo_id, tipo));
      CREATE TABLE IF NOT EXISTS morph_biblioteca_visual (
        estilo_id TEXT PRIMARY KEY, resultado TEXT NOT NULL, autor TEXT NOT NULL, observacao TEXT NOT NULL,
        sha_animada TEXT NOT NULL, sha_estatica TEXT NOT NULL, registrada_em TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_biblioteca_falha (
        estilo_id TEXT NOT NULL, tipo TEXT NOT NULL, job_id TEXT NOT NULL, erro TEXT NOT NULL, registrada_em TEXT NOT NULL, PRIMARY KEY (estilo_id, tipo));`);
    try { db.exec("ALTER TABLE morph_biblioteca_amostra ADD COLUMN caminho TEXT NOT NULL DEFAULT ''"); } catch { /* coluna já existe */ }
  }

  private farmaOu(): FarmaDeAmostras {
    const f = this.farm();
    if (!f) throw new ErroAmostras(503, 'A Render Farm não está disponível.');
    return f;
  }

  situacao(id: string): SituacaoAmostras {
    const linhas = this.db.prepare('SELECT * FROM morph_biblioteca_amostra WHERE estilo_id = ?').all(id) as unknown as
      { tipo: TipoAmostra; job_id: string; sha256: string; nome: string; caminho: string; bytes: number; tecnico: string; registrada_em: string }[];
    const por = (t: TipoAmostra): AmostraRegistrada | null => {
      const l = linhas.find(x => x.tipo === t);
      return l ? { tipo: t, jobId: l.job_id, sha256: l.sha256, nome: l.nome, caminho: l.caminho, bytes: l.bytes, tecnico: JSON.parse(l.tecnico), registradaEm: l.registrada_em } : null;
    };
    const animada = por('animada'), estatica = por('estatica');
    const v = this.db.prepare('SELECT * FROM morph_biblioteca_visual WHERE estilo_id = ?').get(id) as unknown as
      { resultado: 'aprovada' | 'reprovada'; autor: string; observacao: string; sha_animada: string; sha_estatica: string; registrada_em: string } | undefined;
    const visual: VerificacaoVisual | null = v ? { resultado: v.resultado, autor: v.autor, observacao: v.observacao, shaAnimada: v.sha_animada, shaEstatica: v.sha_estatica, registradaEm: v.registrada_em } : null;
    const falhas = (this.db.prepare('SELECT * FROM morph_biblioteca_falha WHERE estilo_id = ? ORDER BY tipo').all(id) as unknown as
      { tipo: TipoAmostra; job_id: string; erro: string; registrada_em: string }[]).map(f => ({ tipo: f.tipo, jobId: f.job_id, erro: f.erro, registradaEm: f.registrada_em }));
    // A verificação só vale sobre as amostras exatas que ela viu: amostra nova (hash diferente) pede nova verificação.
    const funcional = !!animada && !!estatica && visual?.resultado === 'aprovada' && visual.shaAnimada === animada.sha256 && visual.shaEstatica === estatica.sha256;
    return { animada, estatica, visual, falhas, funcional };
  }

  /** Enfileira as duas amostras (animada e estática) de cada estilo de pacote disponível. Idempotente: repetir devolve os mesmos jobs. */
  async gerar(entradas: EntradaBiblioteca[]): Promise<{ estilo: string; jobs: { tipo: TipoAmostra; jobId: string; estado: string; reaproveitado: boolean }[] }[]> {
    const farm = this.farmaOu();
    for (const e of entradas) {
      if (e.tipo !== 'estilo' || e.formato !== 'pacote-motion') throw new ErroAmostras(422, `${e.id} n\u00e3o \u00e9 um pacote de motion do motor.`);
      if (e.disponibilidade !== 'disponivel') throw new ErroAmostras(409, `${e.id} est\u00e1 indispon\u00edvel (travado pela vers\u00e3o paga): n\u00e3o \u00e9 renderizado.`);
      if (e.estado === 'falhou' || e.estado === 'incompativel') throw new ErroAmostras(409, `${e.id} est\u00e1 ${e.estado} na confer\u00eancia estrutural: nada a renderizar.`);
    }
    // Fail-fast: sem os pacotes e o catálogo no root efetivo do executor, nenhum job é aceito (OCE-64).
    if (farm.conferirCatalogo) {
      let c: { ok: boolean; problemas: string[] };
      try { c = await farm.conferirCatalogo(entradas.map(e => pacoteDoId(e.id))); }
      catch (erro) { throw new ErroAmostras(503, `Não foi possível conferir o catálogo no executor; nenhum job foi enfileirado: ${(erro as Error).message}`.slice(0, 400)); }
      if (!c.ok) throw new ErroAmostras(409, `Catálogo de motion ausente ou incompleto no executor; nenhum job foi enfileirado: ${c.problemas.join(' ')}`.slice(0, 600));
    }
    const saida = [];
    for (const e of entradas) {
      const jobs = tiposAmostra.map(tipo => {
        const r = farm.enfileirar('amostra', { estilo: pacoteDoId(e.id), tipo, sem_audio: true, duracao_min_s: 2 });
        return { tipo, jobId: r.job.id, estado: r.job.estado, reaproveitado: r.reaproveitado };
      });
      saida.push({ estilo: e.id, jobs });
    }
    return saida;
  }

  /** Registra as amostras já recebidas (e as falhas definitivas) olhando os jobs `amostra` da fila. Idempotente. */
  sincronizar(): { registradas: number; falhas: number } {
    const farm = this.farmaOu();
    let registradas = 0, falhas = 0;
    for (const job of farm.listar(500).reverse()) { // do mais antigo ao mais novo: o mais novo vence
      if (job.etapa !== 'amostra') continue;
      const estilo = String((job.entradas as { estilo?: unknown }).estilo ?? '');
      const tipo = (job.entradas as { tipo?: unknown }).tipo;
      if (!estilo || (tipo !== 'animada' && tipo !== 'estatica')) continue;
      const id = `estilo:${estilo}`;
      if (job.estado === 'falhou') {
        this.db.prepare('INSERT INTO morph_biblioteca_falha (estilo_id, tipo, job_id, erro, registrada_em) VALUES (?, ?, ?, ?, ?) ON CONFLICT(estilo_id, tipo) DO UPDATE SET job_id = excluded.job_id, erro = excluded.erro, registrada_em = excluded.registrada_em')
          .run(id, tipo, job.id, (job.erro ?? 'falhou').slice(0, 400), this.agora());
        falhas++;
        continue;
      }
      if (job.estado !== 'concluido' || !job.saida) continue;
      const rec = farm.recebido(job.id);
      if (!rec) continue; // só vale depois de recebida e conferida pelo recebedor
      if (rec.sha256 !== job.saida.sha256) continue;
      if (problemasDoRelatorio(job.saida, job.entradas).length) continue;
      const atual = this.db.prepare('SELECT sha256 FROM morph_biblioteca_amostra WHERE estilo_id = ? AND tipo = ?').get(id, tipo) as { sha256: string } | undefined;
      if (atual?.sha256 === rec.sha256) continue;
      const tecnico = { duracao_s: job.saida.duracao_s, streams: job.saida.streams, volume_medio_db: job.saida.volume_medio_db };
      this.db.prepare('INSERT INTO morph_biblioteca_amostra (estilo_id, tipo, job_id, sha256, nome, caminho, bytes, tecnico, registrada_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(estilo_id, tipo) DO UPDATE SET job_id = excluded.job_id, sha256 = excluded.sha256, nome = excluded.nome, caminho = excluded.caminho, bytes = excluded.bytes, tecnico = excluded.tecnico, registrada_em = excluded.registrada_em')
        .run(id, tipo, job.id, rec.sha256, rec.nome, rec.caminho, rec.bytes, JSON.stringify(tecnico), this.agora());
      this.db.prepare('DELETE FROM morph_biblioteca_falha WHERE estilo_id = ? AND tipo = ?').run(id, tipo);
      registradas++;
    }
    return { registradas, falhas };
  }

  /** QA técnico (ffprobe) já vem da amostra; aqui entra a verificação visual, feita por pessoa ou revisor, sobre os hashes exatos. */
  verificarVisual(id: string, resultado: unknown, autor: unknown, observacao: unknown): VerificacaoVisual {
    const s = this.situacao(id);
    if (!s.animada || !s.estatica) throw new ErroAmostras(409, 'A verificação visual exige as duas amostras (animada e estática) recebidas.');
    if (resultado !== 'aprovada' && resultado !== 'reprovada') throw new ErroAmostras(400, 'Resultado deve ser aprovada ou reprovada.');
    if (typeof autor !== 'string' || !autor.trim() || autor.length > 120) throw new ErroAmostras(400, 'Informe quem verificou.');
    if (typeof observacao !== 'string' || !observacao.trim() || observacao.length > 1000) throw new ErroAmostras(400, 'Descreva o que foi visto (até 1000 caracteres).');
    this.db.prepare('INSERT INTO morph_biblioteca_visual (estilo_id, resultado, autor, observacao, sha_animada, sha_estatica, registrada_em) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(estilo_id) DO UPDATE SET resultado = excluded.resultado, autor = excluded.autor, observacao = excluded.observacao, sha_animada = excluded.sha_animada, sha_estatica = excluded.sha_estatica, registrada_em = excluded.registrada_em')
      .run(id, resultado, autor.trim(), observacao.trim(), s.animada.sha256, s.estatica.sha256, this.agora());
    return this.situacao(id).visual!;
  }
}
