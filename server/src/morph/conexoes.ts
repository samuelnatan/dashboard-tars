import type { DatabaseSync } from 'node:sqlite';
import { transacao } from '../banco.js';
import { executorReal, provedoresReais, type Descoberta, type Executor, type ProvedorConexao } from './conexoes-descoberta.js';

/**
 * Centro de conexões, descoberta de modelos e presets por etapa (OCE-55).
 * SQLite próprio: último teste por provedor, presets (com histórico) e o modelo efetivo de cada execução.
 * Nenhuma chave ou segredo passa por aqui: o estado devolvido ao navegador só tem booleanos e textos de status.
 */
export class ConexoesErro extends Error {
  constructor(readonly status: number, mensagem: string, readonly codigo?: string, readonly extra?: Record<string, unknown>) { super(mensagem); }
}

export type NivelPreset = 'etapa' | 'canal' | 'global' | 'padrao';
export interface ModeloEscolhido { provedor: string; modelo: string; esforco: string }
export interface Alternativo extends ModeloEscolhido { autorizadoPor: string; autorizadoEm: string }
export interface PresetResolvido {
  nivel: NivelPreset; canal: string; etapa: string;
  preset: ModeloEscolhido; justificativa: string | null;
  alternativo: Alternativo | null;
  /** O modelo e o esforço constam da última descoberta do provedor? Sem descoberta, `false` com motivo. */
  verificado: boolean; motivoNaoVerificado: string | null;
}

/** Etapas do spec (história 22). Só nomes; o modelo de cada uma vem dos presets. */
export const etapasPreset = ['pesquisa', 'roteiro', 'storyboard', 'direcao_visual', 'motion', 'selecao_midia', 'analise_visual', 'qa', 'engenharia'] as const;

/**
 * Presets padrão (história 25): sem Fable; Haiku/Sonnet por padrão; Opus só no roteiro, enquanto o padrão narrativo é
 * estabelecido. São aliases de CLI conferidos contra a descoberta (`verificado`), não uma lista de modelos do provedor.
 * Nenhum alternativo vem autorizado: quem autoriza é o Samuel, por preset.
 */
export const padroes: Record<string, { modelo: string; esforco: string; justificativa?: string }> = {
  '*': { modelo: 'sonnet', esforco: 'medium' },
  roteiro: { modelo: 'opus', esforco: 'high', justificativa: 'Roteiro em Opus enquanto o padrão narrativo é estabelecido.' },
  selecao_midia: { modelo: 'haiku', esforco: 'low' },
  analise_visual: { modelo: 'sonnet', esforco: 'low' },
  engenharia: { modelo: 'sonnet', esforco: 'high' },
};

const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const ETAPA = /^[a-z_]{2,40}$/;
const NOME = /^[\p{L}\p{N}][\p{L}\p{N} ._@-]{0,59}$/u;
const proibido = /fable/i;
const exigeJustificativa = /opus/i;
const agora = () => new Date().toISOString();

interface LinhaTeste { provedor: string; testado_em: string; disponivel: number; autenticado: number | null; versao: string | null; aviso: string | null; modelos: string; esforcos: string }

export class Conexoes {
  private readonly provedores = new Map<string, ProvedorConexao>();

