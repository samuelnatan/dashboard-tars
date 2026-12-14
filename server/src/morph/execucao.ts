import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { CapacidadesExecucao, EstadoExecucao, PedidoDeEtapa, PortaExecucao, ReferenciaExecucao, RetomadaComModelo, StatusExecucao } from '../../../shared/morph-execucao.js';
import { AdaptadorOrca, OrcaIndisponivel } from './execucao-orca.js';
import { ExecucaoFalsa } from './execucao-fake.js';
import { AdaptadorStandalone, ErroStandalone } from './standalone/adaptador.js';
import { CLIS } from './standalone/clis.js';
import { Leases } from './standalone/lease.js';
import { ModoGlobal } from './standalone/modo.js';
import { ErroRoteador, PortaRoteadora, type OpcoesRoteador } from './standalone/roteador.js';
import { join } from 'node:path';

export class ExecucaoErro extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const terminais: EstadoExecucao[] = ['concluida', 'cancelada', 'falhou'];
const texto = (v: unknown, max: number): string => typeof v === 'string' ? v.trim().slice(0, max) : '';
const lista = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map(x => x.slice(0, 500)).slice(0, 100) : [];

export function validarPedido(corpo: Record<string, unknown>): PedidoDeEtapa {
  const videoId = texto(corpo.videoId, 81);
  const etapa = texto(corpo.etapa, 40);
  const h = corpo.handoff && typeof corpo.handoff === 'object' ? corpo.handoff as Record<string, unknown> : null;
  if (!ID.test(videoId)) throw new ExecucaoErro(400, 'videoId inválido.');
  if (!/^[a-z_]{2,40}$/.test(etapa)) throw new ExecucaoErro(400, 'etapa inválida.');
  if (etapa === 'chat') throw new ExecucaoErro(400, 'A etapa "chat" é reservada ao chat contextual aprovado; ela não pode ser aberta por esta rota.');
  if (!h) throw new ExecucaoErro(400, 'handoff ausente.');
  const handoff = {
    ids: lista(h.ids), caminhos: lista(h.caminhos), delta: texto(h.delta, 2000), criterioDePronto: texto(h.criterioDePronto, 1000),
    limites: texto(h.limites, 1000), destino: texto(h.destino, 500),
  };
  if (!handoff.delta || !handoff.criterioDePronto || !handoff.destino) throw new ExecucaoErro(400, 'O handoff exige delta, criterioDePronto e destino.');
  if (handoff.caminhos.some(c => c.includes('\0') || c.includes('..') || /^([A-Za-z]:|\/|\\)/.test(c))) throw new ExecucaoErro(400, 'Caminhos do handoff devem ser relativos e sem "..".');
  return { videoId, etapa, titulo: texto(corpo.titulo, 200) || videoId, handoff };
}

interface Linha { id: string; video_id: string; etapa: string; item: number | null; estado: EstadoExecucao }

/**
 * Cria o índice único das execuções abertas por (vídeo, etapa). Instalações anteriores podem ter duplicatas abertas
 * (o estado que o índice impede): antes de criá-lo, mantém a mais recente de cada grupo e marca as demais como `falhou`,
 * em uma transação, para a inicialização do servidor nunca abortar.
 */
