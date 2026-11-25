import type { ItemDecisao } from '../../shared/contrato.js';
import { labelGate, type Issue } from './linear.js';
import type { EstadoOrca } from './orca.js';

export function filaDecisao(issues: Issue[], orca: EstadoOrca): ItemDecisao[] {
  const fila: ItemDecisao[] = issues
    .filter(issue => !issue.arquivada && !['Done', 'Canceled', 'Duplicate'].includes(issue.estado)
      && (issue.labels.includes(labelGate()) || issue.minha && (issue.estado === 'Blocked' || issue.relacoes.bloqueada_por.length > 0)))
    .map(issue => ({
      id: 'linear:' + issue.id, tipo: 'linear', titulo: issue.titulo,
      criado_em: issue.criada_em ?? issue.atualizada_em, url: issue.url, tarefa_id: issue.id,
    }));
  fila.push(...orca.perguntas.map(pergunta => ({ ...pergunta, id: 'pergunta:' + pergunta.id, tipo: 'pergunta' as const })));
  for (const worker of orca.agents) {
    if (worker.tipo !== 'worker' || worker.estado !== 'blocked') continue;
    fila.push({
      id: 'worker:' + worker.id, tipo: 'worker_bloqueado', titulo: worker.nome,
      criado_em: worker.desde ?? new Date(0).toISOString(), url: worker.url, tarefa_id: worker.tarefa_id,
    });
  }
  return fila.sort((a, b) => Date.parse(a.criado_em) - Date.parse(b.criado_em) || a.id.localeCompare(b.id));
}
