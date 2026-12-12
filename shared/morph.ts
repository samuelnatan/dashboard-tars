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
} as const;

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
