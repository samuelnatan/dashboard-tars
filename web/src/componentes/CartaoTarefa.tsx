import { Bot, ExternalLink, Hourglass, Link2, Timer } from 'lucide-react';
import { tarefaPessoal, type Projeto, type Tarefa } from '../dados/contrato';
import { usePainel } from '../dados/painel';
import { diasParada } from '../lib/agrupar';
import { formatarDuracao } from '../lib/tempo';
import { BotaoFocar } from './BotaoFocar';
import { SeloArea } from './SeloArea';

const estadoAgent = { working: 'trabalhando', blocked: 'bloqueado', done: 'terminou', idle: 'ocioso' } as const;

interface Props {
  tarefa: Tarefa;
  projeto: Projeto | null;
  focoS: number;
  emFoco: boolean;
  agora: number;
}

export function CartaoTarefa({ tarefa, projeto, focoS, emFoco, agora }: Props) {
  const { estado } = usePainel();
  const agent = tarefa.agent_ativo;
  const bloqueios = tarefa.relacoes.bloqueada_por;
  const parada = tarefa.coluna_painel === 'em_espera' && bloqueios.length === 0 ? diasParada(tarefa, agora) : 0;
  const podeFocar = tarefaPessoal(tarefa, estado?.label_pessoal);
  const esperaVoce = tarefa.labels.includes('blocked'); // label do Linear para "espera aprovação do Samuel"

  return (
    <article className="cartao-tarefa" data-tarefa-id={tarefa.id} data-em-foco={emFoco || undefined} tabIndex={0} aria-label={`${tarefa.identificador}: ${tarefa.titulo}`}>
      <header className="cartao-tarefa-topo">
        <a className="id-tarefa" href={tarefa.url} target="_blank" rel="noreferrer" title="Abrir no Linear">
          {tarefa.identificador}
          <ExternalLink size={12} aria-hidden />
          <span className="sr-only"> (abre no Linear)</span>
        </a>
        <SeloArea area={tarefa.area_id} />
      </header>
      <h3 className="cartao-tarefa-titulo">{tarefa.titulo}</h3>
      {projeto && <p className="cartao-tarefa-projeto">{projeto.nome}</p>}

      <ul className="cartao-tarefa-meta">
        {agent && (
          <li className="selo-agent" data-estado={agent.estado}>
            <Bot size={14} aria-hidden />
            <span>
              {agent.nome} <span className="selo-agent-estado">{estadoAgent[agent.estado]}</span>
            </span>
          </li>
        )}
        {esperaVoce && (
          <li className="selo-portao">
            <span aria-hidden>●</span> espera você
          </li>
        )}
        {bloqueios.length > 0 && (
          <li className="meta-espera">
            <Link2 size={14} aria-hidden /> bloqueada por {bloqueios.join(', ')}
          </li>
        )}
        {parada > 5 && (
          <li className="meta-espera">
            <Hourglass size={14} aria-hidden /> parada há {parada} dias
          </li>
        )}
        {focoS > 0 && (
          <li className="meta-foco" title="Foco acumulado nesta tarefa">
            <Timer size={14} aria-hidden /> {formatarDuracao(focoS)}
            <span className="sr-only"> de foco</span>
          </li>
        )}
      </ul>

      {podeFocar && !emFoco && (
        <div className="cartao-tarefa-acoes">
          <BotaoFocar tarefa={tarefa} />
        </div>
      )}
      {emFoco && <p className="cartao-tarefa-em-foco">em foco agora</p>}
    </article>
  );
}
