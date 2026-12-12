import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';

export class CaminhoInseguro extends Error {}

/** Valida um caminho relativo vindo de manifesto ou requisição: sem traversal, absoluto, unidade, NUL ou barra invertida. */
export function normalizarRelativo(valor: unknown): string {
  if (typeof valor !== 'string' || !valor || valor.includes('\0') || valor.includes('\\')) throw new CaminhoInseguro('Caminho inválido.');
  if (isAbsolute(valor) || /^[A-Za-z]:/.test(valor) || valor.startsWith('/')) throw new CaminhoInseguro('Caminho absoluto recusado.');
  const partes = valor.split('/').filter(parte => parte !== '' && parte !== '.');
  if (!partes.length || partes.includes('..')) throw new CaminhoInseguro('Caminho fora da raiz recusado.');
  return partes.join('/');
}

/**
 * Resolve `rel` dentro de `raiz` e confere que nem o caminho nem nenhum componente (links simbólicos, junctions)
 * sai da raiz real. Devolve o caminho absoluto real. Um destino inexistente é aceito só com `existir: false`.
 */
export async function resolverSeguro(raiz: string, rel: unknown, opcoes: { existir?: boolean } = {}): Promise<string> {
  const limpo = normalizarRelativo(rel);
  const raizReal = await realpath(raiz);
  const alvo = resolve(raizReal, ...limpo.split('/'));
  dentro(raizReal, alvo);
  let real: string;
  try { real = await realpath(alvo); } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === 'ENOENT' && opcoes.existir === false) {
      // O pai existente também precisa estar dentro da raiz.
      let pai = alvo;
      for (;;) {
        const acima = resolve(pai, '..');
        if (acima === pai) throw new CaminhoInseguro('Caminho fora da raiz recusado.');
        pai = acima;
        try { dentro(raizReal, await realpath(pai)); return alvo; } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
        }
      }
    }
    throw erro;
  }
  dentro(raizReal, real);
  return real;
}

function dentro(raiz: string, alvo: string): void {
  const rel = relative(raiz, alvo);
  if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) throw new CaminhoInseguro('Caminho fora da raiz recusado.');
}

export async function ehLink(caminho: string): Promise<boolean> {
  return (await lstat(caminho)).isSymbolicLink();
}

export function sha256Arquivo(caminho: string): Promise<string> {
  return new Promise((ok, falha) => {
    const hash = createHash('sha256');
    createReadStream(caminho).on('data', pedaco => hash.update(pedaco)).on('error', falha).on('end', () => ok(hash.digest('hex')));
  });
}
