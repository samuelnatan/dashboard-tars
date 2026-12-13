import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { basename, extname, join, resolve, sep } from 'node:path';
import type { PortaMotor } from '../porta.js';

export class LocucaoInvalida extends Error {}

const EXTENSOES = new Set(['.wav', '.mp3', '.flac', '.ogg', '.m4a', '.aac']);
const LIMITE = 500 * 2 ** 20;

function pareceAudio(b: Buffer): boolean {
  const topo = b.subarray(0, 12).toString('latin1');
  return topo.startsWith('RIFF') || topo.startsWith('ID3') || topo.startsWith('fLaC') || topo.startsWith('OggS') || topo.slice(4, 8) === 'ftyp'
    || (b[0] === 0xff && ((b[1] ?? 0) & 0xe0) === 0xe0);
}

/**
 * Importa uma locução gravada (a voz real do canal) para um projeto. O arquivo vem de uma pasta de entrada controlada:
 * o nome não pode sair dela. Nenhuma chamada paga: o Motor MORPH só decodifica e normaliza.
 */
export async function importarLocucao(porta: PortaMotor, pastaEntrada: string, projeto: string, arquivo: string): Promise<{ arquivo: string; bytes: number; sha256: string }> {
  const raiz = resolve(pastaEntrada);
  const alvo = resolve(join(raiz, arquivo));
  if (basename(alvo) !== arquivo || !alvo.startsWith(raiz + sep)) throw new LocucaoInvalida('Use só o nome do arquivo na pasta de entrada.');
  if (!EXTENSOES.has(extname(alvo).toLowerCase())) throw new LocucaoInvalida('Formato não aceito (WAV, MP3, FLAC, OGG, M4A ou AAC).');
  const info = await stat(alvo).catch(() => null);
  if (!info?.isFile()) throw new LocucaoInvalida('Arquivo não encontrado na pasta de entrada.');
  if (info.size < 1000 || info.size > LIMITE) throw new LocucaoInvalida('Arquivo vazio ou maior que 500 MB.');
  const bytes = await readFile(alvo);
  if (!pareceAudio(bytes)) throw new LocucaoInvalida('O conteúdo não parece áudio.');
  await porta.importarLocucao(projeto, arquivo, bytes);
  return { arquivo, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}
