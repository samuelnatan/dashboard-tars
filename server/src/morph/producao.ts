import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { catalogoEtapas, type EntradaReviewDoPasso, type EtapaCatalogo, type Esteira, type FormatoProducao, type ModoProducao, type ParadaAutopilot, type PassoDoVideo, type PassoEsteira, type ResultadoRodada, type SituacaoPasso } from '../../../shared/morph-producao.js';
import { etapasDna } from '../../../shared/morph-dna.js';
import type { EtapaMotor } from '../../../shared/morph.js';
import type { Arquivos } from './arquivos.js';
import type { PortaBrain } from './brain-port.js';
import { Trancas, type Canais } from './canais.js';
import { canonico } from './dna-compilador.js';
import type { Conexoes } from './conexoes.js';
import { DnaErro, validarAutor, type DnaDosCanais } from './dna.js';
import { ExecucaoErro, type Execucao } from './execucao.js';
import { RevisoesErro } from './revisoes.js';
import type { RelatorioQa } from '../../../shared/morph-qa.js';
import { MotorIndisponivel, MotorRecusou, type PortaMotor } from './porta.js';

/** Porta das skills de roteiro (OCE-61): referências do TARS-BRAIN e do motor, por caminho e hash. */
export interface SkillsDoPasso {
  paraHandoff(canal: string, videoId: string): Promise<{ caminhos: string[]; delta: string; hash: string; ausentes: string[]; total: number }>;
}

/** Porta do Review Center (OCE-71): o passo com portão concluído coloca ali a revisão exata. */
export interface ReviewDaEsteira {
  entrarDoPasso(canal: string, episodio: string, p: { etapa: string; revisao?: unknown; hash?: unknown; previa?: unknown; registradoPor?: string | null }): Promise<{ id: number; revisaoId: string; hash: string; situacao: string; link: { api: string; caminho: string } } | null>;
}

export class ProducaoErro extends Error {
  constructor(readonly status: number, mensagem: string, readonly codigo?: string) { super(mensagem); }
}

/** O que a esteira precisa do QA (OCE-73); a implementação é o serviço `Qa`, ligado depois da construção. */
export interface PortaQa {
  iniciar(a: { canal: string; video: string; jobId: unknown; entradaEsteira?: string | null; forcar?: boolean }): Promise<RelatorioQa>;
  atual(video: string, hash: string): RelatorioQa | null;
  /** Assinatura do DNA e dos exemplos usados como referência; entra no hash do passo. */
  assinatura(canal: string): Promise<string>;
}

const RAIZ = '02-projetos/CANAIS';
const MODOS: readonly ModoProducao[] = ['manual', 'copilot', 'autopilot'];
const FORMATOS: readonly FormatoProducao[] = ['16:9', '9:16'];
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const sha = (v: unknown): string => createHash('sha256').update(canonico(v)).digest('hex');
const catalogo = new Map(catalogoEtapas.map(e => [e.id, e]));

export const arquivoDaEsteira = (pasta: string, formato: FormatoProducao): string => `${RAIZ}/${pasta}/canal/esteira-${formato === '16:9' ? '16x9' : '9x16'}.json`;
export function formatoDaRota(v: string): FormatoProducao {
  if (v === '16x9') return '16:9';
  if (v === '9x16') return '9:16';
  throw new ProducaoErro(400, 'Formato inválido (use 16x9 ou 9x16).');
}

interface LinhaPasso { video_id: string; etapa: string; estado: string; entrada_hash: string | null; saida_hash: string | null; execucao_id: string | null; contexto: string | null; atualizado_em: string }
interface VideoRow { video_id: string; canal_id: string; formato: FormatoProducao; projeto_motor: string | null; titulo: string }
interface Contexto { extra: unknown; blocos: Record<string, string> }

/**
 * Production Studio: esteira por canal e formato, execução por etapa e por bloco com retomada por hash de entrada, três modos
 * e portões que só uma pessoa abre. O TARS-BRAIN guarda a esteira do canal; o SQLite guarda o estado operacional da produção.
 * Nada aqui publica, gasta ou aprova em nome de ninguém.
 */
export class Producao {
  private readonly trancas = new Trancas();
  private qa: PortaQa | null = null;

