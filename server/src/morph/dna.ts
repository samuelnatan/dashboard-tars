import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { etapasDna, secoesDna, type DnaCompilado, type EtapaDna, type OrigemDna, type SecaoConteudo, type SecaoDna, type SecoesDna, type ValorParametro, type VersaoDna } from '../../../shared/morph-dna.js';
import type { PedidoDeEtapa, StatusExecucao } from '../../../shared/morph-execucao.js';
import { BrainConflito, type PortaBrain } from './brain-port.js';
import type { Canais } from './canais.js';
import { Trancas } from './canais.js';
import { camposAlterados, canonico, compilarDna, etapaDnaValida, hashDoDna, sha256, valorDeParametroValido } from './dna-compilador.js';
import type { Execucao } from './execucao.js';

export class DnaErro extends Error {
  constructor(readonly status: number, mensagem: string, readonly codigo?: string) { super(mensagem); }
}

const RAIZ = '02-projetos/CANAIS';
const CHAVE = /^[a-z0-9_]{1,40}$/;
const vNNNN = (n: number) => `dna-v${String(n).padStart(4, '0')}.json`;

type Mudancas = Partial<Record<SecaoDna, { texto?: string | null; regras?: string[] | null; parametros?: Record<string, ValorParametro | null> }>>;

export function validarAutor(v: unknown): string {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > 80 || /[\u0000-\u001F]/.test(v)) throw new DnaErro(400, 'Informe o autor (uma pessoa).');
  return v.trim();
}

export function validarMudancas(bruto: unknown): Mudancas {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) throw new DnaErro(400, 'mudancas deve ser um objeto por seção.');
  const saida: Mudancas = {};
  for (const [secao, c] of Object.entries(bruto)) {
    if (!(secoesDna as readonly string[]).includes(secao)) throw new DnaErro(400, `Seção ${secao} desconhecida.`);
    if (!c || typeof c !== 'object' || Array.isArray(c)) throw new DnaErro(400, `Seção ${secao} inválida.`);
    const o = c as Record<string, unknown>;
    for (const k of Object.keys(o)) if (!['texto', 'regras', 'parametros'].includes(k)) throw new DnaErro(400, `Campo ${secao}.${k} desconhecido.`);
    const alvo: NonNullable<Mudancas[SecaoDna]> = {};
    if ('texto' in o) {
      if (o.texto !== null && (typeof o.texto !== 'string' || o.texto.length > 4000)) throw new DnaErro(400, `${secao}.texto inválido.`);
      alvo.texto = o.texto as string | null;
    }
    if ('regras' in o) {
      const r = o.regras;
      if (r !== null && (!Array.isArray(r) || r.length > 50 || r.some(x => typeof x !== 'string' || !x.trim() || x.length > 500))) throw new DnaErro(400, `${secao}.regras inválido.`);
      alvo.regras = r === null ? null : (r as string[]).map(x => x.trim());
    }
    if ('parametros' in o) {
      const p = o.parametros;
      if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).length > 50) throw new DnaErro(400, `${secao}.parametros inválido.`);
      alvo.parametros = {};
      for (const [k, v] of Object.entries(p)) {
        if (!CHAVE.test(k)) throw new DnaErro(400, `Nome de parâmetro inválido: ${k}.`);
        if (v !== null && !valorDeParametroValido(v)) throw new DnaErro(400, `${secao}.parametros.${k} inválido.`);
        alvo.parametros[k] = v as ValorParametro | null;
      }
    }
    saida[secao as SecaoDna] = alvo;
  }
  if (!Object.keys(saida).length) throw new DnaErro(400, 'Nenhuma mudança enviada.');
  return saida;
}

