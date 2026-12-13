import type { Agent } from '../dados/contrato';
import { usePainel } from '../dados/painel';
import { formatarIdade } from '../lib/tempo';
import { useAgora } from '../lib/useAgora';
import { AvisoFonte } from './AvisoFonte';

const rotulo: Record<Agent['estado'], string> = { working: 'trabalhando', blocked: 'bloqueado', done: 'terminou', idle: 'ocioso' };
const ordem: Record<Agent['estado'], number> = { blocked: 0, working: 1, done: 2, idle: 3 };

/** Bots (TARS, HAL, STUDIO) e workers do Orca, com estado e tempo no estado. */
export function AgentsAoVivo() {
  const { estado } = usePainel();
  const agora = useAgora(30_000);
  if (!estado) return null;
  const tarefas = new Map(estado.tarefas.map((t) => [t.id, t]));
  const bots = estado.agents.filter((a) => a.tipo === 'bot' && (a.estado === 'working' || a.estado === 'blocked'));
  const workers = [...estado.agents.filter((a) => a.tipo === 'worker' && (a.estado === 'working' || a.estado === 'blocked'))].sort((a, b) => ordem[a.estado] - ordem[b.estado]);
  const historico = estado.agents.filter((a) => a.tipo === 'worker' && (a.estado === 'done' || a.estado === 'idle'));
  const rodando = [...bots, ...workers].filter((a) => a.estado === 'working').length;
  const bloqueados = [...bots, ...workers].filter((a) => a.estado === 'blocked').length;
  const orcaFora = estado.saude.orca.estado === 'erro' || estado.saude.orca.estado === 'desligado';

  const linha = (a: Agent) => {
    const tarefa = a.tarefa_id ? tarefas.get(a.tarefa_id) : null;
    return (
      <li key={a.id} className="agent" data-estado={a.estado}>
        <span className="agent-avatar" aria-hidden>
          {a.tipo === 'bot' ? a.nome.slice(0, 1) : 'W'}
        </span>
        <div className="agent-corpo">
          <p className="agent-nome">
            {a.nome}
            <span className="agent-estado">
              <span className="ponto" aria-hidden /> {rotulo[a.estado]}
            </span>
          </p>
          <p className="agent-meta">
            {tarefa ? `${tarefa.identificador} · ${tarefa.titulo}` : (a.workspace ?? 'sem tarefa')}
            {a.desde && <span> · há {formatarIdade(a.desde, agora)}</span>}
          </p>
        </div>
      </li>
    );
  };

  return (
    <section className="trilho-bloco" aria-labelledby="titulo-agents">
      <header className="trilho-cabecalho">
        <h2 id="titulo-agents">Agents ao vivo</h2>
        <p className="trilho-resumo">
          {rodando} trabalhando{bloqueados > 0 && <span className="texto-alerta"> · {bloqueados} bloqueado{bloqueados > 1 ? 's' : ''}</span>}
        </p>
      </header>
      <AvisoFonte fonte="orca" bloco="os agents" />
      {orcaFora && estado.agents.length === 0 ? (
        <p className="vazio">O Orca não está rodando. Abra o Orca para ver os agents aqui.</p>
      ) : bots.length + workers.length === 0 ? (
        <p className="vazio">Nenhum bot ou worker no Orca agora.</p>
      ) : (
        <>
          <ul className="agents-lista" aria-label="Bots">
            {bots.map(linha)}
          </ul>
          {workers.length > 0 && (
            <>
              <h3 className="trilho-subtitulo">Workers</h3>
              <ul className="agents-lista" aria-label="Workers">
                {workers.map(linha)}
              </ul>
            </>
          )}
          {historico.length > 0 && <details className="agents-history"><summary>Histórico de workers · {historico.length}</summary><ul className="agents-lista" aria-label="Histórico de workers">{historico.map(linha)}</ul></details>}
        </>
      )}
    </section>
  );
}
