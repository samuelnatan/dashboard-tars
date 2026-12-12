import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

// Smoke com a Engine port REAL (adaptador HTTP + supervisor + processo do motor) sobre um projeto 16:9. O processo é o motor de
// fixture (mesmo protocolo do motor importado, sem Python, sem provedores, sem custo). Pulado se a fixture ou o Node do motor faltarem.
const fixture = resolve('server', 'test', 'fixtures', 'motor-falso.mjs');
const motivoDoSkip = !existsSync(fixture) ? 'fixture do motor ausente (server/test/fixtures/motor-falso.mjs)' : !existsSync(process.execPath) ? 'executável do Node indisponível para subir o motor' : false;

test('smoke 16:9 com a Engine port real: etapa com a mesma entrada não roda de novo, nem depois de reiniciar o motor', { skip: motivoDoSkip }, async t => {
  const brain = await mkdtemp(join(tmpdir(), 'painel-prod-smoke-brain-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-prod-smoke-dados-'));
  const dadosMotor = join(dados, 'motor');
  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = '4421';
  process.env.PAINEL_PUBLIC_URL = '';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_EXECUCAO = 'fake';
  process.env.MORPH_MOTOR = 'real';
  process.env.MORPH_DADOS = dadosMotor;
  process.env.MORPH_COMANDO = JSON.stringify([process.execPath, fixture]);
  process.env.MORPH_REINICIO_MS = '50';
  const { server, morph } = await import('../src/main.js');
  await new Promise<void>(resolver => server.listen(0, 'localhost', resolver));
  t.after(async () => {
    await morph.parar();
    await new Promise<void>(resolver => server.close(() => resolver()));
    for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });
  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const host = 'localhost:4421';
  const pedir = (metodo: string, path: string, corpo?: unknown) => new Promise<{ status: number; corpo: any }>((resolver, rejeitar) => {
    const headers: Record<string, string> = { host };
    if (metodo !== 'GET') Object.assign(headers, { 'x-painel': '1', origin: `http://${host}`, 'content-type': 'application/json' });
    const req = request({ host: 'localhost', port: endereco.port, path, method: metodo, headers }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolver({ status: res.statusCode ?? 0, corpo: JSON.parse(texto) }));
    });
    req.on('error', rejeitar);
    req.end(corpo === undefined ? undefined : JSON.stringify(corpo));
  });

  await morph.iniciar();
  const saude = await pedir('GET', '/api/morph/saude');
  if (saude.corpo.estado !== 'ligado') { t.skip(`motor não ficou ligado (${saude.corpo.estado}: ${saude.corpo.aviso ?? 'sem aviso'})`); return; }
  assert.deepEqual((await pedir('GET', '/api/morph/capacidades')).corpo.formatos, ['16:9']);

  const criado = await pedir('POST', '/api/morph/canais', { nome: 'Canal Smoke' });
  const canal: string = criado.corpo.id;
  const pasta = (await readdir(join(brain, '02-projetos', 'CANAIS')))[0]!;
  const dirEp = join(brain, '02-projetos', 'CANAIS', pasta, 'episodios', 'smoke-001');
  await mkdir(dirEp, { recursive: true });
  await writeFile(join(dirEp, 'episodio.json'), JSON.stringify({ schema_version: 1, channel_id: canal, episode_id: 'smoke-001', title: 'Smoke 16:9' }));

  const B = `/api/morph/producao/canais/${canal}`;
  const V = `${B}/videos/smoke-001`;
  assert.equal((await pedir('POST', `${B}/esteiras/16x9`, {
    autor: 'Samuel', confirmado: true, versao: 0, modo: 'autopilot', etapas: ['narracao', 'sincronia', 'publicacao'].map(id => ({ id, portao: id === 'publicacao' })),
  })).status, 200);
  assert.equal((await pedir('POST', `${V}/iniciar`, { formato: '16:9' })).corpo.formato, '16:9');

  // As chamadas que chegaram ao motor ficam registradas no projeto.json do próprio motor.
  const rodadas = async (): Promise<string[]> => {
    const id = (await pedir('GET', `${V}/manifesto`)).corpo.motor.projeto as string;
    assert.ok(id, 'o projeto do motor foi criado pela esteira');
    return (JSON.parse(await readFile(join(dadosMotor, 'projetos', id, 'projeto.json'), 'utf8')) as { rodadas?: string[] }).rodadas ?? [];
  };

  const primeira = await pedir('POST', `${V}/autopilot`, {});
  assert.equal(primeira.status, 200, JSON.stringify(primeira.corpo));
  assert.deepEqual(primeira.corpo.executadas.map((e: any) => [e.etapa, e.resultado]), [['narracao', 'executada'], ['sincronia', 'executada']]);
  assert.deepEqual(primeira.corpo.parou, { etapa: 'publicacao', motivo: 'publicacao_manual' });
  assert.deepEqual(await rodadas(), ['voz', 'tempos']);
  const manifesto = (await pedir('GET', `${V}/manifesto`)).corpo;
  assert.equal(manifesto.formato, '16:9');
  assert.equal(manifesto.motor.disponivel, true);
  assert.equal(manifesto.consistente, true, JSON.stringify(manifesto.divergencias));

  // Mesma entrada: o motor não é chamado de novo.
  const repetida = await pedir('POST', `${V}/autopilot`, {});
  assert.deepEqual(repetida.corpo.executadas, []);
  assert.deepEqual(await rodadas(), ['voz', 'tempos']);
  assert.equal((await pedir('POST', `${V}/etapas/narracao/rodar`, {})).corpo.resultado, 'pulada');
  assert.deepEqual(await rodadas(), ['voz', 'tempos']);

  // Reinício do motor: o estado do projeto e a retomada por hash sobrevivem.
  await morph.parar();
  await morph.iniciar();
  assert.equal((await pedir('GET', '/api/morph/saude')).corpo.estado, 'ligado');
  assert.equal((await pedir('POST', `${V}/etapas/sincronia/rodar`, {})).corpo.resultado, 'pulada');
  assert.deepEqual(await rodadas(), ['voz', 'tempos'], 'nada reexecutou depois do reinício');

  // Entrada nova: só a etapa afetada e o que depende dela voltam a rodar.
  const nova = await pedir('POST', `${V}/etapas/narracao/rodar`, { entrada: { velocidade: 0.9 } });
  assert.equal(nova.corpo.resultado, 'executada');
  assert.deepEqual(await rodadas(), ['voz', 'tempos', 'voz']);
  assert.equal((await pedir('GET', V)).corpo.passos.find((p: any) => p.id === 'sincronia').situacao, 'desatualizada');
  const refeita = await pedir('POST', `${V}/autopilot`, {});
  assert.deepEqual(refeita.corpo.executadas.map((e: any) => e.etapa), ['sincronia']);
  assert.deepEqual(await rodadas(), ['voz', 'tempos', 'voz', 'tempos']);
});