export function aplicarMudancas(base: SecoesDna, m: Mudancas): SecoesDna {
  const novo: SecoesDna = JSON.parse(JSON.stringify(base));
  for (const [secao, c] of Object.entries(m) as [SecaoDna, NonNullable<Mudancas[SecaoDna]>][]) {
    const atual: SecaoConteudo = novo[secao] ?? {};
    if ('texto' in c) { if (c.texto === null || c.texto === undefined || c.texto === '') delete atual.texto; else atual.texto = c.texto.trim(); }
    if ('regras' in c) { if (!c.regras?.length) delete atual.regras; else atual.regras = c.regras; }
    if (c.parametros) {
      const p = { ...(atual.parametros ?? {}) };
      for (const [k, v] of Object.entries(c.parametros)) { if (v === null) delete p[k]; else p[k] = v; }
      if (Object.keys(p).length) atual.parametros = p; else delete atual.parametros;
    }
    if (Object.keys(atual).length) novo[secao] = atual; else delete novo[secao];
  }
  return novo;
}

const plano = (v: unknown): ValorParametro | undefined => {
  if (typeof v === 'string') return v.slice(0, 1000);
  if (typeof v === 'number' && Number.isFinite(v) || typeof v === 'boolean') return v;
  if (Array.isArray(v)) return v.map(x => typeof x === 'string' ? x.slice(0, 300) : JSON.stringify(x).slice(0, 300)).slice(0, 50);
  if (v && typeof v === 'object') return JSON.stringify(v).slice(0, 1000);
  return undefined;
};
const lista = (v: unknown): string[] | undefined => { const p = plano(v); return Array.isArray(p) ? p : typeof p === 'string' ? [p] : undefined; };

/** Visão somente leitura do `canal-dna.json` legado (Jardim Vertical) no schema do MORPH. Não é uma versão: nada é gravado. */
export function dnaLegado(raw: Record<string, unknown>): SecoesDna {
  const o = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
  const ed = o(raw.editorial), voz = o(raw.voice), vis = o(raw.visual), mo = o(raw.motion), au = o(raw.audio), cta = o(raw.cta);
  const s: SecoesDna = {};
  const poe = (secao: SecaoDna, c: { texto?: unknown; regras?: unknown; parametros?: Record<string, unknown> }) => {
    const alvo: SecaoConteudo = {};
    const t = typeof c.texto === 'string' ? c.texto.slice(0, 4000) : undefined;
    if (t) alvo.texto = t;
    const r = c.regras === undefined ? undefined : lista(c.regras);
    if (r?.length) alvo.regras = r;
    const ps: Record<string, ValorParametro> = {};
    for (const [k, v] of Object.entries(c.parametros ?? {})) { const p = plano(v); if (p !== undefined && CHAVE.test(k)) ps[k] = p; }
    if (Object.keys(ps).length) alvo.parametros = ps;
    if (Object.keys(alvo).length) s[secao] = alvo;
  };
  poe('marca', { texto: raw.name, parametros: { status: raw.status, prefixo_episodio: raw.episode_prefix } });
  poe('identidade_editorial', { texto: ed.promise, regras: ed.prohibitions });
  poe('publico', { texto: ed.audience });
  poe('tom', { regras: ed.tone });
  poe('estruturas_narrativas', { regras: ed.narrative_structures });
  poe('identidade_vocal', { texto: voz.persona, parametros: { provedor: voz.provider, estado: voz.status, configuracao: voz.config } });
  poe('estilos_visuais', { parametros: { fotografia: vis.photography, ilustracao: vis.illustration, categorias_de_cena: vis.scene_categories } });
  poe('cores', { parametros: { paleta: vis.palette } });
  poe('tipografia', { parametros: { fonte: vis.typography } });
  poe('composicao', { regras: vis.composition_rules, parametros: { max_mesma_categoria_seguida: vis.max_same_category_in_a_row, area_segura: vis.safe_area, rostos: vis.faces } });
  poe('motion', { regras: mo.rules, parametros: { camera_permitida: mo.allowed_camera, templates: mo.preferred_templates } });
  poe('sound_design', { regras: au.rules, parametros: { lufs: au.loudness_lufs, pico_verdadeiro_max: au.true_peak_max_dbtp, lra: au.lra_lu, musica: au.music } });
  poe('estrategia_comercial', { texto: cta.pattern, regras: cta.prohibitions, parametros: { quantidade: cta.count, produto: cta.product } });
  poe('workflow', { regras: raw.qa_rules });
  return s;
}

