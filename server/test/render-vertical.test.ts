import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmod, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { test } from 'node:test';
import type { RelatorioArquivo } from '../../shared/morph.js';
import { ClienteFila, ExecutorRender, encerrarProcesso, executar, matarArvore, medirComFfmpeg } from '../src/morph/executor.js';
import { ErroFila, FilaRender, problemasDoRelatorio } from '../src/morph/fila.js';
import { ALTURA_VERTICAL, LARGURA_VERTICAL, PERFIL_VERTICAL, TIMEOUT_MAX_S, argsFfmpegVertical, filtroVertical, timeoutVerticalMs } from '../src/morph/vertical.js';
import { Backend, esperar, relatorioValido } from './render-helpers.js';

const temFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0;
const podeFakePosix = process.platform !== 'win32';

/**
 * Prepara um executável `ffmpeg` lento para testes de timeout/cancelamento/fencing:
 * em POSIX usa script Node (funciona mesmo sem ffmpeg no CI); no Windows usa o `ffmpeg` real sobre uma fonte de 30 s.
 */
async function prepararFfmpegLento(pasta: string, dados: string, projeto: string): Promise<{ ffmpeg: string; duracao_s: number }> {
  const pastaSaida = join(dados, 'projetos', projeto, 'saida');
  await mkdir(pastaSaida, { recursive: true });
  await writeFile(join(dados, 'projetos', projeto, 'projeto.json'), '{"formato":"16:9"}');
  const fonte = join(pastaSaida, 'video_final.mp4');

  if (podeFakePosix) {
    await writeFile(fonte, 'FONTE-FAKE');
    const script = join(pasta, 'ffmpeg-lento.mjs');
    await writeFile(script, `#!/usr/bin/env node\nsetTimeout(() => process.exit(0), 20000);\n`);
    await chmod(script, 0o755);
    return { ffmpeg: script, duracao_s: 10 };
  }

  const gen = spawnSync('ffmpeg', [
    '-y', '-v', 'error',
    '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=30',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', fonte,
  ]);
  assert.equal(gen.status, 0, String(gen.stderr));
  return { ffmpeg: 'ffmpeg', duracao_s: 30 };
}

test('fila 9:16: valida etapa, duracao_s, inicio_s e fonte sem traversal', () => {
  const fila = new FilaRender(new DatabaseSync(':memory:'));

  const ok = fila.enfileirar('render', { projeto: 'p1', perfil: PERFIL_VERTICAL, duracao_s: 15, inicio_s: 5, fonte: 'saida/video_final.mp4' });
  assert.equal(ok.job.estado, 'pendente');

  const recusar = (etapa: string, entradas: Record<string, unknown>, padrao: RegExp) => {
    assert.throws(
      () => fila.enfileirar(etapa, entradas),
      (e: unknown) => e instanceof ErroFila && e.status === 400 && padrao.test(e.message),
    );
  };

  recusar('montagem', { projeto: 'p1', perfil: PERFIL_VERTICAL, duracao_s: 10 }, /só existe na etapa render/);
  recusar('render', { projeto: 'p1', perfil: PERFIL_VERTICAL }, /duracao_s é obrigatória/);
  recusar('render', { projeto: 'p1', perfil: PERFIL_VERTICAL, duracao_s: 0 }, /duracao_s é obrigatória/);
  recusar('render', { projeto: 'p1', perfil: PERFIL_VERTICAL, duracao_s: 31 }, /até 30 s/);
  recusar('render', { projeto: 'p1', perfil: PERFIL_VERTICAL, duracao_s: 10, inicio_s: -1 }, /inicio_s inválido/);
  recusar('render', { projeto: 'p1', perfil: PERFIL_VERTICAL, duracao_s: 10, fonte: '../fora.mp4' }, /caminho relativo/);
  recusar('render', { projeto: 'p1', perfil: PERFIL_VERTICAL, duracao_s: 10, fonte: '/etc/passwd' }, /caminho relativo/);
});

