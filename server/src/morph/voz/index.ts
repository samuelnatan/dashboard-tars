import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { Morph } from '../index.js';
import { AutorizacoesGasto, VozDosCanais } from './canal.js';
import { FishAudio, GoogleTts, ProvedorFalso, type ProvedorVoz } from './provedores.js';
import type { ServicosVoz } from './rotas.js';

/**
 * Voz do Motor MORPH no Dashboard. Chaves: FISH_AUDIO_API_KEY e GOOGLE_TTS_API_KEY (só presença é exposta, nunca o valor).
 * MORPH_VOZ=fake troca os provedores por um falso gratuito (testes). MORPH_LOCUCOES = pasta de entrada das locuções importadas.
 */
export function criarVoz(db: DatabaseSync, morph: Pick<Morph, 'porta'>, env: NodeJS.ProcessEnv = process.env, raizBrain: string | null = env.BRAIN_ROOT ?? null, fishKey?: () => string | undefined, fishModel?: () => string | undefined): ServicosVoz {
  const provedores = new Map<string, ProvedorVoz>();
  if (env.MORPH_VOZ === 'fake') {
    for (const id of ['fish', 'google'] as const) provedores.set(id, Object.assign(new ProvedorFalso(), { id }) as unknown as ProvedorVoz);
  } else {
    provedores.set('fish', new FishAudio({ chave: fishKey ?? (() => env.FISH_AUDIO_API_KEY), modelo: fishModel }));
    provedores.set('google', new GoogleTts({ chave: () => env.GOOGLE_TTS_API_KEY }));
  }
  return {
    provedores, canais: new VozDosCanais(db, raizBrain), gasto: new AutorizacoesGasto(db), morph,
    pastaEntradaLocucao: env.MORPH_LOCUCOES ? join(env.MORPH_LOCUCOES) : null,
  };
}
