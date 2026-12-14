import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { CapacidadesExecucao, ComandoDescoberto, EstadoExecucao, PedidoDeEtapa, PortaExecucao, ReferenciaExecucao, RetomadaComModelo, StatusExecucao } from '../../../shared/morph-execucao.js';
import { orca as cliOrca, lista, timeoutOrcaMs, type Cli, type Linha } from '../fontes.js';

export class OrcaIndisponivel extends Error {
  constructor(detalhe = 'O Orca não respondeu.') { super(detalhe); }
}

/** Executa `orca <args>` e devolve o texto (usado só para `--help`, que não tem saída JSON). */
export type CliTexto = (...args: string[]) => Promise<string>;
export const orcaTexto: CliTexto = async (...args) => {
  const arquivo = process.env.PAINEL_ORCA || (process.platform === 'win32' ? 'orca.exe' : 'orca');
  const { stdout } = await promisify(execFile)(arquivo, args, { timeout: timeoutOrcaMs(), maxBuffer: 4 * 1024 * 1024, windowsHide: true });
  return stdout;
};

/**
 * Comandos do Orca de que o adaptador depende. Cada um é conferido por `--help` na instalação real:
 * um comando ausente derruba a capacidade correspondente em vez de ser presumido.
 */
export const comandosNecessarios: { comando: string[]; flags: string[] }[] = [
  { comando: ['bot', 'list'], flags: ['--json'] },
  { comando: ['bot', 'item', 'list'], flags: ['--bot', '--all', '--link', '--limit', '--cursor'] },
  { comando: ['bot', 'item', 'show'], flags: ['--json'] },
  { comando: ['bot', 'work', 'list'], flags: ['--bot'] },
  { comando: ['orchestration', 'send'], flags: ['--to', '--item', '--type', '--subject', '--body'] },
  { comando: ['orchestration', 'worker-show'], flags: ['--dispatch'] },
  { comando: ['orchestration', 'worker-stop'], flags: ['--dispatch'] },
];

const estadoDoItem: Record<string, EstadoExecucao> = {
  planned: 'na_fila', in_progress: 'rodando', waiting: 'rodando', needs_you: 'aguardando_resposta', done: 'concluida', canceled: 'cancelada',
};

/** Marcador estável no título do Item: um Item principal por vídeo, achado pelo ID e nunca por data. */
export const marcadorDoVideo = (videoId: string): string => `[morph:video=${videoId}]`;

/** Marcador que o TARS repete no início do comentário de resposta, ligando-o ao pedido exato do chat. */
export const marcadorDoChat = (correlacao: string): string => `[morph-chat:${correlacao}]`;

export interface OpcoesOrca { agenteCentral: string; cli?: Cli; texto?: CliTexto }

export class AdaptadorOrca implements PortaExecucao {
  private readonly cli: Cli;
  private readonly texto: CliTexto;
  readonly agenteCentral: string;

  constructor(opcoes: OpcoesOrca) {
    this.agenteCentral = opcoes.agenteCentral;
    this.cli = opcoes.cli ?? cliOrca;
    this.texto = opcoes.texto ?? orcaTexto;
  }

  private async chamar(...args: string[]): Promise<Linha> {
    try { return await this.cli(...args); } catch { throw new OrcaIndisponivel(); }
  }

