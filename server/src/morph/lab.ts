import { createHash, randomBytes } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import type { DatabaseSync } from 'node:sqlite';
import {
  categoriasLab, contratoLab, versaoSchemaLab,
  type CategoriaLab, type ComparacaoLab, type ExecucaoLab, type ExperimentoLab, type FeedbackLab, type PromocaoLab, type SaidaLab, type VersaoLab,
} from '../../../shared/morph-lab.js';
import type { EntradaBiblioteca, JsonValor, TipoBiblioteca } from '../../../shared/morph-biblioteca.js';
import type { PedidoDeEtapa, StatusExecucao } from '../../../shared/morph-execucao.js';
import { resolverSeguro } from './arquivos-seguranca.js';
import { motivoDeExclusao } from './biblioteca/escopo.js';
import { BrainConflito, type PortaBrain } from './brain-port.js';
import { canonico, sha256 } from './dna-compilador.js';
import { instalarBlobExclusivo } from './revisoes.js';
import type { Aprendizado, Evidencia, TipoAprendizado } from './memoria.js';

/**
 * Studio Lab (OCE-65): experimentos fora de qualquer canal. Cada experimento tem versões imutáveis (parâmetros, entradas da
 * Creative Library, instrução e hash), execuções reproduzíveis pela Execution port, saídas guardadas por hash e feedback que
 * entra na memória criativa no escopo de estilo, sem canal. Nada aqui escreve em pasta de canal nem em tabela de produção:
 * o Lab grava só em `04-memoria/morph/lab/` e em tabelas `morph_lab_*`. Promover ao catálogo oficial exige a identidade
 * autenticada de um aprovador configurado, a versão exata (id e hash) e confirmação explícita; sem identidade fica fechado.
 */
export class LabErro extends Error {
  constructor(readonly status: number, mensagem: string, readonly codigo?: string, readonly extra?: Record<string, unknown>) { super(mensagem); }
}

const RAIZ = '04-memoria/morph/lab';
const ID = /^lab-\d{4,}$/;
const ESTILO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const AUTOR = /^[\p{L}\p{N}][\p{L}\p{N} ._@-]{0,59}$/u;
const LOGIN_AUTENTICADO = /^[a-z0-9][a-z0-9._@-]{1,63}$/i;
const SHA = /^[a-f0-9]{64}$/;
const CHAVES_VERSAO = new Set(['contract', 'schema_version', 'experimento', 'n', 'deN', 'parametros', 'entradas', 'instrucao', 'criadoPor', 'criadoEm', 'hash']);
const NOME_SAIDA = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,79}$/u;
const LIMITE_SAIDA = 40_000;
/** Chaves que ligariam o experimento a um canal ou a uma produção: proibidas em qualquer lugar do corpo. */
const CHAVES_DE_CANAL = new Set(['canal', 'canalid', 'canal_id', 'episodio', 'producao', 'videoid', 'video_id']);
const FABLE = /fable/i;
const agora = () => new Date().toISOString();

const tipoDaCategoria: Record<CategoriaLab, TipoBiblioteca> = {
  motion: 'template', estilo: 'estilo', voz: 'componente', roteiro: 'tipo_roteiro', componente: 'componente',
  composicao: 'template', efeito: 'efeito', sound_design: 'musica', motor: 'componente', render: 'componente',
};

export interface PortaExecucaoLab { run(pedido: PedidoDeEtapa): Promise<StatusExecucao> }
export interface BibliotecaLab {
  obter(id: string): EntradaBiblioteca;
  promoverDoLab(entrada: EntradaBiblioteca, por: string): EntradaBiblioteca;
  carregar(): void;
}
export interface MemoriaLab {
  registrarFeedbackLab(d: { estilo: string; autor: string; texto: string; tipo?: TipoAprendizado; evidencia: Evidencia; chave: string }): Promise<Aprendizado>;
  listarFeedbackLab(estiloId: string, incluirInativos?: boolean): Promise<{ escopo: { tipo: 'estilo'; estilo: string }; aprendizados: Aprendizado[] }>;
}
export interface OpcoesLab { aprovadores?: () => string[]; raiz: () => string }

function proibirCanalEFable(valor: unknown, caminho = 'corpo', nivel = 0): void {
  if (nivel > 12 || valor === null || typeof valor !== 'object') return;
  if (Array.isArray(valor)) { for (const v of valor) proibirCanalEFable(v, caminho, nivel + 1); return; }
  for (const [k, v] of Object.entries(valor)) {
    if (CHAVES_DE_CANAL.has(k.toLowerCase())) throw new LabErro(400, `O Lab não tem canal nem produção: "${caminho}.${k}" não é aceito.`, 'CANAL_PROIBIDO');
    if (/^(modelo|model|provedor|provider)$/i.test(k) && typeof v === 'string' && FABLE.test(v)) {
      throw new LabErro(422, 'Fable não é usado no MORPH (regra vigente).', 'MODELO_PROIBIDO');
    }
    proibirCanalEFable(v, `${caminho}.${k}`, nivel + 1);
  }
}

const texto = (v: unknown, nome: string, max: number, obrigatorio = true): string => {
  if (v === undefined && !obrigatorio) return '';
  if (typeof v !== 'string' || (obrigatorio && !v.trim()) || v.length > max) throw new LabErro(400, `${nome}: texto de 1 a ${max} caracteres.`);
  return v.trim();
};

export class StudioLab {
  private readonly filas = new Map<string, Promise<unknown>>();

