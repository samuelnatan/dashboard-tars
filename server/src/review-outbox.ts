import { createHash, randomUUID } from 'node:crypto';
import { link, open, readFile, realpath, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { transacao } from './banco.js';

export type EstadoEnvio = 'gravando' | 'registrada' | 'enviada' | 'falha_envio';
export type RegistroOutbox = {
  id: string;
  revisao: string;
  arquivo: string;
  conteudo: string;
  estado: EstadoEnvio;
  registrada_em: string | null;
  enviada_em: string | null;
  tentativa: number;
  proxima: number;
  falha_em: string | null;
};

export const sha256 = (dados: string | Buffer) => createHash('sha256').update(dados).digest('hex');

async function publicarImutavel(caminho: string, conteudo: string) {
  if (await realpath(dirname(caminho)) !== dirname(caminho)) throw new Error('Pasta de decisão alterada.');
  const temporario = `${caminho}.${randomUUID()}.tmp`;
  const handle = await open(temporario, 'wx');
  try {
    try {
      await handle.writeFile(conteudo, 'utf8');
      await handle.sync();
    } finally { await handle.close(); }
    // O link publica os bytes completos atomicamente e falha se o destino existir.
    try { await link(temporario, caminho); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || await realpath(caminho) !== caminho ||
          !await readFile(caminho).then(bytes => bytes.equals(Buffer.from(conteudo)))) {
        throw error;
      }
    }
  } finally { await unlink(temporario).catch(() => undefined); }
}

export class ReviewOutbox {
  private executando?: Promise<void>;

  constructor(private readonly db: DatabaseSync, private readonly enviar: (linha: RegistroOutbox) => Promise<boolean>) {
    db.exec(`CREATE TABLE IF NOT EXISTS review_outbox (
      id TEXT PRIMARY KEY, revisao TEXT NOT NULL, requisicao TEXT NOT NULL UNIQUE, arquivo TEXT NOT NULL, conteudo TEXT NOT NULL,
      estado TEXT NOT NULL DEFAULT 'gravando', registrada_em TEXT, enviada_em TEXT, falha_em TEXT,
      tentativa INTEGER NOT NULL DEFAULT 0, proxima INTEGER NOT NULL DEFAULT 0
    )`);
  }

  porRequisicao(chave: string) {
    return this.db.prepare('SELECT * FROM review_outbox WHERE requisicao = ?').get(chave) as RegistroOutbox | undefined;
  }

  listar(revisao: string) {
    return this.db.prepare('SELECT * FROM review_outbox WHERE revisao = ? ORDER BY rowid DESC').all(revisao) as RegistroOutbox[];
  }

  reservar(requisicao: string, linha: Pick<RegistroOutbox, 'id' | 'revisao' | 'arquivo' | 'conteudo'>) {
    return transacao(this.db, () => {
      const anterior = this.porRequisicao(requisicao);
      if (anterior) return anterior;
      if (this.listar(linha.revisao).length) return null;
      this.db.prepare('INSERT INTO review_outbox(id,revisao,requisicao,arquivo,conteudo) VALUES (?,?,?,?,?)')
        .run(linha.id, linha.revisao, requisicao, linha.arquivo, linha.conteudo);
      return this.porRequisicao(requisicao)!;
    });
  }

  reenviar(revisao: string, id: string) {
    return this.db.prepare("UPDATE review_outbox SET proxima = 0 WHERE id = ? AND revisao = ? AND estado = 'falha_envio'")
      .run(id, revisao).changes > 0;
  }

  executar(agora = Date.now()) {
    this.executando ??= this.processar(agora).finally(() => { this.executando = undefined; });
    return this.executando;
  }

  private async processar(agora: number) {
    const pendentes = this.db.prepare("SELECT * FROM review_outbox WHERE estado <> 'enviada' AND proxima <= ? ORDER BY rowid")
      .all(agora) as RegistroOutbox[];
    for (const linha of pendentes) {
      const tentativa = linha.tentativa + 1;
      const proxima = agora + Math.min(300_000, 5_000 * 2 ** Math.min(tentativa - 1, 6));
      const em = new Date(agora).toISOString();
      const reserva = this.db.prepare("UPDATE review_outbox SET tentativa = ?, proxima = ? WHERE id = ? AND proxima <= ? AND estado <> 'enviada'")
        .run(tentativa, Math.max(proxima, agora + 30_000), linha.id, agora);
      if (!reserva.changes) continue;
      if (!linha.registrada_em) {
        try {
          await publicarImutavel(linha.arquivo, linha.conteudo);
          this.db.prepare("UPDATE review_outbox SET estado = 'registrada', registrada_em = ? WHERE id = ?").run(em, linha.id);
        } catch {
          this.db.prepare('UPDATE review_outbox SET proxima = ? WHERE id = ?').run(proxima, linha.id);
          continue;
        }
      }
      let enviada = false;
      try {
        if (await realpath(linha.arquivo) === linha.arquivo) {
          const bytes = await readFile(linha.arquivo);
          enviada = bytes.equals(Buffer.from(linha.conteudo)) && await this.enviar(linha);
        }
      } catch { /* O endpoint e suas exceções podem conter credenciais. */ }
      if (enviada) this.db.prepare("UPDATE review_outbox SET estado = 'enviada', enviada_em = ? WHERE id = ?").run(em, linha.id);
      else this.db.prepare("UPDATE review_outbox SET estado = 'falha_envio', falha_em = ?, proxima = ? WHERE id = ?").run(em, proxima, linha.id);
    }
  }
}
