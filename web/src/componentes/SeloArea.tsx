import type { AreaId } from '../dados/contrato';
import { AREAS } from '../lib/areas';

export function SeloArea({ area }: { area: AreaId }) {
  const a = AREAS[area];
  return (
    <span className="selo-area">
      <span className="amostra" style={{ background: a.cor }} aria-hidden />
      {a.nome}
    </span>
  );
}
