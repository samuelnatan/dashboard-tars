import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepararFixtureLeitor } from '../dist/server/test/review-fixture-data.js';

const porta = Number(process.argv[2] ?? 45392);
if (!Number.isInteger(porta) || porta < 1024 || porta > 65535) throw new Error('Use uma porta de 1024 a 65535.');
const raiz = await mkdtemp(join(tmpdir(), 'tars-review-fixture-'));
const receptor = createServer((req, res) => {
  req.resume();
  res.writeHead(req.method === 'POST' && req.url === '/review-fixture' ? 204 : 404).end();
});

try {
  const { projeto, revisao } = await prepararFixtureLeitor(raiz);
  await new Promise((resolve, reject) => {
    receptor.once('error', reject);
    receptor.listen(0, '127.0.0.1', resolve);
  });
  const endereco = receptor.address();
  const backend = spawn(process.execPath, ['dist/server/src/main.js'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      BRAIN_ROOT: raiz, PAINEL_DADOS: join(raiz, 'db'), PAINEL_PORTA: String(porta), PAINEL_PUBLIC_URL: '',
      PAINEL_REVIEW_TEST: '1', PAINEL_REVIEW_TEST_PROJECT: projeto, PAINEL_REVIEW_E2E_REAL: '0',
      PAINEL_REVIEW_TEST_WEBHOOK_URL: `http://127.0.0.1:${endereco.port}/review-fixture`,
    },
  });
  const parar = () => backend.kill();
  process.once('SIGINT', parar);
  process.once('SIGTERM', parar);
  console.log(`Fixture: http://127.0.0.1:${porta}/#/revisao/${revisao}/artefato/narrado`);
  const codigo = await new Promise((resolve, reject) => {
    backend.once('error', reject);
    backend.once('exit', resolve);
  });
  process.exitCode = codigo ?? 0;
} finally {
  await new Promise(resolve => receptor.close(resolve));
  await rm(raiz, { recursive: true, force: true });
}
