import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import type { SaudeMotor } from '../../../shared/morph.js';

/** Cabeçalho que o Motor MORPH importado exige (credencial local por instalação). */
export const CABECALHO_CHAVE = 'X-Motor_MORPH-Chave';

export interface OpcoesSupervisor {
  /** Executável e argumentos que sobem o motor. O motor lê MOTOR_MORPH_PORTA e MOTOR_MORPH_DADOS. */
  comando: string[];
  cwd: string;
  /** Pasta de dados do motor (projetos, cache, credencial). Sobrevive aos reinícios. */
  dados: string;
  /** Onde fica o token do Dashboard para o motor. Criado uma vez e reaproveitado. */
  arquivoToken: string;
  env?: NodeJS.ProcessEnv;
  /** Reinícios automáticos permitidos dentro da janela. Passou disso, o estado vira "falhou". */
  maxReinicios?: number;
  janelaMs?: number;
  esperaReinicio?: (tentativa: number) => number;
  prontoMs?: number;
}

function portaLivre(): Promise<number> {
  return new Promise((resolve, reject) => {
    const servidor = createServer();
    servidor.once('error', reject);
    servidor.listen(0, '127.0.0.1', () => {
      const endereco = servidor.address();
      servidor.close(() => (endereco && typeof endereco !== 'string' ? resolve(endereco.port) : reject(new Error('Sem porta livre.'))));
    });
  });
}

/** Sobe o Motor MORPH em loopback com porta própria e token local, e o religa quando ele cai. */
export class SupervisorMotor {
  private filho: ChildProcess | null = null;
  private _token = '';
  private _porta: number | null = null;
  private estado: SaudeMotor['estado'] = 'desligado';
  private reinicios = 0;
  private desde: string | null = null;
  private aviso: string | undefined;
  private parando = false;
  private quedas: number[] = [];
  private temporizador: NodeJS.Timeout | null = null;
  private saidas: string[] = [];

  constructor(private readonly opcoes: OpcoesSupervisor) {}

  get porta(): number | null { return this._porta; }
  get token(): string { return this._token; }

  saude(): SaudeMotor {
    return {
      estado: this.estado, reinicios: this.reinicios, porta: this.estado === 'ligado' ? this._porta : null,
      pid: this.filho?.pid ?? null, desde: this.desde, ...(this.aviso ? { aviso: this.aviso } : {}),
    };
  }

  async iniciar(): Promise<void> {
    this.parando = false;
    await this.garantirToken();
    await this.subir();
  }

  async parar(): Promise<void> {
    this.parando = true;
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = null;
    const filho = this.filho;
    this.estado = 'desligado';
    this.filho = null;
    if (filho && filho.exitCode === null) {
      await new Promise<void>(resolve => {
        filho.once('exit', () => resolve());
        filho.kill();
      });
    }
  }

  /** O token nasce na primeira subida e vale para todas as seguintes. */
  private async garantirToken(): Promise<void> {
    if (this._token) return;
    try {
      this._token = (await readFile(this.opcoes.arquivoToken, 'utf8')).trim();
    } catch { /* primeira instalação */ }
    if (!/^[0-9a-f]{48}$/.test(this._token)) {
      this._token = randomBytes(24).toString('hex');
      await mkdir(dirname(this.opcoes.arquivoToken), { recursive: true });
      await writeFile(this.opcoes.arquivoToken, this._token + '\n', { mode: 0o600 });
    }
  }

  /** O motor lê a credencial de cache/credencial_local.json: o Dashboard grava a dele antes de subir. */
  private async gravarCredencial(): Promise<void> {
    const arquivo = join(this.opcoes.dados, 'cache', 'credencial_local.json');
    let extensao = '';
    try { extensao = JSON.parse(await readFile(arquivo, 'utf8')).extensao ?? ''; } catch { /* sem arquivo */ }
    if (!extensao) extensao = [0, 1, 2, 3].map(() => randomBytes(2).toString('hex')).join('-');
    await mkdir(dirname(arquivo), { recursive: true });
    await writeFile(arquivo, JSON.stringify({ pagina: this._token, extensao }), { mode: 0o600 });
  }

  /** Cada subida é independente: a anterior sai do laço de espera sozinha quando seu processo morre ou é trocado. */
  private subir(): Promise<void> { return this.subirAgora(); }

