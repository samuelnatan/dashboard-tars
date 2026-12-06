import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ArtefatoRevisao, ContextoEpisodioRevisao, EstadoRevisao, Evento, PapelArtefato, RevisaoVideo } from '../../shared/contrato.js';
import { transacao } from './banco.js';
import type { Barramento } from './eventos.js';
import { sha256 } from './review-outbox.js';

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
  project?: string; primary_artifact?: string;
  routing?: NonNullable<RevisaoVideo['roteamento']>;
  studio?: { line?: string; stage_key?: string; gate?: string; supersedes?: string; artifact_kinds?: Record<string, string> };
  artifacts: { id: string; role: PapelArtefato; version: string; path?: string; url?: string;
    mime?: string; sha256?: string; status?: 'available' | 'missing'; created_at?: string }[];
};

function conter(raiz: string, caminho: string) {
  const rel = relative(raiz, caminho);
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep));
}
function texto(value: unknown): value is string { return typeof value === 'string' && value.trim().length > 0; }
function parseJson(value: string) { return JSON.parse(value.replace(/^\uFEFF/, '')); }
const navegacaoInsegura = /[\\:%\x00-\x1f]|(?:^|\/)\.\.(?:\/|$)/;
function caminhoRelativo(value: unknown): value is string {
  return texto(value) && !isAbsolute(value) && !navegacaoInsegura.test(value);
}
const etapasLegadas: Record<string, string> = {
  titulos: 'editorial', roteiro: 'editorial', locucao: 'voz', preview_480p: 'previa',
  estatico: 'estatico', master: 'master', publicacao: 'publicacao',
};
type Origem = Record<string, unknown> & {
  current?: { review_id?: string; line?: string; stage?: string; version?: string };
  lines?: Record<string, { status?: string; gates?: Record<string, { status?: string; review_id?: string }>;
    stages?: Record<string, { status?: string; current_version?: string; review_ids?: string[] }> }>;
};
type Registro = { digest: string; payload: string; caminho: string };
const projetoE2E = 'e2e-generico';
const caminhoE2E = /(?:^|[\\/])02-projetos[\\/]e2e-generico(?:[\\/]|$)/i;

function mesmaEtapa(a: RevisaoVideo, b: RevisaoVideo) {
  return a.canal_id === b.canal_id && a.video_id === b.video_id &&
    (a.linha ?? 'principal') === (b.linha ?? 'principal') &&
    a.etapa === b.etapa && a.etapa_studio === b.etapa_studio && a.gate === b.gate;
}

function correspondeVersao(revisao: RevisaoVideo, versao: string) {
  const versaoEntrega = revisao.versao.match(/(?:^|-)(v\d{3}(?:-.*)?)$/)?.[1];
  return revisao.versao === versao || versaoEntrega === versao || versaoEntrega?.startsWith(versao + '-');
}

function estadoDaRevisao(revisao: RevisaoVideo, revisoes: RevisaoVideo[], fonte?: Origem) {
  const linha = revisao.linha ?? 'principal';
  const etapa = revisao.etapa_studio ?? revisao.etapa;
  const escopo = revisoes.filter(outra => mesmaEtapa(revisao, outra));
  const substituidas = new Set(escopo.map(outra => outra.substitui));
  const candidatas = escopo.filter(outra => outra.estado !== 'substituida' && !substituidas.has(outra.id));
  const dadosLinha = fonte?.lines?.[linha];
  const dadosEtapa = dadosLinha?.stages?.[etapa];
  const gate = revisao.gate ? dadosLinha?.gates?.[revisao.gate] : undefined;
  const current = fonte?.current;
  const ponteiroGlobal = revisoes.find(outra => outra.id === current?.review_id);
  // O ponteiro geral só se aplica ao escopo que ele identifica.
  const correnteDoEscopo = current?.line === linha && (!current.stage || current.stage === etapa) &&
    (!ponteiroGlobal || mesmaEtapa(revisao, ponteiroGlobal));
  const ponteiro = gate?.review_id ?? (correnteDoEscopo ? current?.review_id : undefined);
  const versao = dadosEtapa?.current_version ?? (correnteDoEscopo ? current?.version : undefined);
  const atual = ponteiro ? candidatas.find(outra => outra.id === ponteiro) :
    (versao ? candidatas.find(outra => correspondeVersao(outra, versao)) : undefined) ??
    candidatas.find(outra => dadosEtapa?.review_ids?.includes(outra.id)) ?? candidatas[0];
  const vigente = atual?.id === revisao.id && linha !== 'historica' &&
    (dadosLinha?.status ? dadosLinha.status === 'ativa' : !current?.line || current.line === linha);
  const substituida = substituidas.has(revisao.id) || !!atual && atual.id !== revisao.id;
  const estadoGate = gate?.review_id === revisao.id &&
    (gate.status === 'aprovado' ? 'aprovada' : gate.status === 'reprovado' ? 'reprovada' : undefined);
  const estado: EstadoRevisao = revisao.estado === 'aguardando_revisao'
    ? substituida ? 'substituida' : estadoGate || revisao.estado
    : revisao.estado;
  return { estado, vigente, revisao_atual: estado === 'substituida' && atual && atual.id !== revisao.id
    ? { id: atual.id, versao: atual.versao, artefato_principal: atual.artefato_principal }
    : undefined };
}

