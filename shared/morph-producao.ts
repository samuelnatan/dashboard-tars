// Contrato do Production Studio (OCE-58). Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasProducao = { base: '/api/morph/producao' } as const;

export type ModoProducao = 'manual' | 'copilot' | 'autopilot';
export type FormatoProducao = '16:9' | '9:16';
/** `motor`: Engine port; `agente`: Execution port (Orca); `render`: Render Farm (ainda sem integração aqui); `humano`: só uma pessoa conclui; `qa`: QA técnico e criativo (OCE-73), só avança com o relatório liberado. */
export type ExecutorEtapa = 'motor' | 'agente' | 'render' | 'humano' | 'qa';

export interface EtapaCatalogo {
  id: string;
  nome: string;
  executor: ExecutorEtapa;
  /** Etapa do Motor MORPH que este passo roda (só executor `motor`). */
  etapaMotor?: string;
  /** Portão padrão: depois de concluída, nada avança até uma pessoa aprovar. */
  portao: boolean;
  /** Etapa de preset (modelo e esforço, doc 21) que este passo consome; o preset efetivo entra no hash de entrada. */
  presetEtapa?: string;
}

/** Esteira padrão do spec OCE-43 (história 62), do briefing à publicação. */
export const catalogoEtapas: readonly EtapaCatalogo[] = [
  { id: 'briefing', nome: 'Briefing e estratégia', executor: 'agente', portao: false, presetEtapa: 'pesquisa' },
  { id: 'titulos', nome: 'Títulos', executor: 'agente', portao: false, presetEtapa: 'roteiro' },
  { id: 'roteiro', nome: 'Roteiro', executor: 'agente', portao: true, presetEtapa: 'roteiro' },
  { id: 'storyboard', nome: 'Storyboard', executor: 'agente', portao: false, presetEtapa: 'storyboard' },
  { id: 'miniaturas', nome: 'Miniaturas', executor: 'motor', etapaMotor: 'miniatura', portao: true },
  { id: 'narracao', nome: 'Narração', executor: 'motor', etapaMotor: 'voz', portao: false },
  { id: 'sincronia', nome: 'Sincronia', executor: 'motor', etapaMotor: 'tempos', portao: false },
  { id: 'direcao_visual', nome: 'Direção visual', executor: 'motor', etapaMotor: 'direcao', portao: false, presetEtapa: 'direcao_visual' },
  { id: 'ativos', nome: 'Geração e seleção de ativos', executor: 'motor', etapaMotor: 'midia', portao: false, presetEtapa: 'selecao_midia' },
  { id: 'folha_contato', nome: 'Folha de contato', executor: 'agente', portao: false, presetEtapa: 'analise_visual' },
  { id: 'montagem', nome: 'Montagem e motion', executor: 'motor', etapaMotor: 'montagem', portao: false, presetEtapa: 'motion' },
  { id: 'trilha_mix', nome: 'Música, efeitos e mix', executor: 'agente', portao: false, presetEtapa: 'engenharia' },
  { id: 'legendas', nome: 'Legendas', executor: 'motor', etapaMotor: 'legenda', portao: false },
  { id: 'previa_480p', nome: 'Prévia 480p', executor: 'render', portao: true },
  { id: 'qa', nome: 'QA técnico e criativo', executor: 'qa', portao: false, presetEtapa: 'qa' },
  { id: 'master', nome: 'Master', executor: 'render', portao: true },
  { id: 'publicacao', nome: 'Publicação', executor: 'humano', portao: true },
];

export interface PassoEsteira { id: string; ativa: boolean; portao: boolean; modo: ModoProducao | null }

export interface Esteira {
  contract: 'morph-esteira';
  schema_version: 1;
  canal: string;
  formato: FormatoProducao;
  origem: 'padrao' | 'canal';
  modo: ModoProducao;
  versao: number;
  etapas: PassoEsteira[];
}

export type EstadoPasso = 'pendente' | 'executando' | 'concluida' | 'falhou';
/** `desatualizada`: concluída com uma entrada que já não é a de agora (algo a montante mudou). */
export type SituacaoPasso = EstadoPasso | 'desatualizada' | 'bloqueada';

/** Entrada do passo na fila do Review Center (OCE-71): a revisão exata a que o portão se refere. */
export interface EntradaReviewDoPasso { id: number; revisaoId: string; hash: string; situacao: string; link: { api: string; caminho: string } }

export interface PassoDoVideo {
  id: string;
  nome: string;
  executor: ExecutorEtapa;
  portao: boolean;
  modo: ModoProducao;
  situacao: SituacaoPasso;
  entradaHash: string | null;
  saidaHash: string | null;
  aprovacao: { autor: string; aprovadoEm: string } | null;
  /** Para `situacao: bloqueada`: o que falta. */
  bloqueio: string | null;
  execucaoId: string | null;
  blocos: { id: string; entradaHash: string; estado: string }[];
  /** Só quando o passo tem portão e há revisão no Review Center. */
  reviewEntrada?: EntradaReviewDoPasso | null;
}

export interface ParadaAutopilot {
  etapa: string | null;
  motivo: 'portao_aberto' | 'modo_manual' | 'modo_copilot' | 'etapa_humana' | 'etapa_sem_integracao' | 'qa_sem_arquivo' | 'publicacao_manual' | 'aguardando_execucao' | 'falhou' | 'esteira_concluida' | 'formato_nao_suportado';
}

export interface ResultadoRodada {
  etapa: string;
  resultado: 'executada' | 'pulada' | 'em_execucao';
  motivo?: string;
  blocosRegenerados?: string[];
  blocosReaproveitados?: string[];
}
