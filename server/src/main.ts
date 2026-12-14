import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, isAbsolute, join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from 'node:process';
import { pastaDados, abrirBanco } from './banco.js';
import { Barramento } from './eventos.js';
import { Cache, orca as cli } from './fontes.js';
import { areas, coluna, criarTarefa, labelPessoal, monitorarLinear, type EstadoLinear } from './linear.js';
import { monitorarOrca, type EstadoOrca } from './orca.js';
import { filaDecisao } from './decisoes.js';
import { ConflitoFoco, Foco } from './foco.js';
import { lerCorpo, RequisicaoInvalida } from './http.js';
import { monitorarBrain } from './brain.js';
import { YouTube, youtubeCallbackRedirect } from './youtube.js';
import { enviarArtefato, Revisoes } from './revisoes.js';
import { carregarWebhookReview } from './review-config.js';
import { ErroReview, FeedbackReview, type AutorReview } from './review-service.js';
import { postarDecisao } from './review-webhook.js';
import { Execucao, ExecucaoErro, portaDeExecucao, validarPedido } from './morph/execucao.js';
import { ErroRoteador, PortaRoteadora } from './morph/standalone/roteador.js';
import { rotasExecucao } from '../../shared/morph-execucao.js';
import { rotasCanais } from '../../shared/morph-canais.js';
import { Canais, CanaisErro } from './morph/canais.js';
import { Inteligencia } from './morph/inteligencia.js';
import { tratarInteligencia } from './morph/inteligencia-rotas.js';
import { ClienteYouTubeReal } from './morph/inteligencia-youtube.js';
import { ClienteYouTubeFalso } from './morph/inteligencia-fake.js';
import { DnaDosCanais } from './morph/dna.js';
import { tratarDna } from './morph/dna-rotas.js';
import { Producao } from './morph/producao.js';
import { Roteiros } from './morph/roteiro.js';
import { tratarRoteiros } from './morph/roteiro-rotas.js';
import { RoteiroSkills } from './morph/roteiro-skills.js';
import { tratarProducao } from './morph/producao-rotas.js';
import { BibliotecaCriativa } from './morph/biblioteca/biblioteca.js';
import { tratarBiblioteca } from './morph/biblioteca/rotas.js';
import { Amostras } from './morph/biblioteca/amostras.js';
import { StudioLab } from './morph/lab.js';
import { tratarLab } from './morph/lab-rotas.js';
import { Qa } from './morph/qa.js';
import { tratarQa } from './morph/qa-rotas.js';
import { BrainArquivos } from './morph/brain-port.js';
import { Memoria } from './morph/memoria.js';
import { tratarMemoria } from './morph/memoria-rotas.js';
import { criarMorph } from './morph/index.js';
import { criarRender } from './morph/render.js';
import { rotasRender } from './morph/fila-http.js';
import { MotorIndisponivel } from './morph/porta.js';
import { Arquivos, ArquivosErro, rotasArquivos } from './morph/arquivos.js';
import { rotasMorph } from '../../shared/morph.js';
import { criarVoz } from './morph/voz/index.js';
import { Revisoes as RevisoesMorph } from './morph/revisoes.js';
import { tratarRevisoes } from './morph/revisoes-rotas.js';
import { ReviewEsteira } from './morph/review-esteira.js';
import { tratarReviewEsteira } from './morph/review-esteira-rotas.js';
import { ConexoesErro, criarConexoes } from './morph/conexoes.js';
import { tratarConexoes } from './morph/conexoes-rotas.js';
import { Chat } from './morph/chat.js';
import { tratarChat } from './morph/chat-rotas.js';
import { hasTrustedProductionConnectionsMode, openConnectionsVaultSafely, testOnlyDpapiProtector } from './morph/connections-vault.js';
import { rotasConnections, tratarConnections } from './morph/connections-vault-routes.js';
import { tratarVoz } from './morph/voz/rotas.js';
import { tratarTimeline } from './morph/timeline-rotas.js';
import { TimelinePersistencia } from './morph/timeline-persistencia.js';
import { EditorRenderJobs } from './morph/editor-render.js';
import { habilitarPreviewExternoScratch, PreviewExterno, tratarPreviewExterno } from './morph/preview-externo.js';
import { canonico, sha256Texto } from './morph/revisoes-diff.js';