  private async subirAgora(): Promise<void> {
    this.estado = this.reinicios > 0 ? 'reiniciando' : 'iniciando';
    this.aviso = undefined;
    this._porta = await portaLivre();
    await this.gravarCredencial();
    const [exe, ...args] = this.opcoes.comando;
    if (!exe) throw new Error('Comando do Motor MORPH vazio.');
    const filho = spawn(exe, args, {
      cwd: this.opcoes.cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env, ...this.opcoes.env, MOTOR_MORPH_DADOS: this.opcoes.dados,
        MOTOR_MORPH_PORTA: String(this._porta), PYTHONIOENCODING: 'utf-8',
      },
    });
    this.filho = filho;
    this.saidas = [];
    const guardar = (pedaco: Buffer) => {
      this.saidas.push(...pedaco.toString('utf8').split(/\r?\n/).filter(Boolean));
      this.saidas = this.saidas.slice(-20);
    };
    filho.stdout?.on('data', guardar);
    filho.stderr?.on('data', guardar);
    filho.once('error', erro => { this.saidas.push(erro.message); });
    filho.once('exit', codigo => this.aoSair(filho, codigo));
    process.once('exit', () => { try { filho.kill(); } catch { /* já saiu */ } });
    const limite = Date.now() + (this.opcoes.prontoMs ?? 20_000);
    while (Date.now() < limite) {
      if (this.filho !== filho || filho.exitCode !== null) return; // caiu: aoSair decide o que fazer
      if (await this.responde()) {
        this.estado = 'ligado';
        this.desde = new Date().toISOString();
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    this.aviso = 'O Motor MORPH não respondeu a tempo.';
    filho.kill();
  }

  /** Remove token, caminhos absolutos e valores de variáveis de ambiente de um texto vindo do motor. */
  private redigir(texto: string): string {
    let saida = texto.split(this._token).join('[token]');
    for (const [chave, valor] of Object.entries({ ...process.env, ...this.opcoes.env })) {
      if (valor && valor.length >= 8 && /(TOKEN|KEY|CHAVE|SECRET|SENHA|PASS)/i.test(chave)) saida = saida.split(valor).join('[env]');
    }
    return saida
      .replace(/[A-Za-z]:[\\/][^\s'"]*/g, '[caminho]')
      .replace(/(?<![\w.:])\/(?:[\w.-]+\/)+[\w.-]*/g, '[caminho]')
      .replace(/\b[A-Z][A-Z0-9_]{3,}=\S+/g, '[env]')
      .slice(0, 300);
  }

  private async responde(): Promise<boolean> {
    try {
      const resposta = await fetch(`http://127.0.0.1:${this._porta}/api/versao`, {
        headers: { [CABECALHO_CHAVE]: this._token }, signal: AbortSignal.timeout(1500),
      });
      await resposta.arrayBuffer();
      return resposta.ok;
    } catch { return false; }
  }

  private aoSair(filho: ChildProcess, codigo: number | null): void {
    if (this.filho !== filho || this.parando) return;
    this.filho = null;
    const agora = Date.now();
    const janela = this.opcoes.janelaMs ?? 60_000;
    this.quedas = [...this.quedas.filter(t => agora - t < janela), agora];
    const ultima = this.saidas.at(-1);
    if (ultima) console.error(`[morph] saída do motor: ${this.redigir(ultima)}`); // detalhe só no log, já redigido
    if (this.quedas.length > (this.opcoes.maxReinicios ?? 3)) {
      this.estado = 'falhou';
      this.aviso = `O Motor MORPH caiu ${this.quedas.length} vezes em ${Math.round(janela / 1000)} s (código ${codigo ?? 'sinal'}). Detalhes no log do servidor.`;
      return;
    }
    this.estado = 'reiniciando';
    this.reinicios += 1;
    const espera = (this.opcoes.esperaReinicio ?? (n => Math.min(500 * 2 ** (n - 1), 5000)))(this.quedas.length);
    this.temporizador = setTimeout(() => { void this.subir().catch(erro => { this.estado = 'falhou'; console.error(`[morph] falha ao subir: ${this.redigir((erro as Error).message)}`); this.aviso = 'O Motor MORPH não conseguiu iniciar. Detalhes no log do servidor.'; }); }, espera);
    this.temporizador.unref();
  }
}
