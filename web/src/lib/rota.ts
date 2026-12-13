import { useSyncExternalStore } from 'react';

/** Rotas da v0.1.0. Hash para funcionar servido como estático pelo servidor. */
export type Rota = 'home' | 'foco' | 'canais' | 'lowticket' | 'revisao' | 'recentes' | 'video';

export const caminhos: Record<Rota, string> = {
  home: '#/',
  foco: '#/foco',
  canais: '#/canais',
  lowticket: '#/lowticket',
  revisao: '#/revisao',
  recentes: '#/recentes',
  video: '#/canais',
};

function lerRota(): Rota {
  const hash = window.location.hash.replace(/^#\/?/, '').split(/[/?]/);
  if (hash[0] === 'canais' && hash.includes('videos')) return 'video';
  return hash[0] === 'foco' || hash[0] === 'canais' || hash[0] === 'lowticket' || hash[0] === 'revisao' || hash[0] === 'recentes'
    ? hash[0] as Rota : 'home';
}

function assinar(f: () => void) {
  window.addEventListener('hashchange', f);
  return () => window.removeEventListener('hashchange', f);
}

export function useRota(): Rota {
  return useSyncExternalStore(assinar, lerRota, () => 'home');
}

function lerDetalhe(): string {
  const m = /^#\/(?:canais|lowticket)\/([^/?]+)(?:\/?$|\?)/.exec(window.location.hash);
  return m?.[1] ? decodeURIComponent(m[1]) : '';
}

export function useDetalhe(): string {
  return useSyncExternalStore(assinar, lerDetalhe, () => '');
}

export function irPara(rota: Rota) {
  window.location.hash = caminhos[rota];
}

export function rotaVideo(canalId: string, videoId: string) {
  return `#/canais/${encodeURIComponent(canalId)}/videos/${encodeURIComponent(videoId)}`;
}

export function rotaRevisao(id: string, artefato?: string) {
  return `#/revisao/${encodeURIComponent(id)}${artefato ? `/artefato/${encodeURIComponent(artefato)}` : ''}`;
}

export function rotaFilaMorph(canal: string, episodio: string) {
  return `#/revisao/morph/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}`;
}

export function rotaRevisaoMorph(canal: string, episodio: string, revisaoId: string, hash?: string) {
  return `#/revisao/morph/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}/${encodeURIComponent(revisaoId)}${hash ? `?hash=${encodeURIComponent(hash)}` : ''}`;
}

export function useParametrosRota() {
  const hash = useSyncExternalStore(assinar, () => window.location.hash, () => '#/');
  const [caminhoBruto, busca = ''] = hash.replace(/^#\/?/, '').split('?');
  const partes = (caminhoBruto ?? '').split('/').map(decodeURIComponent);
  if (partes[0] === 'revisao' && partes[1] === 'morph' && partes[2] && partes[3]) {
    const hashParam = new URLSearchParams(busca).get('hash') ?? undefined;
    if (partes[4]) {
      return { tela: 'revisao_morph' as const, canal: partes[2], episodio: partes[3], ref: partes[4], hash: hashParam };
    }
    return { tela: 'fila_morph' as const, canal: partes[2], episodio: partes[3] };
  }
  if (partes[0] === 'revisao' && partes[1]) return {
    tela: 'revisao' as const, id: partes[1], artefato: partes[2] === 'artefato' ? partes[3] : undefined,
  };
  if (partes[0] === 'canais' && partes[2] === 'videos' && partes[3]) {
    return { tela: 'video' as const, canalId: partes[1] ?? '', videoId: partes[3] };
  }
  return { tela: lerRota() };
}
