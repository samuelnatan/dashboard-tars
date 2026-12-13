import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { test } from 'node:test';
import type { JobRender, RecebidoRender, SaidaRender, StreamRelatorio } from '../../shared/morph.js';
import { Amostras, type FarmaDeAmostras } from '../src/morph/biblioteca/amostras.js';
import { BibliotecaCriativa } from '../src/morph/biblioteca/biblioteca.js';
import { catalogarPacotes } from '../src/morph/biblioteca/pacotes-motion.js';

const motor = resolve('engine', 'motor-morph');

test('estado funcional exige dois renders recebidos, ffprobe válido e QA visual preso aos hashes', async () => {
  const db = new DatabaseSync(':memory:');
  const biblioteca = new BibliotecaCriativa(db, { raizMotor: motor });
  const estilo = biblioteca.obter('estilo:code2mp4.brutalist');
  const jobs: JobRender[] = [];
  const recebidos = new Map<string, RecebidoRender>();
  const farm: FarmaDeAmostras = {
    enfileirar(etapa, entradas) {
      const existente = jobs.find(j => j.etapa === etapa && JSON.stringify(j.entradas) === JSON.stringify(entradas));
      if (existente) return { job: existente, reaproveitado: true };
      const job: JobRender = {
        id: `job-${jobs.length + 1}`, chave: `key-${jobs.length + 1}`, etapa, entradas, estado: 'pendente', tentativas: 0, max_tentativas: 5,
        proxima_em: null, executor: null, cerca: 0, lease_expira_em: null, progresso: 0, mensagem: null, erro: null, saida: null,
        criado_em: '2026-12-13T00:00:00.000Z', atualizado_em: '2026-12-13T00:00:00.000Z',
      };
      jobs.push(job);
      return { job, reaproveitado: false };
    },
    listar: () => jobs,
    recebido: id => recebidos.get(id) ?? null,
  };
  const amostras = new Amostras(db, () => farm, () => '2026-12-13T00:00:00.000Z');
  const enfileiradas = await amostras.gerar([estilo]);
  assert.equal(enfileiradas[0]!.jobs.length, 2);
  assert.equal(amostras.situacao(estilo.id).funcional, false);

  for (const job of jobs) {
    const estatica = job.entradas.tipo === 'estatica';
    const sha256 = estatica ? 'a'.repeat(64) : 'b'.repeat(64);
    const streams: StreamRelatorio[] = [{ tipo: 'video', codec: estatica ? 'png' : 'h264', largura: 1280, altura: 720 }];
    const saida: SaidaRender = {
      nome: `sample-${estatica ? 'static' : 'animated'}${estatica ? '.png' : '.mp4'}`, caminho: `out/sample-${job.id}`, bytes: 1024, sha256,
      duracao_s: estatica ? 0 : 2, streams,
      volume_medio_db: null, executor: 'fixture', validado_em: '2026-12-13T00:00:00.000Z',
    };
    job.estado = 'concluido'; job.saida = saida;
    recebidos.set(job.id, { job_id: job.id, nome: saida.nome, sha256, bytes: saida.bytes, caminho: `aa/${sha256}/${saida.nome}`, recebido_em: '2026-12-13T00:00:00.000Z' });
  }
  assert.equal(amostras.sincronizar().registradas, 2);
  const semVisual = amostras.situacao(estilo.id);
  assert.ok(semVisual.animada && semVisual.estatica);
  assert.equal(semVisual.funcional, false);
  assert.equal(semVisual.animada!.caminho.startsWith('aa/'), true);
  amostras.verificarVisual(estilo.id, 'aprovada', 'revisor', 'Motion legível; quadro estático nítido.');
  assert.equal(amostras.situacao(estilo.id).funcional, true);
  db.close();
  assert.equal(catalogarPacotes(motor).length, 18);
});