  constructor(private readonly db: DatabaseSync, private readonly brain: PortaBrain, private readonly execucao: PortaExecucaoLab,
    private readonly biblioteca: BibliotecaLab, private readonly memoria: MemoriaLab, private readonly opcoes: OpcoesLab) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS morph_lab_experimentos (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, titulo TEXT NOT NULL, categoria TEXT NOT NULL, estilo TEXT NOT NULL, criado_por TEXT NOT NULL, criado_em TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_lab_versoes (experimento TEXT NOT NULL, n INTEGER NOT NULL, hash TEXT NOT NULL, criado_por TEXT NOT NULL, criado_em TEXT NOT NULL, PRIMARY KEY (experimento, n));
      CREATE TABLE IF NOT EXISTS morph_lab_versoes_recuperadas (experimento TEXT PRIMARY KEY, n INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_lab_execucoes (id TEXT PRIMARY KEY, experimento TEXT NOT NULL, n INTEGER NOT NULL, versao_hash TEXT NOT NULL, execucao_id TEXT NOT NULL, original INTEGER NOT NULL, criado_por TEXT NOT NULL, criado_em TEXT NOT NULL);
      CREATE UNIQUE INDEX IF NOT EXISTS morph_lab_execucao_original ON morph_lab_execucoes (experimento, n) WHERE original = 1;
      CREATE TABLE IF NOT EXISTS morph_lab_saidas (execucao TEXT NOT NULL, nome TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL, criado_por TEXT NOT NULL, criado_em TEXT NOT NULL, PRIMARY KEY (execucao, nome));
      CREATE TABLE IF NOT EXISTS morph_lab_feedback (id TEXT PRIMARY KEY, experimento TEXT NOT NULL, n INTEGER NOT NULL, versao_hash TEXT NOT NULL, texto TEXT NOT NULL, autor TEXT NOT NULL, criado_em TEXT NOT NULL, aprendizado_id TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_lab_promocoes (experimento TEXT NOT NULL, n INTEGER NOT NULL, versao_hash TEXT NOT NULL, item_biblioteca TEXT NOT NULL, promovido_por TEXT NOT NULL, promovido_em TEXT NOT NULL, nota TEXT NOT NULL, PRIMARY KEY (experimento, n));
    `);
  }

  private serializar<T>(chave: string, fn: () => Promise<T>): Promise<T> {
    const anterior = this.filas.get(chave) ?? Promise.resolve();
    const atual = anterior.catch(() => undefined).then(fn);
    this.filas.set(chave, atual);
    void atual.finally(() => { if (this.filas.get(chave) === atual) this.filas.delete(chave); }).catch(() => undefined);
    return atual;
  }

  /**
   * Para operações sem aprovação (criar experimento/versão, reproduzir, registrar saída e feedback): quando o pedido vem pela
   * origem pública autenticada, vale a identidade (e um `autor` divergente é recusado); em loopback (ex.: worker registrando saída),
   * exige `autor` explícito no corpo, sem atribuir nada a ninguém por padrão. Promoção nunca usa este método: exige identidade.
   */
  private autor(identidade: string | null, corpo?: Record<string, unknown>): string {
    if (identidade) {
      if (corpo?.autor !== undefined && String(corpo.autor).toLowerCase() !== identidade.toLowerCase()) {
        throw new LabErro(403, 'O autor informado não é o da identidade autenticada.', 'IDENTIDADE_DIVERGENTE');
      }
      return identidade;
    }
    if (typeof corpo?.autor !== 'string' || !AUTOR.test(corpo.autor)) {
      throw new LabErro(400, 'Informe autor. Nada é atribuído a ninguém por padrão.', 'AUTOR_INVALIDO');
    }
    return corpo.autor;
  }

  private id(v: string): string {
    if (!ID.test(v)) throw new LabErro(400, 'Id de experimento inválido.');
    return v;
  }
  private arquivoExp = (id: string) => `${RAIZ}/experimentos/${id}/experimento.json`;
  private arquivoVersao = (id: string, n: number) => `${RAIZ}/experimentos/${id}/versoes/v${n}.json`;

  // ---------- experimentos ----------
  criarExperimento(corpo: Record<string, unknown>, identidade: string | null): Promise<ExperimentoLab> {
    const por = this.autor(identidade, corpo);
    proibirCanalEFable(corpo);
    const titulo = texto(corpo.titulo, 'titulo', 120);
    if (!categoriasLab.includes(corpo.categoria as CategoriaLab)) throw new LabErro(400, `categoria: ${categoriasLab.join(', ')}.`, 'CATEGORIA_INVALIDA');
    const nota = texto(corpo.nota, 'nota', 1000, false);
    const estiloInformado = corpo.estilo === undefined ? null : String(corpo.estilo);
    if (estiloInformado !== null && !ESTILO.test(estiloInformado)) throw new LabErro(400, 'estilo inválido.');
    const excluido = motivoDeExclusao(titulo, estiloInformado ?? '');
    if (excluido) throw new LabErro(422, `Escopo excluído do MORPH: ${excluido}.`, 'ESCOPO_EXCLUIDO');
    return this.serializar('experimentos', async () => {
      const em = agora();
      // O id sai do contador do SQLite (atômico); o arquivo no TARS-BRAIN é criado sem sobrescrever.
      const seq = Number(this.db.prepare('INSERT INTO morph_lab_experimentos (id, titulo, categoria, estilo, criado_por, criado_em) VALUES (?, ?, ?, ?, ?, ?)')
        .run(`pendente-${randomBytes(6).toString('hex')}`, titulo, corpo.categoria as string, '-', por, em).lastInsertRowid);
      const id = `lab-${String(seq).padStart(4, '0')}`;
      const exp: ExperimentoLab = { contract: contratoLab, schema_version: versaoSchemaLab, id, titulo, categoria: corpo.categoria as CategoriaLab, estilo: estiloInformado ?? id, nota, criadoPor: por, criadoEm: em };
      try {
        await this.brain.escreverJson(this.arquivoExp(id), exp, { criar: true });
      } catch (e) {
        this.db.prepare('DELETE FROM morph_lab_experimentos WHERE seq = ?').run(seq);
        throw e;
      }
      this.db.prepare('UPDATE morph_lab_experimentos SET id = ?, estilo = ? WHERE seq = ?').run(id, exp.estilo, seq);
      return exp;
    });
  }

  listarExperimentos(): { experimentos: Pick<ExperimentoLab, 'id' | 'titulo' | 'categoria' | 'estilo' | 'criadoPor' | 'criadoEm'>[] } {
    const linhas = this.db.prepare("SELECT id, titulo, categoria, estilo, criado_por, criado_em FROM morph_lab_experimentos WHERE id LIKE 'lab-%' ORDER BY seq").all() as Record<string, string>[];
    return { experimentos: linhas.map(l => ({ id: l.id!, titulo: l.titulo!, categoria: l.categoria as CategoriaLab, estilo: l.estilo!, criadoPor: l.criado_por!, criadoEm: l.criado_em! })) };
  }

  private async experimento(id: string): Promise<ExperimentoLab> {
    this.id(id);
    const e = await this.brain.lerJson(this.arquivoExp(id)) as ExperimentoLab | null;
    if (!e || e.contract !== contratoLab || e.id !== id) throw new LabErro(404, 'Experimento indisponível.');
    return e;
  }

  async obterExperimento(id: string) {
    const experimento = await this.experimento(id);
    return this.serializar(`exp:${id}`, async () => {
      await this.reconciliarVersoesTrancado(id);
      const versoes = this.db.prepare('SELECT n, hash, criado_por, criado_em FROM morph_lab_versoes WHERE experimento = ? ORDER BY n').all(id) as { n: number; hash: string; criado_por: string; criado_em: string }[];
      const promocoes = this.db.prepare('SELECT * FROM morph_lab_promocoes WHERE experimento = ? ORDER BY n').all(id) as Record<string, unknown>[];
      return {
        experimento,
        versoes: versoes.map(v => ({ n: v.n, hash: v.hash, criadoPor: v.criado_por, criadoEm: v.criado_em })),
        promocoes: promocoes.map(p => this.promocaoDe(p)),
      };
    });
  }

  // ---------- versões ----------
  private hashDaVersao(v: Omit<VersaoLab, 'hash'>): string { return sha256(canonico(v)); }

  private versaoIntegraEmDisco(idExp: string, n: number, bruto: unknown): VersaoLab | null {
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
    const o = bruto as Record<string, unknown>;
    const chaves = Object.keys(o);
    if (chaves.length !== CHAVES_VERSAO.size || chaves.some(k => !CHAVES_VERSAO.has(k))) return null;
    if (o.contract !== contratoLab || o.schema_version !== versaoSchemaLab || o.experimento !== idExp || o.n !== n) return null;
    if (o.deN !== null && (typeof o.deN !== 'number' || !Number.isInteger(o.deN) || o.deN < 1 || o.deN >= n)) return null;
    if (!o.parametros || typeof o.parametros !== 'object' || Array.isArray(o.parametros)) return null;
    if (!Array.isArray(o.entradas) || o.entradas.length > 50 || o.entradas.some(e => {
      if (!e || typeof e !== 'object' || Array.isArray(e)) return true;
      const eo = e as Record<string, unknown>;
      return Object.keys(eo).length !== 2 || typeof eo.id !== 'string' || !eo.id || typeof eo.versao !== 'string' || !eo.versao;
    })) return null;
    if (new Set((o.entradas as { id: string }[]).map(e => e.id)).size !== o.entradas.length) return null;
    if (typeof o.instrucao !== 'string' || !o.instrucao.trim() || o.instrucao.length > 2000) return null;
    if (typeof o.criadoPor !== 'string' || (!AUTOR.test(o.criadoPor) && !LOGIN_AUTENTICADO.test(o.criadoPor))) return null;
    if (typeof o.criadoEm !== 'string' || !o.criadoEm || Number.isNaN(Date.parse(o.criadoEm))) return null;
    if (typeof o.hash !== 'string' || !SHA.test(o.hash)) return null;
    try { proibirCanalEFable({ parametros: o.parametros, instrucao: o.instrucao }); } catch { return null; }
    if (motivoDeExclusao(o.instrucao, JSON.stringify(o.parametros))) return null;
    const { hash, ...resto } = o as unknown as VersaoLab;
    if (this.hashDaVersao(resto) !== hash) return null;
    return o as unknown as VersaoLab;
  }

  /**
   * Reconcilia arquivos `vN.json` íntegros no TARS-BRAIN que ficaram sem linha em `morph_lab_versoes` após interrupção entre a
   * gravação do arquivo e a atualização do índice. Nunca sobrescreve versões, nunca altera hashes registrados e nunca apaga órfãos.
   * Só chamar dentro de `serializar('exp:' + idExp, ...)`.
   */
  private async reconciliarVersoesTrancado(idExp: string): Promise<void> {
    const exp = await this.brain.lerJson(this.arquivoExp(idExp)).catch(() => null) as ExperimentoLab | null;
    if (!exp || exp.contract !== contratoLab || exp.id !== idExp) return;
    const ultimaAntes = (this.db.prepare('SELECT MAX(n) AS n FROM morph_lab_versoes WHERE experimento = ?').get(idExp) as { n: number | null }).n ?? 0;
    const candidatos = new Set<number>();
    const raiz = this.opcoes.raiz();
    if (raiz) {
      try {
        const dir = await resolverSeguro(raiz, `${RAIZ}/experimentos/${idExp}/versoes`);
        for (const nome of await readdir(dir)) {
          const m = /^v([1-9]\d*)\.json$/.exec(nome);
          if (m) {
            const n = Number(m[1]);
            if (Number.isSafeInteger(n) && n > ultimaAntes) candidatos.add(n);
          }
        }
      } catch { /* pasta de versões ainda não existe */ }
    }
    for (let n = ultimaAntes + 1; n <= ultimaAntes + 64; n++) {
      if (candidatos.has(n)) continue;
      let bruto: unknown = null;
      try { bruto = await this.brain.lerJson(this.arquivoVersao(idExp, n)); } catch { bruto = null; }
      if (bruto === null) break;
      candidatos.add(n);
    }
    if (!candidatos.size) return;

    let maiorRecuperada = 0;
    for (const n of [...candidatos].sort((a, b) => a - b)) {
      let bruto: unknown;
      try { bruto = await this.brain.lerJson(this.arquivoVersao(idExp, n)); } catch { continue; }
      const v = this.versaoIntegraEmDisco(idExp, n, bruto);
      if (!v) continue;
      if (v.deN !== null && !this.db.prepare('SELECT 1 FROM morph_lab_versoes WHERE experimento = ? AND n = ?').get(idExp, v.deN)) continue;
      const info = this.db.prepare('INSERT OR IGNORE INTO morph_lab_versoes (experimento, n, hash, criado_por, criado_em) VALUES (?, ?, ?, ?, ?)')
        .run(idExp, v.n, v.hash, v.criadoPor, v.criadoEm);
      if (info.changes > 0 && v.n > maiorRecuperada) maiorRecuperada = v.n;
    }
    if (maiorRecuperada > 0) {
      this.db.prepare('INSERT OR REPLACE INTO morph_lab_versoes_recuperadas (experimento, n) VALUES (?, ?)').run(idExp, maiorRecuperada);
    }
  }

  private async lerVersaoConferida(idExp: string, n: number): Promise<VersaoLab | null> {
    const indice = this.db.prepare('SELECT hash FROM morph_lab_versoes WHERE experimento = ? AND n = ?').get(idExp, n) as { hash: string } | undefined;
    if (!indice) return null;
    const bruto = await this.brain.lerJson(this.arquivoVersao(idExp, n)).catch(() => null);
    const v = this.versaoIntegraEmDisco(idExp, n, bruto);
    return v && v.hash === indice.hash ? v : null;
  }

  criarVersao(idExp: string, corpo: Record<string, unknown>, identidade: string | null): Promise<VersaoLab> {
    const por = this.autor(identidade, corpo);
    proibirCanalEFable(corpo);
    const parametros = corpo.parametros ?? {};
    if (parametros === null || typeof parametros !== 'object' || Array.isArray(parametros)) throw new LabErro(400, 'parametros deve ser um objeto.');
    const instrucao = texto(corpo.instrucao, 'instrucao', 2000);
    const excluido = motivoDeExclusao(instrucao, JSON.stringify(parametros));
    if (excluido) throw new LabErro(422, `Escopo excluído do MORPH: ${excluido}.`, 'ESCOPO_EXCLUIDO');
    if (corpo.entradas !== undefined && (!Array.isArray(corpo.entradas) || corpo.entradas.length > 50 || corpo.entradas.some(e => typeof e !== 'string'))) throw new LabErro(400, 'entradas: lista de ids da Creative Library.');
    const ids = [...new Set((corpo.entradas ?? []) as string[])];
    if (corpo.de !== undefined && (!Number.isInteger(corpo.de) || (corpo.de as number) < 1)) throw new LabErro(400, 'de: número de uma versão existente.');
    return this.serializar(`exp:${idExp}`, async () => {
      await this.experimento(idExp);
      const entradas = ids.map(id => {
        let e: EntradaBiblioteca;
        try { e = this.biblioteca.obter(id); } catch { throw new LabErro(400, `A Creative Library não tem o item ${id.slice(0, 80)}.`, 'ENTRADA_INEXISTENTE'); }
        if (e.disponibilidade === 'indisponivel') throw new LabErro(409, `O item ${e.id} está indisponível (travado ou da versão paga); o Lab não contorna travas.`, 'ENTRADA_INDISPONIVEL');
        return { id: e.id, versao: e.versao };
      });
      await this.reconciliarVersoesTrancado(idExp);
      let ultima = (this.db.prepare('SELECT MAX(n) AS n FROM morph_lab_versoes WHERE experimento = ?').get(idExp) as { n: number | null }).n ?? 0;

      const rec = this.db.prepare('SELECT n FROM morph_lab_versoes_recuperadas WHERE experimento = ?').get(idExp) as { n: number } | undefined;
      if (rec && rec.n === ultima) {
        const anterior = (this.db.prepare('SELECT MAX(n) AS n FROM morph_lab_versoes WHERE experimento = ? AND n < ?').get(idExp, rec.n) as { n: number | null }).n ?? null;
        const deSeRetry = corpo.de === undefined ? anterior : corpo.de as number;
        const vRec = await this.lerVersaoConferida(idExp, rec.n);
        if (
          vRec &&
          vRec.criadoPor === por &&
          vRec.deN === deSeRetry &&
          vRec.instrucao === instrucao &&
          canonico(vRec.parametros) === canonico(parametros) &&
          canonico(vRec.entradas) === canonico(entradas)
        ) {
          this.db.prepare('DELETE FROM morph_lab_versoes_recuperadas WHERE experimento = ?').run(idExp);
          return vRec;
        }
      }

      let de = corpo.de === undefined ? (ultima || null) : corpo.de as number;
      if (de !== null && !this.db.prepare('SELECT 1 FROM morph_lab_versoes WHERE experimento = ? AND n = ?').get(idExp, de)) throw new LabErro(404, 'A versão de origem não existe.');
      let n = ultima + 1;
      for (let tentativa = 0; tentativa < 64; tentativa++) {
        const base = { contract: contratoLab, schema_version: versaoSchemaLab, experimento: idExp, n, deN: de, parametros: parametros as Record<string, unknown>, entradas, instrucao, criadoPor: por, criadoEm: agora() } as const;
        const versao: VersaoLab = { ...base, hash: this.hashDaVersao(base) };
        try {
          await this.brain.escreverJson(this.arquivoVersao(idExp, n), versao, { criar: true });
        } catch (e) {
          if (e instanceof BrainConflito) {
            await this.reconciliarVersoesTrancado(idExp);
            const novaUltima = (this.db.prepare('SELECT MAX(n) AS n FROM morph_lab_versoes WHERE experimento = ?').get(idExp) as { n: number | null }).n ?? 0;
            if (novaUltima > ultima) {
              ultima = novaUltima;
              if (corpo.de === undefined) de = ultima || null;
              n = Math.max(n + 1, ultima + 1);
            } else {
              // Arquivo órfão inválido/truncado em vN.json: não sobrescreve nem apaga a cegas; avança para o próximo número livre.
              n++;
            }
            continue;
          }
          throw e;
        }
        this.db.prepare('INSERT INTO morph_lab_versoes (experimento, n, hash, criado_por, criado_em) VALUES (?, ?, ?, ?, ?)').run(idExp, n, versao.hash, por, versao.criadoEm);
        this.db.prepare('DELETE FROM morph_lab_versoes_recuperadas WHERE experimento = ?').run(idExp);
        return versao;
      }
      throw new LabErro(409, 'Não foi possível reservar o número da versão; verifique arquivos órfãos do experimento.', 'VERSAO_OCUPADA');
    });
  }

  /** Lê a versão e confere o hash: uma versão adulterada em disco nunca é executada nem promovida. */
  async obterVersao(idExp: string, n: number): Promise<VersaoLab> {
    this.id(idExp);
    if (!Number.isInteger(n) || n < 1) throw new LabErro(400, 'Número de versão inválido.');
    let indice = this.db.prepare('SELECT hash FROM morph_lab_versoes WHERE experimento = ? AND n = ?').get(idExp, n) as { hash: string } | undefined;
    if (!indice) {
      await this.serializar(`exp:${idExp}`, () => this.reconciliarVersoesTrancado(idExp));
      indice = this.db.prepare('SELECT hash FROM morph_lab_versoes WHERE experimento = ? AND n = ?').get(idExp, n) as { hash: string } | undefined;
    }
    if (!indice) throw new LabErro(404, 'Versão indisponível.');
    let v: VersaoLab | null;
    try { v = await this.brain.lerJson(this.arquivoVersao(idExp, n)) as VersaoLab | null; }
    catch (e) {
      if (e instanceof SyntaxError) throw new LabErro(409, 'A versão em disco não confere com o hash registrado; ela não é usada.', 'VERSAO_ADULTERADA');
      throw e;
    }
    if (!v) throw new LabErro(404, 'Versão indisponível.');
    const { hash, ...resto } = v;
    if (hash !== indice.hash || this.hashDaVersao(resto) !== hash) throw new LabErro(409, 'A versão em disco não confere com o hash registrado; ela não é usada.', 'VERSAO_ADULTERADA');
    return v;
  }

  private exigirHash(v: VersaoLab, corpo: Record<string, unknown>): void {
    if (typeof corpo.hash !== 'string' || !SHA.test(corpo.hash)) throw new LabErro(400, 'Informe o hash (sha256) da versão vista.', 'HASH_OBRIGATORIO');
    if (corpo.hash !== v.hash) throw new LabErro(409, 'A versão informada não é esta: confira o hash.', 'HASH_DIVERGENTE', { hash: v.hash });
  }

  // ---------- execuções e saídas ----------
  async reproduzir(idExp: string, n: number, corpo: Record<string, unknown>, identidade: string | null): Promise<ExecucaoLab> {
    const por = this.autor(identidade, corpo);
    proibirCanalEFable(corpo);
    const exp = await this.experimento(idExp);
    const v = await this.obterVersao(idExp, n);
    this.exigirHash(v, corpo);
    const id = `le-${randomBytes(6).toString('hex')}`;
    const pedido: PedidoDeEtapa = {
      videoId: `${idExp}-v${n}-${id}`, etapa: `lab_${exp.categoria}`, titulo: `Lab ${idExp} v${n}: ${exp.titulo}`.slice(0, 200),
      handoff: {
        ids: [idExp, `v${n}`, id, ...v.entradas.map(e => e.id)], caminhos: [this.arquivoVersao(idExp, n)],
        delta: `Reproduzir a versão ${n} do experimento ${idExp} (hash ${v.hash}).\nInstrução: ${v.instrucao}\nParâmetros: ${canonico(v.parametros)}`,
        criterioDePronto: 'Saídas entregues e registradas por hash no Lab; nada entra em canal, produção ou publicação.',
        limites: 'Sem Fable, sem publicar, sem gastar, sem chamada paga, sem tocar em canal ou produção, sem aprovar nada em nome de ninguém.',
        destino: `lab:${idExp}@v${n}#${id}`,
      },
    };
    const status = await this.execucao.run(pedido);
    return this.serializar(`exp:${idExp}`, async () => {
      const original = this.db.prepare('SELECT 1 FROM morph_lab_execucoes WHERE experimento = ? AND n = ? AND original = 1').get(idExp, n) ? 0 : 1;
      this.db.prepare('INSERT INTO morph_lab_execucoes (id, experimento, n, versao_hash, execucao_id, original, criado_por, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, idExp, n, v.hash, status.ref.id, original, por, agora());
      this.db.prepare('DELETE FROM morph_lab_versoes_recuperadas WHERE experimento = ? AND n <= ?').run(idExp, n);
      return this.execucaoLab(id);
    });
  }

  private saidasDe(execucao: string): SaidaLab[] {
    return (this.db.prepare('SELECT nome, sha256, bytes, criado_por, criado_em FROM morph_lab_saidas WHERE execucao = ? ORDER BY nome').all(execucao) as Record<string, string | number>[])
      .map(s => ({ nome: s.nome as string, sha256: s.sha256 as string, bytes: s.bytes as number, criadoPor: s.criado_por as string, criadoEm: s.criado_em as string }));
  }

  execucaoLab(id: string): ExecucaoLab {
    const l = this.db.prepare('SELECT * FROM morph_lab_execucoes WHERE id = ?').get(id) as Record<string, string | number> | undefined;
    if (!l) throw new LabErro(404, 'Execução do Lab indisponível.');
    const saidas = this.saidasDe(id);
    let comparacao: ComparacaoLab = 'pendente';
    let diferencas: ExecucaoLab['diferencas'] = [];
    if (!l.original) {
      const ref = this.db.prepare('SELECT id FROM morph_lab_execucoes WHERE experimento = ? AND n = ? AND original = 1').get(l.experimento as string, l.n as number) as { id: string } | undefined;
      const base = ref ? this.saidasDe(ref.id) : [];
      if (base.length && saidas.length) {
        const nomes = [...new Set([...base.map(s => s.nome), ...saidas.map(s => s.nome)])].sort();
        diferencas = nomes.map(nome => ({ nome, original: base.find(s => s.nome === nome)?.sha256 ?? null, atual: saidas.find(s => s.nome === nome)?.sha256 ?? null }))
          .filter(d => d.original !== d.atual);
        comparacao = diferencas.length ? 'diferente' : 'igual';
      }
    }
    return {
      id: l.id as string, experimento: l.experimento as string, n: l.n as number, versaoHash: l.versao_hash as string, execucaoId: l.execucao_id as string,
      original: l.original === 1, criadoPor: l.criado_por as string, criadoEm: l.criado_em as string, saidas, comparacao, diferencas,
    };
  }

  obterExecucao(idExp: string, idExec: string): ExecucaoLab {
    this.id(idExp);
    const e = this.execucaoLab(idExec);
    if (e.experimento !== idExp) throw new LabErro(404, 'Execução do Lab indisponível.');
    return e;
  }

  listarExecucoes(idExp: string, n?: number): { execucoes: ExecucaoLab[] } {
    this.id(idExp);
    if (n !== undefined && (!Number.isInteger(n) || n < 1)) throw new LabErro(400, 'Número de versão inválido.');
    const linhas = (n === undefined ? this.db.prepare('SELECT id FROM morph_lab_execucoes WHERE experimento = ? ORDER BY criado_em, id').all(idExp)
      : this.db.prepare('SELECT id FROM morph_lab_execucoes WHERE experimento = ? AND n = ? ORDER BY criado_em, id').all(idExp, n)) as { id: string }[];
    return { execucoes: linhas.map(l => this.execucaoLab(l.id)) };
  }

  /** Guarda uma saída pequena no armazenamento por hash do Lab e a liga à execução. Saída registrada não é sobrescrita. */
  async registrarSaida(idExp: string, idExec: string, corpo: Record<string, unknown>, identidade: string | null): Promise<ExecucaoLab> {
    this.id(idExp);
    const por = this.autor(identidade, corpo);
    proibirCanalEFable(corpo);
    const l = this.db.prepare('SELECT experimento FROM morph_lab_execucoes WHERE id = ?').get(idExec) as { experimento: string } | undefined;
    if (!l || l.experimento !== idExp) throw new LabErro(404, 'Execução do Lab indisponível.');
    const nome = corpo.nome;
    if (typeof nome !== 'string' || !NOME_SAIDA.test(nome)) throw new LabErro(400, 'nome da saída: letras, números, espaço, ponto, hífen e sublinhado (sem caminho).');
    if ((corpo.texto === undefined) === (corpo.base64 === undefined)) throw new LabErro(400, 'Envie a saída como texto ou base64 (um dos dois).');
    let conteudo: Buffer;
    if (typeof corpo.texto === 'string') conteudo = Buffer.from(corpo.texto, 'utf8');
    else if (typeof corpo.base64 === 'string' && /^[A-Za-z0-9+/]*={0,2}$/.test(corpo.base64)) conteudo = Buffer.from(corpo.base64, 'base64');
    else throw new LabErro(400, 'Saída inválida.');
    if (!conteudo.length || conteudo.length > LIMITE_SAIDA) throw new LabErro(413, `A saída deve ter de 1 byte a ${LIMITE_SAIDA} bytes; arquivos maiores seguem pela esteira, não por este registro.`, 'SAIDA_GRANDE');
    const sha = createHash('sha256').update(conteudo).digest('hex');
    const raiz = this.opcoes.raiz();
    if (!raiz) throw new LabErro(503, 'TARS-BRAIN indisponível.');
    await instalarBlobExclusivo(await resolverSeguro(raiz, `${RAIZ}/_ASSETS/sha256/${sha.slice(0, 2)}/${sha}`, { existir: false }), sha, conteudo);
    try {
      this.db.prepare('INSERT INTO morph_lab_saidas (execucao, nome, sha256, bytes, criado_por, criado_em) VALUES (?, ?, ?, ?, ?, ?)').run(idExec, nome, sha, conteudo.length, por, agora());
    } catch { throw new LabErro(409, 'Esta execução já registrou uma saída com este nome.', 'SAIDA_JA_REGISTRADA'); }
    return this.execucaoLab(idExec);
  }

  /** Lê e verifica o sha256 de uma saída registrada no armazenamento por hash do Lab. */
  async lerSaidaPorHash(shaBruto: string): Promise<{ sha256: string; bytes: number; base64: string; texto: string | null }> {
    const sha = shaBruto.toLowerCase();
    if (!SHA.test(sha)) throw new LabErro(400, 'Hash sha256 inválido.');
    if (!this.db.prepare('SELECT 1 FROM morph_lab_saidas WHERE sha256 = ?').get(sha)) throw new LabErro(404, 'Saída não registrada no Lab.');
    const raiz = this.opcoes.raiz();
    if (!raiz) throw new LabErro(503, 'TARS-BRAIN indisponível.');
    let alvo: string;
    try { alvo = await resolverSeguro(raiz, `${RAIZ}/_ASSETS/sha256/${sha.slice(0, 2)}/${sha}`); }
    catch { throw new LabErro(404, 'Blob da saída indisponível.'); }
    const buf = await readFile(alvo);
    if (createHash('sha256').update(buf).digest('hex') !== sha) {
      throw new LabErro(409, 'O arquivo da saída em disco não confere com o sha256 registrado.', 'SAIDA_ADULTERADA');
    }
    const utf8 = buf.toString('utf8');
    const textoValido = Buffer.from(utf8, 'utf8').equals(buf) ? utf8 : null;
    return { sha256: sha, bytes: buf.length, base64: buf.toString('base64'), texto: textoValido };
  }

  // ---------- feedback (memória criativa, escopo de estilo, sem canal) ----------
  async registrarFeedback(idExp: string, n: number, corpo: Record<string, unknown>, identidade: string | null): Promise<FeedbackLab> {
    const por = this.autor(identidade, corpo);
    proibirCanalEFable(corpo);
    if (corpo.tipo !== undefined && corpo.tipo !== 'explicito' && corpo.tipo !== 'inferido') {
      throw new LabErro(400, 'tipo: explicito ou inferido.', 'TIPO_INVALIDO');
    }
    const exp = await this.experimento(idExp);
    const v = await this.obterVersao(idExp, n);
    this.exigirHash(v, corpo);
    const t = texto(corpo.texto, 'texto', 2000);
    const id = `lf-${randomBytes(6).toString('hex')}`;
    const aprendizado = await this.memoria.registrarFeedbackLab({
      estilo: exp.estilo, autor: por, texto: t, tipo: (corpo.tipo as TipoAprendizado | undefined) ?? 'explicito', chave: `lab:${id}`,
      evidencia: { fonte: 'studio-lab', referencia: `${idExp}@v${n}#${v.hash.slice(0, 16)}`, trecho: t.slice(0, 500) },
    });
    const em = agora();
    this.db.prepare('INSERT INTO morph_lab_feedback (id, experimento, n, versao_hash, texto, autor, criado_em, aprendizado_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, idExp, n, v.hash, t, por, em, aprendizado.id);
    this.db.prepare('DELETE FROM morph_lab_versoes_recuperadas WHERE experimento = ? AND n <= ?').run(idExp, n);
    return { id, experimento: idExp, n, versaoHash: v.hash, texto: t, autor: por, criadoEm: em, aprendizadoId: aprendizado.id };
  }

  listarFeedback(idExp: string): { feedback: FeedbackLab[] } {
    this.id(idExp);
    const l = this.db.prepare('SELECT * FROM morph_lab_feedback WHERE experimento = ? ORDER BY criado_em, id').all(idExp) as Record<string, string | number>[];
    return { feedback: l.map(f => ({ id: f.id as string, experimento: f.experimento as string, n: f.n as number, versaoHash: f.versao_hash as string, texto: f.texto as string, autor: f.autor as string, criadoEm: f.criado_em as string, aprendizadoId: f.aprendizado_id as string })) };
  }

  memoriaDoEstilo(estilo: string, incluirInativos = false) {
    if (!ESTILO.test(estilo)) throw new LabErro(400, 'estilo inválido.');
    return this.memoria.listarFeedbackLab(estilo, incluirInativos);
  }

  // ---------- promoção ao catálogo ----------
  private promocaoDe(p: Record<string, unknown>): PromocaoLab {
    return { experimento: p.experimento as string, n: p.n as number, versaoHash: p.versao_hash as string, itemBiblioteca: p.item_biblioteca as string, promovidoPor: p.promovido_por as string, promovidoEm: p.promovido_em as string, nota: p.nota as string };
  }

  private aprovadores(): string[] { return (this.opcoes.aprovadores?.() ?? []).map(s => s.trim().toLowerCase()).filter(Boolean); }

  promover(idExp: string, n: number, corpo: Record<string, unknown>, identidade: string | null): Promise<PromocaoLab> {
    return this.serializar(`promocao:${idExp}:${n}`, async () => {
      if (!identidade) throw new LabErro(403, 'Promover ao catálogo exige a identidade autenticada de um aprovador; sem ela a promoção fica fechada.', 'IDENTIDADE_NAO_AUTENTICADA');
      proibirCanalEFable(corpo);
      const informado = corpo.aprovadoPor ?? corpo.autor;
      if (informado !== undefined && String(informado).toLowerCase() !== identidade.toLowerCase()) {
        throw new LabErro(403, 'O nome informado não é o da identidade autenticada.', 'IDENTIDADE_DIVERGENTE');
      }
      const lista = this.aprovadores();
      if (!lista.length) throw new LabErro(503, 'Nenhum aprovador configurado (MORPH_APROVADORES): promoções ficam fechadas.', 'SEM_APROVADOR_CONFIGURADO');
      if (!lista.includes(identidade.toLowerCase())) throw new LabErro(403, 'Quem promove não está entre os aprovadores configurados.', 'APROVADOR_NAO_AUTORIZADO');
      if (corpo.confirmado !== true) throw new LabErro(400, 'A promoção exige confirmado: true, dado por quem aprova.', 'SEM_CONFIRMACAO');
      const exp = await this.experimento(idExp);
      const v = await this.obterVersao(idExp, n);
      this.exigirHash(v, corpo);
      const nota = texto(corpo.nota, 'nota', 500, false);
      if (this.db.prepare('SELECT 1 FROM morph_lab_promocoes WHERE experimento = ? AND n = ?').get(idExp, n)) throw new LabErro(409, 'Esta versão já foi promovida.', 'JA_PROMOVIDA');
      const saidas = (this.db.prepare('SELECT s.nome, s.sha256 FROM morph_lab_saidas s JOIN morph_lab_execucoes e ON e.id = s.execucao WHERE e.experimento = ? AND e.n = ? AND e.original = 1 ORDER BY s.nome').all(idExp, n)) as { nome: string; sha256: string }[];
      if (!saidas.length) throw new LabErro(409, 'Só se promove um resultado: reproduza a versão e registre ao menos uma saída da execução original.', 'SEM_RESULTADO');
      for (const s of saidas) await this.lerSaidaPorHash(s.sha256);
      const tipo = tipoDaCategoria[exp.categoria];
      const entrada: EntradaBiblioteca = {
        contract: 'morph-biblioteca', schema_version: 1, id: `${tipo}:lab-${idExp.slice(4)}-v${n}`, aliases: [], tipo, nome: exp.titulo, familia: 'studio-lab',
        componentes: v.entradas.map(e => e.id), engine: typeof v.parametros.engine === 'string' ? v.parametros.engine.slice(0, 80) : '',
        parametros: v.parametros as Record<string, JsonValor>,
        compatibilidade: { '16:9': 'desconhecida', '9:16': 'desconhecida' }, versao: `v${n}`, formato: 'studio-lab',
        amostras: saidas.map(s => ({ tipo: 'texto' as const, ref: `${RAIZ}/_ASSETS/sha256/${s.sha256.slice(0, 2)}/${s.sha256}`, descricao: s.nome })),
        proveniencia: { origem: `studio-lab:${idExp}@v${n}`, fonte: 'studio-lab', caminho: this.arquivoVersao(idExp, n) },
        licenca: { texto: 'Criação própria (Studio Lab)', categoria: 'propria' },
        estado: 'importado', motivoEstado: `Promovido do Studio Lab por ${identidade}; sem render validado.`, evidencia: 'nenhuma',
        disponibilidade: 'disponivel', motivoIndisponibilidade: null, legado: null,
      };
      // Tudo síncrono daqui em diante: a linha do Lab e o item do catálogo entram juntos ou não entram.
      this.db.exec('BEGIN IMMEDIATE');
      try {
        this.db.prepare('INSERT INTO morph_lab_promocoes (experimento, n, versao_hash, item_biblioteca, promovido_por, promovido_em, nota) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(idExp, n, v.hash, entrada.id, identidade, agora(), nota);
        this.db.prepare('DELETE FROM morph_lab_versoes_recuperadas WHERE experimento = ? AND n <= ?').run(idExp, n);
        this.biblioteca.promoverDoLab(entrada, identidade);
        this.db.exec('COMMIT');
      } catch (e) {
        this.db.exec('ROLLBACK');
        this.biblioteca.carregar();
        if (e instanceof LabErro) throw e;
        const status = (e as { status?: number }).status;
        if (status) throw new LabErro(status, (e as Error).message, 'PROMOCAO_RECUSADA');
        throw e;
      }
      return this.promocaoDe(this.db.prepare('SELECT * FROM morph_lab_promocoes WHERE experimento = ? AND n = ?').get(idExp, n) as Record<string, unknown>);
    });
  }
}
