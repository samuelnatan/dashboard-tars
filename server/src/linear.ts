import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Area, AreaId, Projeto, Tarefa } from '../../shared/contrato.js';
import { lista, orca, type Cache, type Cli, type Linha } from './fontes.js';

export const areas: Area[] = [
  { id: 'canais', nome: 'Canais YouTube', projetos_linear: ['YT'] },
  { id: 'lowticket', nome: 'LowTicket', projetos_linear: ['LT'] },
  { id: 'engenharia', nome: 'Engenharia', projetos_linear: ['TARS'] },
  { id: 'pessoal', nome: 'Pessoal', projetos_linear: [] },
];
const dia = 86400_000;
export const labelPessoal = () => process.env.PAINEL_LABEL_PESSOAL || 'pessoal';
export const labelGate = () => process.env.PAINEL_LABEL_GATE || 'blocked';
export function avisoLabels(labels: string[]): string | undefined {
  const ausentes = [labelPessoal(), labelGate()].filter(label => !labels.includes(label));
  return ausentes.length ? 'Configure as labels no Linear (OCE): ' + ausentes.join(', ') + '.' : undefined;
}
const area = (nome = ''): AreaId =>
  areas.find(item => item.projetos_linear.some(prefixo => nome.startsWith(prefixo + ' ')))?.id ?? 'pessoal';

export interface Issue extends Tarefa {
  criada_em: string;
  concluida_em: string | null;
  minha: boolean;
  arquivada: boolean;
}
export interface EstadoLinear {
  issues: Issue[];
  projetos: Projeto[];
  labels?: string[];
}

export function mapearIssue(item: Linha, bloqueada_por: string[] = []): Issue {
  if (typeof item.id !== 'string' || !/^OCE-\d+$/.test(item.identifier) ||
      typeof item.url !== 'string' || !item.url.startsWith('https://linear.app/')) throw new Error('Issue inválida.');
  const labels = lista(item.labels?.map((label: unknown) => typeof label === 'string' ? { name: label } : label) ?? [])
    .map(label => String(label.name)).sort();
  const responsavel = item.assignee?.displayName ?? null;
  return {
    id: item.id, identificador: item.identifier, titulo: item.title, descricao: item.description ?? '',
    url: item.url, estado: item.state?.name ?? '', projeto_id: item.project?.id ?? null,
    area_id: labels.includes(labelPessoal()) ? 'pessoal' : area(item.project?.name),
    prioridade: item.priority ?? 0, prazo: item.dueDate ?? null, labels, responsavel,
    relacoes: { bloqueada_por }, coluna_painel: null, agent_ativo: null, foco_total_s: 0,
    atualizada_em: item.updatedAt, criada_em: item.createdAt ?? item.updatedAt,
    concluida_em: item.completedAt ?? null,
    minha: responsavel?.toLowerCase() === (process.env.PAINEL_LINEAR_RESPONSAVEL || 'samuelnatanr').toLowerCase(),
    arquivada: Boolean(item.archivedAt),
  };
}

export function coluna(issue: Issue, agora = Date.now()): Tarefa['coluna_painel'] {
  if (issue.arquivada) return null;
  if (issue.estado === 'Done') return agora - Date.parse(issue.concluida_em ?? issue.atualizada_em) <= 7 * dia ? 'feito' : null;
  if (['Canceled', 'Duplicate'].includes(issue.estado)) return null;
  if (issue.relacoes.bloqueada_por.length || issue.labels.includes(labelGate()) || issue.estado === 'Blocked') return 'em_espera';
  if (issue.estado === 'Todo' && issue.labels.includes(labelPessoal())) return 'a_fazer';
  if (agora - Date.parse(issue.atualizada_em) > 5 * dia) return 'em_espera';
  if (issue.estado === 'In Progress') return 'em_andamento';
  if (['Todo', 'Backlog'].includes(issue.estado) && issue.minha && issue.prioridade >= 1 && issue.prioridade <= 3) return 'a_fazer';
  return null;
}

export function bloqueadores(relacoes: Linha[]): string[] {
  return relacoes
    .filter(relacao => relacao.relationship === 'blockedBy' || relacao.type === 'blocks' && relacao.direction === 'inbound')
    .filter(relacao => !['completed', 'canceled'].includes(relacao.relatedIssue?.state?.type))
    .map(relacao => relacao.relatedIssue?.identifier)
    .filter((id): id is string => typeof id === 'string').sort();
}