  async capabilities(): Promise<CapacidadesExecucao> {
    const comandos: ComandoDescoberto[] = [];
    let versaoCli: string | null = null;
    let respondeu = false;
    try { versaoCli = (await this.texto('--version')).trim() || null; respondeu = true; } catch { /* Orca ausente */ }
    for (const { comando, flags } of comandosNecessarios) {
      let ajuda = '';
      if (respondeu) { try { ajuda = await this.texto(...comando, '--help'); } catch { ajuda = ''; } }
      const uso = /Usage:[^\n]*/.exec(ajuda)?.[0] ?? '';
      const presentes = flags.filter(f => ajuda.includes(f));
      comandos.push({ comando: comando.join(' '), disponivel: uso.includes(comando[comando.length - 1]!) && presentes.length === flags.length, flags: presentes });
    }
    let agente: CapacidadesExecucao['agenteCentral'] = { nome: this.agenteCentral, encontrado: false, pausado: null };
    if (respondeu) {
      try {
        const bot = lista((await this.cli('bot', 'list')).bots).find(b => b.name === this.agenteCentral);
        if (bot) agente = { nome: this.agenteCentral, encontrado: true, pausado: bot.paused === true };
      } catch { /* sem lista de bots */ }
    }
    const completo = respondeu && comandos.every(c => c.disponivel) && agente.encontrado;
    return {
      modo: 'orca', disponivel: completo && agente.pausado !== true, agenteCentral: agente, versaoCli, comandos,
      limites: [
        'Itens só são escritos por um bot, em chat próprio (orca bot item add recusa quem não é bot): o MORPH pede ao agente central, por orchestration send, que crie ou reutilize o Item do vídeo.',
        'A resposta a uma pergunta do Item segue como mensagem ao agente central; a decisão fica espelhada no SQLite do Dashboard.',
      ],
      ...(completo ? {} : { aviso: respondeu ? 'Capacidades do Orca incompletas ou agente central ausente.' : 'O Orca não respondeu.' }),
    };
  }

  /** Procura o Item principal do vídeo: título com o marcador do ID, entre os itens do agente central (abertos ou não). */
  /** Procura o Item principal do vídeo pelo marcador no título, percorrendo todas as páginas de itens do agente central. */
  async itemDoVideo(videoId: string): Promise<Linha | null> {
    const marca = marcadorDoVideo(videoId);
    const achados: Linha[] = [];
    const vistos = new Set<string>();
    let cursor: string | undefined;
    // Segue até o cursor acabar; só um cursor repetido (laço do Orca) interrompe, e aí falha em vez de supor que o Item não existe.
    for (;;) {
      const r = await this.chamar('bot', 'item', 'list', '--bot', this.agenteCentral, '--all', '--limit', '100', ...(cursor ? ['--cursor', cursor] : []));
      achados.push(...lista(r.items).filter(i => typeof i.title === 'string' && i.title.includes(marca)));
      if (typeof r.nextCursor !== 'string' || !r.nextCursor) break;
      if (vistos.has(r.nextCursor)) throw new OrcaIndisponivel('A paginação de Itens do Orca repetiu o cursor.');
      vistos.add(r.nextCursor);
      cursor = r.nextCursor;
    }
    return achados.find(i => i.status !== 'canceled') ?? achados[0] ?? null;
  }

  async run(pedido: PedidoDeEtapa, ref: ReferenciaExecucao): Promise<{ item: number | null; mensagem: string | null }> {
    const existente = await this.itemDoVideo(pedido.videoId);
    const numero = existente && typeof existente.number === 'number' ? existente.number : null;
    const marca = marcadorDoVideo(pedido.videoId);
    const corpo = [
      numero === null
        ? `Crie o Item principal deste vídeo com o título "MORPH — ${pedido.titulo} ${marca}" (um Item por vídeo; reutilize-o nas próximas etapas) e inicie o worker da etapa.`
        : `Reutilize o Item #${numero} deste vídeo e inicie o worker da etapa.`,
      `Execução: ${ref.id}`, `Vídeo: ${pedido.videoId}`, `Etapa: ${pedido.etapa}`,
      `IDs: ${pedido.handoff.ids.join(', ') || '—'}`, `Caminhos: ${pedido.handoff.caminhos.join('; ') || '—'}`,
      `Delta: ${pedido.handoff.delta}`, `Pronto quando: ${pedido.handoff.criterioDePronto}`,
      `Limites: ${pedido.handoff.limites}`, `Destino: ${pedido.handoff.destino}`,
    ].join('\n');
    const args = ['orchestration', 'send', '--to', `bot:${this.agenteCentral}`, '--type', 'handoff', '--subject', `MORPH ${pedido.etapa} — ${pedido.videoId}`, '--body', corpo];
    if (numero !== null) args.push('--item', String(numero));
    const r = await this.chamar(...args);
    const mensagem = typeof r.messageId === 'string' ? r.messageId : typeof r.id === 'string' ? r.id : null;
    return { item: numero, mensagem };
  }

