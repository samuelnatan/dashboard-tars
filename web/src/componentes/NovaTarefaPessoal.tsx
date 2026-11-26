import { Plus } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { usePainel } from '../dados/painel';

/** Cria uma tarefa pessoal: vira issue no Linear com a label `pessoal` (P-04). */
export function NovaTarefaPessoal() {
  const { criarTarefaPessoal, ocupado } = usePainel();
  const [aberto, setAberto] = useState(false);
  const [titulo, setTitulo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const idCampo = useId();
  const idErro = useId();
  const campo = useRef<HTMLInputElement>(null);

  const botao = useRef<HTMLButtonElement>(null);
  const fechar = () => {
    setAberto(false);
    requestAnimationFrame(() => botao.current?.focus());
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!titulo.trim()) {
      setErro('Escreva o que precisa ser feito.');
      campo.current?.focus();
      return;
    }
    const criada = await criarTarefaPessoal({ titulo: titulo.trim() });
    if (criada) {
      setTitulo('');
      setErro(null);
      fechar();
    }
  };

  if (!aberto) {
    return (
      <button ref={botao} type="button" className="botao-nova-tarefa" onClick={() => setAberto(true)}>
        <Plus size={16} aria-hidden /> Tarefa pessoal
      </button>
    );
  }

  return (
    <form className="nova-tarefa" onSubmit={(e) => void enviar(e)} noValidate>
      <label htmlFor={idCampo}>Nova tarefa pessoal</label>
      <input
        id={idCampo}
        ref={campo}
        autoFocus
        value={titulo}
        maxLength={200}
        placeholder="Ex.: renovar o domínio"
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? idErro : undefined}
        onChange={(e) => setTitulo(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && fechar()}
      />
      {erro && (
        <p id={idErro} className="campo-erro">
          {erro}
        </p>
      )}
      <p className="nova-tarefa-dica">Vira issue no Linear com a label pessoal.</p>
      <div className="nova-tarefa-botoes">
        <button type="submit" className="botao botao-primario botao-pequeno" disabled={ocupado}>
          Criar
        </button>
        <button type="button" className="botao botao-fantasma botao-pequeno" onClick={fechar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
