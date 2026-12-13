// Contrato do Channel Manager do MORPH (OCE-56). Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasCanais = { base: '/api/morph/canais' } as const;

export const etapasDeCanal = ['organizando', 'ativo', 'pausa'] as const;
export type EtapaDeCanal = typeof etapasDeCanal[number];

/** Campos do cadastro do canal (história 36), adaptados do briefing e dos formulários do Oráculo do motor externo. */
export const camposTexto = [
  'posicionamento', 'nicho', 'publico', 'tom_de_voz', 'metas', 'diretrizes', 'identidade_visual', 'duracao', 'frequencia', 'workflow', 'publicacao',
] as const;
export const camposLista = [
  'referencias', 'concorrentes', 'vozes', 'personagens', 'tipos_de_roteiro', 'estilos', 'motion', 'musica_efeitos', 'formatos',
  'produtos_vinculados', 'presets_de_modelo', 'portoes_de_aprovacao',
] as const;

export type Perfil = Partial<Record<typeof camposTexto[number], string>> & Partial<Record<typeof camposLista[number], string[]>>;

export interface Canal {
  id: string;
  nome: string;
  nomesAnteriores: { nome: string; ate: string }[];
  etapa: EtapaDeCanal;
  idioma: string;
  perfil: Perfil;
  versao: number;
  criadoEm: string;
  atualizadoEm: string;
  /** `legado`: canal só com canal-dna.json (ex.: Jardim Vertical); leitura apenas até a migração da M11. */
  origem: 'morph' | 'legado';
  somenteLeitura: boolean;
}

export interface VinculoExterno { plataforma: 'youtube'; contaId: string; titulo: string; vinculadoEm: string }

export interface CanalComVinculos extends Canal { vinculos: VinculoExterno[] }

export interface Rascunho {
  id: string;
  estado: 'aberto' | 'confirmado' | 'descartado';
  nome: string;
  idioma: string;
  etapa: EtapaDeCanal;
  perfil: Perfil;
  execucaoId: string | null;
  canalId: string | null;
}
