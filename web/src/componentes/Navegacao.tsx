import { Clapperboard, House, ShoppingBag, Timer, ClipboardCheck, Clock3 } from 'lucide-react';
import type { ComponentType } from 'react';
import { usePainel } from '../dados/painel';
import { caminhos, type Rota } from '../lib/rota';
import type { Fonte, SaudeFonte } from '../dados/contrato';

interface Item {
  rota: Rota;
  rotulo: string;
  icone: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;
  emBreve?: string;
}

const PAINEL: Item[] = [
  { rota: 'home', rotulo: 'Home', icone: House },
  { rota: 'foco', rotulo: 'Foco', icone: Timer },
  { rota: 'revisao', rotulo: 'Review Center', icone: ClipboardCheck },
  { rota: 'recentes', rotulo: 'Recentes', icone: Clock3 },
];
const AREAS: Item[] = [
  { rota: 'canais', rotulo: 'Canais', icone: Clapperboard },
  { rota: 'lowticket', rotulo: 'LowTicket', icone: ShoppingBag, emBreve: 'v0.4' },
];

const nomeFonte: Record<Exclude<Fonte, 'painel'>, string> = { linear: 'Linear', orca: 'Orca', brain: 'TARS-BRAIN' };
const estadoFonte: Record<SaudeFonte['estado'], string> = { ok: 'ok', atrasado: 'atrasado', erro: 'com erro', desligado: 'desligado' };

function Grupo({ titulo, itens, atual }: { titulo: string; itens: Item[]; atual: Rota }) {
  return (
    <div className="nav-grupo">
      <p className="nav-grupo-titulo">{titulo}</p>
      <ul>
        {itens.map(({ rota, rotulo, icone: Icone, emBreve }) => (
          <li key={rota}>
            <a
              href={caminhos[rota]}
              className="nav-item"
              aria-current={atual === rota ? 'page' : undefined}
              data-em-breve={emBreve ? '' : undefined}
              title={rotulo}
            >
              <Icone size={18} aria-hidden />
              <span className="nav-rotulo">{rotulo}</span>
              {emBreve && <span className="nav-selo">em breve</span>}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Navegacao({ atual }: { atual: Rota }) {
  const { estado } = usePainel();
  return (
    <nav className="nav" aria-label="Áreas do painel">
      <div className="nav-interno">
      <a href={caminhos.home} className="nav-marca" aria-label="TARS, ir para a Home">
        <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="var(--acento)" />
          <rect x="8" y="8" width="16" height="4" rx="2" fill="var(--acento-tinta)" />
          <rect x="14" y="12" width="4" height="12" rx="2" fill="var(--acento-tinta)" />
        </svg>
        <span className="nav-rotulo nav-marca-nome">TARS</span>
      </a>
      <Grupo titulo="Painel" itens={PAINEL} atual={atual} />
      <Grupo titulo="Áreas" itens={AREAS} atual={atual} />
      {estado && (
        <ul className="nav-fontes" aria-label="Saúde das fontes">
          {(Object.keys(nomeFonte) as (keyof typeof nomeFonte)[]).map((f) => {
            const s = estado.saude[f];
            return (
              <li key={f} className="nav-fonte" data-estado={s.estado} title={s.aviso ?? `${nomeFonte[f]}: ${estadoFonte[s.estado]}`}>
                <span className="ponto" aria-hidden />
                <span className="nav-rotulo">
                  {nomeFonte[f]} <span className="nav-fonte-estado">{estadoFonte[s.estado]}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      </div>
    </nav>
  );
}
