import type { YouTube } from '../youtube.js';

/** Dados crus lidos do YouTube (sem rótulo; o serviço rotula). */
export interface CanalYT { titulo: string; inscritos: number | null; inscritosOcultos: boolean; visualizacoes: number | null; videos: number | null }
export interface VideoYT { videoId: string; titulo: string; publicadoEm: string; visualizacoes: number | null; curtidas: number | null; comentarios: number | null }
export interface AnalyticsYT {
  visualizacoes: number | null; minutosAssistidos: number | null; duracaoMedia: number | null; inscritosGanhos: number | null;
  retencaoMedia: number | null; receitaEstimada: number | null;
}
export type RespostaAnalytics = { estado: 'ok'; dados: AnalyticsYT } | { estado: 'sem_escopo'; faltam: string[] };

export class ErroDeLeitura extends Error {}

/**
 * Fronteira de leitura do YouTube. Cada método custa `custo` unidades de cota (declaradas aqui, para o orçamento) e é somente leitura:
 * não há nenhum método de escrita. Testes usam uma implementação falsa.
 */
export interface ClienteYouTube {
  readonly custo: { canal: number; videos: number; analytics: number };
  /** `comoConta`: conta autorizada cujo token faz a leitura (para consultar um canal público de terceiros). */
  canal(contaId: string, comoConta?: string): Promise<CanalYT>;
  videos(contaId: string, maximo: number): Promise<VideoYT[]>;
  analytics(contaId: string, de: string, ate: string): Promise<RespostaAnalytics>;
}

const API = 'https://www.googleapis.com/youtube/v3';
const ANALYTICS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const ESCOPO_ANALYTICS = 'https://www.googleapis.com/auth/yt-analytics.readonly';
const ESCOPO_MONETARIO = 'https://www.googleapis.com/auth/yt-analytics-monetary.readonly';
const num = (v: unknown): number | null => { const n = typeof v === 'string' ? Number(v) : v; return typeof n === 'number' && Number.isFinite(n) ? n : null; };

/**
 * Cliente real: usa o OAuth que o Dashboard já tem (refresh token criptografado em SQLite). Não pede nova autorização: se o
 * escopo do Analytics não foi concedido, devolve `sem_escopo` em vez de reautorizar. O token só vive nesta função.
 */
export class ClienteYouTubeReal implements ClienteYouTube {
  readonly custo = { canal: 1, videos: 2, analytics: 1 };
  constructor(private readonly youtube: Pick<YouTube, 'tokenDeLeitura'>) {}

  private async get(url: string, token: string): Promise<any> {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new ErroDeLeitura(`O YouTube respondeu ${r.status}.`);
    return r.json();
  }

  async canal(contaId: string, comoConta?: string): Promise<CanalYT> {
    const { accessToken } = await this.youtube.tokenDeLeitura(comoConta ?? contaId);
    const j = await this.get(`${API}/channels?part=snippet,statistics&id=${encodeURIComponent(contaId)}`, accessToken);
    const c = j.items?.[0];
    if (!c) throw new ErroDeLeitura('Canal não encontrado no YouTube.');
    const e = c.statistics ?? {};
    return {
      titulo: String(c.snippet?.title ?? ''), inscritosOcultos: e.hiddenSubscriberCount === true,
      inscritos: e.hiddenSubscriberCount === true ? null : num(e.subscriberCount), visualizacoes: num(e.viewCount), videos: num(e.videoCount),
    };
  }

  async videos(contaId: string, maximo: number): Promise<VideoYT[]> {
    const { accessToken } = await this.youtube.tokenDeLeitura(contaId);
    // Lista de envios do canal: a playlist "UU..." tem o mesmo sufixo do ID "UC..." (convenção documentada da API).
    const uploads = contaId.startsWith('UC') ? `UU${contaId.slice(2)}` : '';
    if (!uploads) throw new ErroDeLeitura('ID de canal inesperado.');
    const itens = await this.get(`${API}/playlistItems?part=contentDetails&maxResults=${Math.min(maximo, 50)}&playlistId=${encodeURIComponent(uploads)}`, accessToken);
    const ids = (itens.items ?? []).map((i: any) => String(i.contentDetails?.videoId ?? '')).filter(Boolean);
    if (!ids.length) return [];
    const j = await this.get(`${API}/videos?part=snippet,statistics&id=${ids.map(encodeURIComponent).join(',')}`, accessToken);
    return (j.items ?? []).map((v: any): VideoYT => ({
      videoId: String(v.id), titulo: String(v.snippet?.title ?? ''), publicadoEm: String(v.snippet?.publishedAt ?? ''),
      visualizacoes: num(v.statistics?.viewCount), curtidas: num(v.statistics?.likeCount), comentarios: num(v.statistics?.commentCount),
    }));
  }

  async analytics(contaId: string, de: string, ate: string): Promise<RespostaAnalytics> {
    const { accessToken, escopos } = await this.youtube.tokenDeLeitura(contaId);
    if (!escopos.includes(ESCOPO_ANALYTICS)) return { estado: 'sem_escopo', faltam: [ESCOPO_ANALYTICS] };
    const monetario = escopos.includes(ESCOPO_MONETARIO);
    const metricas = ['views', 'estimatedMinutesWatched', 'averageViewDuration', 'averageViewPercentage', 'subscribersGained', ...(monetario ? ['estimatedRevenue'] : [])];
    const j = await this.get(`${ANALYTICS}?ids=channel==MINE&startDate=${de}&endDate=${ate}&metrics=${metricas.join(',')}`, accessToken);
    const linha: unknown[] = j.rows?.[0] ?? [];
    const por = (n: string) => { const i = (j.columnHeaders ?? []).findIndex((h: any) => h.name === n); return i >= 0 ? num(linha[i]) : null; };
    return { estado: 'ok', dados: {
      visualizacoes: por('views'), minutosAssistidos: por('estimatedMinutesWatched'), duracaoMedia: por('averageViewDuration'),
      inscritosGanhos: por('subscribersGained'), retencaoMedia: por('averageViewPercentage'), receitaEstimada: monetario ? por('estimatedRevenue') : null,
    } };
  }
}
