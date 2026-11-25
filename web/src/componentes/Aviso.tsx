import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { useEffect } from 'react';
import { usePainel } from '../dados/painel';

/** Aviso passageiro (erro de ação ou confirmação), lido por leitores de tela. */
export function Aviso() {
  const { aviso, dispensarAviso } = usePainel();
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(dispensarAviso, aviso.tipo === 'erro' ? 8000 : 4000);
    return () => clearTimeout(t);
  }, [aviso, dispensarAviso]);

  return (
    <div className="aviso-regiao" role="status" aria-live="polite">
      {aviso && (
        <div className="aviso" data-tipo={aviso.tipo} key={aviso.id}>
          {aviso.tipo === 'erro' ? <CircleAlert size={18} aria-hidden /> : <CircleCheck size={18} aria-hidden />}
          <p>{aviso.texto}</p>
          <button type="button" className="botao-icone" onClick={dispensarAviso} aria-label="Fechar aviso">
            <X size={16} aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
