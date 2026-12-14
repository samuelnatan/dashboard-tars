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

/** `aguardando_aprovacao`: rascunho gravado, nada enviado; `despachando`: aprovado e em envio (uma única vez); `enviada`: aguardando a resposta; `respondida`: a resposta chegou; `falhou`: erro ao enviar ou a execução falhou; `nao_enviada`: bloqueada antes de qualquer envio (pode ser aprovada de novo depois de corrigir o requisito). */
export type EstadoMensagemChat = 'aguardando_aprovacao' | 'despachando' | 'enviada' | 'respondida' | 'falhou' | 'nao_enviada';

export interface RespostaChat { id: string; origem: 'tars' | 'standalone'; texto: string; recebidaEm: string }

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
