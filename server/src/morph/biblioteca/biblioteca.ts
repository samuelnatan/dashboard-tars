import type { DatabaseSync } from 'node:sqlite';
import {
  estadosBiblioteca, tiposBiblioteca, type ContagemBiblioteca, type EntradaBiblioteca, type EstadoBiblioteca, type FormatoBiblioteca, type TipoBiblioteca,
} from '../../../../shared/morph-biblioteca.js';
import { catalogarPacotesComExclusoes } from './pacotes-motion.js';
import { motivoDeExclusao } from './escopo.js';
import { migrarLegado } from './migrador.js';
import { validarEntrada } from './schema.js';

export class BibliotecaErro extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

export interface FontesBiblioteca {
  /** Raiz do motor importado (`engine/motor-morph`). */
  raizMotor?: string;
  /** Pasta do estúdio no TARS-BRAIN (`03-recursos/FERRAMENTAS/STUDIO`), lida sem alterar. */
  raizLegado?: string;
}

export interface FiltroBiblioteca { tipo?: string; estado?: string; familia?: string; formato?: string; disponibilidade?: string }

/**
 * Catálogo único. As entradas vêm das fontes (pacotes de motion e legado migrado em memória); o que o Dashboard decide
 * depois (estado aplicado por quem verificou) fica em `morph_biblioteca_estado`, sobre a entrada de origem.
 */
export class BibliotecaCriativa {
  private entradas = new Map<string, EntradaBiblioteca>();
  avisos: string[] = [];
  /** O que a exclusão explícita (OmniVoice, vitrine paga) deixou de fora, com o motivo. */
  excluidos: string[] = [];

  constructor(private readonly db: DatabaseSync, private readonly fontes: FontesBiblioteca, private readonly agora: () => string = () => new Date().toISOString()) {
    db.exec('CREATE TABLE IF NOT EXISTS morph_biblioteca_estado (id TEXT PRIMARY KEY, estado TEXT NOT NULL, detalhe TEXT NOT NULL, autor TEXT NOT NULL, atualizado_em TEXT NOT NULL)');
    // Itens promovidos do Studio Lab (OCE-65): a entrada inteira, congelada na promoção; entram no catálogo junto com as fontes.
    db.exec('CREATE TABLE IF NOT EXISTS morph_biblioteca_promovidos (id TEXT PRIMARY KEY, entrada TEXT NOT NULL, promovido_por TEXT NOT NULL, promovido_em TEXT NOT NULL)');
    this.carregar();
  }

  /** Relê as fontes. Estados aplicados continuam valendo por id. */
  carregar(): void {
    const lista: EntradaBiblioteca[] = [];
    this.avisos = [];
    this.excluidos = [];
    if (this.fontes.raizMotor) { const c = catalogarPacotesComExclusoes(this.fontes.raizMotor); lista.push(...c.entradas); this.excluidos.push(...c.excluidos.map(x => `${x.pasta}: ${x.motivo}`)); }
    if (this.fontes.raizLegado) { const m = migrarLegado(this.fontes.raizLegado); lista.push(...m.entradas); this.avisos.push(...m.avisos); this.excluidos.push(...m.excluidos.map(x => `${x.arquivo} linha ${x.ordem + 1}: ${x.motivo}`)); }
    for (const r of this.db.prepare('SELECT entrada FROM morph_biblioteca_promovidos ORDER BY promovido_em, id').all() as { entrada: string }[]) lista.push(JSON.parse(r.entrada) as EntradaBiblioteca);
    const novo = new Map<string, EntradaBiblioteca>();
    for (const e of lista) {
      const erros = validarEntrada(e);
      if (erros.length) throw new BibliotecaErro(500, `Entrada ${e.id} inválida: ${erros.join('; ')}`);
      if (novo.has(e.id)) throw new BibliotecaErro(500, `Id repetido no catálogo: ${e.id}`);
      const colide = e.aliases.find(a => novo.has(a));
      if (colide) throw new BibliotecaErro(500, `Alias ${colide} colide com outro id do catálogo`);
      novo.set(e.id, e);
    }
    this.entradas = novo;
  }

  private aplicado(e: EntradaBiblioteca): EntradaBiblioteca {
    const r = this.db.prepare('SELECT estado, detalhe FROM morph_biblioteca_estado WHERE id = ?').get(e.id) as { estado: EstadoBiblioteca; detalhe: string } | undefined;
    // Indisponível nunca sobe para funcional, nem por registro antigo.
    if (!r || (e.disponibilidade === 'indisponivel' && r.estado === 'funcional')) return e;
    return { ...e, estado: r.estado, motivoEstado: r.detalhe };
  }

