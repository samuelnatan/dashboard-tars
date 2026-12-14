import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, link, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { JobRender, ManifestoRecebido, RecebidoRender } from '../../../shared/morph.js';
import { ErroFila, type FilaRender } from './fila.js';

/** Traz um arquivo do executor para o Samnote. Nunca grava fora do destino que recebe. */
export interface Transferidor {
  trazer(origem: string, destino: string): Promise<void>;
}

export class TransferidorLocal implements Transferidor {
  async trazer(origem: string, destino: string): Promise<void> { await copyFile(origem, destino); }
}

/** `scp` pelo mesmo alias SSH do executor (chave já configurada, sem senha e sem login de IA no SamPC). */
export class TransferidorSsh implements Transferidor {
  constructor(private readonly alvo: string, private readonly timeoutMs = 30 * 60_000) {}
  trazer(origem: string, destino: string): Promise<void> {
    return new Promise((resolve, reject) => {
      // cwd na pasta do destino e nome relativo: "C:" não é lido como host pelo scp.
      const filho = spawn('scp', ['-s', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-o', 'ServerAliveInterval=15', `${this.alvo}:${origem.replaceAll('\\', '/')}`, join('.', destino.split(/[\\/]/).at(-1)!)],
        { cwd: dirname(destino), stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
      let erro = '';
      let expirou = false;
      let settled = false;
      let prazoForcado: NodeJS.Timeout | undefined;
      const prazo = setTimeout(() => { expirou = true; filho.kill(); prazoForcado = setTimeout(() => filho.kill('SIGKILL'), 2000); }, this.timeoutMs);
      const limpar = () => { clearTimeout(prazo); if (prazoForcado) clearTimeout(prazoForcado); settled = true; };
      filho.stderr.on('data', d => { erro = (erro + d).slice(-400); });
      filho.once('error', e => { if (!settled) { limpar(); reject(e); } });
      filho.once('close', codigo => {
        if (settled) return;
        limpar();
        if (expirou) reject(new Error(`scp excedeu o prazo de ${this.timeoutMs} ms e foi encerrado.`));
        else if (codigo === 0) resolve();
        else reject(new Error(`scp falhou (${codigo}): ${erro.trim().split(/\r?\n/).at(-1) ?? ''}`));
      });
    });
  }
}

async function sha256(arquivo: string): Promise<string> {
  const h = createHash('sha256');
  for await (const pedaco of createReadStream(arquivo)) h.update(pedaco as Buffer);
  return h.digest('hex');
}

/** Letras, números, `.`, `_`, `-`, `:` (unidade) e barras; sem espaço, aspas, `;`, `$`, `&`, crase, `*` etc. */
const CAMINHO_SIMPLES = /^[A-Za-z0-9._:\\/-]+$/;

interface Linha { job_id: string; nome: string; sha256: string; bytes: number; caminho: string; recebido: number }

export interface OpcoesRecebedor {
  /** Só aceita origem dentro desta pasta do executor (impede que um relatório forjado leia outro arquivo do SamPC). */
  prefixoOrigem?: string;
  intervaloMs?: number;
  esperaFalhaMs?: number;
}

/**
 * Leva o arquivo validado ao Samnote e o registra no manifesto. Conteúdo endereçado por hash,
 * `<recebidos>/<2>/<sha256>/<nome>`: se já existe, só confere o hash; nunca sobrescreve.
 */
export class Recebedor {
  private temporizador: NodeJS.Timeout | null = null;
  private ocupado = false;
  private ate = 0;
  ultimoErro: string | null = null;

  constructor(
    private readonly db: DatabaseSync, private readonly fila: FilaRender, private readonly transferidor: Transferidor,
    readonly pasta: string, private readonly opcoes: OpcoesRecebedor = {},
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS render_recebido (
      job_id TEXT PRIMARY KEY, nome TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL, caminho TEXT NOT NULL, recebido INTEGER NOT NULL)`);
  }

  private paraRecebido(l: Linha): RecebidoRender {
    return { job_id: l.job_id, nome: l.nome, sha256: l.sha256, bytes: l.bytes, caminho: l.caminho, recebido_em: new Date(l.recebido).toISOString() };
  }
  obter(jobId: string): RecebidoRender | null {
    const l = this.db.prepare('SELECT * FROM render_recebido WHERE job_id = ?').get(jobId) as Linha | undefined;
    return l ? this.paraRecebido(l) : null;
  }
  arquivoRecebido(jobId: string): string | null {
    const recebido = this.obter(jobId);
    if (!recebido) return null;
    const alvo = resolve(this.pasta, ...recebido.caminho.split('/'));
    const rel = relative(resolve(this.pasta), alvo);
    if (rel === '..' || rel.startsWith(`..${sep}`)) throw new ErroFila(500, 'destino_invalido', 'Registro de recebimento fora da pasta permitida.');
    return alvo;
  }
  listar(): RecebidoRender[] {
    return (this.db.prepare('SELECT * FROM render_recebido ORDER BY recebido DESC').all() as unknown as Linha[]).map(l => this.paraRecebido(l));
  }
  private pendentes(): JobRender[] {
    return this.fila.listar(500).filter(j => j.estado === 'concluido' && j.saida && !this.obter(j.id));
  }

  async receber(jobId: string): Promise<RecebidoRender> {
    const ja = this.obter(jobId);
    if (ja) return ja;
    const job = this.fila.obter(jobId);
    if (job.estado !== 'concluido' || !job.saida) throw new ErroFila(409, 'estado', 'Só job concluído e validado tem arquivo para receber.');
    const s = job.saida;
    const prefixo = this.opcoes.prefixoOrigem;
    if (prefixo) {
      const norm = (p: string) => p.replaceAll('\\', '/').toLowerCase();
      // O caminho remoto é derivado, não aceito: tem de ser exatamente <pasta de saída>/<nome validado>, só com caracteres
      // simples (nada que um shell remoto interprete, mesmo que o scp caia no protocolo legado).
      const esperado = `${norm(prefixo).replace(/\/+$/, '')}/${s.nome.toLowerCase()}`;
      if (!CAMINHO_SIMPLES.test(s.caminho) || /(^|[\\/])\.\.([\\/]|$)/.test(s.caminho) || norm(s.caminho) !== esperado) {
        throw new ErroFila(422, 'origem', 'O arquivo declarado não é <pasta de saída do executor>/<nome validado>.');
      }
    }
    const pastaFinal = join(this.pasta, s.sha256.slice(0, 2), s.sha256);
    const final = join(pastaFinal, s.nome);
    const rel = relative(this.pasta, final).replaceAll('\\', '/');
    await mkdir(join(this.pasta, '.parciais'), { recursive: true });
    const parcial = join(this.pasta, '.parciais', `${randomUUID()}.parcial`);
    try {
      const existente = await stat(final).catch(() => null);
      if (existente) {
        if ((await sha256(final)) !== s.sha256) throw new ErroFila(409, 'conflito', 'Já existe um arquivo diferente com este nome e hash; nada foi sobrescrito.');
      } else {
        await this.transferidor.trazer(s.caminho, parcial);
        const tamanho = (await stat(parcial)).size;
        if (tamanho !== s.bytes) throw new Error(`Tamanho recebido (${tamanho}) difere do validado (${s.bytes}).`);
        if ((await sha256(parcial)) !== s.sha256) throw new Error('O hash do arquivo recebido difere do validado; descartado.');
        await mkdir(pastaFinal, { recursive: true });
        await link(parcial, final); // falha com EEXIST se alguém criou no meio: nunca sobrescreve
      }
      const agora = Date.now();
      const manifesto: ManifestoRecebido = {
        contract: 'morph-render-recebido', schema_version: 1,
        asset: { asset_id: `render:${job.id}`, sha256: s.sha256, path: rel },
        job: { id: job.id, chave: job.chave, etapa: job.etapa, entradas: job.entradas },
        ...(job.etapa === 'editor' ? { editor: (() => {
          const e = job.entradas.editor as { revisionId: string; inputHash: string; operationId: string; operation: 'preview' | 'regenerate_scene'; sceneIds: string[]; profile: '480p' };
          return { revisionId: e.revisionId, inputHash: e.inputHash, operationId: e.operationId, operation: e.operation, sceneIds: e.sceneIds, profile: e.profile };
        })() } : {}),
        arquivo: { nome: s.nome, bytes: s.bytes, duracao_s: s.duracao_s, streams: s.streams, volume_medio_db: s.volume_medio_db },
        origem: { executor: s.executor, caminho: s.caminho, validado_em: s.validado_em },
        recebido_em: new Date(agora).toISOString(),
      };
      await writeFile(join(pastaFinal, 'manifesto.json'), JSON.stringify(manifesto, null, 2) + '\n', { flag: 'wx' }).catch(e => {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; // já registrado antes de uma queda: mantém o original
      });
      this.db.prepare('INSERT OR IGNORE INTO render_recebido (job_id, nome, sha256, bytes, caminho, recebido) VALUES (?, ?, ?, ?, ?, ?)')
        .run(job.id, s.nome, s.sha256, s.bytes, rel, agora);
      return this.obter(job.id)!;
    } finally {
      await rm(parcial, { force: true }).catch(() => undefined);
    }
  }

  iniciar(): void {
    if (this.temporizador) return;
    this.temporizador = setInterval(() => { void this.varrer(); }, this.opcoes.intervaloMs ?? 5000);
    this.temporizador.unref();
    void this.varrer();
  }
  parar(): void { if (this.temporizador) clearInterval(this.temporizador); this.temporizador = null; }

  /** Um job por vez; falha (SamPC fora) espera e tenta de novo, sem perder o job. */
  async varrer(): Promise<void> {
    if (this.ocupado || Date.now() < this.ate) return;
    this.ocupado = true;
    try {
      for (const job of this.pendentes()) {
        try { await this.receber(job.id); this.ultimoErro = null; } catch (erro) {
          this.ultimoErro = (erro as Error).message.slice(0, 300);
          this.ate = Date.now() + (this.opcoes.esperaFalhaMs ?? 30_000);
          return;
        }
      }
    } finally { this.ocupado = false; }
  }
}
