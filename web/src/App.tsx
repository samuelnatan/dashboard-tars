import { useCallback } from 'react';
import { AgentsAoVivo } from './componentes/AgentsAoVivo';
import { Atividade } from './componentes/Atividade';
import { Aviso } from './componentes/Aviso';
import { ErroCarga, EsqueletoHome } from './componentes/Estados';
import { Navegacao } from './componentes/Navegacao';
import { PrecisaDeVoce } from './componentes/PrecisaDeVoce';
import { Topo } from './componentes/Topo';
import { ChatTars } from './componentes/ChatTars';
import type { FonteDados } from './dados/fonte';
import { ProvedorPainel, usePainel } from './dados/painel';
import { useDetalhe, useParametrosRota, useRota, useSecaoMorph } from './lib/rota';
import { Morph } from './telas/Morph';
import { useAtalhos } from './lib/useAtalhos';
import { ProvedorFoco, useFoco } from './lib/useFoco';
import { CanaisResumo, LowTicket } from './telas/Areas';
import { Foco } from './telas/Foco';
import { Home } from './telas/Home';
import { Canais } from './telas/Canais';
import { PaginaRevisao, PaginaVideo, RecentesRevisao, ReviewCenter } from './telas/Revisao';
import { PaginaFilaMorph, PaginaRevisaoMorph } from './telas/ReviewEsteira';
import { ConnectionsSettings } from './telas/ConnectionsSettings';

function Conteudo() {
  const rota = useRota();
  const detalhe = useDetalhe();
  const destino = useParametrosRota();
  const secaoMorph = useSecaoMorph();
  const modoMorph = rota === 'morph';
  const { status, acaoFoco, ocupado } = usePainel();
  const { sessao, pausada } = useFoco();
  const modoRevisao = destino.tela === 'revisao' || destino.tela === 'recentes' || destino.tela === 'video' || destino.tela === 'fila_morph' || destino.tela === 'revisao_morph';

  const alternarPausa = useCallback(() => {
    if (!sessao) return false;
    // Com uma escrita em curso, o Espaço é consumido sem disparar outra (evita 409).
    if (!ocupado) void acaoFoco(pausada ? 'retomar' : 'pausar');
    return true;
  }, [sessao, pausada, acaoFoco, ocupado]);
  useAtalhos(alternarPausa);

  let tela;
  if (rota === 'settings') tela = <ConnectionsSettings />;
  else if (modoMorph) tela = <Morph secao={secaoMorph} />;
  else if (destino.tela === 'revisao_morph') {
    tela = <PaginaRevisaoMorph key={`${destino.canal}:${destino.episodio}:${destino.ref}:${destino.hash ?? ''}`} canal={destino.canal} episodio={destino.episodio} referencia={destino.ref} hashEsperado={destino.hash} />;
  }
  else if (destino.tela === 'fila_morph') {
    tela = <PaginaFilaMorph key={`${destino.canal}:${destino.episodio}`} canal={destino.canal} episodio={destino.episodio} />;
  }
  else if (destino.tela === 'revisao' && 'id' in destino && typeof destino.id === 'string') {
    tela = <PaginaRevisao id={destino.id} artefato={destino.artefato} />;
  }
  else if (destino.tela === 'revisao') tela = <ReviewCenter />;
  else if (destino.tela === 'recentes') tela = <RecentesRevisao />;
  else if (destino.tela === 'video' && 'videoId' in destino && typeof destino.videoId === 'string' && typeof destino.canalId === 'string') tela = <PaginaVideo canalId={destino.canalId} videoId={destino.videoId} />;
  else if (rota === 'canais') tela = detalhe ? <CanaisResumo id={detalhe} /> : <><Canais /><CanaisResumo id="" /></>;
  else if (rota === 'lowticket') tela = <LowTicket id={detalhe} />;
  else if (status === 'carregando') tela = <EsqueletoHome />;
  else if (status === 'erro') tela = <ErroCarga />;
  else tela = rota === 'foco' ? <Foco /> : <Home />;

  return (
    <div data-app={modoMorph ? 'morph' : 'tars'}
      className={`casca${modoRevisao || modoMorph ? ' casca-revisao' : ''}`}>
      <a
        className="pular"
        href="#conteudo"
        onClick={(e) => {
          // O hash é do roteador: só move o foco, sem trocar de tela.
          e.preventDefault();
          document.getElementById('conteudo')?.focus();
        }}
      >
        Pular para o conteúdo
      </a>
      <Navegacao atual={rota} />
      <div className="casca-centro">
        <Topo rota={rota} />
        <main id="conteudo" className="conteudo" tabIndex={-1}>
          {tela}
        </main>
      </div>
      {!modoRevisao && !modoMorph && <aside className="trilho" aria-label="Precisa de você e agents">
        {status === 'pronto' && (
          <div className="trilho-interno">
            <PrecisaDeVoce />
            <AgentsAoVivo />
            <Atividade />
          </div>
        )}
      </aside>}
      {modoMorph && <ChatTars />}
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
