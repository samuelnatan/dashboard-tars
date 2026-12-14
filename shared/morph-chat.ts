// Contrato do chat contextual TARS (OCE-62). Arquivo próprio: não mexe em shared/contrato.ts.
export const rotasChat = {
  base: '/api/morph/chat',
  estado: '/api/morph/chat/estado',
  conversas: '/api/morph/chat/conversas',
  /** POST /conversas/<id>/sincronizar: lê de volta as respostas pendentes (só leitura no TARS/CLI). */
  sincronizar: 'sincronizar',
} as const;

/** Únicos tipos de referência aceitos. Qualquer outro é recusado (400): nada entra no contexto por acidente. */
export const tiposReferencia = ['canal', 'video', 'item', 'etapa', 'revisao', 'bloco', 'cena', 'clipe', 'timecode', 'estilo'] as const;
export type TipoReferencia = (typeof tiposReferencia)[number];

export interface ReferenciaChat { tipo: TipoReferencia; valor: string; rotulo?: string }

/** `incerta` means a persistent Orca claim has no trustworthy transport result; reconcile manually and never retry it automatically. */
/** `aguardando_aprovacao`: rascunho; `despachando`: claim persistido; `enviada`: aguardando resposta; `respondida`: a resposta chegou; `incerta`: handoff Orca ambíguo; `falhou`: erro CLI; `nao_enviada`: bloqueada antes do envio. */
export type EstadoMensagemChat = 'aguardando_aprovacao' | 'despachando' | 'enviada' | 'respondida' | 'incerta' | 'falhou' | 'nao_enviada';
export type EstadoDespachoChat = 'claimed' | 'sent' | 'acknowledged' | 'ambiguous' | null;

export interface RespostaChat { id: string; origem: 'tars' | 'standalone'; texto: string; recebidaEm: string }

export interface MensagemChat {
  id: string;
  conversaId: string;
  texto: string;
  modo: 'orca' | 'standalone';
  estado: EstadoMensagemChat;
  /** Estado persistido do handoff Orca; não representa um recibo idempotente do receptor. */
  estadoDespacho: EstadoDespachoChat;
  reciboDespacho: string | null;
  /** Só as referências selecionadas naquele envio. */
  referencias: ReferenciaChat[];
  /** Item do TARS que recebeu o pedido (modo Orca). */
  item: number | null;
  /** Modelo configurado que valeria no Standalone; nunca escolhido pelo cliente. */
  modelo: { provedor: string; modelo: string; esforco: string; origem: string; verificado: boolean } | null;
  detalhe: string | null;
  /** Execução da CLI direta que responde (Standalone). */
  execucaoId: string | null;
  respostas: RespostaChat[];
  /** Hash do que será enviado (texto + referências): a aprovação é sobre ele. */
  hash: string;
  solicitadoPor: string | null;
  aprovadoPor: string | null;
  criadaEm: string;
}

export interface ConversaChat { id: string; titulo: string; criadaEm: string; atualizadaEm: string; mensagens: number }

export interface ConversaCompleta extends ConversaChat { mensagensLista: MensagemChat[]; referenciasAtuais: ReferenciaChat[] }

export interface EstadoChat {
  modo: 'orca' | 'standalone';
  /** `true` quando há como responder neste modo agora (Orca: porta que envia e lê; Standalone: execução real de CLI ligada). */
  respostaDisponivel: boolean;
  limite: string;
}
