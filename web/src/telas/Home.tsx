import { FocoPorArea } from '../componentes/FocoPorArea';
import { Kanban } from '../componentes/Kanban';
import { Kpis } from '../componentes/Kpis';
import { PainelFoco } from '../componentes/PainelFoco';
import { usePainel } from '../dados/painel';
import { formatarDia, formatarDuracao } from '../lib/tempo';
import { useAgora } from '../lib/useAgora';
import { useFoco } from '../lib/useFoco';

function CabecalhoDia() {
  const { estado } = usePainel();
  const { focoHojeS } = useFoco();
  const agora = useAgora(60_000);
  const n = estado?.decisoes.length ?? 0;
  return (
    <header className="cabecalho-dia">
      <h1>{formatarDia(new Date(agora))}</h1>
      <p>
        {n === 0 ? 'Nenhuma decisão esperando' : n === 1 ? '1 decisão esperando' : `${n} decisões esperando`} · {formatarDuracao(focoHojeS)} de foco hoje
      </p>
    </header>
  );
}

export function Home() {
  return (
    <div className="tela tela-home">
      <CabecalhoDia />
      <Kpis />
      <div className="home-foco">
        <PainelFoco />
        <FocoPorArea />
      </div>
      <Kanban />
    </div>
  );
}
