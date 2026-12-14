import type { CapacidadesExecucao, RetomadaComModelo, PedidoDeEtapa, PerguntaExecucao, PortaExecucao, ReferenciaExecucao, StatusExecucao } from '../../../shared/morph-execucao.js';
import { OrcaIndisponivel } from './execucao-orca.js';

/** Execution port falsa para testes HTTP: nenhum worker real, tudo registrado em `chamadas`. */
export class ExecucaoFalsa implements PortaExecucao {
  chamadas: string[] = [];
  pedidos: PedidoDeEtapa[] = [];
  contextos: { item: number; contexto: string; pergunta: string }[] = [];
  indisponivel = false;
  /** Gancho chamado dentro de `run`, antes de a porta responder (simula um agente que reage logo ao handoff). */
  aoRodar: ((pedido: PedidoDeEtapa) => Promise<void>) | null = null;
  pergunta: PerguntaExecucao | null = null;
  estado: StatusExecucao['estado'] = 'rodando';
  workers: StatusExecucao['workers'] = [];
  private proximoItem = 200;
  private itens = new Map<string, number>();

  private vivo(): void { if (this.indisponivel) throw new OrcaIndisponivel(); }

  async capabilities(): Promise<CapacidadesExecucao> {
    this.chamadas.push('capabilities');
    return {
      modo: 'orca', disponivel: !this.indisponivel, agenteCentral: { nome: 'TARS', encontrado: !this.indisponivel, pausado: false },
      versaoCli: 'fake', comandos: [{ comando: 'orchestration send', disponivel: !this.indisponivel, flags: ['--to'] }], limites: [],
    };
  }
  async run(pedido: PedidoDeEtapa, ref: ReferenciaExecucao) {
    this.vivo();
    this.chamadas.push(`run:${pedido.videoId}:${pedido.etapa}`);
    this.pedidos.push(pedido);
    await this.aoRodar?.(pedido);
    const item = this.itens.get(pedido.videoId) ?? this.proximoItem++;
    this.itens.set(pedido.videoId, item);
    return { item, mensagem: `msg-${ref.id}` };
  }
  /** Comentários que o TARS "escreveu" no Item (simulados): o teste os preenche e a leitura só devolve os que citam a correlação. */
  comentarios: { id: string; texto: string }[] = [];
  correlacoes: string[] = [];
  /** Segura o despacho contextual (simula um envio lento) para testar aprovações concorrentes. */
  aoContextualizar: (() => Promise<void>) | null = null;
  async contextualizar(item: number, contexto: string, pergunta: string, correlacao?: string) {
    this.vivo();
    await this.aoContextualizar?.();
    this.vivo();
    this.chamadas.push(`contextualizar:${item}`);
    this.contextos.push({ item, contexto, pergunta });
    if (correlacao) this.correlacoes.push(correlacao);
    if (this.falharDepoisDeAceitarContexto) { this.falharDepoisDeAceitarContexto = false; throw new OrcaIndisponivel('resposta do transporte perdida após aceite'); }
    return { item, mensagem: `msg-contexto-${item}`, cursor: `e${this.comentarios.length}` };
  }
  async respostasContextuais(item: number, depoisDe: string | null, correlacao: string) {
    this.vivo();
    this.chamadas.push(`respostas:${item}`);
    const marca = `[morph-chat:${correlacao}]`;
    const base = depoisDe ? Number(depoisDe.slice(1)) : 0;
    return this.comentarios.slice(base).filter(c => c.texto.startsWith(marca)).map(c => ({ id: c.id, texto: c.texto.slice(marca.length).trim(), em: '2026-12-13T00:00:00.000Z' }));
  }
  async status(_ref: ReferenciaExecucao, item: number | null) {
    this.vivo();
    this.chamadas.push('status');
    return { estado: this.pergunta ? 'aguardando_resposta' as const : this.estado, item, pergunta: this.pergunta, detalhe: null, workers: this.workers };
  }
  async answer(_ref: ReferenciaExecucao, _item: number | null, decisao: string) {
    this.vivo();
    this.chamadas.push(`answer:${decisao}`);
    this.pergunta = null;
  }
  async retomar(ref: ReferenciaExecucao, _item: number | null, i: RetomadaComModelo) {
    this.vivo();
    this.chamadas.push(`retomar:${ref.id}:${i.provedor}/${i.modelo}/${i.esforco}`);
  }
  reconciliacoes: string[] = [];
  chavesRecebidas: string[] = [];
  /** Simula a falha ambígua: o Orca aceita a mensagem e a conexão cai antes da resposta. */
  falharDepoisDeAceitar = false;
  /** Simula aceite do handoff pelo receptor e perda da confirmação do transporte. */
  falharDepoisDeAceitarContexto = false;
  async reconciliar(info: { videoId: string; etapa: string; executor: string; token: number; resumo: string; chave: string; tentativa: number }) {
    this.vivo();
    this.chamadas.push(`reconciliar:${info.videoId}:${info.etapa}`);
    if (!this.chavesRecebidas.includes(info.chave)) this.reconciliacoes.push(`${info.executor}#${info.token}:${info.resumo}`); // o receptor ignora chave repetida
    this.chavesRecebidas.push(info.chave);
    if (this.falharDepoisDeAceitar) { this.falharDepoisDeAceitar = false; throw new OrcaIndisponivel('resposta perdida'); }
  }
  async cancel(_ref: ReferenciaExecucao, _item: number | null, motivo: string) {
    this.vivo();
    this.chamadas.push(`cancel:${motivo}`);
  }
}