export interface DnaAtual {
  canalId: string;
  origem: 'morph' | 'legado';
  somenteLeitura: boolean;
  versao: number;
  hash: string | null;
  secoes: SecoesDna;
  aprovadoPor: string | null;
}
interface Linha { id: string; canal_id: string; base_versao: number; mudancas: string; origem: OrigemDna; fonte: string; proposto_por: string; estado: string; criado_em: string; decidido_por: string | null; decidido_em: string | null; motivo: string | null; versao_resultante: number | null }
export interface RascunhoDna {
  id: string; canalId: string; baseVersao: number; mudancas: Mudancas; camposAlterados: string[]; origem: OrigemDna; fonte: string; propostoPor: string;
  estado: 'aberto' | 'aprovado' | 'rejeitado'; criadoEm: string; decididoPor: string | null; decididoEm: string | null; motivo: string | null; versaoResultante: number | null;
}

/**
 * Channel DNA versionado (OCE-57). Cada versão é um arquivo imutável no TARS-BRAIN (`canal/dna/dna-vNNNN.json`, com hash);
 * `canal/dna/vigente.json` aponta a vigente. Mudanças propostas por feedback ficam em rascunho (SQLite) e só viram versão
 * com aprovação explícita de uma pessoa (`autor` + `confirmado: true`); nada é registrado automaticamente em nome de ninguém.
 */
export class DnaDosCanais {
  private readonly trancas = new Trancas();

  constructor(private readonly brain: PortaBrain, private readonly db: DatabaseSync, private readonly canais: Canais, private readonly execucao: Execucao) {
    db.exec(`CREATE TABLE IF NOT EXISTS morph_dna_rascunhos (
      id TEXT PRIMARY KEY, canal_id TEXT NOT NULL, base_versao INTEGER NOT NULL, mudancas TEXT NOT NULL, origem TEXT NOT NULL, fonte TEXT NOT NULL,
      proposto_por TEXT NOT NULL, estado TEXT NOT NULL, criado_em TEXT NOT NULL, decidido_por TEXT, decidido_em TEXT, motivo TEXT, versao_resultante INTEGER);
      CREATE TABLE IF NOT EXISTS morph_dna_usos (
      execucao_id TEXT PRIMARY KEY, canal_id TEXT NOT NULL, video_id TEXT NOT NULL, etapa TEXT NOT NULL, versao INTEGER NOT NULL, hash TEXT NOT NULL,
      campos TEXT NOT NULL, criado_em TEXT NOT NULL)`);
  }

  private async pasta(canalId: string): Promise<{ dir: string; legado: boolean }> {
    const { pasta, canal } = await this.canais.exigirLocalizar(canalId);
    return { dir: `${RAIZ}/${pasta}/canal`, legado: canal.origem === 'legado' };
  }

  private async lerVersao(dir: string, n: number): Promise<(VersaoDna & { integra: boolean }) | null> {
    const v = await this.brain.lerJson(`${dir}/dna/${vNNNN(n)}`) as VersaoDna | null;
    if (!v) return null;
    const { hash, ...resto } = v;
    return { ...v, integra: sha256(canonico(resto)) === hash };
  }

  async atual(canalId: string): Promise<DnaAtual> {
    const { dir, legado } = await this.pasta(canalId);
    if (legado) {
      const raw = await this.brain.lerJson(`${dir}/canal-dna.json`) as Record<string, unknown> | null;
      return { canalId, origem: 'legado', somenteLeitura: true, versao: 0, hash: null, secoes: raw ? dnaLegado(raw) : {}, aprovadoPor: null };
    }
    const vig = await this.brain.lerJson(`${dir}/dna/vigente.json`) as { versao: number } | null;
    if (!vig) return { canalId, origem: 'morph', somenteLeitura: false, versao: 0, hash: null, secoes: {}, aprovadoPor: null };
    const v = await this.lerVersao(dir, vig.versao);
    if (!v || !v.integra) throw new DnaErro(409, 'A versão vigente do DNA não confere com o próprio hash.', 'DNA_ADULTERADO');
    return { canalId, origem: 'morph', somenteLeitura: false, versao: v.versao, hash: v.hash, secoes: v.secoes, aprovadoPor: v.aprovadoPor };
  }