  /** Contexto MORPH vai ao Item existente; isto manda uma mensagem ao TARS e não cria nem inicia worker. */
  async contextualizar(item: number, contexto: string, pergunta: string, correlacao?: string): Promise<{ item: number; mensagem: string | null; cursor: string | null }> {
    if (!Number.isSafeInteger(item) || item < 1) throw new OrcaIndisponivel('O vídeo ainda não tem um Item MORPH associado.');
    // Cursor do último evento do Item ANTES do envio: a leitura da resposta só olha o que veio depois.
    const antes = (await this.chamar('bot', 'item', 'show', String(item))).item;
    const cursor = antes && typeof antes.lastEventId === 'string' ? antes.lastEventId : null;
    const corpo = [
      'Pedido contextual do editor MORPH. Responda com uma sugestão; não inicie worker nem altere arquivos.',
      ...(correlacao ? [`Responda com um comentário no Item #${item} que comece com ${marcadorDoChat(correlacao)}.`, `Chave idempotente: morph-chat:${correlacao}. Se você já tratou esta chave, ignore esta mensagem: não responda de novo nem crie trabalho.`] : []),
      `Contexto selecionado: ${contexto.slice(0, 2500)}`,
      `Pedido: ${pergunta.slice(0, 1000)}`,
    ].join('\n');
    const r = await this.chamar('orchestration', 'send', '--to', `bot:${this.agenteCentral}`, '--item', String(item), '--type', 'handoff', '--subject', 'MORPH — pedido contextual', '--body', corpo);
    const mensagem = typeof r.messageId === 'string' ? r.messageId : typeof r.id === 'string' ? r.id : null;
    return { item, mensagem, cursor };
  }

  /** Comentários do agente dono do Item, depois do cursor, que começam com o marcador do pedido. Só leitura (`bot item show --after`). */
  async respostasContextuais(item: number, depoisDe: string | null, correlacao: string): Promise<{ id: string; texto: string; em: string }[]> {
    const marca = marcadorDoChat(correlacao);
    const achadas: { id: string; texto: string; em: string }[] = [];
    const vistos = new Set<string>();
    let cursor = depoisDe;
    for (let pagina = 0; pagina < 20; pagina++) {
      const r = await this.chamar('bot', 'item', 'show', String(item), ...(cursor ? ['--after', cursor] : []));
      const dono = (r.item as Linha | undefined)?.owner as Linha | undefined;
      for (const e of lista(r.events)) {
        const ator = e.actor as Linha | undefined; const dados = e.data as Linha | undefined;
        if (e.kind !== 'commented' || ator?.kind !== 'bot' || !dono?.botId || ator.botId !== dono.botId || typeof dados?.text !== 'string') continue;
        if (!dados.text.trimStart().startsWith(marca) || typeof e.id !== 'string') continue;
        achadas.push({ id: e.id, texto: dados.text.trimStart().slice(marca.length).trim().slice(0, 8000), em: typeof e.at === 'number' ? new Date(e.at).toISOString() : '' });
      }
      const prox = typeof r.nextCursor === 'string' && r.nextCursor ? r.nextCursor : null;
      if (!prox || vistos.has(prox)) break;
      vistos.add(prox); cursor = prox;
    }
    return achadas;
  }

