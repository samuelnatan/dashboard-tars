import { createHash } from 'node:crypto';
import type { RelatorioArquivo } from '../../../shared/morph.js';
import { ALTURA_VERTICAL, DURACAO_MAX_VERTICAL_S, LARGURA_VERTICAL, ehVertical } from './vertical.js';

// Parte pura (sem SQLite): o executor no SamPC usa a mesma política antes de pedir o arquivo.
const CODECS_VIDEO = new Set(['h264', 'hevc', 'av1', 'vp9', 'prores']);
const CODECS_AUDIO = new Set(['aac', 'opus', 'mp3', 'vorbis', 'flac', 'ac3', 'pcm_s16le', 'pcm_s24le']);
const NOME_ARQUIVO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,150}\.(mp4|mkv|mov|webm)$/;
const NOME_IMAGEM = /^[A-Za-z0-9][A-Za-z0-9._-]{0,150}\.(png|jpg)$/;
const CODECS_IMAGEM = new Set(['png', 'mjpeg']);
const SILENCIO_DB = -70;

/** JSON com chaves em ordem estável: o mesmo conteúdo gera sempre o mesmo hash. */
export function canonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(canonico).join(',')}]`;
  if (valor && typeof valor === 'object') {
    const o = valor as Record<string, unknown>;
    return `{${Object.keys(o).sort().filter(k => o[k] !== undefined).map(k => `${JSON.stringify(k)}:${canonico(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(valor) ?? 'null';
}

/** Chave de idempotência: hash das entradas e da etapa. */
export function chaveJob(etapa: string, entradas: Record<string, unknown>): string {
  return createHash('sha256').update(canonico({ etapa, entradas })).digest('hex');
}

/**
 * Política de validação do arquivo: duração, streams, codecs e áudio presente.
 * O executor mede com FFprobe; a fila confere o relatório antes de deixar o arquivo disponível.
 */
export function problemasDoRelatorio(r: RelatorioArquivo, entradas: Record<string, unknown> = {}): string[] {
  const p: string[] = [];
  // Amostra estática (OCE-64): uma imagem do estilo. Não tem duração nem áudio; exige uma imagem legível com dimensões.
  if (entradas.tipo === 'estatica') {
    if (typeof r.nome !== 'string' || !NOME_IMAGEM.test(r.nome)) p.push('nome de imagem inválido');
    if (typeof r.caminho !== 'string' || !r.caminho || r.caminho.length > 500) p.push('caminho ausente');
    if (!Number.isSafeInteger(r.bytes) || r.bytes <= 0) p.push('arquivo vazio');
    if (typeof r.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(r.sha256)) p.push('sha256 inválido');
    const img = (Array.isArray(r.streams) ? r.streams : []).find(s => s?.tipo === 'video');
    if (!img || !CODECS_IMAGEM.has(String(img.codec)) || !((img.largura ?? 0) > 0 && (img.altura ?? 0) > 0)) p.push('imagem sem codec ou dimensões válidos');
    return p;
  }
  if (typeof r.nome !== 'string' || !NOME_ARQUIVO.test(r.nome)) p.push('nome de arquivo inválido');
  if (typeof r.caminho !== 'string' || !r.caminho || r.caminho.length > 500) p.push('caminho ausente');
  if (!Number.isSafeInteger(r.bytes) || r.bytes <= 0) p.push('arquivo vazio');
  if (typeof r.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(r.sha256)) p.push('sha256 inválido');
  const minimo = typeof entradas.duracao_min_s === 'number' ? entradas.duracao_min_s : 1;
  if (!Number.isFinite(r.duracao_s) || r.duracao_s < minimo) p.push(`duração ${r.duracao_s} s abaixo do mínimo de ${minimo} s`);
  const esperado = entradas.duracao_esperada_s;
  if (typeof esperado === 'number' && Number.isFinite(r.duracao_s) && Math.abs(r.duracao_s - esperado) > Math.max(1, esperado * 0.05)) {
    p.push(`duração ${r.duracao_s} s fora do esperado (${esperado} s)`);
  }
  const streams = Array.isArray(r.streams) ? r.streams : [];
  const videos = streams.filter(s => s?.tipo === 'video');
  const editor = entradas.editor as { profile?: unknown } | undefined;
  if (editor?.profile === '480p' && !videos.some(s => s.largura === 854 && s.altura === 480)) p.push('prévia editor fora de 854x480');
  if (ehVertical(entradas)) {
    // Perfil 9:16: resolução exata e duração curta; é o que impede um 16:9 de passar por vertical.
    if (!videos.some(s => s.largura === LARGURA_VERTICAL && s.altura === ALTURA_VERTICAL)) p.push(`resolução fora do perfil 9:16 (${LARGURA_VERTICAL}x${ALTURA_VERTICAL})`);
    if (Number.isFinite(r.duracao_s) && r.duracao_s > DURACAO_MAX_VERTICAL_S + 1) p.push(`duração ${r.duracao_s} s acima do máximo do perfil 9:16`);
  }
  const audios = streams.filter(s => s?.tipo === 'audio');
  if (!videos.length) p.push('sem stream de vídeo');
  else if (!videos.some(s => CODECS_VIDEO.has(String(s.codec)) && (s.largura ?? 0) > 0 && (s.altura ?? 0) > 0)) p.push('codec ou dimensões de vídeo não aceitos');
  if (!audios.length) { if (entradas.sem_audio !== true) p.push('sem stream de áudio'); } // amostra animada de motion é muda por natureza
  else {
    if (!audios.some(s => CODECS_AUDIO.has(String(s.codec)))) p.push('codec de áudio não aceito');
    const dur = audios[0]?.duracao_s;
    if (typeof dur === 'number' && Number.isFinite(r.duracao_s) && dur < r.duracao_s * 0.5) p.push('áudio muito mais curto que o vídeo');
    if (typeof r.volume_medio_db !== 'number' || !Number.isFinite(r.volume_medio_db) || r.volume_medio_db <= SILENCIO_DB) p.push('áudio ausente ou mudo');
  }
  return p;
}

