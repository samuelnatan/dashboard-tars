import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AutorizacaoGasto, ProvedorVoz } from './provedores.js';

export interface BlocoVoz { indice: number; texto: string; sha: string; versao: number; arquivo: string | null; voz: string; provedor: string }
export interface ManifestoVoz { projeto: string; voz: string; provedor: string; blocos: BlocoVoz[] }

const sha = (texto: string, voz: string) => createHash('sha256').update(`${voz}\u0000${texto}`).digest('hex').slice(0, 16);

/** Divide o roteiro em blocos de parágrafos inteiros (até `max` caracteres; um parágrafo maior que isso é cortado em frases). */
export function dividirEmBlocos(texto: string, max = 1200): string[] {
  const saida: string[] = [];
  let atual = '';
  const empurrar = (parte: string) => { if (atual && atual.length + parte.length + 2 > max) { saida.push(atual); atual = ''; } atual = atual ? `${atual}\n\n${parte}` : parte; };
  for (const par of texto.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)) {
    if (par.length <= max) { empurrar(par); continue; }
    for (const frase of par.match(/[^.!?…]+[.!?…]*\s*/g) ?? [par]) empurrar(frase.trim());
  }
  if (atual) saida.push(atual);
  return saida;
}

/** Narração por bloco: refazer um bloco não toca nos outros, e cada geração fica numa versão própria no disco. */
export class NarracaoPorBlocos {
  constructor(private readonly pasta: string, private readonly provedor: ProvedorVoz) {}
  private manifesto(projeto: string) { return join(this.pasta, projeto, 'blocos.json'); }

  async ler(projeto: string): Promise<ManifestoVoz | null> {
    try { return JSON.parse(await readFile(this.manifesto(projeto), 'utf8')) as ManifestoVoz; } catch { return null; }
  }

  private async gerarUm(projeto: string, voz: string, b: BlocoVoz, autorizacao: AutorizacaoGasto | null): Promise<void> {
    const amostra = await this.provedor.sintetizar(voz, b.texto, autorizacao);
    const nome = `bloco-${String(b.indice + 1).padStart(3, '0')}-v${b.versao + 1}.${amostra.formato}`;
    await mkdir(join(this.pasta, projeto), { recursive: true });
    await writeFile(join(this.pasta, projeto, nome), amostra.bytes);
    b.versao += 1; b.arquivo = nome; b.sha = sha(b.texto, voz); b.voz = voz; b.provedor = amostra.provedor;
  }

  /** Gera só o que falta ou mudou (texto ou voz diferentes). Uma falha no meio deixa os blocos prontos gravados. */
  async gerar(projeto: string, texto: string, voz: string, autorizacao: AutorizacaoGasto | null): Promise<ManifestoVoz> {
    const antes = await this.ler(projeto);
    const manifesto: ManifestoVoz = { projeto, voz, provedor: this.provedor.id, blocos: [] };
    const blocos = dividirEmBlocos(texto);
    for (const [indice, t] of blocos.entries()) {
      const velho = antes?.blocos[indice];
      const b: BlocoVoz = velho && velho.texto === t && velho.voz === voz && velho.arquivo ? velho : { indice, texto: t, sha: '', versao: velho?.versao ?? 0, arquivo: null, voz, provedor: this.provedor.id };
      manifesto.blocos.push(b);
      if (!b.arquivo) {
        try { await this.gerarUm(projeto, voz, b, autorizacao); }
        finally { await mkdir(join(this.pasta, projeto), { recursive: true }); await writeFile(this.manifesto(projeto), JSON.stringify(manifesto, null, 1)); }
      }
    }
    await mkdir(join(this.pasta, projeto), { recursive: true });
    await writeFile(this.manifesto(projeto), JSON.stringify(manifesto, null, 1));
    return manifesto;
  }

  /** Refaz apenas o bloco `indice`, com a mesma voz. Os outros blocos continuam exatamente como estavam. */
  async regenerar(projeto: string, indice: number, autorizacao: AutorizacaoGasto | null): Promise<ManifestoVoz> {
    const m = await this.ler(projeto);
    const b = m?.blocos[indice];
    if (!m || !b) throw new Error('Bloco inexistente.');
    await this.gerarUm(projeto, m.voz, b, autorizacao);
    await writeFile(this.manifesto(projeto), JSON.stringify(m, null, 1));
    return m;
  }
}
