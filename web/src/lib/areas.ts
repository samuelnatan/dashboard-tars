import type { AreaId } from '../dados/contrato';

/** Nome curto e cor (token) de cada área. A cor nunca vem sozinha: sempre com o nome. */
export const AREAS: Record<AreaId, { nome: string; cor: string }> = {
  canais: { nome: 'Canais', cor: 'var(--area-canais)' },
  lowticket: { nome: 'LowTicket', cor: 'var(--area-lowticket)' },
  engenharia: { nome: 'Engenharia', cor: 'var(--area-engenharia)' },
  pessoal: { nome: 'Pessoal', cor: 'var(--area-pessoal)' },
};

export const ORDEM_AREAS: AreaId[] = ['canais', 'lowticket', 'engenharia', 'pessoal'];
