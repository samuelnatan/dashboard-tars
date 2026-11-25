import { useCallback } from 'react';
import { AgentsAoVivo } from './componentes/AgentsAoVivo';
import { Atividade } from './componentes/Atividade';
import { Aviso } from './componentes/Aviso';
import { ErroCarga, EsqueletoHome } from './componentes/Estados';
import { Navegacao } from './componentes/Navegacao';
import { PrecisaDeVoce } from './componentes/PrecisaDeVoce';
import { Topo } from './componentes/Topo';
import type { FonteDados } from './dados/fonte';
import { ProvedorPainel, usePainel } from './dados/painel';
import { useRota } from './lib/rota';
import { useAtalhos } from './lib/useAtalhos';
import { ProvedorFoco, useFoco } from './lib/useFoco';
import { EmBreve } from './telas/EmBreve';
import { Foco } from './telas/Foco';
import { Home } from './telas/Home';

function Conteudo() {
  const rota = useRota();
  const { status, acaoFoco } = usePainel();
  const { sessao, pausada } = useFoco();

  const alternarPausa = useCallback(() => {
    if (sessao) void acaoFoco(pausada ? 'retomar' : 'pausar');
  }, [sessao, pausada, acaoFoco]);
  useAtalhos(alternarPausa);

  let tela;
  if (rota === 'canais') tela = <EmBreve area="Canais" versao="v0.2.0" oQue="Pipeline dos canais (Pesquisa → Criação → Produção → Publicado) e pedidos ao TARS." />;
  else if (rota === 'lowticket') tela = <EmBreve area="LowTicket" versao="v0.4.0" oQue="Ofertas, etapas G0–G9 e vendas cruzadas com os canais." />;
  else if (status === 'carregando') tela = <EsqueletoHome />;
  else if (status === 'erro') tela = <ErroCarga />;
  else tela = rota === 'foco' ? <Foco /> : <Home />;

  return (
    <div className="casca">
      <a className="pular" href="#conteudo">
        Pular para o conteúdo
      </a>
      <Navegacao atual={rota} />
      <div className="casca-centro">
        <Topo rota={rota} />
        <main id="conteudo" className="conteudo" tabIndex={-1}>
          {tela}
        </main>
      </div>
      <aside className="trilho" aria-label="Precisa de você e agents">
        {status === 'pronto' && (
          <div className="trilho-interno">
            <PrecisaDeVoce />
            <AgentsAoVivo />
            <Atividade />
          </div>
        )}
      </aside>
      <Aviso />
    </div>
  );
}

export function App({ fonte }: { fonte: FonteDados }) {
  return (
    <ProvedorPainel fonte={fonte}>
      <ProvedorFoco>
        <Conteudo />
      </ProvedorFoco>
    </ProvedorPainel>
  );
}
