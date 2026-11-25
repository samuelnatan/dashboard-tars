import { RefreshCw, WifiOff } from 'lucide-react';
import { usePainel } from '../dados/painel';

/** Esqueleto da Home enquanto o primeiro snapshot não chega. */
export function EsqueletoHome() {
  return (
    <div className="esqueleto" aria-busy="true" aria-label="Carregando o painel">
      <div className="esqueleto-linha esqueleto-titulo" />
      <div className="kpis">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="kpi esqueleto-bloco" />
        ))}
      </div>
      <div className="esqueleto-bloco esqueleto-alto" />
      <div className="kanban-colunas">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="esqueleto-bloco esqueleto-coluna" />
        ))}
      </div>
    </div>
  );
}

/** Servidor do painel inalcançável na primeira carga. */
export function ErroCarga() {
  const { erroCarga, recarregar } = usePainel();
  return (
    <div className="erro-carga" role="alert">
      <WifiOff size={32} aria-hidden />
      <h1>Não deu para falar com o servidor do painel</h1>
      <p>
        Confira se ele está rodando (<code>npm start</code> ou <code>INICIAR-PAINEL.bat</code>) em 127.0.0.1:4411. O foco e as tarefas voltam assim que ele
        responder.
      </p>
      {erroCarga && <p className="erro-detalhe">Detalhe: {erroCarga}</p>}
      <button type="button" className="botao botao-primario" onClick={recarregar}>
        <RefreshCw size={16} aria-hidden /> Tentar de novo
      </button>
    </div>
  );
}
