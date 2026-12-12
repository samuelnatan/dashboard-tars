// Contrato do Motor MORPH entre o servidor e a interface (OCE-47). Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasMorph = {
  saude: '/api/morph/saude',
  capacidades: '/api/morph/capacidades',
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
