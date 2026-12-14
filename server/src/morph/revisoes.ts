import { randomBytes } from 'node:crypto';
import { copyFile, link, mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { transacao } from '../banco.js';
import { Arquivos, ArquivosErro, blobDeHash } from './arquivos.js';
import { resolverSeguro, sha256Arquivo } from './arquivos-seguranca.js';
import { canonico, resumirDiff, sha256Texto, type AtivoTimeline, type ResumoDiff, type Timeline } from './revisoes-diff.js';

/**
 * Rascunho, revisões imutáveis, comparação e restauração (OCE-67).
 * Conteúdo (revisões e blobs) no TARS-BRAIN; SQLite só com rascunho, índice e aprovações/comentários presos ao hash.
 */
export type Origem = 'MANUAL' | 'IA' | 'RESTAURACAO' | 'IMPORTACAO';
export const origens: readonly Origem[] = ['MANUAL', 'IA', 'RESTAURACAO', 'IMPORTACAO'];

export interface Modelo { etapa: string | null; modelo: string; esforco: string | null }
export interface Revisao {
  contract: 'morph-revisao'; schema_version: 1;
  id: string; seq: number; parentId: string | null; origin: Origem;
  canal: string; episodio: string; autor: string; criadoEm: string; nota: string | null;
  timeline: { sha256: string; bytes: number };
  ativos: AtivoTimeline[];
  resumoDiff: ResumoDiff; diffContra: string | null;
  dnaVersao: string | null; modelos: Modelo[];
  restauradaDe: string | null;
  hash: string;
}
export type RevisaoLida = Revisao & { integra: boolean };

export class RevisoesErro extends Error {
  constructor(readonly status: number, mensagem: string, readonly codigo?: string, readonly extra?: Record<string, unknown>) { super(mensagem); }
}

const SHA = /^[a-f0-9]{64}$/;
const AUTOR = /^[\p{L}\p{N}][\p{L}\p{N} ._@-]{0,59}$/u;
const MAX_TIMELINE = 2_000_000;

export function validarAutor(v: unknown): string {
  if (typeof v !== 'string' || !AUTOR.test(v)) throw new RevisoesErro(400, 'Informe o autor (1 a 60 caracteres). Nada é atribuído a ninguém por padrão.', 'AUTOR_INVALIDO');
  return v;
}

export function validarTimeline(v: unknown): Timeline {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new RevisoesErro(400, 'A timeline deve ser um objeto.', 'TIMELINE_INVALIDA');
  const t = { ...(v as Record<string, unknown>) };
  for (const k of ['cenas', 'clipes', 'audio']) {
    if (t[k] === undefined) continue;
    if (!Array.isArray(t[k])) throw new RevisoesErro(400, `${k} deve ser uma lista.`, 'TIMELINE_INVALIDA');
    const ids = new Set<string>();
    for (const x of t[k] as unknown[]) {
      const id = (x as { id?: unknown } | null)?.id;
      if (typeof id !== 'string' || !id || ids.has(id)) throw new RevisoesErro(400, `${k}: cada item precisa de id único.`, 'TIMELINE_INVALIDA');
      ids.add(id);
    }
  }
  if (t.composicao !== undefined && (!t.composicao || typeof t.composicao !== 'object' || Array.isArray(t.composicao))) throw new RevisoesErro(400, 'composicao deve ser um objeto.', 'TIMELINE_INVALIDA');
  if (t.ativos !== undefined) {
    if (!Array.isArray(t.ativos)) throw new RevisoesErro(400, 'ativos deve ser uma lista.', 'TIMELINE_INVALIDA');
    const vistos = new Set<string>();
    t.ativos = (t.ativos as unknown[]).map(a => {
      const o = a as Record<string, unknown> | null;
      const sha = typeof o?.sha256 === 'string' ? o.sha256.toLowerCase() : '';
      if (typeof o?.id !== 'string' || !o.id || !SHA.test(sha) || vistos.has(o.id)) throw new RevisoesErro(400, 'ativos: cada item precisa de id único e sha256 (64 hex).', 'TIMELINE_INVALIDA');
      vistos.add(o.id);
      return { id: o.id, sha256: sha, papel: typeof o.papel === 'string' ? o.papel : null };
    });
  }
  if (canonico(t).length > MAX_TIMELINE) throw new RevisoesErro(413, 'Timeline grande demais.', 'TIMELINE_GRANDE');
  return t as Timeline;
}


/**
 * Instala `conteudo` em `alvo` sem nunca sobrescrever: grava um temporário e usa link exclusivo.
 * Se o destino já existe (corrida ou blob anterior), o conteúdo existente precisa ter o sha256 esperado; senão, erro.
 */
export async function instalarBlobExclusivo(alvo: string, sha: string, conteudo: Buffer | { copiarDe: string }): Promise<'criado' | 'existente'> {
  await mkdir(dirname(alvo), { recursive: true });
  const tmp = `${alvo}.tmp-${process.pid}-${randomBytes(6).toString('hex')}`;
  try {
    if (Buffer.isBuffer(conteudo)) await writeFile(tmp, conteudo); else await copyFile(conteudo.copiarDe, tmp);
    try {
      await link(tmp, alvo);
      return 'criado';
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
    if ((await sha256Arquivo(alvo)) !== sha) throw new RevisoesErro(409, 'Já existe um blob com este nome e conteúdo diferente; ele não é sobrescrito.', 'BLOB_DIVERGENTE');
    return 'existente';
  } finally {
    await unlink(tmp).catch(() => undefined);
  }
}

export interface Rascunho {
  canal: string; episodio: string; autor: string; seq: number; baseRevisaoId: string | null;
  timeline: Timeline; hash: string; atualizadoEm: string;
}
export interface OpcoesRevisoes { queda?: string | undefined }
type Ctx = { ep: Awaited<ReturnType<Arquivos['episodio']>>; raizCanal: string; pastaRev: string };

export class Revisoes {
  private readonly filas = new Map<string, Promise<unknown>>();
  private autosaves = 0;
  private readonly quedaEm: number | null;

  constructor(private readonly db: DatabaseSync, private readonly arquivos: Arquivos, opcoes: OpcoesRevisoes = {}) {
    // Somente testes: "meio-autosave:N" encerra o processo no meio do N-ésimo autosave, antes do COMMIT.
    const m = /^meio-autosave:(\d+)$/.exec(opcoes.queda ?? '');
    this.quedaEm = m ? Number(m[1]) : null;
    db.exec(`
      CREATE TABLE IF NOT EXISTS morph_rascunhos (
        canal TEXT NOT NULL, episodio TEXT NOT NULL, autor TEXT NOT NULL, seq INTEGER NOT NULL,
        base_revisao_id TEXT, timeline TEXT NOT NULL, hash TEXT NOT NULL, atualizado_em TEXT NOT NULL,
        PRIMARY KEY (canal, episodio, autor));
      CREATE TABLE IF NOT EXISTS morph_revisoes_indice (
        canal TEXT NOT NULL, episodio TEXT NOT NULL, id TEXT NOT NULL, seq INTEGER NOT NULL, hash TEXT NOT NULL,
        origem TEXT NOT NULL, autor TEXT NOT NULL, parent_id TEXT, criado_em TEXT NOT NULL,
        PRIMARY KEY (canal, episodio, id));
      CREATE UNIQUE INDEX IF NOT EXISTS morph_revisoes_hash ON morph_revisoes_indice (canal, episodio, hash);
      CREATE TABLE IF NOT EXISTS morph_revisao_aprovacoes (
        id INTEGER PRIMARY KEY AUTOINCREMENT, canal TEXT NOT NULL, episodio TEXT NOT NULL,
        revisao_id TEXT NOT NULL, revisao_hash TEXT NOT NULL, decisao TEXT NOT NULL, autor TEXT NOT NULL,
        nota TEXT, criado_em TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_revisao_comentarios (
        id INTEGER PRIMARY KEY AUTOINCREMENT, canal TEXT NOT NULL, episodio TEXT NOT NULL,
        revisao_id TEXT NOT NULL, revisao_hash TEXT NOT NULL, autor TEXT NOT NULL, texto TEXT NOT NULL,
        cena TEXT, pos_x REAL, pos_y REAL, timecode_s REAL, criado_em TEXT NOT NULL);
    `);
  }

  private serializar<T>(chave: string, fn: () => Promise<T>): Promise<T> {
    const anterior = this.filas.get(chave) ?? Promise.resolve();
    const atual = anterior.catch(() => undefined).then(fn);
    this.filas.set(chave, atual);
    void atual.finally(() => { if (this.filas.get(chave) === atual) this.filas.delete(chave); }).catch(() => undefined);
    return atual;
  }

  private async contexto(canal: string, episodio: string): Promise<Ctx> {
    try {
      const ep = await this.arquivos.episodio(canal, episodio);
      const raizCanal = await this.arquivos.pastaDoCanal(canal);
      return { ep, raizCanal, pastaRev: `${ep.pasta}/revisoes` };
    } catch (e) {
      if (e instanceof ArquivosErro) throw new RevisoesErro(e.status, e.message);
      throw e;
    }
  }

  // ---------- blobs endereçados por hash ----------
  private async gravarBlob(raizCanal: string, sha: string, conteudo: Buffer): Promise<void> {
    await instalarBlobExclusivo(await resolverSeguro(raizCanal, blobDeHash(sha), { existir: false }), sha, conteudo);
  }
  private async lerBlob(raizCanal: string, sha: string): Promise<Buffer | null> {
    try {
      const buf = await readFile(await resolverSeguro(raizCanal, blobDeHash(sha)));
      return sha256Texto(buf) === sha ? buf : null;
    } catch { return null; }
  }

  /** Garante que cada ativo esteja no armazenamento por hash (copiando uma vez, verificando o sha256). */
  private async fixarAtivos(ctx: Ctx, ativos: AtivoTimeline[]): Promise<void> {
    for (const a of ativos) {
      const rel = blobDeHash(a.sha256);
      if (await this.lerBlob(ctx.raizCanal, a.sha256)) continue;
      const origem = ctx.ep.ativos.find(x => x.sha256 === a.sha256 && x.caminho);
      if (!origem?.caminho) throw new RevisoesErro(422, `Ativo ${a.id} (${a.sha256.slice(0, 12)}…) não está no armazenamento por hash nem no manifesto.`, 'ASSET_AUSENTE');
      let real: string;
      try { real = await resolverSeguro(ctx.raizCanal, origem.caminho); } catch { throw new RevisoesErro(422, `Arquivo do ativo ${a.id} ausente.`, 'ASSET_AUSENTE'); }
      if ((await sha256Arquivo(real)) !== a.sha256) throw new RevisoesErro(422, `Ativo ${a.id} não confere com o sha256 declarado.`, 'ASSET_HASH_DIVERGENTE');
      await instalarBlobExclusivo(await resolverSeguro(ctx.raizCanal, rel, { existir: false }), a.sha256, { copiarDe: real });
    }
  }

  // ---------- revisões ----------
  private hashDe(r: Omit<Revisao, 'hash'>): string { return sha256Texto(canonico(r)); }

  private async lerArquivos(ctx: Ctx): Promise<RevisaoLida[]> {
    let nomes: string[] = [];
    try { nomes = await readdir(await resolverSeguro(ctx.raizCanal, ctx.pastaRev)); } catch { return []; }
    const saida: RevisaoLida[] = [];
    for (const nome of nomes) {
      const m = /^(rev-\d{4,})\.json$/.exec(nome);
      if (!m) continue;
      try {
        const bruto = JSON.parse((await readFile(await resolverSeguro(ctx.raizCanal, `${ctx.pastaRev}/${nome}`), 'utf8')).replace(/^﻿/, '')) as Revisao;
        const { hash, ...resto } = bruto;
        saida.push({ ...bruto, integra: bruto.id === m[1] && this.hashDe(resto) === hash });
      } catch { /* arquivo ilegível: ignorado */ }
    }
    return saida.sort((a, b) => a.seq - b.seq);
  }

  private indexar(r: Revisao): void {
    this.db.prepare(`INSERT OR IGNORE INTO morph_revisoes_indice (canal, episodio, id, seq, hash, origem, autor, parent_id, criado_em) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(r.canal, r.episodio, r.id, r.seq, r.hash, r.origin, r.autor, r.parentId, r.criadoEm);
  }

  async listar(canal: string, episodio: string) {
    const ctx = await this.contexto(canal, episodio);
    const lista = await this.lerArquivos(ctx);
    for (const r of lista) if (r.integra) this.indexar(r);
    const cabeca = lista.filter(r => r.integra).at(-1) ?? null;
    return {
      canal, episodio, total: lista.length, cabeca: cabeca?.id ?? null,
      revisoes: lista.map(r => ({
        id: r.id, seq: r.seq, parentId: r.parentId, origin: r.origin, autor: r.autor, criadoEm: r.criadoEm, hash: r.hash, nota: r.nota,
        resumoDiff: r.resumoDiff.texto, restauradaDe: r.restauradaDe, integra: r.integra, atual: r.id === cabeca?.id,
        aprovacoes: this.aprovacoes(canal, episodio, r.id, r.hash).length,
      })),
    };
  }

  private async obter(ctx: Ctx, ref: string): Promise<RevisaoLida> {
    const lista = await this.lerArquivos(ctx);
    const r = SHA.test(ref) ? lista.find(x => x.hash === ref) : lista.find(x => x.id === ref);
    if (!r) throw new RevisoesErro(404, 'Revisão indisponível.');
    return r;
  }

  /** Abre uma revisão por id ou por hash (link histórico), com a timeline lida do blob e verificada. */
  async abrir(canal: string, episodio: string, ref: string) {
    const ctx = await this.contexto(canal, episodio);
    const r = await this.obter(ctx, ref);
    const timeline = await this.timelineDe(ctx, r);
    const cabeca = await this.cabecaDe(ctx);
    return {
      revisao: r, timeline, atual: cabeca?.id === r.id,
      aprovacoes: this.aprovacoes(canal, episodio, r.id, r.hash), comentarios: this.comentarios(canal, episodio, r.id, r.hash),
    };
  }

  private async timelineDe(ctx: Ctx, r: RevisaoLida): Promise<Timeline | null> {
    if (!r.integra) return null;
    const buf = await this.lerBlob(ctx.raizCanal, r.timeline.sha256);
    return buf ? JSON.parse(buf.toString('utf8')) as Timeline : null;
  }

  private async gravarRevisao(ctx: Ctx, canal: string, episodio: string, p: {
    origin: Origem; autor: string; timeline: Timeline; parentId: string | null; nota: string | null;
    dnaVersao: string | null; modelos: Modelo[]; restauradaDe: string | null;
  }): Promise<Revisao> {
    const buf = Buffer.from(canonico(p.timeline), 'utf8');
    const tsha = sha256Texto(buf);
    const ativos = p.timeline.ativos ?? [];
    await this.fixarAtivos(ctx, ativos);
    await this.gravarBlob(ctx.raizCanal, tsha, buf);
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const existentes = await this.lerArquivos(ctx);
      const cabeca = existentes.filter(r => r.integra).at(-1) ?? null;
      const seq = Math.max(0, ...existentes.map(r => r.seq)) + 1;
      const antes = cabeca ? await this.timelineDe(ctx, cabeca) : null;
      const base: Omit<Revisao, 'hash'> = {
        contract: 'morph-revisao', schema_version: 1, id: `rev-${String(seq).padStart(4, '0')}`, seq, parentId: p.parentId, origin: p.origin,
        canal, episodio, autor: p.autor, criadoEm: new Date().toISOString(), nota: p.nota,
        timeline: { sha256: tsha, bytes: buf.length }, ativos,
        resumoDiff: resumirDiff(antes, p.timeline), diffContra: cabeca?.id ?? null,
        dnaVersao: p.dnaVersao, modelos: p.modelos, restauradaDe: p.restauradaDe,
      };
      const rev: Revisao = { ...base, hash: this.hashDe(base) };
      const dir = await resolverSeguro(ctx.raizCanal, ctx.pastaRev, { existir: false });
      await mkdir(dir, { recursive: true });
      const final = join(dir, `${rev.id}.json`);
      const tmp = `${final}.tmp-${process.pid}-${Date.now()}`;
      await writeFile(tmp, JSON.stringify(rev, null, 2));
      try {
        await link(tmp, final); // nunca sobrescreve uma revisão existente
      } catch (e) {
        await unlink(tmp).catch(() => undefined);
        if ((e as NodeJS.ErrnoException).code === 'EEXIST') continue;
        throw e;
      }
      await unlink(tmp).catch(() => undefined);
      this.indexar(rev);
      return rev;
    }
    throw new RevisoesErro(409, 'Não foi possível reservar o id da revisão; tente de novo.', 'ID_OCUPADO');
  }

  private async cabecaDe(ctx: Ctx): Promise<RevisaoLida | null> {
    return (await this.lerArquivos(ctx)).filter(r => r.integra).at(-1) ?? null;
  }

  /** Aprovações da cabeça anterior que deixam de valer (presas ao hash antigo). Nada é apagado nem movido. */
  private superadas(canal: string, episodio: string, anterior: RevisaoLida | null) {
    if (!anterior) return [];
    return this.aprovacoes(canal, episodio, anterior.id, anterior.hash).map(a => ({ ...a, situacao: 'superada-por-revisao-mais-nova' }));
  }

  async salvarRevisao(canal: string, episodio: string, corpo: Record<string, unknown>) {
    const ctx = await this.contexto(canal, episodio);
    return this.serializar(`${canal}/${episodio}`, async () => {
      const origin = corpo.origem as Origem;
      if (!origens.includes(origin) || origin === 'RESTAURACAO') throw new RevisoesErro(400, 'origem deve ser MANUAL, IA ou IMPORTACAO (restauração tem rota própria).', 'ORIGEM_INVALIDA');
      const autor = validarAutor(corpo.autor);
      const nota = typeof corpo.nota === 'string' ? corpo.nota.slice(0, 500) : null;
      const dnaVersao = typeof corpo.dnaVersao === 'string' ? corpo.dnaVersao.slice(0, 60) : null;
      const modelos: Modelo[] = Array.isArray(corpo.modelos) ? corpo.modelos.slice(0, 30).map(m => {
        const o = m as Record<string, unknown>;
        if (typeof o?.modelo !== 'string' || !o.modelo) throw new RevisoesErro(400, 'modelos: cada item precisa de "modelo".', 'MODELOS_INVALIDOS');
        return { etapa: typeof o.etapa === 'string' ? o.etapa : null, modelo: o.modelo.slice(0, 80), esforco: typeof o.esforco === 'string' ? o.esforco : null };
      }) : [];
      if (origin === 'IA' && (!modelos.length || !dnaVersao)) throw new RevisoesErro(400, 'Revisão de IA registra a versão do DNA e os modelos usados.', 'IA_SEM_PROVENIENCIA');
      const cabeca = await this.cabecaDe(ctx);
      let timeline: Timeline;
      let limpar = false;
      if (origin === 'MANUAL') {
        const r = this.lerRascunho(canal, episodio, autor);
        if (!r) throw new RevisoesErro(409, 'Não há rascunho deste autor para salvar como revisão.', 'SEM_RASCUNHO');
        if (!r.integro) throw new RevisoesErro(409, 'O rascunho está corrompido e não vira revisão.', 'RASCUNHO_CORROMPIDO');
        if (r.rascunho.baseRevisaoId !== (cabeca?.id ?? null) && corpo.sobrescreverBase !== true) {
          throw new RevisoesErro(409, 'O rascunho partiu de uma revisão que não é mais a atual.', 'BASE_DESATUALIZADA', { base: r.rascunho.baseRevisaoId, atual: cabeca?.id ?? null });
        }
        timeline = r.rascunho.timeline;
        limpar = true;
      } else {
        timeline = validarTimeline(corpo.timeline);
      }
      const rev = await this.gravarRevisao(ctx, canal, episodio, {
        origin, autor, timeline, parentId: cabeca?.id ?? null, nota, dnaVersao, modelos, restauradaDe: null,
      });
      if (limpar && corpo.preservarRascunho === true) {
        this.db.prepare('UPDATE morph_rascunhos SET base_revisao_id=? WHERE canal=? AND episodio=? AND autor=?').run(rev.id, canal, episodio, autor);
      } else if (limpar) this.db.prepare('DELETE FROM morph_rascunhos WHERE canal=? AND episodio=? AND autor=?').run(canal, episodio, autor);
      return { revisao: rev, aprovacoesSuperadas: this.superadas(canal, episodio, cabeca) };
    });
  }

  async restaurar(canal: string, episodio: string, ref: string, corpo: Record<string, unknown>) {
    const ctx = await this.contexto(canal, episodio);
    return this.serializar(`${canal}/${episodio}`, async () => {
      const autor = validarAutor(corpo.autor);
      const alvo = await this.obter(ctx, ref);
      if (!alvo.integra) throw new RevisoesErro(409, 'A revisão a restaurar não passa na verificação de integridade.', 'REVISAO_ADULTERADA');
      const timeline = await this.timelineDe(ctx, alvo);
      if (!timeline) throw new RevisoesErro(409, 'O blob da timeline desta revisão está ausente ou adulterado.', 'TIMELINE_INDISPONIVEL');
      const cabeca = await this.cabecaDe(ctx);
      const rev = await this.gravarRevisao(ctx, canal, episodio, {
        origin: 'RESTAURACAO', autor, timeline, parentId: alvo.id, restauradaDe: alvo.id,
        nota: typeof corpo.nota === 'string' ? corpo.nota.slice(0, 500) : `Restaurada de ${alvo.id}.`,
        dnaVersao: alvo.dnaVersao, modelos: alvo.modelos,
      });
      return { revisao: rev, aprovacoesSuperadas: this.superadas(canal, episodio, cabeca) };
    });
  }

  /** Lado a lado: as duas timelines, o diff de a→b e os ativos de cada lado (para previews). */
  async comparar(canal: string, episodio: string, a: string, b: string) {
    const ctx = await this.contexto(canal, episodio);
    const ra = await this.obter(ctx, a), rb = await this.obter(ctx, b);
    const ta = await this.timelineDe(ctx, ra), tb = await this.timelineDe(ctx, rb);
    if (!ta || !tb) throw new RevisoesErro(409, 'Uma das timelines está indisponível ou adulterada.', 'TIMELINE_INDISPONIVEL');
    const lado = (r: RevisaoLida, t: Timeline) => ({ id: r.id, hash: r.hash, origin: r.origin, autor: r.autor, criadoEm: r.criadoEm, nota: r.nota, timeline: t, ativos: r.ativos });
    return { a: lado(ra, ta), b: lado(rb, tb), diff: resumirDiff(ta, tb) };
  }

  /** Verifica que os blobs de cada revisão ainda existem e conferem (histórico durável). */
  async verificar(canal: string, episodio: string) {
    const ctx = await this.contexto(canal, episodio);
    const problemas: { revisao: string; codigo: string; detalhe: string }[] = [];
    for (const r of await this.lerArquivos(ctx)) {
      if (!r.integra) { problemas.push({ revisao: r.id, codigo: 'REVISAO_ADULTERADA', detalhe: 'hash do registro não confere' }); continue; }
      if (!(await this.lerBlob(ctx.raizCanal, r.timeline.sha256))) problemas.push({ revisao: r.id, codigo: 'TIMELINE_INDISPONIVEL', detalhe: r.timeline.sha256 });
      for (const a of r.ativos) if (!(await this.lerBlob(ctx.raizCanal, a.sha256))) problemas.push({ revisao: r.id, codigo: 'ASSET_INDISPONIVEL', detalhe: a.id });
    }
    return { ok: problemas.length === 0, problemas };
  }

  // ---------- rascunho com autosave ----------
  lerRascunho(canal: string, episodio: string, autor: string): { rascunho: Rascunho; integro: boolean } | null {
    const l = this.db.prepare('SELECT * FROM morph_rascunhos WHERE canal=? AND episodio=? AND autor=?').get(canal, episodio, autor) as Record<string, unknown> | undefined;
    if (!l) return null;
    const texto = String(l.timeline);
    let timeline: Timeline = {};
    try { timeline = JSON.parse(texto) as Timeline; } catch { /* corrompido */ }
    return {
      integro: sha256Texto(texto) === l.hash,
      rascunho: { canal, episodio, autor, seq: Number(l.seq), baseRevisaoId: (l.base_revisao_id as string | null) ?? null, timeline, hash: String(l.hash), atualizadoEm: String(l.atualizado_em) },
    };
  }

  /** Recuperação ao reabrir: devolve o rascunho do autor, a integridade e se a base ficou defasada. */
  async recuperar(canal: string, episodio: string, autorBruto: unknown) {
    const autor = validarAutor(autorBruto);
    const ctx = await this.contexto(canal, episodio);
    const r = this.lerRascunho(canal, episodio, autor);
    const cabeca = await this.cabecaDe(ctx);
    if (!r) return { rascunho: null, integro: true, defasado: false, cabeca: cabeca?.id ?? null };
    return { rascunho: r.rascunho, integro: r.integro, defasado: r.rascunho.baseRevisaoId !== (cabeca?.id ?? null), cabeca: cabeca?.id ?? null };
  }

  /** Autosave: um rascunho por produção e autor, com controle de concorrência por `seq` (0 = primeiro). Atômico no SQLite. */
  async autosave(canal: string, episodio: string, corpo: Record<string, unknown>) {
    const autor = validarAutor(corpo.autor);
    const timeline = validarTimeline(corpo.timeline);
    const esperado = corpo.seq;
    if (typeof esperado !== 'number' || !Number.isSafeInteger(esperado) || esperado < 0) throw new RevisoesErro(400, 'Informe seq (0 no primeiro autosave).', 'SEQ_INVALIDA');
    const ctx = await this.contexto(canal, episodio);
    const cabeca = await this.cabecaDe(ctx);
    const texto = canonico(timeline);
    const hash = sha256Texto(texto);
    const agora = new Date().toISOString();
    return transacao(this.db, () => {
      const atual = this.db.prepare('SELECT seq, base_revisao_id AS base FROM morph_rascunhos WHERE canal=? AND episodio=? AND autor=?').get(canal, episodio, autor) as { seq: number; base: string | null } | undefined;
      const seqAtual = atual?.seq ?? 0;
      if (seqAtual !== esperado) throw new RevisoesErro(409, 'O rascunho mudou em outra aba ou sessão.', 'SEQ_DESATUALIZADA', { seqAtual });
      const seq = seqAtual + 1;
      if (atual) this.db.prepare('UPDATE morph_rascunhos SET seq=?, timeline=?, hash=?, atualizado_em=? WHERE canal=? AND episodio=? AND autor=?').run(seq, texto, hash, agora, canal, episodio, autor);
      else this.db.prepare('INSERT INTO morph_rascunhos (canal, episodio, autor, seq, base_revisao_id, timeline, hash, atualizado_em) VALUES (?,?,?,?,?,?,?,?)').run(canal, episodio, autor, seq, cabeca?.id ?? null, texto, hash, agora);
      this.autosaves++;
      if (this.quedaEm !== null && this.autosaves === this.quedaEm) process.exit(137); // simula queda antes do COMMIT
      return { seq, hash, atualizadoEm: agora, baseRevisaoId: atual ? atual.base : cabeca?.id ?? null };
    });
  }

  descartarRascunho(canal: string, episodio: string, autorBruto: unknown): { descartado: boolean } {
    const autor = validarAutor(autorBruto);
    return { descartado: this.db.prepare('DELETE FROM morph_rascunhos WHERE canal=? AND episodio=? AND autor=?').run(canal, episodio, autor).changes > 0 };
  }

  // ---------- aprovações e comentários presos ao hash ----------
  private aprovacoes(canal: string, episodio: string, id: string, hash: string) {
    return this.db.prepare('SELECT id, decisao, autor, nota, criado_em AS criadoEm, revisao_hash AS hash FROM morph_revisao_aprovacoes WHERE canal=? AND episodio=? AND revisao_id=? AND revisao_hash=? ORDER BY id').all(canal, episodio, id, hash) as { id: number; decisao: string; autor: string; nota: string | null; criadoEm: string; hash: string }[];
  }
  private comentarios(canal: string, episodio: string, id: string, hash: string) {
    return this.db.prepare('SELECT id, autor, texto, cena, pos_x AS posX, pos_y AS posY, timecode_s AS timecodeS, criado_em AS criadoEm, revisao_hash AS hash FROM morph_revisao_comentarios WHERE canal=? AND episodio=? AND revisao_id=? AND revisao_hash=? ORDER BY id').all(canal, episodio, id, hash);
  }

  /** Só registra uma decisão explícita de uma pessoa nomeada, sobre o hash exato que ela viu. Nunca é automático. */
  async decidir(canal: string, episodio: string, ref: string, corpo: Record<string, unknown>) {
    const ctx = await this.contexto(canal, episodio);
    const autor = validarAutor(corpo.autor);
    const decisao = corpo.decisao;
    if (decisao !== 'aprovada' && decisao !== 'ajuste' && decisao !== 'reprovada') throw new RevisoesErro(400, 'decisao: aprovada, ajuste ou reprovada.', 'DECISAO_INVALIDA');
    if (corpo.confirmado !== true) throw new RevisoesErro(400, 'A decisão exige confirmado: true, dada por quem decide.', 'SEM_CONFIRMACAO');
    const r = await this.obter(ctx, ref);
    if (!r.integra) throw new RevisoesErro(409, 'Revisão adulterada não recebe decisão.', 'REVISAO_ADULTERADA');
    if (corpo.hash !== r.hash) throw new RevisoesErro(409, 'O hash informado não é o desta revisão: a decisão se refere ao que foi visto.', 'HASH_DIVERGENTE', { hash: r.hash });
    const agora = new Date().toISOString();
    const info = this.db.prepare('INSERT INTO morph_revisao_aprovacoes (canal, episodio, revisao_id, revisao_hash, decisao, autor, nota, criado_em) VALUES (?,?,?,?,?,?,?,?)')
      .run(canal, episodio, r.id, r.hash, decisao, autor, typeof corpo.nota === 'string' ? corpo.nota.slice(0, 500) : null, agora);
    return { id: Number(info.lastInsertRowid), revisao: r.id, hash: r.hash, decisao, autor, criadoEm: agora };
  }

  async comentar(canal: string, episodio: string, ref: string, corpo: Record<string, unknown>) {
    const ctx = await this.contexto(canal, episodio);
    const autor = validarAutor(corpo.autor);
    if (typeof corpo.texto !== 'string' || !corpo.texto.trim()) throw new RevisoesErro(400, 'Comentário vazio.', 'COMENTARIO_VAZIO');
    const r = await this.obter(ctx, ref);
    if (!r.integra) throw new RevisoesErro(409, 'Revisão adulterada não recebe comentário.', 'REVISAO_ADULTERADA');
    if (corpo.hash !== r.hash) throw new RevisoesErro(409, 'O hash informado não é o desta revisão.', 'HASH_DIVERGENTE', { hash: r.hash });
    const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null;
    const agora = new Date().toISOString();
    const info = this.db.prepare('INSERT INTO morph_revisao_comentarios (canal, episodio, revisao_id, revisao_hash, autor, texto, cena, pos_x, pos_y, timecode_s, criado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(canal, episodio, r.id, r.hash, autor, corpo.texto.slice(0, 2000), typeof corpo.cena === 'string' ? corpo.cena : null, num(corpo.posX), num(corpo.posY), num(corpo.timecodeS), agora);
    return { id: Number(info.lastInsertRowid), revisao: r.id, hash: r.hash, criadoEm: agora };
  }
}
