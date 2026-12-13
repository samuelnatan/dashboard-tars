import { AudioLines, Clapperboard, ClipboardCheck, Clock3, Film, FileText, House, Library, Scale, Server, ShoppingBag, Timer, LayoutDashboard, Settings } from 'lucide-react';
import type { ComponentType } from 'react';
import { usePainel } from '../dados/painel';
import { appDaRota } from '../lib/apps';
import { caminhoMorph, caminhos, type Rota, type SecaoMorph, useSecaoMorph } from '../lib/rota';
import { SeletorApps } from './SeletorApps';
import type { Fonte, SaudeFonte } from '../dados/contrato';

interface Item {
  rota: string;
  href?: string;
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
  { rota: 'lowticket', rotulo: 'LowTicket', icone: ShoppingBag },
  { rota: 'settings', rotulo: 'Settings · Connections', icone: Settings },
];

const MORPH: Item[] = [
  { rota: 'estudio', href: caminhoMorph('estudio'), rotulo: 'Estúdio', icone: LayoutDashboard },
  { rota: 'roteiro', href: caminhoMorph('roteiro'), rotulo: 'Roteiro', icone: FileText },
  { rota: 'voz', href: caminhoMorph('voz'), rotulo: 'Voz e narração', icone: AudioLines },
  { rota: 'cenas', href: caminhoMorph('cenas'), rotulo: 'Cenas e mídia', icone: Film },
  { rota: 'render', href: caminhoMorph('render'), rotulo: 'Render', icone: Server },
  { rota: 'biblioteca', href: caminhoMorph('biblioteca'), rotulo: 'Biblioteca criativa', icone: Library },
];
const MORPH_REVISAO: Item[] = [{ rota: 'revisao', rotulo: 'Review Center', icone: ClipboardCheck }];
const MORPH_TECNICO: Item[] = [
  { rota: 'proveniencia', href: caminhoMorph('proveniencia'), rotulo: 'Proveniência e licenças', icone: Scale },
];

const nomeFonte: Record<Exclude<Fonte, 'painel'>, string> = { linear: 'Linear', orca: 'Orca', brain: 'TARS-BRAIN' };
const estadoFonte: Record<SaudeFonte['estado'], string> = { ok: 'ok', atrasado: 'atrasado', erro: 'com erro', desligado: 'desligado' };

function Grupo({ titulo, itens, atual }: { titulo: string; itens: Item[]; atual: string }) {
  return (
    <div className="nav-grupo">
      <p className="nav-grupo-titulo">{titulo}</p>
      <ul>
        {itens.map(({ rota, href, rotulo, icone: Icone, emBreve }) => (
          <li key={rota}>
            <a
              href={href ?? caminhos[rota as Rota]}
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
  const app = appDaRota(atual);
  const secao: SecaoMorph = useSecaoMorph();
  return (
    <nav className="nav" aria-label={app === 'morph' ? 'Áreas do MORPH Studio' : 'Áreas do painel'}>
      <div className="nav-interno">
      <SeletorApps atual={app} />
      {app === 'morph' ? (
        <>
          <Grupo titulo="Produção" itens={MORPH} atual={secao} />
          <Grupo titulo="Revisão" itens={MORPH_REVISAO} atual="" />
          <Grupo titulo="Técnico" itens={MORPH_TECNICO} atual={secao} />
        </>
      ) : (
        <>
          <Grupo titulo="Painel" itens={PAINEL} atual={atual} />
          <Grupo titulo="Áreas" itens={AREAS} atual={atual} />
        </>
      )}
      {app === 'tars' && estado && (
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
