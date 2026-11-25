import type { AreaId } from '../dados/contrato';
import { usePainel } from '../dados/painel';
import { AREAS, ORDEM_AREAS } from '../lib/areas';
import { formatarDuracao } from '../lib/tempo';
import { useFoco } from '../lib/useFoco';

/**
 * Foco acumulado por área: uma barra segmentada alta (dataviz: parte-de-um-todo
 * com até 6 partes, lida de relance) + legenda com os valores, no lugar de um donut.
 */
export function FocoPorArea() {
  const { estado } = usePainel();
  const { focoDaTarefa } = useFoco();
  if (!estado) return null;
  const somas = new Map<AreaId, number>();
  for (const t of estado.tarefas) somas.set(t.area_id, (somas.get(t.area_id) ?? 0) + focoDaTarefa(t));
  const partes = ORDEM_AREAS.map((id) => ({ id, s: somas.get(id) ?? 0 })).filter((p) => p.s > 0);
  const total = partes.reduce((a, p) => a + p.s, 0);
  const pct = (s: number) => Math.round((s / total) * 100);
  const descricao = partes.map((p) => `${AREAS[p.id].nome} ${formatarDuracao(p.s)} (${pct(p.s)}%)`).join(', ');

  return (
    <section className="bloco foco-area" aria-labelledby="titulo-foco-area">
      <header className="bloco-cabecalho">
        <h2 id="titulo-foco-area">Foco por área</h2>
        <p className="bloco-sub">acumulado nas tarefas do quadro</p>
      </header>
      {total === 0 ? (
        <p className="vazio">Nenhum foco registrado ainda. Conclua um pomodoro para ver a divisão por área.</p>
      ) : (
        <>
          <p className="foco-area-total">{formatarDuracao(total)}</p>
          <div className="barra-segmentada" role="img" aria-label={`Foco por área: ${descricao}`}>
            {partes.map((p) => (
              <span key={p.id} className="barra-segmento" style={{ flexGrow: p.s, background: AREAS[p.id].cor }} title={`${AREAS[p.id].nome}: ${formatarDuracao(p.s)} (${pct(p.s)}%)`}>
                {pct(p.s) >= 14 && <span className="barra-segmento-rotulo">{pct(p.s)}%</span>}
              </span>
            ))}
          </div>
          <ul className="legenda">
            {partes.map((p) => (
              <li key={p.id}>
                <span className="amostra" style={{ background: AREAS[p.id].cor }} aria-hidden />
                <span className="legenda-nome">{AREAS[p.id].nome}</span>
                <span className="legenda-valor">{formatarDuracao(p.s)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
