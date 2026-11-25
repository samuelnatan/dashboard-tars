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
export const labelGate = () => process.env.PAINEL_LABEL_GATE || 'gate-samuel';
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

export function monitorarLinear(cache: Cache<EstadoLinear>, cli: Cli = orca, sincronizar = async () => {}) {
  let ultimaCarga = 0;
  let ultimaLeitura = 0;
  cache.monitorar(30000, async () => {
    await sincronizar();
    const agora = Date.now();
    const completa = agora - ultimaCarga >= 600000;
    const resposta = await cli('linear', 'list-issues', '--team', 'OCE', '--order-by', 'updatedAt',
      ...(completa ? [] : ['--updated-at', new Date(ultimaLeitura - 1000).toISOString()]));
    if (resposta.truncated || resposta.meta?.partial) throw new Error('Leitura incompleta.');
    const anteriores = new Map(cache.valor.issues.map(issue => [issue.id, issue]));
    const issues = completa ? new Map<string, Issue>() : new Map(anteriores);
    for (const item of lista(resposta.issues)) {
      const anterior = anteriores.get(item.id);
      if (anterior && anterior.atualizada_em === item.updatedAt && !completa) {
        issues.set(anterior.id, anterior);
        continue;
      }
      let bloqueadores: string[] = [];
      if (!['Done', 'Canceled', 'Duplicate'].includes(item.state?.name)) {
        const detalhe = await cli('linear', 'issue', item.identifier, '--relations');
        if (detalhe.meta?.partial || detalhe.meta?.sections?.relations?.hasMore) throw new Error('Relações indisponíveis.');
        bloqueadores = lista(detalhe.relations ?? [])
          .filter(relation => relation.type === 'blocks' && relation.direction === 'incoming')
          .map(relation => relation.issue?.identifier ?? relation.relatedIssue?.identifier)
          .filter((id): id is string => typeof id === 'string').sort();
      }
      issues.set(item.id, mapearIssue(item, bloqueadores));
    }
    let projetos = cache.valor.projetos;
    const labels = lista((await cli('linear', 'team', 'labels', '--team', 'OCE')).labels).map(label => String(label.name)).sort();
    if (completa) {
      const resposta = await cli('linear', 'project', 'list');
      if (resposta.truncated || resposta.meta?.partial) throw new Error('Projetos incompletos.');
      projetos = lista(resposta.projects).map(item => ({ id: item.id, nome: item.name, area_id: area(item.name) }))
        .sort((a, b) => a.id.localeCompare(b.id));
    }
    for (const issue of cache.valor.issues) {
      if (!anteriores.has(issue.id) && !issues.has(issue.id)) issues.set(issue.id, issue);
    }
    cache.atualizar({ issues: [...issues.values()].sort((a, b) => a.id.localeCompare(b.id)), projetos, labels }, 'tarefa.mudou');
    ultimaLeitura = agora;
    if (completa) ultimaCarga = agora;
    return avisoLabels(labels);
  }, 'Linear indisponível. Exibindo a última sincronização.');
}

export async function criarTarefa(titulo: string, descricao: string, cli: Cli = orca): Promise<Issue> {
  const pasta = await mkdtemp(join(tmpdir(), 'painel-'));
  try {
    const arquivo = join(pasta, 'descricao.md');
    await writeFile(arquivo, descricao);
    const resposta = await cli('linear', 'save-issue', '--team', 'OCE', '--title=' + titulo,
      '--body-file', arquivo, '--state', 'Todo', '--label=' + labelPessoal(), '--assignee', 'me');
    return mapearIssue(resposta.issue);
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
}