  constructor(private readonly db: DatabaseSync, provedores: ProvedorConexao[], private readonly executar: Executor = executorReal) {
    for (const p of provedores) this.provedores.set(p.id, p);
    db.exec(`
      CREATE TABLE IF NOT EXISTS morph_conexoes_teste (
        provedor TEXT PRIMARY KEY, testado_em TEXT NOT NULL, disponivel INTEGER NOT NULL, autenticado INTEGER,
        versao TEXT, aviso TEXT, modelos TEXT NOT NULL, esforcos TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_presets (
        canal TEXT NOT NULL, etapa TEXT NOT NULL, provedor TEXT NOT NULL, modelo TEXT NOT NULL, esforco TEXT NOT NULL, justificativa TEXT,
        alt_provedor TEXT, alt_modelo TEXT, alt_esforco TEXT, alt_autorizado_por TEXT, alt_autorizado_em TEXT,
        atualizado_por TEXT NOT NULL, atualizado_em TEXT NOT NULL, PRIMARY KEY (canal, etapa));
      CREATE TABLE IF NOT EXISTS morph_presets_historico (
        id INTEGER PRIMARY KEY AUTOINCREMENT, canal TEXT NOT NULL, etapa TEXT NOT NULL, acao TEXT NOT NULL, conteudo TEXT, autor TEXT NOT NULL, em TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_execucao_modelos (
        id INTEGER PRIMARY KEY AUTOINCREMENT, execucao_id TEXT NOT NULL, tentativa INTEGER NOT NULL, canal TEXT NOT NULL, etapa TEXT NOT NULL,
        nivel TEXT NOT NULL, provedor TEXT NOT NULL, modelo TEXT NOT NULL, esforco TEXT NOT NULL, motivo TEXT NOT NULL, de_modelo TEXT,
        detalhe TEXT, verificado INTEGER NOT NULL, alternativo TEXT, registrado_em TEXT NOT NULL, UNIQUE (execucao_id, tentativa));
    `);
  }

  /** Ponto de extensão: o Standalone Mode (OCE-54) registra aqui os provedores que ele autentica. */
  registrar(p: ProvedorConexao): void { this.provedores.set(p.id, p); }

  // ---------- status e descoberta ----------
  private teste(id: string): LinhaTeste | undefined {
    return this.db.prepare('SELECT * FROM morph_conexoes_teste WHERE provedor = ?').get(id) as LinhaTeste | undefined;
  }

  status() {
    return {
      provedores: [...this.provedores.values()].map(p => {
        const t = this.teste(p.id);
        const estado = !t ? 'nao_testado' : !t.disponivel ? 'indisponivel' : t.autenticado === 0 ? 'sem_login' : 'disponivel';
        return {
          id: p.id, nome: p.nome, cobranca: p.cobranca, estado, testadoEm: t?.testado_em ?? null,
          autenticado: t ? (t.autenticado === null ? null : Boolean(t.autenticado)) : null, versao: t?.versao ?? null, aviso: t?.aviso ?? null,
          modelos: t ? (JSON.parse(t.modelos) as unknown[]).length : 0,
        };
      }),
      nota: 'Disponibilidade e modelos vêm do último teste. Testar só lê o que o CLI expõe: sem login, sem chamadas pagas. Nenhuma credencial é exposta.',
    };
  }

  /** Roda a descoberta (somente leitura) e grava o resultado como o último teste do provedor. */
  async testar(id?: string) {
    const alvos = id ? [this.provedor(id)] : [...this.provedores.values()];
    for (const p of alvos) {
      let d: Descoberta;
      try { d = await p.descobrir(this.executar); } catch {
        d = { disponivel: false, autenticado: null, versao: null, modelos: [], esforcos: [], aviso: 'Falha ao consultar o provedor.' };
      }
      this.db.prepare(`INSERT INTO morph_conexoes_teste (provedor, testado_em, disponivel, autenticado, versao, aviso, modelos, esforcos) VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(provedor) DO UPDATE SET testado_em=excluded.testado_em, disponivel=excluded.disponivel, autenticado=excluded.autenticado,
        versao=excluded.versao, aviso=excluded.aviso, modelos=excluded.modelos, esforcos=excluded.esforcos`)
        .run(p.id, agora(), d.disponivel ? 1 : 0, d.autenticado === null ? null : d.autenticado ? 1 : 0, d.versao, d.aviso, JSON.stringify(d.modelos), JSON.stringify(d.esforcos));
    }
    return this.status();
  }

  private provedor(id: string): ProvedorConexao {
    const p = this.provedores.get(id);
    if (!p) throw new ConexoesErro(404, 'Provedor desconhecido.');
    return p;
  }

