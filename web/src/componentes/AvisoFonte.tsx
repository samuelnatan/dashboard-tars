import { TriangleAlert } from 'lucide-react';
import type { Fonte } from '../dados/contrato';
import { usePainel } from '../dados/painel';

const nome = { linear: 'Linear', orca: 'Orca', brain: 'TARS-BRAIN' } as const;

/** Aviso dentro do bloco afetado quando a fonte dele está fora (PRD §7.3). */
export function AvisoFonte({ fonte, bloco }: { fonte: Exclude<Fonte, 'painel'>; bloco: string }) {
  const { estado } = usePainel();
  const s = estado?.saude[fonte];
  if (!s || s.estado === 'ok') return null;
  const grave = s.estado === 'erro' || s.estado === 'desligado';
  return (
    <p className="aviso-fonte" data-grave={grave || undefined} role="status">
      <TriangleAlert size={16} aria-hidden />
      <span>
        <strong>
          {nome[fonte]} {s.estado === 'atrasado' ? 'atrasado' : 'fora do ar'}.
        </strong>{' '}
        {s.aviso ?? `Mostrando ${bloco} da última leitura.`}
      </span>
    </p>
  );
}
