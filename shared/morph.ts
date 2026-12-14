// Contrato do Motor MORPH entre o servidor e a interface (OCE-47). Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasMorph = {
  saude: '/api/morph/saude',
  capacidades: '/api/morph/capacidades',
  vozProvedores: '/api/morph/voz/provedores',
  vozVozes: '/api/morph/voz/vozes',
  vozAmostra: '/api/morph/voz/amostra',
  vozLocucao: '/api/morph/voz/locucao',
  vozCanal: (canal: string) => `/api/morph/voz/canais/${encodeURIComponent(canal)}`,
  vozCanalAjustes: (canal: string) => `/api/morph/voz/canais/${encodeURIComponent(canal)}/ajustes`,
  render: '/api/morph/render',
  timeline: '/api/morph/timeline',
} as const;

/** Timeline MORPH: as vistas usam o mesmo documento que o motor grava em linha_do_tempo.json. */
export interface LinhaMorphDocumento {
  id: string;
  formato: number;
  qps: number;
  versao: number;
  editavel: boolean;
  somente_leitura?: boolean;
  duracao: number;
  pode_desfazer: boolean;
  pode_refazer: boolean;
  avisos: string[];
  documento: {
    versao: number;
    qps: number;
    editavel: boolean;
    somente_leitura?: boolean;
    acervo: Record<string, { tipo: string; caminho?: string; quadros?: number | null; [chave: string]: unknown }>;
    sequencias: { id: string; nome: string; trilhas: { id: string; tipo: string; nome: string; trancada?: boolean; escondida?: boolean; [chave: string]: unknown }[]; clipes: { id: string; trilha: string; inicio: number; dur: number; tipo: string; midia?: string | null; nome?: string; entrada?: number; volume?: number; velocidade?: number; fade_in?: number; fade_out?: number; origem?: Record<string, unknown>; estado?: string; [chave: string]: unknown }[]; [chave: string]: unknown }[];
    [chave: string]: unknown;
  };
  [chave: string]: unknown;
}

export const etapasMotor = [
  'roteiro', 'voz', 'tempos', 'direcao', 'midia', 'legenda', 'render_cenas', 'montagem', 'miniatura',
] as const;
export type EtapaMotor = typeof etapasMotor[number];

export type EstadoMotor = 'desligado' | 'iniciando' | 'ligado' | 'reiniciando' | 'falhou';

export interface SaudeMotor {
  estado: EstadoMotor;
  reinicios: number;
  porta: number | null;
  pid: number | null;
  desde: string | null;
  aviso?: string;
}

export interface EstiloMotor { id: string; nome: string }

export interface CapacidadesMotor {
  versao: string | null;
  etapas: readonly string[];
  estilos: EstiloMotor[];
  formatos: ('16:9' | '9:16')[];
  /** O Motor MORPH importado não traz OmniVoice (decisão do spec). */
  omnivoice: false;
}

export type EstadoProjetoMotor = 'novo' | 'rodando' | 'parado' | 'pronto' | 'falhou';

export interface EtapaProjetoMotor { nome: string; status: string; segundos?: number; erro?: string }

export interface ProjetoMotor {
  id: string;
  titulo: string;
  formato: '16:9' | '9:16';
  estado: EstadoProjetoMotor;
  etapa_atual: string | null;
  etapas: EtapaProjetoMotor[];
  erro?: string;
}

export interface EntradaProjetoMotor {
  titulo: string;
  texto?: string;
  estilo?: string;
  formato?: '16:9';
}

