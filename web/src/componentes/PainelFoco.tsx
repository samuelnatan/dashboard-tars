import { Coffee, ExternalLink } from 'lucide-react';
import { usePainel } from '../dados/painel';
import { tarefasFocaveis } from '../lib/agrupar';
import { useIntervalo } from '../lib/intervalo';
import { caminhos } from '../lib/rota';
import { formatarCronometro, formatarDuracao } from '../lib/tempo';
import { useFoco } from '../lib/useFoco';
import { AnelPomodoro } from './AnelPomodoro';
import { BotaoFocar } from './BotaoFocar';
import { BotoesFoco } from './BotoesFoco';
import { SeloArea } from './SeloArea';

function Cronometro({ grande }: { grande: boolean }) {
  const { sessao, tarefa, pausada, restanteS, progresso, focoDaTarefa } = useFoco();
  if (!sessao) return null;
  const cumprido = restanteS <= 0;
  const legenda = pausada ? 'pausado' : cumprido ? 'tempo cumprido' : `de ${Math.round(sessao.duracao_planejada_s / 60)} min`;
  return (
    <div className={`cronometro${grande ? ' cronometro-grande' : ''}`}>
      <AnelPomodoro progresso={progresso} tamanho={grande ? 340 : 188} espessura={grande ? 10 : 8} pausada={pausada}>
        <span className="cronometro-valor" role="timer" aria-label={`${cumprido ? 'Tempo extra' : 'Restam'} ${formatarCronometro(Math.abs(restanteS))}`}>
          {formatarCronometro(restanteS)}
        </span>
        <span className="cronometro-legenda">{legenda}</span>
      </AnelPomodoro>
      <div className="cronometro-info">
        <p className="cronometro-rotulo">{pausada ? 'Foco pausado' : cumprido ? 'Pomodoro cumprido' : 'Focando em'}</p>
        {tarefa ? (
          <>
            <p className="cronometro-tarefa">
              <a className="id-tarefa" href={tarefa.url} target="_blank" rel="noreferrer">
                {tarefa.identificador}
                <ExternalLink size={12} aria-hidden />
                <span className="sr-only"> (abre no Linear)</span>
              </a>
              <span>{tarefa.titulo}</span>
            </p>
            <p className="cronometro-meta">
              <SeloArea area={tarefa.area_id} /> · {formatarDuracao(focoDaTarefa(tarefa))} nesta tarefa
            </p>
          </>
        ) : (
          <p className="cronometro-tarefa">Tarefa fora do quadro ({sessao.tarefa_id})</p>
        )}
        {cumprido && <p className="cronometro-dica">Conclua para registrar e fazer a pausa de 5 min.</p>}
        <BotoesFoco />
        <p className="dica-teclado">
          <kbd>Espaço</kbd> pausa ou retoma
        </p>
      </div>
    </div>
  );
}

function Intervalo() {
  const { intervaloRestanteS, intervaloTarefa } = useFoco();
  const { encerrarIntervalo } = useIntervalo();
  if (intervaloRestanteS === null) return null;
  const acabou = intervaloRestanteS <= 0;
  return (
    <div className="intervalo">
      <Coffee size={28} aria-hidden className="intervalo-icone" />
      <div>
        <p className="cronometro-rotulo">{acabou ? 'Pausa encerrada' : 'Pausa curta'}</p>
        <p className="intervalo-tempo" role="timer">
          {acabou ? 'Bora para o próximo?' : formatarCronometro(intervaloRestanteS)}
        </p>
        <div className="botoes-foco">
          {intervaloTarefa && intervaloTarefa.coluna_painel !== 'feito' && <BotaoFocar tarefa={intervaloTarefa} rotulo="Próximo pomodoro" variante="primario" />}
          <button type="button" className="botao botao-fantasma botao-pequeno" onClick={encerrarIntervalo}>
            {acabou ? 'Fechar' : 'Pular pausa'}
          </button>
        </div>
      </div>
    </div>
  );
}

function SemFoco({ limite }: { limite: number }) {
  const { estado } = usePainel();
  const lista = estado ? tarefasFocaveis(estado.tarefas).slice(0, limite) : [];
  return (
    <div className="sem-foco">
      <p className="sem-foco-titulo">Nenhum foco agora</p>
      <p className="sem-foco-texto">
        Escolha uma tarefa e comece um pomodoro de 25 min. No quadro, selecione o cartão e aperte <kbd>F</kbd>.
      </p>
      {lista.length > 0 ? (
        <ul className="lista-focar">
          {lista.map((t) => (
            <li key={t.id}>
              <span className="lista-focar-texto">
                <span className="id-tarefa">{t.identificador}</span> {t.titulo}
              </span>
              <BotaoFocar tarefa={t} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="vazio">Sem tarefas a fazer. Crie uma tarefa pessoal no quadro.</p>
      )}
    </div>
  );
}

/** Bloco de foco (OCE-28). `grande` é a tela Foco; o padrão é o cartão da Home. */
export function PainelFoco({ grande = false }: { grande?: boolean }) {
  const { sessao, focoHojeS, intervaloRestanteS } = useFoco();
  return (
    <section className={`bloco painel-foco${grande ? ' painel-foco-grande' : ''}`} aria-labelledby="titulo-foco">
      <header className={grande ? 'sr-only' : 'bloco-cabecalho'}>
        <h2 id="titulo-foco">{grande ? 'Sessão de foco' : 'Foco'}</h2>
        <p className="bloco-sub">
          {formatarDuracao(focoHojeS)} hoje
          {!grande && (
            <>
              {' · '}
              <a href={caminhos.foco}>abrir tela de foco</a>
            </>
          )}
        </p>
      </header>
      {sessao ? <Cronometro grande={grande} /> : intervaloRestanteS !== null ? <Intervalo /> : <SemFoco limite={grande ? 8 : 3} />}
    </section>
  );
}
