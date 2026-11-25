import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IniciarFoco, SessaoFoco } from '../../shared/contrato.js';
import { transacao } from './banco.js';
import type { Barramento } from './eventos.js';
import type { Cli } from './fontes.js';

type Acao = 'pausar' | 'retomar' | 'concluir' | 'descartar';
const tipos = {
  pausar: 'foco.pausado', retomar: 'foco.retomado',
  concluir: 'foco.concluido', descartar: 'foco.descartado',
} as const;
export class ConflitoFoco extends Error {}

function duracao(sessao: SessaoFoco, agora: number, desde = 0): number {
  const fim = Math.min(agora, sessao.fim ? Date.parse(sessao.fim) : agora);
  const inicio = Math.max(desde, Date.parse(sessao.inicio));
  if (fim <= inicio) return 0;
  const pausas = sessao.pausas.reduce((total, pausa) =>
    total + Math.max(0, Math.min(fim, pausa.fim ? Date.parse(pausa.fim) : fim) -
      Math.max(inicio, Date.parse(pausa.inicio))), 0);
  return Math.floor((fim - inicio - pausas) / 1000);
}

export class Foco {
  private ultimaObservacao = 0;
  private observadaId: string | null = null;

  verificar(reinicio = false) {
    const sessao = this.ativa();
    if (!sessao || sessao.pausas.at(-1)?.fim === null) {
      this.observadaId = null;
      return;
    }
    const agora = this.relogio();
    const retomada = Date.parse(sessao.pausas.at(-1)?.fim ?? sessao.inicio);
    const persistida = this.db.prepare('SELECT em FROM foco_observado WHERE id = ?').get(sessao.id);
    const confirmada = this.observadaId === sessao.id ? this.ultimaObservacao : Number(persistida?.em ?? retomada);
    if (reinicio || agora - confirmada > 15000 || agora < confirmada) {
      this.transicionar(sessao.id, 'pausar', null, Math.max(retomada, confirmada));
      this.observadaId = null;
      return;
    }
    if (sessao.foco_liquido_s >= sessao.duracao_planejada_s) {
      const excesso = sessao.foco_liquido_s - sessao.duracao_planejada_s;
      this.transicionar(sessao.id, 'concluir', null, agora - excesso * 1000);
      this.observadaId = null;
      return;
    }
    this.observadaId = sessao.id;
    this.ultimaObservacao = agora;
    this.db.prepare('INSERT OR REPLACE INTO foco_observado VALUES (?, ?)').run(sessao.id, agora);
  }

