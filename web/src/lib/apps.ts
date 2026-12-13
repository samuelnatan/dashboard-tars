import type { Rota } from './rota';

/** Aplicações do seletor global. Cada uma tem navegação própria dentro da mesma casca. */
export type AppId = 'tars' | 'morph';

export interface AppInfo {
  id: AppId;
  nome: string;
  descricao: string;
  entrada: string;
}

export const apps: readonly AppInfo[] = [
  { id: 'tars', nome: 'TARS', descricao: 'Painel, foco, canais e revisão', entrada: '#/' },
  { id: 'morph', nome: 'MORPH Studio', descricao: 'Produção audiovisual', entrada: '#/morph' },
];

export function appDaRota(rota: Rota): AppId {
  return rota === 'morph' ? 'morph' : 'tars';
}