  constructor(
    private readonly db: DatabaseSync, private readonly canais: Canais, private readonly arquivos: Arquivos, private readonly brain: PortaBrain,
    private readonly motor: PortaMotor, private readonly dna: DnaDosCanais, private readonly execucao: Execucao,
    private readonly conexoes: Conexoes, private readonly opcoes: { aprovadores?: () => string[]; reviewCenter?: ReviewDaEsteira; roteiro?: SkillsDoPasso } = {},
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS morph_prod_videos (video_id TEXT PRIMARY KEY, canal_id TEXT NOT NULL, formato TEXT NOT NULL, projeto_motor TEXT, titulo TEXT NOT NULL, criado_em TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_prod_etapas (video_id TEXT NOT NULL, etapa TEXT NOT NULL, estado TEXT NOT NULL, entrada_hash TEXT, saida_hash TEXT, execucao_id TEXT, contexto TEXT, atualizado_em TEXT NOT NULL, PRIMARY KEY (video_id, etapa));
      CREATE TABLE IF NOT EXISTS morph_prod_blocos (video_id TEXT NOT NULL, etapa TEXT NOT NULL, bloco TEXT NOT NULL, entrada_hash TEXT NOT NULL, estado TEXT NOT NULL, atualizado_em TEXT NOT NULL, PRIMARY KEY (video_id, etapa, bloco));
      CREATE TABLE IF NOT EXISTS morph_prod_aprovacoes (video_id TEXT NOT NULL, etapa TEXT NOT NULL, entrada_hash TEXT NOT NULL, autor TEXT NOT NULL, aprovado_em TEXT NOT NULL, PRIMARY KEY (video_id, etapa, entrada_hash));
      CREATE TABLE IF NOT EXISTS morph_prod_log (id INTEGER PRIMARY KEY AUTOINCREMENT, video_id TEXT NOT NULL, etapa TEXT NOT NULL, evento TEXT NOT NULL, modo TEXT, detalhe TEXT, em TEXT NOT NULL)`);
  }

  definirQa(qa: PortaQa): void { this.qa = qa; }

  // ---- Esteira do canal ----

  private esteiraPadrao(canal: string, formato: FormatoProducao): Esteira {
    return {
      contract: 'morph-esteira', schema_version: 1, canal, formato, origem: 'padrao', modo: 'copilot', versao: 0,
      etapas: catalogoEtapas.map(e => ({ id: e.id, ativa: true, portao: e.portao, modo: null })),
    };
  }

  async esteira(canalId: string, formato: FormatoProducao): Promise<Esteira> {
    const { pasta } = await this.canais.exigirLocalizar(canalId);
    const bruto = await this.brain.lerJson(arquivoDaEsteira(pasta, formato)) as Record<string, unknown> | null;
    if (!bruto) return this.esteiraPadrao(canalId, formato);
    const e = this.validarEsteira(canalId, formato, bruto, typeof bruto.versao === 'number' ? bruto.versao : 1);
    return e;
  }

  private validarEsteira(canal: string, formato: FormatoProducao, c: Record<string, unknown>, versao: number): Esteira {
    const modo = c.modo === undefined ? 'copilot' : c.modo;
    if (!MODOS.includes(modo as ModoProducao)) throw new ProducaoErro(400, 'modo deve ser manual, copilot ou autopilot.');
    if (!Array.isArray(c.etapas) || !c.etapas.length || c.etapas.length > catalogoEtapas.length) throw new ProducaoErro(400, 'Informe a lista de etapas da esteira.');
    const vistos = new Set<string>();
    const etapas: PassoEsteira[] = c.etapas.map(bruto => {
      const p = bruto && typeof bruto === 'object' ? bruto as Record<string, unknown> : {};
      const def = typeof p.id === 'string' ? catalogo.get(p.id) : undefined;
      if (!def) throw new ProducaoErro(400, `Etapa ${String(p.id)} não existe no catálogo.`);
      if (vistos.has(def.id)) throw new ProducaoErro(400, `Etapa ${def.id} repetida.`);
      vistos.add(def.id);
      if (p.modo !== undefined && p.modo !== null && !MODOS.includes(p.modo as ModoProducao)) throw new ProducaoErro(400, `modo inválido na etapa ${def.id}.`);
      const passo: PassoEsteira = { id: def.id, ativa: p.ativa !== false, portao: p.portao === undefined ? def.portao : p.portao === true, modo: (p.modo as ModoProducao | null | undefined) ?? null };
      if (def.id === 'publicacao') {
        if (!passo.ativa) throw new ProducaoErro(400, 'A publicação é parte fixa da esteira.');
        passo.portao = true;
        passo.modo = 'manual'; // publicação nunca é automática
      }
      return passo;
    });
    if (etapas.at(-1)?.id !== 'publicacao') throw new ProducaoErro(400, 'A esteira termina na publicação.');
    return { contract: 'morph-esteira', schema_version: 1, canal, formato, origem: 'canal', modo: modo as ModoProducao, versao, etapas };
  }

  /** Grava a esteira do canal no TARS-BRAIN (canal legado é somente leitura até a migração). Exige `autor` e `confirmado`. */
  async salvarEsteira(canalId: string, formato: FormatoProducao, corpo: Record<string, unknown>): Promise<Esteira> {
    validarAutor(corpo.autor);
    if (corpo.confirmado !== true) throw new ProducaoErro(400, 'Confirme explicitamente (confirmado: true).');
    if (typeof corpo.versao !== 'number') throw new ProducaoErro(400, 'Informe a versão atual da esteira (0 se ainda é a padrão).');
    return this.trancas.com(`esteira:${canalId}:${formato}`, async () => {
      const { pasta, canal } = await this.canais.exigirLocalizar(canalId);
      if (canal.somenteLeitura) throw new ProducaoErro(409, 'Canal legado: esteira somente leitura até a migração (OCE-76).', 'SOMENTE_LEITURA');
      const atual = await this.esteira(canalId, formato);
      if (atual.versao !== corpo.versao) throw new ProducaoErro(409, 'A esteira mudou: releia e envie a versão atual.', 'VERSAO_DESATUALIZADA');
      const nova = this.validarEsteira(canalId, formato, corpo, atual.versao + 1);
      await this.brain.escreverJson(arquivoDaEsteira(pasta, formato), nova);
      return nova;
    });
  }

  // ---- Vídeo ----

  private video(videoId: string): VideoRow {
    const v = this.db.prepare('SELECT * FROM morph_prod_videos WHERE video_id = ?').get(videoId) as VideoRow | undefined;
    if (!v) throw new ProducaoErro(404, 'Produção não iniciada para este vídeo.');
    return v;
  }

  /** Project ID persisted by the production flow, reconciled by the timeline route with the episode manifest. */
  projetoMotor(canalId: string, videoId: string): string | null {
    const v = this.db.prepare('SELECT canal_id, projeto_motor FROM morph_prod_videos WHERE video_id = ?').get(videoId) as { canal_id: string; projeto_motor: string | null } | undefined;
    if (!v) return null;
    if (v.canal_id !== canalId) throw new ProducaoErro(404, 'Produção não iniciada para este vídeo.');
    return v.projeto_motor;
  }

  /** Um vídeo, um ID: a produção só começa para um episódio que já tem manifesto. */
  async iniciar(canalId: string, videoId: string, corpo: Record<string, unknown>): Promise<{ videoId: string; formato: FormatoProducao }> {
    if (!ID.test(videoId)) throw new ProducaoErro(400, 'videoId inválido.');
    const formato = corpo.formato === undefined ? '16:9' : corpo.formato;
    if (!FORMATOS.includes(formato as FormatoProducao)) throw new ProducaoErro(400, 'formato deve ser 16:9 ou 9:16.');
    let ep;
    try { ep = await this.arquivos.episodio(canalId, videoId); } catch (e) {
      const status = (e as { status?: number }).status;
      if (status) throw new ProducaoErro(status === 503 ? 503 : status, (e as Error).message);
      throw e;
    }
    const existente = this.db.prepare('SELECT canal_id, formato FROM morph_prod_videos WHERE video_id = ?').get(videoId) as { canal_id: string; formato: string } | undefined;
    if (existente) {
      if (existente.canal_id !== canalId || existente.formato !== formato) throw new ProducaoErro(409, 'Este vídeo já tem produção com outro canal ou formato.');
    } else {
      this.db.prepare('INSERT INTO morph_prod_videos (video_id, canal_id, formato, projeto_motor, titulo, criado_em) VALUES (?,?,?,?,?,?)')
        .run(videoId, canalId, formato as string, ep.motor?.projeto ?? null, ep.titulo, new Date().toISOString());
    }
    return { videoId, formato: formato as FormatoProducao };
  }

  private linhas(videoId: string): Map<string, LinhaPasso> {
    return new Map((this.db.prepare('SELECT * FROM morph_prod_etapas WHERE video_id = ?').all(videoId) as unknown as LinhaPasso[]).map(l => [l.etapa, l]));
  }

  private modoEfetivo(e: Esteira, p: PassoEsteira): ModoProducao {
    return p.id === 'publicacao' ? 'manual' : p.modo ?? e.modo;
  }

  private async hashDna(canalId: string, etapa: string): Promise<string | null> {
    if (etapa === 'qa') { try { return this.qa ? await this.qa.assinatura(canalId) : null; } catch { return null; } }
    if (!Object.hasOwn(etapasDna, etapa)) return null;
    try { return (await this.dna.compilar(canalId, etapa)).dnaHash; } catch { return null; }
  }

  private async hashSkills(canalId: string, videoId: string, etapa: string): Promise<string | null> {
    if (etapa !== 'roteiro' || !this.opcoes.roteiro) return null;
    try { return (await this.opcoes.roteiro.paraHandoff(canalId, videoId)).hash; } catch { return null; }
  }

  /** Hash da entrada de um passo: passo, executor, formato, DNA da etapa, saída do passo anterior, entrada pedida e blocos. */
  /** `skills`: o hash da fotografia das skills já tirada para esta execução (a mesma que vai no handoff); `undefined` tira uma agora. */
  private async entradaHash(v: VideoRow, def: EtapaCatalogo, anterior: string | null, ctx: Contexto, skills?: string | null, dnaHash?: string | null): Promise<string> {
    const preset = def.presetEtapa ? this.conexoes.resolver(v.canal_id, def.presetEtapa).preset : null;
    const skillsHash = skills === undefined ? await this.hashSkills(v.canal_id, v.video_id, def.id) : skills;
    return sha({ v: 2, etapa: def.id, preset, executor: def.executor, motor: def.etapaMotor ?? null, formato: v.formato, video: v.video_id, dna: dnaHash === undefined ? await this.hashDna(v.canal_id, def.etapaMotor ?? def.id) : dnaHash, ...(skillsHash ? { skills: skillsHash } : {}), anterior, extra: ctx.extra ?? null, blocos: ctx.blocos });
  }

  private blocosArmazenados(videoId: string, etapa: string): { id: string; entradaHash: string; estado: string }[] {
    return (this.db.prepare('SELECT bloco, entrada_hash, estado FROM morph_prod_blocos WHERE video_id = ? AND etapa = ? ORDER BY bloco').all(videoId, etapa) as { bloco: string; entrada_hash: string; estado: string }[])
      .map(b => ({ id: b.bloco, entradaHash: b.entrada_hash, estado: b.estado }));
  }

  private aprovacao(videoId: string, etapa: string, hash: string | null): { autor: string; aprovadoEm: string } | null {
    if (!hash) return null;
    const a = this.db.prepare('SELECT autor, aprovado_em FROM morph_prod_aprovacoes WHERE video_id = ? AND etapa = ? AND entrada_hash = ?').get(videoId, etapa, hash) as { autor: string; aprovado_em: string } | undefined;
    return a ? { autor: a.autor, aprovadoEm: a.aprovado_em } : null;
  }

  private registrar(videoId: string, etapa: string, evento: string, modo: string | null, detalhe?: string): void {
    this.db.prepare('INSERT INTO morph_prod_log (video_id, etapa, evento, modo, detalhe, em) VALUES (?,?,?,?,?,?)').run(videoId, etapa, evento, modo, detalhe ?? null, new Date().toISOString());
  }

  /** Trilha de auditoria da produção: o que rodou, o que foi pulado por hash e quem aprovou ou concluiu. */
  historico(videoId: string): { etapa: string; evento: string; modo: string | null; detalhe: string | null; em: string }[] {
    this.video(videoId);
    return this.db.prepare('SELECT etapa, evento, modo, detalhe, em FROM morph_prod_log WHERE video_id = ? ORDER BY id').all(videoId) as { etapa: string; evento: string; modo: string | null; detalhe: string | null; em: string }[];
  }

  /** Execuções de agente terminam do lado do Orca: traz o resultado para o passo antes de decidir qualquer coisa. */
  private async sincronizar(videoId: string): Promise<void> {
    for (const l of this.linhas(videoId).values()) {
      if (l.estado === 'executando' && catalogo.get(l.etapa)?.executor === 'qa') { await this.sincronizarQa(videoId, l); continue; }
      if (l.estado !== 'executando' || !l.execucao_id) continue;
      let s;
      try { s = await this.execucao.status(l.execucao_id); } catch { continue; }
      if (s.estado === 'concluida') {
        this.db.prepare("UPDATE morph_prod_etapas SET estado = 'concluida', saida_hash = ?, atualizado_em = ? WHERE video_id = ? AND etapa = ?").run(sha({ entrada: l.entrada_hash, execucao: l.execucao_id }), new Date().toISOString(), videoId, l.etapa);
        this.registrar(videoId, l.etapa, 'concluida', null, `execução ${l.execucao_id}`);
      } else if (s.estado === 'falhou' || s.estado === 'cancelada') {
        this.db.prepare("UPDATE morph_prod_etapas SET estado = 'falhou', atualizado_em = ? WHERE video_id = ? AND etapa = ?").run(new Date().toISOString(), videoId, l.etapa);
        this.registrar(videoId, l.etapa, 'falhou', null, `execução ${l.execucao_id}: ${s.estado}`);
      }
    }
  }

  /** O passo de QA só termina com o veredito do relatório: parecer criativo pendente mantém o passo em execução. */
  private async sincronizarQa(videoId: string, l: LinhaPasso): Promise<void> {
    const hashQa = (l.contexto ? JSON.parse(l.contexto) as Contexto : null)?.extra as { qa?: string } | null;
    const r = hashQa?.qa && this.qa ? this.qa.atual(videoId, hashQa.qa) : null;
    if (!r) return;
    this.aplicarQa(videoId, l.etapa, l.entrada_hash!, r);
  }

  private aplicarQa(videoId: string, etapa: string, entradaHash: string, r: RelatorioQa): 'concluida' | 'executando' | 'falhou' {
    const novo = r.veredito === 'liberado' ? 'concluida' : r.veredito === 'pendente' ? 'executando' : 'falhou';
    this.db.prepare("UPDATE morph_prod_etapas SET estado = ?, saida_hash = ?, execucao_id = ?, atualizado_em = ? WHERE video_id = ? AND etapa = ?")
      .run(novo, novo === 'concluida' ? sha({ entrada: entradaHash, qa: r.hash, relatorio: r.id }) : null, r.criativo.execucaoId, new Date().toISOString(), videoId, etapa);
    if (novo !== 'executando') this.registrar(videoId, etapa, novo === 'concluida' ? 'concluida' : 'falhou', null, `QA ${r.veredito} (relatório ${r.id})`);
    return novo;
  }

  /** Estado da esteira de um vídeo. A situação de cada passo é calculada contra as entradas de agora (retomada por hash). */
  async estado(canalId: string, videoId: string): Promise<EstadoProducao> {
    const v = this.video(videoId);
    if (v.canal_id !== canalId) throw new ProducaoErro(404, 'Produção não iniciada para este vídeo.');
    await this.sincronizar(videoId);
    const e = await this.esteira(canalId, v.formato);
    const linhas = this.linhas(videoId);
    const passos: PassoDoVideo[] = [];
    let anterior: string | null = null;
    let travado: string | null = null;
    let proximo: string | null = null;
    for (const p of e.etapas.filter(x => x.ativa)) {
      const def = catalogo.get(p.id)!;
      const l = linhas.get(p.id);
      let situacao: SituacaoPasso = (l?.estado as SituacaoPasso | undefined) ?? 'pendente';
      if (situacao === 'concluida' && l?.entrada_hash) {
        const ctx = l.contexto ? JSON.parse(l.contexto) as Contexto : { extra: null, blocos: {} };
        if (await this.entradaHash(v, def, anterior, ctx) !== l.entrada_hash) situacao = 'desatualizada';
      }
      const aprov = this.aprovacao(videoId, p.id, l?.entrada_hash ?? null);
      let bloqueio: string | null = null;
      if (travado && (situacao === 'pendente' || situacao === 'falhou' || situacao === 'desatualizada')) { situacao = 'bloqueada'; bloqueio = travado; }
      passos.push({ id: p.id, nome: def.nome, executor: def.executor, portao: p.portao, modo: this.modoEfetivo(e, p), situacao, entradaHash: l?.entrada_hash ?? null, saidaHash: l?.saida_hash ?? null, aprovacao: aprov, bloqueio, execucaoId: l?.execucao_id ?? null, blocos: this.blocosArmazenados(videoId, p.id) });
      if (!travado) {
        if (situacao !== 'concluida') { travado = `Falta concluir a etapa ${def.nome}.`; if (!proximo && situacao !== 'executando') proximo = p.id; }
        else if (p.portao && !aprov) travado = `O portão da etapa ${def.nome} espera a aprovação de uma pessoa.`;
      }
      anterior = situacao === 'concluida' ? l?.saida_hash ?? null : null;
    }
    const sugestao = proximo ? `Próximo passo: ${catalogo.get(proximo)!.nome}.` : travado;
    return { videoId, canal: canalId, formato: v.formato, esteira: { origem: e.origem, modo: e.modo, versao: e.versao }, passos, proximo, sugestao };
  }

  private texto(valor: unknown, max: number, campo: string): string {
    if (valor === undefined || valor === null) return '';
    if (typeof valor !== 'string' || valor.length > max) throw new ProducaoErro(400, `${campo} inválido.`);
    return valor;
  }

  /**
   * Roda uma etapa (ou só os blocos que mudaram). Mesma entrada, mesma saída: se o hash de entrada é o da última execução
   * concluída, nada é chamado (`pulada`). Portão anterior sem aprovação de uma pessoa bloqueia.
   */
  rodar(canalId: string, videoId: string, etapa: string, corpo: Record<string, unknown>, viaAutopilot = false): Promise<ResultadoRodada> {
    return this.trancas.com(`prod:${videoId}`, () => this.rodarTrancado(canalId, videoId, etapa, corpo, viaAutopilot));
  }

  private async passoAnterior(canalId: string, videoId: string, etapa: string): Promise<{ estado: EstadoProducao; i: number; anterior: PassoDoVideo | null }> {
    const estado = await this.estado(canalId, videoId);
    const i = estado.passos.findIndex(p => p.id === etapa);
    if (i < 0) throw new ProducaoErro(404, 'Etapa fora da esteira deste vídeo.');
    return { estado, i, anterior: i > 0 ? estado.passos[i - 1]! : null };
  }

  private exigirAnterior(a: PassoDoVideo | null): void {
    if (!a) return;
    if (a.situacao !== 'concluida') throw new ProducaoErro(409, `A etapa anterior (${a.nome}) ainda não está concluída.`, 'ETAPA_ANTERIOR_PENDENTE');
    if (a.portao && !a.aprovacao) throw new ProducaoErro(409, `O portão da etapa ${a.nome} espera a aprovação de uma pessoa.`, 'PORTAO_ABERTO');
  }

  private contexto(corpo: Record<string, unknown>, anterior: string | null): { ctx: Contexto; blocos: { id: string; hash: string; conteudo: string }[] } {
    const extra = corpo.entrada === undefined ? null : corpo.entrada;
    if (extra !== null && JSON.stringify(extra).length > 8000) throw new ProducaoErro(400, 'entrada grande demais.');
    const lista = corpo.blocos === undefined ? [] : corpo.blocos;
    if (!Array.isArray(lista) || lista.length > 200) throw new ProducaoErro(400, 'blocos deve ser uma lista de até 200 itens.');
    const blocos: { id: string; hash: string; conteudo: string }[] = [];
    let total = 0;
    for (const b of lista) {
      const o = b && typeof b === 'object' ? b as Record<string, unknown> : {};
      if (typeof o.id !== 'string' || !ID.test(o.id)) throw new ProducaoErro(400, 'Cada bloco precisa de um id simples.');
      const conteudo = o.entrada === undefined || o.entrada === null ? '' : typeof o.entrada === 'string' ? o.entrada : JSON.stringify(o.entrada);
      if (conteudo.length > 4000) throw new ProducaoErro(400, `O bloco ${o.id} passa de 4000 caracteres; divida-o (nada é cortado em silêncio).`, 'BLOCO_GRANDE');
      total += conteudo.length;
      blocos.push({ id: o.id, hash: sha({ entrada: o.entrada ?? null, anterior }), conteudo });
    }
    if (total > 20000) throw new ProducaoErro(400, 'Os blocos somam mais de 20000 caracteres.', 'BLOCO_GRANDE');
    if (new Set(blocos.map(b => b.id)).size !== blocos.length) throw new ProducaoErro(400, 'ids de bloco repetidos.');
    return { ctx: { extra, blocos: Object.fromEntries(blocos.map(b => [b.id, b.hash])) }, blocos };
  }

  private async rodarTrancado(canalId: string, videoId: string, etapa: string, corpo: Record<string, unknown>, viaAutopilot: boolean): Promise<ResultadoRodada> {
    const v = this.video(videoId);
    const { estado, i, anterior } = await this.passoAnterior(canalId, videoId, etapa);
    const passo = estado.passos[i]!;
    const def = catalogo.get(etapa)!;
    const modo = passo.modo;
    if (etapa === 'publicacao') throw new ProducaoErro(409, 'A publicação nunca é automática: uma pessoa publica pelo fluxo de entrega.', 'PUBLICACAO_MANUAL');
    if (def.executor === 'humano') throw new ProducaoErro(409, 'Esta etapa é de uma pessoa: registre a conclusão.', 'ETAPA_HUMANA');
    if (def.executor === 'render') throw new ProducaoErro(409, 'Esta etapa roda na Render Farm, ainda sem integração com a esteira: registre a conclusão do arquivo validado.', 'SEM_INTEGRACAO');
    if (def.executor === 'motor' && v.formato !== '16:9') throw new ProducaoErro(409, 'O Motor MORPH importado só produz 16:9.', 'FORMATO_NAO_SUPORTADO');
    if (!viaAutopilot) {
      if (modo === 'manual' && def.executor === 'agente') throw new ProducaoErro(409, 'Modo manual: a IA não executa esta etapa; faça e registre a conclusão.', 'MODO_MANUAL');
      if (modo === 'copilot' && corpo.confirmado !== true) throw new ProducaoErro(409, 'Modo copiloto: confirme a execução (confirmado: true).', 'CONFIRMACAO_NECESSARIA');
    }
    this.exigirAnterior(anterior);
    if (def.executor === 'qa') return this.rodarQa(v, def, anterior, corpo, modo);
    const { ctx, blocos } = this.contexto(corpo, anterior?.saidaHash ?? null);
    // Uma só fotografia das skills por execução: o hash de entrada e o handoff usam exatamente a mesma.
    const skills = etapa === 'roteiro' && this.opcoes.roteiro ? await this.opcoes.roteiro.paraHandoff(canalId, videoId) : null;
    const hash = await this.entradaHash(v, def, anterior?.saidaHash ?? null, ctx, skills ? skills.hash : null);
    const l = this.linhas(videoId).get(etapa);
    const forcar = corpo.forcar === true;
    if (!forcar && l?.entrada_hash === hash && (l.estado === 'concluida' || l.estado === 'executando')) {
      this.registrar(videoId, etapa, l.estado === 'concluida' ? 'pulou' : 'em_execucao', modo, 'mesma entrada');
      return { etapa, resultado: l.estado === 'concluida' ? 'pulada' : 'em_execucao', motivo: 'Mesma entrada de uma execução anterior.', blocosReaproveitados: blocos.map(b => b.id) };
    }
    const guardados = new Map(this.blocosArmazenados(videoId, etapa).map(b => [b.id, b.entradaHash]));
    const regenerar = blocos.filter(b => forcar || guardados.get(b.id) !== b.hash).map(b => b.id);
    const reaproveitar = blocos.filter(b => !regenerar.includes(b.id)).map(b => b.id);
    const agora = new Date().toISOString();
    const gravar = (estadoNovo: string, saida: string | null, execucaoId: string | null): void => {
      this.db.prepare('INSERT INTO morph_prod_etapas (video_id, etapa, estado, entrada_hash, saida_hash, execucao_id, contexto, atualizado_em) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(video_id, etapa) DO UPDATE SET estado = excluded.estado, entrada_hash = excluded.entrada_hash, saida_hash = excluded.saida_hash, execucao_id = excluded.execucao_id, contexto = excluded.contexto, atualizado_em = excluded.atualizado_em')
        .run(videoId, etapa, estadoNovo, hash, saida, execucaoId, JSON.stringify(ctx), new Date().toISOString());
    };
    const gravarBlocos = (estadoBloco: string): void => {
      for (const b of blocos) if (regenerar.includes(b.id)) {
        this.db.prepare('INSERT INTO morph_prod_blocos (video_id, etapa, bloco, entrada_hash, estado, atualizado_em) VALUES (?,?,?,?,?,?) ON CONFLICT(video_id, etapa, bloco) DO UPDATE SET entrada_hash = excluded.entrada_hash, estado = excluded.estado, atualizado_em = excluded.atualizado_em')
          .run(videoId, etapa, b.id, b.hash, estadoBloco, agora);
      }
    };
    this.registrar(videoId, etapa, 'iniciou', modo, regenerar.length ? `blocos: ${regenerar.join(',')}` : undefined);
    try {
      if (def.executor === 'motor') {
        let projeto = v.projeto_motor;
        if (!projeto) {
          projeto = (await this.motor.criarProjeto({ titulo: v.titulo, formato: '16:9', ...(typeof corpo.texto === 'string' && corpo.texto ? { texto: this.texto(corpo.texto, 20000, 'texto') } : {}) })).id;
          this.db.prepare('UPDATE morph_prod_videos SET projeto_motor = ? WHERE video_id = ?').run(projeto, videoId);
        }
        gravar('executando', null, null);
        await this.motor.rodarEtapa(projeto, def.etapaMotor as EtapaMotor, l?.estado === 'concluida' || forcar ? { refazer: true } : undefined);
        const p = await this.motor.estado(projeto);
        const e = p?.etapas.find(x => x.nome === def.etapaMotor);
        if (!e || e.status !== 'ok') throw new ProducaoErro(502, 'O Motor MORPH não concluiu a etapa.', 'MOTOR_NAO_CONCLUIU');
        gravar('concluida', sha({ entrada: hash, motor: { etapa: e.nome, status: e.status } }), null);
        gravarBlocos('ok');
        this.registrar(videoId, etapa, 'concluida', modo, `motor: ${def.etapaMotor}`);
        return { etapa, resultado: 'executada', blocosRegenerados: regenerar, blocosReaproveitados: reaproveitar };
      }
      // Só os blocos que mudaram levam o conteúdo; os reaproveitados vão apenas pelo id (o agente não os refaz).
      const conteudos = blocos.filter(b => regenerar.includes(b.id)).map(b => `--- bloco ${b.id} ---\n${b.conteudo}`).join('\n');
      const delta = `Etapa ${def.nome} do vídeo ${videoId} (${v.formato}).${regenerar.length ? ` Regenerar só os blocos: ${regenerar.join(', ')}.` : ''}${reaproveitar.length ? ` Manter os blocos: ${reaproveitar.join(', ')}.` : ''}${conteudos ? `\n${conteudos}` : ''}`;
      const efetivo = def.presetEtapa ? this.conexoes.resolver(canalId, def.presetEtapa) : null;
      const modelo = efetivo ? ` Modelo efetivo: ${efetivo.preset.provedor}/${efetivo.preset.modelo}, esforço ${efetivo.preset.esforco}.` : '';
      // Passo de roteiro: as skills do TARS-BRAIN e do motor entram por referência (caminho + hash); o DNA compilado é anexado por `dna.executarEtapa`.
      if (skills) this.registrar(videoId, etapa, 'skills_referenciadas', modo, `${skills.total} referências, hash ${skills.hash}${skills.ausentes.length ? `, ausentes: ${skills.ausentes.join(' | ')}` : ''}`.slice(0, 480));
      const pedido = { videoId, etapa, titulo: v.titulo, handoff: { ids: [videoId, canalId], caminhos: skills?.caminhos ?? [], delta: skills ? `${delta}\n\n${skills.delta}` : delta, criterioDePronto: `Etapa ${def.nome} entregue para revisão, sem aprovar portões.`, limites: `Sem publicar, sem gastar, sem aprovar portões em nome de ninguém.${modelo}`, destino: `episódio ${videoId}` } };
      const exec = Object.hasOwn(etapasDna, etapa) ? (await this.dna.executarEtapa(canalId, etapa, pedido)).execucao : await this.execucao.run(pedido);
      if (efetivo) this.conexoes.registrarEfetivo(exec.ref.id, canalId, efetivo.etapa);
      gravar('executando', null, exec.ref.id);
      gravarBlocos('executando');
      return { etapa, resultado: 'em_execucao', blocosRegenerados: regenerar, blocosReaproveitados: reaproveitar };
    } catch (erro) {
      gravar('falhou', null, null);
      this.registrar(videoId, etapa, 'falhou', modo, erro instanceof Error ? erro.message.slice(0, 200) : 'erro');
      if (erro instanceof MotorIndisponivel) throw new ProducaoErro(503, 'O Motor MORPH não está ligado.', 'MOTOR_INDISPONIVEL');
      if (erro instanceof MotorRecusou) throw new ProducaoErro(502, 'O Motor MORPH recusou a etapa.', 'MOTOR_RECUSOU');
      throw erro;
    }
  }

  /**
   * QA técnico e criativo: mede o arquivo do job informado, abre o QA criativo na Execution port e deixa o passo refletir o
   * veredito. Só `liberado` conclui o passo; é isso que abre caminho para o master e o portão seguinte.
   */
  private async rodarQa(v: VideoRow, def: EtapaCatalogo, anterior: PassoDoVideo | null, corpo: Record<string, unknown>, modo: ModoProducao): Promise<ResultadoRodada> {
    if (!this.qa) throw new ProducaoErro(503, 'O QA não está ligado nesta instalação.', 'QA_INDISPONIVEL');
    let r: RelatorioQa;
    try { r = await this.qa.iniciar({ canal: v.canal_id, video: v.video_id, jobId: corpo.jobId, entradaEsteira: anterior?.saidaHash ?? null, forcar: corpo.forcar === true }); } catch (e) {
      const status = (e as { status?: number }).status;
      if (e instanceof ProducaoErro || !status) throw e;
      throw new ProducaoErro(status, (e as Error).message, (e as { codigo?: string }).codigo);
    }
    const ctx: Contexto = { extra: { qa: r.hash }, blocos: {} };
    const hash = await this.entradaHash(v, def, anterior?.saidaHash ?? null, ctx, undefined, r.contextoHash);
    this.db.prepare('INSERT INTO morph_prod_etapas (video_id, etapa, estado, entrada_hash, saida_hash, execucao_id, contexto, atualizado_em) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(video_id, etapa) DO UPDATE SET estado = excluded.estado, entrada_hash = excluded.entrada_hash, saida_hash = excluded.saida_hash, execucao_id = excluded.execucao_id, contexto = excluded.contexto, atualizado_em = excluded.atualizado_em')
      .run(v.video_id, def.id, 'executando', hash, null, r.criativo.execucaoId, JSON.stringify(ctx), new Date().toISOString());
    this.registrar(v.video_id, def.id, 'iniciou', modo, `QA ${r.id}`);
    const novo = this.aplicarQa(v.video_id, def.id, hash, r);
    return {
      etapa: def.id, resultado: novo === 'executando' ? 'em_execucao' : 'executada',
      ...(novo === 'falhou' ? { motivo: `QA bloqueado: ${r.motivos.join(' | ').slice(0, 400)}` } : {}),
    };
  }

  /**
   * Quem age é a identidade autenticada do Dashboard (como na OCE-72), nunca um nome do corpo: sem ela a ação fica fechada (403).
   * Um `autor` no corpo só é aceito se for exatamente a identidade autenticada.
   */
  private pessoa(corpo: Record<string, unknown>, identidade: string | null, acao: string): string {
    if (!identidade) throw new ProducaoErro(403, `Para ${acao} é preciso identidade autenticada do Dashboard; sem ela a ação fica fechada.`, 'IDENTIDADE_NAO_AUTENTICADA');
    if (corpo.autor !== undefined && String(corpo.autor).toLowerCase() !== identidade.toLowerCase()) throw new ProducaoErro(403, 'O nome informado não é o da identidade autenticada.', 'IDENTIDADE_DIVERGENTE');
    return identidade;
  }

  /** Registro de conclusão por uma pessoa (etapas manuais, de render ou humanas). Não aprova portão. */
  concluir(canalId: string, videoId: string, etapa: string, corpo: Record<string, unknown>, identidade: string | null): Promise<PassoDoVideo> {
    const autor = this.pessoa(corpo, identidade, 'registrar a conclusão');
    if (corpo.confirmado !== true) throw new ProducaoErro(400, 'Confirme explicitamente (confirmado: true).');
    const referencia = this.texto(corpo.referencia, 500, 'referencia');
    if (!referencia.trim()) throw new ProducaoErro(400, 'Informe a referência do que foi entregue (arquivo, link ou nota).');
    return this.trancas.com(`prod:${videoId}`, async () => {
      const v = this.video(videoId);
      const { anterior } = await this.passoAnterior(canalId, videoId, etapa);
      const def = catalogo.get(etapa)!;
      if (def.executor === 'motor') throw new ProducaoErro(409, 'Etapa do motor: rode pela Engine port.', 'ETAPA_DO_MOTOR');
      if (def.executor === 'qa') throw new ProducaoErro(409, 'O QA não se conclui à mão: ele passa só com o relatório técnico e criativo liberado.', 'QA_NAO_SE_PULA');
      this.exigirAnterior(anterior);
      // Passo com portão (menos a publicação): a revisão exata (id e hash do corpo, nunca a cabeça) entra na fila do Review Center antes de concluir. Prévia inválida (muda, 720p…) recusa a conclusão.
      const reviewEntrada = def.portao && etapa !== 'publicacao' ? await this.entrarNoReview(canalId, videoId, etapa, corpo, autor) : null;
      const ctx: Contexto = { extra: { concluidoPor: autor, referencia, ...(reviewEntrada ? { revisaoHash: reviewEntrada.hash } : {}) }, blocos: {} };
      const hash = await this.entradaHash(v, def, anterior?.saidaHash ?? null, ctx);
      this.db.prepare('INSERT INTO morph_prod_etapas (video_id, etapa, estado, entrada_hash, saida_hash, execucao_id, contexto, atualizado_em) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(video_id, etapa) DO UPDATE SET estado = excluded.estado, entrada_hash = excluded.entrada_hash, saida_hash = excluded.saida_hash, execucao_id = NULL, contexto = excluded.contexto, atualizado_em = excluded.atualizado_em')
        .run(videoId, etapa, 'concluida', hash, sha({ entrada: hash, referencia }), null, JSON.stringify(ctx), new Date().toISOString());
      this.registrar(videoId, etapa, 'concluida_por_pessoa', null, `${autor}: ${referencia.slice(0, 120)}`);
      return { ...(await this.estado(canalId, videoId)).passos.find(p => p.id === etapa)!, ...(def.portao ? { reviewEntrada } : {}) };
    });
  }

  private async entrarNoReview(canalId: string, videoId: string, etapa: string, corpo: Record<string, unknown>, autor: string | null): Promise<EntradaReviewDoPasso | null> {
    const rc = this.opcoes.reviewCenter;
    if (!rc) return null;
    try {
      const e = await rc.entrarDoPasso(canalId, videoId, { etapa, revisao: corpo.revisao, hash: corpo.hash, previa: corpo.previa, registradoPor: autor });
      if (!e) return null;
      this.registrar(videoId, etapa, 'review_entrada', null, `${e.revisaoId}#${e.hash.slice(0, 12)}`);
      return { id: e.id, revisaoId: e.revisaoId, hash: e.hash, situacao: e.situacao, link: { api: e.link.api, caminho: e.link.caminho } };
    } catch (erro) {
      if (erro instanceof RevisoesErro) throw new ProducaoErro(erro.status, erro.message, erro.codigo);
      throw erro;
    }
  }