test('fila 9:16: timeout_s precisa ser finito, positivo e até o teto de 1 h (mesmo padrão do contrato do render)', () => {
  const fila = new FilaRender(new DatabaseSync(':memory:'));
  const base = { projeto: 'p1', perfil: PERFIL_VERTICAL, duracao_s: 10 };
  assert.equal(fila.enfileirar('render', { ...base, timeout_s: TIMEOUT_MAX_S }).job.estado, 'pendente');
  assert.equal(fila.enfileirar('render', { ...base, timeout_s: 0.5 }).job.estado, 'pendente');
  for (const invalido of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, TIMEOUT_MAX_S + 1, '30', null, true]) {
    assert.throws(
      () => fila.enfileirar('render', { ...base, timeout_s: invalido }),
      (e: unknown) => e instanceof ErroFila && e.status === 400 && /timeout_s precisa ser um número positivo de até 3600 s/.test(e.message),
      `timeout_s=${String(invalido)} deveria ser recusado`,
    );
  }
  assert.equal(timeoutVerticalMs(base), 600_000);
  assert.equal(timeoutVerticalMs({ ...base, timeout_s: 90 }), 90_000);
});

test('encerramento: Windows usa taskkill /T /F já no pedido e no fallback; POSIX mata o grupo', () => {
  const chamadas: Array<[string, string[]]> = [];
  const falso = ((exe: string, args: string[]) => { chamadas.push([exe, args]); return { on: () => undefined }; }) as never;
  const filho = { pid: 4321, kill: () => { throw new Error('filho.kill() não deve ser usado com pid no Windows'); } };
  encerrarProcesso(filho as never, 'win32', falso);
  matarArvore(filho as never, 'win32', falso);
  assert.deepEqual(chamadas, [['taskkill', ['/T', '/F', '/PID', '4321']], ['taskkill', ['/T', '/F', '/PID', '4321']]]);

  const sinais: Array<[number, string | number | undefined]> = [];
  const original = process.kill;
  process.kill = ((pid: number, sinal?: string | number) => { sinais.push([pid, sinal]); return true; }) as typeof process.kill;
  try {
    encerrarProcesso({ pid: 777, kill: () => true } as never, 'linux', falso);
    matarArvore({ pid: 777, kill: () => true } as never, 'linux', falso);
  } finally { process.kill = original; }
  assert.deepEqual(sinais, [[-777, 'SIGTERM'], [-777, 'SIGKILL']]);
  assert.equal(chamadas.length, 2, 'POSIX não chama taskkill');
});

const vivo = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };

/** Pai que gera um neto (processo próprio, ignora SIGTERM) e imprime o PID dele; ambos ficam vivos até serem mortos. */
async function arvoreDeProcessos(pasta: string): Promise<string> {
  const neto = join(pasta, 'neto.mjs');
  const pai = join(pasta, 'pai.mjs');
  await writeFile(neto, `process.on('SIGTERM', () => {});\nsetInterval(() => {}, 1000);\n`);
  await writeFile(pai, `import { spawn } from 'node:child_process';\nconst n = spawn(process.execPath, [${JSON.stringify(neto)}], { stdio: 'ignore' });\nconsole.log('NETO=' + n.pid);\nprocess.on('SIGTERM', () => process.exit(0));\nsetInterval(() => {}, 1000);\n`);
  return pai;
}

test('executar: cancelar derruba pai e neto (árvore inteira, inclusive neto que ignora SIGTERM)', async t => {
  const pasta = join((await import('node:os')).tmpdir(), `oce70-arvore-${process.pid}-${Date.now()}`);
  await mkdir(pasta, { recursive: true });
  t.after(() => rm(pasta, { recursive: true, force: true }));
  const pai = await arvoreDeProcessos(pasta);

  let cancelar = false;
  const rodando = executar(process.execPath, [pai], 60_000, { cancelado: () => cancelar, pollMs: 30 });
  const inicio = Date.now();
  await new Promise(r => setTimeout(r, 1000)); // dá tempo de o pai gerar o neto e imprimir o PID
  cancelar = true;
  const r = await rodando;
  const netoPid = Number(/NETO=(\d+)/.exec(r.saida)?.[1]);
  assert.ok(netoPid > 0, `PID do neto não capturado: ${r.saida}`);
  assert.equal(r.cancelado, true);
  assert.ok(Date.now() - inicio < 10_000, 'cancelamento demorou demais');
  const morreu = await esperar(async () => !vivo(netoPid), 5000).then(() => true, () => false);
  if (!morreu) process.kill(netoPid, 'SIGKILL');
  assert.ok(morreu, `neto ${netoPid} sobreviveu ao cancelamento`);
});