  async versoes(canalId: string): Promise<{ vigente: number; versoes: Omit<VersaoDna & { integra: boolean }, 'secoes'>[] }> {
    const { dir, legado } = await this.pasta(canalId);
    if (legado) return { vigente: 0, versoes: [] };
    const vig = await this.brain.lerJson(`${dir}/dna/vigente.json`) as { versao: number } | null;
    const saida: Omit<VersaoDna & { integra: boolean }, 'secoes'>[] = [];
    for (let n = 1; n < 10000; n++) {
      const v = await this.lerVersao(dir, n);
      if (!v) break;
      const { secoes: _s, ...meta } = v;
      saida.push(meta);
    }
    return { vigente: vig?.versao ?? 0, versoes: saida };
  }

  async versao(canalId: string, n: number): Promise<VersaoDna & { integra: boolean }> {
    const { dir } = await this.pasta(canalId);
    const v = Number.isInteger(n) && n >= 1 ? await this.lerVersao(dir, n) : null;
    if (!v) throw new DnaErro(404, 'Versão de DNA indisponível.');
    return v;
  }

  private gravarVersao(canalId: string, base: number, secoes: SecoesDna, meta: { origem: OrigemDna; aprovadoPor: string; nota: string }): Promise<VersaoDna> {
    return this.trancas.com(`dna:${canalId}`, () => this.gravarVersaoTrancada(canalId, base, secoes, meta));
  }

  /** Só chamar com a tranca `dna:<canal>` já em mãos (a trava não é reentrante). */
  private async gravarVersaoTrancada(canalId: string, base: number, secoes: SecoesDna, meta: { origem: OrigemDna; aprovadoPor: string; nota: string }): Promise<VersaoDna> {
    {
      const { dir, legado } = await this.pasta(canalId);
      if (legado) throw new DnaErro(409, 'Canal legado: DNA somente leitura até a migração do Jardim Vertical (OCE-76).', 'SOMENTE_LEITURA');
      const atual = await this.atual(canalId);
      if (atual.versao !== base) throw new DnaErro(409, 'O DNA vigente mudou: releia e envie a versão atual.', 'BASE_DESATUALIZADA');
      const alterados = camposAlterados(atual.secoes, secoes);
      if (!alterados.length) throw new DnaErro(400, 'As mudanças não alteram o DNA vigente.');
      let n = atual.versao + 1;
      for (;;) {
        const registro: Omit<VersaoDna, 'hash'> = {
          contract: 'morph-dna', schema_version: 1, channel_id: canalId, versao: n, parentVersao: atual.versao || null, origem: meta.origem,
          aprovadoPor: meta.aprovadoPor, criadoEm: new Date().toISOString(), nota: meta.nota, camposAlterados: alterados, secoes,
        };
        const completo: VersaoDna = { ...registro, hash: sha256(canonico(registro)) };
        try { await this.brain.escreverJson(`${dir}/dna/${vNNNN(n)}`, completo, { criar: true }); } catch (e) {
          if (e instanceof BrainConflito) { n++; continue; } // versão órfã de uma queda anterior: não sobrescreve, usa a próxima
          throw e;
        }
        await this.brain.escreverJson(`${dir}/dna/vigente.json`, { contract: 'morph-dna-vigente', channel_id: canalId, versao: n, hash: completo.hash, atualizadoEm: completo.criadoEm });
        return completo;
      }
    }
  }

