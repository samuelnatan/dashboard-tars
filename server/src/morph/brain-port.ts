import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { dirname } from 'node:path';
import { normalizarRelativo, resolverSeguro } from './arquivos-seguranca.js';

/**
 * Brain port (contrato com o TARS-BRAIN): leitura e escrita de JSON confinadas à raiz. O TARS-BRAIN é a fonte de verdade;
 * toda escrita é atômica (arquivo temporário + rename) e recusa links que saiam da raiz.
 */
export interface PortaBrain {
  lerJson(rel: string): Promise<unknown | null>;
  /** `criar: true` falha se o arquivo já existe (nunca sobrescreve por engano). */
  escreverJson(rel: string, valor: unknown, opcoes?: { criar?: boolean }): Promise<void>;
  listarPastas(rel: string): Promise<string[]>;
}

export class BrainIndisponivel extends Error {}
export class BrainConflito extends Error {}

export class BrainArquivos implements PortaBrain {
  constructor(private readonly raiz: () => string) {}

  private base(): string {
    const raiz = this.raiz();
    if (!raiz) throw new BrainIndisponivel('TARS-BRAIN sem caminho configurado.');
    return raiz;
  }

  async lerJson(rel: string): Promise<unknown | null> {
    let alvo: string;
    try { alvo = await resolverSeguro(this.base(), rel); } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
    return JSON.parse((await readFile(alvo, 'utf8')).replace(/^\uFEFF/, ''));
  }

  async escreverJson(rel: string, valor: unknown, opcoes: { criar?: boolean } = {}): Promise<void> {
    const limpo = normalizarRelativo(rel);
    const alvo = await resolverSeguro(this.base(), limpo, { existir: false });
    await mkdir(dirname(alvo), { recursive: true });
    const texto = JSON.stringify(valor, null, 2) + '\n';
    if (opcoes.criar) {
      try { await writeFile(alvo, texto, { flag: 'wx' }); } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new BrainConflito('O arquivo já existe.');
        throw e;
      }
      return;
    }
    const temporario = `${alvo}.${randomBytes(6).toString('hex')}.tmp`;
    await writeFile(temporario, texto, { flag: 'wx' });
    await rename(temporario, alvo);
  }

  /** Texto simples (por exemplo, o índice MORPH.md). Mesma confinação e escrita atômica do JSON; fora de `PortaBrain` para não quebrar outras implementações. */
  async escreverTexto(rel: string, texto: string): Promise<void> {
    const alvo = await resolverSeguro(this.base(), normalizarRelativo(rel), { existir: false });
    await mkdir(dirname(alvo), { recursive: true });
    const temporario = `${alvo}.${randomBytes(6).toString('hex')}.tmp`;
    await writeFile(temporario, texto.endsWith('\n') ? texto : texto + '\n', { flag: 'wx' });
    await rename(temporario, alvo);
  }

  async listarPastas(rel: string): Promise<string[]> {
    let alvo: string;
    try { alvo = await resolverSeguro(this.base(), rel); } catch { return []; }
    const saida: string[] = [];
    for (const nome of (await readdir(alvo)).sort()) {
      try { if ((await stat(`${alvo}/${nome}`)).isDirectory()) saida.push(nome); } catch { /* entrada quebrada */ }
    }
    return saida;
  }

  /** Nomes dos arquivos `.json` de uma pasta (sem recursão). Fora de `PortaBrain`: quem usa verifica se a implementação oferece. */
  async listarArquivos(rel: string): Promise<string[]> {
    let alvo: string;
    try { alvo = await resolverSeguro(this.base(), rel); } catch { return []; }
    const saida: string[] = [];
    for (const nome of (await readdir(alvo)).sort()) {
      if (!nome.endsWith('.json')) continue;
      try { if ((await stat(`${alvo}/${nome}`)).isFile()) saida.push(nome); } catch { /* entrada quebrada */ }
    }
    return saida;
  }
}
