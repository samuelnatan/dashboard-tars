import type { Agent } from '../../shared/contrato.js';
import { agendar, lista, orca, type Cache, type Cli, type Linha } from './fontes.js';

export interface PerguntaOrca {
  id: string;
  titulo: string;
  criado_em: string;
  url: string | null;
  tarefa_id: string | null;
}

export interface EstadoOrca {
  agents: Agent[];
  perguntas: PerguntaOrca[];
}

const normalizarEstado = (estado: unknown): Agent['estado'] => {
  if (estado === 'working' || estado === 'running') return 'working';
  if (estado === 'blocked' || estado === 'waiting_for_input') return 'blocked';
  if (estado === 'done' || estado === 'completed') return 'done';
  return 'idle';
};
const data = (valor: unknown): string | null =>
  (typeof valor === 'string' || typeof valor === 'number') && Number.isFinite(new Date(valor).getTime())
    ? new Date(valor).toISOString() : null;

export function agentesWorkspace(worktrees: Linha[]): Agent[] {
  return worktrees.filter(ws => !ws.isArchived).flatMap(ws => lista(ws.agents ?? []).map(agent => ({
    id: agent.orcaSessionId ?? agent.paneKey,
    nome: agent.displayName || agent.taskTitle || agent.agentType || ws.displayName,
    tipo: 'worker' as const, estado: normalizarEstado(agent.state),
    desde: data(agent.stateStartedAt), tarefa_id: ws.linkedLinearIssue ?? null,
    workspace: ws.displayName, url: null,
  })));
}

function botUrl(bot: Linha): string | null {
  if (typeof bot.id !== 'string' || !/^[\w-]+$/.test(bot.id)) return null;
  return new URL('orca://bot/' + bot.id).toString();
}

export function mapearBot(bot: Linha, work: Linha[], items: Linha[]): EstadoOrca {
  const url = botUrl(bot);
  const agents: Agent[] = work.map(worker => ({
    id: worker.dispatchId ?? worker.id, nome: worker.title || worker.agent || bot.name,
    tipo: 'worker', estado: normalizarEstado(worker.state),
    desde: data(worker.stateStartedAt ?? worker.startedAt),
    tarefa_id: worker.linkedLinearIssue ?? null, workspace: worker.workspace ?? null,
    url,
  }));
  const perguntas = items.flatMap(item => {
    if (item.status !== 'needs_you' || item.closedAt || !item.question) return [];
    const pergunta = typeof item.question === 'string' ? item.question : item.question.text ?? item.question.prompt;
    return [{
      id: String(item.uid), titulo: pergunta || item.title,
      criado_em: data(item.question.createdAt ?? item.updatedAt ?? item.createdAt) ?? new Date(0).toISOString(),
      url, tarefa_id: null,
    }];
  });
  const ativo = agents.find(agent => agent.estado === 'working');
  const bloqueado = agents.find(agent => agent.estado === 'blocked');
  agents.push({
    id: bot.id, nome: bot.name, tipo: 'bot',
    estado: ativo ? 'working' : perguntas.length || bloqueado ? 'blocked' : 'idle',
    desde: ativo?.desde ?? bloqueado?.desde ?? perguntas[0]?.criado_em ?? null,
    tarefa_id: ativo?.tarefa_id ?? bloqueado?.tarefa_id ?? null, workspace: ativo?.workspace ?? null, url,
  });
  return { agents, perguntas };
}

export function monitorarOrca(cache: Cache<EstadoOrca>, executar: Cli = orca) {
  let fila: Promise<unknown> = Promise.resolve();
  const cli: Cli = (...args) => {
    const leitura = fila.then(() => executar(...args));
    fila = leitura.catch(() => {});
    return leitura;
  };
  const nomes = ['TARS', 'HAL', 'STUDIO'];
  const leituras = new Map<string, EstadoOrca>();
  const resultados = new Map<string, boolean>();
  let catalogo: Promise<Linha[]> | undefined;
  let leuCatalogoEm = 0;
  function bots(): Promise<Linha[]> {
    if (!catalogo || Date.now() - leuCatalogoEm >= 60000) {
      leuCatalogoEm = Date.now();
      catalogo = cli('bot', 'list').then(result => lista(result.bots)).catch(error => {
        catalogo = undefined;
        throw error;
      });
    }
    return catalogo;
  }
  function atualizar() {

    const falhas = [...resultados].filter(([, ok]) => !ok).map(([nome]) => nome);
    cache.sinalizar(falhas.length
      ? { estado: 'erro', aviso: `Orca indisponível (${falhas.join(', ')}). Exibindo a última sincronização.` }
      : resultados.size === nomes.length + 1
        ? { estado: 'ok', aviso: null }
        : { estado: 'atrasado', aviso: 'Aguardando sincronizacao do Orca.' });
    if (!leituras.size) return;
    const agents = (leituras.get('workspaces')?.agents ?? []).map(agent => ({ ...agent }));
    const perguntas: PerguntaOrca[] = [];
    for (const nome of nomes) {
      const leitura = leituras.get(nome);
      if (!leitura) continue;
      const porWorkspace = new Map(leitura.agents.filter(agent => agent.workspace)
        .map(agent => [agent.workspace, agent]));
      for (const agent of agents) {
        const correspondente = porWorkspace.get(agent.workspace);
        if (!agent.url && correspondente) agent.url = correspondente.url;
      }
      agents.push(...leitura.agents.filter(agent =>
        !agents.some(outro => outro.id === agent.id)));
      perguntas.push(...leitura.perguntas);
    }
    const antes = new Map(cache.valor.perguntas.map(item => [item.id, JSON.stringify(item)]));
    const extras = perguntas.filter(item => antes.get(item.id) !== JSON.stringify(item)).map(item => ({
      fonte: 'orca' as const, tipo: 'agent.pergunta' as const, entidade: 'decisao', entidade_id: item.id, dados: { nome: item.titulo, resumo: 'Pergunta aguardando resposta' },
    }));
    cache.atualizar({
      agents: agents.sort((a, b) => a.id.localeCompare(b.id)),
      perguntas: perguntas.sort((a, b) => a.id.localeCompare(b.id)),
    }, 'agent.estado', extras);
  }
  function agendarLeitura(nome: string, ler: () => Promise<EstadoOrca>, intervalo = 4000, atraso = 0) {
    agendar(intervalo, async () => {
      leituras.set(nome, await ler());
      resultados.set(nome, true);
      atualizar();
    }, () => {
      resultados.set(nome, false);
      atualizar();
    }, atraso);
  }
  agendarLeitura('workspaces', async () => {
    const worktrees = await cli('worktree', 'ps');
    if (worktrees.truncated) throw new Error('Workspaces incompletos.');
    return { agents: agentesWorkspace(lista(worktrees.worktrees)), perguntas: [] };
  });
  for (const [indice, nome] of nomes.entries()) {
    agendarLeitura(nome, async () => {
      const bot = (await bots()).find(item => item.name === nome);
      if (!bot) return { agents: [], perguntas: [] };
      const work = await cli('bot', 'work', 'list', '--bot', nome);
      const items = await cli('bot', 'item', 'list', '--bot', nome, '--limit', '100');
      return mapearBot(bot, lista(work.items), lista(items.items));
    }, 24000, 1500 + indice * 7000);
  }
}