  modelos(id: string) {
    const p = this.provedor(id);
    const t = this.teste(id);
    if (!t) throw new ConexoesErro(409, 'Provedor ainda não testado: rode o teste para descobrir os modelos.', 'NAO_TESTADO');
    const modelos = (JSON.parse(t.modelos) as { id: string; nome: string; esforcos: string[]; origem: string; oculto: boolean }[])
      .map(m => ({ ...m, proibido: proibido.test(m.id) || proibido.test(m.nome) }));
    return { provedor: p.id, testadoEm: t.testado_em, esforcos: JSON.parse(t.esforcos) as string[], modelos };
  }

  /** Confere modelo e esforço contra a última descoberta. `null` = ok; texto = motivo. */
  private conferir(escolha: ModeloEscolhido): string | null {
    const t = this.teste(escolha.provedor);
    if (!t) return 'o provedor ainda não foi testado';
    if (!t.disponivel) return 'o provedor está indisponível no último teste';
    const modelos = JSON.parse(t.modelos) as { id: string; esforcos: string[] }[];
    const m = modelos.find(x => x.id === escolha.modelo);
    if (!m) return 'o modelo não consta da última descoberta';
    const niveis = m.esforcos.length ? m.esforcos : (JSON.parse(t.esforcos) as string[]);
    if (niveis.length && !niveis.includes(escolha.esforco)) return `o esforço não é aceito pelo modelo (descobertos: ${niveis.join(', ')})`;
    return null;
  }

  // ---------- presets ----------
  private linhaParaAlt(l: Record<string, unknown>): Alternativo | null {
    return l.alt_modelo && l.alt_autorizado_por
      ? { provedor: String(l.alt_provedor), modelo: String(l.alt_modelo), esforco: String(l.alt_esforco), autorizadoPor: String(l.alt_autorizado_por), autorizadoEm: String(l.alt_autorizado_em) }
      : null;
  }

  /** Precedência global < canal < etapa: o mais específico vence; o preset vencedor vale inteiro (sem mistura de campos). */
  resolver(canalBruto: string, etapaBruta: string): PresetResolvido {
    const canal = this.validarId(canalBruto, 'canal');
    const etapa = this.validarEtapa(etapaBruta);
    const busca = this.db.prepare('SELECT * FROM morph_presets WHERE canal = ? AND etapa = ?');
    const candidatos: [NivelPreset, string, string][] = [['etapa', canal, etapa], ['canal', canal, '*'], ['global', '*', etapa], ['global', '*', '*']];
    for (const [nivel, c, e] of candidatos) {
      const l = busca.get(c, e) as Record<string, unknown> | undefined;
      if (!l) continue;
      const preset = { provedor: String(l.provedor), modelo: String(l.modelo), esforco: String(l.esforco) };
      return this.montar(nivel, canal, etapa, preset, (l.justificativa as string | null) ?? null, this.linhaParaAlt(l));
    }
    const p = padroes[etapa] ?? padroes['*']!;
    return this.montar('padrao', canal, etapa, { provedor: 'claude', modelo: p.modelo, esforco: p.esforco }, p.justificativa ?? null, null);
  }

  private montar(nivel: NivelPreset, canal: string, etapa: string, preset: ModeloEscolhido, justificativa: string | null, alternativo: Alternativo | null): PresetResolvido {
    const motivo = this.conferir(preset);
    return { nivel, canal, etapa, preset, justificativa, alternativo, verificado: motivo === null, motivoNaoVerificado: motivo };
  }

