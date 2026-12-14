import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { tiposReferencia, type ConversaChat, type ConversaCompleta, type EstadoChat, type EstadoMensagemChat, type MensagemChat, type ReferenciaChat, type TipoReferencia } from '../../../shared/morph-chat.js';
import type { ModoExecucao } from '../../../shared/morph-execucao.js';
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
const LIMITE_STANDALONE = 'Standalone: o modelo vem do preset configurado (Conexões), mas ainda não há contrato de executor de chat nesta versão; a mensagem fica no histórico sem ser enviada. Nenhuma CLI de IA é chamada pelo chat.';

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

interface LinhaMensagem { id: string; conversa_id: string; texto: string; modo: string; estado: string; referencias: string; item: number | null; modelo: string | null; detalhe: string | null; criada_em: string }

export interface OpcoesChat {
  modo: () => ModoExecucao;
  /** Executor de chat do Standalone. Não existe contrato para isso ainda: sem ele, nada é enviado a nenhum modelo. */
  executorStandalone?: (pedido: { texto: string; referencias: ReferenciaChat[]; modelo: NonNullable<MensagemChat['modelo']> }) => Promise<void>;
}

/** Conversas e referências do chat contextual: estado operacional no SQLite; o envio ao TARS usa a Execution port já existente. */
export class Chat {
  constructor(private readonly db: DatabaseSync, private readonly execucao: Execucao, private readonly conexoes: Conexoes, private readonly o: OpcoesChat) {
    db.exec(`CREATE TABLE IF NOT EXISTS morph_chat_conversas (id TEXT PRIMARY KEY, titulo TEXT NOT NULL, criada_em TEXT NOT NULL, atualizada_em TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_chat_mensagens (
        id TEXT PRIMARY KEY, conversa_id TEXT NOT NULL REFERENCES morph_chat_conversas(id), texto TEXT NOT NULL, modo TEXT NOT NULL, estado TEXT NOT NULL,
        referencias TEXT NOT NULL, item INTEGER, modelo TEXT, detalhe TEXT, criada_em TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS morph_chat_mensagens_conversa ON morph_chat_mensagens (conversa_id, criada_em)`);
  }

  estado(): EstadoChat {
    const modo = this.o.modo();
    return modo === 'orca'
      ? { modo, respostaDisponivel: true, limite: 'O pedido vai ao Item do vídeo no TARS. A resposta chega pelo Item/Orca: este chat guarda o que foi enviado, não lê a resposta de volta (a porta de execução só envia).' }
      : { modo, respostaDisponivel: Boolean(this.o.executorStandalone), limite: LIMITE_STANDALONE };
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

  private mensagem(l: LinhaMensagem): MensagemChat {
    return { id: l.id, conversaId: l.conversa_id, texto: l.texto, modo: l.modo as MensagemChat['modo'], estado: l.estado as EstadoMensagemChat, referencias: JSON.parse(l.referencias) as ReferenciaChat[], item: l.item, modelo: l.modelo ? JSON.parse(l.modelo) : null, detalhe: l.detalhe, criadaEm: l.criada_em };
  }

  /** O contexto enviado é construído SÓ a partir das referências selecionadas (nada mais do corpo da requisição entra). */
  static contexto(referencias: ReferenciaChat[]): string {
    return JSON.stringify({ origem: 'chat-contextual-morph', referencias: referencias.map(r => ({ tipo: r.tipo, valor: r.valor, ...(r.rotulo ? { rotulo: r.rotulo } : {}) })) });
  }

  async enviar(conversaId: string, corpo: Record<string, unknown>): Promise<MensagemChat> {
    const conversa = this.conversa(conversaId);
    const texto = typeof corpo.texto === 'string' ? corpo.texto.trim() : '';
    if (!texto || texto.length > MAX_TEXTO) throw new ChatErro(400, `Escreva uma mensagem de até ${MAX_TEXTO} caracteres.`);
    if (corpo.confirmado !== true) throw new ChatErro(400, 'Confirme explicitamente o envio (confirmado: true).');
    const referencias = validarReferencias(corpo.referencias);
    const modo = this.o.modo();
    const video = referencias.find(r => r.tipo === 'video')?.valor;
    let item: number | null = null;
    let modelo: MensagemChat['modelo'] = null;
    if (modo === 'orca') {
      if (!video) throw new ChatErro(409, 'Selecione o vídeo como referência: o pedido vai ao Item do vídeo no TARS.', 'SEM_VIDEO');
      item = this.execucao.itemDoVideo(video);
      if (!item) throw new ChatErro(409, 'Este vídeo ainda não tem um Item TARS vinculado; nada foi enviado.', 'SEM_ITEM');
      const doItem = referencias.find(r => r.tipo === 'item');
      if (doItem && doItem.valor !== String(item)) throw new ChatErro(409, `O Item selecionado (${doItem.valor}) não é o Item do vídeo (#${item}); nada foi enviado.`, 'ITEM_DIVERGENTE');
    } else {
      const canal = referencias.find(r => r.tipo === 'canal')?.valor ?? 'global';
      const e = referencias.find(r => r.tipo === 'etapa')?.valor;
      const etapa = e && (etapasPreset as readonly string[]).includes(e) ? e : 'engenharia';
      const p = this.conexoes.resolver(canal, etapa); // só o preset configurado; o alternativo nunca é usado aqui
      modelo = { ...p.preset, origem: p.nivel, verificado: p.verificado };
    }
    const id = randomUUID(); const agora = new Date().toISOString();
    const gravar = (estado: EstadoMensagemChat, detalhe: string | null) => this.db.prepare(`INSERT INTO morph_chat_mensagens (id, conversa_id, texto, modo, estado, referencias, item, modelo, detalhe, criada_em) VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run(id, conversa.id, texto, modo, estado, JSON.stringify(referencias), item, modelo ? JSON.stringify(modelo) : null, detalhe, agora);
    const tocar = () => {
      const primeira = conversa.titulo === 'Nova conversa' ? texto.slice(0, 60) : conversa.titulo;
      this.db.prepare('UPDATE morph_chat_conversas SET titulo = ?, atualizada_em = ? WHERE id = ?').run(primeira, new Date().toISOString(), conversa.id);
    };
    if (modo === 'orca') {
      try {
        await this.execucao.contextualizar(video!, Chat.contexto(referencias), texto);
      } catch (e) {
        gravar('falhou', e instanceof Error ? e.message.slice(0, 300) : 'Falha ao enviar ao TARS.'); tocar();
        throw e;
      }
      gravar('enviada', null); tocar();
    } else {
      if (!this.o.executorStandalone) {
        gravar('nao_enviada', LIMITE_STANDALONE); tocar();
        throw new ChatErro(503, LIMITE_STANDALONE, 'STANDALONE_SEM_EXECUTOR_DE_CHAT');
      }
      try { await this.o.executorStandalone({ texto, referencias, modelo: modelo! }); } catch (e) { gravar('falhou', 'O executor do Standalone falhou.'); tocar(); throw e; }
      gravar('enviada', null); tocar();
    }
    return this.mensagem(this.db.prepare('SELECT * FROM morph_chat_mensagens WHERE id = ?').get(id) as unknown as LinhaMensagem);
  }
}

export { ExecucaoErro };
