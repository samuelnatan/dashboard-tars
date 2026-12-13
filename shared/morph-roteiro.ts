// Contrato da engenharia de roteiro do MORPH (OCE-61). Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasRoteiro = { base: '/api/morph/roteiros' } as const;

/** Nomes canônicos: roteiro narrado (só fala) e documentação técnica audiovisual ficam em arquivos separados. */
export const arquivosRoteiro = { narrado: 'roteiro/ROTEIRO-NARRADO.md', estrutura: 'roteiro/ESTRUTURA-NARRATIVA.md' } as const;

/** `brain`: relativo à raiz do TARS-BRAIN; `repo`: relativo à raiz deste repositório; `canal`: relativo à pasta do canal. */
export type OrigemReferencia = 'brain' | 'repo' | 'canal';
export type PapelReferencia = 'skill' | 'guia' | 'biblioteca' | 'modelo';

export interface ReferenciaRoteiro {
  id: string;
  origem: OrigemReferencia;
  caminho: string;
  papel: PapelReferencia;
  /** Hash do conteúdo no momento do pedido; `null` quando o arquivo não existe. O conteúdo nunca é copiado para o repositório. */
  sha256: string | null;
  existe: boolean;
}

export interface SkillsDoRoteiro {
  referencias: ReferenciaRoteiro[];
  ausentes: string[];
  /** Hash do conjunto: entra no hash de entrada do passo de roteiro. */
  hash: string;
}

export type SeveridadeQa = 'bloqueio' | 'aviso';
export type CriterioQa = 'naturalidade' | 'estrutura' | 'coerencia_dna' | 'separacao';
export interface AchadoQa { criterio: CriterioQa; regra: string; severidade: SeveridadeQa; bloco: string | null; trecho: string | null; mensagem: string }
export type VereditoQa = 'aprovado' | 'ressalvas' | 'reprovado';

export interface QaRoteiro {
  contract: 'morph-qa-roteiro';
  schema_version: 1;
  canal: string;
  episodio: string;
  caminho: string;
  sha256: string;
  veredito: VereditoQa;
  /** 0 a 100: 100 menos 25 por bloqueio e 5 por aviso. É um sinal, não uma aprovação. */
  nota: number;
  palavras: number;
  blocos: number;
  duracaoFalaS: number;
  criterios: Record<CriterioQa, { situacao: 'ok' | 'ressalvas' | 'reprovado' | 'nao_avaliado'; achados: AchadoQa[] }>;
  dna: { versao: number; hash: string; origem: 'morph' | 'legado' } | null;
  /** Regras de texto do DNA que o QA automático não avalia: ficam para a revisão humana, não são dadas como cumpridas. */
  revisaoHumana: string[];
  avaliadoEm: string;
}

export interface RoteiroAberto {
  canal: string;
  episodio: string;
  titulo: string;
  narrado: { caminho: string; sha256: string; bytes: number; modificadoEm: string } | null;
  estrutura: { caminho: string; sha256: string; bytes: number; modificadoEm: string } | null;
  /** Endpoints de texto que o Document Reader lê (Focus, Overview e Listen). */
  api: { narrado: string; estrutura: string | null };
}
