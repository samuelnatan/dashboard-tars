import { readFile, stat } from 'node:fs/promises';
import type { DatabaseSync } from 'node:sqlite';
import { arquivosRoteiro, type QaRoteiro, type RoteiroAberto } from '../../../shared/morph-roteiro.js';
import { ArquivosErro, type Arquivos } from './arquivos.js';
import { CaminhoInseguro, normalizarRelativo, resolverSeguro, sha256Arquivo } from './arquivos-seguranca.js';
import type { DnaDosCanais } from './dna.js';
import { avaliarRoteiro, metasDoDna } from './roteiro-qa.js';
import type { RoteiroSkills } from './roteiro-skills.js';

export class RoteiroErro extends Error {
  constructor(readonly status: number, mensagem: string, readonly codigo?: string) { super(mensagem); }
}
const MAX_ROTEIRO = 1_000_000;

/** Seções do DNA cujas regras de texto o QA automático não consegue avaliar: ficam listadas para a revisão humana. */
const SECOES_DE_TEXTO = ['identidade_editorial', 'tom', 'estruturas_narrativas', 'ganchos', 'retencao'] as const;

/**
 * Roteiro do MORPH no TARS-BRAIN: roteiro narrado (só fala) e estrutura narrativa (documentação técnica audiovisual) em arquivos
 * separados dentro do episódio. Serve ao Document Reader e ao QA criativo. Nada aqui aprova portão.
 */
export class Roteiros {
  constructor(private readonly db: DatabaseSync, private readonly arquivos: Arquivos, private readonly dna: DnaDosCanais, readonly skills: RoteiroSkills) {
    db.exec(`CREATE TABLE IF NOT EXISTS morph_roteiro_qa (id INTEGER PRIMARY KEY AUTOINCREMENT, canal TEXT NOT NULL, episodio TEXT NOT NULL, sha256 TEXT NOT NULL, veredito TEXT NOT NULL, resultado TEXT NOT NULL, criado_em TEXT NOT NULL)`);
  }

  private async contexto(canal: string, episodio: string) {
    try {
      const ep = await this.arquivos.episodio(canal, episodio);
      return { ep, raiz: await this.arquivos.pastaDoCanal(canal) };
    } catch (e) {
      if (e instanceof ArquivosErro) throw new RoteiroErro(e.status, e.message);
      throw e;
    }
  }

  private async arquivo(raiz: string, pasta: string, rel: string): Promise<{ caminho: string; real: string; sha256: string; bytes: number; modificadoEm: string } | null> {
    const caminho = `${pasta}/${normalizarRelativo(rel)}`;
    try {
      const real = await resolverSeguro(raiz, caminho);
      const info = await stat(real);
      if (!info.isFile() || info.size > MAX_ROTEIRO) return null;
      return { caminho, real, sha256: await sha256Arquivo(real), bytes: info.size, modificadoEm: info.mtime.toISOString() };
    } catch (e) {
      if (e instanceof CaminhoInseguro) throw new RoteiroErro(400, 'Caminho inválido.');
      return null;
    }
  }

  async abrir(canal: string, episodio: string): Promise<RoteiroAberto> {
    const { ep, raiz } = await this.contexto(canal, episodio);
    const n = await this.arquivo(raiz, ep.pasta, arquivosRoteiro.narrado);
    const e = await this.arquivo(raiz, ep.pasta, arquivosRoteiro.estrutura);
    if (!n) throw new RoteiroErro(404, 'Este episódio ainda não tem o roteiro narrado.', 'SEM_ROTEIRO');
    const base = `/api/morph/roteiros/${encodeURIComponent(canal)}/${encodeURIComponent(episodio)}`;
    const tira = (a: { caminho: string; sha256: string; bytes: number; modificadoEm: string }) => ({ caminho: a.caminho, sha256: a.sha256, bytes: a.bytes, modificadoEm: a.modificadoEm });
    return { canal, episodio, titulo: ep.titulo, narrado: tira(n), estrutura: e ? tira(e) : null, api: { narrado: `${base}/narrado`, estrutura: e ? `${base}/estrutura` : null } };
  }

  /** Texto do arquivo, com o hash do conteúdo lido (o mesmo que o Document Reader usa nas chaves de posição e sessão). */
  async ler(canal: string, episodio: string, qual: 'narrado' | 'estrutura'): Promise<{ texto: string; sha256: string }> {
    const { ep, raiz } = await this.contexto(canal, episodio);
    const a = await this.arquivo(raiz, ep.pasta, arquivosRoteiro[qual]);
    if (!a) throw new RoteiroErro(404, qual === 'narrado' ? 'Este episódio ainda não tem o roteiro narrado.' : 'Este episódio não tem a estrutura narrativa.', 'SEM_ROTEIRO');
    const texto = await readFile(a.real, 'utf8');
    return { texto, sha256: a.sha256 };
  }

  /** QA criativo do roteiro narrado do episódio, contra o DNA vigente do canal. Guarda o resultado por hash do roteiro. */
  async qa(canal: string, episodio: string): Promise<QaRoteiro> {
    const { texto, sha256 } = await this.ler(canal, episodio, 'narrado');
    let dna: Awaited<ReturnType<DnaDosCanais['compilar']>> | null = null;
    let regras: string[] = [];
    try {
      dna = await this.dna.compilar(canal, 'roteiro');
      if (dna.dnaVersao < 1 && dna.origem === 'morph') dna = null;
    } catch { dna = null; }
    if (dna) {
      const atual = await this.dna.atual(canal);
      for (const s of SECOES_DE_TEXTO) for (const r of atual.secoes[s]?.regras ?? []) regras.push(`${s}: ${r}`);
    }
    const { ep } = await this.contexto(canal, episodio);
    const r = avaliarRoteiro({
      canal, episodio, caminho: `${ep.pasta}/${arquivosRoteiro.narrado}`, markdown: texto,
      ...(dna ? { metas: metasDoDna(dna.parametros), dna: { versao: dna.dnaVersao, hash: dna.dnaHash, origem: dna.origem }, regrasDoDna: regras } : {}),
    });
    if (r.sha256 !== sha256) { /* o arquivo mudou entre a leitura e o hash: o hash do texto avaliado vale */ }
    this.db.prepare('INSERT INTO morph_roteiro_qa (canal, episodio, sha256, veredito, resultado, criado_em) VALUES (?,?,?,?,?,?)').run(canal, episodio, r.sha256, r.veredito, JSON.stringify(r), r.avaliadoEm);
    return r;
  }

  /** Último QA registrado para o roteiro de agora (mesmo hash); `null` se o roteiro mudou desde então. */
  async ultimoQa(canal: string, episodio: string): Promise<QaRoteiro | null> {
    const { sha256 } = await this.ler(canal, episodio, 'narrado');
    const l = this.db.prepare('SELECT resultado FROM morph_roteiro_qa WHERE canal = ? AND episodio = ? ORDER BY id DESC LIMIT 1').get(canal, episodio) as { resultado: string } | undefined;
    const r = l ? JSON.parse(l.resultado) as QaRoteiro : null;
    return r && r.sha256 === sha256 ? r : null;
  }
}
