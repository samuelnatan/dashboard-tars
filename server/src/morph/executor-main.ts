import { join } from 'node:path';
import { MotorHttp } from './motor-http.js';
import { ClienteFila, ExecutorRender, extrairQuadroComFfmpeg, medirComFfmpeg } from './executor.js';
import { SupervisorMotor } from './supervisor.js';
import { conferirFontesDoEstilo, garantirCatalogoMotor } from './catalogo-motor.js';

/**
 * Ponto de entrada do executor (roda no executor remoto, lançado por SSH pelo coordenador).
 * A configuração, com o token, chega por uma linha JSON na entrada padrão. Sai sozinho quando a fila fica ociosa.
 */
interface Config {
  url: string; host: string; token: string; nome: string; saida: string; ocioso_s?: number; poll_ms?: number;
  motor: { python: string; cwd: string; dados: string; script: string };
  ffprobe?: string; ffmpeg?: string; encoder_vertical?: string;
}

async function lerConfig(): Promise<Config> {
  let texto = '';
  for await (const pedaco of process.stdin) texto += pedaco;
  const c = JSON.parse(texto.split(/\r?\n/)[0] ?? '') as Config;
  if (!c.url || !c.host || !/^[0-9a-f]{48}$/.test(c.token) || !c.motor?.dados || !c.saida) throw new Error('Configuração do executor incompleta.');
  return c;
}

const c = await lerConfig();
const supervisor = new SupervisorMotor({
  comando: [c.motor.python, '-X', 'utf8', '-I', c.motor.script], cwd: c.motor.cwd, dados: c.motor.dados,
  arquivoToken: join(c.motor.dados, 'dashboard-token'), prontoMs: 120_000,
});
const porta = new MotorHttp({ porta: () => supervisor.porta, token: () => supervisor.token, saude: () => supervisor.saude() }, null);
const executor = new ExecutorRender({
  cliente: new ClienteFila(c.url, c.host, c.token), nome: c.nome,
  motor: async () => {
    if (supervisor.saude().estado !== 'ligado') {
      await supervisor.iniciar();
      if (supervisor.saude().estado !== 'ligado') throw new Error(`O Motor MORPH não subiu: ${supervisor.saude().aviso ?? supervisor.saude().estado}`);
    }
    return porta;
  },
  pararMotor: () => supervisor.parar(),
  dados: c.motor.dados, saida: c.saida,
  medir: arquivo => medirComFfmpeg(arquivo, c.ffprobe, c.ffmpeg),
  extrairQuadro: (video, destino, seg) => extrairQuadroComFfmpeg(video, destino, seg, c.ffmpeg),
  garantirCatalogo: estilo => [...garantirCatalogoMotor(c.motor.cwd, c.motor.dados, [estilo]).problemas, ...conferirFontesDoEstilo(c.motor.dados, [estilo])],
  ffmpeg: c.ffmpeg, encoderVertical: c.encoder_vertical,
  ociosoMs: (c.ocioso_s ?? 30) * 1000, pollMs: c.poll_ms,
  log: texto => console.log(new Date().toISOString().slice(11, 19), texto),
});
for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(sinal, () => executor.parar());
console.log(`EXECUTOR-READY ${c.nome}`);
try {
  const feitos = await executor.rodar();
  console.log(`Executor ${c.nome} encerrado: ${feitos} job(s) processado(s).`);
  process.exit(0);
} catch (erro) {
  console.error(`Executor ${c.nome} caiu: ${(erro as Error).message}`);
  await supervisor.parar().catch(() => undefined);
  process.exit(1);
}
