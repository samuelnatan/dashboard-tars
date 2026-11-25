import type { EstadoPainel, Evento, IniciarFoco, SessaoFoco, Tarefa } from './contrato';

/** Estado da conexão em tempo real (SSE) com o servidor do painel. */
export type Conexao = 'conectando' | 'ao_vivo' | 'reconectando' | 'fora_do_ar';

export type AcaoFoco = 'pausar' | 'retomar' | 'concluir' | 'descartar';

export interface NovaTarefaPessoal {
  titulo: string;
  descricao?: string;
}

/**
 * Fronteira entre a interface e a origem dos dados. A interface só conhece esta
 * interface; `criarFonteApi` fala com o servidor (REST + SSE) e `criarFonteMock`
 * simula o mesmo contrato em memória.
 */
export interface FonteDados {
  readonly tipo: 'api' | 'mock';
  carregarEstado(): Promise<EstadoPainel>;
  carregarAtividade(): Promise<Evento[]>;
  /** Abre o stream de eventos a partir do cursor; devolve a função que fecha. */
  assinar(cursor: number, aoEvento: (e: Evento) => void, aoMudarConexao: (c: Conexao) => void): () => void;
  iniciarFoco(pedido: IniciarFoco): Promise<SessaoFoco>;
  acaoFoco(acao: AcaoFoco, id: string): Promise<SessaoFoco>;
  criarTarefaPessoal(nova: NovaTarefaPessoal): Promise<Tarefa>;
}

export class ErroApi extends Error {
  readonly status: number;
  constructor(status: number, mensagem: string) {
    super(mensagem);
    this.name = 'ErroApi';
    this.status = status;
  }
}