export function migrarIndiceDeEtapa(db: DatabaseSync): number {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = db.prepare(`UPDATE morph_execucoes SET estado = 'falhou', atualizado_em = ? WHERE estado NOT IN ('concluida', 'cancelada', 'falhou')
      AND EXISTS (SELECT 1 FROM morph_execucoes o WHERE o.video_id = morph_execucoes.video_id AND o.etapa = morph_execucoes.etapa
        AND o.estado NOT IN ('concluida', 'cancelada', 'falhou')
        AND (o.atualizado_em > morph_execucoes.atualizado_em OR (o.atualizado_em = morph_execucoes.atualizado_em AND o.id > morph_execucoes.id)))`).run(new Date().toISOString());
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS morph_execucao_aberta ON morph_execucoes (video_id, etapa) WHERE estado NOT IN ('concluida', 'cancelada', 'falhou')`);
    db.exec('COMMIT');
    return Number(r.changes);
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
}

/** Estado operacional da execução no SQLite: referências, estado e espelho das perguntas e decisões. O conteúdo fica no TARS-BRAIN. */
export class Execucao {
  constructor(private readonly db: DatabaseSync, private readonly porta: PortaExecucao | null) {
    db.exec(`CREATE TABLE IF NOT EXISTS morph_execucoes (
      id TEXT PRIMARY KEY, video_id TEXT NOT NULL, etapa TEXT NOT NULL, titulo TEXT NOT NULL, item INTEGER, mensagem TEXT,
      estado TEXT NOT NULL, criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_decisoes (
      id INTEGER PRIMARY KEY AUTOINCREMENT, execucao_id TEXT NOT NULL, pergunta TEXT NOT NULL, decisao TEXT, criado_em TEXT NOT NULL, respondido_em TEXT)`);
    this.duplicatasResolvidas = migrarIndiceDeEtapa(db);
  }

  /** Quantas execuções abertas duplicadas foram encerradas (`falhou`) na migração do índice único. */
  readonly duplicatasResolvidas: number;

  private exigirPorta(): PortaExecucao {
    if (!this.porta) throw new ExecucaoErro(503, 'A execução está desligada (MORPH_EXECUCAO).');
    return this.porta;
  }

  private async chamar<T>(f: () => Promise<T>): Promise<T> {
    try { return await f(); } catch (e) {
      if (e instanceof ExecucaoErro) throw e;
      if (e instanceof ErroRoteador || e instanceof ErroStandalone) throw new ExecucaoErro(e.status, e.message);
      if (e instanceof OrcaIndisponivel) throw new ExecucaoErro(503, `${e.message} Nada foi marcado como feito.`);
      throw new ExecucaoErro(502, 'Falha ao falar com o Orca. Nada foi marcado como feito.');
    }
  }

  async capacidades(): Promise<CapacidadesExecucao> {
    return this.chamar(() => this.exigirPorta().capabilities());
  }

  itemDoVideo(videoId: string): number | null {
    if (!ID.test(videoId)) return null;
    const linha = this.db.prepare('SELECT item FROM morph_execucoes WHERE video_id = ? AND item IS NOT NULL ORDER BY atualizado_em DESC LIMIT 1').get(videoId) as { item: number } | undefined;
    return linha?.item ?? null;
  }

  /** Envia uma pergunta contextual ao Item do vídeo já vinculado; nunca cria uma etapa ou worker. */
  async contextualizar(videoId: string, contexto: string, pergunta: string, correlacao?: string): Promise<{ item: number; mensagem: string | null; cursor?: string | null }> {
    if (!ID.test(videoId)) throw new ExecucaoErro(400, 'videoId inválido.');
    const textoPergunta = texto(pergunta, 1000);
    if (!textoPergunta) throw new ExecucaoErro(400, 'Escreva o pedido contextual.');
    const item = this.itemDoVideo(videoId);
    if (!item) throw new ExecucaoErro(409, 'Este vídeo ainda não tem um Item TARS vinculado. Inicie uma etapa pelo fluxo de produção antes de pedir contexto.');
    const enviar = this.exigirPorta().contextualizar;
    if (!enviar) throw new ExecucaoErro(503, 'A porta de execução conectada não oferece pedidos contextuais ao TARS.');
    return this.chamar(() => enviar.call(this.exigirPorta(), item, contexto.slice(0, 2500), textoPergunta, correlacao));
  }

  /** A porta conectada honra `executorAutorizado` (provedor/modelo/esforço) ou rejeita sem executar? */
  get honraExecutorAutorizado(): boolean { return this.porta?.honraExecutorAutorizado === true; }

  /** Lê de volta (só leitura) a resposta do TARS a um pedido contextual já enviado ao Item. */
  async respostasContextuais(item: number, depoisDe: string | null, correlacao: string): Promise<{ id: string; texto: string; em: string }[]> {
    const ler = this.exigirPorta().respostasContextuais;
    if (!ler) throw new ExecucaoErro(503, 'A porta de execução conectada não permite ler respostas do TARS.');
    return this.chamar(() => ler.call(this.exigirPorta(), item, depoisDe, correlacao));
  }

  /** Texto completo da execução concluída pela CLI direta; `null` quando a porta não o guarda. */
  async resultado(id: string): Promise<string | null> {
    const l = this.linha(id);
    const ler = this.exigirPorta().resultado;
    return ler ? this.chamar(() => ler.call(this.exigirPorta(), this.ref(l))) : null;
  }

  private linha(id: string): Linha {
    const l = this.db.prepare('SELECT id, video_id, etapa, item, estado FROM morph_execucoes WHERE id = ?').get(id) as Linha | undefined;
    if (!l) throw new ExecucaoErro(404, 'Execução indisponível.');
    return l;
  }
  private ref(l: Linha): ReferenciaExecucao { return { id: l.id, videoId: l.video_id, etapa: l.etapa }; }

  /**
   * Uma etapa de um vídeo roda uma vez por vez. A reserva é atômica (índice único das execuções abertas) e acontece antes
   * do envio ao Orca: um pedido concorrente ou repetido recebe a execução já reservada e nunca gera um segundo handoff.
   * Se o Orca recusar, a reserva é desfeita e nada fica registrado.
   * `aoReservar` roda só numa reserva nova, depois dela e antes do handoff: serve para gravar metadados que precisam existir
   * antes de qualquer envio (ex.: versão do DNA usada). Se falhar, a reserva é desfeita e nada é enviado.
   */
  async run(pedido: PedidoDeEtapa, aoReservar?: (ref: ReferenciaExecucao) => void): Promise<StatusExecucao> {
    const porta = this.exigirPorta();
    // dono que perdeu o lease (venceu ou foi liberado): a execução antiga é dada como perdida e a etapa pode ser assumida
    const aberta0 = this.db.prepare("SELECT id FROM morph_execucoes WHERE video_id = ? AND etapa = ? AND estado NOT IN ('concluida', 'cancelada', 'falhou')").get(pedido.videoId, pedido.etapa) as { id: string } | undefined;
    if (aberta0 && porta.assumivel?.(pedido.videoId, pedido.etapa)) this.db.prepare('UPDATE morph_execucoes SET estado = ?, atualizado_em = ? WHERE id = ?').run('falhou', new Date().toISOString(), aberta0.id);
    const ref: ReferenciaExecucao = { id: randomUUID(), videoId: pedido.videoId, etapa: pedido.etapa };
    const agora = new Date().toISOString();
    try {
      this.db.prepare('INSERT INTO morph_execucoes (id, video_id, etapa, titulo, item, mensagem, estado, criado_em, atualizado_em) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(ref.id, pedido.videoId, pedido.etapa, pedido.titulo, null, null, 'na_fila', agora, agora);
    } catch {
      const aberta = this.db.prepare("SELECT id FROM morph_execucoes WHERE video_id = ? AND etapa = ? AND estado NOT IN ('concluida', 'cancelada', 'falhou')").get(pedido.videoId, pedido.etapa) as { id: string } | undefined;
      if (!aberta) throw new ExecucaoErro(409, 'Não foi possível reservar a etapa.');
      return this.status(aberta.id);
    }
    try {
      aoReservar?.(ref);
      const r = await this.chamar(() => porta.run(pedido, ref));
      this.db.prepare('UPDATE morph_execucoes SET item = ?, mensagem = ?, atualizado_em = ? WHERE id = ?').run(r.item, r.mensagem, new Date().toISOString(), ref.id);
      return { ref, estado: 'na_fila', item: r.item, pergunta: null, detalhe: null, workers: [] };
    } catch (erro) {
      this.db.prepare('DELETE FROM morph_execucoes WHERE id = ?').run(ref.id);
      throw erro;
    }
  }

  async status(id: string): Promise<StatusExecucao> {
    const l = this.linha(id);
    if (terminais.includes(l.estado)) return { ref: this.ref(l), estado: l.estado, item: l.item, pergunta: null, detalhe: null, workers: [] };
    const s = await this.chamar(() => this.exigirPorta().status(this.ref(l), l.item));
    // Cancelamento só termina quando o Orca confirma: enquanto o Item não fecha, a etapa segue ocupada.
    // O Item fechado não basta: todos os workers ligados precisam estar confirmadamente encerrados.
    if (l.estado === 'cancelando' && (!terminais.includes(s.estado) || s.workers.some(w => w.encerrado !== true))) {
      s.estado = 'cancelando';
      s.detalhe ??= 'Aguardando o encerramento confirmado dos workers.';
    }
    this.db.prepare('UPDATE morph_execucoes SET estado = ?, item = COALESCE(?, item), atualizado_em = ? WHERE id = ?').run(s.estado, s.item, new Date().toISOString(), id);
    if (s.pergunta) {
      const aberta = this.db.prepare('SELECT id FROM morph_decisoes WHERE execucao_id = ? AND pergunta = ? AND decisao IS NULL').get(id, s.pergunta.texto);
      const respondida = this.db.prepare('SELECT id FROM morph_decisoes WHERE execucao_id = ? AND pergunta = ?').get(id, s.pergunta.texto);
      if (!aberta && !respondida) this.db.prepare('INSERT INTO morph_decisoes (execucao_id, pergunta, criado_em) VALUES (?,?,?)').run(id, s.pergunta.texto, new Date().toISOString());
    }
    return { ref: this.ref(l), ...s };
  }

  decisoes(id: string): { pergunta: string; decisao: string | null }[] {
    this.linha(id);
    return this.db.prepare('SELECT pergunta, decisao FROM morph_decisoes WHERE execucao_id = ? ORDER BY id').all(id) as { pergunta: string; decisao: string | null }[];
  }

  async answer(id: string, decisao: string): Promise<StatusExecucao> {
    const l = this.linha(id);
    const d = texto(decisao, 2000);
    if (!d) throw new ExecucaoErro(400, 'Informe a decisão.');
    const atual = await this.status(id);
    if (!atual.pergunta) throw new ExecucaoErro(409, 'Não há pergunta aguardando resposta.');
    await this.chamar(() => this.exigirPorta().answer(this.ref(l), l.item ?? atual.item, d));
    this.db.prepare('UPDATE morph_decisoes SET decisao = ?, respondido_em = ? WHERE execucao_id = ? AND pergunta = ? AND decisao IS NULL').run(d, new Date().toISOString(), id, atual.pergunta.texto);
    return { ...atual, estado: 'rodando', pergunta: null };
  }

  /** Existe execução aberta com este id e a porta sabe reencaminhar a etapa? */
  podeRetomar(id: string): boolean {
    const l = this.db.prepare('SELECT estado FROM morph_execucoes WHERE id = ?').get(id) as { estado: EstadoExecucao } | undefined;
    return Boolean(l && !terminais.includes(l.estado) && l.estado !== 'cancelando' && this.porta?.retomar);
  }

  /** Reencaminha a etapa em andamento ao agente central com outro modelo e esforço. Só a porta decide se aceitou. */
  async retomar(id: string, instrucao: RetomadaComModelo): Promise<void> {
    const l = this.linha(id);
    if (terminais.includes(l.estado) || l.estado === 'cancelando') throw new ExecucaoErro(409, 'A execução já terminou ou está sendo cancelada.');
    const porta = this.exigirPorta();
    if (!porta.retomar) throw new ExecucaoErro(409, 'A Execution port em uso não sabe retomar a etapa com outro modelo.');
    await this.chamar(() => porta.retomar!(this.ref(l), l.item, instrucao));
  }

  async cancel(id: string, motivo: string): Promise<StatusExecucao> {
    const l = this.linha(id);
    if (terminais.includes(l.estado)) throw new ExecucaoErro(409, 'A execução já terminou.');
    if (l.estado === 'cancelando') throw new ExecucaoErro(409, 'O cancelamento já foi pedido.');
    await this.chamar(() => this.exigirPorta().cancel(this.ref(l), l.item, texto(motivo, 500) || 'cancelado no MORPH'));
    this.db.prepare('UPDATE morph_execucoes SET estado = ?, atualizado_em = ? WHERE id = ?').run('cancelando', new Date().toISOString(), id);
    return { ref: this.ref(l), estado: 'cancelando', item: l.item, pergunta: null, detalhe: 'Cancelamento pedido ao agente central; aguardando confirmação do Orca.', workers: [] };
  }
}

/** MORPH_EXECUCAO: "desligado" (padrão), "fake" (testes) ou "orca". Agente central: MORPH_AGENTE_CENTRAL (padrão TARS). */
export function portaDeExecucao(env: NodeJS.ProcessEnv = process.env, db: DatabaseSync | null = null): PortaExecucao | null {
  if (env.MORPH_EXECUCAO === 'fake') return new ExecucaoFalsa();
  if ((env.MORPH_EXECUCAO === 'standalone' || env.MORPH_EXECUCAO === 'roteado') && db) return criarRoteadora(db, env);
  if (env.MORPH_EXECUCAO === 'orca') return new AdaptadorOrca({ agenteCentral: env.MORPH_AGENTE_CENTRAL?.trim() || 'TARS' });
  return null;
}

/**
 * MORPH_EXECUCAO=standalone (só CLI direta) ou roteado (Orca + Standalone, com troca de modo e contingência).
 * Standalone: MORPH_STANDALONE_EXECUTAR=1 liga a execução real; MORPH_STANDALONE_CLI fixa a CLI; MORPH_STANDALONE_DADOS = pasta das saídas;
 * MORPH_ETAPAS_CONTINGENCIA = etapas pré-autorizadas e reversíveis (lista separada por vírgula; vazio = nenhuma).
 */
export function criarRoteadora(db: DatabaseSync, env: NodeJS.ProcessEnv = process.env, extra: { orca?: OpcoesRoteador['orca']; standalone?: AdaptadorStandalone; agora?: () => number } = {}): PortaRoteadora {
  const soStandalone = env.MORPH_EXECUCAO === 'standalone';
  const orca = extra.orca !== undefined ? extra.orca : soStandalone ? null : new AdaptadorOrca({ agenteCentral: env.MORPH_AGENTE_CENTRAL?.trim() || 'TARS' });
  const preferida = CLIS.find(c => c.id === env.MORPH_STANDALONE_CLI)?.id ?? null;
  const standalone = extra.standalone ?? new AdaptadorStandalone({
    dados: env.MORPH_STANDALONE_DADOS || join(env.PAINEL_DADOS || '.', 'morph-standalone'), executar: env.MORPH_STANDALONE_EXECUTAR === '1', env, preferida,
  });
  const modo = new ModoGlobal(db, soStandalone || !orca ? 'standalone' : 'orca');
  return new PortaRoteadora({
    db, modo, orca, standalone, leases: new Leases(db, extra.agora),
    etapasDeContingencia: new Set((env.MORPH_ETAPAS_CONTINGENCIA ?? '').split(',').map(x => x.trim()).filter(Boolean)),
  });
}