  private validarId(v: unknown, nome: string): string {
    if (typeof v !== 'string' || !ID.test(v)) throw new ConexoesErro(400, `${nome} inválido.`);
    return v;
  }
  private validarEtapa(v: unknown): string {
    if (typeof v !== 'string' || !ETAPA.test(v)) throw new ConexoesErro(400, 'etapa inválida.');
    return v;
  }
  private validarAutor(v: unknown, nome = 'autor'): string {
    if (typeof v !== 'string' || !NOME.test(v)) throw new ConexoesErro(400, `Informe ${nome}. Nada é atribuído a ninguém por padrão.`, 'AUTOR_INVALIDO');
    return v;
  }
  private validarEscolha(o: unknown, justificativa: string | null, rotulo: string): ModeloEscolhido {
    const e = o as Record<string, unknown> | null;
    if (!e || typeof e.provedor !== 'string' || typeof e.modelo !== 'string' || typeof e.esforco !== 'string' || !e.modelo || !e.esforco) {
      throw new ConexoesErro(400, `${rotulo}: informe provedor, modelo e esforco.`);
    }
    const escolha = { provedor: e.provedor, modelo: e.modelo, esforco: e.esforco };
    this.provedor(escolha.provedor);
    if (proibido.test(escolha.modelo)) throw new ConexoesErro(422, `${rotulo}: Fable não é usado no MORPH (regra vigente).`, 'MODELO_PROIBIDO');
    if (exigeJustificativa.test(escolha.modelo) && !justificativa) throw new ConexoesErro(422, `${rotulo}: Opus exige justificativa registrada.`, 'OPUS_SEM_JUSTIFICATIVA');
    const motivo = this.conferir(escolha);
    if (motivo) throw new ConexoesErro(422, `${rotulo}: ${motivo}.`, 'MODELO_NAO_DESCOBERTO');
    return escolha;
  }

  listarPresets() {
    const linhas = this.db.prepare('SELECT * FROM morph_presets ORDER BY canal, etapa').all() as Record<string, unknown>[];
    return {
      presets: linhas.map(l => ({
        escopo: l.canal === '*' ? 'global' : l.etapa === '*' ? 'canal' : 'etapa', canal: l.canal, etapa: l.etapa,
        provedor: l.provedor, modelo: l.modelo, esforco: l.esforco, justificativa: l.justificativa, alternativo: this.linhaParaAlt(l),
        atualizadoPor: l.atualizado_por, atualizadoEm: l.atualizado_em,
      })),
      padroes: Object.fromEntries([...etapasPreset, '*'].map(e => [e, { provedor: 'claude', ...(padroes[e] ?? padroes['*']!) }])),
    };
  }

  /**
   * Grava um preset. Escopo `global` (canal `*`, etapa ou `*`), `canal` (canal, etapa `*`) ou `etapa` (canal + etapa).
   * O alternativo só vale com autorização explícita: `autorizadoPor` + `confirmado: true`, registrada por preset.
   */
  salvarPreset(corpo: Record<string, unknown>) {
    const autor = this.validarAutor(corpo.autor);
    const escopo = corpo.escopo;
    let canal = '*', etapa = '*';
    if (escopo === 'global') { etapa = corpo.etapa === undefined ? '*' : this.validarEtapa(corpo.etapa); }
    else if (escopo === 'canal') { canal = this.validarId(corpo.canal, 'canal'); }
    else if (escopo === 'etapa') { canal = this.validarId(corpo.canal, 'canal'); etapa = this.validarEtapa(corpo.etapa); }
    else throw new ConexoesErro(400, 'escopo: global, canal ou etapa.');
    const justificativa = typeof corpo.justificativa === 'string' && corpo.justificativa.trim() ? corpo.justificativa.trim().slice(0, 500) : null;
    const escolha = this.validarEscolha(corpo, justificativa, 'preset');
    let alt: Alternativo | null = null;
    if (corpo.alternativo !== undefined && corpo.alternativo !== null) {
      const autorizadoPor = this.validarAutor(corpo.autorizadoPor, 'quem autoriza o alternativo (autorizadoPor)');
      if (corpo.confirmado !== true) throw new ConexoesErro(400, 'O alternativo só vale com confirmado: true, dado por quem autoriza.', 'SEM_CONFIRMACAO');
      const a = this.validarEscolha(corpo.alternativo, justificativa, 'alternativo');
      alt = { ...a, autorizadoPor, autorizadoEm: agora() };
    }
    const em = agora();
    transacao(this.db, () => {
      this.db.prepare(`INSERT INTO morph_presets (canal, etapa, provedor, modelo, esforco, justificativa, alt_provedor, alt_modelo, alt_esforco, alt_autorizado_por, alt_autorizado_em, atualizado_por, atualizado_em)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(canal, etapa) DO UPDATE SET provedor=excluded.provedor, modelo=excluded.modelo, esforco=excluded.esforco,
        justificativa=excluded.justificativa, alt_provedor=excluded.alt_provedor, alt_modelo=excluded.alt_modelo, alt_esforco=excluded.alt_esforco,
        alt_autorizado_por=excluded.alt_autorizado_por, alt_autorizado_em=excluded.alt_autorizado_em, atualizado_por=excluded.atualizado_por, atualizado_em=excluded.atualizado_em`)
        .run(canal, etapa, escolha.provedor, escolha.modelo, escolha.esforco, justificativa, alt?.provedor ?? null, alt?.modelo ?? null, alt?.esforco ?? null, alt?.autorizadoPor ?? null, alt?.autorizadoEm ?? null, autor, em);
      this.db.prepare('INSERT INTO morph_presets_historico (canal, etapa, acao, conteudo, autor, em) VALUES (?,?,?,?,?,?)').run(canal, etapa, 'salvar', JSON.stringify({ ...escolha, justificativa, alternativo: alt }), autor, em);
    });
    return { escopo, canal, etapa, preset: escolha, justificativa, alternativo: alt, atualizadoPor: autor, atualizadoEm: em };
  }

