import type { DatabaseSync } from 'node:sqlite';
import type { CapacidadesExecucao, ModoExecucao, PedidoDeEtapa, PortaExecucao, ReferenciaExecucao, StatusExecucao } from '../../../../shared/morph-execucao.js';
import { OrcaIndisponivel } from '../execucao-orca.js';
import { AdaptadorStandalone, ErroStandalone } from './adaptador.js';
import { LeaseNegado, Leases, type Executor } from './lease.js';
import type { ModoGlobal } from './modo.js';

export class ErroRoteador extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

export interface InfoReconciliacao { videoId: string; etapa: string; executor: Executor; token: number; resumo: string; chave: string; tentativa: number }
/** Orca capaz de receber o relato de uma execução feita em contingência. */
export interface OrcaReconciliavel extends PortaExecucao { reconciliar(info: InfoReconciliacao): Promise<void> }

export interface OpcoesRoteador {
  db: DatabaseSync;
  modo: ModoGlobal;
  orca: (PortaExecucao & Partial<OrcaReconciliavel>) | null;
  standalone: AdaptadorStandalone;
  leases: Leases;
  /** Etapas pré-autorizadas e reversíveis: as únicas que trocam de executor (contingência). Vazio = nenhuma. */
  etapasDeContingencia: ReadonlySet<string>;
}

const TERMINAL = ['concluida', 'cancelada', 'falhou'];

/**
 * Execution port única do Dashboard: delega ao Orca ou ao Standalone conforme o modo global, controla o lease por etapa e cai em
 * contingência (CLI direta) quando o Orca some, só nas etapas pré-autorizadas. Cada troca fica no log; a volta do Orca reconcilia.
 */
export class PortaRoteadora implements PortaExecucao {
  readonly honraExecutorAutorizado = true;
  get modo(): ModoGlobal { return this.o.modo; }
  get leases(): Leases { return this.o.leases; }
  get temOrca(): boolean { return this.o.orca !== null; }

  constructor(private readonly o: OpcoesRoteador) {
    o.db.exec('CREATE TABLE IF NOT EXISTS morph_exec_dono (ref_id TEXT PRIMARY KEY, video_id TEXT NOT NULL, etapa TEXT NOT NULL, executor TEXT NOT NULL, token INTEGER NOT NULL, via TEXT NOT NULL)');
  }

  private dono(ref: ReferenciaExecucao) {
    return this.o.db.prepare('SELECT executor, token, via FROM morph_exec_dono WHERE ref_id = ?').get(ref.id) as { executor: Executor; token: number; via: 'orca' | 'standalone' } | undefined;
  }
  private vincular(ref: ReferenciaExecucao, executor: Executor, token: number, via: 'orca' | 'standalone'): void {
    this.o.db.prepare('INSERT OR REPLACE INTO morph_exec_dono (ref_id, video_id, etapa, executor, token, via) VALUES (?,?,?,?,?,?)').run(ref.id, ref.videoId, ref.etapa, executor, token, via);
  }
  private porta(via: 'orca' | 'standalone'): PortaExecucao {
    if (via === 'standalone') return this.o.standalone;
    if (!this.o.orca) throw new OrcaIndisponivel('O Orca não está configurado (MORPH_EXECUCAO).');
    return this.o.orca;
  }

  /** Há como assumir a etapa de uma execução aberta? Só se o lease do dono venceu ou foi liberado. */
  assumivel(videoId: string, etapa: string): boolean { return !this.o.leases.vivo(videoId, etapa); }

  async capabilities(): Promise<CapacidadesExecucao> {
    const modo = this.o.modo.atual();
    const cap = await (modo === 'standalone' ? this.o.standalone : this.porta('orca')).capabilities();
    return { ...cap, modoPersistido: modo, etapasDeContingencia: [...this.o.etapasDeContingencia].sort() };
  }

  /** Perguntas contextuais sempre vão ao TARS central; não viram worker de CLI no modo Standalone. */
  async contextualizar(item: number, contexto: string, pergunta: string, correlacao?: string) {
    if (!this.o.orca?.contextualizar) throw new OrcaIndisponivel('O TARS central não está disponível para pedidos contextuais.');
    return this.o.orca.contextualizar(item, contexto, pergunta, correlacao);
  }

  async respostasContextuais(item: number, depoisDe: string | null, correlacao: string) {
    if (!this.o.orca?.respostasContextuais) throw new OrcaIndisponivel('O TARS central não está disponível para ler respostas contextuais.');
    return this.o.orca.respostasContextuais(item, depoisDe, correlacao);
  }

  /** Texto completo da CLI direta que executou a etapa (só quando o dono foi o Standalone). */
  async resultado(ref: ReferenciaExecucao): Promise<string | null> {
    return this.dono(ref)?.via === 'standalone' ? this.o.standalone.resultado(ref) : null;
  }

