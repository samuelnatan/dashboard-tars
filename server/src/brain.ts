import type { Brain, LeituraBrain } from '../../shared/contrato.js';
import type { Cache } from './fontes.js';
import { lerCanais } from './canais.js';
import { lerLowTicket } from './lowticket.js';

async function consultar<T>(ler: () => Promise<T>, anterior: LeituraBrain<T> | undefined): Promise<LeituraBrain<T>> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const dados = await Promise.race([ler(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Tempo de leitura excedido.')), 5000);
    })]);
    return { dados, erro: false };
  } catch {
    return { dados: anterior?.dados ?? null, erro: true };
  } finally {
    clearTimeout(timer);
  }
}

export function monitorarBrain(cache: Cache<Brain | null>) {
  const raiz = process.env.BRAIN_ROOT || (process.platform === 'win32' ? 'T:\\TARS-BRAIN' : '');
  if (!raiz) {
    cache.sinalizar({ estado: 'desligado', aviso: 'TARS-BRAIN sem caminho configurado.' });
    return;
  }
  function leitura<T>(ler: (raiz: string) => Promise<T>) {
    let emVoo: Promise<T> | undefined;
    return () => emVoo ??= ler(raiz).finally(() => { emVoo = undefined; });
  }
  const lerCanal = leitura(lerCanais);
  const lerOfertas = leitura(lerLowTicket);
  cache.monitorar(30000, async () => {
    const [canais, lowticket] = await Promise.all([
      consultar(lerCanal, cache.valor?.canais),
      consultar(lerOfertas, cache.valor?.lowticket),
    ]);
    cache.atualizar({ canais, lowticket }, 'brain.mudou');
    if (canais.erro && lowticket.erro) throw new Error('Leitura indisponível.');
    if (canais.erro || lowticket.erro) return 'Uma das áreas do TARS-BRAIN está indisponível.';
  }, 'TARS-BRAIN indisponível. As áreas podem mostrar a última leitura disponível.');
}