// ---- Voz e narração (OCE-59) ----
export type ProvedorVozId = 'fish' | 'google' | 'importada' | 'fake';
export interface VozConta { id: string; nome: string; idioma?: string }
export interface ProvedorVozInfo { id: ProvedorVozId; nome: string; configurado: boolean; custo: 'nenhum' | 'pago'; observacao: string }
export interface VozOficial { provedor: ProvedorVozId; id: string; nome?: string; origem: 'brain' | 'registrada' }
export interface AjustesVoz { velocidade: number; pausas: 'curtas' | 'padrao' | 'longas'; idioma: string }
export interface AjustesVozVersao { versao: number; valores: AjustesVoz; criadoEm: string; nota: string | null }
export interface PalavraTempo { t: string; ini: number; fim: number }
export interface LegendaCue { indice: number; ini: number; fim: number; texto: string }

// ---- Render Farm (OCE-68) ----
export type EstadoJobRender = 'pendente' | 'executando' | 'concluido' | 'falhou' | 'cancelado';

export interface StreamRelatorio { tipo: 'video' | 'audio'; codec: string; largura?: number; altura?: number; fps?: number; duracao_s?: number }

/** O que o executor mede com FFprobe antes de pedir para o arquivo ficar disponível. */
export interface RelatorioArquivo {
  nome: string;
  /** Onde o arquivo está, na máquina do executor. */
  caminho: string;
  bytes: number;
  sha256: string;
  duracao_s: number;
  streams: StreamRelatorio[];
  /** Volume médio medido com `volumedetect`; `null` quando o arquivo não tem áudio. */
  volume_medio_db: number | null;
}

export interface SaidaRender extends RelatorioArquivo { executor: string; validado_em: string }

export interface JobRender {
  id: string;
  chave: string;
  etapa: string;
  entradas: Record<string, unknown>;
  estado: EstadoJobRender;
  tentativas: number;
  max_tentativas: number;
  /** Instante (ISO) em que o job volta a ser elegível depois de uma falha ou de um lease perdido. */
  proxima_em: string | null;
  executor: string | null;
  /** Fencing token do lease corrente (cresce a cada reivindicação). */
  cerca: number;
  lease_expira_em: string | null;
  progresso: number;
  mensagem: string | null;
  erro: string | null;
  saida: SaidaRender | null;
  criado_em: string;
  atualizado_em: string;
}

/** Immutable editor payload carried by the canonical Render Farm queue. */
export interface EditorRenderSnapshot {
  projectId: string;
  revisionId: string;
  inputHash: string;
  operationId: string;
  operation: 'preview' | 'regenerate_scene';
  sceneIds: string[];
  profile: '480p';
  snapshot: Record<string, unknown>;
  assets: { id: string; sha256: string; relativePath: string }[];
}

export interface LogRender { id: number; job_id: string; em: string; nivel: 'info' | 'aviso' | 'erro'; texto: string; cerca: number | null }

export interface EstadoDespachante {
  executor: string;
  estado: 'desligado' | 'ocioso' | 'executando' | 'indisponivel';
  desde: string | null;
  ultimo_erro: string | null;
  lancamentos: number;
}

// ---- Arquivo trazido ao Samnote e registrado no manifesto (OCE-69) ----
export interface RecebidoRender {
  job_id: string;
  nome: string;
  sha256: string;
  bytes: number;
  /** Caminho relativo à pasta de recebidos do Samnote (com `/`). */
  caminho: string;
  recebido_em: string;
}

/** Entrada de manifesto: o ativo no formato de `versao.json` (`asset_id`, `sha256`, `path`) mais a proveniência do render. */
export interface ManifestoRecebido {
  contract: 'morph-render-recebido';
  schema_version: 1;
  asset: { asset_id: string; sha256: string; path: string };
  job: { id: string; chave: string; etapa: string; entradas: Record<string, unknown> };
  editor?: { revisionId: string; inputHash: string; operationId: string; operation: 'preview' | 'regenerate_scene'; sceneIds: string[]; profile: '480p' };
  arquivo: { nome: string; bytes: number; duracao_s: number; streams: StreamRelatorio[]; volume_medio_db: number | null };
  origem: { executor: string; caminho: string; validado_em: string };
  recebido_em: string;
}