  /** Aprovação de portão: só uma pessoa, com confirmação, sobre a entrada exata que ela viu. Nada daqui roda sozinho. */
  aprovar(canalId: string, videoId: string, etapa: string, corpo: Record<string, unknown>, identidade: string | null): Promise<PassoDoVideo> {
    const autor = this.pessoa(corpo, identidade, 'aprovar um portão');
    if (corpo.confirmado !== true) throw new ProducaoErro(400, 'Confirme explicitamente (confirmado: true).', 'SEM_CONFIRMACAO');
    const lista = (this.opcoes.aprovadores?.() ?? []).map(s => s.trim().toLowerCase()).filter(Boolean);
    if (!lista.length) throw new ProducaoErro(503, 'Nenhum aprovador configurado (MORPH_APROVADORES): os portões ficam fechados.', 'SEM_APROVADOR_CONFIGURADO');
    if (!lista.includes(autor.toLowerCase())) throw new ProducaoErro(403, 'Quem aprova não está entre os aprovadores configurados.', 'APROVADOR_NAO_AUTORIZADO');
    // O hash da entrada que a pessoa viu é obrigatório: aprovar às cegas a entrada de agora não vale.
    if (typeof corpo.entradaHash !== 'string' || !/^[0-9a-f]{64}$/.test(corpo.entradaHash)) throw new ProducaoErro(400, 'Informe entradaHash: o hash da entrada que você revisou.', 'ENTRADA_HASH_OBRIGATORIO');
    return this.trancas.com(`prod:${videoId}`, async () => {
      const est = await this.estado(canalId, videoId);
      const passo = est.passos.find(p => p.id === etapa);
      if (!passo) throw new ProducaoErro(404, 'Etapa fora da esteira deste vídeo.');
      if (!passo.portao) throw new ProducaoErro(409, 'Esta etapa não tem portão.');
      if (passo.situacao !== 'concluida' || !passo.entradaHash) throw new ProducaoErro(409, 'Só se aprova uma etapa concluída e atual.', 'ETAPA_NAO_CONCLUIDA');
      if (corpo.entradaHash !== passo.entradaHash) throw new ProducaoErro(409, 'A etapa mudou desde que você a viu; releia antes de aprovar.', 'ENTRADA_MUDOU');
      if (passo.aprovacao) throw new ProducaoErro(409, 'Este portão já foi aprovado para esta entrada.');
      this.db.prepare('INSERT INTO morph_prod_aprovacoes (video_id, etapa, entrada_hash, autor, aprovado_em) VALUES (?,?,?,?,?)').run(videoId, etapa, passo.entradaHash, autor, new Date().toISOString());
      this.registrar(videoId, etapa, 'portao_aprovado', null, autor);
      return (await this.estado(canalId, videoId)).passos.find(p => p.id === etapa)!;
    });
  }

