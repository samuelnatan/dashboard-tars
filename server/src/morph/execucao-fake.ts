import type { CapacidadesExecucao, PedidoDeEtapa, PerguntaExecucao, PortaExecucao, ReferenciaExecucao, StatusExecucao } from '../../../shared/morph-execucao.js';
import { OrcaIndisponivel } from './execucao-orca.js';

/** Execution port falsa para testes HTTP: nenhum worker real, tudo registrado em `chamadas`. */
export class ExecucaoFalsa implements PortaExecucao {
  chamadas: string[] = [];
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
    await this.aoRodar?.(pedido);
    const item = this.itens.get(pedido.videoId) ?? this.proximoItem++;
    this.itens.set(pedido.videoId, item);
    return { item, mensagem: `msg-${ref.id}` };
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
  reconciliacoes: string[] = [];
  async reconciliar(info: { videoId: string; etapa: string; executor: string; token: number; resumo: string }) {
    this.vivo();
    this.chamadas.push(`reconciliar:${info.videoId}:${info.etapa}`);
    this.reconciliacoes.push(`${info.executor}#${info.token}:${info.resumo}`);
  }
  async cancel(_ref: ReferenciaExecucao, _item: number | null, motivo: string) {
    this.vivo();
    this.chamadas.push(`cancel:${motivo}`);
  }
}
