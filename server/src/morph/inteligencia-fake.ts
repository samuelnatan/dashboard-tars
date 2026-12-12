import { ErroDeLeitura, type AnalyticsYT, type CanalYT, type ClienteYouTube, type RespostaAnalytics, type VideoYT } from './inteligencia-youtube.js';

/** Cliente falso do YouTube para testes: conta chamadas, nunca toca a rede e não tem nenhum método de escrita. */
export class ClienteYouTubeFalso implements ClienteYouTube {
  readonly custo = { canal: 1, videos: 2, analytics: 1 };
  chamadas = { canal: 0, videos: 0, analytics: 0 };
  falhar = false;
  canalDados: CanalYT = { titulo: 'Canal de teste', inscritos: 1200, inscritosOcultos: false, visualizacoes: 50_000, videos: 12 };
  videosDados: VideoYT[] = [{ videoId: 'v1', titulo: 'Vídeo 1', publicadoEm: '2020-01-01T00:00:00Z', visualizacoes: 1000, curtidas: 50, comentarios: null }];
  analyticsResposta: RespostaAnalytics = { estado: 'sem_escopo', faltam: ['yt-analytics.readonly'] };

  private checar(): void { if (this.falhar) throw new ErroDeLeitura('falha simulada'); }
  async canal(): Promise<CanalYT> { this.chamadas.canal++; this.checar(); return this.canalDados; }
  async videos(): Promise<VideoYT[]> { this.chamadas.videos++; this.checar(); return this.videosDados; }
  async analytics(): Promise<RespostaAnalytics> { this.chamadas.analytics++; this.checar(); return this.analyticsResposta; }
}
export type { AnalyticsYT };
