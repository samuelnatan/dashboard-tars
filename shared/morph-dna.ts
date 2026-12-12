// Contrato do Channel DNA do MORPH (OCE-57). Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasDna = { sufixo: 'dna' } as const;

/** Seções da missão (história 39). Cada seção tem texto livre, regras e parâmetros nomeados. */
export const secoesDna = [
  'marca', 'identidade_editorial', 'publico', 'tom', 'estruturas_narrativas', 'ganchos', 'retencao', 'identidade_vocal',
  'direcao_de_arte', 'estilos_visuais', 'tipografia', 'cores', 'composicao', 'motion', 'transicoes', 'sound_design',
  'componentes', 'regras_de_publicacao', 'estrategia_comercial', 'workflow', 'aprendizados',
] as const;
export type SecaoDna = typeof secoesDna[number];

export type ValorParametro = string | number | boolean | string[];

export interface SecaoConteudo {
  texto?: string;
  regras?: string[];
  parametros?: Record<string, ValorParametro>;
}

export type SecoesDna = Partial<Record<SecaoDna, SecaoConteudo>>;

export type OrigemDna = 'MANUAL' | 'FEEDBACK' | 'IMPORTACAO';

export interface VersaoDna {
  contract: 'morph-dna';
  schema_version: 1;
  channel_id: string;
  versao: number;
  parentVersao: number | null;
  origem: OrigemDna;
  aprovadoPor: string;
  criadoEm: string;
  nota: string;
  camposAlterados: string[];
  secoes: SecoesDna;
  hash: string;
}

/** Etapas do motor que o compilador alimenta e as seções que cada uma consome. */
export const etapasDna = {
  roteiro: ['marca', 'identidade_editorial', 'publico', 'tom', 'estruturas_narrativas', 'ganchos', 'retencao'],
  voz: ['identidade_vocal', 'tom'],
  tempos: ['retencao', 'identidade_vocal'],
  direcao: ['direcao_de_arte', 'estilos_visuais', 'composicao', 'transicoes', 'motion', 'retencao'],
  midia: ['estilos_visuais', 'cores', 'composicao', 'componentes', 'direcao_de_arte'],
  legenda: ['tipografia', 'cores'],
  render_cenas: ['motion', 'transicoes', 'componentes', 'cores', 'tipografia'],
  montagem: ['transicoes', 'sound_design', 'composicao', 'motion', 'componentes'],
  miniatura: ['marca', 'cores', 'tipografia', 'estilos_visuais', 'ganchos'],
} as const satisfies Record<string, readonly SecaoDna[]>;
export type EtapaDna = keyof typeof etapasDna;

export interface CampoUsado { caminho: string; secao: SecaoDna; tipo: 'texto' | 'regras' | 'parametro' }
export interface TrechoDePrompt { secao: SecaoDna; titulo: string; texto: string; campos: string[] }
export interface ParametroCompilado { valor: ValorParametro; fonte: string }

export interface DnaCompilado {
  etapa: EtapaDna;
  dnaVersao: number;
  dnaHash: string;
  parametros: Record<string, ParametroCompilado>;
  trechos: TrechoDePrompt[];
  prompt: string;
  campos: CampoUsado[];
  /** Seções que a etapa consome e estão vazias no DNA: o que falta para a configuração surtir efeito. */
  secoesVazias: SecaoDna[];
}
