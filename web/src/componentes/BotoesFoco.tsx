import { Check, Pause, Play, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { usePainel } from '../dados/painel';
import { useFoco } from '../lib/useFoco';

/**
 * Pausar/retomar, concluir e descartar (com confirmação inline). A pausa de
 * 5 min depois de um pomodoro cumprido é aberta por `useFoco`, tanto quando a
 * conclusão vem daqui quanto quando o servidor conclui sozinho.
 */
export function BotoesFoco({ compacto = false }: { compacto?: boolean }) {
  const { acaoFoco, ocupado } = usePainel();
  const { sessao, pausada, restanteS } = useFoco();
  const [confirmandoDescarte, setConfirmandoDescarte] = useState(false);
  const botaoDescartar = useRef<HTMLButtonElement>(null);
  if (!sessao) return null;
  const tam = compacto ? 16 : 18;
  const cumprido = restanteS <= 0;

  const manter = () => {
    setConfirmandoDescarte(false);
    requestAnimationFrame(() => botaoDescartar.current?.focus());
  };

  if (confirmandoDescarte) {
    return (
      <div className="botoes-foco" role="group" aria-label="Confirmar descarte">
        <span className="botoes-foco-pergunta">Descartar esta sessão? O tempo não conta.</span>
        <button type="button" className="botao botao-perigo" disabled={ocupado} onClick={() => void acaoFoco('descartar').then(() => setConfirmandoDescarte(false))}>
          Descartar
        </button>
        <button type="button" className="botao botao-fantasma" onClick={manter} onKeyDown={(e) => e.key === 'Escape' && manter()} autoFocus>
          Manter
        </button>
      </div>
    );
  }

  return (
    <div className={`botoes-foco${compacto ? ' botoes-foco-compacto' : ''}`} role="group" aria-label="Controles do foco">
      {pausada ? (
        <button type="button" className="botao botao-primario" disabled={ocupado} onClick={() => void acaoFoco('retomar')}>
          <Play size={tam} aria-hidden /> Retomar
        </button>
      ) : (
        <button type="button" className={`botao ${cumprido ? 'botao-secundario' : 'botao-primario'}`} disabled={ocupado} onClick={() => void acaoFoco('pausar')}>
          <Pause size={tam} aria-hidden /> Pausar
        </button>
      )}
      <button type="button" className={`botao ${cumprido ? 'botao-primario' : 'botao-secundario'}`} disabled={ocupado} onClick={() => void acaoFoco('concluir')}>
        <Check size={tam} aria-hidden /> Concluir
      </button>
      <button
        ref={botaoDescartar}
        type="button"
        className="botao botao-fantasma"
        disabled={ocupado}
        onClick={() => setConfirmandoDescarte(true)}
        aria-label={compacto ? 'Descartar sessão' : undefined}
        title="Descartar sessão"
      >
        <X size={tam} aria-hidden />
        {!compacto && ' Descartar'}
      </button>
    </div>
  );
}
