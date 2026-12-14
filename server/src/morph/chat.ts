import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { tiposReferencia, type ConversaChat, type ConversaCompleta, type EstadoChat, type EstadoMensagemChat, type MensagemChat, type ReferenciaChat, type RespostaChat, type TipoReferencia } from '../../../shared/morph-chat.js';
import type { ExecutorAutorizado, ModoExecucao, PedidoDeEtapa } from '../../../shared/morph-execucao.js';
import { etapasPreset, type Conexoes } from './conexoes.js';
import { ExecucaoErro, type Execucao } from './execucao.js';

export class ChatErro extends Error {
  constructor(readonly status: number, mensagem: string, readonly codigo?: string) { super(mensagem); }
}

const MAX_REFERENCIAS = 20;
const MAX_TEXTO = 1000;
const VALOR = /^[\p{L}\p{N}][\p{L}\p{N} ._:@#/+-]{0,119}$/u;
const OPERACAO = /^[A-Za-z0-9][A-Za-z0-9._-]{7,79}$/;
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


interface LinhaMensagem { id: string; conversa_id: string; texto: string; modo: string; estado: string; estado_despacho: 'claimed' | 'sent' | 'acknowledged' | 'ambiguous' | null; recibo_despacho: string | null; referencias: string; item: number | null; modelo: string | null; detalhe: string | null; execucao_id: string | null; cursor: string | null; hash: string; operacao_id: string | null; solicitado_por: string | null; aprovado_por: string | null; criada_em: string }

export interface OpcoesChat {
  modo: () => ModoExecucao;
  /** Quem pode ler e aprovar o chat (MORPH_APROVADORES). Lista vazia = chat fechado (falha fechada). */
  aprovadores?: () => string[];
}

const CLIS_AUTORIZAVEIS = ['codex', 'claude', 'antigravity'] as const;

/** Hash do que a aprovação cobre: a conversa, o texto e as referências selecionadas. */
export const hashDaMensagem = (conversaId: string, texto: string, referencias: ReferenciaChat[]): string =>
  createHash('sha256').update(JSON.stringify({ conversaId, texto, referencias: referencias.map(r => [r.tipo, r.valor]) })).digest('hex');

/** Vídeos com um despacho Standalone entre a reserva e o fim do lançamento. Por banco, para que duas instâncias de Chat sobre o mesmo SQLite compartilhem a guarda. */
const reservas = new WeakMap<DatabaseSync, Set<string>>();
const reservasEmCurso = (db: DatabaseSync): Set<string> => { let r = reservas.get(db); if (!r) { r = new Set(); reservas.set(db, r); } return r; };

/**
 * Conversas e referências do chat contextual. Estado operacional no SQLite; o envio e a leitura da resposta usam a Execution port já
 * existente: Orca Mode = pedido contextual ao Item do TARS (resposta lida dos comentários do Item); Standalone = a mesma execução de etapa
 * da CLI direta (`Execucao.run`, com lease), sem fila nem executores paralelos.
 *
 * Gate: toda rota exige identidade autenticada na lista de aprovadores; escrever é em dois passos (rascunho, depois aprovação sobre o hash
 * do rascunho). Só a aprovação despacha, uma única vez (reivindicação atômica), e nunca por `confirmado` vindo da UI sozinho.
 */
export class Chat {
  constructor(private readonly db: DatabaseSync, private readonly execucao: Execucao, private readonly conexoes: Conexoes, private readonly o: OpcoesChat) {
    db.exec(`CREATE TABLE IF NOT EXISTS morph_chat_conversas (id TEXT PRIMARY KEY, titulo TEXT NOT NULL, criada_em TEXT NOT NULL, atualizada_em TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS morph_chat_mensagens (
        id TEXT PRIMARY KEY, conversa_id TEXT NOT NULL REFERENCES morph_chat_conversas(id), texto TEXT NOT NULL, modo TEXT NOT NULL, estado TEXT NOT NULL,
        referencias TEXT NOT NULL, item INTEGER, modelo TEXT, detalhe TEXT, execucao_id TEXT, cursor TEXT, criada_em TEXT NOT NULL,
        estado_despacho TEXT, recibo_despacho TEXT);
      CREATE INDEX IF NOT EXISTS morph_chat_mensagens_conversa ON morph_chat_mensagens (conversa_id, criada_em);
      CREATE TABLE IF NOT EXISTS morph_chat_respostas (
        id TEXT PRIMARY KEY, mensagem_id TEXT NOT NULL REFERENCES morph_chat_mensagens(id), conversa_id TEXT NOT NULL, origem TEXT NOT NULL, evento TEXT NOT NULL,
        texto TEXT NOT NULL, recebida_em TEXT NOT NULL, UNIQUE (mensagem_id, evento))`);
    const colunas = (db.prepare('PRAGMA table_info(morph_chat_mensagens)').all() as unknown as { name: string }[]).map(c => c.name);
    for (const c of ['execucao_id', 'cursor', 'hash', 'operacao_id', 'solicitado_por', 'aprovado_por', 'estado_despacho', 'recibo_despacho']) if (!colunas.includes(c)) db.exec(`ALTER TABLE morph_chat_mensagens ADD COLUMN ${c} TEXT`);
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS morph_chat_operacao ON morph_chat_mensagens (conversa_id, operacao_id) WHERE operacao_id IS NOT NULL');
    // "despachando" que sobrou de uma queda do processo: o envio pode ter ocorrido; nunca é reenviado sozinho.
    db.prepare("UPDATE morph_chat_mensagens SET estado = 'incerta', estado_despacho = 'ambiguous', detalhe = 'O Dashboard reiniciou durante o handoff Orca. Ele pode ter sido aceito; reconcilie o Item antes de qualquer novo envio.' WHERE estado = 'despachando' AND modo = 'orca'").run();
    db.prepare("UPDATE morph_chat_mensagens SET estado = 'falhou', detalhe = 'O Dashboard reiniciou durante a execução CLI; confira o resultado antes de criar novo rascunho.' WHERE estado = 'despachando' AND modo = 'standalone'").run();
  }

  /** Falha fechada: sem identidade autenticada, sem aprovadores configurados ou fora da lista, nada é lido nem escrito. */
  autorizar(identidade: string | null): string {
    if (!identidade) throw new ChatErro(403, 'O chat exige a identidade autenticada de um aprovador; sem ela fica fechado.', 'IDENTIDADE_NAO_AUTENTICADA');
    const lista = (this.o.aprovadores?.() ?? []).map(x => x.trim().toLowerCase()).filter(Boolean);
    if (!lista.length) throw new ChatErro(503, 'Nenhum aprovador configurado (MORPH_APROVADORES): o chat fica fechado.', 'SEM_APROVADOR_CONFIGURADO');
    if (!lista.includes(identidade.toLowerCase())) throw new ChatErro(403, 'Esta identidade não está entre os aprovadores configurados.', 'APROVADOR_NAO_AUTORIZADO');
    return identidade.toLowerCase();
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

  private linha(conversaId: string, mensagemId: string): LinhaMensagem {
    const l = CONVERSA.test(mensagemId) ? this.db.prepare('SELECT * FROM morph_chat_mensagens WHERE id = ? AND conversa_id = ?').get(mensagemId, conversaId) as unknown as LinhaMensagem | undefined : undefined;
    if (!l) throw new ChatErro(404, 'Mensagem inexistente.');
    return l;
  }

  private respostas(mensagemId: string): RespostaChat[] {
    return (this.db.prepare('SELECT id, origem, texto, recebida_em FROM morph_chat_respostas WHERE mensagem_id = ? ORDER BY recebida_em, rowid').all(mensagemId) as unknown as { id: string; origem: string; texto: string; recebida_em: string }[])
      .map(r => ({ id: r.id, origem: r.origem as RespostaChat['origem'], texto: r.texto, recebidaEm: r.recebida_em }));
  }

  private mensagem(l: LinhaMensagem): MensagemChat {
    return { id: l.id, conversaId: l.conversa_id, texto: l.texto, modo: l.modo as MensagemChat['modo'], estado: l.estado as EstadoMensagemChat, estadoDespacho: l.estado_despacho, reciboDespacho: l.recibo_despacho, referencias: JSON.parse(l.referencias) as ReferenciaChat[], item: l.item, modelo: l.modelo ? JSON.parse(l.modelo) : null, detalhe: l.detalhe, execucaoId: l.execucao_id, respostas: this.respostas(l.id), hash: l.hash, solicitadoPor: l.solicitado_por, aprovadoPor: l.aprovado_por, criadaEm: l.criada_em };
  }

  /** O contexto enviado é construído SÓ a partir das referências selecionadas (nada mais do corpo da requisição entra). */
  static contexto(referencias: ReferenciaChat[]): string {
    return JSON.stringify({ origem: 'chat-contextual-morph', referencias: referencias.map(r => ({ tipo: r.tipo, valor: r.valor, ...(r.rotulo ? { rotulo: r.rotulo } : {}) })) });
  }

  private tocar(conversa: ConversaChat, texto: string) {
    const titulo = conversa.titulo === 'Nova conversa' ? texto.slice(0, 60) : conversa.titulo;
    this.db.prepare('UPDATE morph_chat_conversas SET titulo = ?, atualizada_em = ? WHERE id = ?').run(titulo, new Date().toISOString(), conversa.id);
  }

  /** Passo 1: grava o rascunho (nada é enviado). `operationId` do cliente torna o retry idempotente: o mesmo id devolve o mesmo rascunho. */
  rascunho(conversaId: string, corpo: Record<string, unknown>, identidade: string): MensagemChat {
    const conversa = this.conversa(conversaId);
    const texto = typeof corpo.texto === 'string' ? corpo.texto.trim() : '';
    if (!texto || texto.length > MAX_TEXTO) throw new ChatErro(400, `Escreva uma mensagem de até ${MAX_TEXTO} caracteres.`);
    const referencias = validarReferencias(corpo.referencias);
    const operacao = corpo.operationId === undefined ? null : String(corpo.operationId);
    if (operacao !== null && !OPERACAO.test(operacao)) throw new ChatErro(400, 'operationId inválido (8 a 80 caracteres alfanuméricos, ponto, hífen ou sublinhado).');
    const hash = hashDaMensagem(conversa.id, texto, referencias);
    if (operacao) {
      const antes = this.db.prepare('SELECT * FROM morph_chat_mensagens WHERE conversa_id = ? AND operacao_id = ?').get(conversa.id, operacao) as unknown as LinhaMensagem | undefined;
      if (antes) {
        if (antes.hash !== hash) throw new ChatErro(409, 'Este operationId já foi usado com outro conteúdo.', 'OPERACAO_REUSADA');
        return this.mensagem(antes);
      }
    }
    const id = randomUUID();
    this.db.prepare('INSERT INTO morph_chat_mensagens (id, conversa_id, texto, modo, estado, referencias, hash, operacao_id, solicitado_por, criada_em) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(id, conversa.id, texto, this.o.modo(), 'aguardando_aprovacao', JSON.stringify(referencias), hash, operacao, identidade, new Date().toISOString());
    this.tocar(conversa, texto);
    return this.mensagem(this.linha(conversa.id, id));
  }

  /**
   * Passo 2: a aprovação despacha. Exige o aprovador autenticado, `confirmado: true` e o hash do rascunho que ele viu.
   * Reivindicação atômica: com retry ou aprovações simultâneas, só uma despacha; as outras recebem o estado atual (idempotente) ou 409.
   */
  async aprovar(conversaId: string, mensagemId: string, corpo: Record<string, unknown>, identidade: string): Promise<MensagemChat> {
    const conversa = this.conversa(conversaId);
    const atual = this.linha(conversa.id, mensagemId);
    if (corpo.confirmado !== true) throw new ChatErro(400, 'A aprovação exige confirmado: true, dado por quem aprova.', 'SEM_CONFIRMACAO');
    if (corpo.aprovadoPor !== undefined && String(corpo.aprovadoPor).toLowerCase() !== identidade) throw new ChatErro(403, 'O nome informado não é o da identidade autenticada.', 'IDENTIDADE_DIVERGENTE');
    if (typeof corpo.hash !== 'string' || corpo.hash !== atual.hash) throw new ChatErro(409, 'O hash não confere com o rascunho; releia o que será enviado.', 'HASH_DIVERGENTE');
    const modoAprovado = this.o.modo();
    const reivindicou = this.db.prepare("UPDATE morph_chat_mensagens SET estado = 'despachando', modo = ?, estado_despacho = CASE WHEN ? = 'orca' THEN 'claimed' ELSE NULL END, recibo_despacho = NULL, aprovado_por = ? WHERE id = ? AND estado IN ('aguardando_aprovacao', 'nao_enviada')").run(modoAprovado, modoAprovado, identidade, atual.id);
    if (Number(reivindicou.changes) !== 1) {
      const agora = this.linha(conversa.id, atual.id);
      if (agora.estado === 'despachando') throw new ChatErro(409, 'O envio desta mensagem já está em andamento; nada foi reenviado.', 'DESPACHO_EM_ANDAMENTO');
      if (agora.estado === 'incerta' || agora.estado_despacho === 'ambiguous') throw new ChatErro(409, 'O handoff Orca está incerto. Confira o Item do TARS e reconcilie o operationId antes de qualquer novo envio; o Dashboard não tentará novamente.', 'DESPACHO_INCERTO');
      if (agora.estado === 'enviada' || agora.estado === 'respondida') return this.mensagem(agora); // retry idempotente: já despachada
      throw new ChatErro(409, 'Esta mensagem já foi tentada e falhou; ela pode ter chegado ao destino. Crie um novo rascunho depois de conferir o Item/CLI.', 'DESPACHO_JA_TENTADO');
    }
    const referencias = JSON.parse(atual.referencias) as ReferenciaChat[];
    const modo = this.o.modo();
    const video = referencias.find(r => r.tipo === 'video')?.valor;
    const bloquear = (status: number, mensagem: string, codigo: string, extra: { modelo?: MensagemChat['modelo'] } = {}): never => {
      this.db.prepare("UPDATE morph_chat_mensagens SET estado = 'nao_enviada', estado_despacho = NULL, modo = ?, detalhe = ?, modelo = ? WHERE id = ?").run(modo, mensagem.slice(0, 300), extra.modelo ? JSON.stringify(extra.modelo) : null, atual.id);
      throw new ChatErro(status, mensagem, codigo);
    };
    const falhou = (e: unknown, extra: { item?: number | null; modelo?: MensagemChat['modelo'] } = {}): never => {
      this.db.prepare("UPDATE morph_chat_mensagens SET estado = 'falhou', modo = ?, item = ?, modelo = ?, detalhe = ? WHERE id = ?")
        .run(modo, extra.item ?? null, extra.modelo ? JSON.stringify(extra.modelo) : null, (e instanceof Error ? e.message : 'Falha ao enviar.').slice(0, 300), atual.id);
      throw e;
    };
    try {
      if (modo === 'orca') await this.despacharOrca(atual, referencias, video, bloquear, falhou);
      else await this.despacharStandalone(conversa, atual, referencias, video, bloquear, falhou);
    } catch (e) {
      // Erro que escapou sem passar por bloquear/falhou: a mensagem sai de "despachando" (e não é reenviada sozinha).
      if (this.linha(conversa.id, atual.id).estado === 'despachando') this.db.prepare("UPDATE morph_chat_mensagens SET estado = CASE WHEN modo = 'orca' THEN 'incerta' ELSE 'falhou' END, estado_despacho = CASE WHEN modo = 'orca' THEN 'ambiguous' ELSE estado_despacho END, detalhe = ? WHERE id = ?").run((e instanceof Error ? e.message : 'Falha').slice(0, 300), atual.id);
      throw e;
    }
    return this.mensagem(this.linha(conversa.id, atual.id));
  }

  private async despacharOrca(l: LinhaMensagem, referencias: ReferenciaChat[], video: string | undefined, bloquear: (s: number, m: string, c: string) => never, falhou: (e: unknown, x?: { item?: number | null }) => never) {
    if (!video) return bloquear(409, 'Selecione o vídeo como referência: o pedido vai ao Item do vídeo no TARS.', 'SEM_VIDEO');
    const item = this.execucao.itemDoVideo(video);
    if (!item) return bloquear(409, 'Este vídeo ainda não tem um Item TARS vinculado; nada foi enviado.', 'SEM_ITEM');
    const doItem = referencias.find(r => r.tipo === 'item');
    if (doItem && doItem.valor !== String(item)) return bloquear(409, `O Item selecionado (${doItem.valor}) não é o Item do vídeo (#${item}); nada foi enviado.`, 'ITEM_DIVERGENTE');
    let cursor: string | null = null;
    let envio: { cursor?: string | null; mensagem?: string | null };
    try { envio = await this.execucao.contextualizar(video, Chat.contexto(referencias), l.texto, l.id); cursor = envio.cursor ?? null; }
    catch (e) {
      this.db.prepare("UPDATE morph_chat_mensagens SET estado = 'incerta', estado_despacho = 'ambiguous', modo = 'orca', item = ?, detalhe = ? WHERE id = ?")
        .run(item, 'O transporte não confirmou se o Orca aceitou o handoff. Confira o Item antes de qualquer novo envio.', l.id);
      throw new ChatErro(503, 'O handoff Orca está incerto. Confira o Item do TARS e reconcilie manualmente; nenhum retry automático será feito.', 'DESPACHO_INCERTO');
    }
    this.db.prepare("UPDATE morph_chat_mensagens SET estado = 'enviada', estado_despacho = 'sent', recibo_despacho = ?, modo = 'orca', item = ?, cursor = ?, detalhe = NULL WHERE id = ?")
      .run(envio.mensagem ?? null, item, cursor, l.id);
  }

  private async despacharStandalone(conversa: ConversaChat, l: LinhaMensagem, referencias: ReferenciaChat[], video: string | undefined,
    bloquear: (s: number, m: string, c: string, x?: { modelo?: MensagemChat['modelo'] }) => never, falhou: (e: unknown, x?: { modelo?: MensagemChat['modelo'] }) => never) {
    const canal = referencias.find(r => r.tipo === 'canal')?.valor ?? 'global';
    const e = referencias.find(r => r.tipo === 'etapa')?.valor;
    const etapa = e && (etapasPreset as readonly string[]).includes(e) ? e : 'engenharia';
    const p = this.conexoes.resolver(canal, etapa); // só o preset configurado; o alternativo nunca é usado aqui
    const modelo: NonNullable<MensagemChat['modelo']> = { ...p.preset, origem: p.nivel, verificado: p.verificado };
    if (!p.verificado) return bloquear(409, `O modelo configurado (${p.preset.provedor}/${p.preset.modelo}) não está verificado: ${p.motivoNaoVerificado ?? 'teste a conexão em Conexões'}. Nada foi enviado.`, 'PRESET_NAO_VERIFICADO', { modelo });
    if (!(CLIS_AUTORIZAVEIS as readonly string[]).includes(p.preset.provedor)) return bloquear(409, `O provedor do preset (${p.preset.provedor}) não tem CLI direta; nada foi enviado.`, 'PROVEDOR_SEM_CLI', { modelo });
    if (!this.execucao.honraExecutorAutorizado) return bloquear(503, 'A porta de execução conectada não consegue limitar a CLI ao provedor/modelo autorizado; nada foi enviado.', 'EXECUTOR_NAO_HONRA_PRESET', { modelo });
    await this.sincronizar(conversa.id).catch(() => undefined); // uma resposta já pronta libera a etapa
    const videoId = video && /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(video) ? video : `chat-${conversa.id}`;
    const pedido: PedidoDeEtapa = {
      videoId, etapa: 'chat', titulo: `Chat contextual ${videoId}`,
      executorAutorizado: { provedor: p.preset.provedor as ExecutorAutorizado['provedor'], modelo: p.preset.modelo, esforco: p.preset.esforco },
      handoff: {
        ids: referencias.map(r => `${r.tipo}:${r.valor}`), caminhos: [], delta: l.texto, criterioDePronto: 'Responder em texto à pergunta, usando só as referências listadas.',
        limites: `Somente leitura; não altere arquivos nem inicie trabalho. Modelo: ${p.preset.provedor}/${p.preset.modelo}, esforço ${p.preset.esforco}.`, destino: `chat:${conversa.id}`,
      },
    };
    // Serialização por vídeo: `Execucao.run` insere a reserva ANTES de a CLI ter o lease (detecção/escolha da CLI é assíncrona). Sem esta
    // guarda, uma segunda aprovação (outra mensagem, mesmo vídeo) nesse intervalo veria o lease ausente, daria a reserva da primeira como
    // perdida e lançaria uma segunda CLI. A checagem+marca é síncrona (sem await entre elas), logo atômica no processo; vídeos distintos
    // têm chaves distintas e nunca se bloqueiam. A guarda é solta em `finally`, qualquer que seja o desfecho do despacho.
    const emReserva = reservasEmCurso(this.db);
    if (emReserva.has(videoId)) return bloquear(409, 'Outra aprovação para este vídeo está sendo despachada neste instante; nada foi enviado. Aguarde a resposta em andamento e aprove de novo.', 'APROVACAO_EM_ANDAMENTO', { modelo });
    emReserva.add(videoId);
    try { await this.reservarELancar(l, pedido, canal, etapa, modelo, bloquear, falhou); }
    finally { emReserva.delete(videoId); }
  }

  private async reservarELancar(l: LinhaMensagem, pedido: PedidoDeEtapa, canal: string, etapa: string, modelo: NonNullable<MensagemChat['modelo']>,
    bloquear: (s: number, m: string, c: string, x?: { modelo?: MensagemChat['modelo'] }) => never, falhou: (e: unknown, x?: { modelo?: MensagemChat['modelo'] }) => never) {
    // Só uma reserva NOVA, feita por este despacho com o executor autorizado, pode receber a mensagem. Uma execução `chat` já aberta
    // (criada por outra rota, por outra conversa ou sobra anterior) é recusada: ela não foi lançada com este preset nem viu este prompt.
    let reservou = false;
    let status;
    try {
      status = await this.execucao.run(pedido, ref => {
        reservou = true;
        // amarra mensagem↔execução antes de qualquer lançamento; se falhar, a reserva é desfeita e nada executa
        const ligou = this.db.prepare("UPDATE morph_chat_mensagens SET execucao_id = ?, modelo = ? WHERE id = ? AND estado = 'despachando' AND hash = ?").run(ref.id, JSON.stringify(modelo), l.id, l.hash);
        if (Number(ligou.changes) !== 1) throw new ExecucaoErro(409, 'A mensagem não está mais em despacho; nada foi executado.');
      });
    } catch (err) {
      // run desfaz a reserva ao falhar: a ligação gravada em aoReservar não pode sobrar apontando para uma execução apagada
      if (reservou) this.db.prepare('UPDATE morph_chat_mensagens SET execucao_id = NULL WHERE id = ?').run(l.id);
      // Rejeição antes de lançar a CLI (provedor/flags/divergência de MORPH_STANDALONE_CLI): nada foi executado e nenhum sucesso é registrado.
      if (err instanceof ExecucaoErro && [409, 422, 503].includes(err.status)) return bloquear(err.status, err.message, 'EXECUTOR_REJEITADO', { modelo });
      return falhou(err, { modelo });
    }
    if (!reservou) {
      const dona = this.db.prepare('SELECT id FROM morph_chat_mensagens WHERE execucao_id = ? AND id <> ?').get(status.ref.id, l.id);
      if (dona) return bloquear(409, 'Ainda há uma resposta em andamento para este vídeo/conversa; aguarde antes de enviar outra mensagem.', 'RESPOSTA_EM_ANDAMENTO', { modelo });
      return bloquear(409, 'Já existe uma execução "chat" aberta para este vídeo que não foi iniciada por esta aprovação; nada foi enviado. Aguarde ou cancele-a e aprove de novo.', 'EXECUCAO_CHAT_EXISTENTE', { modelo });
    }
    this.conexoes.registrarEfetivo(status.ref.id, canal, etapa);
    this.db.prepare("UPDATE morph_chat_mensagens SET estado = 'enviada', modo = 'standalone', modelo = ?, execucao_id = ?, detalhe = NULL WHERE id = ?").run(JSON.stringify(modelo), status.ref.id, l.id);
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
          if (achadas.length) this.db.prepare("UPDATE morph_chat_mensagens SET estado = 'respondida', estado_despacho = 'acknowledged' WHERE id = ?").run(m.id);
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