  removerPreset(corpo: Record<string, unknown>) {
    const autor = this.validarAutor(corpo.autor);
    const canal = corpo.escopo === 'global' ? '*' : this.validarId(corpo.canal, 'canal');
    const etapa = corpo.escopo === 'canal' ? '*' : corpo.etapa === undefined ? '*' : this.validarEtapa(corpo.etapa);
    const n = this.db.prepare('DELETE FROM morph_presets WHERE canal = ? AND etapa = ?').run(canal, etapa).changes;
    if (n) this.db.prepare('INSERT INTO morph_presets_historico (canal, etapa, acao, conteudo, autor, em) VALUES (?,?,?,?,?,?)').run(canal, etapa, 'remover', null, autor, agora());
    return { removido: n > 0 };
  }

  // ---------- modelo efetivo por execução ----------
  private tentativas(execucaoId: string) {
    return (this.db.prepare('SELECT * FROM morph_execucao_modelos WHERE execucao_id = ? ORDER BY tentativa').all(execucaoId) as Record<string, unknown>[]).map(l => ({
      tentativa: Number(l.tentativa), canal: String(l.canal), etapa: String(l.etapa), nivel: String(l.nivel), provedor: String(l.provedor), modelo: String(l.modelo),
      esforco: String(l.esforco), motivo: String(l.motivo), deModelo: (l.de_modelo as string | null) ?? null, detalhe: (l.detalhe as string | null) ?? null,
      verificado: Boolean(l.verificado), registradoEm: String(l.registrado_em),
    }));
  }

  execucao(execucaoId: string) {
    this.validarId(execucaoId, 'execucaoId');
    const t = this.tentativas(execucaoId);
    if (!t.length) throw new ConexoesErro(404, 'Nenhum modelo registrado para esta execução.');
    return { execucaoId, efetivo: t.filter(x => !x.motivo.startsWith('limite_sem_')).at(-1), tentativas: t };
  }