test('validação 9:16: exige 1080x1920 e duração curta; recusa 16:9 e vídeo longo', () => {
  const entradas = { projeto: 'p1', perfil: PERFIL_VERTICAL, duracao_s: 20 };

  const ok = relatorioValido('job-v', {
    duracao_s: 20,
    streams: [
      { tipo: 'video' as const, codec: 'h264', largura: LARGURA_VERTICAL, altura: ALTURA_VERTICAL, fps: 30 },
      { tipo: 'audio' as const, codec: 'aac', duracao_s: 20 },
    ],
  });
  assert.deepEqual(problemasDoRelatorio(ok as RelatorioArquivo, entradas), []);

  const horizontal = relatorioValido('job-h', {
    duracao_s: 20,
    streams: [
      { tipo: 'video' as const, codec: 'h264', largura: 1920, altura: 1080, fps: 30 },
      { tipo: 'audio' as const, codec: 'aac', duracao_s: 20 },
    ],
  });
  assert.match(problemasDoRelatorio(horizontal as RelatorioArquivo, entradas).join('|'), /fora do perfil 9:16 \(1080x1920\)/);

  const longo = relatorioValido('job-l', {
    duracao_s: 45,
    streams: [
      { tipo: 'video' as const, codec: 'h264', largura: LARGURA_VERTICAL, altura: ALTURA_VERTICAL, fps: 30 },
      { tipo: 'audio' as const, codec: 'aac', duracao_s: 45 },
    ],
  });
  assert.match(problemasDoRelatorio(longo as RelatorioArquivo, entradas).join('|'), /acima do máximo do perfil 9:16/);
});

test('argsFfmpegVertical: monta filtro 1080x1920 sem corte de conteúdo e com áudio AAC 48 kHz', () => {
  const filtro = filtroVertical();
  assert.match(filtro, /1080:1920/);
  assert.match(filtro, /boxblur=/);
  const args = argsFfmpegVertical('in.mp4', 'out.mp4', { fonte: 'saida/video_final.mp4', inicio_s: 2, duracao_s: 12 });
  assert.ok(args.includes('-ss') && args.includes('2'));
  assert.ok(args.includes('-t') && args.includes('12'));
  assert.ok(args.includes('libx264'));
  assert.ok(args.includes('aac'));
});

test('executor 9:16 com FFmpeg real: gera 1080x1920 sem chamar o Motor MORPH importado', { skip: !temFfmpeg && 'ffmpeg/ffprobe ausentes' }, async t => {
  const b = await Backend.criar(t, { RENDER_LEASE_MS: '5000', RENDER_BACKOFF_BASE_MS: '200' }, { relogio: true });
  await b.iniciar();

  const dados = join(b.pasta, 'motor-dados');
  const saida = join(b.pasta, 'saida');
  const pastaSaidaProjeto = join(dados, 'projetos', 'amostra-16x9', 'saida');
  await mkdir(pastaSaidaProjeto, { recursive: true });
  await writeFile(join(dados, 'projetos', 'amostra-16x9', 'projeto.json'), '{"formato":"16:9"}');

  const fonte = join(pastaSaidaProjeto, 'video_final.mp4');
  const gen = spawnSync('ffmpeg', [
    '-y', '-v', 'error',
    '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=4',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
    '-c:v', 'libx264', '-c:a', 'aac', '-shortest', fonte,
  ]);
  assert.equal(gen.status, 0, String(gen.stderr));

  let motorChamado = false;
  const cliente = new ClienteFila(`http://127.0.0.1:${b.porta}`, `127.0.0.1:${b.porta}`, await b.token);
  const executor = new ExecutorRender({
    cliente,
    nome: 'executor-vertical-teste',
    motor: async () => { motorChamado = true; throw new Error('o motor importado não deve ser chamado no perfil 9:16'); },
    dados,
    saida,
    medir: arquivo => medirComFfmpeg(arquivo),
    ociosoMs: 200,
    pollMs: 50,
  });

  const job = await b.enfileirar({ projeto: 'amostra-16x9', perfil: PERFIL_VERTICAL, inicio_s: 1, duracao_s: 2 });
  assert.equal(await executor.rodar(), 1);
  assert.equal(motorChamado, false, 'a trava paga do motor importado não foi tocada');

  const concluido = await b.job(job.id);
  assert.equal(concluido.estado, 'concluido');
  assert.ok(concluido.saida);
  const video = concluido.saida.streams.find(s => s.tipo === 'video');
  const audio = concluido.saida.streams.find(s => s.tipo === 'audio');
  assert.equal(video?.largura, 1080);
  assert.equal(video?.altura, 1920);
  assert.equal(video?.codec, 'h264');
  assert.equal(audio?.codec, 'aac');
  assert.ok(concluido.saida.duracao_s >= 1.8 && concluido.saida.duracao_s <= 2.3);

  // Arquivo parcial removido; apenas o MP4 validado permanece em `saida`.
  const arquivos = await readdir(saida);
  assert.deepEqual(arquivos.filter(f => f !== '.parciais'), [concluido.saida.nome]);
  const parciais = await readdir(join(saida, '.parciais')).catch(() => []);
  assert.deepEqual(parciais, []);
  await rm(join(saida, '.parciais'), { recursive: true, force: true });
});

