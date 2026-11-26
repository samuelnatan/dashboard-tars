import { useSyncExternalStore } from 'react';

/** Rotas da v0.1.0. Hash para funcionar servido como estático pelo servidor. */
export type Rota = 'home' | 'foco' | 'canais' | 'lowticket';

export const caminhos: Record<Rota, string> = {
  home: '#/',
  foco: '#/foco',
  canais: '#/canais',
  lowticket: '#/lowticket',
};

function lerRota(): Rota {
  const hash = window.location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return hash === 'foco' || hash === 'canais' || hash === 'lowticket' ? hash : 'home';
}

function assinar(f: () => void) {
  window.addEventListener('hashchange', f);
  return () => window.removeEventListener('hashchange', f);
}

export function useRota(): Rota {
  return useSyncExternalStore(assinar, lerRota, () => 'home');
}

function lerDetalhe(): string {
  return /^#\/(?:canais|lowticket)\/([^/?]+)/.exec(window.location.hash)?.[1] ?? '';
}

export function useDetalhe(): string {
  return useSyncExternalStore(assinar, lerDetalhe, () => '');
}

export function irPara(rota: Rota) {
  window.location.hash = caminhos[rota];
}
