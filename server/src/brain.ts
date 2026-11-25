import { access } from 'node:fs/promises';
import type { Cache } from './fontes.js';

export function monitorarBrain(cache: Cache<null>) {
  const raiz = process.env.BRAIN_ROOT || (process.platform === 'win32' ? 'T:\\TARS-BRAIN' : '');
  if (!raiz) {
    cache.sinalizar({ estado: 'desligado', aviso: 'TARS-BRAIN sem caminho configurado.' });
    return;
  }
  let emVoo: Promise<void> | undefined;
  cache.monitorar(30000, async () => {
    emVoo ??= access(raiz).finally(() => { emVoo = undefined; });
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([emVoo, new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Tempo de leitura excedido.')), 5000);
      })]);
    } finally {
      clearTimeout(timer);
    }
  }, 'TARS-BRAIN offline.');
}
