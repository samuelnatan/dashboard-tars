import { ChevronRight, Coffee } from 'lucide-react';
import { usePainel } from '../dados/painel';
import { appDaRota } from '../lib/apps';
import { caminhos, type Rota, useSecaoMorph } from '../lib/rota';
import { secoesInfo } from '../lib/morph';
import { formatarCronometro } from '../lib/tempo';
import { useFoco } from '../lib/useFoco';
import { BotoesFoco } from './BotoesFoco';
import { IndicadorConexao } from './IndicadorConexao';

const titulos: Record<Rota, string> = { home: 'Home', foco: 'Foco', canais: 'Canais', lowticket: 'LowTicket', revisao: 'Review Center', recentes: 'Recentes', video: 'Vídeo', morph: 'MORPH Studio', settings: 'Settings · Connections' };

function FocoNoTopo({ rota }: { rota: Rota }) {
  const { sessao, tarefa, pausada, restanteS, intervaloRestanteS } = useFoco();
  if (!sessao) {
    if (intervaloRestanteS !== null && intervaloRestanteS > 0) {
      return (
        <a className="topo-foco topo-foco-pausa" href={caminhos.foco}>
          <Coffee size={16} aria-hidden /> Pausa <span className="cronometro-mini">{formatarCronometro(intervaloRestanteS)}</span>
        </a>
      );
    }
    return null;
  }
  return (
    <div className="topo-foco" data-pausada={pausada || undefined} data-cumprido={restanteS <= 0 || undefined}>
      <a href={caminhos.foco} className="topo-foco-link" aria-label={`Foco em ${tarefa?.identificador ?? 'tarefa'}: ${pausada ? 'pausado, ' : ''}${formatarCronometro(restanteS)} restantes. Abrir tela de foco.`}>
        <span className="ponto" aria-hidden />
        <span className="cronometro-mini">{formatarCronometro(restanteS)}</span>
        <span className="topo-foco-tarefa">
          <span className="id-tarefa">{tarefa?.identificador}</span> {tarefa?.titulo}
        </span>
      </a>
      {rota !== 'foco' && <BotoesFoco compacto />}
    </div>
  );
}

export function Topo({ rota }: { rota: Rota }) {
  const { conexao, fonte } = usePainel();
  const morph = appDaRota(rota) === 'morph';
  const secao = useSecaoMorph();
  return (
    <header className="topo">
      <nav aria-label="Você está em" className="migalhas">
        <a href={morph ? '#/morph' : caminhos.home}>{morph ? 'MORPH Studio' : 'Painel'}</a>
        <ChevronRight size={14} aria-hidden />
        <span aria-current="page">{morph ? secoesInfo[secao].titulo : titulos[rota]}</span>
      </nav>
      <div className="topo-direita">
        <FocoNoTopo rota={rota} />
        <IndicadorConexao conexao={conexao} mock={fonte === 'mock'} />
      </div>
    </header>
  );
}
