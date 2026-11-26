import { usePainel } from '../dados/painel';
import { COLUNAS, agruparPorColuna } from '../lib/agrupar';
import { useAgora } from '../lib/useAgora';
import { useFoco } from '../lib/useFoco';
import { AvisoFonte } from './AvisoFonte';
import { CartaoTarefa } from './CartaoTarefa';
import { NovaTarefaPessoal } from './NovaTarefaPessoal';

export function Kanban() {
  const { estado } = usePainel();
  const { sessao, focoDaTarefa } = useFoco();
  const agora = useAgora(60_000);
  if (!estado) return null;
  const grupos = agruparPorColuna(estado.tarefas);
  const projetos = new Map(estado.projetos.map((p) => [p.id, p]));

  return (
    <section className="bloco kanban" aria-labelledby="titulo-kanban">
      <header className="bloco-cabecalho">
        <h2 id="titulo-kanban">Tarefas</h2>
        <p className="bloco-sub">Do Linear, time OCE. Agents aparecem com o selo do bot.</p>
      </header>
      <AvisoFonte fonte="linear" bloco="as tarefas" />
      <div className="kanban-colunas">
        {COLUNAS.map((col) => {
          const lista = grupos[col.id];
          return (
            <section key={col.id} className="kanban-coluna" data-coluna={col.id} aria-labelledby={`col-${col.id}`}>
              <header className="kanban-coluna-cabecalho">
                <h3 id={`col-${col.id}`}>{col.titulo}</h3>
                <span className="contagem" aria-label={`${lista.length} tarefas`}>
                  {lista.length}
                </span>
              </header>
              {col.id === 'a_fazer' && <NovaTarefaPessoal />}
              {lista.length === 0 ? (
                <p className="vazio">{col.vazio}</p>
              ) : (
                <ul className="kanban-lista">
                  {lista.map((t) => (
                    <li key={t.id}>
                      <CartaoTarefa tarefa={t} projeto={t.projeto_id ? (projetos.get(t.projeto_id) ?? null) : null} focoS={focoDaTarefa(t)} emFoco={sessao?.tarefa_id === t.id} agora={agora} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}
