import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, sep } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ArtefatoRevisao, EstadoRevisao, PapelArtefato, RevisaoVideo } from '../../shared/contrato.js';
import { transacao } from './banco.js';
import type { Barramento } from './eventos.js';

const papeis = new Set<PapelArtefato>(['roteiro', 'locucao', 'storyboard', 'contact_sheet', 'cover_candidate', 'preview', 'master', 'youtube', 'qa']);
const mimePorExtensao: Record<string, string> = {
  '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.md': 'text/markdown; charset=utf-8', '.pdf': 'application/pdf',
};
const estadoPermitido = new Set<EstadoRevisao>(['aguardando_revisao', 'substituida', 'aprovada', 'reprovada']);
type Manifesto = {
  schema_version: 1; review_id: string; channel_id: string; video_id: string; title: string;
  stage: string; version: string; status: EstadoRevisao; human_decision_required: boolean;
  created_at: string; source_manifest: string;
  artifacts: { id: string; role: PapelArtefato; version: string; path?: string; url?: string;
    mime?: string; sha256?: string; status?: 'available' | 'missing'; created_at?: string }[];
};

function conter(raiz: string, caminho: string) {
  const rel = relative(raiz, caminho);
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep));
}
function texto(value: unknown): value is string { return typeof value === 'string' && value.trim().length > 0; }
function parseJson(value: string) { return JSON.parse(value.replace(/^\uFEFF/, '')); }
function validarManifesto(value: unknown): Manifesto {
  if (!value || typeof value !== 'object') throw new Error('Manifesto de revisão inválido.');
  const m = value as Manifesto;
  if (m.schema_version !== 1 || !/^[a-z0-9][a-z0-9._-]{2,119}$/i.test(m.review_id) ||
      !texto(m.channel_id) || !texto(m.video_id) || !texto(m.title) || !texto(m.stage) || !texto(m.version) ||
      !estadoPermitido.has(m.status) || typeof m.human_decision_required !== 'boolean' ||
      !Number.isFinite(Date.parse(m.created_at)) || !texto(m.source_manifest) || isAbsolute(m.source_manifest) ||
      m.source_manifest.split(/[\\/]/).some(part => part === '..') || !Array.isArray(m.artifacts)) {
    throw new Error('Campos do manifesto de revisão inválidos.');
  }
  if (new Set(m.artifacts.map(a => a?.id)).size !== m.artifacts.length) throw new Error('IDs de artefato duplicados.');
  for (const a of m.artifacts) {
    const youtubeLink = a?.role === 'youtube' && texto(a.url);
    if (!a || !texto(a.id) || !papeis.has(a.role) || !texto(a.version) ||
        !youtubeLink && a.status !== 'missing' && (!texto(a.path) || isAbsolute(a.path!) || a.path!.split(/[\\/]/).some(part => part === '..')) ||
        a.status !== undefined && a.status !== 'available' && a.status !== 'missing' ||
        a.url !== undefined && (!texto(a.url) || !/^https:\/\//i.test(a.url))) throw new Error('Artefato inválido no manifesto.');
  }
  return m;
}
function resumo(m: Manifesto, artifacts: ArtefatoRevisao[], source: Record<string, unknown>): RevisaoVideo {
  const base = process.env.PAINEL_PUBLIC_URL ? new URL(process.env.PAINEL_PUBLIC_URL).origin : null;
  const rights = source.rights && typeof source.rights === 'object' ? (source.rights as Record<string, unknown>).status : null;
  const qa = source.qa && typeof source.qa === 'object' ? (source.qa as Record<string, unknown>).status : null;
  const publication = source.publication && typeof source.publication === 'object' ? (source.publication as Record<string, unknown>).status : null;
  return { id: m.review_id, canal_id: m.channel_id, video_id: m.video_id, titulo: m.title,
    etapa: m.stage, versao: m.version, estado: m.status, decisao_humana: m.human_decision_required,
    direitos_status: texto(source.rights_status) ? source.rights_status : texto(rights) ? rights : null,
    qa_status: texto(source.qa_status) ? source.qa_status : texto(qa) ? qa : null,
    publicacao_status: texto(source.publication_status) ? source.publication_status : texto(publication) ? publication : null,
    criada_em: new Date(m.created_at).toISOString(), manifesto: m.source_manifest, artefatos: artifacts,
    url: base ? `${base}/#/revisao/${encodeURIComponent(m.review_id)}` : null };
}

export class Revisoes {
  private readonly raizConfigurada: string;
  constructor(private readonly db: DatabaseSync, private readonly eventos: Barramento) {
    this.raizConfigurada = process.env.BRAIN_ROOT || (process.platform === 'win32' ? 'T:\\TARS-BRAIN' : '');
    db.exec(`CREATE TABLE IF NOT EXISTS revisao_manifesto (
      id TEXT PRIMARY KEY, digest TEXT NOT NULL, payload TEXT NOT NULL, caminho TEXT NOT NULL, indexada_em TEXT NOT NULL
    );`);
  }

  private async raiz() {
    if (!this.raizConfigurada) throw new Error('BRAIN_ROOT indisponível.');
    return realpath(this.raizConfigurada);
  }
  private async revisarArquivo(raiz: string, canalDiretorio: string, manifestoReal: string) {
    if (!conter(raiz, manifestoReal)) return;
    const bruto = await readFile(manifestoReal, 'utf8');
    const m = validarManifesto(parseJson(bruto));
    if (basename(manifestoReal).toLowerCase() !== `rev-${m.review_id}.json`.toLowerCase()) throw new Error('Nome de arquivo e ID de revisão não correspondem.');
    const digestManifesto = createHash('sha256').update(bruto).digest('hex');
    const anterior = this.db.prepare('SELECT digest FROM revisao_manifesto WHERE id = ?').get(m.review_id) as { digest?: string } | undefined;
    if (anterior) {
      if (anterior.digest !== digestManifesto) throw new Error(`Revisão imutável alterada: ${m.review_id}`);
      return;
    }
    const canalRaiz = await realpath(canalDiretorio);
    if (!conter(raiz, canalRaiz)) throw new Error('Canal fora da raiz de mídia.');
    const origem = await realpath(join(canalRaiz, m.source_manifest));
    if (!conter(canalRaiz, origem)) throw new Error('Manifesto de origem fora da raiz do canal.');
    const source = parseJson(await readFile(origem, 'utf8')) as Record<string, unknown>;
    if (source.channel_id !== m.channel_id || source.episode_id !== m.video_id) throw new Error('O manifesto não corresponde ao vídeo de origem.');

    const artifacts: ArtefatoRevisao[] = [];
    for (const a of m.artifacts) {
      if (a.role === 'youtube' && a.url && !a.path) {
        const link = new URL(a.url);
        if (!['youtube.com', 'www.youtube.com', 'youtu.be'].includes(link.hostname.toLowerCase())) throw new Error('URL oficial do YouTube inválida.');
        artifacts.push({ id: a.id, papel: a.role, versao: a.version, caminho: '', mime: 'text/html; charset=utf-8',
          sha256: '', tamanho: 0, modificado_ms: 0, url: link.toString(), estado: 'disponivel', criado_em: a.created_at ?? m.created_at });
        continue;
      }
      if (a.status === 'missing' || !a.path) {
        artifacts.push({ id: a.id, papel: a.role, versao: a.version, caminho: a.path ?? '',
          mime: a.mime ?? 'application/octet-stream', sha256: '', tamanho: 0, modificado_ms: 0, url: a.url ?? null,
          estado: 'ausente', criado_em: a.created_at ?? m.created_at });
        continue;
      }
      const mime = mimePorExtensao[extname(a.path!).toLowerCase()];
      if (!mime || a.mime && a.mime !== mime || a.url) throw new Error('Tipo ou endereço de artefato não permitido.');
      const path = await realpath(join(canalRaiz, a.path!));
      if (!conter(canalRaiz, path)) throw new Error('Artefato fora da raiz do canal.');
      const info = await stat(path);
      if (!info.isFile() || info.size < 1) throw new Error('Artefato incompleto ou vazio.');
      const digest = await new Promise<string>((resolve, reject) => {
        const hash = createHash('sha256');
        const input = createReadStream(path);
        input.on('data', chunk => hash.update(chunk));
        input.on('error', reject);
        input.on('end', () => resolve(hash.digest('hex')));
      });
      const depois = await stat(path);
      if (depois.size !== info.size || depois.mtimeMs !== info.mtimeMs) throw new Error('O artefato mudou durante a validação.');
      if (a.sha256 && a.sha256.toLowerCase() !== digest) throw new Error('Hash do artefato não confere.');
      artifacts.push({ id: a.id, papel: a.role, versao: a.version, caminho: a.path!, mime,
        sha256: digest, tamanho: info.size, modificado_ms: info.mtimeMs, url: null, estado: 'disponivel', criado_em: a.created_at ?? m.created_at });
    }
    const payload = resumo(m, artifacts, source);
    const evento = transacao(this.db, () => {
      const inserido = this.db.prepare('INSERT OR IGNORE INTO revisao_manifesto(id,digest,payload,caminho,indexada_em) VALUES(?,?,?,?,?)')
        .run(m.review_id, digestManifesto, JSON.stringify(payload), manifestoReal, new Date().toISOString());
      if (!inserido.changes) return null;
      return this.eventos.registrar({ fonte: 'brain', tipo: 'revisao.mudou', entidade: 'revisao', entidade_id: m.review_id,
        dados: { nome: m.title, resumo: `Nova revisão ${m.version} · ${m.stage}`, video_id: m.video_id, estado: m.status } });
    });
    if (evento) this.eventos.publicar(evento);
  }

  async reconciliar() {
    const raiz = await this.raiz();
    const canais = await readdir(join(raiz, '02-projetos', 'CANAIS'), { withFileTypes: true });
    for (const canal of canais) {
      if (!canal.isDirectory()) continue;
      const episodios = join(raiz, '02-projetos', 'CANAIS', canal.name, 'episodios');
      const dirs = await readdir(episodios, { withFileTypes: true }).catch(() => []);
      for (const episodio of dirs) {
        if (!episodio.isDirectory()) continue;
        const pasta = join(episodios, episodio.name, 'revisoes');
        const manifests = await readdir(pasta, { withFileTypes: true }).catch(() => []);
        for (const file of manifests) {
          if (!file.isFile() || !/^rev-[a-z0-9._-]+\.json$/i.test(file.name)) continue;
          const filePath = await realpath(join(pasta, file.name));
          try { await this.revisarArquivo(raiz, join(raiz, '02-projetos', 'CANAIS', canal.name), filePath); }
          catch (error) { process.stderr.write(`[revisoes] ${error instanceof Error ? error.message : 'Manifesto inválido.'}\n`); }
        }
      }
    }
  }

  listar() {
    const revisoes = (this.db.prepare('SELECT payload FROM revisao_manifesto ORDER BY indexada_em DESC').all() as { payload: string }[])
      .map(r => JSON.parse(r.payload) as RevisaoVideo)
      .sort((a, b) => b.criada_em.localeCompare(a.criada_em));
    return revisoes.map(revisao => revisao.estado === 'aguardando_revisao' && revisoes.some(outra =>
      outra.canal_id === revisao.canal_id && outra.video_id === revisao.video_id && outra.criada_em > revisao.criada_em)
      ? { ...revisao, estado: 'substituida' as const } : revisao);
  }
  obter(id: string) { return this.listar().find(r => r.id === id) ?? null; }
  porVideo(canal: string, video: string) { return this.listar().filter(r => r.canal_id === canal && r.video_id === video); }
  async arquivo(id: string, artifactId: string) {
    try {
      const review = this.obter(id);
      const artifact = review?.artefatos.find(a => a.id === artifactId);
      if (!review || !artifact || artifact.estado !== 'disponivel') return null;
      const root = await this.raiz();
      const row = this.db.prepare('SELECT caminho FROM revisao_manifesto WHERE id = ?').get(id) as { caminho?: string } | undefined;
      if (!row?.caminho) return null;
      const manifestoReal = await realpath(row.caminho);
      if (!conter(root, manifestoReal)) return null;
      const canalRoot = await realpath(dirname(dirname(dirname(dirname(manifestoReal)))));
      if (!conter(root, canalRoot)) return null;
      const source = parseJson(await readFile(await realpath(join(canalRoot, review.manifesto)), 'utf8')) as Record<string, unknown>;
      if (source.channel_id !== review.canal_id || source.episode_id !== review.video_id) return null;
      const file = await realpath(join(canalRoot, artifact.caminho));
      if (!conter(root, canalRoot) || !conter(canalRoot, file)) return null;
      const info = await stat(file);
      if (!info.isFile() || info.size !== artifact.tamanho || info.mtimeMs !== artifact.modificado_ms) return null;
      return { path: file, size: info.size, mime: artifact.mime };
    } catch { return null; }
  }
}

export function enviarArtefato(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse,
  artifact: { path: string; size: number; mime: string }) {
  const failRange = () => { res.writeHead(416, { 'Content-Range': `bytes */${artifact.size}`, 'Accept-Ranges': 'bytes' }); res.end(); };
  const range = req.headers.range;
  let start = 0, end = artifact.size - 1, status = 200;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) return failRange();
    if (!match[1]) { const suffix = Number(match[2]); if (!suffix) return failRange(); start = Math.max(0, artifact.size - suffix); }
    else start = Number(match[1]);
    if (match[2] && match[1]) end = Number(match[2]);
    if (start >= artifact.size || end < start) return failRange();
    end = Math.min(end, artifact.size - 1); status = 206;
  }
  const headers: Record<string, string | number> = {
    'Content-Type': artifact.mime, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=0, must-revalidate', 'X-Content-Type-Options': 'nosniff',
  };
  if (status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${artifact.size}`;
  res.writeHead(status, headers);
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(artifact.path, { start, end });
  stream.on('error', () => { if (!res.headersSent) res.writeHead(404); res.destroy(); });
  stream.pipe(res);
}
