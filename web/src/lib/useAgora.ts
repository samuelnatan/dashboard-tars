import { useEffect, useState } from 'react';

/**
 * Devolve `Date.now()` atualizado a cada `intervalo` ms. Usa um Worker quando
 * possível (menos throttling com a aba escondida) e recalcula na hora em que a
 * aba volta a ficar visível.
 */
export function useAgora(intervalo = 1000, ativo = true): number {
  const [agora, setAgora] = useState(() => Date.now());

  useEffect(() => {
    if (!ativo) return;
    const tick = () => setAgora(Date.now());
    let worker: Worker | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    try {
      if (typeof Worker !== 'undefined') {
        worker = new Worker(new URL('./relogio.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = tick;
        worker.postMessage({ intervalo });
      }
    } catch {
      worker = null;
    }
    if (!worker) timer = setInterval(tick, intervalo);
    const aoVoltar = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', aoVoltar);
    tick();
    return () => {
      worker?.terminate();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [intervalo, ativo]);

  return agora;
}
