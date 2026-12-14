// Contrato do chat contextual TARS (OCE-62). Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasChat = {
  base: '/api/morph/chat',
  estado: '/api/morph/chat/estado',
  conversas: '/api/morph/chat/conversas',
} as const;

/** Únicos tipos de referência aceitos. Qualquer outro é recusado (400): nada entra no contexto por acidente. */
export const tiposReferencia = ['canal', 'video', 'item', 'etapa', 'revisao', 'bloco', 'cena', 'clipe', 'timecode', 'estilo'] as const;
export type TipoReferencia = (typeof tiposReferencia)[number];

export interface ReferenciaChat { tipo: TipoReferencia; valor: string; rotulo?: string }

export type EstadoMensagemChat = 'enviada' | 'falhou' | 'nao_enviada';

export interface MensagemChat {
  id: string;
  conversaId: string;
  texto: string;
  modo: 'orca' | 'standalone';
  estado: EstadoMensagemChat;
  /** Só as referências selecionadas naquele envio. */
  referencias: ReferenciaChat[];
  /** Item do TARS que recebeu o pedido (modo Orca). */
  item: number | null;
  /** Modelo configurado que valeria no Standalone; nunca escolhido pelo cliente. */
  modelo: { provedor: string; modelo: string; esforco: string; origem: string; verificado: boolean } | null;
  detalhe: string | null;
  criadaEm: string;
}

export interface ConversaChat { id: string; titulo: string; criadaEm: string; atualizadaEm: string; mensagens: number }

export interface ConversaCompleta extends ConversaChat { mensagensLista: MensagemChat[]; referenciasAtuais: ReferenciaChat[] }

export interface EstadoChat {
  modo: 'orca' | 'standalone';
  /** `true` quando há como responder neste modo. No Standalone isto depende de um executor de chat que ainda não existe nos contratos. */
  respostaDisponivel: boolean;
  limite: string;
}