  /** Grava o modelo e o esforço efetivos (preset resolvido) da execução. Repetir não duplica. */
  registrarEfetivo(execucaoId: string, canal: string, etapa: string) {
    this.validarId(execucaoId, 'execucaoId');
    if (!this.tentativas(execucaoId).length) {
      const r = this.resolver(canal, etapa);
      this.db.prepare(`INSERT INTO morph_execucao_modelos (execucao_id, tentativa, canal, etapa, nivel, provedor, modelo, esforco, motivo, verificado, alternativo, registrado_em)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(execucaoId, 1, r.canal, r.etapa, r.nivel, r.preset.provedor, r.preset.modelo, r.preset.esforco, 'preset', r.verificado ? 1 : 0, r.alternativo ? JSON.stringify(r.alternativo) : null, agora());
    }
    return this.execucao(execucaoId);
  }

  /**
   * Limite de uso do modelo: troca para o alternativo AUTORIZADO do preset (congelado no registro da execução) e registra a troca.
   * Sem alternativo autorizado, ou se o alternativo também bateu o limite, nada é trocado: o bloqueio fica registrado.
   */
  async registrarLimiteDeUso(execucaoId: string, detalhe: unknown, encaminhar?: (de: ModeloEscolhido & { motivo: string; anterior: string }) => Promise<void>) {
    const ate = this.tentativas(execucaoId);
    if (!ate.length) throw new ConexoesErro(404, 'Nenhum modelo registrado para esta execução.');
    const atual = ate.filter(t => !t.motivo.startsWith('limite_sem_')).at(-1)!;
    const texto = typeof detalhe === 'string' ? detalhe.slice(0, 300) : null;
    const primeira = this.db.prepare('SELECT alternativo FROM morph_execucao_modelos WHERE execucao_id = ? AND tentativa = 1').get(execucaoId) as { alternativo: string | null };
    const alt = primeira.alternativo ? JSON.parse(primeira.alternativo) as Alternativo : null;
    const jaTrocou = ate.some(t => t.motivo === 'limite_de_uso');
    const proximo = Math.max(...ate.map(t => t.tentativa)) + 1;
    if (!alt || jaTrocou) {
      this.db.prepare(`INSERT INTO morph_execucao_modelos (execucao_id, tentativa, canal, etapa, nivel, provedor, modelo, esforco, motivo, detalhe, verificado, registrado_em)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(execucaoId, proximo, atual.canal, atual.etapa, atual.nivel, atual.provedor, atual.modelo, atual.esforco, 'limite_sem_alternativo', texto, atual.verificado ? 1 : 0, agora());
      throw new ConexoesErro(409, alt ? 'O alternativo autorizado também bateu o limite; a etapa fica parada.' : 'O preset não tem alternativo autorizado; nada foi trocado.', 'SEM_ALTERNATIVO_AUTORIZADO', { efetivo: atual });
    }
    // A troca só vale se a execução realmente receber o alternativo: sem caminho de retomada, nada é trocado nem registrado como trocado.
    if (!encaminhar) {
      this.db.prepare(`INSERT INTO morph_execucao_modelos (execucao_id, tentativa, canal, etapa, nivel, provedor, modelo, esforco, motivo, detalhe, verificado, registrado_em)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(execucaoId, proximo, atual.canal, atual.etapa, atual.nivel, atual.provedor, atual.modelo, atual.esforco, 'limite_sem_retomada', texto, atual.verificado ? 1 : 0, agora());
      throw new ConexoesErro(409, 'Não há execução em andamento para retomar com o alternativo; nada foi trocado.', 'SEM_CAMINHO_DE_RETOMADA', { efetivo: atual });
    }
    await encaminhar({ provedor: alt.provedor, modelo: alt.modelo, esforco: alt.esforco, anterior: `${atual.provedor}/${atual.modelo}/${atual.esforco}`, motivo: texto ?? 'limite de uso do modelo' });
    const motivo = this.conferir(alt);
    this.db.prepare(`INSERT INTO morph_execucao_modelos (execucao_id, tentativa, canal, etapa, nivel, provedor, modelo, esforco, motivo, de_modelo, detalhe, verificado, registrado_em)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(execucaoId, proximo, atual.canal, atual.etapa, atual.nivel, alt.provedor, alt.modelo, alt.esforco, 'limite_de_uso', atual.modelo, texto, motivo === null ? 1 : 0, agora());
    return this.execucao(execucaoId);
  }
}

export function criarConexoes(db: DatabaseSync, env: NodeJS.ProcessEnv = process.env): Conexoes {
  // MORPH_CONEXOES=fake: registro vazio; os testes registram provedores simulados.
  return new Conexoes(db, env.MORPH_CONEXOES === 'fake' ? [] : provedoresReais());
}