test('executor 9:16: respeita entradas.timeout_s, encerra FFmpeg e não deixa saída', { skip: !podeFakePosix && !temFfmpeg && 'sem ffmpeg nem script POSIX' }, async t => {
  const b = await Backend.criar(t, { RENDER_LEASE_MS: '5000', RENDER_BACKOFF_BASE_MS: '5000' }, { relogio: true });
  await b.iniciar();
  const dados = join(b.pasta, 'motor-dados');
  const saida = join(b.pasta, 'saida');
  const { ffmpeg, duracao_s } = await prepararFfmpegLento(b.pasta, dados, 'lento-timeout');

  const cliente = new ClienteFila(`http://127.0.0.1:${b.porta}`, `127.0.0.1:${b.porta}`, await b.token);
  const executor = new ExecutorRender({
    cliente, nome: 'sampc-teste',
    motor: async () => { throw new Error('motor não deve ser chamado'); },
    dados, saida, ffmpeg,
    medir: async () => ({ duracao_s, volume_medio_db: -15, streams: [{ tipo: 'video', codec: 'h264', largura: 1080, altura: 1920 }, { tipo: 'audio', codec: 'aac', duracao_s }] }),
    ociosoMs: 150, pollMs: 50,
  });

  const job = await b.enfileirar({ projeto: 'lento-timeout', perfil: PERFIL_VERTICAL, duracao_s, timeout_s: 0.3 });
  await executor.rodar();

  const apos = await b.job(job.id);
  assert.equal(apos.estado, 'pendente');
  assert.match(apos.erro ?? '', /Tempo máximo do render 9:16 excedido/);
  assert.equal(apos.saida, null);
  assert.deepEqual((await readdir(saida).catch(() => [])).filter(f => f !== '.parciais'), []);
  assert.deepEqual(await readdir(join(saida, '.parciais')).catch(() => []), []);
});

test('executor 9:16: cancelar o job interrompe FFmpeg e não grava nada', { skip: !podeFakePosix && !temFfmpeg && 'sem ffmpeg nem script POSIX' }, async t => {
  const b = await Backend.criar(t, { RENDER_LEASE_MS: '800' });
  await b.iniciar();
  const dados = join(b.pasta, 'motor-dados');
  const saida = join(b.pasta, 'saida');
  const { ffmpeg, duracao_s } = await prepararFfmpegLento(b.pasta, dados, 'lento-cancelar');

  const cliente = new ClienteFila(`http://127.0.0.1:${b.porta}`, `127.0.0.1:${b.porta}`, await b.token);
  const executor = new ExecutorRender({
    cliente, nome: 'sampc-teste',
    motor: async () => { throw new Error('motor não deve ser chamado'); },
    dados, saida, ffmpeg,
    medir: async () => ({ duracao_s, volume_medio_db: -15, streams: [{ tipo: 'video', codec: 'h264', largura: 1080, altura: 1920 }, { tipo: 'audio', codec: 'aac', duracao_s }] }),
    ociosoMs: 150, pollMs: 50,
  });

  const job = await b.enfileirar({ projeto: 'lento-cancelar', perfil: PERFIL_VERTICAL, duracao_s });
  const rodando = executor.rodar();
  await esperar(async () => (await b.job(job.id)).estado === 'executando');
  assert.equal((await b.post(`/api/morph/render/jobs/${job.id}/cancelar`)).corpo.job.estado, 'cancelado');
  await rodando;

  const apos = await b.job(job.id);
  assert.equal(apos.estado, 'cancelado');
  assert.equal(apos.saida, null);
  assert.deepEqual((await readdir(saida).catch(() => [])).filter(f => f !== '.parciais'), []);
  assert.deepEqual(await readdir(join(saida, '.parciais')).catch(() => []), []);
});

