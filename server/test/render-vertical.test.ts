import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { test } from 'node:test';
import type { RelatorioArquivo } from '../../shared/morph.js';
import { ClienteFila, ExecutorRender, medirComFfmpeg } from '../src/morph/executor.js';
import { ErroFila, FilaRender, problemasDoRelatorio } from '../src/morph/fila.js';
import { ALTURA_VERTICAL, LARGURA_VERTICAL, PERFIL_VERTICAL, argsFfmpegVertical, filtroVertical } from '../src/morph/vertical.js';
import { Backend, relatorioValido } from './render-helpers.js';

const temFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0;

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
