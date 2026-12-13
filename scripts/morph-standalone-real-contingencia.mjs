import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Execucao } from '../dist/server/src/morph/execucao.js';
import { ExecucaoFalsa } from '../dist/server/src/morph/execucao-fake.js';
import { AdaptadorStandalone } from '../dist/server/src/morph/standalone/adaptador.js';
import { CLIS, detectar } from '../dist/server/src/morph/standalone/clis.js';
import { Leases } from '../dist/server/src/morph/standalone/lease.js';
import { ModoGlobal } from '../dist/server/src/morph/standalone/modo.js';
import { PortaRoteadora } from '../dist/server/src/morph/standalone/roteador.js';

if (!process.argv.includes('--confirm-real-cli')) {
  throw new Error('Este runner usa a cota da assinatura Codex. Repita com --confirm-real-cli para confirmar uma única execução sintética.');
}

const codex = await detectar(CLIS.find(cli => cli.id === 'codex'));
assert.ok(codex.instalado && codex.prontaParaExecutar, 'Codex não está instalado ou não oferece exec não interativo.');

const dados = await mkdtemp(join(tmpdir(), 'morph-oce54-contingencia-'));
const db = new DatabaseSync(':memory:');
const videoId = `synthetic-oce54-${randomUUID()}`;
const orca = new ExecucaoFalsa();
orca.indisponivel = true;
const standalone = new AdaptadorStandalone({ dados, executar: true, preferida: 'codex', prazoMs: 120_000 });
const modo = new ModoGlobal(db, 'roteado');
modo.definir('orca', 'prova real descartável');
const leases = new Leases(db);
const roteadora = new PortaRoteadora({
  db, modo, orca, standalone, leases, etapasDeContingencia: new Set(['roteiro']),
});
const execucao = new Execucao(db, roteadora);

try {
  const aceita = await execucao.run({
    videoId,
    etapa: 'roteiro',
    titulo: 'Prova sintética e descartável OCE-54',
    handoff: {
      ids: ['synthetic-oce54-check'],
      caminhos: ['temp/resultado.txt'],
      delta: 'Responda somente VALIDADO_FALLBACK_LOCAL_OCE54.',
      criterioDePronto: 'A saída contém exatamente VALIDADO_FALLBACK_LOCAL_OCE54.',
      limites: 'Não usar ferramentas, arquivos, rede ou dados reais. Saída local temporária e descartável.',
      destino: 'temp/prova-sintetica',
    },
  });

  const deadline = Date.now() + 120_000;
  let status = await execucao.status(aceita.ref.id);
  while (status.estado === 'rodando' || status.estado === 'na_fila') {
    if (Date.now() >= deadline) throw new Error('Timeout esperando a CLI Codex terminar.');
    await new Promise(resolve => setTimeout(resolve, 250));
    status = await execucao.status(aceita.ref.id);
  }
  assert.equal(status.estado, 'concluida', `Execução Codex falhou: ${status.detalhe ?? status.estado}`);

  const saida = (await readFile(join(dados, 'standalone', aceita.ref.id, 'saida.txt'), 'utf8')).trim();
  assert.equal(saida, 'VALIDADO_FALLBACK_LOCAL_OCE54');
  const lease = leases.atual(videoId, 'roteiro');
  assert.ok(lease);
  assert.equal(lease.executor, 'codex');
  assert.equal(lease.estado, 'concluido');

  // Apenas a confirmação de retorno é simulada: nenhuma chamada à CLI Orca é feita.
  orca.indisponivel = false;
  const reconciliacao = await roteadora.reconciliar();
  const repeticao = await roteadora.reconciliar();
  assert.deepEqual(reconciliacao, { reconciliadas: 1, pendentes: 0 });
  assert.deepEqual(repeticao, { reconciliadas: 0, pendentes: 0 });

  process.stdout.write(`${JSON.stringify({
    prova: 'OCE-54 contingency fallback',
    codex: { executavel: codex.executavel, versao: codex.versao },
    videoSintetico: videoId,
    orca: 'indisponibilidade e retorno simulados; CLI Orca não chamada',
    fallback: { estado: status.estado, saida: saida, executor: lease.executor, token: lease.token },
    reconciliacaoFake: { ...reconciliacao, repeticao },
  }, null, 2)}\n`);
} finally {
  db.close();
  await rm(dados, { recursive: true, force: true });
}
