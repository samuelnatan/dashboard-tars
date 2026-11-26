import { tarefaPessoal, type Coluna, type ItemDecisao, type Tarefa } from '../dados/contrato';

export const COLUNAS: { id: Coluna; titulo: string; vazio: string }[] = [
  { id: 'a_fazer', titulo: 'A fazer', vazio: 'Nada na fila. Crie uma tarefa pessoal ou puxe algo do Linear.' },
  { id: 'em_andamento', titulo: 'Em andamento', vazio: 'Ninguém trabalhando agora. Escolha uma tarefa e foque.' },
  { id: 'em_espera', titulo: 'Em espera', vazio: 'Nada bloqueado nem parado há mais de 5 dias.' },
  { id: 'feito', titulo: 'Feito', vazio: 'Nada concluído nos últimos 7 dias.' },
];

/** Agrupa as tarefas pelas colunas do painel, mais prioritárias primeiro. */
export function agruparPorColuna(tarefas: Tarefa[]): Record<Coluna, Tarefa[]> {
  const grupos: Record<Coluna, Tarefa[]> = { a_fazer: [], em_andamento: [], em_espera: [], feito: [] };
  for (const t of tarefas) {
    if (t.coluna_painel) grupos[t.coluna_painel].push(t);
  }
  const peso = (p: number) => (p === 0 ? 99 : p); // Linear: 0 = sem prioridade, 1 = urgente
  for (const lista of Object.values(grupos)) {
    lista.sort((a, b) => peso(a.prioridade) - peso(b.prioridade) || b.atualizada_em.localeCompare(a.atualizada_em));
  }
  grupos.feito.sort((a, b) => b.atualizada_em.localeCompare(a.atualizada_em));
  return grupos;
}

/** Fila de decisão: mais antigos primeiro (PRD 3.2, "ordenado por idade"). */
export function ordenarDecisoes(itens: ItemDecisao[]): ItemDecisao[] {
  return [...itens].sort((a, b) => a.criado_em.localeCompare(b.criado_em));
}

/** Só `Todo` pede "mover para In Progress" ao iniciar foco (aceite da v0.1.0; o servidor só move a partir de Todo). */
export function pedeMoverParaEmAndamento(t: Tarefa): boolean {
  return t.estado === 'Todo';
}

/** Dias parada, a partir da última atualização. */
export function diasParada(t: Tarefa, agora: number): number {
  return Math.floor((agora - new Date(t.atualizada_em).getTime()) / 86_400_000);
}

/** Tarefas que dá para focar agora: em andamento sem agent, depois a fazer. */
export function tarefasFocaveis(tarefas: Tarefa[], labelPessoal?: string): Tarefa[] {
  const g = agruparPorColuna(tarefas.filter((tarefa) => tarefaPessoal(tarefa, labelPessoal)));
  return [...g.em_andamento.filter((t) => !t.agent_ativo), ...g.a_fazer];
}