  async status(ref: ReferenciaExecucao, item: number | null): Promise<Omit<StatusExecucao, 'ref'>> {
    let linha: Linha | null = null;
    if (item !== null) linha = (await this.chamar('bot', 'item', 'show', String(item))).item ?? null;
    else linha = await this.itemDoVideo(ref.videoId);
    if (!linha) return { estado: 'na_fila', item: null, pergunta: null, detalhe: 'Aguardando o agente central criar ou reutilizar o Item do vídeo.', workers: [] };
    const q = linha.question;
    const pergunta = linha.status === 'needs_you' && q && typeof q.text === 'string'
      ? { texto: q.text, opcoes: (Array.isArray(q.decisions) ? q.decisions : []).flatMap((d: Linha) => (Array.isArray(d.replies) ? d.replies : []).map((x: Linha) => String(x.label))) }
      : null;
    const workers: StatusExecucao['workers'] = [];
    for (const l of Array.isArray(linha.links) ? linha.links : []) {
      if (l.kind !== 'dispatch') continue;
      const id = String(l.latest ?? l.ref);
      let estado: string | null = null;
      let encerrado: boolean | null = null;
      try {
        const w = await this.cli('orchestration', 'worker-show', '--dispatch', id);
        estado = String(w.state ?? '') || null;
        // worker-show do Orca 1.4.287: stage "settled" e liveness "exited" indicam trabalho encerrado.
        encerrado = w.stage === 'settled' || w.liveness === 'exited' ? true : typeof w.liveness === 'string' || typeof w.stage === 'string' ? false : null;
      } catch { /* worker sem leitura */ }
      workers.push({ id, estado, encerrado });
    }
    return { estado: estadoDoItem[String(linha.status)] ?? 'rodando', item: typeof linha.number === 'number' ? linha.number : null, pergunta, detalhe: typeof linha.closeNote === 'string' ? linha.closeNote : null, workers };
  }

  async answer(ref: ReferenciaExecucao, item: number | null, decisao: string): Promise<void> {
    const args = ['orchestration', 'send', '--to', `bot:${this.agenteCentral}`, '--type', 'handoff', '--subject', `Decisão do Samuel — ${ref.videoId}/${ref.etapa}`, '--body', `Execução: ${ref.id}\nDecisão: ${decisao}`];
    if (item !== null) args.push('--item', String(item));
    await this.chamar(...args);
  }

  async retomar(ref: ReferenciaExecucao, item: number | null, i: RetomadaComModelo): Promise<void> {
    const args = ['orchestration', 'send', '--to', `bot:${this.agenteCentral}`, '--type', 'handoff', '--subject', `Retomar com outro modelo — ${ref.videoId}/${ref.etapa}`,
      '--body', `Execução: ${ref.id}\nMotivo: ${i.motivo}\nModelo anterior (limite de uso): ${i.anterior}\nUsar agora: ${i.provedor}/${i.modelo}, esforço ${i.esforco}.\nRetome a etapa de onde parou; o alternativo foi autorizado.`];
    if (item !== null) args.push('--item', String(item));
    await this.chamar(...args);
  }

  /** Volta do Orca: conta ao agente central o que a CLI direta fez enquanto ele estava fora, para ligar ao Item do vídeo. */
  async reconciliar(info: { videoId: string; etapa: string; executor: string; token: number; resumo: string; chave: string; tentativa: number }): Promise<void> {
    const existente = await this.itemDoVideo(info.videoId);
    const numero = existente && typeof existente.number === 'number' ? existente.number : null;
    const corpo = [
      `Reconciliação: a etapa "${info.etapa}" do vídeo ${info.videoId} foi executada em contingência pela CLI ${info.executor} (lease ${info.token}) enquanto o Orca estava indisponível.`,
      `Resultado: ${info.resumo}`,
      `Chave idempotente: ${info.chave} (tentativa ${info.tentativa}). Se você já registrou esta chave, ignore esta mensagem: não crie trabalho novo.`,
      numero === null ? 'Crie ou reutilize o Item do vídeo e registre este resultado nele; não execute a etapa de novo.' : `Registre este resultado no Item #${numero}; não execute a etapa de novo.`,
    ].join('\n');
    const args = ['orchestration', 'send', '--to', `bot:${this.agenteCentral}`, '--type', 'handoff', '--subject', `Reconciliação ${info.etapa} — ${info.videoId}`, '--body', corpo];
    if (numero !== null) args.push('--item', String(numero));
    await this.chamar(...args);
  }

  async cancel(ref: ReferenciaExecucao, item: number | null, motivo: string): Promise<void> {
    const args = ['orchestration', 'send', '--to', `bot:${this.agenteCentral}`, '--type', 'handoff', '--subject', `Cancelar ${ref.etapa} — ${ref.videoId}`, '--body', `Execução: ${ref.id}\nCancele o trabalho da etapa e feche o Item se nada mais depende dele. Motivo: ${motivo}`];
    if (item !== null) args.push('--item', String(item));
    await this.chamar(...args);
  }
}
