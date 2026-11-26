import { Play } from 'lucide-react';
import { useRef, useState } from 'react';
import { tarefaPessoal, type Tarefa } from '../dados/contrato';
import { usePainel } from '../dados/painel';
import { useIntervalo } from '../lib/intervalo';
import { pedeMoverParaEmAndamento } from '../lib/agrupar';
import { pedirPermissaoNotificacao } from '../lib/notificar';

/**
 * Botão ▶ Focar. Se a issue está em Todo, pergunta inline se deve
 * movê-la para In Progress (PRD §8, v0.1.0).
 */
export function BotaoFocar({ tarefa, rotulo = 'Focar', variante = 'secundario' }: { tarefa: Tarefa; rotulo?: string; variante?: 'primario' | 'secundario' }) {
  const { estado, iniciarFoco, ocupado } = usePainel();
  const { encerrarIntervalo } = useIntervalo();
  const [perguntando, setPerguntando] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  if (!tarefaPessoal(tarefa, estado?.label_pessoal)) return null;
  const cancelar = () => {
    setPerguntando(false);
    requestAnimationFrame(() => botao.current?.focus());
  };
  const focoAtivo = estado?.foco_ativo;
  const ocupadaPorOutro = Boolean(focoAtivo);

  const iniciar = async (mover: boolean) => {
    pedirPermissaoNotificacao();
    setPerguntando(false);
    const sessao = await iniciarFoco(tarefa.id, mover);
    if (sessao) encerrarIntervalo();
  };

  if (perguntando) {
    return (
      <div className="confirmar-inicio" role="group" aria-label={`Iniciar foco em ${tarefa.identificador}`}>
        <p>
          {tarefa.identificador} está em <strong>{tarefa.estado}</strong>. Mover para In Progress no Linear?
        </p>
        <div className="confirmar-inicio-botoes">
          <button type="button" className="botao botao-primario botao-pequeno" disabled={ocupado} onClick={() => void iniciar(true)} autoFocus>
            Focar e mover
          </button>
          <button type="button" className="botao botao-secundario botao-pequeno" disabled={ocupado} onClick={() => void iniciar(false)}>
            Só focar
          </button>
          <button type="button" className="botao botao-fantasma botao-pequeno" onClick={cancelar}>
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      ref={botao}
      data-acao="focar"
      className={`botao botao-${variante} botao-pequeno`}
      disabled={ocupado || ocupadaPorOutro}
      title={ocupadaPorOutro ? 'Já existe um foco em andamento. Conclua ou descarte antes.' : `Iniciar pomodoro em ${tarefa.identificador} (F)`}
      aria-label={`${rotulo} em ${tarefa.identificador}`}
      onClick={() => (pedeMoverParaEmAndamento(tarefa) ? setPerguntando(true) : void iniciar(false))}
    >
      <Play size={14} aria-hidden /> {rotulo}
    </button>
  );
}
