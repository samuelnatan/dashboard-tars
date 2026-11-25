import { useSyncExternalStore } from 'react';
import { PAUSA_CURTA_S } from './tempo';

/**
 * A pausa curta do pomodoro (5 min) é só do navegador: não é foco e o contrato
 * não a registra. Fica no localStorage para sobreviver à recarga.
 */
export interface IntervaloCurto {
  fim: number;
  tarefaId: string;
}

const CHAVE = 'tars.intervalo';
const ouvintes = new Set<() => void>();
let cache: { bruto: string | null; valor: IntervaloCurto | null } = { bruto: null, valor: null };

function lerBruto(): string | null {
  try {
    return localStorage.getItem(CHAVE);
  } catch {
    return null;
  }
}

function interpretar(bruto: string | null): IntervaloCurto | null {
  if (!bruto) return null;
  try {
    return JSON.parse(bruto) as IntervaloCurto;
  } catch {
    return null;
  }
}

function ler(): IntervaloCurto | null {
  const bruto = lerBruto();
  if (bruto !== cache.bruto) cache = { bruto, valor: interpretar(bruto) };
  return cache.valor;
}

function gravar(valor: IntervaloCurto | null) {
  try {
    if (valor) localStorage.setItem(CHAVE, JSON.stringify(valor));
    else localStorage.removeItem(CHAVE);
  } catch {
    /* sem storage */
  }
  ouvintes.forEach((f) => f());
}

function assinar(f: () => void) {
  ouvintes.add(f);
  const aoMudar = (e: StorageEvent) => e.key === CHAVE && f();
  window.addEventListener('storage', aoMudar);
  return () => {
    ouvintes.delete(f);
    window.removeEventListener('storage', aoMudar);
  };
}

export function useIntervalo() {
  const intervalo = useSyncExternalStore(assinar, ler, () => null);
  return {
    intervalo,
    iniciarIntervalo: (tarefaId: string, segundos = PAUSA_CURTA_S) => gravar({ fim: Date.now() + segundos * 1000, tarefaId }),
    encerrarIntervalo: () => gravar(null),
  };
}