if (process.env.NODE_TEST_CONTEXT === undefined) {
  try {
    loadEnvFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
// Preserve the old Fish env-key configuration for the provider adapter only, then remove it from
// the environment inherited by child processes. The DPAPI vault is preferred when configured.
const legacyFishKey = process.env.FISH_AUDIO_API_KEY || process.env.FISH_API_KEY;
delete process.env.FISH_AUDIO_API_KEY;
delete process.env.FISH_API_KEY;
import { rotas, tarefaPessoal, type Brain, type EstadoPainel, type SaudeFonte } from '../../shared/contrato.js';

const desligado: SaudeFonte = { estado: 'desligado', aviso: 'Fonte indisponível.' };
const estado: EstadoPainel = {
  evento_id: 0, tarefas: [], areas: [], projetos: [], agents: [], decisoes: [],
  foco_ativo: null, foco_hoje_s: 0,
  saude: { linear: desligado, orca: desligado, brain: desligado },
};
const staticRoot = fileURLToPath(new URL('../../../web/dist', import.meta.url));
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};
const porta = Number(process.env.PAINEL_PORTA || 4411);
const origin = `http://127.0.0.1:${porta}`;
const publicUrl = process.env.PAINEL_PUBLIC_URL ? new URL(process.env.PAINEL_PUBLIC_URL) : null;
if (publicUrl && (publicUrl.protocol !== 'https:' || !publicUrl.hostname.toLowerCase().endsWith('.ts.net') ||
    publicUrl.pathname !== '/' || publicUrl.search || publicUrl.hash)) {
  throw new Error('PAINEL_PUBLIC_URL deve ser a origem HTTPS *.ts.net do Tailscale Serve, sem caminho ou query.');
}
const reviewTest = process.env.PAINEL_REVIEW_TEST === '1';
if (reviewTest && (!isAbsolute(process.env.BRAIN_ROOT ?? '') || !isAbsolute(process.env.PAINEL_DADOS ?? ''))) {
  throw new Error('O modo de teste de revisão exige BRAIN_ROOT e PAINEL_DADOS absolutos e isolados.');
}
const db = abrirBanco();
export const morph = criarMorph();
const arquivos = new Arquivos(() => process.env.BRAIN_ROOT || (process.platform === 'win32' ? 'T:\\TARS-BRAIN' : ''));
const inTest = Boolean(process.env.NODE_TEST_CONTEXT);
const previewMode = reviewTest || process.env.PAINEL_PREVIEW === '1' || process.env.PAINEL_MODE?.toLowerCase() === 'preview' || (!inTest && !hasTrustedProductionConnectionsMode());
const connectionsRoot = inTest ? process.env.PAINEL_DADOS ?? '' : undefined;
const connectionsVault = previewMode && !inTest ? null : await openConnectionsVaultSafely(connectionsRoot, inTest ? { protector: testOnlyDpapiProtector() } : {});
if (!connectionsVault) console.error('Connections vault unavailable; secret APIs disabled.');
const voz = criarVoz(db, morph, process.env, process.env.BRAIN_ROOT ?? null, () => connectionsVault?.secretFor('fish', 'morph-voice', legacyFishKey), () => connectionsVault?.modelFor('fish', 'morph-voice'));
const revisoesMorph = new RevisoesMorph(db, arquivos, { queda: process.env.MORPH_REVISOES_QUEDA });
let previewRoot = resolve(process.env.BRAIN_ROOT ?? '');
let previewDataRoot = resolve(pastaDados());
let tempRoot = resolve(tmpdir());
try { previewRoot = realpathSync(previewRoot); previewDataRoot = realpathSync(previewDataRoot); tempRoot = realpathSync(tempRoot); }
catch { previewRoot = ''; previewDataRoot = ''; }
const previewExternoHabilitado = habilitarPreviewExternoScratch({ preview: process.env.PAINEL_PREVIEW === '1',
  explicitOptIn: process.env.MORPH_EXTERNAL_PREVIEW_SCRATCH === '1', root: previewRoot, dataDir: previewDataRoot, tempRoot });
const previewExterno = new PreviewExterno(db, previewRoot, {
  async atual(canal, videoId) {
    const ep = await arquivos.episodio(canal, videoId);
    const projectId = ep.motor?.projeto;
    if (!projectId) throw new Error('Episódio sem projeto MORPH scratch vinculado.');
    const productionProject = producao.projetoMotor(canal, videoId);
    if (productionProject !== projectId) throw new Error('Produção scratch ausente ou vinculada a outro projeto.');
    const lista = await revisoesMorph.listar(canal, videoId);
    if (!lista.cabeca) throw new Error('Episódio sem revisão OCE-67 atual.');
    const ref = lista.revisoes.find(r => r.id === lista.cabeca);
    if (!ref?.integra) throw new Error('Head OCE-67 inválido.');
    const aberta = await revisoesMorph.abrir(canal, videoId, ref.id);
    if (!aberta.atual || aberta.revisao.hash !== ref.hash || !aberta.timeline) throw new Error('A revisão OCE-67 mudou durante a leitura.');
    const snapshot = aberta.timeline as Record<string, unknown>;
    const linha = await morph.porta.lerLinha(projectId) as { documento?: unknown };
    if (!linha.documento || typeof linha.documento !== 'object' || Array.isArray(linha.documento) ||
      canonico({ ...(linha.documento as Record<string, unknown>), ativos: snapshot.ativos }) !== canonico(snapshot)) {
      throw new Error('A timeline editável diverge do snapshot OCE-67 atual.');
    }
    return { productionId: videoId, projectId, revisionId: ref.id, revisionHash: ref.hash, snapshotHash: sha256Texto(canonico(aberta.timeline)) };
  },
}, previewExternoHabilitado);
export const render = criarRender(db, porta, pastaDados());
const eventos: Barramento = new Barramento(db, evento => revisoes.eventoVisivel(evento));
const linear = new Cache<EstadoLinear>(db, eventos, 'linear', { issues: [], projetos: [] });
const orca = new Cache<EstadoOrca>(db, eventos, 'orca', { agents: [], perguntas: [] });
const brain = new Cache<Brain | null>(db, eventos, 'brain', null);
const foco = new Foco(db, eventos);
export const portaExecucao = portaDeExecucao(process.env, db);
export const execucao = new Execucao(db, portaExecucao);
export const conexoes = criarConexoes(db);
export const chat = new Chat(db, execucao, conexoes, { modo: () => (portaExecucao instanceof PortaRoteadora ? portaExecucao.modo.atual() : 'orca'), aprovadores: () => (process.env.MORPH_APROVADORES ?? '').split(',') });
const youtube = new YouTube(db);
const brainCanais = new BrainArquivos(() => process.env.BRAIN_ROOT || (process.platform === 'win32' ? 'T:\\TARS-BRAIN' : ''));
const canais = new Canais(brainCanais, db, youtube, execucao);
export const clienteYouTubeFalso = process.env.MORPH_INTELIGENCIA === 'fake' ? new ClienteYouTubeFalso() : null;
export const inteligencia = new Inteligencia(db, canais, brainCanais, clienteYouTubeFalso ?? (youtube.configured ? new ClienteYouTubeReal(youtube) : null), {
  limiteDiario: Number(process.env.MORPH_YT_ORCAMENTO) > 0 ? Number(process.env.MORPH_YT_ORCAMENTO) : 500,
  cacheMs: Number(process.env.MORPH_YT_CACHE_MS) > 0 ? Number(process.env.MORPH_YT_CACHE_MS) : 15 * 60_000,
  agora: () => new Date(), raizRepo: resolve(fileURLToPath(import.meta.url), '../../..', '..'),
});
const dna = new DnaDosCanais(brainCanais, db, canais, execucao);
export const memoria = new Memoria(brainCanais, arquivos, db,
  { aprovadores: () => (process.env.MORPH_APROVADORES ?? '').split(',') });
export const roteiroSkills = new RoteiroSkills(arquivos, () => process.env.BRAIN_ROOT || (process.platform === 'win32' ? 'T:\\TARS-BRAIN' : ''), resolve(fileURLToPath(import.meta.url), '../../..', '..'));
const roteiros = new Roteiros(db, arquivos, dna, roteiroSkills);
const reviewEsteira = new ReviewEsteira(db, arquivos, revisoesMorph, { memoria });
const producao = new Producao(db, canais, arquivos, brainCanais, morph.porta, dna, execucao, conexoes, { aprovadores: () => (process.env.MORPH_APROVADORES ?? '').split(','), reviewCenter: reviewEsteira, roteiro: roteiroSkills });
const timelinePersistencia = new TimelinePersistencia(db);
const editorRenderJobs = new EditorRenderJobs(db, render.fila, revisoesMorph, arquivos);
// Creative Library (OCE-63): pacotes de motion do motor importado; o legado do TARS-BRAIN só entra com MORPH_BIBLIOTECA_LEGADO=1 e é lido sem alterar.
const raizBrainEstudio = () => { const r = process.env.BRAIN_ROOT || ''; return r ? join(r, '03-recursos', 'FERRAMENTAS', 'STUDIO') : undefined; };
export const biblioteca = new BibliotecaCriativa(db, { raizMotor: resolve(fileURLToPath(import.meta.url), '../../..', '..', 'engine', 'motor-morph'), ...(process.env.MORPH_BIBLIOTECA_LEGADO === '1' && raizBrainEstudio() ? { raizLegado: raizBrainEstudio()! } : {}) });
export const amostrasBiblioteca = new Amostras(db, () => render.modo !== 'ssh' ? null : ({
  enfileirar: (etapa, entradas) => render.fila.enfileirar(etapa, entradas),
  listar: limite => render.fila.listar(limite),
  recebido: jobId => render.recebedor?.obter(jobId) ?? null,
  conferirCatalogo: estilos => render.despachante?.verificarCatalogo(estilos) ?? Promise.resolve({ ok: true, problemas: [] }),
}));
export const qa = new Qa(db, canais, brainCanais, dna, execucao, conexoes, memoria, render.fila);
producao.definirQa(qa);
const revisoes = new Revisoes(db, eventos, reviewTest);
const reviewWebhook = carregarWebhookReview();
const reviewOwner = process.env.PAINEL_REVIEW_OWNER?.toLowerCase();
const brainRoot = process.env.BRAIN_ROOT || (process.platform === 'win32' ? 'T:\\TARS-BRAIN' : '');
export const lab = new StudioLab(db, brainCanais, execucao, biblioteca, memoria, {
  aprovadores: () => (process.env.MORPH_APROVADORES ?? '').split(','),
  raiz: () => process.env.BRAIN_ROOT || brainRoot,
});
const ackDelay = Number(process.env.PAINEL_REVIEW_ACK_TIMEOUT_MS);
const feedbackReview = new FeedbackReview(db, revisoes, linha => postarDecisao(reviewWebhook, brainRoot, linha), texto => {
  const semWebhook = reviewWebhook ? texto.replaceAll(reviewWebhook.href, '[configuração privada]') : texto;
  return semWebhook.replace(/https?:\/\/\S+|(?:[A-Za-z]:[\\/]|\\\\)\S+/g, '[referência privada]');
}, reviewTest, brainRoot, Number.isSafeInteger(ackDelay) && ackDelay >= 1000 ? ackDelay : 300_000);

function autorReview(req: import('node:http').IncomingMessage, host: string | undefined, id: string): AutorReview | null {
  if (reviewTest) {
    return revisoes.fixture(id, process.env.PAINEL_REVIEW_TEST_PROJECT) && (host === `127.0.0.1:${porta}` || host === `localhost:${porta}`) ?
      { kind: 'humana', id: 'revisor-fixture', name: 'Revisor de teste', role: 'revisor' } : null;
  }
  const login = req.headers['tailscale-user-login'];
  if (!reviewOwner || !publicUrl || host !== publicUrl.host.toLowerCase() || typeof login !== 'string' ||
      login.toLowerCase() !== reviewOwner || !/^[a-z0-9][a-z0-9._@-]{1,63}$/i.test(login)) return null;
  return { kind: 'humana', id: login.toLowerCase(), name: login, role: 'dono' };
}
/**
 * Identidade autenticada do Dashboard: o cabeçalho do Tailscale Serve, só aceito na origem pública (*.ts.net) configurada.
 * É o mesmo mecanismo do Review Center. Fora dela (loopback, sem cabeçalho) não há identidade.
 */
function identidadeAutenticada(req: import('node:http').IncomingMessage, host: string | undefined): string | null {
  const login = req.headers['tailscale-user-login'];
  if (!publicUrl || host !== publicUrl.host.toLowerCase() || typeof login !== 'string' || !/^[a-z0-9][a-z0-9._@-]{1,63}$/i.test(login)) return null;
  return login.toLowerCase();
}
const acoesFoco = {
  [rotas.pausarFoco]: 'pausar', [rotas.retomarFoco]: 'retomar',
  [rotas.concluirFoco]: 'concluir', [rotas.descartarFoco]: 'descartar',
} as const;
let criandoPessoal = false;
db.exec('CREATE TABLE IF NOT EXISTS tarefa_pendente (chave TEXT PRIMARY KEY, id TEXT NOT NULL)');
function snapshot(): EstadoPainel {
  if (reviewTest) return { ...estado, evento_id: eventos.cursor };
  const totais = foco.totais();
  return {
    ...estado, areas, brain: brain.valor, projetos: linear.valor.projetos, evento_id: eventos.cursor, label_pessoal: labelPessoal(),
    foco_ativo: foco.ativa(), foco_hoje_s: totais.hoje_s,
    agents: orca.valor.agents,
    decisoes: filaDecisao(linear.valor.issues, orca.valor),
    tarefas: linear.valor.issues.map(issue => ({
      ...issue, coluna_painel: coluna(issue), foco_total_s: (totais.porTarefa.get(issue.id) ?? 0) +
        (totais.porTarefa.get(issue.identificador) ?? 0),
      agent_ativo: orca.valor.agents.find(agent =>
        agent.estado === 'working' && [issue.id, issue.identificador].includes(agent.tarefa_id ?? '')) ?? null,
    })),
    saude: { linear: linear.saude, orca: orca.saude, brain: brain.saude },
  };
}
export const server = createServer(async (req, res) => {
  const json = (status: number, data: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  const host = req.headers.host?.toLowerCase();
  const publicHost = publicUrl?.host.toLowerCase() ?? '';
  if (host !== `127.0.0.1:${porta}` && host !== `localhost:${porta}` && host !== publicHost) {
    return json(403, { erro: 'Host inv?lido.' });
  }
  try {
    if (req.url?.startsWith('/api/')) foco.verificar();
    const { pathname: path, searchParams } = new URL(req.url ?? '/', origin);
    if (path.startsWith('/api/')) {
      if (path === rotasConnections.base || path.startsWith(`${rotasConnections.base}/`)) {
        if (!connectionsVault) return json(503, { erro: 'Cofre de conexões indisponível.' });
        const localHost = host === `127.0.0.1:${porta}` || host === `localhost:${porta}`;
        const ip = req.socket.remoteAddress ?? '';
        const loopbackPeer = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
        const authenticated = localHost && loopbackPeer || Boolean(identidadeAutenticada(req, host));
        const requestOrigin = req.headers.origin;
        const expectedOrigin = publicUrl && host === publicUrl.host.toLowerCase() ? publicUrl.origin : `http://${host}`;
        const sameOrigin = requestOrigin === undefined
          ? localHost && loopbackPeer || host === publicUrl?.host.toLowerCase() && req.headers['sec-fetch-site'] === 'same-origin'
          : requestOrigin === expectedOrigin;
        if (!authenticated || !sameOrigin) return json(403, { erro: 'Acesso às conexões recusado.' });
        if (req.method === 'POST' && (req.headers['x-painel'] !== '1' || req.headers['content-type']?.split(';')[0] !== 'application/json')) return json(403, { erro: 'Requisição de escrita recusada.' });
        try { if (await tratarConnections(connectionsVault, req, path, json, undefined, conexoes.status().provedores.map(p => ({ id: p.id, nome: p.nome, autenticado: p.autenticado, estado: p.estado, testadoEm: p.testadoEm })), Boolean(legacyFishKey), legacyFishKey)) return; }
        catch (error) { if (error instanceof RequisicaoInvalida || error instanceof SyntaxError) return json(400, { erro: 'Requisição inválida.' }); return json(503, { erro: 'Connections vault indisponível.' }); }
      }
      const uploadRoute = path === '/api/youtube/upload';
      if (req.method === 'POST' && (
        req.headers['x-painel'] !== '1' ||
        req.headers.origin !== 'http://' + host && req.headers.origin !== (publicUrl?.origin ?? '') &&
          !(process.argv.includes('--dev') && req.headers.origin === 'http://127.0.0.1:5173') ||
        (uploadRoute ? !req.headers['content-type']?.startsWith('video/') : req.headers['content-type']?.split(';')[0] !== 'application/json')
      )) return json(403, { erro: 'Requisição de escrita recusada.' });
      if (req.method === 'GET' && path === '/api/youtube/callback') {
        try {
          await youtube.callback(searchParams.get('code') ?? '', searchParams.get('state') ?? '', searchParams.get('error') ?? '');
          res.writeHead(302, { Location: youtubeCallbackRedirect() });
        } catch (error) {
          res.writeHead(302, { Location: youtubeCallbackRedirect(error) });
        }
        res.end(); return;
      }
      if (req.method === 'GET' && path === '/api/youtube/channels') return json(200, { configured: youtube.configured, channels: youtube.list() });
      if (req.method === 'GET' && path.startsWith('/api/youtube/uploads/')) {
        const value = youtube.status(path.slice('/api/youtube/uploads/'.length));
        return value ? json(200, value) : json(404, { erro: 'Upload indispon�vel.' });
      }
      if (req.method === 'POST' && path === '/api/youtube/connect') {
        try { return json(200, { url: youtube.start() }); }
        catch (e) { return json(503, { erro: e instanceof Error ? e.message : 'OAuth indispon�vel.' }); }
      }
      if (req.method === 'POST' && path === '/api/youtube/publish') {
        const { channel, videoId, confirmed } = await lerCorpo(req);
        if (typeof channel !== 'string' || !channel || typeof videoId !== 'string' || !videoId || confirmed !== true) {
          return json(400, { erro: 'Confirme o canal, o vídeo e a revisão antes de tornar o vídeo público.' });
        }
        try {
          const result = await youtube.publish(channel, videoId);
          return json(200, result);
        } catch (e) { return json(400, { erro: e instanceof Error ? e.message : 'Falha ao tornar o vídeo público.' }); }
      }
      if (req.method === 'POST' && uploadRoute) {
        if (searchParams.get('confirmed') !== 'true') return json(400, { erro: 'Confirme a revis�o do v�deo antes de enviar.' });
        const size = Number(req.headers['content-length']);
        const maxUploadBytes = 256_000_000_000;
        if (!Number.isSafeInteger(size) || size < 1) return json(411, { erro: 'Não foi possível determinar o tamanho do vídeo.' });
        if (size > maxUploadBytes) return json(413, { erro: 'O vídeo excede o limite de 256 GB da API do YouTube.' });
        let tags: string[];
        try { tags = JSON.parse(searchParams.get('tags') ?? '[]'); }
        catch { return json(400, { erro: 'A lista de tags é inválida.' }); }
        if (!Array.isArray(tags) || tags.some(tag => typeof tag !== 'string')) return json(400, { erro: 'A lista de tags é inválida.' });
        try {
          const privacy = searchParams.get('privacy') === 'private' ? 'private' : 'unlisted';
          const result = await youtube.upload(searchParams.get('channel') ?? '', searchParams.get('title') ?? '', searchParams.get('description') ?? '', privacy, req, size, req.headers['content-type'] ?? '', tags);
          return json(201, result);
        } catch (e) { return json(400, { erro: e instanceof Error ? e.message : 'Falha no upload.' }); }
      }
      if (req.method === 'GET' && path === rotas.saude) return json(200, snapshot().saude);
      if (req.method === 'GET' && path.startsWith(rotasArquivos.canais)) {
        const partes = path.slice(rotasArquivos.canais.length).split('/').filter(Boolean).map(decodeURIComponent);
        try {
          const hashes = searchParams.get('hashes') === '1';
          if (!partes.length) return json(200, { canais: await arquivos.canais() });
          const [canal, quadro, id, sub] = partes as [string, string?, string?, string?];
          if (quadro === 'episodios' && !id) return json(200, await arquivos.episodios(canal));
          if (quadro === 'episodios' && id && !sub) return json(200, await arquivos.episodio(canal, id));
          if (quadro === 'episodios' && id && sub === 'validacao') return json(200, await arquivos.validar(canal, id, { hashes }));
          if (quadro === 'episodios' && id && sub === 'plano-migracao') return json(200, await arquivos.planoMigracao(canal, id, searchParams.get('destino'), { hashes }));
        } catch (error) {
          if (error instanceof ArquivosErro) return json(error.status, { erro: error.message });
          return json(500, { erro: 'Falha ao ler os arquivos do canal.' });
        }
      }
      if (await tratarVoz(voz, req, path, searchParams, json)) return;
      if (await tratarInteligencia(inteligencia, req.method, path, searchParams, json)) return;
      if (await tratarRevisoes(revisoesMorph, req, path, searchParams, json, req2 => identidadeAutenticada(req2, host))) return;
      if (await tratarReviewEsteira(reviewEsteira, req, res, path, json, req2 => identidadeAutenticada(req2, host))) return;
      try { if (await tratarConexoes(conexoes, req, path, searchParams, json,
        id => execucao.podeRetomar(id) ? i => execucao.retomar(id, i) : undefined)) return; } catch (error) { if (error instanceof RequisicaoInvalida || error instanceof SyntaxError) return json(400, { erro: 'Requisição inválida.' }); if (error instanceof ExecucaoErro) return json(error.status, { erro: error.message }); throw error; }
      if (req.method === 'GET' && path === rotasMorph.saude) return json(200, await morph.porta.saude());
      if (req.method === 'GET' && path === rotasMorph.capacidades) {
        try { return json(200, await morph.porta.capacidades()); } catch (error) {
          return error instanceof MotorIndisponivel ? json(503, { erro: error.message }) : json(502, { erro: 'Falha ao consultar o Motor MORPH.' });
        }
      }
      if (await tratarPreviewExterno(previewExterno, req, res, path, json, req2 => identidadeAutenticada(req2, host))) return;
      if (await tratarTimeline(arquivos, morph, producao, execucao, timelinePersistencia, editorRenderJobs, render, req, path, json, res)) return;
      if (await tratarChat(chat, req, path, json, req2 => identidadeAutenticada(req2, host))) return;
      try { if (await tratarMemoria(memoria, req, path, searchParams, json, req2 => identidadeAutenticada(req2, host))) return; } catch (error) { if (error instanceof RequisicaoInvalida || error instanceof SyntaxError) return json(400, { erro: 'Requisição inválida.' }); throw error; }
      if (await rotasRender(req, path, { fila: render.fila, despachante: render.despachante, recebedor: render.recebedor, token: render.token,
        editorAsset: (jobId, assetId, sha256) => editorRenderJobs.asset(jobId, assetId, sha256) }, json, res)) return;
      if (await tratarDna(dna, req, path, searchParams, json)) return;
      if (await tratarRoteiros(roteiros, req, res, path, json)) return;
      if (await tratarQa(qa, req, path, json)) return;
      if (await tratarProducao(producao, req, path, json, req2 => identidadeAutenticada(req2, host))) return;
      if (await tratarBiblioteca(biblioteca, amostrasBiblioteca, req, path, searchParams, json)) return;
      if (await tratarLab(lab, req, path, searchParams, json, req2 => identidadeAutenticada(req2, host))) return;
      if (path === rotasCanais.base || path.startsWith(rotasCanais.base + '/')) {
        try {
          const p = path.slice(rotasCanais.base.length).split('/').filter(Boolean).map(decodeURIComponent);
          const ler = async () => req.method === 'POST' ? await lerCorpo(req) : {};
          if (!p.length) {
            if (req.method === 'GET') return json(200, { canais: await canais.listar() });
            if (req.method === 'POST') return json(201, await canais.criar(await lerCorpo(req) as { nome: unknown }));
          } else if (p[0] === 'rascunhos') {
            if (p.length === 1 && req.method === 'POST') return json(202, await canais.iniciarAssistente(await lerCorpo(req)));
            if (p.length === 2 && req.method === 'GET') return json(200, await canais.obterRascunho(p[1]!));
            if (p.length === 3 && p[2] === 'perfil' && req.method === 'POST') return json(200, canais.atualizarRascunho(p[1]!, await lerCorpo(req)));
            if (p.length === 3 && p[2] === 'confirmar' && req.method === 'POST') return json(201, await canais.confirmarRascunho(p[1]!, await lerCorpo(req)));
          } else {
            const id = p[0]!;
            if (p.length === 1 && req.method === 'GET') return json(200, await canais.obter(id));
            if (p.length === 2 && req.method === 'POST' && p[1] === 'atualizar') return json(200, await canais.atualizar(id, await ler()));
            if (p.length === 2 && req.method === 'POST' && p[1] === 'renomear') return json(200, await canais.renomear(id, await ler()));
            if (p.length === 2 && req.method === 'POST' && p[1] === 'vinculo-youtube') return json(200, await canais.vincularYoutube(id, (await lerCorpo(req)).contaId));
            if (p.length === 3 && req.method === 'POST' && p[1] === 'vinculo-youtube' && p[2] === 'remover') return json(200, await canais.desvincularYoutube(id));
          }
        } catch (error) {
          if (error instanceof CanaisErro || error instanceof ExecucaoErro) return json(error.status, { erro: error.message });
          throw error;
        }
      }
      if (path === rotasExecucao.modo || path === rotasExecucao.trocas || path === rotasExecucao.reconciliacao) {
        if (!(portaExecucao instanceof PortaRoteadora)) return json(503, { erro: 'Modo Standalone e contingência exigem MORPH_EXECUCAO=standalone ou roteado.' });
        try {
          if (req.method === 'GET' && path === rotasExecucao.modo) return json(200, { modo: portaExecucao.modo.atual(), historico: portaExecucao.modo.historico() });
          if (req.method === 'POST' && path === rotasExecucao.modo) {
            const pedido = String((await lerCorpo(req)).modo ?? '');
            if (pedido !== 'orca' && pedido !== 'standalone') return json(400, { erro: 'Modo deve ser orca ou standalone.' });
            if (pedido === 'orca' && !portaExecucao.temOrca) return json(409, { erro: 'O Orca não está configurado neste modo de execução.' });
            return json(200, { modo: portaExecucao.modo.definir(pedido, 'painel') });
          }
          if (req.method === 'GET' && path === rotasExecucao.trocas) return json(200, { trocas: portaExecucao.leases.trocas(searchParams.get('video') ?? undefined) });
          if (req.method === 'POST' && path === rotasExecucao.reconciliacao) return json(200, await portaExecucao.reconciliar());
        } catch (error) {
          if (error instanceof ErroRoteador) return json(error.status, { erro: error.message });
          throw error;
        }
      }
      if (path === rotasExecucao.capacidades || path.startsWith(rotasExecucao.execucoes)) {
        try {
          if (req.method === 'GET' && path === rotasExecucao.capacidades) return json(200, await execucao.capacidades());
          if (req.method === 'POST' && path === rotasExecucao.execucoes) {
            const corpo = await lerCorpo(req);
            const pedido = validarPedido(corpo);
            // Com `canal`, o modelo e o esforço efetivos saem dos presets, vão no handoff e ficam gravados na execução.
            const efetivo = typeof corpo.canal === 'string' ? conexoes.resolver(corpo.canal, pedido.etapa) : null;
            if (efetivo) pedido.handoff.limites = `${pedido.handoff.limites} Modelo: ${efetivo.preset.provedor}/${efetivo.preset.modelo}, esforço ${efetivo.preset.esforco}.`.trim();
            const status = await execucao.run(pedido);
            return json(202, efetivo ? { ...status, modelo: conexoes.registrarEfetivo(status.ref.id, efetivo.canal, efetivo.etapa).efetivo } : status);
          }
          const m = /^\/api\/morph\/execucao\/execucoes\/([^/]+)(?:\/(resposta|cancelamento|decisoes))?$/.exec(path);
          if (m) {
            const id = decodeURIComponent(m[1]!);
            if (req.method === 'GET' && !m[2]) return json(200, await execucao.status(id));
            if (req.method === 'GET' && m[2] === 'decisoes') return json(200, { decisoes: execucao.decisoes(id) });
            if (req.method === 'POST' && m[2] === 'resposta') return json(200, await execucao.answer(id, String((await lerCorpo(req)).decisao ?? '')));
            if (req.method === 'POST' && m[2] === 'cancelamento') return json(200, await execucao.cancel(id, String((await lerCorpo(req)).motivo ?? '')));
          }
        } catch (error) {
          if (error instanceof ExecucaoErro) return json(error.status, { erro: error.message });
          if (error instanceof ConexoesErro) return json(error.status, { erro: error.message });
          throw error;
        }
      }
      if (req.method === 'GET' && path === '/api/saude/review-webhook') return json(200, { configurado: reviewWebhook !== null });
      if (req.method === 'GET' && path === rotas.estado) return json(200, snapshot());
      if (req.method === 'GET' && path === '/api/revisoes') return json(200, revisoes.listar());
      if (req.method === 'GET' && path === '/api/revisoes-recentes') return json(200, revisoes.listar());
      const videoRevisoes = /^\/api\/canais\/([^/]+)\/videos\/([^/]+)\/revisoes$/.exec(path);
      if (req.method === 'GET' && videoRevisoes) {
        const canal = decodeURIComponent(videoRevisoes[1]!);
        if (!revisoes.projetoVisivel(canal)) return json(404, { erro: 'Revisão indisponível.' });
        return json(200, revisoes.porVideo(canal, decodeURIComponent(videoRevisoes[2]!)));
      }
      const contextoRevisao = /^\/api\/canais\/([^/]+)\/videos\/([^/]+)\/contexto-revisao$/.exec(path);
      if (req.method === 'GET' && contextoRevisao) {
        const canal = decodeURIComponent(contextoRevisao[1]!);
        if (!revisoes.projetoVisivel(canal)) return json(404, { erro: 'Revisão indisponível.' });
        return json(200, await revisoes.contexto(canal, decodeURIComponent(contextoRevisao[2]!)));
      }
      const artifact = /^\/api\/revisoes\/([^/]+)\/artefatos\/([^/]+)$/.exec(path);
      const feedback = /^\/api\/revisoes\/([^/]+)\/artefatos\/([^/]+)\/feedback$/.exec(path);
      if (feedback && (req.method === 'GET' || req.method === 'POST')) {
        const id = decodeURIComponent(feedback[1]!);
        const artefato = decodeURIComponent(feedback[2]!);
        const autor = autorReview(req, host, id);
        const corpoReview = req.method === 'POST' ? await lerCorpo(req) : null;
        const valor = corpoReview === null ? await feedbackReview.obter(id, artefato, autor) :
          await feedbackReview.alterar(id, artefato, autor, corpoReview);
        // Aprovação, rejeição ou correção alimentam a memória do escopo local (produção). Nunca atrapalha o Review Center.
        if (corpoReview?.acao === 'decidir' && typeof corpoReview.escolha === 'string') {
          const rev = revisoes.obter(id);
          if (rev && !rev.sem_canal) {
            void memoria.registrarDecisaoReview({
              canal: rev.canal_id, producao: rev.video_id, etapa: rev.etapa, escolha: corpoReview.escolha, revisaoId: id,
              ...(typeof corpoReview.manifesto_sha256 === 'string' ? { hash: corpoReview.manifesto_sha256 } : {}),
              comentarios: ('comentarios' in valor ? valor.comentarios : []).map(c => c.text),
              chave: `review:${id}:${artefato}:${String(corpoReview.requisicao)}`,
            }).catch(() => undefined);
          }
        }
        return json(200, valor);
      }
      const referencia = /^\/api\/revisoes\/([^/]+)\/artefatos\/([^/]+)\/referencia$/.exec(path);
      if (req.method === 'GET' && referencia) {
        const value = await revisoes.referencia(decodeURIComponent(referencia[1]!), decodeURIComponent(referencia[2]!),
          searchParams.get('path') ?? '');
        if (!value) return json(404, { erro: 'Referência indisponível.' });
        return enviarArtefato(req, res, value);
      }
      if ((req.method === 'GET' || req.method === 'HEAD') && artifact) {
        const value = await revisoes.arquivo(decodeURIComponent(artifact[1]!), decodeURIComponent(artifact[2]!));
        if (!value) return json(404, { erro: 'Artefato indisponível ou alterado.' });
        return enviarArtefato(req, res, value);
      }
      const review = /^\/api\/revisoes\/([^/]+)$/.exec(path);
      if (req.method === 'GET' && review) {
        const value = revisoes.obter(decodeURIComponent(review[1]!));
        return value ? json(200, value) : json(404, { erro: 'Revisão indisponível.' });
      }
      if (req.method === 'GET' && path === rotas.atividade) return json(200, eventos.recentes());
      if (req.method === 'GET' && path === rotas.eventos) {
        return eventos.conectar(res, Number(req.headers['last-event-id'] ?? searchParams.get('desde') ?? eventos.cursor));
      }
      if (req.method === 'GET' && path === rotas.foco) return json(200, foco.ativa());
      if (req.method === 'POST' && path === rotas.iniciarFoco) {
        const { tarefa_id, tipo, duracao_planejada_s, mover_para_em_andamento } = await lerCorpo(req);
        const issue = linear.valor.issues.find(item => item.id === tarefa_id || item.identificador === tarefa_id);
        if (!issue || issue.arquivada) return json(404, { erro: 'Tarefa Linear indisponível.' });
        if (!tarefaPessoal(issue, labelPessoal())) {
          return json(403, { erro: 'O foco está disponível apenas para tarefas com a label pessoal do Linear.' });
        }
        if (tipo !== undefined && tipo !== 'pomodoro' && tipo !== 'livre' ||
            duracao_planejada_s !== undefined && (typeof duracao_planejada_s !== 'number' ||
              !Number.isInteger(duracao_planejada_s) || duracao_planejada_s <= 0 || duracao_planejada_s > 86400) ||
            mover_para_em_andamento !== undefined && typeof mover_para_em_andamento !== 'boolean') {
          return json(400, { erro: 'Parâmetros de foco inválidos.' });
        }
        return json(201, foco.iniciar({ tarefa_id: issue.id, tipo, duracao_planejada_s },
          mover_para_em_andamento && issue.estado === 'Todo' ? issue.identificador : undefined));
      }
      if (req.method === 'POST' && Object.hasOwn(acoesFoco, path)) {
        const { id, nota } = await lerCorpo(req);
        if (typeof id !== 'string' || nota !== undefined && (typeof nota !== 'string' || nota.length > 500)) {
          return json(400, { erro: 'Parâmetros de foco inválidos.' });
        }
        return json(200, foco.transicionar(id, acoesFoco[path as keyof typeof acoesFoco], nota as string | undefined));
      }
      if (req.method === 'POST' && path === rotas.tarefaPessoal) {
        const { titulo, descricao } = await lerCorpo(req);
        if (typeof titulo !== 'string' || !titulo.trim() || titulo.length > 250 ||
            descricao !== undefined && (typeof descricao !== 'string' || descricao.length > 10000)) {
          return json(400, { erro: 'Preencha um título válido e confira a descrição.' });
        }
        if (criandoPessoal) return json(409, { erro: 'Já existe uma criação de tarefa em andamento.' });
        if (linear.valor.labels && !linear.valor.labels.includes(labelPessoal())) {
          return json(503, { erro: 'A label de tarefas pessoais precisa ser configurada no time OCE.' });
        }
        criandoPessoal = true;
        try {
          const chave = createHash('sha256').update(JSON.stringify([titulo.trim(), descricao ?? ''])).digest('hex');
          db.prepare('INSERT OR IGNORE INTO tarefa_pendente VALUES (?, ?)').run(chave, randomUUID());
          const writeId = String(db.prepare('SELECT id FROM tarefa_pendente WHERE chave = ?').get(chave)?.id);
          const issue = await criarTarefa(titulo.trim(), descricao ?? '', cli, writeId);
          const issues = [...linear.valor.issues.filter(item => item.id !== issue.id), issue];
          issues.sort((a, b) => a.id.localeCompare(b.id));
          linear.atualizar({ ...linear.valor, issues }, 'tarefa.mudou');
          db.prepare('DELETE FROM tarefa_pendente WHERE chave = ?').run(chave);
          return json(201, { ...issue, coluna_painel: coluna(issue) });
        } catch {
          return json(503, { erro: 'Não foi possível confirmar a criação. Confira o Linear antes de tentar novamente.' });
        } finally {
          criandoPessoal = false;
        }
      }
      return json(404, { erro: 'Rota indisponível.' });
    }
    const file = resolve(staticRoot, '.' + decodeURIComponent(path === '/' ? '/index.html' : path));
    if (!file.startsWith(staticRoot + sep) || !mime[extname(file)]) {
      return json(404, { erro: 'Arquivo indisponível.' });
    }
    const buffer = await readFile(file).catch(() => null);
    if (!buffer) return json(404, { erro: 'Arquivo indisponível.' });
    res.writeHead(200, { 'Content-Type': mime[extname(file)]! });
    res.end(buffer);
  } catch (error) {
    if (error instanceof ErroReview) return json(error.status, { erro: error.message });
    if (error instanceof ConflitoFoco) return json(409, { erro: error.message });
    if (error instanceof RequisicaoInvalida || error instanceof SyntaxError || error instanceof URIError) {
      return json(400, { erro: 'Requisição inválida.' });
    }
    json(500, { erro: 'Falha interna do painel.' });
  }
});
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) server.listen(porta, '127.0.0.1', () => {
  foco.verificar(true);
  void morph.iniciar().catch(() => undefined);
  render.iniciar();
  setInterval(() => {
    try { foco.verificar(); } catch { /* O proximo ciclo tenta novamente. */ }
  }, 5000).unref();
  if (!reviewTest) {
    monitorarLinear(linear, cli, () => foco.sincronizarLinear(cli));
    monitorarOrca(orca);
    monitorarBrain(brain);
  }
  const reconciliar = () => { void revisoes.reconciliar().catch(() => undefined); };
  reconciliar();
  setInterval(reconciliar, 5000).unref();
  const entregarRevisoes = () => { void feedbackReview.processar().catch(() => undefined); };
  entregarRevisoes();
  setInterval(entregarRevisoes, 5_000).unref();
});
