// Contrato da Execution port do MORPH (OCE-53). Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasExecucao = {
  capacidades: '/api/morph/execucao/capacidades',
  execucoes: '/api/morph/execucao/execucoes',
  modo: '/api/morph/execucao/modo',
  trocas: '/api/morph/execucao/trocas',
  reconciliacao: '/api/morph/execucao/reconciliacao',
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

/**
 * Executor autorizado por Conexões (preset verificado): a CLI direta SÓ roda este provedor/modelo/esforço. Se a CLI não puder honrá-lo,
 * a execução é rejeitada antes de lançar qualquer processo; nunca há troca por outra CLI. Preenchido só por código interno (nunca vem do HTTP).
 */
export interface ExecutorAutorizado { provedor: 'codex' | 'claude' | 'antigravity'; modelo: string; esforco: string }

export interface PedidoDeEtapa {
  executorAutorizado?: ExecutorAutorizado;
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

export interface CliInfo {
  id: 'codex' | 'claude' | 'antigravity';
  nome: string;
  instalado: boolean;
  executavel: string | null;
  versao: string | null;
  flagsPresentes: string[];
  /** Flags de modelo/esforço presentes no --help; sem elas a CLI não pode honrar um preset. */
  flagsModeloPresentes?: string[];
  prontaParaExecutar: boolean;
  /** Comando que a pessoa roda para entrar; o MORPH nunca o executa. */
  loginOficial: string;
  login: 'nao_verificado';
}

export interface CapacidadesExecucao {
  clis?: CliInfo[];
  modoPersistido?: ModoExecucao;
  etapasDeContingencia?: string[];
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
  /** Envia uma pergunta contextual curta ao TARS no Item já vinculado ao vídeo, sem iniciar worker. */
  contextualizar?(item: number, contexto: string, pergunta: string, correlacao?: string): Promise<{ item: number; mensagem: string | null; cursor?: string | null }>;
  /**
   * Lê de volta a resposta do TARS a um pedido contextual: comentários do agente dono do Item, depois do cursor, que citam a
   * `correlacao` (`[morph-chat:<id>]`). Só leitura; nada é criado nem enviado.
   */
  respostasContextuais?(item: number, depoisDe: string | null, correlacao: string): Promise<{ id: string; texto: string; em: string }[]>;
  /** Texto completo que a CLI direta gravou ao concluir a execução (o `detalhe` do status é truncado). */
  resultado?(ref: ReferenciaExecucao): Promise<string | null>;
  status(ref: ReferenciaExecucao, item: number | null): Promise<Omit<StatusExecucao, 'ref'>>;
  answer(ref: ReferenciaExecucao, item: number | null, decisao: string): Promise<void>;
  cancel(ref: ReferenciaExecucao, item: number | null, motivo: string): Promise<void>;
  /** Reencaminha a etapa em andamento para o agente central com outro modelo e esforço (troca autorizada por limite de uso). Opcional. */
  retomar?(ref: ReferenciaExecucao, item: number | null, instrucao: RetomadaComModelo): Promise<void>;
  /** `true` quando `run` honra `PedidoDeEtapa.executorAutorizado` (provedor, modelo e esforço) ou rejeita sem executar. */
  readonly honraExecutorAutorizado?: boolean;
  /** Execuções abertas de uma etapa podem ser substituídas? Só quando o dono perdeu o lease (Standalone/contingência). */
  assumivel?(videoId: string, etapa: string): boolean;
}