  /**
   * Autopilot: executa o workflow configurado, passo a passo, e PARA em todo portão sem aprovação, em passo de outro modo,
   * de pessoa, sem integração, falho ou em execução. Nunca aprova portão e nunca publica.
   */
  async autopilot(canalId: string, videoId: string): Promise<{ executadas: ResultadoRodada[]; parou: ParadaAutopilot; estado: EstadoProducao }> {
    const executadas: ResultadoRodada[] = [];
    const v = this.video(videoId);
    for (let volta = 0; volta < 60; volta++) {
      const est = await this.estado(canalId, videoId);
      let acao: ParadaAutopilot | 'rodou' | null = null;
      for (const p of est.passos) {
        if (p.situacao === 'concluida') {
          if (p.portao && !p.aprovacao) { acao = { etapa: p.id, motivo: 'portao_aberto' }; break; }
          continue;
        }
        if (p.situacao === 'executando') { acao = { etapa: p.id, motivo: 'aguardando_execucao' }; break; }
        if (p.id === 'publicacao') { acao = { etapa: p.id, motivo: 'publicacao_manual' }; break; }
        if (p.situacao === 'falhou') { acao = { etapa: p.id, motivo: 'falhou' }; break; }
        if (p.modo !== 'autopilot') { acao = { etapa: p.id, motivo: p.modo === 'manual' ? 'modo_manual' : 'modo_copilot' }; break; }
        if (p.executor === 'humano') { acao = { etapa: p.id, motivo: 'etapa_humana' }; break; }
        if (p.executor === 'qa') { acao = { etapa: p.id, motivo: 'qa_sem_arquivo' }; break; }
        if (p.executor === 'render') { acao = { etapa: p.id, motivo: 'etapa_sem_integracao' }; break; }
        if (p.executor === 'motor' && v.formato !== '16:9') { acao = { etapa: p.id, motivo: 'formato_nao_suportado' }; break; }
        try { executadas.push(await this.rodar(canalId, videoId, p.id, {}, true)); } catch (erro) {
          if (erro instanceof ProducaoErro || erro instanceof DnaErro || erro instanceof ExecucaoErro) { acao = { etapa: p.id, motivo: 'falhou' }; break; }
          throw erro;
        }
        if (executadas.at(-1)!.resultado === 'em_execucao') { acao = { etapa: p.id, motivo: 'aguardando_execucao' }; break; }
        acao = 'rodou';
        break;
      }
      if (acao === 'rodou') continue;
      return { executadas, parou: acao ?? { etapa: null, motivo: 'esteira_concluida' }, estado: await this.estado(canalId, videoId) };
    }
    return { executadas, parou: { etapa: null, motivo: 'esteira_concluida' }, estado: await this.estado(canalId, videoId) };
  }

