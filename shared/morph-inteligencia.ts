// Contrato do Channel Intelligence do MORPH (OCE-74). Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasInteligencia = { base: '/api/morph/inteligencia' } as const;

/** Todo número exibido leva um destes rótulos; nunca existe número sem rótulo (história 109). */
export type Proveniencia = 'real' | 'indisponivel' | 'estimativa';

export interface Metrica {
  /** `null` quando indisponível. */
  valor: number | string | null;
  proveniencia: Proveniencia;
  /** De onde veio (API e recurso, ou a regra do cálculo). */
  fonte: string;
  /** Horário da leitura na fonte; `null` quando nada foi lido. */
  lidoEm: string | null;
  /** Por que está indisponível ou como a estimativa foi feita. */
  motivo?: string;
  /** O valor veio do cache local (a leitura original está em `lidoEm`). */
  emCache?: boolean;
}

export interface ResumoCanalYouTube {
  contaId: string;
  titulo: string;
  inscritos: Metrica;
  visualizacoes: Metrica;
  videosPublicados: Metrica;
}

export interface VideoYouTube {
  videoId: string;
  titulo: string;
  publicadoEm: string;
  visualizacoes: Metrica;
  curtidas: Metrica;
  comentarios: Metrica;
  visualizacoesPorDia: Metrica;
}

export interface MetricasAnalytics {
  visualizacoes: Metrica;
  tempoAssistidoMinutos: Metrica;
  duracaoMediaSegundos: Metrica;
  inscritosGanhos: Metrica;
  retencaoMedia: Metrica;
  monetizacao: Metrica;
  receitaEstimada: Metrica;
}

export interface OrcamentoCota { dia: string; limite: number; usadas: number; restantes: number; cacheMs: number }

export interface EntradaCalendario {
  episodioId: string;
  titulo: string;
  producao: string | null;
  publicacao: { estado: string | null; data: string | null; url: string | null };
  fonte: string;
}