export function monitorarLinear(cache: Cache<EstadoLinear>, cli: Cli = orca, sincronizar = async () => {}) {
  let ultimaCarga = 0;
  let ultimaLeitura = 0;
  let ultimaListaLabels = 0;
  const proximasRelacoes = new Map<string, number>();
  cache.monitorar(30000, async () => {
    const agora = Date.now();
    const completa = agora - ultimaCarga >= 600000;
    const filtros = completa
      ? [['--state', 'open'], ['--state', 'completed', '--updated-at', '-P14D']]
      : [['--updated-at', new Date(ultimaLeitura - 1000).toISOString()]];
    const itens: Linha[] = [];
    for (const filtro of filtros) {
      const cursores = new Set<string>();
      let cursor: string | undefined;
      do {
        const resposta = await cli('linear', 'list-issues', '--team', 'OCE', '--order-by', 'updatedAt',
          '--limit', '50', ...filtro, ...(cursor ? ['--cursor', cursor] : []));
        if (resposta.meta?.partial) throw new Error('Leitura incompleta.');
        itens.push(...lista(resposta.issues));
        if (!resposta.truncated && !resposta.meta?.hasMore) break;
        cursor = resposta.meta?.nextCursor;
        if (!cursor || cursores.has(cursor)) throw new Error('Cursor Linear inv?lido.');
        cursores.add(cursor);
      } while (cursor);
    }
    const anteriores = new Map(cache.valor.issues.map(issue => [issue.id, issue]));
    const issues = completa ? new Map<string, Issue>() : new Map(anteriores);
    for (const item of itens) {
      const anterior = anteriores.get(item.id);
      if (anterior?.atualizada_em !== item.updatedAt) proximasRelacoes.delete(item.id);
      issues.set(item.id, mapearIssue(item, anterior?.relacoes.bloqueada_por));
    }
    cache.atualizar({ ...cache.valor, issues: [...issues.values()].sort((a, b) => a.id.localeCompare(b.id)) }, 'tarefa.mudou');
    ultimaLeitura = agora;
    let { projetos, labels } = cache.valor;
    if (!labels || agora - ultimaListaLabels >= 60000) {
      labels = lista((await cli('linear', 'team', 'labels', '--team', 'OCE')).labels).map(label => String(label.name)).sort();
      ultimaListaLabels = agora;
    }
    if (completa) {
      const resposta = await cli('linear', 'project', 'list');
      if (resposta.truncated || resposta.meta?.partial) throw new Error('Projetos incompletos.');
      projetos = lista(resposta.projects).map(item => ({ id: item.id, nome: item.name, area_id: area(item.name) }))
        .sort((a, b) => a.id.localeCompare(b.id));
      ultimaCarga = agora;
      for (const id of proximasRelacoes.keys()) if (!issues.has(id)) proximasRelacoes.delete(id);
    }
    cache.atualizar({ ...cache.valor, projetos, labels }, 'tarefa.mudou');
    let falhaEscrita = false;
    try {
      await sincronizar();
    } catch {
      falhaEscrita = true;
    }
    const candidatas = [...issues.values()].filter(issue => !issue.arquivada &&
      !['Done', 'Canceled', 'Duplicate'].includes(issue.estado) &&
      (proximasRelacoes.get(issue.id) ?? 0) <= agora);
    for (const issue of candidatas) {
      if (Date.now() - agora > 16000) break;
      let relacoes: Linha[];
      try {
        const detalhe = await cli('linear', 'issue', issue.identificador, '--relations');
        if (detalhe.meta?.partial || detalhe.meta?.sections?.relations?.hasMore) throw new Error('Leitura parcial.');
        relacoes = lista(detalhe.relations ?? []);
      } catch {
        proximasRelacoes.set(issue.id, agora + 60000);
        continue;
      }
      proximasRelacoes.set(issue.id, agora + 600000);
      const bloqueada_por = bloqueadores(relacoes);
      cache.atualizar({
        ...cache.valor, issues: cache.valor.issues.map(atual =>
          atual.id === issue.id ? { ...atual, relacoes: { bloqueada_por } } : atual),
      }, 'tarefa.mudou');
    }
    if (falhaEscrita) return 'Alteração de estado pendente no Linear.';
    return avisoLabels(labels);
  }, 'Linear indisponível. Exibindo a última sincronização.');
}

export async function criarTarefa(titulo: string, descricao: string, cli: Cli = orca, writeId: string = randomUUID()): Promise<Issue> {
  const pasta = await mkdtemp(join(tmpdir(), 'painel-'));
  try {
    const arquivo = join(pasta, 'descricao.md');
    await writeFile(arquivo, descricao);
    const resposta = await cli('linear', 'save-issue', '--team', 'OCE', '--title=' + titulo,
      '--body-file', arquivo, '--state', 'Todo', '--label=' + labelPessoal(), '--assignee', 'me', '--write-id', writeId);
    return mapearIssue(resposta.issue);
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
}
