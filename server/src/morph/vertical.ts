/**
 * Perfil técnico 9:16 (OCE-70): vídeo vertical feito só com FFmpeg, fora do Motor MORPH importado.
 * O encoder padrão (`libx264`) exige build FFmpeg compilado com suporte GPL (`--enable-gpl --enable-libx264`).
 * Não usa o Motor MORPH importado, cujo 9:16 é recurso da versão paga e continua travado.
 * Parte pura (sem I/O): serve ao executor, à fila (validação das entradas) e aos testes.
 */
export const PERFIL_VERTICAL = 'vertical-9x16';
export const LARGURA_VERTICAL = 1080;
export const ALTURA_VERTICAL = 1920;
export const DURACAO_MAX_VERTICAL_S = 30;
const SEGMENTO_RELATIVO = /^(?!.*(^|[\\/])\.\.([\\/]|$))[A-Za-z0-9][A-Za-z0-9._\\/-]{0,200}$/;

/** Prazo padrão do FFmpeg 9:16 e teto de `entradas.timeout_s`: o teto é o padrão de 1 h do contrato do render (docs/morph/14 e 16). */
export const TIMEOUT_PADRAO_VERTICAL_S = 600;
export const TIMEOUT_MAX_S = 3600;

export interface EntradasVertical { fonte: string; inicio_s: number; duracao_s: number }

export const ehVertical = (entradas: Record<string, unknown> | undefined): boolean => entradas?.perfil === PERFIL_VERTICAL;

/** Problemas das entradas de um job vertical (lista vazia = válido). */
export function problemasEntradasVertical(e: Record<string, unknown>): string[] {
  const p: string[] = [];
  if (e.fonte !== undefined && (typeof e.fonte !== 'string' || !SEGMENTO_RELATIVO.test(e.fonte))) p.push('entradas.fonte precisa ser um caminho relativo ao projeto');
  if (e.inicio_s !== undefined && (typeof e.inicio_s !== 'number' || !Number.isFinite(e.inicio_s) || e.inicio_s < 0)) p.push('entradas.inicio_s inválido');
  if (typeof e.duracao_s !== 'number' || !Number.isFinite(e.duracao_s) || e.duracao_s <= 0 || e.duracao_s > DURACAO_MAX_VERTICAL_S) {
    p.push(`entradas.duracao_s é obrigatória e vai até ${DURACAO_MAX_VERTICAL_S} s`);
  }
  if (e.timeout_s !== undefined && (typeof e.timeout_s !== 'number' || !Number.isFinite(e.timeout_s) || e.timeout_s <= 0 || e.timeout_s > TIMEOUT_MAX_S)) {
    p.push(`entradas.timeout_s precisa ser um número positivo de até ${TIMEOUT_MAX_S} s`);
  }
  return p;
}

/** Prazo do FFmpeg 9:16 em ms (entradas já validadas; ausente = padrão). */
export const timeoutVerticalMs = (e: Record<string, unknown>): number =>
  (typeof e.timeout_s === 'number' ? e.timeout_s : TIMEOUT_PADRAO_VERTICAL_S) * 1000;

export function entradasVertical(e: Record<string, unknown>): EntradasVertical {
  return {
    fonte: typeof e.fonte === 'string' ? e.fonte : 'saida/video_final.mp4',
    inicio_s: typeof e.inicio_s === 'number' ? e.inicio_s : 0,
    duracao_s: e.duracao_s as number,
  };
}

/**
 * Enquadramento vertical sem cortar o conteúdo: o quadro original cabe inteiro na largura (1080) e o fundo é o
 * mesmo vídeo ampliado e desfocado. Áudio mantido (AAC, 48 kHz).
 */
export function filtroVertical(): string {
  return [
    `split=2[a][b]`,
    `[a]scale=${LARGURA_VERTICAL}:${ALTURA_VERTICAL}:force_original_aspect_ratio=increase,crop=${LARGURA_VERTICAL}:${ALTURA_VERTICAL},boxblur=30:3[fundo]`,
    `[b]scale=${LARGURA_VERTICAL}:-2[frente]`,
    `[fundo][frente]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p`,
  ].join(';');
}

export function argsFfmpegVertical(fonte: string, saida: string, e: EntradasVertical, encoder = 'libx264'): string[] {
  return [
    '-hide_banner', '-nostdin', '-y', '-ss', String(e.inicio_s), '-t', String(e.duracao_s), '-i', fonte,
    '-filter_complex', filtroVertical(),
    '-c:v', encoder, '-r', '30', '-movflags', '+faststart',
    '-c:a', 'aac', '-ar', '48000', '-b:a', '160k', '-ac', '2',
    saida,
  ];
}
