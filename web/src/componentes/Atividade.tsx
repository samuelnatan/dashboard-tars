import { usePainel } from '../dados/painel';
import { descreverEvento } from '../lib/atividade';
import { formatarIdade } from '../lib/tempo';
import { useAgora } from '../lib/useAgora';

const nomeFonte = { linear: 'Linear', orca: 'Orca', brain: 'BRAIN', painel: 'Painel' } as const;

export function Atividade() {
  const { atividade } = usePainel();
  const agora = useAgora(30_000);
  const recentes = atividade.slice(0, 8);
  return (
    <section className="trilho-bloco" aria-labelledby="titulo-atividade">
      <header className="trilho-cabecalho">
        <h2 id="titulo-atividade">Atividade</h2>
      </header>
      {recentes.length === 0 ? (
        <p className="vazio">Sem atividade recente. Mudanças do Linear e do Orca aparecem aqui.</p>
      ) : (
        <ol className="atividade-lista" aria-live="polite" aria-relevant="additions">
          {recentes.map((e) => (
            <li key={e.id} className="atividade-item" data-fonte={e.fonte}>
              <p>{descreverEvento(e)}</p>
              <p className="atividade-meta">
                {nomeFonte[e.fonte]} · <time dateTime={e.em}>há {formatarIdade(e.em, agora)}</time>
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
