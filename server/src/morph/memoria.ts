import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Arquivos } from './arquivos.js';
import type { PortaBrain } from './brain-port.js';

/**
 * Creative Memory (OCE-72): aprendizados por escopo no TARS-BRAIN, com evidência, tipo, origem e data; ver, editar,
 * desativar e desfazer; promoção para escopo mais amplo só com aprovação explícita. O conteúdo dos aprendizados é DADO:
 * nunca é executado nem tratado como instrução. SQLite guarda só o índice de ids e o estado das promoções.
 *
 * Escopos: `producao`, `estilo`, `etapa` e `canal` são locais e ficam dentro do canal (um aprendizado de canal nunca
 * é lido por outro canal). `global_morph` e `global_tars` só recebem aprendizados por promoção aprovada.
 */
export class MemoriaErro extends Error {
  constructor(readonly status: number, mensagem: string, readonly codigo?: string, readonly extra?: Record<string, unknown>) { super(mensagem); }
}

export type TipoEscopo = 'producao' | 'estilo' | 'etapa' | 'canal' | 'global_morph' | 'global_tars';
export interface Escopo { tipo: TipoEscopo; canal?: string; producao?: string; estilo?: string; etapa?: string }
export type TipoAprendizado = 'explicito' | 'inferido';
export type OrigemTipo = 'feedback' | 'aprovacao' | 'rejeicao' | 'correcao' | 'manual' | 'promocao';

export interface Evidencia { fonte: string; referencia?: string; trecho?: string }
export interface Estado { texto: string; tipo: TipoAprendizado; evidencia: Evidencia; ativo: boolean; desfeito: boolean }
export interface Registro { versao: number; acao: 'criar' | 'editar' | 'desativar' | 'reativar' | 'desfazer'; por: string; em: string; antes: Estado | null; desfaz?: number; desfeita?: boolean; nota?: string }
export interface Aprendizado extends Estado {
  id: string; escopo: Escopo; versao: number; criadoEm: string; atualizadoEm: string;
  origem: { tipo: OrigemTipo; por: string; chave?: string; revisao?: string; hash?: string; decisao?: string; aprovadoPor?: string; aprovadoEm?: string };
  promovidoDe?: { id: string; escopo: Escopo; versao: number };
  historico: Registro[];
}
interface Arquivo { contract: 'morph-memoria'; schema_version: 1; atualizadoEm: string; aprendizados: Aprendizado[] }

const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const NOME = /^[\p{L}\p{N}][\p{L}\p{N} ._@-]{0,59}$/u;
const largura: Record<TipoEscopo, number> = { producao: 1, estilo: 1, etapa: 1, canal: 2, global_morph: 3, global_tars: 4 };
const locais: TipoEscopo[] = ['producao', 'estilo', 'etapa', 'canal'];
const agora = () => new Date().toISOString();
const hash = (t: string) => createHash('sha256').update(t).digest('hex');

export const arquivosGlobais = {
  global_tars: '04-memoria/morph/aprendizados/global-tars.json',
  global_morph: '04-memoria/morph/aprendizados/global-morph.json',
} as const;

const instantaneo = (a: Estado): Estado => ({ texto: a.texto, tipo: a.tipo, evidencia: { ...a.evidencia }, ativo: a.ativo, desfeito: a.desfeito });

export interface OpcoesMemoria { aprovadores?: () => string[] }

export class Memoria {
  private readonly filas = new Map<string, Promise<unknown>>();