  async run(pedido: PedidoDeEtapa, ref: ReferenciaExecucao): Promise<{ item: number | null; mensagem: string | null }> {
    const modo = this.o.modo.atual();
    if (pedido.executorAutorizado && modo !== 'standalone') throw new ErroRoteador(409, 'Um executor autorizado por preset só roda no modo Standalone; o modo Orca não o honra. Nada foi executado.');
    if (modo === 'standalone') return this.rodarStandalone(pedido, ref, { autorizada: true, motivo: 'modo standalone' });
    if (!this.o.orca) throw new ErroRoteador(503, 'O modo Orca está ativo, mas o Orca não está configurado.');
    let lease;
    try { lease = this.o.leases.adquirir(ref.videoId, ref.etapa, 'orca', { autorizada: true, motivo: 'modo orca' }); }
    catch (e) { if (e instanceof LeaseNegado) throw new ErroRoteador(409, e.message); throw e; }
    try {
      const r = await this.o.orca.run(pedido, ref);
      this.vincular(ref, 'orca', lease.token, 'orca');
      return r;
    } catch (e) {
      this.o.leases.liberar(ref.videoId, ref.etapa, 'orca', lease.token);
      if (!(e instanceof OrcaIndisponivel)) throw e;
      if (!this.o.etapasDeContingencia.has(ref.etapa)) throw new OrcaIndisponivel(`${e.message} A etapa "${ref.etapa}" não está pré-autorizada para contingência por CLI direta.`);
      try { await this.o.standalone.escolher(pedido.executorAutorizado); } catch { throw e; } // sem CLI pronta, o erro é o do Orca
      return this.rodarStandalone(pedido, ref, { autorizada: true, motivo: `contingência: Orca indisponível (${e.message.slice(0, 80)})` });
    }
  }

  private async rodarStandalone(pedido: PedidoDeEtapa, ref: ReferenciaExecucao, troca: { autorizada: boolean; motivo: string }) {
    const executor = await this.o.standalone.escolher(pedido.executorAutorizado);
    let lease;
    try { lease = this.o.leases.adquirir(ref.videoId, ref.etapa, executor, troca); }
    catch (e) { if (e instanceof LeaseNegado) throw new ErroRoteador(409, e.message); throw e; }
    try {
      const guarda = {
        renovar: () => this.o.leases.renovar(ref.videoId, ref.etapa, executor, lease.token),
        finalizar: () => this.o.leases.concluir(ref.videoId, ref.etapa, executor, lease.token),
      };
      const r = await this.o.standalone.run(pedido, ref, guarda);
      this.vincular(ref, executor, lease.token, 'standalone');
      return r;
    } catch (e) { this.o.leases.liberar(ref.videoId, ref.etapa, executor, lease.token); throw e; }
  }

  async status(ref: ReferenciaExecucao, item: number | null): Promise<Omit<StatusExecucao, 'ref'>> {
    const d = this.dono(ref);
    const via = d?.via ?? 'orca';
    if (d) {
      const l = this.o.leases.atual(ref.videoId, ref.etapa);
      if (!l || l.token !== d.token || l.executor !== d.executor) { // outro executor assumiu: este perdeu o lease
        await this.tentar(() => this.porta(via).cancel(ref, item, 'lease perdido'));
        return { estado: 'cancelada', item, pergunta: null, detalhe: `Este executor (${d.executor}) perdeu o lease da etapa; o resultado dele é ignorado.`, workers: [] };
      }
    }
    const s = await this.porta(via).status(ref, item);
    if (!d) return s;
    if (via === 'orca' && s.estado !== 'falhou') this.o.leases.renovar(ref.videoId, ref.etapa, d.executor, d.token);
    if (s.estado === 'concluida') {
      const atual = this.o.leases.atual(ref.videoId, ref.etapa);
      const jaMinha = atual?.estado === 'concluido' && atual.token === d.token;
      if (!jaMinha && !this.o.leases.concluir(ref.videoId, ref.etapa, d.executor, d.token)) {
        return { ...s, estado: 'cancelada', detalhe: 'Resultado descartado: a etapa já foi concluída por outro executor.' };
      }
      if (via === 'standalone') this.o.leases.registrarResumo(ref.videoId, ref.etapa, d.token, s.detalhe ?? 'concluída pela CLI');
    } else if (TERMINAL.includes(s.estado)) {
      this.o.leases.liberar(ref.videoId, ref.etapa, d.executor, d.token);
      if (via === 'standalone') this.o.leases.registrarResumo(ref.videoId, ref.etapa, d.token, `${s.estado}: ${s.detalhe ?? ''}`);
    }
    return s;
  }

  async answer(ref: ReferenciaExecucao, item: number | null, decisao: string): Promise<void> { await this.porta(this.dono(ref)?.via ?? 'orca').answer(ref, item, decisao); }

  async cancel(ref: ReferenciaExecucao, item: number | null, motivo: string): Promise<void> {
    const d = this.dono(ref);
    await this.porta(d?.via ?? 'orca').cancel(ref, item, motivo);
    if (d) this.o.leases.liberar(ref.videoId, ref.etapa, d.executor, d.token);
  }

  private async tentar(f: () => Promise<void>): Promise<void> { try { await f(); } catch { /* melhor esforço */ } }

  /** Volta do Orca: relata ao agente central o que a CLI direta fez, para ele ligar ao Item do vídeo. Pendente fica pendente se o Orca ainda não responde. */
  async reconciliar(): Promise<{ reconciliadas: number; pendentes: number }> {
    const orca = this.o.orca;
    if (!orca?.reconciliar) throw new ErroRoteador(503, 'Sem Orca para reconciliar.');
    let feitas = 0;
    const pend = this.o.leases.pendentesDeReconciliacao();
    for (const p of pend) {
      if (!p.resumo) continue; // ainda rodando: relata quando terminar
      try {
        const tentativa = this.o.leases.contarTentativa(p.id);
        await orca.reconciliar({ videoId: p.videoId, etapa: p.etapa, executor: p.para, token: p.token, resumo: p.resumo, chave: `morph-reconciliacao:${p.videoId}/${p.etapa}/${p.token}`, tentativa });
        this.o.leases.marcarReconciliada(p.id);
        feitas++;
      } catch (e) { if (!(e instanceof OrcaIndisponivel)) throw e; break; }
    }
    return { reconciliadas: feitas, pendentes: pend.length - feitas };
  }
}

export { ErroStandalone };
