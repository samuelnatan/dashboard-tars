// Contrato do Review Center integrado à esteira (OCE-71). Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasReviewEsteira = { base: '/api/morph/review' } as const;

/** Decisões do módulo de revisões (OCE-67); a escolha do Review Center legado é mapeada para a memória (OCE-72). */
export type DecisaoReviewEsteira = 'aprovada' | 'ajuste' | 'reprovada';
export type SituacaoEntrada = 'pendente' | DecisaoReviewEsteira | 'superada' | 'adulterada';

/** Manifesto da prévia 480p, entregue pelo passo `previa_480p` da esteira. A prévia padrão é esta; não existe prévia muda. */
export interface PreviaManifesto {
  /** Caminho relativo dentro da pasta do episódio. */
  arquivo: string;
  sha256: string;
  altura: 480;
  duracaoS: number;
  /** Hash da revisão que a prévia mostra; é o que prende a prévia ao que se vai revisar. */
  revisaoHash: string;
  camadas: { narracao: true; animacao: true; soundDesign: true };
  audio: { codec: string; canais: number; picoDb: number };
}

export interface LinkRevisao {
  canal: string; episodio: string; revisaoId: string; hash: string;
  /** API que abre exatamente esta revisão (nunca "a última"). */
  api: string;
  /** Caminho de tela proposto para a UI; o hash vai junto e a UI deve enviá-lo de volta em comentários e decisões. */
  caminho: string;
}

export interface EntradaReview {
  id: number; canal: string; episodio: string; etapa: string;
  revisaoId: string; hash: string; criadoEm: string; registradoPor: string | null;
  previa: PreviaManifesto | null;
  situacao: SituacaoEntrada;
  decisao: { decisao: DecisaoReviewEsteira; autor: string; criadoEm: string } | null;
  link: LinkRevisao;
  /** Hash da revisão atual quando esta já foi superada. */
  atual: { id: string; hash: string } | null;
}

export interface FeedbackAnotado {
  id: number; autor: string; texto: string; cena: string | null; posX: number | null; posY: number | null; timecodeS: number | null; criadoEm: string; hash: string;
}

/** Corpo de POST …/revisoes/<ref>/feedback e …/decisoes: `hash` é obrigatório e é o da revisão que a pessoa viu. */
export interface CorpoFeedback { hash: string; texto: string; cena?: string; posX?: number; posY?: number; timecodeS?: number }
export interface CorpoDecisao { hash: string; decisao: DecisaoReviewEsteira; confirmado: true; nota?: string; etapa?: string }

export const codigosReviewEsteira = [
  'IDENTIDADE_NAO_AUTENTICADA', 'HASH_OBSOLETO', 'HASH_AUSENTE', 'REVISAO_SUPERADA', 'REVISAO_ADULTERADA',
  'PREVIA_MUDA', 'PREVIA_INCOMPLETA', 'PREVIA_RESOLUCAO', 'PREVIA_ALTERADA', 'PREVIA_OUTRA_REVISAO', 'PREVIA_OBRIGATORIA', 'PREVIA_INVALIDA',
  'ANCORA_INVALIDA', 'ENTRADA_EXISTENTE', 'ETAPA_INVALIDA', 'REVISAO_OBRIGATORIA',
] as const;