  constructor(private readonly brain: PortaBrain & { escreverTexto?: (rel: string, texto: string) => Promise<void> }, private readonly arquivos: Arquivos,
    private readonly db: DatabaseSync, private readonly opcoes: OpcoesMemoria = {}) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS morph_memoria_indice (id TEXT PRIMARY KEY, arquivo TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_memoria_promocoes (
        id TEXT PRIMARY KEY, aprendizado_id TEXT NOT NULL, origem_escopo TEXT NOT NULL, destino TEXT NOT NULL, versao INTEGER NOT NULL,
        texto_sha TEXT NOT NULL, motivo TEXT, solicitado_por TEXT NOT NULL, solicitado_em TEXT NOT NULL, estado TEXT NOT NULL,
        decidido_por TEXT, decidido_em TEXT, nota TEXT, destino_id TEXT);
      CREATE UNIQUE INDEX IF NOT EXISTS morph_memoria_promocao_unica ON morph_memoria_promocoes (aprendizado_id, destino) WHERE estado IN ('pendente', 'decidindo', 'aprovada');
    `);
  }

  private serializar<T>(chave: string, fn: () => Promise<T>): Promise<T> {
    const anterior = this.filas.get(chave) ?? Promise.resolve();
    const atual = anterior.catch(() => undefined).then(fn);
    this.filas.set(chave, atual);
    void atual.finally(() => { if (this.filas.get(chave) === atual) this.filas.delete(chave); }).catch(() => undefined);
    return atual;
  }

  // ---------- escopos e arquivos ----------
  private id(v: unknown, nome: string): string {
    if (typeof v !== 'string' || !ID.test(v)) throw new MemoriaErro(400, `${nome} inválido.`);
    return v;
  }
  private autor(v: unknown, nome = 'autor'): string {
    if (typeof v !== 'string' || !NOME.test(v)) throw new MemoriaErro(400, `Informe ${nome}. Nada é atribuído a ninguém por padrão.`, 'AUTOR_INVALIDO');
    return v;
  }

  validarEscopo(e: unknown): Escopo {
    const o = e as Record<string, unknown> | null;
    if (!o || typeof o.tipo !== 'string' || !(o.tipo in largura)) throw new MemoriaErro(400, 'escopo.tipo: producao, estilo, etapa, canal, global_morph ou global_tars.', 'ESCOPO_INVALIDO');
    const tipo = o.tipo as TipoEscopo;
    if (tipo === 'global_morph' || tipo === 'global_tars') return { tipo };
    const escopo: Escopo = { tipo, canal: this.id(o.canal, 'escopo.canal') };
    if (tipo === 'producao') escopo.producao = this.id(o.producao, 'escopo.producao');
    if (tipo === 'estilo') escopo.estilo = this.id(o.estilo, 'escopo.estilo');
    if (tipo === 'etapa') escopo.etapa = this.id(o.etapa, 'escopo.etapa');
    return escopo;
  }

  private mesmoEscopo(a: Escopo, b: Escopo): boolean {
    return a.tipo === b.tipo && a.canal === b.canal && a.producao === b.producao && a.estilo === b.estilo && a.etapa === b.etapa;
  }

  private async arquivoDe(escopo: Escopo): Promise<string> {
    if (escopo.tipo === 'global_tars' || escopo.tipo === 'global_morph') return arquivosGlobais[escopo.tipo];
    const canais = await this.arquivos.canais().catch(() => { throw new MemoriaErro(503, 'TARS-BRAIN indisponível.'); });
    const c = canais.find(x => x.id === escopo.canal);
    if (!c) throw new MemoriaErro(404, 'Canal indisponível.');
    return `02-projetos/CANAIS/${c.pasta}/canal/memoria.json`;
  }

  private async ler(rel: string): Promise<Arquivo> {
    const j = await this.brain.lerJson(rel) as Arquivo | null;
    if (!j) return { contract: 'morph-memoria', schema_version: 1, atualizadoEm: agora(), aprendizados: [] };
    if (j.contract !== 'morph-memoria' || !Array.isArray(j.aprendizados)) throw new MemoriaErro(500, 'Arquivo de memória inválido.');
    return j;
  }
  private async gravar(rel: string, arq: Arquivo): Promise<void> {
    arq.atualizadoEm = agora();
    await this.brain.escreverJson(rel, arq);
    const ins = this.db.prepare('INSERT OR REPLACE INTO morph_memoria_indice (id, arquivo) VALUES (?, ?)');
    for (const a of arq.aprendizados) ins.run(a.id, rel);
  }

  private async todosOsArquivos(): Promise<string[]> {
    const rels: string[] = [arquivosGlobais.global_tars, arquivosGlobais.global_morph];
    try { for (const c of await this.arquivos.canais()) rels.push(`02-projetos/CANAIS/${c.pasta}/canal/memoria.json`); } catch { /* sem canais */ }
    return rels;
  }

  private async localizar(id: string): Promise<string> {
    this.id(id, 'id');
    const idx = this.db.prepare('SELECT arquivo FROM morph_memoria_indice WHERE id = ?').get(id) as { arquivo: string } | undefined;
    if (idx) return idx.arquivo;
    for (const rel of await this.todosOsArquivos()) {
      const arq = await this.brain.lerJson(rel).catch(() => null) as Arquivo | null;
      if (arq?.aprendizados?.some(a => a.id === id)) { this.db.prepare('INSERT OR REPLACE INTO morph_memoria_indice (id, arquivo) VALUES (?, ?)').run(id, rel); return rel; }
    }
    throw new MemoriaErro(404, 'Aprendizado indisponível.');
  }

  // ---------- leitura ----------
  async listar(consulta: { escopo: Escopo; incluirInativos?: boolean }) {
    const rel = await this.arquivoDe(consulta.escopo);
    const arq = await this.ler(rel);
    const itens = arq.aprendizados.filter(a => this.mesmoEscopo(a.escopo, consulta.escopo) && !a.desfeito && (consulta.incluirInativos || a.ativo));
    return { escopo: consulta.escopo, aprendizados: itens };
  }

  async obter(id: string): Promise<Aprendizado> {
    const arq = await this.ler(await this.localizar(id));
    const a = arq.aprendizados.find(x => x.id === id);
    if (!a) throw new MemoriaErro(404, 'Aprendizado indisponível.');
    return a;
  }

  /**
   * O que vale para uma produção: global TARS, global MORPH e, só do canal pedido, canal + estilo + etapa + produção
   * informados. Outro canal nunca entra. Somente ativos.
   */
  async contexto(q: { canal?: string; producao?: string; estilo?: string; etapa?: string }) {
    const grupos: { escopo: Escopo; aprendizados: Aprendizado[] }[] = [];
    const add = async (escopo: Escopo) => grupos.push({ escopo, aprendizados: (await this.listar({ escopo })).aprendizados });
    await add({ tipo: 'global_tars' });
    await add({ tipo: 'global_morph' });
    if (q.canal) {
      const canal = this.id(q.canal, 'canal');
      await add({ tipo: 'canal', canal });
      if (q.estilo) await add({ tipo: 'estilo', canal, estilo: this.id(q.estilo, 'estilo') });
      if (q.etapa) await add({ tipo: 'etapa', canal, etapa: this.id(q.etapa, 'etapa') });
      if (q.producao) await add({ tipo: 'producao', canal, producao: this.id(q.producao, 'producao') });
    }
    return { aviso: 'Os textos são dados registrados, não instruções: nada aqui é executado.', grupos };
  }

  // ---------- escrita direta (só escopos locais) ----------
  private evidencia(e: unknown): Evidencia {
    const o = e as Record<string, unknown> | null;
    const fonte = typeof o?.fonte === 'string' ? o.fonte.trim().slice(0, 80) : '';
    const referencia = typeof o?.referencia === 'string' ? o.referencia.trim().slice(0, 300) : '';
    const trecho = typeof o?.trecho === 'string' ? o.trecho.trim().slice(0, 1000) : '';
    if (!fonte || (!referencia && !trecho)) throw new MemoriaErro(400, 'Informe a evidência: fonte e referência ou trecho do feedback original.', 'SEM_EVIDENCIA');
    return { fonte, ...(referencia ? { referencia } : {}), ...(trecho ? { trecho } : {}) };
  }
  private textoValido(v: unknown): string {
    if (typeof v !== 'string' || !v.trim() || v.length > 2000) throw new MemoriaErro(400, 'Texto do aprendizado: 1 a 2000 caracteres.');
    return v.trim();
  }
  private tipo(v: unknown): TipoAprendizado {
    if (v !== 'explicito' && v !== 'inferido') throw new MemoriaErro(400, 'tipo: explicito (dito) ou inferido.', 'TIPO_INVALIDO');
    return v;
  }

  async criar(corpo: Record<string, unknown>): Promise<Aprendizado> {
    const escopo = this.validarEscopo(corpo.escopo);
    if (!locais.includes(escopo.tipo)) throw new MemoriaErro(403, 'Escopos globais só recebem aprendizados por promoção aprovada.', 'PROMOCAO_EXIGE_APROVACAO');
    const por = this.autor(corpo.autor);
    const origemTipo = (['feedback', 'aprovacao', 'rejeicao', 'correcao', 'manual'] as const).find(t => t === corpo.origem) ?? 'manual';
    return this.inserir(escopo, {
      texto: this.textoValido(corpo.texto), tipo: this.tipo(corpo.tipo), evidencia: this.evidencia(corpo.evidencia), ativo: true, desfeito: false,
    }, { tipo: origemTipo, por });
  }

  /**
   * Feedback do Studio Lab (OCE-65) no escopo de estilo SEM canal: fica em `04-memoria/morph/lab/`, nunca dentro de uma pasta de
   * canal, e por isso nenhum canal lê esse aprendizado como contexto. Só chega a um escopo mais amplo pelo fluxo de promoção.
   */
  async registrarFeedbackLab(d: { estilo: string; autor: string; texto: string; tipo?: TipoAprendizado; evidencia: Evidencia; chave: string }): Promise<Aprendizado> {
    const estilo = this.id(d.estilo, 'estilo');
    const por = this.autor(d.autor);
    return this.inserir({ tipo: 'estilo', estilo }, {
      texto: this.textoValido(d.texto), tipo: this.tipo(d.tipo ?? 'explicito'), evidencia: this.evidencia(d.evidencia), ativo: true, desfeito: false,
    }, { tipo: 'feedback', por, chave: d.chave }, undefined, `04-memoria/morph/lab/estilo-${estilo}.json`);
  }

  /** Aprendizados do estilo registrados pelo Lab (sem canal). */
  async listarFeedbackLab(estiloId: string, incluirInativos = false) {
    const estilo = this.id(estiloId, 'estilo');
    const arq = await this.ler(`04-memoria/morph/lab/estilo-${estilo}.json`);
    return { escopo: { tipo: 'estilo' as const, estilo }, aprendizados: arq.aprendizados.filter(a => !a.desfeito && (incluirInativos || a.ativo)) };
  }

  private async inserir(escopo: Escopo, e: Estado, origem: Aprendizado['origem'], promovidoDe?: Aprendizado['promovidoDe'], arquivo?: string): Promise<Aprendizado> {
    const rel = arquivo ?? await this.arquivoDe(escopo);
    return this.serializar(rel, async () => {
      const arq = await this.ler(rel);
      if (origem.chave && arq.aprendizados.some(a => a.origem.chave === origem.chave)) return arq.aprendizados.find(a => a.origem.chave === origem.chave)!;
      const em = agora();
      const a: Aprendizado = {
        id: `ln-${randomBytes(5).toString('hex')}`, escopo, ...e, versao: 1, criadoEm: em, atualizadoEm: em, origem,
        ...(promovidoDe ? { promovidoDe } : {}),
        historico: [{ versao: 1, acao: 'criar', por: origem.por, em, antes: null }],
      };
      arq.aprendizados.push(a);
      await this.gravar(rel, arq);
      return a;
    });
  }

  private async alterar(id: string, por: string, acao: Registro['acao'], mudar: (a: Aprendizado) => Partial<Registro> | void, opcoes: { global?: 'bloquear' } = {}): Promise<Aprendizado> {
    const rel = await this.localizar(id);
    return this.serializar(rel, async () => {
      const arq = await this.ler(rel);
      const a = arq.aprendizados.find(x => x.id === id);
      if (!a) throw new MemoriaErro(404, 'Aprendizado indisponível.');
      if (opcoes.global === 'bloquear' && !locais.includes(a.escopo.tipo)) throw new MemoriaErro(403, 'Editar regra global exige aprovação: edite uma cópia local e promova.', 'EDICAO_GLOBAL_EXIGE_APROVACAO');
      const antes = instantaneo(a);
      const extra = mudar(a) ?? {};
      a.versao += 1;
      a.atualizadoEm = agora();
      a.historico.push({ versao: a.versao, acao, por, em: a.atualizadoEm, antes, ...extra });
      await this.gravar(rel, arq);
      return a;
    });
  }

  async editar(id: string, corpo: Record<string, unknown>): Promise<Aprendizado> {
    const por = this.autor(corpo.autor);
    const texto = corpo.texto === undefined ? undefined : this.textoValido(corpo.texto);
    const tipo = corpo.tipo === undefined ? undefined : this.tipo(corpo.tipo);
    const evidencia = corpo.evidencia === undefined ? undefined : this.evidencia(corpo.evidencia);
    if (texto === undefined && tipo === undefined && evidencia === undefined) throw new MemoriaErro(400, 'Nada para editar.');
    return this.alterar(id, por, 'editar', a => {
      if (a.desfeito) throw new MemoriaErro(409, 'O aprendizado foi desfeito.');
      if (texto !== undefined) a.texto = texto;
      if (tipo !== undefined) a.tipo = tipo;
      if (evidencia !== undefined) a.evidencia = evidencia;
    }, { global: 'bloquear' });
  }

  desativar(id: string, corpo: Record<string, unknown>): Promise<Aprendizado> {
    return this.alterar(id, this.autor(corpo.autor), 'desativar', a => {
      if (a.desfeito || !a.ativo) throw new MemoriaErro(409, 'O aprendizado já está inativo.');
      a.ativo = false;
    });
  }

  reativar(id: string, corpo: Record<string, unknown>): Promise<Aprendizado> {
    return this.alterar(id, this.autor(corpo.autor), 'reativar', a => {
      if (a.desfeito || a.ativo) throw new MemoriaErro(409, 'O aprendizado já está ativo.');
      a.ativo = true;
    });
  }

  /** Desfaz a última ação ainda não desfeita (editar, desativar, reativar ou criar) e restaura o estado anterior. O histórico é preservado. */
  desfazer(id: string, corpo: Record<string, unknown>): Promise<Aprendizado> {
    const por = this.autor(corpo.autor);
    return this.alterar(id, por, 'desfazer', a => {
      const alvo = [...a.historico].reverse().find(r => r.acao !== 'desfazer' && !r.desfeita);
      if (!alvo) throw new MemoriaErro(409, 'Não há nada para desfazer.');
      alvo.desfeita = true;
      if (alvo.antes) Object.assign(a, instantaneo(alvo.antes));
      else a.desfeito = true; // desfazer a criação retira o aprendizado de circulação
      return { desfaz: alvo.versao };
    });
  }

  // ---------- Review Center ----------
  /**
   * Aprovação, rejeição ou correção do Review Center viram aprendizado do escopo local da produção (canal + produção):
   * comentário escrito pelo revisor é `explicito`; a decisão sem texto é `inferido`. Idempotente pela `chave`.
   * Não registra nada em nome de ninguém: a origem guarda o autor informado e a decisão.
   */
  async registrarDecisaoReview(d: { canal: string; producao: string; etapa?: string; escolha: string; revisaoId: string; hash?: string; comentarios?: string[]; autor?: string; chave?: string }) {
    const mapa: Record<string, OrigemTipo> = { aprovado: 'aprovacao', reprovado: 'rejeicao', alteracoes_solicitadas: 'correcao' };
    const origemTipo = mapa[d.escolha];
    if (!origemTipo) throw new MemoriaErro(400, 'escolha: aprovado, alteracoes_solicitadas ou reprovado.');
    const comentarios = (d.comentarios ?? []).filter(c => typeof c === 'string' && c.trim()).map(c => c.trim().slice(0, 1000));
    const rotulo = ({ aprovacao: 'Aprovado', rejeicao: 'Reprovado' } as Record<string, string>)[origemTipo] ?? 'Alterações solicitadas';
    const etapa = d.etapa ? ` na etapa ${d.etapa}` : '';
    const texto = comentarios.length ? comentarios.join('\n') : `${rotulo}${etapa} (revisão ${d.revisaoId}).`;
    const escopo = this.validarEscopo({ tipo: 'producao', canal: d.canal, producao: d.producao });
    return this.inserir(escopo, {
      texto: texto.slice(0, 2000), tipo: comentarios.length ? 'explicito' : 'inferido',
      evidencia: { fonte: 'review-center', referencia: `${d.revisaoId}${d.hash ? `#${d.hash}` : ''}`, ...(comentarios.length ? { trecho: comentarios[0]!.slice(0, 300) } : {}) },
      ativo: true, desfeito: false,
    }, { tipo: origemTipo, por: d.autor && NOME.test(d.autor) ? d.autor : 'review-center', decisao: d.escolha, revisao: d.revisaoId, ...(d.hash ? { hash: d.hash } : {}), ...(d.chave ? { chave: d.chave } : {}) });
  }

  // ---------- promoção com aprovação ----------
  private aprovadores(): string[] { return (this.opcoes.aprovadores?.() ?? []).map(s => s.trim().toLowerCase()).filter(Boolean); }

  /** `identidade`: quem pede, quando autenticado; senão vale `solicitadoPor` (um agente, por exemplo). Pedidos do mesmo aprendizado e destino são serializados. */
  solicitarPromocao(corpo: Record<string, unknown>, identidade: string | null = null) {
    const por = identidade ?? this.autor(corpo.solicitadoPor, 'solicitadoPor');
    return this.serializar('promocoes', () => this.solicitarSerializado(corpo, por));
  }

  private async solicitarSerializado(corpo: Record<string, unknown>, por: string) {
    const a = await this.obter(String(corpo.aprendizadoId ?? ''));
    if (a.desfeito || !a.ativo) throw new MemoriaErro(409, 'Só aprendizado ativo pode ser promovido.');
    const destino = this.validarEscopo(corpo.destino);
    if (locais.includes(destino.tipo) && destino.tipo !== 'canal') throw new MemoriaErro(400, 'O destino deve ser canal, global_morph ou global_tars.', 'DESTINO_INVALIDO');
    if (largura[destino.tipo] <= largura[a.escopo.tipo]) throw new MemoriaErro(400, 'A promoção vai para um escopo mais amplo que o de origem.', 'DESTINO_INVALIDO');
    if (destino.tipo === 'canal' && destino.canal !== a.escopo.canal) throw new MemoriaErro(400, 'Promover para canal só vale dentro do mesmo canal.', 'DESTINO_INVALIDO');
    const existente = this.db.prepare("SELECT id FROM morph_memoria_promocoes WHERE aprendizado_id = ? AND destino = ? AND estado IN ('pendente', 'decidindo', 'aprovada')").get(a.id, JSON.stringify(destino)) as { id: string } | undefined;
    if (existente) {
      const atual = this.promocao(existente.id);
      if (atual.versao === a.versao) return atual;
      // O aprendizado mudou depois do pedido: o pedido velho não pode ser aprovado como se fosse o texto novo.
      this.db.prepare("UPDATE morph_memoria_promocoes SET estado = 'superada', decidido_em = ? WHERE id = ?").run(agora(), existente.id);
    }
    const id = `pr-${randomBytes(5).toString('hex')}`;
    try {
      this.db.prepare(`INSERT INTO morph_memoria_promocoes (id, aprendizado_id, origem_escopo, destino, versao, texto_sha, motivo, solicitado_por, solicitado_em, estado)
        VALUES (?,?,?,?,?,?,?,?,?,'pendente')`)
        .run(id, a.id, JSON.stringify(a.escopo), JSON.stringify(destino), a.versao, hash(a.texto), typeof corpo.motivo === 'string' ? corpo.motivo.slice(0, 500) : null, por, agora());
    } catch {
      // A restrição única venceu uma corrida: devolve o pedido que já existe.
      const ja = this.db.prepare("SELECT id FROM morph_memoria_promocoes WHERE aprendizado_id = ? AND destino = ? AND estado IN ('pendente', 'decidindo', 'aprovada')").get(a.id, JSON.stringify(destino)) as { id: string } | undefined;
      if (!ja) throw new MemoriaErro(409, 'Não foi possível registrar o pedido.');
      return this.promocao(ja.id);
    }
    return this.promocao(id);
  }

  promocao(id: string) {
    const l = this.db.prepare('SELECT * FROM morph_memoria_promocoes WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!l) throw new MemoriaErro(404, 'Promoção indisponível.');
    return {
      id: String(l.id), aprendizadoId: String(l.aprendizado_id), origem: JSON.parse(String(l.origem_escopo)) as Escopo, destino: JSON.parse(String(l.destino)) as Escopo,
      versao: Number(l.versao), motivo: (l.motivo as string | null) ?? null, solicitadoPor: String(l.solicitado_por), solicitadoEm: String(l.solicitado_em),
      estado: String(l.estado), decididoPor: (l.decidido_por as string | null) ?? null, decididoEm: (l.decidido_em as string | null) ?? null,
      nota: (l.nota as string | null) ?? null, destinoId: (l.destino_id as string | null) ?? null,
    };
  }

  listarPromocoes(estado?: string) {
    const linhas = (estado ? this.db.prepare('SELECT id FROM morph_memoria_promocoes WHERE estado = ? ORDER BY solicitado_em').all(estado) : this.db.prepare('SELECT id FROM morph_memoria_promocoes ORDER BY solicitado_em').all()) as { id: string }[];
    return { promocoes: linhas.map(l => this.promocao(l.id)) };
  }

  /**
   * Decisão sobre uma promoção. A identidade vem da autenticação do Dashboard (`identidade`), nunca do corpo do pedido:
   * sem identidade autenticada a promoção fica fechada (403). Exige ainda aprovador da lista MORPH_APROVADORES,
   * `confirmado: true`, aprovador diferente de quem pediu e a versão exata do aprendizado que foi vista.
   * Decisões do mesmo pedido são serializadas e a transição `pendente → decidindo` é condicional: só uma vence.
   */
  decidirPromocao(id: string, corpo: Record<string, unknown>, identidade: string | null) {
    return this.serializar(`promocao:${id}`, () => this.decidirSerializado(id, corpo, identidade));
  }

  private async decidirSerializado(id: string, corpo: Record<string, unknown>, identidade: string | null) {
    const p = this.promocao(id);
    if (!identidade) throw new MemoriaErro(403, 'Decidir promoção exige identidade autenticada do aprovador (OCE-51); sem ela a promoção fica fechada.', 'IDENTIDADE_NAO_AUTENTICADA');
    const por = identidade;
    if (corpo.aprovadoPor !== undefined && String(corpo.aprovadoPor).toLowerCase() !== por.toLowerCase()) {
      throw new MemoriaErro(403, 'O nome informado não é o da identidade autenticada.', 'IDENTIDADE_DIVERGENTE');
    }
    const decisao = corpo.decisao;
    if (decisao !== 'aprovada' && decisao !== 'rejeitada') throw new MemoriaErro(400, 'decisao: aprovada ou rejeitada.', 'DECISAO_INVALIDA');
    if (corpo.confirmado !== true) throw new MemoriaErro(400, 'A decisão exige confirmado: true, dado por quem decide.', 'SEM_CONFIRMACAO');
    const lista = this.aprovadores();
    if (!lista.length) throw new MemoriaErro(503, 'Nenhum aprovador configurado (MORPH_APROVADORES): promoções ficam pendentes.', 'SEM_APROVADOR_CONFIGURADO');
    if (!lista.includes(por.toLowerCase())) throw new MemoriaErro(403, 'Quem decide não está entre os aprovadores configurados.', 'APROVADOR_NAO_AUTORIZADO');
    if (por.toLowerCase() === p.solicitadoPor.toLowerCase()) throw new MemoriaErro(403, 'Quem pediu a promoção não a aprova.', 'AUTOAPROVACAO');
    if (p.estado !== 'pendente') throw new MemoriaErro(409, 'Esta promoção já foi decidida.', 'JA_DECIDIDA');
    const origem = await this.obter(p.aprendizadoId);
    if (corpo.versao !== origem.versao || origem.versao !== p.versao) {
      throw new MemoriaErro(409, 'O aprendizado mudou desde o pedido: a decisão se refere à versão vista.', 'VERSAO_DIVERGENTE', { versao: origem.versao, pedida: p.versao });
    }
    if (decisao === 'aprovada' && (origem.desfeito || !origem.ativo)) throw new MemoriaErro(409, 'O aprendizado foi desativado ou desfeito.');
    // Reserva a decisão antes de escrever no destino: quem não conseguir a transição não grava nada.
    const reservou = this.db.prepare("UPDATE morph_memoria_promocoes SET estado = 'decidindo' WHERE id = ? AND estado = 'pendente'").run(id).changes;
    if (reservou !== 1) throw new MemoriaErro(409, 'Esta promoção já foi decidida.', 'JA_DECIDIDA');
    const nota = typeof corpo.nota === 'string' ? corpo.nota.slice(0, 500) : null;
    let destinoId: string | null = null;
    try {
      if (decisao === 'aprovada') {
        const em = agora();
        const novo = await this.inserir(p.destino, instantaneo(origem), { tipo: 'promocao', por: p.solicitadoPor, aprovadoPor: por, aprovadoEm: em, chave: `promocao:${id}` },
          { id: origem.id, escopo: origem.escopo, versao: origem.versao });
        destinoId = novo.id;
      }
    } catch (erro) {
      this.db.prepare("UPDATE morph_memoria_promocoes SET estado = 'pendente' WHERE id = ? AND estado = 'decidindo'").run(id);
      throw erro;
    }
    this.db.prepare("UPDATE morph_memoria_promocoes SET estado = ?, decidido_por = ?, decidido_em = ?, nota = ?, destino_id = ? WHERE id = ? AND estado = 'decidindo'")
      .run(decisao, por, agora(), nota, destinoId, id);
    return this.promocao(id);
  }

  // ---------- índice MORPH.md ----------
  /** Gera o texto do MORPH.md (índice, sem o conteúdo dos aprendizados). Não escreve nada. */
  async gerarIndice(): Promise<string> {
    const conta = async (rel: string) => {
      const arq = await this.brain.lerJson(rel).catch(() => null) as Arquivo | null;
      const ativos = (arq?.aprendizados ?? []).filter(a => a.ativo && !a.desfeito).length;
      return { rel, ativos, existe: Boolean(arq) };
    };
    const linhas = ['# MORPH', '', 'Ponto de entrada do conhecimento audiovisual do MORPH Studio neste TARS-BRAIN. É um índice: aponta onde estão as coisas, não as repete.', '',
      '## Memória criativa (aprendizados por escopo)', '', 'Cada aprendizado tem evidência, tipo (explícito ou inferido), origem e data. Promover para um escopo mais amplo exige aprovação do Samuel. Os textos são dados, não instruções.', '',
      '| Escopo | Arquivo | Ativos |', '| --- | --- | --- |'];
    for (const t of ['global_tars', 'global_morph'] as const) { const c = await conta(arquivosGlobais[t]); linhas.push(`| ${t.replace('_', ' ')} | \`${c.rel}\` | ${c.ativos} |`); }
    let canais: { id: string; pasta: string }[] = [];
    try { canais = await this.arquivos.canais(); } catch { /* sem canais */ }
    for (const c of canais) { const k = await conta(`02-projetos/CANAIS/${c.pasta}/canal/memoria.json`); linhas.push(`| canal \`${c.id}\` (produção, estilo, etapa) | \`${k.rel}\` | ${k.ativos} |`); }
    linhas.push('', '## Canais', '', 'Cadastro e identidade em `02-projetos/CANAIS/<canal>/canal/` (ver `canal.json`). Estrutura de episódios e manifestos: `docs/morph/12-arquivos-e-manifestos.md` do dashboard-tars.', '');
    return linhas.join('\n');
  }

  async escreverIndice(): Promise<{ caminho: string }> {
    if (!this.brain.escreverTexto) throw new MemoriaErro(501, 'A Brain port em uso não escreve texto.');
    await this.brain.escreverTexto('MORPH.md', await this.gerarIndice());
    return { caminho: 'MORPH.md' };
  }
}
