import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import type { JobRender, RecebidoRender } from '../../../shared/morph.js';
import { transacao } from '../banco.js';
import { ErroFila, type FilaRender } from './fila.js';
import { Arquivos, blobDeHash } from './arquivos.js';
import { resolverSeguro, sha256Arquivo } from './arquivos-seguranca.js';
import type { EditorRenderSnapshot } from '../../../shared/morph.js';
import { validarEditorSnapshot } from './editor-contract.js';
export { EditorRenderErro, hashEditorInput, validarEditorSnapshot } from './editor-contract.js';
import { EditorRenderErro } from './editor-contract.js';
import { canonico } from './validacao.js';

export interface RevisaoEditor {
  abrir(canal: string, episodio: string, ref: string): Promise<{ revisao: { id: string; hash: string; ativos: { id: string; sha256: string }[] }; timeline: unknown }>;
  listar(canal: string, episodio: string): Promise<{ cabeca: string | null; revisoes: { id: string; hash: string; atual: boolean }[] }>;
}

/** Registers immutable editor jobs in the canonical render queue and gates accepted previews by OCE-67 head hash. */
export class EditorRenderJobs {
  private readonly serial = new Map<string, Promise<unknown>>();
  constructor(private readonly db: DatabaseSync, private readonly fila: FilaRender, private readonly revisoes: RevisaoEditor, private readonly arquivos: Arquivos) {
    db.exec(`CREATE TABLE IF NOT EXISTS morph_editor_render_jobs (
      operation_id TEXT PRIMARY KEY, job_id TEXT NOT NULL UNIQUE, canal TEXT NOT NULL, episodio TEXT NOT NULL,
      revision_id TEXT NOT NULL, revision_hash TEXT NOT NULL, input_hash TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'pendente',
      recebido TEXT, atualizado_em TEXT NOT NULL)`);
    db.exec(`CREATE TABLE IF NOT EXISTS morph_editor_render_assets(job_id TEXT NOT NULL,asset_id TEXT NOT NULL,sha256 TEXT NOT NULL,source_rel TEXT NOT NULL,PRIMARY KEY(job_id,asset_id))`);
  }

  async criar(canal: string, episodio: string, value: unknown): Promise<{ job: JobRender; reaproveitado: boolean }> {
    const editor = validarEditorSnapshot(value);
    const previous = this.serial.get(editor.operationId) ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(() => this.criarSerial(canal, episodio, editor));
    this.serial.set(editor.operationId, current);
    try { return await current as { job: JobRender; reaproveitado: boolean }; }
    finally { if (this.serial.get(editor.operationId) === current) this.serial.delete(editor.operationId); }
  }

  private async criarSerial(canal: string, episodio: string, editor: EditorRenderSnapshot): Promise<{ job: JobRender; reaproveitado: boolean }> {
    const aberta = await this.revisoes.abrir(canal, episodio, editor.revisionId);
    if (aberta.revisao.id !== editor.revisionId || aberta.revisao.hash !== editor.snapshot.revisionHash) {
      throw new EditorRenderErro(409, 'REVISAO_DIVERGENTE', 'revisionId/hash não corresponde à revisão OCE-67.');
    }
    const { revisionHash: _revisionHash, ...timeline } = editor.snapshot;
    if (canonico(timeline) !== canonico(aberta.timeline)) throw new EditorRenderErro(409, 'SNAPSHOT_DIVERGENTE', 'Snapshot não corresponde ao blob imutável da revisão.');
    const permitidos = new Map(aberta.revisao.ativos.map(a => [a.id, a.sha256]));
    if (editor.assets.some(a => permitidos.get(a.id) !== a.sha256)) throw new EditorRenderErro(409, 'ASSET_FORA_REVISAO', 'Manifesto contém asset não pertencente à revisão exata.');
    const raizCanal = await this.arquivos.pastaDoCanal(canal);
    for (const asset of editor.assets) {
      const sourceRel = blobDeHash(asset.sha256);
      const source = await resolverSeguro(raizCanal, sourceRel).catch(() => null);
      if (!source || await sha256Arquivo(source) !== asset.sha256) throw new EditorRenderErro(422, 'ASSET_INDISPONIVEL', `Asset ${asset.id} não confere no armazenamento OCE-67.`);
    }

    const existente = this.db.prepare('SELECT * FROM morph_editor_render_jobs WHERE operation_id=?').get(editor.operationId) as Record<string, unknown> | undefined;
    if (existente) {
      if (existente.input_hash !== editor.inputHash || existente.revision_hash !== aberta.revisao.hash) throw new EditorRenderErro(409, 'OPERACAO_DIVERGENTE', 'operationId já usado com outra entrada.');
      return { job: this.fila.obter(String(existente.job_id)), reaproveitado: true };
    }
    const { job, reaproveitado } = this.fila.enfileirar('editor', { editor });
    transacao(this.db, () => {
      this.db.prepare('INSERT OR IGNORE INTO morph_editor_render_jobs(operation_id,job_id,canal,episodio,revision_id,revision_hash,input_hash,estado,atualizado_em) VALUES(?,?,?,?,?,?,?,\'pendente\',?)')
        .run(editor.operationId, job.id, canal, episodio, editor.revisionId, aberta.revisao.hash, editor.inputHash, new Date().toISOString());
      for (const asset of editor.assets) this.db.prepare('INSERT OR IGNORE INTO morph_editor_render_assets(job_id,asset_id,sha256,source_rel) VALUES(?,?,?,?)')
        .run(job.id, asset.id, asset.sha256, blobDeHash(asset.sha256));
    });
    return { job, reaproveitado };
  }