  listar(f: FiltroBiblioteca = {}): EntradaBiblioteca[] {
    return [...this.entradas.values()].map(e => this.aplicado(e)).filter(e =>
      (!f.tipo || e.tipo === f.tipo) && (!f.estado || e.estado === f.estado) && (!f.familia || e.familia === f.familia) &&
      (!f.disponibilidade || e.disponibilidade === f.disponibilidade) &&
      (!f.formato || e.compatibilidade[f.formato as FormatoBiblioteca] === 'sim'));
  }

  /** Resolve o id atual ou um alias (id antigo) para a entrada. */
  private achar(id: string): EntradaBiblioteca | undefined {
    return this.entradas.get(id) ?? [...this.entradas.values()].find(e => e.aliases.includes(id));
  }

  obter(id: string): EntradaBiblioteca {
    const e = this.achar(id);
    if (!e) throw new BibliotecaErro(404, 'Item não encontrado na Creative Library.');
    return this.aplicado(e);
  }

  /** Aplica o estado verificado por alguém. Item indisponível (versão paga/travado) não pode virar funcional. */
  aplicarEstado(id: string, estado: unknown, detalhe: unknown, autor: unknown): EntradaBiblioteca {
    id = this.obter(id).id;
    const e = this.obter(id);
    if (!estadosBiblioteca.includes(estado as never)) throw new BibliotecaErro(400, `Estado deve ser um de: ${estadosBiblioteca.join(', ')}.`);
    if (estado === 'funcional' && e.formato === 'pacote-motion') throw new BibliotecaErro(409, 'Pacotes de motion só ficam funcionais após as duas amostras reais e o QA visual correspondente.');
    if (typeof detalhe !== 'string' || !detalhe.trim() || detalhe.length > 1000) throw new BibliotecaErro(400, 'Informe o motivo do estado (até 1000 caracteres).');
    if (typeof autor !== 'string' || !autor.trim() || autor.length > 120) throw new BibliotecaErro(400, 'Informe quem aplicou o estado.');
    if (e.disponibilidade === 'indisponivel' && estado === 'funcional') throw new BibliotecaErro(409, 'Item indisponível (travado ou da versão paga) não pode ser funcional; o MORPH não destrava.');
    this.db.prepare('INSERT INTO morph_biblioteca_estado (id, estado, detalhe, autor, atualizado_em) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET estado = excluded.estado, detalhe = excluded.detalhe, autor = excluded.autor, atualizado_em = excluded.atualizado_em')
      .run(id, estado as string, detalhe.trim(), autor.trim(), this.agora());
    return this.obter(id);
  }

  /**
   * Promove ao catálogo oficial uma entrada vinda do Studio Lab. Síncrono de ponta a ponta: o chamador pode agrupar esta escrita
   * com a sua numa transação. A entrada nunca nasce funcional e nunca declara render (`evidencia: nenhuma`); id repetido não sobrescreve.
   */
  promoverDoLab(entrada: EntradaBiblioteca, por: string): EntradaBiblioteca {
    const erros = validarEntrada(entrada);
    if (erros.length) throw new BibliotecaErro(400, `Entrada inválida: ${erros.join('; ')}`);
    const excluido = motivoDeExclusao(entrada.id, entrada.nome, JSON.stringify(entrada.parametros));
    if (excluido) throw new BibliotecaErro(422, `Item excluído do catálogo: ${excluido}.`);
    if (entrada.proveniencia.fonte !== 'studio-lab' || entrada.estado === 'funcional' || entrada.evidencia !== 'nenhuma') throw new BibliotecaErro(400, 'Item promovido do Lab entra como importado, sem evidência de render.');
    if (this.achar(entrada.id) || entrada.aliases.some(a => this.achar(a))) throw new BibliotecaErro(409, 'Já existe um item com este id na Creative Library.');
    this.db.prepare('INSERT INTO morph_biblioteca_promovidos (id, entrada, promovido_por, promovido_em) VALUES (?, ?, ?, ?)').run(entrada.id, JSON.stringify(entrada), por, this.agora());
    this.entradas.set(entrada.id, entrada);
    return this.obter(entrada.id);
  }

  contagem(): ContagemBiblioteca {
    const todas = this.listar();
    const porEstado = Object.fromEntries(estadosBiblioteca.map(s => [s, 0])) as Record<EstadoBiblioteca, number>;
    const porTipo = Object.fromEntries(tiposBiblioteca.map(t => [t, 0])) as Record<TipoBiblioteca, number>;
    for (const e of todas) { porEstado[e.estado]++; porTipo[e.tipo]++; }
    return { total: todas.length, porEstado, porTipo, indisponiveis: todas.filter(e => e.disponibilidade === 'indisponivel').length };
  }
}