  /** Manifesto único do vídeo: reconcilia o `episodio.json` (TARS-BRAIN) com o `projeto.json` do motor e com a esteira. Somente leitura. */
  async manifesto(canalId: string, videoId: string): Promise<Manifesto> {
    const v = this.video(videoId);
    if (v.canal_id !== canalId) throw new ProducaoErro(404, 'Produção não iniciada para este vídeo.');
    const ep = await this.arquivos.episodio(canalId, videoId);
    const est = await this.estado(canalId, videoId);
    const divergencias: Manifesto['divergencias'] = [];
    const projetoId = v.projeto_motor ?? ep.motor?.projeto ?? null;
    if (ep.motor?.projeto && v.projeto_motor && ep.motor.projeto !== v.projeto_motor) {
      divergencias.push({ codigo: 'MOTOR_ID_DIVERGENTE', mensagem: 'O episodio.json aponta para um projeto do motor diferente do da esteira.' });
    }
    let motor: Manifesto['motor'] = { projeto: projetoId, estado: null, etapas: [], disponivel: false };
    if (projetoId) {
      try {
        const p = await this.motor.estado(projetoId);
        if (p) motor = { projeto: projetoId, estado: p.estado, etapas: p.etapas.map(e => ({ nome: e.nome, status: e.status })), disponivel: true };
        else divergencias.push({ codigo: 'PROJETO_AUSENTE_NO_MOTOR', mensagem: 'O projeto declarado não existe no Motor MORPH.' });
      } catch { /* motor desligado: o manifesto segue sem o lado do motor */ }
    }
    if (motor.disponivel) {
      for (const passo of est.passos) {
        const def = catalogo.get(passo.id)!;
        if (def.executor !== 'motor') continue;
        const m = motor.etapas.find(e => e.nome === def.etapaMotor);
        if (passo.situacao === 'concluida' && m?.status !== 'ok') divergencias.push({ codigo: 'ESTEIRA_DIVERGE_DO_MOTOR', mensagem: `A esteira marca ${passo.nome} como concluída, mas o motor não.`, etapa: passo.id });
      }
    }
    const validacao = await this.arquivos.validar(canalId, videoId).catch(() => null);
    for (const pr of validacao?.problemas ?? []) if (pr.nivel === 'erro' && ['MOTOR_DIVERGENTE', 'ID_INCONSISTENTE'].includes(pr.codigo)) divergencias.push({ codigo: pr.codigo, mensagem: pr.mensagem });
    return {
      contract: 'morph-producao-manifesto', schema_version: 1, videoId, canal: canalId, formato: v.formato,
      episodio: { schema: ep.schema, titulo: ep.titulo, pasta: ep.pasta, versaoAtiva: ep.versaoAtiva?.id ?? null },
      motor, esteira: est.passos.map(p => ({ id: p.id, situacao: p.situacao, portao: p.portao, aprovadaPor: p.aprovacao?.autor ?? null, entradaHash: p.entradaHash })),
      divergencias, consistente: divergencias.length === 0, somenteLeitura: true,
    };
  }
}

export interface EstadoProducao {
  videoId: string; canal: string; formato: FormatoProducao; esteira: { origem: string; modo: ModoProducao; versao: number };
  passos: PassoDoVideo[]; proximo: string | null; sugestao: string | null;
}

export interface Manifesto {
  contract: 'morph-producao-manifesto'; schema_version: 1; videoId: string; canal: string; formato: FormatoProducao;
  episodio: { schema: string; titulo: string; pasta: string; versaoAtiva: string | null };
  motor: { projeto: string | null; estado: string | null; etapas: { nome: string; status: string }[]; disponivel: boolean };
  esteira: { id: string; situacao: string; portao: boolean; aprovadaPor: string | null; entradaHash: string | null }[];
  divergencias: { codigo: string; mensagem: string; etapa?: string }[];
  consistente: boolean;
  /** O manifesto é uma visão reconciliada; a escrita do manifesto canônico no episódio fica para a migração (OCE-76). */
  somenteLeitura: true;
}
