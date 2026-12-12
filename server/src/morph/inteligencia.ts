import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { EntradaCalendario, Metrica, MetricasAnalytics, OrcamentoCota, ResumoCanalYouTube, VideoYouTube } from '../../../shared/morph-inteligencia.js';
import type { PortaBrain } from './brain-port.js';
import type { Canais } from './canais.js';
import { Trancas } from './canais.js';
import type { AnalyticsYT, CanalYT, ClienteYouTube, RespostaAnalytics, VideoYT } from './inteligencia-youtube.js';

export class InteligenciaErro extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

export interface OpcoesInteligencia {
  /** Unidades de cota do YouTube que o MORPH aceita gastar por dia (a cota padrão da API é 10 000 e é do projeto todo). */
  limiteDiario: number;
  cacheMs: number;
  agora: () => Date;
  /** Pasta do repositório (para o backlog editorial versionado em docs/morph). */
  raizRepo: string;
}

const RAIZ = '02-projetos/CANAIS';
const ID_CANAL_YT = /^UC[\w-]{22}$/;
type Leitura<T> = { estado: 'ok'; valor: T; lidoEm: string; emCache: boolean; obsoleto: boolean } | { estado: 'indisponivel'; motivo: string };

export const indisponivel = (fonte: string, motivo: string): Metrica => ({ valor: null, proveniencia: 'indisponivel', fonte, lidoEm: null, motivo });
const real = (valor: number | string, fonte: string, lidoEm: string, emCache: boolean, motivo?: string): Metrica =>
  ({ valor, proveniencia: 'real', fonte, lidoEm, ...(emCache ? { emCache: true } : {}), ...(motivo ? { motivo } : {}) });
const estimativa = (valor: number, fonte: string, lidoEm: string, motivo: string, emCache: boolean): Metrica =>
  ({ valor, proveniencia: 'estimativa', fonte, lidoEm, motivo, ...(emCache ? { emCache: true } : {}) });
const doValor = (v: number | null, fonte: string, l: { lidoEm: string; emCache: boolean; obsoleto: boolean }, motivoNulo: string): Metrica =>
  v === null ? indisponivel(fonte, motivoNulo) : real(v, fonte, l.lidoEm, l.emCache, l.obsoleto ? 'Valor do cache: cota diária esgotada ou leitura falhou; vale a data da leitura.' : undefined);

/**
 * Channel Intelligence (OCE-74): métricas do YouTube com proveniência, cache e orçamento de cota, calendário editorial e produtos.
 * Somente leitura. Nenhuma chamada cria conta, pede autorização nova ou escreve no YouTube; o token nunca sai daqui.
 */
export class Inteligencia {
  private readonly trancas = new Trancas();