function validarManifesto(value: unknown): Manifesto {
  if (!value || typeof value !== 'object') throw new Error('Manifesto de revisão inválido.');
  const m = value as Manifesto;
  if (!m.channel_id && texto(m.project)) m.channel_id = m.project;
  if (m.schema_version !== 1 || !/^[a-z0-9][a-z0-9._-]{2,119}$/i.test(m.review_id) ||
      !texto(m.channel_id) || !texto(m.video_id) || !texto(m.title) || !texto(m.stage) || !texto(m.version) ||
      !estadoPermitido.has(m.status) || typeof m.human_decision_required !== 'boolean' ||
      !Number.isFinite(Date.parse(m.created_at)) || !caminhoRelativo(m.source_manifest) || !Array.isArray(m.artifacts)) {
    throw new Error('Campos do manifesto de revisão inválidos.');
  }
  if (new Set(m.artifacts.map(a => a?.id)).size !== m.artifacts.length) throw new Error('IDs de artefato duplicados.');
  for (const a of m.artifacts) {
    const youtubeLink = a?.role === 'youtube' && texto(a.url);
    if (!a || !texto(a.id) || !papeis.has(a.role) || !texto(a.version) ||
        !youtubeLink && a.status !== 'missing' && !caminhoRelativo(a.path) ||
        a.status !== undefined && a.status !== 'available' && a.status !== 'missing' ||
        a.url !== undefined && (!texto(a.url) || !/^https:\/\//i.test(a.url))) throw new Error('Artefato inválido no manifesto.');
  }
  if (m.studio !== undefined && (!m.studio || typeof m.studio !== 'object' ||
      [m.studio.line, m.studio.stage_key, m.studio.gate, m.studio.supersedes]
        .some(value => value !== undefined && !texto(value)))) throw new Error('Bloco STUDIO inválido.');
  if (m.primary_artifact !== undefined && !m.artifacts.some(a => a.id === m.primary_artifact)) {
    throw new Error('Artefato principal ausente.');
  }
  if (m.routing !== undefined && (!m.routing || !/^[A-Za-z0-9][A-Za-z0-9_-]{1,39}$/.test(m.routing.responsible_bot) ||
      !/^[A-Z][A-Z0-9]{1,9}-[0-9]+$/.test(m.routing.linear_issue) || !/^[a-z0-9_]+$/.test(m.routing.next_stage))) {
    throw new Error('Roteamento da revisão inválido.');
  }
  return m;
}
function resumo(m: Manifesto, artifacts: ArtefatoRevisao[], source: Record<string, unknown>, projeto: string): RevisaoVideo {
  const rights = source.rights && typeof source.rights === 'object' ? (source.rights as Record<string, unknown>).status : null;
  const qa = source.qa && typeof source.qa === 'object' ? (source.qa as Record<string, unknown>).status : null;
  const publication = source.publication && typeof source.publication === 'object' ? (source.publication as Record<string, unknown>).status : null;
  return { id: m.review_id, canal_id: m.channel_id, video_id: m.video_id, titulo: m.title,
    projeto, sem_canal: projeto !== 'canais', roteamento: m.routing,
    etapa: m.stage, versao: m.version, estado: m.status, decisao_humana: m.human_decision_required,
    linha: m.studio?.line ?? 'principal', etapa_studio: m.studio?.stage_key ?? etapasLegadas[m.stage] ?? m.stage,
    gate: m.studio?.gate, substitui: m.studio?.supersedes,
    artefato_principal: m.primary_artifact,
    direitos_status: texto(source.rights_status) ? source.rights_status : texto(rights) ? rights : null,
    qa_status: texto(source.qa_status) ? source.qa_status : texto(qa) ? qa : null,
    publicacao_status: texto(source.publication_status) ? source.publication_status : texto(publication) ? publication : null,
    criada_em: new Date(m.created_at).toISOString(), manifesto: m.source_manifest,
    artefatos: artifacts.map(artefato => ({
      ...artefato, tipo_studio: typeof m.studio?.artifact_kinds?.[artefato.id] === 'string' ? m.studio.artifact_kinds[artefato.id] : undefined,
    })),
    url: null };
}

export class Revisoes {
  private readonly raizConfigurada: string;
  private readonly fontes = new Map<string, Origem>();
  private readonly episodios = new Map<string, string>();
  private readonly divergentes = new Set<string>();
  private sincronizacao?: Promise<void>;
  constructor(private readonly db: DatabaseSync, private readonly eventos: Barramento, private readonly modoTeste = false) {
    this.raizConfigurada = process.env.BRAIN_ROOT || (process.platform === 'win32' ? 'T:\\TARS-BRAIN' : '');
    db.exec(`CREATE TABLE IF NOT EXISTS revisao_manifesto (
      id TEXT PRIMARY KEY, digest TEXT NOT NULL, payload TEXT NOT NULL, caminho TEXT NOT NULL, indexada_em TEXT NOT NULL
    );`);
  }

  projetoVisivel(projeto: unknown) {
    return this.modoTeste || typeof projeto !== 'string' || projeto.toLowerCase() !== projetoE2E;
  }

  caminhoVisivel(caminho: string) {
    return this.modoTeste || !caminhoE2E.test(caminho);
  }

  private registroVisivel(registro: Pick<Registro, 'payload' | 'caminho'>, revisao: RevisaoVideo) {
    return this.caminhoVisivel(registro.caminho) && this.projetoVisivel(revisao.projeto) &&
      this.projetoVisivel(revisao.canal_id) && existsSync(registro.caminho);
  }

  eventoVisivel(evento: Evento) {
    if (evento.tipo !== 'revisao.mudou') return true;
    if (!this.projetoVisivel(evento.dados.projeto)) return false;
    const registro = this.db.prepare('SELECT payload, caminho FROM revisao_manifesto WHERE id = ?')
      .get(evento.entidade_id) as Pick<Registro, 'payload' | 'caminho'> | undefined;
    return !registro || this.registroVisivel(registro, JSON.parse(registro.payload) as RevisaoVideo);
  }

  private async raiz() {
    if (!this.raizConfigurada) throw new Error('BRAIN_ROOT indisponível.');
    return realpath(this.raizConfigurada);
  }
  private async revisarArquivo(canalRaiz: string, episodioRaiz: string, candidato: string, preferido: boolean) {
    const manifestoReal = await realpath(candidato);
    if (!conter(episodioRaiz, manifestoReal)) throw new Error('Revisão fora do episódio.');
    const bruto = await readFile(manifestoReal);
    const m = validarManifesto(parseJson(bruto.toString('utf8')));
    if (basename(manifestoReal).toLowerCase() !== `rev-${m.review_id}.json`.toLowerCase()) throw new Error('Nome de arquivo e ID de revisão não correspondem.');
    if (preferido && dirname(manifestoReal) !== join(episodioRaiz, 'DOCS', 'revisoes', m.review_id)) {
      throw new Error('O diretório canônico não corresponde à revisão.');
    }
    const digestManifesto = createHash('sha256').update(bruto).digest('hex');
    const raiz = await this.raiz();
    const projeto = relative(raiz, canalRaiz).split(sep)[1]?.toLowerCase();
    if (!projeto || !this.projetoVisivel(projeto) || !this.projetoVisivel(m.channel_id) ||
        m.project && m.project !== projeto) throw new Error('Projeto incompatível.');
    const origem = await realpath(join(canalRaiz, m.source_manifest));
    if (dirname(origem) !== episodioRaiz || projeto === 'canais' && basename(origem) !== 'episodio.json') {
      throw new Error('Manifesto de origem fora da pasta do trabalho.');
    }
    const source = parseJson(await readFile(origem, 'utf8')) as Origem;
    if (projeto === 'canais' ? source.channel_id !== m.channel_id || source.episode_id !== m.video_id :
      source.project !== projeto || m.channel_id !== projeto || source.work_id !== m.video_id) {
      throw new Error('O manifesto não corresponde ao trabalho de origem.');
    }
    this.fontes.set(`${m.channel_id}/${m.video_id}`, source);
    this.episodios.set(`${m.channel_id}/${m.video_id}`, episodioRaiz);
    const anterior = this.db.prepare('SELECT digest, caminho, payload FROM revisao_manifesto WHERE id = ?').get(m.review_id) as Registro | undefined;
    if (anterior) {
      const anteriorPayload = JSON.parse(anterior.payload) as RevisaoVideo;
      if (anterior.digest === digestManifesto &&
          (!anteriorPayload.artefatos.some(a => a.diagnostico) || !preferido && anterior.caminho !== manifestoReal)) {
        if (preferido || anterior.caminho === manifestoReal) {
          const dados = { ...resumo(m, anteriorPayload.artefatos, source, projeto), manifesto_sha256: digestManifesto,
            decisao_disponivel: !!m.routing && preferido };
          const payload = JSON.stringify(dados);
          if (payload !== anterior.payload || manifestoReal !== anterior.caminho) {
            this.db.prepare('UPDATE revisao_manifesto SET caminho = ?, payload = ? WHERE id = ?').run(manifestoReal, payload, m.review_id);
          }
        }
        return;
      }
      if (anterior.digest !== digestManifesto) this.divergentes.add(m.review_id);
      const legado = dirname(anterior.caminho) === join(episodioRaiz, 'revisoes');
      if (anterior.digest !== digestManifesto && (!preferido || !legado)) throw new Error(`Manifesto divergente: ${m.review_id}`);
    }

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
      const ausente = (diagnostico: string): ArtefatoRevisao => ({
        id: a.id, papel: a.role, versao: a.version, caminho: a.path!, mime, sha256: a.sha256 ?? '',
        tamanho: 0, modificado_ms: 0, url: null, estado: 'ausente', criado_em: a.created_at ?? m.created_at, diagnostico,
      });
      const path = await realpath(join(canalRaiz, a.path!)).catch(() => null);
      if (!path) { artifacts.push(ausente('Arquivo ausente.')); continue; }
      if (!conter(canalRaiz, path)) throw new Error('Artefato fora da raiz do canal.');
      const info = await stat(path);
      if (!info.isFile() || info.size < 1) { artifacts.push(ausente('Arquivo incompleto ou vazio.')); continue; }
      const digest = await new Promise<string>((resolve, reject) => {
        const hash = createHash('sha256');
        const input = createReadStream(path);
        input.on('data', chunk => hash.update(chunk));
        input.on('error', reject);
        input.on('end', () => resolve(hash.digest('hex')));
      });
      const depois = await stat(path);
      if (depois.size !== info.size || depois.mtimeMs !== info.mtimeMs) throw new Error('O artefato mudou durante a validação.');
      if (a.sha256 && a.sha256.toLowerCase() !== digest) { artifacts.push(ausente('SHA-256 divergente do manifesto.')); continue; }
      artifacts.push({ id: a.id, papel: a.role, versao: a.version, caminho: a.path!, mime,
        sha256: digest, tamanho: info.size, modificado_ms: info.mtimeMs, url: null, estado: 'disponivel', criado_em: a.created_at ?? m.created_at });
    }
    const payload = { ...resumo(m, artifacts, source, projeto), manifesto_sha256: digestManifesto, decisao_disponivel: !!m.routing && preferido };
    if (anterior) {
      this.db.prepare('UPDATE revisao_manifesto SET digest = ?, payload = ?, caminho = ? WHERE id = ?')
        .run(digestManifesto, JSON.stringify(payload), manifestoReal, m.review_id);
      return;
    }
    const evento = transacao(this.db, () => {
      const inserido = this.db.prepare('INSERT OR IGNORE INTO revisao_manifesto(id,digest,payload,caminho,indexada_em) VALUES(?,?,?,?,?)')
        .run(m.review_id, digestManifesto, JSON.stringify(payload), manifestoReal, new Date().toISOString());
      if (!inserido.changes) return null;
      return this.eventos.registrar({ fonte: 'brain', tipo: 'revisao.mudou', entidade: 'revisao', entidade_id: m.review_id,
        dados: { nome: m.title, resumo: `Nova revisão ${m.version} · ${m.stage}`, video_id: m.video_id, estado: m.status, projeto } });
    });
    if (evento) this.eventos.publicar(evento);
  }

  reconciliar() {
    this.sincronizacao ??= this.varrer().finally(() => { this.sincronizacao = undefined; });
    return this.sincronizacao;
  }

  private async varrer() {
    const raiz = await this.raiz();
    const pastaProjetos = join(raiz, '02-projetos');
    const canais = await readdir(join(pastaProjetos, 'CANAIS'), { withFileTypes: true }).catch(() => []);
    for (const canal of canais) {
      if (!canal.isDirectory()) continue;
      const base = join(pastaProjetos, 'CANAIS', canal.name);
      await this.varrerTrabalhos(base, join(base, 'episodios'), true);
    }
    for (const projeto of await readdir(pastaProjetos, { withFileTypes: true })) {
      if (!projeto.isDirectory() || projeto.name.toLowerCase() === 'canais' || !this.projetoVisivel(projeto.name)) continue;
      const base = join(pastaProjetos, projeto.name);
      await this.varrerTrabalhos(base, base, false);
    }
  }

  private async varrerTrabalhos(base: string, pasta: string, aceitarLegado: boolean) {
    if (await realpath(base).catch(() => null) !== base) return;
    const trabalhos = await readdir(pasta, { withFileTypes: true }).catch(() => []);
    for (const trabalho of trabalhos) {
        if (!trabalho.isDirectory()) continue;
        const raizEp = join(pasta, trabalho.name);
        if (await realpath(raizEp).catch(() => null) !== raizEp) continue;
        const novo = join(raizEp, 'DOCS', 'revisoes');
        const dirs = await readdir(novo, { withFileTypes: true }).catch(() => []);
        const pastas = dirs.filter(dir => dir.isDirectory()).map(dir => join(novo, dir.name));
        const legado = join(raizEp, 'revisoes');
        for (const pasta of aceitarLegado ? [...pastas, legado] : pastas) {
          const manifests = await readdir(pasta, { withFileTypes: true }).catch(() => []);
          for (const file of manifests) {
            if (!file.isFile() || !/^rev-[a-z0-9._-]+\.json$/i.test(file.name)) continue;
            try { await this.revisarArquivo(base, raizEp, join(pasta, file.name), pasta !== legado); }
            catch { /* Arquivos parciais ou inválidos são reavaliados no próximo ciclo. */ }
          }
        }
    }
  }

  private revisoesIndexadas() {
    const registros = this.db.prepare('SELECT payload, caminho FROM revisao_manifesto ORDER BY indexada_em DESC')
      .all() as Pick<Registro, 'payload' | 'caminho'>[];
    return registros.flatMap(registro => {
      const revisao = JSON.parse(registro.payload) as RevisaoVideo;
      return this.registroVisivel(registro, revisao) ? [revisao] : [];
    })
      .sort((a, b) => b.criada_em.localeCompare(a.criada_em) ||
        b.versao.localeCompare(a.versao, 'pt-BR', { numeric: true }) || b.id.localeCompare(a.id));
  }

  listar() {
    const base = process.env.PAINEL_PUBLIC_URL ? new URL(process.env.PAINEL_PUBLIC_URL).origin : null;
    const revisoes = this.revisoesIndexadas();
    return revisoes.map(revisao => {
      const fonte = this.fontes.get(`${revisao.canal_id}/${revisao.video_id}`);
      const situacao = estadoDaRevisao(revisao, revisoes, fonte);
      const principal = revisao.artefato_principal;
      const link = `/#/revisao/${encodeURIComponent(revisao.id)}${principal ? `/artefato/${encodeURIComponent(principal)}` : ''}`;
      const diagnostico = this.divergentes.has(revisao.id) ? 'manifesto_divergente' : undefined;
      return { ...revisao, ...situacao, url: base ? base + link : null, diagnostico,
        decisao_disponivel: revisao.decisao_disponivel && !diagnostico && situacao.vigente && situacao.estado === 'aguardando_revisao' };
    });
  }
  obter(id: string) { return this.listar().find(r => r.id === id) ?? null; }
  porVideo(canal: string, video: string) { return this.listar().filter(r => r.canal_id === canal && r.video_id === video); }
  fixture(id: string, projeto?: string) {
    const review = this.obter(id);
    return !!review && (this.fontes.get(`${review.canal_id}/${review.video_id}`)?.test === true ||
      !!projeto && review.sem_canal && review.projeto === projeto);
  }
  async contexto(canal: string, video: string): Promise<ContextoEpisodioRevisao> {
    if (!this.porVideo(canal, video).length) return { linhas: [], historico: [] };
    const chave = `${canal}/${video}`;
    const origem = this.fontes.get(chave);
    const episodio = this.episodios.get(chave);
    const linhas = Object.entries(origem?.lines ?? {}).map(([id, linha]) => ({
      id, status: linha.status ?? 'nao_registrado',
      gates: Object.entries(linha.gates ?? {}).map(([gate, dados]) => ({ id: gate, status: dados.status ?? 'nao_registrado' })),
      etapas: Object.entries(linha.stages ?? {}).map(([etapa, dados]) => ({ id: etapa, status: dados.status ?? 'nao_registrado' })),
    }));
    const historico: ContextoEpisodioRevisao['historico'] = [];
    if (episodio && linhas.some(linha => linha.id === 'historica' && linha.status === 'congelada')) {
      const inventario = join(episodio, '_MIGRACAO', 'VERSOES-v001-v017.csv');
      const real = await realpath(inventario).catch(() => null);
      const csv = real && conter(episodio, real) ? await readFile(real, 'utf8').catch(() => '') : '';
      for (const linha of csv.split(/\r?\n/).slice(1)) {
        const campos = linha.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)?.map(campo => campo.replace(/,$/, '').replace(/^"|"$/g, '').replaceAll('""', '"'));
        if (campos && /^v\d{3}$/.test(campos[0] ?? '') && /^\d+$/.test(campos[1] ?? '')) {
          historico.push({ versao: campos[0]!, arquivos: Number(campos[1]), direitos: campos[6] ?? '' });
        }
      }
    }
    return { linhas, historico: historico.reverse() };
  }

  async alvoDecisao(id: string, artifactId: string, hash: string) {
    await this.reconciliar();
    const review = this.obter(id);
    const registro = this.db.prepare('SELECT * FROM revisao_manifesto WHERE id = ?').get(id) as Registro | undefined;
    if (!review || !registro || !review.vigente || review.diagnostico || !review.decisao_humana || !review.decisao_disponivel ||
        review.estado !== 'aguardando_revisao' || review.linha === 'historica' || registro.digest !== hash) return null;
    const bytes = await readFile(registro.caminho).catch(() => null);
    if (!bytes || sha256(bytes) !== hash) return null;
    const manifesto = validarManifesto(parseJson(bytes.toString('utf8')));
    if (manifesto.primary_artifact && manifesto.primary_artifact !== artifactId) return null;
    const artefato = manifesto.artifacts.find(a => a.id === artifactId);
    const arquivo = await this.arquivo(id, artifactId);
    if (!arquivo || !artefato?.path || !artefato.sha256) return null;
    const digest = arquivo.buffer ? sha256(arquivo.buffer) : await new Promise<string | null>(resolve => {
      const hash = createHash('sha256');
      const stream = createReadStream(arquivo.path);
      stream.on('data', chunk => hash.update(chunk));
      stream.on('error', () => resolve(null));
      stream.on('end', () => resolve(hash.digest('hex')));
    });
    if (digest !== artefato.sha256.toLowerCase()) return null;
    const origem = join(arquivo.canalRoot, manifesto.source_manifest);
    const atual = parseJson(await readFile(origem, 'utf8')) as Origem;
    const situacao = estadoDaRevisao(JSON.parse(registro.payload) as RevisaoVideo, this.revisoesIndexadas(), atual);
    if (!situacao.vigente || situacao.estado !== 'aguardando_revisao') return null;
    const episodio = dirname(origem);
    const docs = await realpath(join(episodio, 'DOCS'));
    const pastaRevisoes = await realpath(join(docs, 'revisoes'));
    if (pastaRevisoes !== join(episodio, 'DOCS', 'revisoes')) return null;
    const decisoes = join(pastaRevisoes, 'decisoes');
    await mkdir(decisoes).catch(error => { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; });
    if (await realpath(decisoes) !== decisoes) return null;
    return { review, manifesto, artefato, decisoes, raiz: await this.raiz() };
  }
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
      const partes = relative(root, manifestoReal).split(sep);
      if (partes[0] !== '02-projetos') return null;
      const canal = partes[1]?.toLowerCase() === 'canais';
      if (canal && partes[3] !== 'episodios') return null;
      const canalRoot = join(root, ...partes.slice(0, canal ? 3 : 2));
      const trabalho = join(root, ...partes.slice(0, canal ? 5 : 3));
      const origem = await realpath(join(canalRoot, review.manifesto));
      if (dirname(origem) !== trabalho) return null;
      const source = parseJson(await readFile(origem, 'utf8')) as Record<string, unknown>;
      if (canal ? source.channel_id !== review.canal_id || source.episode_id !== review.video_id :
        source.project !== review.projeto || source.work_id !== review.video_id) return null;
      const file = await realpath(join(canalRoot, artifact.caminho));
      if (!conter(root, canalRoot) || !conter(canalRoot, file)) return null;
      const info = await stat(file);
      if (!info.isFile() || info.size !== artifact.tamanho || info.mtimeMs !== artifact.modificado_ms) return null;
      const buffer = artifact.mime.startsWith('text/markdown') ? await readFile(file) : undefined;
      if (buffer && (buffer.length !== info.size || sha256(buffer) !== artifact.sha256)) return null;
      return { path: file, size: info.size, mime: artifact.mime, canalRoot, buffer };
    } catch { return null; }
  }

  async referencia(id: string, artefato: string, caminho: string) {
    try {
      if (!caminhoRelativo(caminho)) return null;
      const documento = await this.arquivo(id, artefato);
      if (!documento?.mime.startsWith('text/markdown')) return null;
      const file = await realpath(resolve(dirname(documento.path), caminho));
      const mime = mimePorExtensao[extname(file).toLowerCase()];
      if (!conter(documento.canalRoot, file) || !mime) return null;
      if (!mime.startsWith('image/')) {
        const review = this.obter(id);
        const relativo = relative(documento.canalRoot, file).split(sep).join('/');
        const vinculado = review?.artefatos.find(a => a.caminho === relativo && a.estado === 'disponivel');
        return vinculado ? this.arquivo(id, vinculado.id) : null;
      }
      const info = await stat(file);
      return info.isFile() && info.size > 0 ? { path: file, size: info.size, mime } : null;
    } catch { return null; }
  }
}

export function enviarArtefato(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse,
  artifact: { path: string; size: number; mime: string; buffer?: Buffer }) {
  const failRange = () => { res.writeHead(416, { 'Content-Range': `bytes */${artifact.size}`, 'Accept-Ranges': 'bytes' }); res.end(); };
  const aceitaRange = artifact.mime.startsWith('video/') || artifact.mime.startsWith('audio/');
  const range = aceitaRange ? req.headers.range : undefined;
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
    'Content-Type': artifact.mime, 'Content-Length': end - start + 1,
    'Cache-Control': 'private, max-age=0, must-revalidate', 'X-Content-Type-Options': 'nosniff',
  };
  if (aceitaRange) headers['Accept-Ranges'] = 'bytes';
  if (status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${artifact.size}`;
  res.writeHead(status, headers);
  if (req.method === 'HEAD') return res.end();
  if (artifact.buffer) return res.end(artifact.buffer.subarray(start, end + 1));
  const stream = createReadStream(artifact.path, { start, end });
  stream.on('error', () => { if (!res.headersSent) res.writeHead(404); res.destroy(); });
  stream.pipe(res);
}
