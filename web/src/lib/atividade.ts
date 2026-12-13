import type { Evento } from '../dados/contrato';

const estadoAgent: Record<string, string> = {
  working: 'começou a trabalhar',
  blocked: 'ficou bloqueado',
  done: 'terminou',
  idle: 'ficou ocioso',
};

const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);

/** Frase curta para um evento. Usa `dados.resumo` quando o servidor manda. */
export function descreverEvento(e: Evento): string {
  const d = e.dados;
  const resumo = texto(d.resumo);
  const quem = texto(d.nome) ?? e.entidade_id;
  switch (e.tipo) {
    case 'agent.estado':
      return resumo ? `${quem} ${resumo}` : `${quem} ${estadoAgent[String(d.estado)] ?? 'mudou de estado'}`;
    case 'agent.pergunta':
      return resumo ? `${quem} ${resumo}` : `${quem} fez uma pergunta`;
    case 'tarefa.mudou':
      return resumo ?? `${texto(d.identificador) ?? 'Tarefa'} mudou${texto(d.estado) ? ` para ${String(d.estado)}` : ''}`;
    case 'decisao.mudou':
      return resumo ?? 'A fila de decisão mudou';
    case 'foco.iniciado':
      return resumo ?? 'Foco iniciado';
    case 'foco.pausado':
      return 'Foco pausado';
    case 'foco.retomado':
      return 'Foco retomado';
    case 'foco.concluido':
      return 'Sessão de foco concluída';
    case 'foco.descartado':
      return 'Sessão de foco descartada';
    case 'fonte.saude':
      return resumo ?? `Fonte ${e.entidade_id} mudou de estado`;
    case 'brain.mudou':
      return 'TARS-BRAIN atualizou as áreas';
    case 'revisao.mudou':
      return resumo ?? 'Uma revisão audiovisual foi atualizada';
    case 'reset':
      return 'Painel recarregado';
  }
}