  /** Edição manual direta: só por uma pessoa nomeada, com confirmação. Feedback e IA passam pelo rascunho. */
  async criarVersao(canalId: string, corpo: Record<string, unknown>): Promise<VersaoDna> {
    const origem = corpo.origem === undefined ? 'MANUAL' : corpo.origem;
    if (origem !== 'MANUAL' && origem !== 'IMPORTACAO') throw new DnaErro(400, 'Mudança vinda de feedback ou IA entra por rascunho e aprovação (POST dna/rascunhos).');
    const autor = validarAutor(corpo.autor);
    if (corpo.confirmado !== true) throw new DnaErro(400, 'Confirme explicitamente (confirmado: true).');
    if (typeof corpo.baseVersao !== 'number') throw new DnaErro(400, 'Informe baseVersao.');
    const mudancas = validarMudancas(corpo.mudancas);
    const atual = await this.atual(canalId);
    return this.gravarVersao(canalId, corpo.baseVersao, aplicarMudancas(atual.secoes, mudancas), { origem, aprovadoPor: autor, nota: typeof corpo.nota === 'string' ? corpo.nota.slice(0, 500) : '' });
  }

  // ---- Rascunhos (propostas) ----

  private rascunhoDe(l: Linha, atual: SecoesDna): RascunhoDna {
    const mudancas = JSON.parse(l.mudancas) as Mudancas;
    return {
      id: l.id, canalId: l.canal_id, baseVersao: l.base_versao, mudancas, camposAlterados: camposAlterados(atual, aplicarMudancas(atual, mudancas)), origem: l.origem, fonte: l.fonte,
      propostoPor: l.proposto_por, estado: l.estado as RascunhoDna['estado'], criadoEm: l.criado_em, decididoPor: l.decidido_por, decididoEm: l.decidido_em, motivo: l.motivo, versaoResultante: l.versao_resultante,
    };
  }

  private linha(canalId: string, id: string): Linha {
    const l = this.db.prepare('SELECT * FROM morph_dna_rascunhos WHERE id = ? AND canal_id = ?').get(id, canalId) as Linha | undefined;
    if (!l) throw new DnaErro(404, 'Rascunho de DNA indisponível.');
    return l;
  }

  /** Proposta (por feedback, IA ou pessoa): fica em rascunho, nunca vigente. Quem propõe pode ser um agente; quem aprova é uma pessoa. */
  async propor(canalId: string, corpo: Record<string, unknown>): Promise<RascunhoDna> {
    const atual = await this.atual(canalId);
    if (atual.somenteLeitura) throw new DnaErro(409, 'Canal legado: DNA somente leitura até a migração do Jardim Vertical (OCE-76).', 'SOMENTE_LEITURA');
    const origem = corpo.origem === undefined ? 'FEEDBACK' : corpo.origem;
    if (origem !== 'FEEDBACK' && origem !== 'MANUAL' && origem !== 'IMPORTACAO') throw new DnaErro(400, 'origem inválida.');
    if (typeof corpo.baseVersao !== 'number' || corpo.baseVersao !== atual.versao) throw new DnaErro(409, 'O DNA vigente mudou: releia e proponha sobre a versão atual.', 'BASE_DESATUALIZADA');
    const mudancas = validarMudancas(corpo.mudancas);
    if (!camposAlterados(atual.secoes, aplicarMudancas(atual.secoes, mudancas)).length) throw new DnaErro(400, 'As mudanças não alteram o DNA vigente.');
    const propostoPor = typeof corpo.propostoPor === 'string' && corpo.propostoPor.trim() ? corpo.propostoPor.trim().slice(0, 80) : 'desconhecido';
    const fonte = typeof corpo.fonte === 'string' ? corpo.fonte.slice(0, 1000) : '';
    const id = randomUUID();
    this.db.prepare("INSERT INTO morph_dna_rascunhos (id, canal_id, base_versao, mudancas, origem, fonte, proposto_por, estado, criado_em) VALUES (?,?,?,?,?,?,?,'aberto',?)")
      .run(id, canalId, atual.versao, JSON.stringify(mudancas), origem, fonte, propostoPor, new Date().toISOString());
    return this.rascunhoDe(this.linha(canalId, id), atual.secoes);
  }

