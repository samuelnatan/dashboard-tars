import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { etapasMotor, type CapacidadesMotor, type SaudeMotor } from '../../../shared/morph.js';
import { MotorFalso } from './fake.js';
import { MotorHttp } from './motor-http.js';
import { MotorIndisponivel, type PortaMotor } from './porta.js';
import { SupervisorMotor } from './supervisor.js';

export interface Morph {
  modo: 'desligado' | 'fake' | 'real';
  porta: PortaMotor;
  supervisor: SupervisorMotor | null;
  iniciar(): Promise<void>;
  parar(): Promise<void>;
}

const raizRepo = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

class MotorDesligado implements PortaMotor {
  async saude(): Promise<SaudeMotor> { return { estado: 'desligado', reinicios: 0, porta: null, pid: null, desde: null, aviso: 'O Motor MORPH está desligado (MORPH_MOTOR).' }; }
  async capacidades(): Promise<CapacidadesMotor> { throw new MotorIndisponivel(); }
  async listarEstilos(): Promise<never> { throw new MotorIndisponivel(); }
  async criarProjeto(): Promise<never> { throw new MotorIndisponivel(); }
  async abrirProjeto(): Promise<never> { throw new MotorIndisponivel(); }
  async rodarEtapa(): Promise<never> { throw new MotorIndisponivel(); }
  async importarLocucao(): Promise<never> { throw new MotorIndisponivel(); }
  async estado(): Promise<never> { throw new MotorIndisponivel(); }
  async cancelar(): Promise<never> { throw new MotorIndisponivel(); }
  async lerLinha(): Promise<never> { throw new MotorIndisponivel(); }
  async capacidadesRegeneracaoLinha(): Promise<never> { throw new MotorIndisponivel(); }
  async operarLinha(): Promise<never> { throw new MotorIndisponivel(); }
  async historicoLinha(): Promise<never> { throw new MotorIndisponivel(); }
  async regenerarCenaLinha(): Promise<never> { throw new MotorIndisponivel(); }
  async regenerarBlocoLinha(): Promise<never> { throw new MotorIndisponivel(); }
  async previaDoEstilo(): Promise<never> { throw new MotorIndisponivel(); }
  async baixarPrevia(): Promise<never> { throw new MotorIndisponivel(); }
}

/**
 * MORPH_MOTOR: "desligado" (padrão), "fake" (testes) ou "real" (sobe o Motor MORPH importado).
 * Real: MORPH_PYTHON (executável com as dependências), MORPH_DADOS (pasta de dados do motor, absoluta),
 * MORPH_COMANDO (JSON com o comando completo; só para testes e instalações especiais).
 */
export function criarMorph(env: NodeJS.ProcessEnv = process.env): Morph {
  const modo = env.MORPH_MOTOR === 'fake' || env.MORPH_MOTOR === 'real' ? env.MORPH_MOTOR : 'desligado';
  if (modo === 'fake') {
    return { modo, porta: new MotorFalso(), supervisor: null, iniciar: async () => undefined, parar: async () => undefined };
  }
  if (modo === 'desligado') {
    return { modo, porta: new MotorDesligado(), supervisor: null, iniciar: async () => undefined, parar: async () => undefined };
  }
  const dados = env.MORPH_DADOS ?? '';
  if (!isAbsolute(dados)) throw new Error('MORPH_MOTOR=real exige MORPH_DADOS absoluto (pasta de dados do Motor MORPH).');
  let comando: string[];
  if (env.MORPH_COMANDO) {
    comando = JSON.parse(env.MORPH_COMANDO);
    if (!Array.isArray(comando) || !comando.every(parte => typeof parte === 'string')) throw new Error('MORPH_COMANDO deve ser uma lista JSON de textos.');
  } else {
    comando = [env.MORPH_PYTHON || 'python', '-X', 'utf8', '-I', join(raizRepo, 'engine', 'iniciar-motor.py')];
  }
  let versao: string | null = null;
  try { versao = readFileSync(join(raizRepo, 'engine', 'motor-morph', 'VERSAO.txt'), 'utf8').trim() || null; } catch { /* importação ausente */ }
  const supervisor = new SupervisorMotor({
    comando, cwd: raizRepo, dados, arquivoToken: join(dados, 'dashboard-token'),
    ...(env.MORPH_REINICIO_MS ? { esperaReinicio: () => Number(env.MORPH_REINICIO_MS) } : {}),
  });
  return {
    modo, supervisor, porta: new MotorHttp({ porta: () => supervisor.porta, token: () => supervisor.token, saude: () => supervisor.saude() }, versao),
    iniciar: () => supervisor.iniciar(), parar: () => supervisor.parar(),
  };
}

export { etapasMotor };