  constructor(
    private readonly db: DatabaseSync,
    private readonly canais: Canais,
    private readonly brain: PortaBrain,
    private readonly cliente: ClienteYouTube | null,
    private readonly opcoes: OpcoesInteligencia,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS morph_yt_cota (dia TEXT PRIMARY KEY, usadas INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_yt_cache (chave TEXT PRIMARY KEY, payload TEXT NOT NULL, lido_em TEXT NOT NULL)`);
  }

  private dia(): string { return this.opcoes.agora().toISOString().slice(0, 10); }

  orcamento(): OrcamentoCota {
    const l = this.db.prepare('SELECT usadas FROM morph_yt_cota WHERE dia = ?').get(this.dia()) as { usadas: number } | undefined;
    const usadas = l?.usadas ?? 0;
    return { dia: this.dia(), limite: this.opcoes.limiteDiario, usadas, restantes: Math.max(0, this.opcoes.limiteDiario - usadas), cacheMs: this.opcoes.cacheMs };
  }

  /** Reserva `custo` unidades do dia de forma atômica; falso se estourar o orçamento. */
  private gastar(custo: number): boolean {
    const r = this.db.prepare(`INSERT INTO morph_yt_cota (dia, usadas) VALUES (?, ?) ON CONFLICT(dia) DO UPDATE SET usadas = usadas + excluded.usadas WHERE usadas + excluded.usadas <= ?`)
      .run(this.dia(), custo, this.opcoes.limiteDiario);
    return Number(r.changes) > 0 && custo <= this.opcoes.limiteDiario;
  }

  /** Cache, orçamento e serialização por chave: leituras repetidas na janela não chamam a API; cota esgotada nunca vira número inventado. */
  private async ler<T>(chave: string, custo: number, atualizar: boolean, buscar: (c: ClienteYouTube) => Promise<T>): Promise<Leitura<T>> {
    return this.trancas.com(`yt:${chave}`, async () => {
      const linha = this.db.prepare('SELECT payload, lido_em FROM morph_yt_cache WHERE chave = ?').get(chave) as { payload: string; lido_em: string } | undefined;
      const idade = linha ? this.opcoes.agora().getTime() - new Date(linha.lido_em).getTime() : Infinity;
      if (linha && !atualizar && idade < this.opcoes.cacheMs) return { estado: 'ok', valor: JSON.parse(linha.payload) as T, lidoEm: linha.lido_em, emCache: true, obsoleto: false };
      const velho = (motivo: string): Leitura<T> => linha
        ? { estado: 'ok', valor: JSON.parse(linha.payload) as T, lidoEm: linha.lido_em, emCache: true, obsoleto: true }
        : { estado: 'indisponivel', motivo };
      if (!this.cliente) return velho('A leitura do YouTube não está configurada neste Dashboard.');
      if (!this.gastar(custo)) return velho('Orçamento diário de cota do YouTube esgotado; a leitura volta amanhã.');
      try {
        const valor = await buscar(this.cliente);
        const lidoEm = this.opcoes.agora().toISOString();
        this.db.prepare('INSERT INTO morph_yt_cache (chave, payload, lido_em) VALUES (?,?,?) ON CONFLICT(chave) DO UPDATE SET payload = excluded.payload, lido_em = excluded.lido_em').run(chave, JSON.stringify(valor), lidoEm);
        return { estado: 'ok', valor, lidoEm, emCache: false, obsoleto: false };
      } catch {
        return velho('A leitura do YouTube falhou; tente de novo mais tarde.');
      }
    });
  }

  private async conta(canalId: string): Promise<{ contaId: string; titulo: string } | null> {
    const c = await this.canais.obter(canalId);
    const v = c.vinculos.find(x => x.plataforma === 'youtube');
    return v ? { contaId: v.contaId, titulo: v.titulo } : null;
  }

  async resumo(canalId: string, atualizar = false): Promise<{ canalId: string; vinculado: boolean; youtube: ResumoCanalYouTube | null; motivo?: string }> {
    const conta = await this.conta(canalId);
    if (!conta) return { canalId, vinculado: false, youtube: null, motivo: 'Este canal não tem conta do YouTube vinculada.' };
    const f = 'YouTube Data API v3 channels.list';
    const l = await this.ler<CanalYT>(`canal:${conta.contaId}`, this.cliente?.custo.canal ?? 1, atualizar, c => c.canal(conta.contaId));
    if (l.estado === 'indisponivel') {
      return { canalId, vinculado: true, youtube: { contaId: conta.contaId, titulo: conta.titulo, inscritos: indisponivel(f, l.motivo), visualizacoes: indisponivel(f, l.motivo), videosPublicados: indisponivel(f, l.motivo) } };
    }
    const v = l.valor;
    return { canalId, vinculado: true, youtube: {
      contaId: conta.contaId, titulo: v.titulo || conta.titulo,
      inscritos: doValor(v.inscritos, f, l, v.inscritosOcultos ? 'O canal oculta o número de inscritos.' : 'O YouTube não informou inscritos.'),
      visualizacoes: doValor(v.visualizacoes, f, l, 'O YouTube não informou visualizações.'),
      videosPublicados: doValor(v.videos, f, l, 'O YouTube não informou a contagem de vídeos.'),
    } };
  }

  async videos(canalId: string, atualizar = false, maximo = 10): Promise<{ canalId: string; vinculado: boolean; videos: VideoYouTube[]; motivo?: string; leitura: Metrica }> {
    const conta = await this.conta(canalId);
    const f = 'YouTube Data API v3 playlistItems.list + videos.list';
    if (!conta) return { canalId, vinculado: false, videos: [], motivo: 'Este canal não tem conta do YouTube vinculada.', leitura: indisponivel(f, 'Sem conta vinculada.') };
    const max = Math.max(1, Math.min(50, Math.trunc(maximo) || 10));
    const l = await this.ler<VideoYT[]>(`videos:${conta.contaId}:${max}`, this.cliente?.custo.videos ?? 2, atualizar, c => c.videos(conta.contaId, max));
    if (l.estado === 'indisponivel') return { canalId, vinculado: true, videos: [], motivo: l.motivo, leitura: indisponivel(f, l.motivo) };
    const ref = new Date(l.lidoEm).getTime();
    return {
      canalId, vinculado: true, leitura: real(l.valor.length, f, l.lidoEm, l.emCache),
      videos: l.valor.map(v => {
        const dias = Math.max(1, Math.ceil((ref - new Date(v.publicadoEm).getTime()) / 86_400_000));
        const porDia: Metrica = v.visualizacoes === null || Number.isNaN(dias)
          ? indisponivel('cálculo local', 'Sem visualizações ou data de publicação.')
          : estimativa(Math.round(v.visualizacoes / dias), 'cálculo local: visualizações ÷ dias desde a publicação', l.lidoEm, 'Média simples desde a publicação; não é a série diária do YouTube.', l.emCache);
        return {
          videoId: v.videoId, titulo: v.titulo, publicadoEm: v.publicadoEm,
          visualizacoes: doValor(v.visualizacoes, f, l, 'Não informado.'), curtidas: doValor(v.curtidas, f, l, 'O vídeo oculta curtidas ou não informou.'),
          comentarios: doValor(v.comentarios, f, l, 'Comentários desativados ou não informados.'), visualizacoesPorDia: porDia,
        };
      }),
    };
  }

  async analytics(canalId: string, atualizar = false, dias = 28): Promise<{ canalId: string; vinculado: boolean; periodo: { de: string; ate: string } | null; metricas: MetricasAnalytics }> {
    const f = 'YouTube Analytics API v2 reports.query';
    const todas = (motivo: string): MetricasAnalytics => ({
      visualizacoes: indisponivel(f, motivo), tempoAssistidoMinutos: indisponivel(f, motivo), duracaoMediaSegundos: indisponivel(f, motivo),
      inscritosGanhos: indisponivel(f, motivo), retencaoMedia: indisponivel(f, motivo), monetizacao: indisponivel(f, motivo), receitaEstimada: indisponivel(f, motivo),
    });
    const conta = await this.conta(canalId);
    if (!conta) return { canalId, vinculado: false, periodo: null, metricas: todas('Este canal não tem conta do YouTube vinculada.') };
    const n = Math.max(1, Math.min(90, Math.trunc(dias) || 28));
    const ate = new Date(this.opcoes.agora().getTime() - 86_400_000).toISOString().slice(0, 10);
    const de = new Date(this.opcoes.agora().getTime() - n * 86_400_000).toISOString().slice(0, 10);
    const l = await this.ler<RespostaAnalytics>(`analytics:${conta.contaId}:${de}:${ate}`, this.cliente?.custo.analytics ?? 1, atualizar, c => c.analytics(conta.contaId, de, ate));
    if (l.estado === 'indisponivel') return { canalId, vinculado: true, periodo: { de, ate }, metricas: todas(l.motivo) };
    if (l.valor.estado === 'sem_escopo') {
      return { canalId, vinculado: true, periodo: { de, ate }, metricas: todas('A autorização atual do YouTube neste Dashboard não inclui o Analytics (yt-analytics.readonly). O MORPH não pede autorização nova por conta própria.') };
    }
    const d: AnalyticsYT = l.valor.dados;
    return { canalId, vinculado: true, periodo: { de, ate }, metricas: {
      visualizacoes: doValor(d.visualizacoes, f, l, 'Não informado.'), tempoAssistidoMinutos: doValor(d.minutosAssistidos, f, l, 'Não informado.'),
      duracaoMediaSegundos: doValor(d.duracaoMedia, f, l, 'Não informado.'), inscritosGanhos: doValor(d.inscritosGanhos, f, l, 'Não informado.'),
      retencaoMedia: doValor(d.retencaoMedia, f, l, 'Não informado.'),
      monetizacao: indisponivel(f, 'O estado de monetização não é exposto pela API de leitura do Analytics.'),
      receitaEstimada: d.receitaEstimada === null
        ? indisponivel(f, 'Sem o escopo monetário (yt-analytics-monetary.readonly) ou sem receita no período.')
        : estimativa(d.receitaEstimada, f, l.lidoEm, 'O próprio YouTube informa este valor como estimado.', l.emCache),
    } };
  }

  /** Instagram e TikTok: sem integração oficial autorizada neste Dashboard, aparecem como indisponíveis, com os limites reais documentados. */
  plataformas(): { plataforma: string; proveniencia: 'real' | 'indisponivel'; motivo: string; limitesOficiais: string[] }[] {
    return [
      { plataforma: 'youtube', proveniencia: 'real', motivo: 'Leitura pela conta já autorizada por OAuth (YouTube Data API; Analytics só com o escopo concedido).', limitesOficiais: ['Cota diária por projeto (padrão 10 000 unidades); este Dashboard usa um orçamento próprio menor.', 'Analytics e monetização dependem de escopos que a autorização atual pode não ter.'] },
      { plataforma: 'instagram', proveniencia: 'indisponivel', motivo: 'Sem integração oficial autorizada (Instagram Graph API).', limitesOficiais: ['Exige conta profissional ligada a uma Página e um app da Meta aprovado.', 'Métricas limitadas ao que a Graph API entrega; sem scraping.'] },
      { plataforma: 'tiktok', proveniencia: 'indisponivel', motivo: 'Sem integração oficial autorizada (TikTok API for Developers).', limitesOficiais: ['Exige app aprovado pela TikTok e autorização do dono da conta.', 'Escopos de métricas variam por produto e aprovação; sem scraping.'] },
    ];
  }

  /** Calendário a partir do que já existe: manifestos dos episódios no TARS-BRAIN e o backlog editorial versionado. */
  async calendario(canalId: string): Promise<{ canalId: string; lidoEm: string; episodios: EntradaCalendario[]; backlog: { id: string; nome: string; estado: string; fonte: string }[] }> {
    const achado = await this.canais.localizar(canalId);
    if (!achado) throw new InteligenciaErro(404, 'Canal indisponível.');
    const { pasta } = achado;
    const base = `${RAIZ}/${pasta}/episodios`;
    const episodios: EntradaCalendario[] = [];
    for (const nome of (await this.brain.listarPastas(base)).slice(0, 500)) {
      let m: Record<string, any> | null = null;
      try { m = await this.brain.lerJson(`${base}/${nome}/episodio.json`) as Record<string, any> | null; } catch { m = null; }
      if (!m || typeof m.episode_id !== 'string') continue;
      const pub = (m.publication ?? {}) as Record<string, unknown>;
      episodios.push({
        episodioId: m.episode_id, titulo: typeof m.title === 'string' ? m.title : m.episode_id, producao: typeof m.production_status === 'string' ? m.production_status : null,
        publicacao: { estado: typeof pub.status === 'string' ? pub.status : null, data: typeof pub.date === 'string' ? pub.date : null, url: typeof pub.url === 'string' ? pub.url : null },
        fonte: `TARS-BRAIN episodios/${nome}/episodio.json`,
      });
    }
    episodios.sort((a, b) => (a.publicacao.data ?? '9999').localeCompare(b.publicacao.data ?? '9999') || a.episodioId.localeCompare(b.episodioId));
    let backlog: { id: string; nome: string; estado: string; fonte: string }[] = [];
    try {
      const j = JSON.parse(await readFile(join(this.opcoes.raizRepo, 'docs', 'morph', 'backlog-editorial.json'), 'utf8')) as { itens?: { id: string; nome: string; estado: string }[] };
      backlog = (j.itens ?? []).map(i => ({ id: i.id, nome: i.nome, estado: i.estado, fonte: 'docs/morph/backlog-editorial.json' }));
    } catch { /* sem backlog versionado */ }
    return { canalId, lidoEm: this.opcoes.agora().toISOString(), episodios, backlog };
  }

  /** Produtos vinculados vêm do cadastro do canal; vendas só existem com integração autorizada, que ainda não há. */
  async produtos(canalId: string): Promise<{ canalId: string; produtosVinculados: string[]; fonte: string; vendas: Metrica }> {
    const c = await this.canais.obter(canalId);
    return { canalId, produtosVinculados: c.perfil.produtos_vinculados ?? [], fonte: 'TARS-BRAIN canal/canal.json (perfil.produtos_vinculados)', vendas: indisponivel('integração de vendas', 'Sem integração de vendas autorizada; o MORPH não estima vendas.') };
  }

  /** Concorrentes cadastrados no canal. Só lê dados públicos de IDs `UC...` informados, sob pedido, dentro do orçamento (1 unidade por canal). */
  async concorrentes(canalId: string, consultar = false): Promise<{ canalId: string; concorrentes: { nome: string; contaId: string | null; inscritos: Metrica; visualizacoes: Metrica }[] }> {
    const c = await this.canais.obter(canalId);
    const propria = await this.conta(canalId);
    const f = 'YouTube Data API v3 channels.list (dados públicos)';
    const saida: { nome: string; contaId: string | null; inscritos: Metrica; visualizacoes: Metrica }[] = [];
    for (const nome of c.perfil.concorrentes ?? []) {
      const id = ID_CANAL_YT.test(nome.trim()) ? nome.trim() : null;
      let motivo: string | null = null;
      if (!id) motivo = 'Informe o ID do canal (UC...); o MORPH não faz busca por nome (custa 100 unidades de cota).';
      else if (!consultar) motivo = 'Leitura sob pedido (consultar=1).';
      else if (!propria) motivo = 'Precisa de uma conta do YouTube vinculada a este canal para ler.';
      if (motivo || !id || !propria) { saida.push({ nome, contaId: id, inscritos: indisponivel(f, motivo ?? ''), visualizacoes: indisponivel(f, motivo ?? '') }); continue; }
      const l = await this.ler<CanalYT>(`canal:${id}`, this.cliente?.custo.canal ?? 1, false, cl => cl.canal(id, propria.contaId));
      if (l.estado === 'indisponivel') { saida.push({ nome, contaId: id, inscritos: indisponivel(f, l.motivo), visualizacoes: indisponivel(f, l.motivo) }); continue; }
      saida.push({ nome, contaId: id, inscritos: doValor(l.valor.inscritos, f, l, 'O canal oculta inscritos.'), visualizacoes: doValor(l.valor.visualizacoes, f, l, 'Não informado.') });
    }
    return { canalId, concorrentes: saida };
  }
}
