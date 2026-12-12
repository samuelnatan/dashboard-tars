// Contrato da Execution port do MORPH (OCE-53). Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasExecucao = {
  capacidades: '/api/morph/execucao/capacidades',
  execucoes: '/api/morph/execucao/execucoes',
} as const;

export type ModoExecucao = 'orca' | 'standalone';

/** Handoff mínimo no formato do Context Router: IDs, caminhos, delta, critério de pronto, limites e destino. */
export interface Handoff {
  ids: string[];
  caminhos: string[];
  delta: string;
  criterioDePronto: string;
  limites: string;
  destino: string;
}

export interface PedidoDeEtapa {
  /** ID único do vídeo (um vídeo, um ID, um manifesto). */
  videoId: string;
  etapa: string;
  titulo: string;
  handoff: Handoff;
}

export interface ReferenciaExecucao { id: string; videoId: string; etapa: string }

/** `cancelando`: o pedido de cancelamento foi aceito pelo Orca, mas o encerramento ainda não foi confirmado; a etapa segue ocupada. */
export type EstadoExecucao = 'na_fila' | 'rodando' | 'aguardando_resposta' | 'cancelando' | 'concluida' | 'cancelada' | 'falhou';

export interface PerguntaExecucao { texto: string; opcoes: string[] }

export interface StatusExecucao {
  ref: ReferenciaExecucao;
  estado: EstadoExecucao;
  item: number | null;
  pergunta: PerguntaExecucao | null;
  detalhe: string | null;
  /** `encerrado`: o Orca confirma que o worker terminou (etapa settled ou processo encerrado); `null` quando não foi possível ler. */
  workers: { id: string; estado: string | null; encerrado: boolean | null }[];
}

export interface ComandoDescoberto { comando: string; disponivel: boolean; flags: string[] }

export interface CapacidadesExecucao {
  modo: ModoExecucao;
  disponivel: boolean;
  agenteCentral: { nome: string; encontrado: boolean; pausado: boolean | null };
  versaoCli: string | null;
  comandos: ComandoDescoberto[];
  limites: string[];
  aviso?: string;
}

export interface RetomadaComModelo { provedor: string; modelo: string; esforco: string; anterior: string; motivo: string }

export interface PortaExecucao {
  capabilities(): Promise<CapacidadesExecucao>;
  run(pedido: PedidoDeEtapa, ref: ReferenciaExecucao): Promise<{ item: number | null; mensagem: string | null }>;
  status(ref: ReferenciaExecucao, item: number | null): Promise<Omit<StatusExecucao, 'ref'>>;
  answer(ref: ReferenciaExecucao, item: number | null, decisao: string): Promise<void>;
  cancel(ref: ReferenciaExecucao, item: number | null, motivo: string): Promise<void>;
  /** Reencaminha a etapa em andamento para o agente central com outro modelo e esforço (troca autorizada por limite de uso). Opcional. */
  retomar?(ref: ReferenciaExecucao, item: number | null, instrucao: RetomadaComModelo): Promise<void>;
}
