// Contrato do Studio Lab do MORPH (OCE-65): experimentos sem canal. Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasLab = { base: '/api/morph/lab' } as const;

export const contratoLab = 'morph-lab' as const;
export const versaoSchemaLab = 1 as const;

/** O que se pode experimentar fora de qualquer canal. */
export const categoriasLab = ['motion', 'estilo', 'voz', 'roteiro', 'componente', 'composicao', 'efeito', 'sound_design', 'motor', 'render'] as const;
export type CategoriaLab = typeof categoriasLab[number];

export interface ExperimentoLab {
  contract: typeof contratoLab;
  schema_version: typeof versaoSchemaLab;
  /** `lab-0001`: sequencial, sem relação com canal ou episódio. */
  id: string;
  titulo: string;
  categoria: CategoriaLab;
  /** Id do estilo em que o feedback entra na memória criativa (sem canal). */
  estilo: string;
  nota: string;
  criadoPor: string;
  criadoEm: string;
}

export interface EntradaDeVersaoLab { id: string; versao: string }

/** Versão imutável: o `hash` é o sha256 do JSON canônico de todos os outros campos. */
export interface VersaoLab {
  contract: typeof contratoLab;
  schema_version: typeof versaoSchemaLab;
  experimento: string;
  n: number;
  /** Versão de que esta partiu; `null` na primeira. */
  deN: number | null;
  parametros: Record<string, unknown>;
  /** Itens da Creative Library usados, com a versão do item vista na criação. */
  entradas: EntradaDeVersaoLab[];
  instrucao: string;
  criadoPor: string;
  criadoEm: string;
  hash: string;
}

export type ComparacaoLab = 'igual' | 'diferente' | 'pendente';

export interface SaidaLab { nome: string; sha256: string; bytes: number; criadoPor: string; criadoEm: string }

export interface ExecucaoLab {
  id: string;
  experimento: string;
  n: number;
  versaoHash: string;
  /** Id da execução na Execution port. */
  execucaoId: string;
  /** A primeira execução da versão é a referência das demais. */
  original: boolean;
  criadoPor: string;
  criadoEm: string;
  saidas: SaidaLab[];
  /** Saídas desta execução contra as da original, por nome e hash. */
  comparacao: ComparacaoLab;
  diferencas: { nome: string; original: string | null; atual: string | null }[];
}

export interface FeedbackLab { id: string; experimento: string; n: number; versaoHash: string; texto: string; autor: string; criadoEm: string; aprendizadoId: string }

export interface PromocaoLab { experimento: string; n: number; versaoHash: string; itemBiblioteca: string; promovidoPor: string; promovidoEm: string; nota: string }
