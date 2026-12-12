import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

// Contrato contra o Orca instalado, somente leitura: --help, bot list e bot item list. Não cria item, worker nem envia mensagem.
const orcaExe = process.env.PAINEL_ORCA || (process.platform === 'win32' ? 'orca.exe' : 'orca');
let disponivel = true;
// Prazos folgados: com a suíte inteira rodando em paralelo o CLI demora, e o teste não pode pular nem falhar por isso.
const PRAZO_ORCA_MS = 120_000;
try { execFileSync(orcaExe, ['--version'], { timeout: PRAZO_ORCA_MS, windowsHide: true, stdio: 'ignore' }); } catch { disponivel = false; }

test('contrato real do Orca (somente leitura): capacidades descobertas por --help e leitura de Itens', { skip: !disponivel && 'Orca indisponível', timeout: 2 * PRAZO_ORCA_MS }, async t => {
  const dados = await mkdtemp(join(tmpdir(), 'painel-execucao-real-'));
  process.env.BRAIN_ROOT = dados;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = '4415';
  process.env.PAINEL_PUBLIC_URL = '';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'desligado';
  process.env.MORPH_EXECUCAO = 'orca';
  process.env.PAINEL_ORCA_TIMEOUT_MS = String(PRAZO_ORCA_MS);
  const { server, portaExecucao } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(dados, { recursive: true, force: true }).catch(() => undefined);
  });
  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const cap = await new Promise<any>((resolve, reject) => {
    request({ host: '127.0.0.1', port: endereco.port, path: '/api/morph/execucao/capacidades', headers: { host: '127.0.0.1:4415' } }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve(JSON.parse(texto)));
    }).on('error', reject).end();
  });
  assert.equal(cap.modo, 'orca');
  assert.ok(cap.versaoCli);
  assert.deepEqual(cap.comandos.filter((c: { disponivel: boolean }) => !c.disponivel), [], 'todo comando usado existe no Orca instalado');
  assert.equal(cap.agenteCentral.nome, 'TARS');
  assert.equal(cap.agenteCentral.encontrado, true);
  const { AdaptadorOrca } = await import('../src/morph/execucao-orca.js');
  assert.ok(portaExecucao instanceof AdaptadorOrca);
  assert.equal(await portaExecucao.itemDoVideo('video-que-nao-existe-oce53'), null);
  const real = await portaExecucao.itemDoVideo('') ; // "[morph:video=]" nunca casa com Item real
  assert.equal(real, null);
});
