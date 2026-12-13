import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { TestContext } from 'node:test';
import type { JobRender } from '../../shared/morph.js';

export const principal = resolve('dist', 'server', 'src', 'main.js');
export const executorFalso = resolve('server', 'test', 'fixtures', 'executor-falso.mjs');
export const esperar = async (condicao: () => boolean | Promise<boolean>, ms = 60_000, passo = 50) => {
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    if (await condicao()) return;
    await new Promise(r => setTimeout(r, passo));
  }
  assert.fail('Condição não atendida a tempo.');
};
export const dormir = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export function portaLivre(): Promise<number> {
  return new Promise((resolver, rejeitar) => {
    const s = createServer();
    s.once('error', rejeitar);
    s.listen(0, '127.0.0.1', () => { const e = s.address(); s.close(() => (e && typeof e !== 'string' ? resolver(e.port) : rejeitar(new Error('sem porta')))); });
  });
}

export interface Resposta<T = any> { status: number; corpo: T }

/** Dashboard real (main.js) como processo filho, com SQLite temporário: permite matar e subir de novo com a mesma pasta de dados. */
export class Backend {
  filho: ChildProcess | null = null;
  saida = '';
  constructor(readonly pasta: string, readonly porta: number, readonly env: Record<string, string>) {}

  /** Relógio injetado no Dashboard filho (`RENDER_RELOGIO_ARQUIVO`): só anda quando o teste manda. */
  private relogioArquivo: string | null = null;
  private relogioMs = 0;

  /** Com `relogio: true` o tempo do lease e do backoff é do teste, não do processador: nada depende de quão carregada está a máquina. */
  static async criar(t: TestContext, env: Record<string, string> = {}, opcoes: { relogio?: boolean } = {}): Promise<Backend> {
    const pasta = await mkdtemp(join(tmpdir(), 'painel-render-'));
    const b = new Backend(pasta, await portaLivre(), { ...env }); // cópia: o relógio de um teste não vaza para a configuração compartilhada
    if (opcoes.relogio) {
      b.relogioArquivo = join(pasta, 'relogio-teste');
      b.relogioMs = Date.now();
      writeFileSync(b.relogioArquivo, String(b.relogioMs));
      b.env.RENDER_RELOGIO_ARQUIVO = b.relogioArquivo;
    }
    t.after(async () => { await b.parar(); await rm(pasta, { recursive: true, force: true }).catch(() => undefined); });
    return b;
  }

  /** Avança o relógio injetado. A troca do arquivo é atômica para o filho nunca ler um valor pela metade. */
  avancar(ms: number): void {
    assert.ok(this.relogioArquivo, 'Backend criado sem relógio injetado');
    this.relogioMs += ms;
    const tmp = `${this.relogioArquivo}.tmp`;
    writeFileSync(tmp, String(this.relogioMs));
    try { renameSync(tmp, this.relogioArquivo); }
    catch (e) {
      if (process.platform !== 'win32' || !['EPERM', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
      // Windows readers may deny replacement; the injected clock keeps its previous value on partial reads.
      writeFileSync(this.relogioArquivo, String(this.relogioMs));
      rmSync(tmp, { force: true });
    }
  }

  async iniciar(): Promise<void> {
    this.saida = '';
    this.filho = spawn(process.execPath, [principal], {
      stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
      env: {
        ...process.env, PAINEL_DADOS: this.pasta, BRAIN_ROOT: this.pasta, PAINEL_PORTA: String(this.porta), PAINEL_PUBLIC_URL: '',
        PAINEL_REVIEW_TEST: '0', MORPH_MOTOR: 'desligado', RENDER_INTERVALO_MS: '100', ...this.env,
      },
    });
    this.filho.stdout?.on('data', d => { this.saida += d; });
    this.filho.stderr?.on('data', d => { this.saida += d; });
    await esperar(async () => (await this.get('/api/morph/saude').catch(() => null))?.status === 200, 120_000, 100);
  }

  /** Queda abrupta (sem fechar nada): é o que acontece com a energia do Samnote. */
  async matar(): Promise<void> {
    const f = this.filho;
    this.filho = null;
    if (!f || f.exitCode !== null) return;
    await new Promise<void>(r => { f.once('exit', () => r()); f.kill('SIGKILL'); });
  }
  async parar(): Promise<void> { await this.matar(); }

  get token(): Promise<string> { return import('node:fs/promises').then(fs => fs.readFile(join(this.pasta, 'render-token'), 'utf8')).then(s => s.trim()); }

  private chamar(metodo: string, caminho: string, corpo?: unknown, extra: Record<string, string> = {}): Promise<Resposta> {
    return new Promise((resolver, rejeitar) => {
      const dados = corpo === undefined ? undefined : JSON.stringify(corpo);
      const host = `127.0.0.1:${this.porta}`;
      const req = request({
        host: '127.0.0.1', port: this.porta, path: caminho, method: metodo,
        headers: { Host: host, ...(metodo === 'POST' ? { Origin: `http://${host}`, 'X-Painel': '1', 'Content-Type': 'application/json' } : {}), ...extra,
          ...(dados ? { 'Content-Length': String(Buffer.byteLength(dados)) } : {}) },
      }, res => {
        let t = '';
        res.setEncoding('utf8');
        res.on('data', p => { t += p; });
        res.on('end', () => { try { resolver({ status: res.statusCode ?? 0, corpo: t ? JSON.parse(t) : {} }); } catch { rejeitar(new Error(`Resposta não JSON: ${t.slice(0, 100)}`)); } });
      });
      req.on('error', rejeitar);
      req.end(dados);
    });
  }
  get(caminho: string) { return this.chamar('GET', caminho); }
  post(caminho: string, corpo: unknown = {}) { return this.chamar('POST', caminho, corpo); }
  /** Chamada de executor: com o token Bearer. */
  async exec(caminho: string, corpo: unknown = {}, token?: string) {
    return this.chamar('POST', `/api/morph/render/executor${caminho}`, corpo, { Authorization: `Bearer ${token ?? await this.token}` });
  }

  async enfileirar(entradas: Record<string, unknown>, etapa = 'render'): Promise<JobRender> {
    const r = await this.post('/api/morph/render/jobs', { etapa, entradas });
    assert.ok(r.status === 200 || r.status === 201, `enfileirar: ${r.status} ${JSON.stringify(r.corpo)}`);
    return r.corpo.job;
  }
  async job(id: string): Promise<JobRender> {
    const r = await this.get(`/api/morph/render/jobs/${id}`);
    assert.equal(r.status, 200);
    return r.corpo.job;
  }
}

export const relatorioValido = (id: string, extra: Record<string, unknown> = {}) => ({
  nome: `${id.slice(0, 8)}-saida.mp4`, caminho: `C:\\render\\saida\\${id}.mp4`, bytes: 5000, sha256: 'b'.repeat(64), duracao_s: 42.7,
  streams: [{ tipo: 'video', codec: 'h264', largura: 1920, altura: 1080, fps: 30 }, { tipo: 'audio', codec: 'aac', duracao_s: 42.6 }],
  volume_medio_db: -18.5, ...extra,
});

export async function escreverCenario(arquivo: string, cenario: Record<string, unknown>) { await writeFile(arquivo, JSON.stringify(cenario)); }