  async asset(jobId: string, assetId: string, sha256: string): Promise<Buffer> {
    const job = this.fila.obter(jobId);
    const editor = job.etapa === 'editor' ? validarEditorSnapshot(job.entradas.editor) : null;
    const wanted = editor?.assets.find(a => a.id === assetId && a.sha256 === sha256);
    const row = this.db.prepare('SELECT source_rel FROM morph_editor_render_assets WHERE job_id=? AND asset_id=? AND sha256=?').get(jobId, assetId, sha256) as { source_rel: string } | undefined;
    if (!wanted || !row) throw new EditorRenderErro(404, 'ASSET_NAO_ALLOWLISTED', 'Asset não pertence ao snapshot deste job.');
    const root = await this.arquivos.pastaDoCanal(String((this.db.prepare('SELECT canal FROM morph_editor_render_jobs WHERE job_id=?').get(jobId) as { canal: string }).canal));
    const file = await resolverSeguro(root, row.source_rel);
    const bytes = await readFile(file);
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new EditorRenderErro(409, 'ASSET_HASH_DIVERGENTE', 'Asset mudou depois do enqueue.');
    return bytes;
  }

  async status(jobId: string, recebido: RecebidoRender | null): Promise<{ job: JobRender; stale: boolean; recebido: RecebidoRender | null }> {
    const row = this.db.prepare('SELECT * FROM morph_editor_render_jobs WHERE job_id=?').get(jobId) as Record<string, unknown> | undefined;
    if (!row) throw new ErroFila(404, 'nao_encontrado', 'Job editor inexistente.');
    let job = this.fila.obter(jobId);
    if (recebido && (job.estado !== 'concluido' || !job.saida || recebido.job_id !== jobId || recebido.sha256 !== job.saida.sha256 || recebido.bytes !== job.saida.bytes)) {
      throw new EditorRenderErro(409, 'ARTEFATO_DIVERGENTE', 'Artifact não corresponde ao job concluído e ao SHA validado pela fila.');
    }
    const revisoes = await this.revisoes.listar(String(row.canal), String(row.episodio));
    const head = revisoes.revisoes.find(r => r.id === revisoes.cabeca);
    const stale = !head || head.id !== row.revision_id || head.hash !== row.revision_hash;
    if (stale && (job.estado === 'pendente' || job.estado === 'executando')) job = this.fila.cancelar(jobId);
    const estado = stale ? 'stale' : job.estado === 'concluido' && recebido ? 'aceito' : job.estado;
    this.db.prepare('UPDATE morph_editor_render_jobs SET estado=?,recebido=?,atualizado_em=? WHERE job_id=?')
      .run(estado, recebido ? JSON.stringify(recebido) : null, new Date().toISOString(), jobId);
    return { job, stale, recebido: stale ? null : recebido };
  }
}
