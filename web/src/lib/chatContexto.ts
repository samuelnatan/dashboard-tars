import { useSyncExternalStore } from 'react';
import type { ReferenciaChat } from '../../../shared/morph-chat';

/**
 * Referências que a tela atual OFERECE ao chat. Oferecer não é enviar: o chat só leva as que a pessoa marcar.
 * Cada tela publica as suas (com a chave da fonte) e remove ao sair.
 */
const fontes = new Map<string, ReferenciaChat[]>();
let instantaneo: ReferenciaChat[] = [];
const ouvintes = new Set<() => void>();

function recalcular() {
  const vistos = new Set<string>();
  instantaneo = [...fontes.values()].flat().filter(r => { const k = chaveReferencia(r); if (vistos.has(k)) return false; vistos.add(k); return true; });
  ouvintes.forEach(f => f());
}

export const chaveReferencia = (r: Pick<ReferenciaChat, 'tipo' | 'valor'>) => `${r.tipo}:${r.valor}`;

export function publicarReferencias(fonte: string, refs: ReferenciaChat[]): () => void {
  fontes.set(fonte, refs);
  recalcular();
  return () => { if (fontes.get(fonte) === refs) { fontes.delete(fonte); recalcular(); } };
}

export function useReferenciasDisponiveis(): ReferenciaChat[] {
  return useSyncExternalStore((f) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; }, () => instantaneo, () => instantaneo);
}
