import { createHash, randomUUID } from 'node:crypto';
import { lstat, open, realpath } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { enviarArtefato } from '../revisoes.js';
import { resolverSeguro } from './arquivos-seguranca.js';

export const LABEL_PREVIEW_EXTERNO = 'Scratch/validação · prévia FFmpeg externa · não é render Motor nem aprovação';
const ESTADO = 'scratch_preview_externo';
const SHA = /^[a-f0-9]{64}$/;
const LIMITE_BYTES = 64 * 1024 * 1024;
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;

export function habilitarPreviewExternoScratch(args: { preview: boolean; explicitOptIn: boolean; root: string; dataDir: string; tempRoot: string }): boolean {
  if (!args.preview || !args.explicitOptIn) return false;
  const temp = resolve(args.tempRoot), root = resolve(args.root), data = resolve(args.dataDir);
  const relativeRoot = relative(temp, root), relativeData = relative(root, data);
  return Boolean(relativeRoot && relativeRoot !== '..' && !relativeRoot.startsWith(`..${sep}`) && !isAbsolute(relativeRoot) &&
    relativeData && relativeData !== '..' && !relativeData.startsWith(`..${sep}`) && !isAbsolute(relativeData));
}

export interface ContextoPreviewExterno {
  productionId: string;
  projectId: string;
  revisionId: string;
  revisionHash: string;
  snapshotHash: string;
}
export interface FontePreviewExterno {
  atual(canal: string, videoId: string): Promise<ContextoPreviewExterno>;
}
export interface RegistroPreviewExterno extends ContextoPreviewExterno {
  id: string;
  canal: string;
  videoId: string;
  relativePath: string;
  sha256: string;
  bytes: number;
  label: typeof LABEL_PREVIEW_EXTERNO;
  state: typeof ESTADO;
  registeredBy: string;
  registeredAt: string;
}

export class PreviewExternoErro extends Error {
  constructor(readonly status: number, readonly codigo: string, message: string) { super(message); }
}