  async rascunho(canalId: string, id: string): Promise<RascunhoDna> {
    return this.rascunhoDe(this.linha(canalId, id), (await this.atual(canalId)).secoes);
  }

  async rascunhos(canalId: string): Promise<RascunhoDna[]> {
    const atual = await this.atual(canalId);
    const ls = this.db.prepare('SELECT * FROM morph_dna_rascunhos WHERE canal_id = ? ORDER BY criado_em, id').all(canalId) as unknown as Linha[];
    return ls.map(l => this.rascunhoDe(l, atual.secoes));
  }

  /** Aprovação: só com `autor` (pessoa) e `confirmado: true`; a base precisa ser a vigente. É o único caminho de um rascunho até uma versão. */
  async aprovar(canalId: string, id: string, corpo: Record<string, unknown>): Promise<{ rascunho: RascunhoDna; versao: VersaoDna }> {
    const autor = validarAutor(corpo.autor);
    if (corpo.confirmado !== true) throw new DnaErro(400, 'Confirme explicitamente (confirmado: true).');
    this.linha(canalId, id);
    // Estado, escrita da versão e transição do rascunho numa só seção crítica: aprovar e rejeitar o mesmo rascunho nunca se cruzam.
    const versao = await this.trancas.com(`dna:${canalId}`, async () => {
      const l = this.linha(canalId, id);
      if (l.estado !== 'aberto') throw new DnaErro(409, 'O rascunho já foi decidido.');
      const atual = await this.atual(canalId);
      const nova = await this.gravarVersaoTrancada(canalId, l.base_versao, aplicarMudancas(atual.secoes, JSON.parse(l.mudancas) as Mudancas), {
        origem: l.origem, aprovadoPor: autor, nota: `Rascunho ${id}${l.fonte ? `: ${l.fonte}` : ''}`.slice(0, 500),
      });
      this.db.prepare("UPDATE morph_dna_rascunhos SET estado = 'aprovado', decidido_por = ?, decidido_em = ?, versao_resultante = ? WHERE id = ? AND estado = 'aberto'").run(autor, new Date().toISOString(), nova.versao, id);
      return nova;
    });
    return { rascunho: await this.rascunho(canalId, id), versao };
  }

  async rejeitar(canalId: string, id: string, corpo: Record<string, unknown>): Promise<RascunhoDna> {
    const autor = validarAutor(corpo.autor);
    if (corpo.confirmado !== true) throw new DnaErro(400, 'Confirme explicitamente (confirmado: true).');
    this.linha(canalId, id);
    // Mesma trava da aprovação: decisões do mesmo rascunho (ou do mesmo DNA) nunca se cruzam.
    await this.trancas.com(`dna:${canalId}`, async () => {
      const r = this.db.prepare("UPDATE morph_dna_rascunhos SET estado = 'rejeitado', decidido_por = ?, decidido_em = ?, motivo = ? WHERE id = ? AND canal_id = ? AND estado = 'aberto'")
        .run(autor, new Date().toISOString(), typeof corpo.motivo === 'string' ? corpo.motivo.slice(0, 500) : null, id, canalId);
      if (Number(r.changes) !== 1) throw new DnaErro(409, 'O rascunho já foi decidido.');
    });
    return this.rascunho(canalId, id);
  }

  // ---- Compilador e uso por etapa ----

  etapas(): { etapa: EtapaDna; secoes: readonly SecaoDna[] }[] {
    return (Object.keys(etapasDna) as EtapaDna[]).map(etapa => ({ etapa, secoes: etapasDna[etapa] }));
  }

  async compilar(canalId: string, etapa: string, versao?: number): Promise<DnaCompilado & { origem: 'morph' | 'legado' }> {
    if (!etapaDnaValida(etapa)) throw new DnaErro(404, 'Etapa desconhecida.');
    const atual = await this.atual(canalId);
    if (versao === undefined || versao === atual.versao) return { ...compilarDna(atual.secoes, etapa, atual.versao), origem: atual.origem };
    const v = await this.versao(canalId, versao);
    if (!v.integra) throw new DnaErro(409, 'A versão pedida não confere com o próprio hash.', 'DNA_ADULTERADO');
    return { ...compilarDna(v.secoes, etapa, v.versao), origem: 'morph' };
  }