  constructor(private db: DatabaseSync, private eventos: Barramento, private relogio = Date.now) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS foco (id TEXT PRIMARY KEY, fim TEXT, payload TEXT NOT NULL);
      CREATE UNIQUE INDEX IF NOT EXISTS foco_ativo ON foco ((1)) WHERE fim IS NULL;
      CREATE TABLE IF NOT EXISTS foco_observado (id TEXT PRIMARY KEY, em INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS foco_linear_pendente (issue TEXT PRIMARY KEY);
    `);
  }

  ativa(): SessaoFoco | null {
    const row = this.db.prepare('SELECT payload FROM foco WHERE fim IS NULL').get();
    if (!row) return null;
    const sessao: SessaoFoco = JSON.parse(String(row.payload));
    return { ...sessao, foco_liquido_s: duracao(sessao, this.relogio()) };
  }

  iniciar(pedido: IniciarFoco, moverIssue?: string): SessaoFoco {
    const sessao: SessaoFoco = {
      id: randomUUID(), tarefa_id: pedido.tarefa_id, tipo: pedido.tipo ?? 'pomodoro',
      duracao_planejada_s: pedido.duracao_planejada_s ?? 1500,
      inicio: new Date(this.relogio()).toISOString(), fim: null,
      pausas: [], foco_liquido_s: 0, resultado: null, nota: null,
    };
    const evento = transacao(this.db, () => {
      if (this.ativa()) throw new ConflitoFoco('Já existe uma sessão ativa.');
      this.db.prepare('INSERT INTO foco VALUES (?, NULL, ?)').run(sessao.id, JSON.stringify(sessao));
      if (moverIssue) this.db.prepare('INSERT OR IGNORE INTO foco_linear_pendente VALUES (?)').run(moverIssue);
      return this.eventos.registrar({
        tipo: 'foco.iniciado', fonte: 'painel', entidade: 'foco', entidade_id: sessao.id, dados: { ...sessao, nome: sessao.tarefa_id, resumo: 'Sessao de foco atualizada' },
      });
    });
    this.eventos.publicar(evento);
    return sessao;
  }

  transicionar(id: string, acao: Acao, nota: string | null = null, agora = this.relogio()): SessaoFoco {
    const em = new Date(agora).toISOString();
    const { sessao, evento } = transacao(this.db, () => {
      const sessao = this.ativa();
      if (!sessao || sessao.id !== id) throw new ConflitoFoco('A sessão ativa mudou.');
      const pausa = sessao.pausas.at(-1);
      const pausada = pausa?.fim === null;
      if (acao === 'pausar') {
        if (pausada) throw new ConflitoFoco('A sessão já está pausada.');
        sessao.pausas.push({ inicio: em, fim: null });
      } else if (acao === 'retomar') {
        if (!pausada) throw new ConflitoFoco('A sessão está em andamento.');
        pausa.fim = em;
      } else {
        if (pausada) pausa.fim = em;
        sessao.fim = em;
        sessao.resultado = acao === 'concluir' ? 'concluida' : 'descartada';
        sessao.nota = nota;
      }
      if (acao === 'retomar' || sessao.fim) {
        this.db.prepare('DELETE FROM foco_observado WHERE id = ?').run(id);
        this.observadaId = null;
      }
      sessao.foco_liquido_s = duracao(sessao, agora);
      this.db.prepare('UPDATE foco SET fim = ?, payload = ? WHERE id = ?')
        .run(sessao.fim, JSON.stringify(sessao), id);
      const evento = this.eventos.registrar({
        tipo: tipos[acao], fonte: 'painel', entidade: 'foco', entidade_id: id, dados: { ...sessao, nome: sessao.tarefa_id, resumo: 'Sessao de foco atualizada' },
      });
      return { sessao, evento };
    });
    this.eventos.publicar(evento);
    return sessao;
  }

  totais() {
    const agora = this.relogio();
    const hoje = new Date(agora);
    hoje.setHours(0, 0, 0, 0);
    const porTarefa = new Map<string, number>();
    let hoje_s = 0;
    for (const row of this.db.prepare('SELECT payload FROM foco').iterate()) {
      const sessao: SessaoFoco = JSON.parse(String(row.payload));
      if (!sessao.fim || sessao.resultado === 'descartada') continue;
      porTarefa.set(sessao.tarefa_id, (porTarefa.get(sessao.tarefa_id) ?? 0) + duracao(sessao, agora));
      hoje_s += duracao(sessao, agora, hoje.getTime());
    }
    return { hoje_s, porTarefa };
  }

  async sincronizarLinear(cli: Cli) {
    let falhou = false;
    for (const row of this.db.prepare('SELECT issue FROM foco_linear_pendente').all()) {
      const issue = String(row.issue);
      try {
        const { issue: atual } = await cli('linear', 'issue', issue);
        if (!atual?.state?.name) throw new Error('Estado indisponivel.');
        if (atual.state.name === 'Todo') await cli('linear', 'status', 'set', issue, '--to', 'In Progress');
        this.db.prepare('DELETE FROM foco_linear_pendente WHERE issue = ?').run(issue);
      } catch {
        falhou = true;
      }
    }
    if (falhou) throw new Error('Alteracoes pendentes no Linear.');
  }
}
