import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { tiposReferencia, type ConversaChat, type ConversaCompleta, type EstadoChat, type EstadoMensagemChat, type MensagemChat, type ReferenciaChat, type RespostaChat, type TipoReferencia } from '../../../shared/morph-chat.js';
import type { ModoExecucao, PedidoDeEtapa } from '../../../shared/morph-execucao.js';
import { etapasPreset, type Conexoes } from './conexoes.js';
import { ExecucaoErro, type Execucao } from './execucao.js';

export class ChatErro extends Error {
  constructor(readonly status: number, mensagem: string, readonly codigo?: string) { super(mensagem); }
}

const MAX_REFERENCIAS = 20;
const MAX_TEXTO = 1000;
const VALOR = /^[\p{L}\p{N}][\p{L}\p{N} ._:@#/+-]{0,119}$/u;
const CONVERSA = /^[0-9a-f-]{36}$/;
const semControle = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
const LIMITE_STANDALONE = 'Standalone: a CLI direta (Codex, Claude Code ou Antigravity) responde pelo mesmo executor das etapas, só leitura, e só com o preset de Conexões testado e verificado. Sem execução real ligada (MORPH_STANDALONE_EXECUTAR) ou sem preset verificado, nada é enviado.';
const LIMITE_ORCA = 'O pedido vai ao Item do vídeo no TARS e a resposta volta como comentário do TARS no Item que cita o marcador do pedido; sem esse marcador, nada é atribuído a esta conversa.';

/**
 * Valida e normaliza as referências SELECIONADAS. É a única porta de entrada do contexto: tipo fora da lista, valor inválido ou
 * excesso de itens recusam o envio inteiro (nada é descartado em silêncio). Campos extras do objeto são ignorados.
 */
export function validarReferencias(bruto: unknown): ReferenciaChat[] {
  if (bruto === undefined) return [];
  if (!Array.isArray(bruto)) throw new ChatErro(400, 'referencias deve ser uma lista.');
  if (bruto.length > MAX_REFERENCIAS) throw new ChatErro(400, `Selecione no máximo ${MAX_REFERENCIAS} referências.`);
  const vistas = new Set<string>();
  const saida: ReferenciaChat[] = [];
  for (const r of bruto) {
    const o = r && typeof r === 'object' ? r as Record<string, unknown> : null;
    const tipo = o?.tipo;
    if (typeof tipo !== 'string' || !(tiposReferencia as readonly string[]).includes(tipo)) throw new ChatErro(400, `Tipo de referência não permitido: ${typeof tipo === 'string' ? tipo.slice(0, 30) : '?'}.`);
    const valor = typeof o?.valor === 'string' ? o.valor.trim() : '';
    if (!VALOR.test(valor)) throw new ChatErro(400, `Valor inválido para a referência "${tipo}".`);
    const chave = `${tipo}\u0000${valor}`;
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    const rotulo = typeof o?.rotulo === 'string' ? semControle(o.rotulo).slice(0, 80) : '';
    saida.push({ tipo: tipo as TipoReferencia, valor, ...(rotulo ? { rotulo } : {}) });
  }
  return saida;
}

interface LinhaMensagem { id: string; conversa_id: string; texto: string; modo: string; estado: string; referencias: string; item: number | null; modelo: string | null; detalhe: string | null; execucao_id: string | null; cursor: string | null; criada_em: string }

export interface OpcoesChat { modo: () => ModoExecucao }

/**
 * Conversas e referências do chat contextual. Estado operacional no SQLite; o envio e a leitura da resposta usam a Execution port já
 * existente: Orca Mode = pedido contextual ao Item do TARS (resposta lida dos comentários do Item); Standalone = a mesma execução de etapa
 * da CLI direta (`Execucao.run`, com lease), sem fila nem executor paralelos.
 */
export class Chat {
  constructor(private readonly db: DatabaseSync, private readonly execucao: Execucao, private readonly conexoes: Conexoes, private readonly o: OpcoesChat) {
    db.exec(`CREATE TABLE IF NOT EXISTS morph_chat_conversas (id TEXT PRIMARY KEY, titulo TEXT NOT NULL, criada_em TEXT NOT NULL, atualizada_em TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_chat_mensagens (
        id TEXT PRIMARY KEY, conversa_id TEXT NOT NULL REFERENCES morph_chat_conversas(id), texto TEXT NOT NULL, modo TEXT NOT NULL, estado TEXT NOT NULL,
        referencias TEXT NOT NULL, item INTEGER, modelo TEXT, detalhe TEXT, execucao_id TEXT, cursor TEXT, criada_em TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS morph_chat_mensagens_conversa ON morph_chat_mensagens (conversa_id, criada_em);
      CREATE TABLE IF NOT EXISTS morph_chat_respostas (
        id TEXT PRIMARY KEY, mensagem_id TEXT NOT NULL REFERENCES morph_chat_mensagens(id), conversa_id TEXT NOT NULL, origem TEXT NOT NULL, evento TEXT NOT NULL,
        texto TEXT NOT NULL, recebida_em TEXT NOT NULL, UNIQUE (mensagem_id, evento))`);
    // bancos criados pela primeira versão (sem leitura de resposta)
    const colunas = (db.prepare('PRAGMA table_info(morph_chat_mensagens)').all() as unknown as { name: string }[]).map(c => c.name);
    for (const c of ['execucao_id', 'cursor']) if (!colunas.includes(c)) db.exec(`ALTER TABLE morph_chat_mensagens ADD COLUMN ${c} TEXT`);
  }

  async estado(): Promise<EstadoChat> {
    const modo = this.o.modo();
    if (modo === 'orca') return { modo, respostaDisponivel: true, limite: LIMITE_ORCA };
    let ligada = false;
    try { ligada = (await this.execucao.capacidades()).disponivel; } catch { /* sem porta: indisponível */ }
    return { modo, respostaDisponivel: ligada, limite: LIMITE_STANDALONE };
  }

  criarConversa(tituloBruto?: unknown): ConversaChat {
    const titulo = typeof tituloBruto === 'string' ? semControle(tituloBruto).slice(0, 80) : '';
    const id = randomUUID(); const agora = new Date().toISOString();
    this.db.prepare('INSERT INTO morph_chat_conversas (id, titulo, criada_em, atualizada_em) VALUES (?,?,?,?)').run(id, titulo || 'Nova conversa', agora, agora);
    return { id, titulo: titulo || 'Nova conversa', criadaEm: agora, atualizadaEm: agora, mensagens: 0 };
  }

  listar(): ConversaChat[] {
    return (this.db.prepare(`SELECT c.id, c.titulo, c.criada_em, c.atualizada_em, (SELECT COUNT(*) FROM morph_chat_mensagens m WHERE m.conversa_id = c.id) AS n
      FROM morph_chat_conversas c ORDER BY c.atualizada_em DESC, c.id LIMIT 200`).all() as unknown as { id: string; titulo: string; criada_em: string; atualizada_em: string; n: number }[])
      .map(l => ({ id: l.id, titulo: l.titulo, criadaEm: l.criada_em, atualizadaEm: l.atualizada_em, mensagens: l.n }));
  }

  obter(id: string): ConversaCompleta {
    const c = this.conversa(id);
    const lista = (this.db.prepare('SELECT * FROM morph_chat_mensagens WHERE conversa_id = ? ORDER BY criada_em, rowid').all(id) as unknown as LinhaMensagem[]).map(l => this.mensagem(l));
    return { id: c.id, titulo: c.titulo, criadaEm: c.criadaEm, atualizadaEm: c.atualizadaEm, mensagens: lista.length, mensagensLista: lista, referenciasAtuais: lista.at(-1)?.referencias ?? [] };
  }

  private conversa(id: string): ConversaChat {
    if (!CONVERSA.test(id)) throw new ChatErro(404, 'Conversa inexistente.');
    const l = this.db.prepare('SELECT id, titulo, criada_em, atualizada_em FROM morph_chat_conversas WHERE id = ?').get(id) as { id: string; titulo: string; criada_em: string; atualizada_em: string } | undefined;
    if (!l) throw new ChatErro(404, 'Conversa inexistente.');
    return { id: l.id, titulo: l.titulo, criadaEm: l.criada_em, atualizadaEm: l.atualizada_em, mensagens: 0 };
  }

  private respostas(mensagemId: string): RespostaChat[] {
    return (this.db.prepare('SELECT id, origem, texto, recebida_em FROM morph_chat_respostas WHERE mensagem_id = ? ORDER BY recebida_em, rowid').all(mensagemId) as unknown as { id: string; origem: string; texto: string; recebida_em: string }[])
      .map(r => ({ id: r.id, origem: r.origem as RespostaChat['origem'], texto: r.texto, recebidaEm: r.recebida_em }));
  }

  private mensagem(l: LinhaMensagem): MensagemChat {
    return { id: l.id, conversaId: l.conversa_id, texto: l.texto, modo: l.modo as MensagemChat['modo'], estado: l.estado as EstadoMensagemChat, referencias: JSON.parse(l.referencias) as ReferenciaChat[], item: l.item, modelo: l.modelo ? JSON.parse(l.modelo) : null, detalhe: l.detalhe, execucaoId: l.execucao_id, respostas: this.respostas(l.id), criadaEm: l.criada_em };
  }

  /** O contexto enviado é construído SÓ a partir das referências selecionadas (nada mais do corpo da requisição entra). */
  static contexto(referencias: ReferenciaChat[]): string {
    return JSON.stringify({ origem: 'chat-contextual-morph', referencias: referencias.map(r => ({ tipo: r.tipo, valor: r.valor, ...(r.rotulo ? { rotulo: r.rotulo } : {}) })) });
  }

  private tocar(conversa: ConversaChat, texto: string) {
    const titulo = conversa.titulo === 'Nova conversa' ? texto.slice(0, 60) : conversa.titulo;
    this.db.prepare('UPDATE morph_chat_conversas SET titulo = ?, atualizada_em = ? WHERE id = ?').run(titulo, new Date().toISOString(), conversa.id);
  }

  async enviar(conversaId: string, corpo: Record<string, unknown>): Promise<MensagemChat> {
    const conversa = this.conversa(conversaId);
    const texto = typeof corpo.texto === 'string' ? corpo.texto.trim() : '';
    if (!texto || texto.length > MAX_TEXTO) throw new ChatErro(400, `Escreva uma mensagem de até ${MAX_TEXTO} caracteres.`);
    if (corpo.confirmado !== true) throw new ChatErro(400, 'Confirme explicitamente o envio (confirmado: true).');
    const referencias = validarReferencias(corpo.referencias);
    const modo = this.o.modo();
    const video = referencias.find(r => r.tipo === 'video')?.valor;
    const id = randomUUID(); const agora = new Date().toISOString();
    const gravar = (estado: EstadoMensagemChat, extra: { item?: number | null; modelo?: MensagemChat['modelo']; detalhe?: string | null; execucaoId?: string | null; cursor?: string | null }) =>
      this.db.prepare('INSERT INTO morph_chat_mensagens (id, conversa_id, texto, modo, estado, referencias, item, modelo, detalhe, execucao_id, cursor, criada_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(id, conversa.id, texto, modo, estado, JSON.stringify(referencias), extra.item ?? null, extra.modelo ? JSON.stringify(extra.modelo) : null, extra.detalhe ?? null, extra.execucaoId ?? null, extra.cursor ?? null, agora);
    const falhar = (e: unknown, extra: { item?: number | null; modelo?: MensagemChat['modelo'] }): never => {
      gravar('falhou', { ...extra, detalhe: e instanceof Error ? e.message.slice(0, 300) : 'Falha ao enviar.' }); this.tocar(conversa, texto);
      throw e;
    };
    if (modo === 'orca') {
      if (!video) throw new ChatErro(409, 'Selecione o vídeo como referência: o pedido vai ao Item do vídeo no TARS.', 'SEM_VIDEO');
      const item = this.execucao.itemDoVideo(video);
      if (!item) throw new ChatErro(409, 'Este vídeo ainda não tem um Item TARS vinculado; nada foi enviado.', 'SEM_ITEM');
      const doItem = referencias.find(r => r.tipo === 'item');
      if (doItem && doItem.valor !== String(item)) throw new ChatErro(409, `O Item selecionado (${doItem.valor}) não é o Item do vídeo (#${item}); nada foi enviado.`, 'ITEM_DIVERGENTE');
      let cursor: string | null = null;
      try { cursor = (await this.execucao.contextualizar(video, Chat.contexto(referencias), texto, id)).cursor ?? null; } catch (e) { return falhar(e, { item }); }
      gravar('enviada', { item, cursor }); this.tocar(conversa, texto);
    } else {
      await this.enviarStandalone(conversa, id, texto, referencias, video, gravar, falhar);
    }
    return this.mensagem(this.db.prepare('SELECT * FROM morph_chat_mensagens WHERE id = ?').get(id) as unknown as LinhaMensagem);
  }

  private async enviarStandalone(conversa: ConversaChat, id: string, texto: string, referencias: ReferenciaChat[], video: string | undefined,
    gravar: (e: EstadoMensagemChat, x: { item?: number | null; modelo?: MensagemChat['modelo']; detalhe?: string | null; execucaoId?: string | null }) => unknown, falhar: (e: unknown, x: { modelo?: MensagemChat['modelo'] }) => never) {
    const canal = referencias.find(r => r.tipo === 'canal')?.valor ?? 'global';
    const e = referencias.find(r => r.tipo === 'etapa')?.valor;
    const etapa = e && (etapasPreset as readonly string[]).includes(e) ? e : 'engenharia';
    const p = this.conexoes.resolver(canal, etapa); // só o preset configurado; o alternativo nunca é usado aqui
    const modelo: NonNullable<MensagemChat['modelo']> = { ...p.preset, origem: p.nivel, verificado: p.verificado };
    if (!p.verificado) {
      gravar('nao_enviada', { modelo, detalhe: `Preset sem verificação (${p.motivoNaoVerificado ?? 'desconhecido'}); nada foi enviado.` }); this.tocar(conversa, texto);
      throw new ChatErro(409, `O modelo configurado (${p.preset.provedor}/${p.preset.modelo}) não está verificado: ${p.motivoNaoVerificado ?? 'teste a conexão em Conexões'}. Nada foi enviado.`, 'PRESET_NAO_VERIFICADO');
    }
    await this.sincronizar(conversa.id).catch(() => undefined); // uma resposta já pronta libera a etapa
    const videoId = video && /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(video) ? video : `chat-${conversa.id}`;
    const pedido: PedidoDeEtapa = {
      videoId, etapa: 'chat', titulo: `Chat contextual ${videoId}`,
      handoff: {
        ids: referencias.map(r => `${r.tipo}:${r.valor}`), caminhos: [], delta: texto, criterioDePronto: 'Responder em texto à pergunta, usando só as referências listadas.',
        limites: `Somente leitura; não altere arquivos nem inicie trabalho. Modelo: ${p.preset.provedor}/${p.preset.modelo}, esforço ${p.preset.esforco}.`, destino: `chat:${conversa.id}`,
      },
    };
    let status;
    try { status = await this.execucao.run(pedido); } catch (err) { return falhar(err, { modelo }); }
    const ocupada = this.db.prepare('SELECT id FROM morph_chat_mensagens WHERE execucao_id = ?').get(status.ref.id);
    if (ocupada) throw new ChatErro(409, 'Ainda há uma resposta em andamento para este vídeo/conversa; aguarde antes de enviar outra mensagem.', 'RESPOSTA_EM_ANDAMENTO');
    this.conexoes.registrarEfetivo(status.ref.id, canal, etapa);
    gravar('enviada', { modelo, execucaoId: status.ref.id }); this.tocar(conversa, texto);
  }

  /** Lê de volta as respostas das mensagens ainda sem resposta (só leitura no TARS ou na execução da CLI). Idempotente. */
  async sincronizar(conversaId: string): Promise<ConversaCompleta> {
    this.conversa(conversaId);
    const pendentes = this.db.prepare("SELECT * FROM morph_chat_mensagens WHERE conversa_id = ? AND estado = 'enviada' ORDER BY criada_em, rowid").all(conversaId) as unknown as LinhaMensagem[];
    let erro: unknown = null;
    for (const m of pendentes) {
      try {
        if (m.modo === 'orca' && m.item) {
          const achadas = await this.execucao.respostasContextuais(m.item, m.cursor, m.id);
          for (const r of achadas) this.gravarResposta(m.id, conversaId, 'tars', r.id, r.texto);
          if (achadas.length) this.db.prepare("UPDATE morph_chat_mensagens SET estado = 'respondida' WHERE id = ?").run(m.id);
        } else if (m.modo === 'standalone' && m.execucao_id) {
          const st = await this.execucao.status(m.execucao_id);
          if (st.estado === 'concluida') {
            const texto = (await this.execucao.resultado(m.execucao_id)) ?? st.detalhe;
            if (texto) { this.gravarResposta(m.id, conversaId, 'standalone', m.execucao_id, texto); this.db.prepare("UPDATE morph_chat_mensagens SET estado = 'respondida' WHERE id = ?").run(m.id); }
            else this.db.prepare("UPDATE morph_chat_mensagens SET estado = 'falhou', detalhe = ? WHERE id = ?").run('A CLI concluiu sem texto de resposta.', m.id);
          } else if (st.estado === 'falhou' || st.estado === 'cancelada') {
            this.db.prepare("UPDATE morph_chat_mensagens SET estado = 'falhou', detalhe = ? WHERE id = ?").run((st.detalhe ?? `A execução terminou como ${st.estado}.`).slice(0, 300), m.id);
          }
        }
      } catch (e) { erro = e; }
    }
    if (erro && pendentes.length > 0 && !(erro instanceof ChatErro)) throw erro; // a leitura falhou: as mensagens seguem pendentes
    return this.obter(conversaId);
  }

  private gravarResposta(mensagemId: string, conversaId: string, origem: 'tars' | 'standalone', evento: string, texto: string) {
    this.db.prepare('INSERT OR IGNORE INTO morph_chat_respostas (id, mensagem_id, conversa_id, origem, evento, texto, recebida_em) VALUES (?,?,?,?,?,?,?)')
      .run(randomUUID(), mensagemId, conversaId, origem, evento, texto.slice(0, 20_000), new Date().toISOString());
  }
}

export { ExecucaoErro };