  /**
   * Roda a etapa pela Execution port com o DNA vigente compilado no handoff e registra a versão usada na execução.
   * Se a execução já estava aberta, ela mantém o registro original (o handoff que saiu é o que vale).
   */
  async executarEtapa(canalId: string, etapa: string, pedido: PedidoDeEtapa): Promise<{ execucao: StatusExecucao; dna: { versao: number; hash: string; campos: string[] } }> {
    if (!etapaDnaValida(etapa)) throw new DnaErro(404, 'Etapa desconhecida.');
    const atual = await this.atual(canalId);
    if (atual.somenteLeitura) throw new DnaErro(409, 'Canal legado: migre o DNA antes de executar etapas (OCE-76).', 'SOMENTE_LEITURA');
    if (atual.versao < 1) throw new DnaErro(409, 'O canal ainda não tem DNA vigente.', 'SEM_DNA');
    const c = compilarDna(atual.secoes, etapa, atual.versao);
    const parametros = Object.entries(c.parametros).map(([k, p]) => `${k}=${Array.isArray(p.valor) ? p.valor.join('|') : String(p.valor)}`).join('; ');
    const bloco = `DNA do canal v${c.dnaVersao} (${c.dnaHash.slice(0, 12)})${parametros ? `\nParâmetros: ${parametros}` : ''}${c.prompt ? `\n${c.prompt}` : ''}`.slice(0, 6000);
    // O uso é gravado na reserva da execução, antes do handoff: nunca há execução real sem versão/hash registrados.
    let reservada: string | null = null;
    let execucao: StatusExecucao;
    try {
      execucao = await this.execucao.run({ ...pedido, etapa, handoff: { ...pedido.handoff, delta: `${pedido.handoff.delta}\n\n${bloco}` } }, ref => {
        reservada = ref.id;
        this.db.prepare('INSERT OR IGNORE INTO morph_dna_usos (execucao_id, canal_id, video_id, etapa, versao, hash, campos, criado_em) VALUES (?,?,?,?,?,?,?,?)')
          .run(ref.id, canalId, pedido.videoId, etapa, c.dnaVersao, c.dnaHash, JSON.stringify(c.campos.map(x => x.caminho)), new Date().toISOString());
      });
    } catch (erro) {
      // Handoff recusado: a reserva some, o uso também.
      if (reservada) this.db.prepare('DELETE FROM morph_dna_usos WHERE execucao_id = ?').run(reservada);
      throw erro;
    }
    const uso = this.db.prepare('SELECT versao, hash, campos FROM morph_dna_usos WHERE execucao_id = ?').get(execucao.ref.id) as { versao: number; hash: string; campos: string };
    return { execucao, dna: { versao: uso.versao, hash: uso.hash, campos: JSON.parse(uso.campos) as string[] } };
  }

  usos(canalId: string, videoId?: string): { execucaoId: string; videoId: string; etapa: string; versao: number; hash: string; campos: string[]; criadoEm: string }[] {
    const ls = (videoId
      ? this.db.prepare('SELECT * FROM morph_dna_usos WHERE canal_id = ? AND video_id = ? ORDER BY criado_em, execucao_id').all(canalId, videoId)
      : this.db.prepare('SELECT * FROM morph_dna_usos WHERE canal_id = ? ORDER BY criado_em, execucao_id').all(canalId)) as { execucao_id: string; video_id: string; etapa: string; versao: number; hash: string; campos: string; criado_em: string }[];
    return ls.map(u => ({ execucaoId: u.execucao_id, videoId: u.video_id, etapa: u.etapa, versao: u.versao, hash: u.hash, campos: JSON.parse(u.campos) as string[], criadoEm: u.criado_em }));
  }
}