function dentro(raiz: string, caminho: string): boolean {
  const rel = relative(raiz, caminho);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

async function semLinks(root: string, caminho: string): Promise<void> {
  const partes = caminho.split('/');
  let atual = root;
  for (const parte of partes) {
    atual = join(atual, parte);
    const info = await lstat(atual);
    if (info.isSymbolicLink()) throw new PreviewExternoErro(400, 'PREVIEW_SYMLINK', 'O caminho da prévia não pode conter link simbólico ou junction.');
  }
}

function estruturaMp4(buffer: Buffer): boolean {
  const caixas = (inicio: number, fim: number): { type: string; offset: number; size: number; header: number }[] | null => {
    const saida = []; let offset = inicio;
    while (offset + 8 <= fim) {
      if (saida.length >= 100_000) return null;
      const size32 = buffer.readUInt32BE(offset), type = buffer.toString('ascii', offset + 4, offset + 8);
      let header = 8; let size = BigInt(size32);
      if (size32 === 1) { if (offset + 16 > fim) return null; size = buffer.readBigUInt64BE(offset + 8); header = 16; }
      else if (size32 === 0) size = BigInt(fim - offset);
      if (size < BigInt(header) || size > BigInt(Number.MAX_SAFE_INTEGER) || BigInt(offset) + size > BigInt(fim)) return null;
      const numberSize = Number(size); saida.push({ type, offset, size: numberSize, header }); offset += numberSize;
    }
    return offset === fim ? saida : null;
  };
  const fullBoxMin = (box: { offset: number; size: number; header: number }, version0: number, version1: number) => {
    const version = buffer[box.offset + box.header];
    return box.size >= (version === 0 ? version0 : version === 1 ? version1 : Number.MAX_SAFE_INTEGER);
  };
  const top = caixas(0, buffer.length);
  if (!top) return false;
  const ftyp = top.find(box => box.type === 'ftyp'), moov = top.find(box => box.type === 'moov');
  const mdats = top.filter(box => box.type === 'mdat' && box.size > box.header);
  if (!ftyp || ftyp.size < 16 || mdats.length === 0 || !moov) return false;
  const children = caixas(moov.offset + moov.header, moov.offset + moov.size);
  if (!children) return false;
  const mvhd = children.find(box => box.type === 'mvhd'), trak = children.find(box => box.type === 'trak');
  if (!mvhd || !fullBoxMin(mvhd, 108, 120) || !trak) return false;
  const track = caixas(trak.offset + trak.header, trak.offset + trak.size);
  if (!track) return false;
  const tkhd = track.find(box => box.type === 'tkhd'), mdia = track.find(box => box.type === 'mdia');
  if (!tkhd || !fullBoxMin(tkhd, 92, 104) || !mdia) return false;
  const media = caixas(mdia.offset + mdia.header, mdia.offset + mdia.size);
  if (!media) return false;
  const mdhd = media.find(box => box.type === 'mdhd'), hdlr = media.find(box => box.type === 'hdlr'), minf = media.find(box => box.type === 'minf');
  if (!mdhd || !fullBoxMin(mdhd, 32, 44) || !hdlr || hdlr.size < 32 || !minf) return false;
  const mediaInfo = caixas(minf.offset + minf.header, minf.offset + minf.size);
  if (!mediaInfo) return false;
  const handler = buffer.toString('ascii', hdlr.offset + hdlr.header + 8, hdlr.offset + hdlr.header + 12);
  if (!['vide', 'soun'].includes(handler)) return false;
  const stbl = mediaInfo.find(box => box.type === 'stbl');
  if (!stbl) return false;
  const sampleTable = caixas(stbl.offset + stbl.header, stbl.offset + stbl.size);
  if (!sampleTable) return false;
  const stsd = sampleTable.find(box => box.type === 'stsd');
  if (!stsd || stsd.size < 16 || buffer.readUInt32BE(stsd.offset + stsd.header + 4) < 1 ||
    !caixas(stsd.offset + stsd.header + 8, stsd.offset + stsd.size)?.length) return false;
  for (const type of ['stts', 'stsc', 'stsz', 'stco', 'co64']) {
    const table = sampleTable.find(box => box.type === type);
    if (!table) continue;
    if (table.size < (type === 'stsz' ? 20 : 16)) return false;
    const countOffset = table.offset + table.header + (type === 'stsz' ? 8 : 4);
    const count = buffer.readUInt32BE(countOffset);
    if (count === 0) return false;
    const entrySize = type === 'stsc' ? 12 : type === 'stsz' ? 4 : type === 'stco' || type === 'co64' ? (type === 'co64' ? 8 : 4) : 8;
    const entriesStart = countOffset + 4;
    if (type === 'stsz' && buffer.readUInt32BE(table.offset + table.header + 4) !== 0) continue;
    if (entriesStart + count * entrySize > table.offset + table.size) return false;
    if (type === 'stco' || type === 'co64') {
      for (let i = 0; i < count; i++) {
        const entryOffset = entriesStart + i * entrySize;
        const chunkOffset = type === 'co64' ? buffer.readBigUInt64BE(entryOffset) : BigInt(buffer.readUInt32BE(entryOffset));
        if (!mdats.some(mdat => chunkOffset >= BigInt(mdat.offset + mdat.header) && chunkOffset < BigInt(mdat.offset + mdat.size))) return false;
      }
    }
  }
  const stts = sampleTable.find(box => box.type === 'stts');
  const stsc = sampleTable.find(box => box.type === 'stsc');
  const stsz = sampleTable.find(box => box.type === 'stsz');
  const chunkTable = sampleTable.find(box => ['stco', 'co64'].includes(box.type));
  if (!stts || !stsc || !stsz || !chunkTable) return false;
  const stscCountOffset = stsc.offset + stsc.header + 4;
  const stscCount = buffer.readUInt32BE(stscCountOffset);
  if (stscCount > 1_000_000) return false;
  const stscEntries: { firstChunk: number; samplesPerChunk: number }[] = [];
  for (let i = 0; i < stscCount; i++) {
    const offset = stscCountOffset + 4 + i * 12;
    stscEntries.push({ firstChunk: buffer.readUInt32BE(offset), samplesPerChunk: buffer.readUInt32BE(offset + 4) });
  }
  if (!stscEntries.length || stscEntries[0]!.firstChunk !== 1 || stscEntries.some((entry, i) =>
    entry.firstChunk < 1 || entry.samplesPerChunk < 1 || (i > 0 && entry.firstChunk <= stscEntries[i - 1]!.firstChunk))) return false;

  const stszBase = stsz.offset + stsz.header;
  const fixedSampleSize = buffer.readUInt32BE(stszBase + 4);
  const sampleCount = buffer.readUInt32BE(stszBase + 8);
  if (sampleCount < 1 || sampleCount > 1_000_000) return false;
  const sampleSizes: number[] = fixedSampleSize > 0 ? new Array<number>(sampleCount).fill(fixedSampleSize) : [];
  if (fixedSampleSize === 0) {
    if (stszBase + 12 + sampleCount * 4 > stsz.offset + stsz.size) return false;
    for (let i = 0; i < sampleCount; i++) sampleSizes.push(buffer.readUInt32BE(stszBase + 12 + i * 4));
  }
  if (sampleSizes.some(size => size < 1)) return false;

  const chunkBase = chunkTable.offset + chunkTable.header;
  const chunkCount = buffer.readUInt32BE(chunkBase + 4);
  if (chunkCount < 1 || chunkCount > 1_000_000) return false;
  const chunkBytes = chunkTable.type === 'co64' ? 8 : 4;
  let stscIndex = 0;
  let sampleIndex = 0;
  for (let chunk = 1; chunk <= chunkCount; chunk++) {
    while (stscIndex + 1 < stscEntries.length && stscEntries[stscIndex + 1]!.firstChunk <= chunk) stscIndex++;
    const n = stscEntries[stscIndex]!.samplesPerChunk;
    if (sampleIndex + n > sampleCount) return false;
    let bytesInChunk = 0;
    for (let i = sampleIndex; i < sampleIndex + n; i++) bytesInChunk += sampleSizes[i]!;
    const offsetInTable = chunkBase + 8 + (chunk - 1) * chunkBytes;
    const chunkOffset = chunkTable.type === 'co64' ? buffer.readBigUInt64BE(offsetInTable) : BigInt(buffer.readUInt32BE(offsetInTable));
    const fimChunk = chunkOffset + BigInt(bytesInChunk);
    let low = 0, high = mdats.length - 1;
    while (low <= high) {
      const mid = (low + high) >>> 1, mdatStart = BigInt(mdats[mid]!.offset + mdats[mid]!.header);
      if (mdatStart <= chunkOffset) low = mid + 1; else high = mid - 1;
    }
    const mdat = mdats[high];
    if (!mdat || chunkOffset < BigInt(mdat.offset + mdat.header) || fimChunk > BigInt(mdat.offset + mdat.size)) return false;
    sampleIndex += n;
  }
  return sampleIndex === sampleCount;
}

/** Scratch-only registry for an already-existing external MP4; it never writes render or Review state. */
export class PreviewExterno {
  constructor(private readonly db: DatabaseSync, private readonly root: string, private readonly fonte: FontePreviewExterno, private readonly enabled: boolean) {
    if (enabled) {
      db.exec(`CREATE TABLE IF NOT EXISTS morph_preview_externo (
        id TEXT PRIMARY KEY, production_id TEXT NOT NULL, canal TEXT NOT NULL, video_id TEXT NOT NULL, project_id TEXT NOT NULL,
        revision_id TEXT NOT NULL, revision_hash TEXT NOT NULL, snapshot_hash TEXT NOT NULL,
        relative_path TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL,
        label TEXT NOT NULL, state TEXT NOT NULL, registered_by TEXT NOT NULL, registered_at TEXT NOT NULL,
        UNIQUE(production_id, canal, video_id, revision_id, sha256)
      )`);
      const columns = this.db.prepare('PRAGMA table_info(morph_preview_externo)').all() as { name: string }[];
      if (!columns.some(column => column.name === 'production_id')) {
        db.exec('ALTER TABLE morph_preview_externo ADD COLUMN production_id TEXT');
        db.exec('UPDATE morph_preview_externo SET production_id = video_id WHERE production_id IS NULL');
      }
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS morph_preview_externo_production_key
        ON morph_preview_externo(production_id, canal, video_id, revision_id, sha256);
        CREATE TRIGGER IF NOT EXISTS morph_preview_externo_requires_production
        BEFORE INSERT ON morph_preview_externo WHEN NEW.production_id IS NULL OR NEW.production_id = ''
        BEGIN SELECT RAISE(ABORT, 'production_id required'); END;`);
    }
  }

  private exigirAtivo(): void {
    if (!this.enabled) throw new PreviewExternoErro(404, 'PREVIEW_EXTERNO_DESLIGADO', 'Registro de prévia externa indisponível.');
  }

  private async caminhoDoProjeto(projectId: string, relativePath: unknown): Promise<{ projectRoot: string; file: string; relativePath: string }> {
    if (!ID.test(projectId)) throw new PreviewExternoErro(400, 'PROJECT_INVALIDO', 'projectId inválido.');
    if (typeof relativePath !== 'string' || !relativePath || relativePath.includes('\\') || relativePath.includes('\0') || relativePath.startsWith('/') || /^[A-Za-z]:/.test(relativePath)) {
      throw new PreviewExternoErro(400, 'PREVIEW_PATH_INVALIDO', 'Use caminho relativo dentro do projeto scratch.');
    }
    const parts = relativePath.split('/');
    if (parts.some(p => !p || p === '.' || p === '..')) throw new PreviewExternoErro(400, 'PREVIEW_PATH_INVALIDO', 'Traversal e segmentos vazios não são permitidos.');
    const projectRel = `motor-data/projetos/${projectId}`;
    let projectRoot: string;
    try { projectRoot = await resolverSeguro(this.root, projectRel); }
    catch { throw new PreviewExternoErro(400, 'PROJECT_PATH_INVALIDO', 'Projeto fora da raiz scratch.'); }
    const rootReal = await realpath(this.root);
    const projectReal = await realpath(projectRoot);
    if (!dentro(rootReal, projectReal)) throw new PreviewExternoErro(400, 'PROJECT_PATH_INVALIDO', 'Projeto fora da raiz scratch.');
    try { await semLinks(rootReal, `${projectRel}/${relativePath}`); }
    catch (e) { if (e instanceof PreviewExternoErro) throw e; throw new PreviewExternoErro(404, 'PREVIEW_AUSENTE', 'Arquivo da prévia indisponível.'); }
    let file: string;
    try { file = await resolverSeguro(projectRoot, relativePath); }
    catch { throw new PreviewExternoErro(400, 'PREVIEW_PATH_INVALIDO', 'Arquivo da prévia fora do projeto scratch.'); }
    if (!dentro(projectReal, await realpath(file))) throw new PreviewExternoErro(400, 'PREVIEW_PATH_INVALIDO', 'Arquivo da prévia fora do projeto scratch.');
    return { projectRoot, file, relativePath };
  }

  private async validarArquivo(projectId: string, relativePath: unknown, sha256: unknown, bytes: unknown) {
    if (typeof sha256 !== 'string' || !SHA.test(sha256) || !Number.isSafeInteger(bytes) || Number(bytes) < 12 || Number(bytes) > LIMITE_BYTES) {
      throw new PreviewExternoErro(400, 'PREVIEW_METADATA_INVALIDA', 'SHA-256 ou tamanho do MP4 inválido.');
    }
    const path = await this.caminhoDoProjeto(projectId, relativePath);
    if (!path.relativePath.toLowerCase().endsWith('.mp4')) throw new PreviewExternoErro(415, 'PREVIEW_NAO_MP4', 'A prévia externa deve ser um MP4.');
    const noFollow = fsConstants.O_NOFOLLOW ?? 0;
    const fd = await open(path.file, fsConstants.O_RDONLY | noFollow);
    try {
      const info = await fd.stat();
      if (!info.isFile() || info.size !== bytes) throw new PreviewExternoErro(409, 'PREVIEW_TAMANHO_DIVERGENTE', 'Tamanho real diferente do informado.');
      const pathInfo = await lstat(path.file);
      const real = await realpath(path.file);
      if (pathInfo.isSymbolicLink() || !dentro(path.projectRoot, real) || pathInfo.ino !== info.ino || pathInfo.dev !== info.dev) {
        throw new PreviewExternoErro(400, 'PREVIEW_SYMLINK', 'O arquivo mudou para um link ou saiu do projeto scratch.');
      }
      const header = Buffer.alloc(12);
      const result = await fd.read(header, 0, header.length, 0);
      if (result.bytesRead !== 12 || header.toString('ascii', 4, 8) !== 'ftyp') throw new PreviewExternoErro(415, 'PREVIEW_NAO_MP4', 'A assinatura do arquivo não é MP4.');
      const buffer = await fd.readFile();
      const depois = await fd.stat();
      if (buffer.length !== bytes || depois.size !== info.size || depois.mtimeMs !== info.mtimeMs) throw new PreviewExternoErro(409, 'PREVIEW_MUDOU', 'Arquivo alterado durante a validação.');
      if (!estruturaMp4(buffer)) throw new PreviewExternoErro(415, 'PREVIEW_NAO_MP4', 'Estrutura ISO BMFF/MP4 inválida.');
      if (createHash('sha256').update(buffer).digest('hex') !== sha256) throw new PreviewExternoErro(409, 'PREVIEW_HASH_DIVERGENTE', 'SHA-256 real diferente do informado.');
      return { ...path, buffer };
    } finally { await fd.close(); }
  }

  private async atual(canal: string, videoId: string, recebido: Record<string, unknown>): Promise<ContextoPreviewExterno> {
    const contexto = await this.fonte.atual(canal, videoId);
    if (recebido.productionId !== contexto.productionId || recebido.projectId !== contexto.projectId || recebido.revisionId !== contexto.revisionId ||
      recebido.revisionHash !== contexto.revisionHash || recebido.snapshotHash !== contexto.snapshotHash) {
      throw new PreviewExternoErro(409, 'PREVIEW_REVISAO_OBSOLETA', 'Projeto, revisão ou snapshot não corresponde ao head OCE-67 atual.');
    }
    return contexto;
  }

  async registrar(canal: string, videoId: string, body: Record<string, unknown>, identity: string): Promise<RegistroPreviewExterno> {
    this.exigirAtivo();
    if (!identity) throw new PreviewExternoErro(403, 'IDENTIDADE_NAO_AUTENTICADA', 'Identidade autenticada obrigatória.');
    const contexto = await this.atual(canal, videoId, body);
    const path = await this.validarArquivo(contexto.projectId, body.relativePath, body.sha256, body.bytes);
    const existente = this.db.prepare('SELECT * FROM morph_preview_externo WHERE canal=? AND video_id=? AND revision_id=? AND sha256=?')
      .get(canal, videoId, contexto.revisionId, String(body.sha256)) as Record<string, unknown> | undefined;
    if (existente) {
      if (existente.relative_path !== path.relativePath || existente.bytes !== body.bytes || existente.revision_hash !== contexto.revisionHash || existente.snapshot_hash !== contexto.snapshotHash) {
        throw new PreviewExternoErro(409, 'PREVIEW_REGISTRO_DIVERGENTE', 'Já existe registro diferente para esta revisão e SHA.');
      }
      return this.publico(existente);
    }
    const registro: RegistroPreviewExterno = {
      id: randomUUID(), canal, videoId, ...contexto, relativePath: path.relativePath, sha256: String(body.sha256), bytes: Number(body.bytes),
      label: LABEL_PREVIEW_EXTERNO, state: ESTADO, registeredBy: identity, registeredAt: new Date().toISOString(),
    };
    this.db.prepare(`INSERT INTO morph_preview_externo
      (id,production_id,canal,video_id,project_id,revision_id,revision_hash,snapshot_hash,relative_path,sha256,bytes,label,state,registered_by,registered_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(registro.id, contexto.productionId, canal, videoId, contexto.projectId, contexto.revisionId, contexto.revisionHash,
      contexto.snapshotHash, registro.relativePath, registro.sha256, registro.bytes, registro.label, registro.state, identity, registro.registeredAt);
    return registro;
  }

  async consultar(canal: string, videoId: string, identity: string) {
    this.exigirAtivo();
    if (!identity) throw new PreviewExternoErro(403, 'IDENTIDADE_NAO_AUTENTICADA', 'Identidade autenticada obrigatória.');
    const contexto = await this.fonte.atual(canal, videoId);
    const row = this.db.prepare('SELECT * FROM morph_preview_externo WHERE canal=? AND video_id=? ORDER BY registered_at DESC LIMIT 1')
      .get(canal, videoId) as Record<string, unknown> | undefined;
    const registro = row ? this.publico(row) : null;
    const stale = Boolean(registro && (registro.productionId !== contexto.productionId || registro.projectId !== contexto.projectId || registro.revisionId !== contexto.revisionId ||
      registro.revisionHash !== contexto.revisionHash || registro.snapshotHash !== contexto.snapshotHash));
    let playbackUrl: string | null = null;
    if (registro && !stale) {
      await this.validarArquivo(registro.projectId, registro.relativePath, registro.sha256, registro.bytes);
      playbackUrl = `/api/morph/timeline/${encodeURIComponent(canal)}/${encodeURIComponent(videoId)}/external-preview/${encodeURIComponent(registro.id)}/arquivo`;
    }
    return { enabled: true, current: contexto, registration: registro, stale, playbackUrl, state: registro?.state ?? null, label: registro?.label ?? LABEL_PREVIEW_EXTERNO };
  }

  async arquivo(canal: string, videoId: string, id: string, identity: string) {
    this.exigirAtivo();
    if (!identity) throw new PreviewExternoErro(403, 'IDENTIDADE_NAO_AUTENTICADA', 'Identidade autenticada obrigatória.');
    const row = this.db.prepare('SELECT * FROM morph_preview_externo WHERE id=? AND canal=? AND video_id=?').get(id, canal, videoId) as Record<string, unknown> | undefined;
    if (!row || row.state !== ESTADO || row.label !== LABEL_PREVIEW_EXTERNO) throw new PreviewExternoErro(404, 'PREVIEW_INDISPONIVEL', 'Registro scratch indisponível.');
    const current = await this.fonte.atual(canal, videoId);
    if (row.production_id !== current.productionId || row.project_id !== current.projectId || row.revision_id !== current.revisionId || row.revision_hash !== current.revisionHash || row.snapshot_hash !== current.snapshotHash) {
      throw new PreviewExternoErro(409, 'PREVIEW_REVISAO_OBSOLETA', 'A prévia não corresponde à revisão OCE-67 atual.');
    }
    const path = await this.validarArquivo(String(row.project_id), row.relative_path, row.sha256, row.bytes);
    return { path: path.file, size: Number(row.bytes), mime: 'video/mp4', buffer: path.buffer };
  }

  private publico(row: Record<string, unknown>): RegistroPreviewExterno {
    return { id: String(row.id), productionId: String(row.production_id), canal: String(row.canal), videoId: String(row.video_id), projectId: String(row.project_id),
      revisionId: String(row.revision_id), revisionHash: String(row.revision_hash), snapshotHash: String(row.snapshot_hash),
      relativePath: String(row.relative_path), sha256: String(row.sha256), bytes: Number(row.bytes), label: LABEL_PREVIEW_EXTERNO,
      state: ESTADO, registeredBy: String(row.registered_by), registeredAt: String(row.registered_at) };
  }
}

type Resposta = (status: number, body: unknown) => void;
export async function tratarPreviewExterno(service: PreviewExterno, req: IncomingMessage, res: ServerResponse, path: string, json: Resposta,
  identificar: (req: IncomingMessage) => string | null): Promise<boolean> {
  const match = /^\/api\/morph\/timeline\/([^/]+)\/([^/]+)\/external-preview(?:\/([^/]+))?(?:\/arquivo)?$/.exec(path);
  if (!match) return false;
  try {
    const [, canalRaw, videoRaw, idRaw] = match;
    const canal = decodeURIComponent(canalRaw!), videoId = decodeURIComponent(videoRaw!);
    const identity = identificar(req);
    if (!identity) throw new PreviewExternoErro(403, 'IDENTIDADE_NAO_AUTENTICADA', 'Identidade autenticada obrigatória.');
    const arquivo = path.endsWith('/arquivo');
    if (req.method === 'GET' && idRaw && arquivo) {
      const id = decodeURIComponent(idRaw);
      const artifact = await service.arquivo(canal, videoId, id, identity);
      enviarArtefato(req, res, artifact); return true;
    }
    if (req.method === 'GET' && !idRaw && !arquivo) { json(200, await service.consultar(canal, videoId, identity)); return true; }
    if (req.method === 'POST' && !idRaw) {
      const body = JSON.parse(await new Promise<string>((ok, fail) => {
        let raw = '';
        const receber = (chunk: string) => {
          if (raw.length + chunk.length <= 16_384) { raw += chunk; return; }
          raw = ''; req.removeListener('data', receber); req.resume();
          fail(new PreviewExternoErro(413, 'PREVIEW_BODY_GRANDE', 'Pedido de registro muito grande.'));
        };
        req.setEncoding('utf8'); req.on('data', receber); req.on('end', () => ok(raw)); req.on('error', fail);
      })) as unknown;
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new PreviewExternoErro(400, 'PREVIEW_BODY_INVALIDO', 'Envie um objeto JSON.');
      const registration = await service.registrar(canal, videoId, body as Record<string, unknown>, identity);
      json(201, { registration, state: registration.state, label: registration.label }); return true;
    }
    json(405, { erro: 'Método não permitido.' }); return true;
  } catch (e) {
    if (e instanceof PreviewExternoErro) { json(e.status, { erro: e.message, codigo: e.codigo }); return true; }
    if (e instanceof SyntaxError) { json(400, { erro: 'JSON inválido.', codigo: 'PREVIEW_BODY_INVALIDO' }); return true; }
    json(404, { erro: 'Prévia externa indisponível.' }); return true;
  }
}
