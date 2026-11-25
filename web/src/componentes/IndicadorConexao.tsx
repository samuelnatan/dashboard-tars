import type { Conexao } from '../dados/fonte';

const rotulo: Record<Conexao, string> = {
  conectando: 'conectando',
  ao_vivo: 'ao vivo',
  reconectando: 'reconectando',
  fora_do_ar: 'servidor fora do ar',
};

export function IndicadorConexao({ conexao, mock }: { conexao: Conexao; mock: boolean }) {
  return (
    <span className="conexao" data-estado={conexao} role="status" aria-live="polite">
      <span className="ponto" aria-hidden />
      {rotulo[conexao]}
      {mock && <span className="conexao-mock" title="Dados de exemplo (src/mocks). Use ?dados=api para o servidor.">· dados de exemplo</span>}
    </span>
  );
}
