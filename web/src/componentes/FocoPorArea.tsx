import type { AreaId } from '../dados/contrato';
import { usePainel } from '../dados/painel';
import { AREAS, ORDEM_AREAS } from '../lib/areas';
import { formatarDuracao } from '../lib/tempo';
import { useFoco } from '../lib/useFoco';

export function FocoPorArea() {
  const { estado } = usePainel();
  const { focoDaTarefa } = useFoco();
  if (!estado) return null;
  const projetos = new Map(estado.projetos.map((projeto) => [projeto.id, projeto]));
  const somas = new Map<string, { id: string; area: AreaId; nome: string; s: number }>();
  for (const tarefa of estado.tarefas) {
    const s = focoDaTarefa(tarefa);
    if (s <= 0) continue;
    const projeto = tarefa.projeto_id ? projetos.get(tarefa.projeto_id) : undefined;
    const area = tarefa.area_id;
    const id = JSON.stringify([area, projeto?.id]);
    const parte = somas.get(id);
    if (parte) {
      parte.s += s;
    } else {
      const nome = projeto ? `${AREAS[area].nome} · ${projeto.nome}` : AREAS[area].nome;
      somas.set(id, { id, area, nome, s });
    }
  }
  const partes = [...somas.values()].sort((a, b) =>
    ORDEM_AREAS.indexOf(a.area) - ORDEM_AREAS.indexOf(b.area) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const total = partes.reduce((a, p) => a + p.s, 0);
  const pct = (s: number) => Math.round((s / total) * 100);
  const descricao = partes.map((p) => `${p.nome} ${formatarDuracao(p.s)} (${pct(p.s)}%)`).join(', ');

  return (
    <section className="bloco foco-area" aria-labelledby="titulo-foco-area">
      <header className="bloco-cabecalho">
        <h2 id="titulo-foco-area">Foco por área e projeto</h2>
        <p className="bloco-sub">tempo acumulado nas suas tarefas</p>
      </header>
      {total === 0 ? (
        <p className="vazio">Nenhum foco registrado ainda. Conclua um pomodoro para ver a divisão por área.</p>
      ) : (
        <>
          <p className="foco-area-total">{formatarDuracao(total)}</p>
          <div className="barra-segmentada" role="img" aria-label={`Foco por área e projeto: ${descricao}`}>
            {partes.map((p) => (
              <span key={p.id} className="barra-segmento" style={{ flexGrow: p.s, background: AREAS[p.area].cor }} title={`${p.nome}: ${formatarDuracao(p.s)} (${pct(p.s)}%)`}>
                {pct(p.s) >= 14 && <span className="barra-segmento-rotulo">{pct(p.s)}%</span>}
              </span>
            ))}
          </div>
          <ul className="legenda">
            {partes.map((p) => (
              <li key={p.id}>
                <span className="amostra" style={{ background: AREAS[p.area].cor }} aria-hidden />
                <span className="legenda-nome">{p.nome}</span>
                <span className="legenda-valor">{formatarDuracao(p.s)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