test('executor 9:16: perda de lease interrompe FFmpeg stale e impede sobrescrita/conclusão', { skip: !podeFakePosix && !temFfmpeg && 'sem ffmpeg nem script POSIX' }, async t => {
  const b = await Backend.criar(t, { RENDER_LEASE_MS: '600', RENDER_BACKOFF_BASE_MS: '200' }, { relogio: true });
  await b.iniciar();
  const dados = join(b.pasta, 'motor-dados');
  const saida = join(b.pasta, 'saida');
  const { ffmpeg, duracao_s } = await prepararFfmpegLento(b.pasta, dados, 'lento-fencing');

  const cliente = new ClienteFila(`http://127.0.0.1:${b.porta}`, `127.0.0.1:${b.porta}`, await b.token);
  let congelado = false;
  const clienteCongelavel = {
    asset: cliente.asset.bind(cliente),
    chamar: async (caminho: string, corpo?: Record<string, unknown>) => {
      if (congelado && /heartbeat/.test(caminho)) throw new Error('sem rede');
      return cliente.chamar(caminho, corpo);
    },
  };

  const velho = new ExecutorRender({
    cliente: clienteCongelavel, nome: 'sampc-velho',
    motor: async () => { throw new Error('motor não deve ser chamado'); },
    dados, saida, ffmpeg,
    medir: async () => ({ duracao_s, volume_medio_db: -15, streams: [{ tipo: 'video', codec: 'h264', largura: 1080, altura: 1920 }, { tipo: 'audio', codec: 'aac', duracao_s }] }),
    ociosoMs: 150, pollMs: 50,
  });

  const job = await b.enfileirar({ projeto: 'lento-fencing', perfil: PERFIL_VERTICAL, duracao_s });
  const rodando = velho.rodar();
  await esperar(async () => (await b.job(job.id)).estado === 'executando');
  congelado = true;
  b.avancar(601); // vence o lease do executor velho
  await esperar(async () => (await b.job(job.id)).estado === 'pendente', 30_000);
  await rodando; // FFmpeg stale foi encerrado ao perder o lease

  // Novo executor assume com sucesso usando a fonte real rápida.
  const pastaSaidaNovo = join(dados, 'projetos', 'lento-fencing', 'saida');
  await writeFile(join(pastaSaidaNovo, 'video_final.mp4'), 'NOVO-OK');
  let novoFfmpeg = ffmpeg;
  if (podeFakePosix) {
    novoFfmpeg = join(b.pasta, 'ffmpeg-rapido.mjs');
    await writeFile(novoFfmpeg, `#!/usr/bin/env node\nimport { writeFileSync } from 'node:fs';\nwriteFileSync(process.argv.at(-1), 'VERTICAL-NOVO');\n`);
    await chmod(novoFfmpeg, 0o755);
  } else {
    const genCurto = spawnSync('ffmpeg', [
      '-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=2',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'libx264', '-c:a', 'aac', '-shortest', join(pastaSaidaNovo, 'video_final.mp4'),
    ]);
    assert.equal(genCurto.status, 0, String(genCurto.stderr));
    // Atualiza o job não, o novo job de validação usa duracao_s=2; aqui simulamos conclusão rápida mantendo o mesmo job.
  }

  const novo = new ExecutorRender({
    cliente, nome: 'sampc-novo',
    motor: async () => { throw new Error('motor não deve ser chamado'); },
    dados, saida,
    ffmpeg: podeFakePosix ? novoFfmpeg : 'ffmpeg',
    medir: async () => ({ duracao_s, volume_medio_db: -15, streams: [{ tipo: 'video', codec: 'h264', largura: 1080, altura: 1920 }, { tipo: 'audio', codec: 'aac', duracao_s }] }),
    ociosoMs: 200, pollMs: 50,
  });
  if (!podeFakePosix) {
    // No Windows com ffmpeg real, o job pediu duracao_s=30; encurtamos com um binário rápido não é trivial, então verificamos que o velho não gravou nada.
    assert.deepEqual((await readdir(saida).catch(() => [])).filter(f => f !== '.parciais'), []);
    return;
  }
  b.avancar(1000);
  await novo.rodar();
  const feito = await b.job(job.id);
  assert.equal(feito.estado, 'concluido');
  assert.equal(feito.saida?.executor, 'sampc-novo');
  assert.equal(await readFile(feito.saida!.caminho, 'utf8'), 'VERTICAL-NOVO');
});
