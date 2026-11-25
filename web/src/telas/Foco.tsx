import { FocoPorArea } from '../componentes/FocoPorArea';
import { PainelFoco } from '../componentes/PainelFoco';
import { formatarDuracao } from '../lib/tempo';
import { useFoco } from '../lib/useFoco';

export function Foco() {
  const { focoHojeS } = useFoco();
  return (
    <div className="tela tela-foco">
      <header className="cabecalho-dia">
        <h1>Foco</h1>
        <p>Pomodoro de 25 min com pausa de 5 · {formatarDuracao(focoHojeS)} de foco hoje</p>
      </header>
      <PainelFoco grande />
      <FocoPorArea />
    </div>
  );
}
