import { CircleAlert } from 'lucide-react';
import { usePainel } from '../dados/painel';
import { ordenarDecisoes } from '../lib/agrupar';
import { formatarDuracao, formatarIdade } from '../lib/tempo';
import { useAgora } from '../lib/useAgora';
import { useFoco } from '../lib/useFoco';

/** Linha de KPIs da Home: números que respondem "o que pede atenção agora". */
export function Kpis() {
  const { estado } = usePainel();
  const { focoHojeS, sessao, tarefa } = useFoco();
  const agora = useAgora(60_000);
  if (!estado) return null;
  const decisoes = ordenarDecisoes(estado.decisoes);
  const emAndamento = estado.tarefas.filter((t) => t.coluna_painel === 'em_andamento');
  const comAgent = emAndamento.filter((t) => t.agent_ativo).length;
  const trabalhando = estado.agents.filter((a) => a.estado === 'working').length;
  const bloqueados = estado.agents.filter((a) => a.estado === 'blocked').length;
  const ociosos = estado.agents.filter((a) => a.estado === 'idle').length;

  return (
    <ul className="kpis" aria-label="Resumo do dia">
      <li className="kpi" data-alerta={decisoes.length > 0 || undefined}>
        <p className="kpi-rotulo">Precisa de você</p>
        <p className="kpi-valor">
          {decisoes.length}
          {decisoes.length > 0 && <CircleAlert size={20} className="kpi-icone-alerta" aria-label="pendente" />}
        </p>
        <p className="kpi-sub">{decisoes[0] ? `mais antiga há ${formatarIdade(decisoes[0].criado_em, agora)}` : 'nada esperando'}</p>
      </li>
      <li className="kpi">
        <p className="kpi-rotulo">Foco hoje</p>
        <p className="kpi-valor">{formatarDuracao(focoHojeS)}</p>
        <p className="kpi-sub">{sessao && tarefa ? `em foco: ${tarefa.identificador}` : 'nenhuma sessão aberta'}</p>
      </li>
      <li className="kpi">
        <p className="kpi-rotulo">Em andamento</p>
        <p className="kpi-valor">{emAndamento.length}</p>
        <p className="kpi-sub">{comAgent === 1 ? '1 com agent' : `${comAgent} com agents`}</p>
      </li>
      <li className="kpi">
        <p className="kpi-rotulo">Agents trabalhando</p>
        <p className="kpi-valor">{trabalhando}</p>
        <p className="kpi-sub">
          {bloqueados > 0 && <span className="texto-alerta">{bloqueados} bloqueado · </span>}
          {ociosos} ocioso{ociosos === 1 ? '' : 's'}
        </p>
      </li>
    </ul>
  );
}
