import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { camposLista, camposTexto, etapasDeCanal, type Canal, type CanalComVinculos, type EtapaDeCanal, type Perfil, type Rascunho, type VinculoExterno } from '../../../shared/morph-canais.js';
import type { Execucao } from './execucao.js';
import { BrainConflito, BrainIndisponivel, type PortaBrain } from './brain-port.js';
import { CaminhoInseguro } from './arquivos-seguranca.js';

export class CanaisErro extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

const RAIZ = '02-projetos/CANAIS';
const ID = /^[a-z0-9][a-z0-9-]{1,60}$/;
const IDIOMA = /^[a-z]{2}(-[A-Z]{2})?$/;

export function slugDe(nome: string): string {
  return nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/g, '');
}

/** Nome do Oráculo: sem barras, caracteres de caminho ou controle, e sem começar com ponto. */
export function nomeValido(nome: unknown): nome is string {
  return typeof nome === 'string' && nome.trim().length > 0 && nome.trim().length <= 80 && !/^\.|[\\/:*?"<>|\u0000-\u001F]/u.test(nome.trim());
}

export function validarPerfil(bruto: unknown): Perfil {
  if (bruto === undefined || bruto === null) return {};
  if (typeof bruto !== 'object' || Array.isArray(bruto)) throw new CanaisErro(400, 'perfil deve ser um objeto.');
  const saida: Record<string, string | string[]> = {};
  for (const [chave, valor] of Object.entries(bruto)) {
    if ((camposTexto as readonly string[]).includes(chave)) {
      if (typeof valor !== 'string' || valor.length > 4000) throw new CanaisErro(400, `Campo ${chave} inválido.`);
      saida[chave] = valor.trim();
    } else if ((camposLista as readonly string[]).includes(chave)) {
      if (!Array.isArray(valor) || valor.length > 50 || valor.some(v => typeof v !== 'string' || v.length > 300)) throw new CanaisErro(400, `Campo ${chave} inválido.`);
      saida[chave] = valor.map(v => v.trim()).filter(Boolean);
    } else throw new CanaisErro(400, `Campo ${chave} desconhecido.`);
  }
  return saida as Perfil;
}

function etapaValida(v: unknown): EtapaDeCanal {
  if (!(etapasDeCanal as readonly unknown[]).includes(v)) throw new CanaisErro(400, 'etapa inválida.');
  return v as EtapaDeCanal;
}
function idiomaValido(v: unknown): string {
  if (typeof v !== 'string' || !IDIOMA.test(v)) throw new CanaisErro(400, 'idioma inválido (ex.: pt-BR).');
  return v;
}

interface Registro {
  contract: 'morph-canal'; schema_version: 1; channel_id: string; nome: string; nomes_anteriores: { nome: string; ate: string }[];
  etapa: EtapaDeCanal; idioma: string; perfil: Perfil; versao: number; criado_em: string; atualizado_em: string;
}

const registroDe = (c: Canal): Registro => ({
  contract: 'morph-canal', schema_version: 1, channel_id: c.id, nome: c.nome, nomes_anteriores: c.nomesAnteriores, etapa: c.etapa,
  idioma: c.idioma, perfil: c.perfil, versao: c.versao, criado_em: c.criadoEm, atualizado_em: c.atualizadoEm,
});

/** Serializa seções críticas por chave (um processo só): leitura, comparação de versão e escrita viram uma operação. */
export class Trancas {
  private readonly filas = new Map<string, Promise<unknown>>();
  async com<T>(chave: string, f: () => Promise<T>): Promise<T> {
    const anterior = this.filas.get(chave) ?? Promise.resolve();
    const atual = anterior.catch(() => undefined).then(f);
    const marca = atual.catch(() => undefined);
    this.filas.set(chave, marca);
    try { return await atual; } finally { if (this.filas.get(chave) === marca) this.filas.delete(chave); }
  }
}

/**
 * Channel Manager: identidade permanente (channel_id nunca muda; renomear só troca o nome e guarda o anterior), cadastro local
 * no TARS-BRAIN (fonte de verdade) e vínculo externo no SQLite, separados. O MORPH nunca cria conta em plataforma.
 */
export class Canais {
  private readonly trancas = new Trancas();

  constructor(
    private readonly brain: PortaBrain,
    private readonly db: DatabaseSync,
    private readonly youtube: { list(): { id: string; title: string }[] },
    private readonly execucao: Execucao,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS morph_vinculos (
      canal_id TEXT NOT NULL, plataforma TEXT NOT NULL, conta_id TEXT NOT NULL, titulo TEXT NOT NULL, vinculado_em TEXT NOT NULL,
      PRIMARY KEY (canal_id, plataforma), UNIQUE (plataforma, conta_id));
      CREATE TABLE IF NOT EXISTS morph_canal_rascunhos (
      id TEXT PRIMARY KEY, estado TEXT NOT NULL, dados TEXT NOT NULL, execucao_id TEXT, canal_id TEXT, criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL)`);
  }

  private async erro<T>(f: () => Promise<T>): Promise<T> {
    try { return await f(); } catch (e) {
      if (e instanceof CanaisErro) throw e;
      if (e instanceof BrainIndisponivel) throw new CanaisErro(503, 'TARS-BRAIN indisponível.');
      if (e instanceof BrainConflito) throw new CanaisErro(409, e.message);
      if (e instanceof CaminhoInseguro) throw new CanaisErro(400, 'Caminho recusado.');
      throw e;
    }
  }

  /** Pasta e canal por channel_id (para módulos que guardam arquivos no canal, como o DNA). */
  async exigirLocalizar(id: string): Promise<{ pasta: string; canal: Canal }> {
    return this.erro(async () => {
      const a = await this.localizar(id);
      if (!a) throw new CanaisErro(404, 'Canal indisponível.');
      return a;
    });
  }

  /** Pasta (NN-slug) e canal, por channel_id. A pasta não muda ao renomear. */
  async localizar(id: string): Promise<{ pasta: string; canal: Canal } | null> {
    for (const pasta of await this.brain.listarPastas(RAIZ)) {
      const c = await this.ler(pasta);
      if (c?.id === id) return { pasta, canal: c };
    }
    return null;
  }

  private async ler(pasta: string): Promise<Canal | null> {
    try {
      const r = await this.brain.lerJson(`${RAIZ}/${pasta}/canal/canal.json`) as Registro | null;
      if (r && r.contract === 'morph-canal' && typeof r.channel_id === 'string') {
        return { id: r.channel_id, nome: r.nome, nomesAnteriores: r.nomes_anteriores ?? [], etapa: r.etapa, idioma: r.idioma, perfil: r.perfil ?? {}, versao: r.versao, criadoEm: r.criado_em, atualizadoEm: r.atualizado_em, origem: 'morph', somenteLeitura: false };
      }
      const dna = await this.brain.lerJson(`${RAIZ}/${pasta}/canal/canal-dna.json`) as Record<string, unknown> | null;
      if (dna && typeof dna.channel_id === 'string') {
        return { id: dna.channel_id, nome: typeof dna.name === 'string' ? dna.name : dna.channel_id, nomesAnteriores: [], etapa: dna.status === 'piloto' || dna.status === 'ativo' ? 'ativo' : 'organizando', idioma: 'pt-BR', perfil: {}, versao: 0, criadoEm: '', atualizadoEm: '', origem: 'legado', somenteLeitura: true };
      }
    } catch { /* pasta sem canal legível */ }
    return null;
  }

  private vinculos(id: string): VinculoExterno[] {
    return (this.db.prepare('SELECT plataforma, conta_id, titulo, vinculado_em FROM morph_vinculos WHERE canal_id = ?').all(id) as { plataforma: 'youtube'; conta_id: string; titulo: string; vinculado_em: string }[])
      .map(v => ({ plataforma: v.plataforma, contaId: v.conta_id, titulo: v.titulo, vinculadoEm: v.vinculado_em }));
  }

  async listar(): Promise<CanalComVinculos[]> {
    return this.erro(async () => {
      const saida: CanalComVinculos[] = [];
      for (const pasta of await this.brain.listarPastas(RAIZ)) {
        const c = await this.ler(pasta);
        if (c) saida.push({ ...c, vinculos: this.vinculos(c.id) });
      }
      return saida.sort((a, b) => a.id.localeCompare(b.id));
    });
  }

  async obter(id: string): Promise<CanalComVinculos> {
    return this.erro(async () => {
      const a = await this.localizar(id);
      if (!a) throw new CanaisErro(404, 'Canal indisponível.');
      return { ...a.canal, vinculos: this.vinculos(id) };
    });
  }

  async criar(entrada: { nome: unknown; idioma?: unknown; etapa?: unknown; perfil?: unknown }): Promise<CanalComVinculos> {
    if (!nomeValido(entrada.nome)) throw new CanaisErro(400, 'Nome inválido.');
    const nome = entrada.nome.trim();
    const idioma = entrada.idioma === undefined ? 'pt-BR' : idiomaValido(entrada.idioma);
    const etapa = entrada.etapa === undefined ? 'organizando' : etapaValida(entrada.etapa);
    const perfil = validarPerfil(entrada.perfil);
    // Criações são serializadas e, se ainda assim o destino já existir (outro processo), recalculam id e número.
    return this.trancas.com('criar', () => this.erro(async () => {
      for (let tentativa = 0; tentativa < 5; tentativa++) {
        const pastas = await this.brain.listarPastas(RAIZ);
        const existentes = new Set<string>();
        for (const p of pastas) { const c = await this.ler(p); if (c) existentes.add(c.id); }
        const base = slugDe(nome);
        if (base.length < 2) throw new CanaisErro(400, 'O nome precisa ter letras ou números.');
        let id = base;
        for (let n = 2; existentes.has(id); n++) id = `${base}-${n}`;
        if (!ID.test(id)) throw new CanaisErro(400, 'Nome inválido.');
        // O número da pasta nunca é reaproveitado: usa o maior existente + 1 (README de CANAIS).
        const proximo = Math.max(0, ...pastas.map(p => Number(/^(\d{2,})-/.exec(p)?.[1] ?? 0))) + 1;
        const pasta = `${String(proximo).padStart(2, '0')}-${id}`;
        const agora = new Date().toISOString();
        const canal: Canal = { id, nome, nomesAnteriores: [], etapa, idioma, perfil, versao: 1, criadoEm: agora, atualizadoEm: agora, origem: 'morph', somenteLeitura: false };
        try { await this.brain.escreverJson(`${RAIZ}/${pasta}/canal/canal.json`, registroDe(canal), { criar: true }); } catch (e) {
          if (e instanceof BrainConflito) continue;
          throw e;
        }
        return { ...canal, vinculos: [] };
      }
      throw new CanaisErro(409, 'Não foi possível reservar a identidade do canal; tente de novo.');
    }));
  }

  private async gravar(id: string, versao: unknown, mudar: (c: Canal) => void): Promise<CanalComVinculos> {
    // Leitura, comparação da versão e escrita ficam sob uma tranca por canal: duas atualizações com a mesma versão não passam as duas.
    return this.trancas.com(`canal:${id}`, () => this.erro(async () => {
      const a = await this.localizar(id);
      if (!a) throw new CanaisErro(404, 'Canal indisponível.');
      if (a.canal.somenteLeitura) throw new CanaisErro(409, 'Canal legado: só leitura até a migração do Jardim Vertical (M11).');
      if (typeof versao !== 'number' || versao !== a.canal.versao) throw new CanaisErro(409, 'O canal mudou: leia de novo e envie a versão atual.');
      const novo: Canal = { ...a.canal, perfil: { ...a.canal.perfil } };
      mudar(novo);
      novo.versao = a.canal.versao + 1;
      novo.atualizadoEm = new Date().toISOString();
      await this.brain.escreverJson(`${RAIZ}/${a.pasta}/canal/canal.json`, registroDe(novo));
      return { ...novo, vinculos: this.vinculos(id) };
    }));
  }

  async atualizar(id: string, corpo: { versao?: unknown; perfil?: unknown; etapa?: unknown; idioma?: unknown }): Promise<CanalComVinculos> {
    const perfil = corpo.perfil === undefined ? null : validarPerfil(corpo.perfil);
    const etapa = corpo.etapa === undefined ? null : etapaValida(corpo.etapa);
    const idioma = corpo.idioma === undefined ? null : idiomaValido(corpo.idioma);
    return this.gravar(id, corpo.versao, c => {
      if (perfil) c.perfil = { ...c.perfil, ...perfil };
      if (etapa) c.etapa = etapa;
      if (idioma) c.idioma = idioma;
    });
  }

  /** Renomear troca só o nome exibido: id, pasta, vínculos e links permanecem. O nome anterior fica no histórico. */
  async renomear(id: string, corpo: { versao?: unknown; nome?: unknown }): Promise<CanalComVinculos> {
    if (!nomeValido(corpo.nome)) throw new CanaisErro(400, 'Nome inválido.');
    const nome = corpo.nome.trim();
    return this.gravar(id, corpo.versao, c => {
      if (c.nome === nome) return;
      c.nomesAnteriores = [...c.nomesAnteriores, { nome: c.nome, ate: new Date().toISOString() }];
      c.nome = nome;
    });
  }

  /** Vincula uma conta que já passou pelo OAuth oficial. Nunca cria nem autentica conta: só associa o que o Google autorizou. */
  async vincularYoutube(id: string, contaId: unknown): Promise<CanalComVinculos> {
    if (typeof contaId !== 'string' || !contaId) throw new CanaisErro(400, 'Informe a conta do YouTube.');
    const canal = await this.obter(id);
    const conta = this.youtube.list().find(c => c.id === contaId);
    if (!conta) throw new CanaisErro(404, 'Conta do YouTube não autorizada no Dashboard. Conecte pelo OAuth oficial primeiro.');
    const outro = this.db.prepare("SELECT canal_id FROM morph_vinculos WHERE plataforma = 'youtube' AND conta_id = ?").get(contaId) as { canal_id: string } | undefined;
    if (outro && outro.canal_id !== id) throw new CanaisErro(409, 'Essa conta já está vinculada a outro canal.');
    this.db.prepare("INSERT OR REPLACE INTO morph_vinculos (canal_id, plataforma, conta_id, titulo, vinculado_em) VALUES (?, 'youtube', ?, ?, ?)").run(id, conta.id, conta.title, new Date().toISOString());
    return { ...canal, vinculos: this.vinculos(id) };
  }

  /** Remove só a associação local. A autorização da conta se revoga no Google, não aqui. */
  async desvincularYoutube(id: string): Promise<CanalComVinculos> {
    const canal = await this.obter(id);
    this.db.prepare("DELETE FROM morph_vinculos WHERE canal_id = ? AND plataforma = 'youtube'").run(id);
    return { ...canal, vinculos: this.vinculos(id) };
  }

  // ---- Assistente (wizard conversacional pela Execution port) ----

  private rascunho(id: string): Rascunho {
    const l = this.db.prepare('SELECT id, estado, dados, execucao_id, canal_id FROM morph_canal_rascunhos WHERE id = ?').get(id) as { id: string; estado: Rascunho['estado']; dados: string; execucao_id: string | null; canal_id: string | null } | undefined;
    if (!l) throw new CanaisErro(404, 'Rascunho indisponível.');
    const d = JSON.parse(l.dados) as Pick<Rascunho, 'nome' | 'idioma' | 'etapa' | 'perfil'>;
    return { id: l.id, estado: l.estado, nome: d.nome, idioma: d.idioma, etapa: d.etapa, perfil: d.perfil, execucaoId: l.execucao_id, canalId: l.canal_id };
  }

  /**
   * Abre o assistente: o agente central conduz a conversa (Execution port) e preenche o rascunho pela API.
   * O rascunho só existe se a porta aceitou o pedido; com o Orca fora do ar o erro é explícito e nada é criado.
   */
  async iniciarAssistente(corpo: { mensagem?: unknown }): Promise<{ rascunho: Rascunho; execucao: unknown }> {
    const mensagem = typeof corpo.mensagem === 'string' ? corpo.mensagem.trim().slice(0, 2000) : '';
    const id = randomUUID();
    // O rascunho existe antes do handoff: um agente rápido pode responder logo ao recebê-lo. Se a porta recusar, ele é removido.
    const dados = { nome: '', idioma: 'pt-BR', etapa: 'organizando' as EtapaDeCanal, perfil: {} };
    const agora = new Date().toISOString();
    this.db.prepare("INSERT INTO morph_canal_rascunhos (id, estado, dados, execucao_id, criado_em, atualizado_em) VALUES (?, 'aberto', ?, NULL, ?, ?)").run(id, JSON.stringify(dados), agora, agora);
    try {
      const execucao = await this.execucao.run({
        videoId: `canal-${id}`, etapa: 'canal_assistente', titulo: 'Cadastro de canal pelo assistente',
        handoff: {
          ids: [id], caminhos: [],
          delta: `Conduza por conversa o cadastro de um canal novo. Preencha o rascunho ${id} por POST /api/morph/canais/rascunhos/${id}/perfil. ${mensagem ? `Pedido inicial: ${mensagem}` : ''}`.trim(),
          criterioDePronto: 'Rascunho com nome, idioma e os campos que Samuel respondeu, pronto para ele confirmar no Dashboard.',
          limites: 'Não criar conta externa, não confirmar o rascunho em nome do Samuel, não escrever no TARS-BRAIN.', destino: `rascunho ${id}`,
        },
      });
      this.db.prepare('UPDATE morph_canal_rascunhos SET execucao_id = ?, atualizado_em = ? WHERE id = ?').run(execucao.ref.id, new Date().toISOString(), id);
      return { rascunho: this.rascunho(id), execucao };
    } catch (erro) {
      this.db.prepare('DELETE FROM morph_canal_rascunhos WHERE id = ?').run(id);
      throw erro;
    }
  }

  async obterRascunho(id: string): Promise<{ rascunho: Rascunho; execucao: unknown }> {
    const rascunho = this.rascunho(id);
    return { rascunho, execucao: rascunho.execucaoId && rascunho.estado === 'aberto' ? await this.execucao.status(rascunho.execucaoId) : null };
  }

  atualizarRascunho(id: string, corpo: { nome?: unknown; idioma?: unknown; etapa?: unknown; perfil?: unknown }): Rascunho {
    const r = this.rascunho(id);
    if (r.estado !== 'aberto') throw new CanaisErro(409, 'O rascunho já foi encerrado.');
    const novo = {
      nome: corpo.nome === undefined ? r.nome : nomeValido(corpo.nome) ? corpo.nome.trim() : (() => { throw new CanaisErro(400, 'Nome inválido.'); })(),
      idioma: corpo.idioma === undefined ? r.idioma : idiomaValido(corpo.idioma),
      etapa: corpo.etapa === undefined ? r.etapa : etapaValida(corpo.etapa),
      perfil: { ...r.perfil, ...validarPerfil(corpo.perfil) },
    };
    this.db.prepare('UPDATE morph_canal_rascunhos SET dados = ?, atualizado_em = ? WHERE id = ?').run(JSON.stringify(novo), new Date().toISOString(), id);
    return this.rascunho(id);
  }

  /** Só a confirmação explícita cria o canal; o assistente propõe, quem confirma é o Samuel. */
  async confirmarRascunho(id: string, corpo: { confirmar?: unknown }): Promise<CanalComVinculos> {
    if (corpo.confirmar !== true) throw new CanaisErro(400, 'Confirme explicitamente (confirmar: true).');
    const r = this.rascunho(id);
    if (r.estado !== 'aberto') throw new CanaisErro(409, 'O rascunho já foi encerrado.');
    const canal = await this.criar({ nome: r.nome, idioma: r.idioma, etapa: r.etapa, perfil: r.perfil });
    this.db.prepare("UPDATE morph_canal_rascunhos SET estado = 'confirmado', canal_id = ?, atualizado_em = ? WHERE id = ?").run(canal.id, new Date().toISOString(), id);
    return canal;
  }
}
