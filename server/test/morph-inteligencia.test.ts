import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ClienteYouTubeFalso } from '../src/morph/inteligencia-fake.js';

/** Percorre a resposta inteira: todo objeto com `proveniencia` precisa de fonte e, conforme o rótulo, data de leitura ou motivo. */
function conferirProveniencia(no: unknown, caminho = '$'): number {
  if (Array.isArray(no)) return no.reduce<number>((n, x, i) => n + conferirProveniencia(x, `${caminho}[${i}]`), 0);
  if (!no || typeof no !== 'object') return 0;
  const o = no as Record<string, unknown>;
  let achados = 0;
  if ('proveniencia' in o) {
    achados++;
    assert.ok(['real', 'indisponivel', 'estimativa'].includes(o.proveniencia as string), `${caminho}: rótulo inválido`);
    assert.ok(typeof o.fonte === 'string' && o.fonte, `${caminho}: sem fonte`);
    if (o.proveniencia === 'indisponivel') {
      assert.equal(o.valor, null, `${caminho}: indisponível não carrega número`);
      assert.ok(typeof o.motivo === 'string' && o.motivo, `${caminho}: indisponível sem motivo`);
    } else {
      assert.ok(typeof o.lidoEm === 'string' && !Number.isNaN(Date.parse(o.lidoEm as string)), `${caminho}: sem hora de leitura`);
      assert.notEqual(o.valor, null, `${caminho}: rótulo ${String(o.proveniencia)} sem valor`);
    }
  }
  for (const [k, v] of Object.entries(o)) achados += conferirProveniencia(v, `${caminho}.${k}`);
  return achados;
}

test('Channel Intelligence: proveniência em toda métrica, cache, orçamento de cota e somente leitura (cliente do YouTube falso)', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'painel-intel-brain-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-intel-dados-'));
  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = '4419';
  process.env.PAINEL_PUBLIC_URL = '';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'desligado';
  process.env.MORPH_EXECUCAO = 'fake';
  process.env.MORPH_INTELIGENCIA = 'fake';
  process.env.MORPH_YT_ORCAMENTO = '4';
  process.env.MORPH_YT_CACHE_MS = '600000';
  const { server, clienteYouTubeFalso } = await import('../src/main.js');
  const fake = clienteYouTubeFalso as ClienteYouTubeFalso;
  assert.ok(fake);
  await new Promise<void>(resolve => server.listen(0, 'localhost', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });
  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const host = 'localhost:4419';
  const pedir = (metodo: string, path: string, corpo?: unknown) => new Promise<{ status: number; corpo: any }>((resolve, reject) => {
    const headers: Record<string, string> = { host };
    if (metodo !== 'GET') Object.assign(headers, { 'x-painel': '1', origin: `http://${host}`, 'content-type': 'application/json' });
    const req = request({ host: 'localhost', port: endereco.port, path, method: metodo, headers }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: JSON.parse(texto) }));
    });
    req.on('error', reject);
    req.end(corpo === undefined ? undefined : JSON.stringify(corpo));
  });
  const I = '/api/morph/inteligencia';

  // Canal com perfil local e um episódio no TARS-BRAIN.
  const criado = await pedir('POST', '/api/morph/canais', { nome: 'Canal Intel', perfil: { produtos_vinculados: ['Curso X'], concorrentes: ['Concorrente por nome', 'UC' + 'a'.repeat(22)] } });
  assert.equal(criado.status, 201, JSON.stringify(criado.corpo));
  const id: string = criado.corpo.id;
  const pastas = await readdir(join(brain, '02-projetos', 'CANAIS'));
  assert.equal(pastas.length, 1);
  const ep = join(brain, '02-projetos', 'CANAIS', pastas[0]!, 'episodios', 'e1');
  await mkdir(ep, { recursive: true });
  await writeFile(join(ep, 'episodio.json'), JSON.stringify({ schema_version: 1, channel_id: id, episode_id: 'ci-ep001', title: 'Primeiro', production_status: 'roteiro', publication: { status: 'agendado', date: '2030-01-02', url: null } }));

  // Sem vínculo: nada é lido e nada é inventado.
  const sem = await pedir('GET', `${I}/canais/${id}/youtube`);
  assert.equal(sem.status, 200);
  assert.equal(sem.corpo.vinculado, false);
  assert.equal(sem.corpo.youtube, null);
  assert.equal(fake.chamadas.canal, 0);

  // Conta já autorizada (linha que o OAuth oficial gravaria) e vínculo pela API existente.
  const bd = new DatabaseSync(join(dados, 'painel.db'));
  bd.prepare('INSERT INTO youtube_channels(id,title,thumbnail,refresh,expiry) VALUES(?,?,?,?,?)').run('UCconta', 'Conta Teste', null, 'x', 0);
  bd.close();
  assert.equal((await pedir('POST', `/api/morph/canais/${id}/vinculo-youtube`, { contaId: 'UCconta' })).status, 200);

  let marcadores = 0;
  // 1ª leitura chama a API (1 unidade); 2ª dentro da janela vem do cache e não chama.
  const a = await pedir('GET', `${I}/canais/${id}/youtube`);
  assert.equal(a.corpo.youtube.inscritos.proveniencia, 'real');
  assert.equal(a.corpo.youtube.inscritos.valor, 1200);
  assert.equal(a.corpo.youtube.inscritos.emCache, undefined);
  assert.equal(fake.chamadas.canal, 1);
  marcadores += conferirProveniencia(a.corpo);
  const b = await pedir('GET', `${I}/canais/${id}/youtube`);
  assert.equal(fake.chamadas.canal, 1, 'segunda leitura na janela não chama a API');
  assert.equal(b.corpo.youtube.inscritos.emCache, true);
  assert.equal(b.corpo.youtube.inscritos.lidoEm, a.corpo.youtube.inscritos.lidoEm);
  marcadores += conferirProveniencia(b.corpo);

  // Vídeos (2 unidades): derivado é estimativa; campo que o vídeo oculta é indisponível.
  const v = await pedir('GET', `${I}/canais/${id}/videos`);
  assert.equal(fake.chamadas.videos, 1);
  assert.equal(v.corpo.videos[0].visualizacoes.proveniencia, 'real');
  assert.equal(v.corpo.videos[0].visualizacoesPorDia.proveniencia, 'estimativa');
  assert.equal(v.corpo.videos[0].comentarios.proveniencia, 'indisponivel');
  marcadores += conferirProveniencia(v.corpo);

  // Analytics sem o escopo na autorização atual: tudo indisponível, sem pedir autorização.
  const an = await pedir('GET', `${I}/canais/${id}/analytics`);
  for (const m of Object.values(an.corpo.metricas) as any[]) {
    assert.equal(m.proveniencia, 'indisponivel');
    assert.match(m.motivo, /Analytics/);
  }
  marcadores += conferirProveniencia(an.corpo);

  // Orçamento (4) gasto: 1 + 2 + 1. Atualização forçada sem cota cai no cache, com a data da leitura e aviso.
  assert.deepEqual((await pedir('GET', `${I}/orcamento`)).corpo.restantes, 0);
  const forcada = await pedir('GET', `${I}/canais/${id}/youtube?atualizar=1`);
  assert.equal(fake.chamadas.canal, 1);
  assert.equal(forcada.corpo.youtube.inscritos.proveniencia, 'real');
  assert.equal(forcada.corpo.youtube.inscritos.emCache, true);
  assert.match(forcada.corpo.youtube.inscritos.motivo, /cache|esgotada/);
  marcadores += conferirProveniencia(forcada.corpo);
  // Sem cache e sem cota: indisponível (nunca número).
  const vSem = await pedir('GET', `${I}/canais/${id}/videos?max=5`);
  assert.equal(fake.chamadas.videos, 1);
  assert.deepEqual(vSem.corpo.videos, []);
  assert.equal(vSem.corpo.leitura.proveniencia, 'indisponivel');
  assert.match(vSem.corpo.leitura.motivo, /esgotado/);
  marcadores += conferirProveniencia(vSem.corpo);
  assert.equal((await pedir('GET', `${I}/orcamento`)).corpo.usadas, 4);

  // Concorrentes: nome não vira busca; ID só é lido sob pedido (e aqui a cota acabou).
  const conc = await pedir('GET', `${I}/canais/${id}/concorrentes`);
  assert.equal(conc.corpo.concorrentes.length, 2);
  for (const c of conc.corpo.concorrentes) assert.equal(c.inscritos.proveniencia, 'indisponivel');
  const concPedido = await pedir('GET', `${I}/canais/${id}/concorrentes?consultar=1`);
  assert.equal(concPedido.corpo.concorrentes[1].inscritos.proveniencia, 'indisponivel');
  assert.match(concPedido.corpo.concorrentes[1].inscritos.motivo, /esgotado/);
  assert.equal(fake.chamadas.canal, 1);
  marcadores += conferirProveniencia(conc.corpo) + conferirProveniencia(concPedido.corpo);

  // Instagram e TikTok: só API oficial; sem ela, indisponível e nenhuma chamada.
  const pl = (await pedir('GET', `${I}/plataformas`)).corpo.plataformas;
  assert.deepEqual(pl.map((p: any) => [p.plataforma, p.proveniencia]), [['youtube', 'real'], ['instagram', 'indisponivel'], ['tiktok', 'indisponivel']]);

  // Produtos vêm do cadastro; vendas só com integração autorizada.
  const pr = await pedir('GET', `${I}/canais/${id}/produtos`);
  assert.deepEqual(pr.corpo.produtosVinculados, ['Curso X']);
  assert.equal(pr.corpo.vendas.proveniencia, 'indisponivel');
  marcadores += conferirProveniencia(pr.corpo);

  // Calendário a partir do que já existe no TARS-BRAIN e do backlog versionado.
  const cal = await pedir('GET', `${I}/canais/${id}/calendario`);
  assert.equal(cal.corpo.episodios[0].episodioId, 'ci-ep001');
  assert.equal(cal.corpo.episodios[0].publicacao.data, '2030-01-02');
  assert.match(cal.corpo.episodios[0].fonte, /TARS-BRAIN/);

  assert.ok(marcadores >= 15, `métricas conferidas: ${marcadores}`);

  // Somente leitura e canal inexistente.
  assert.equal((await pedir('POST', `${I}/canais/${id}/youtube`, {})).status, 405);
  assert.equal((await pedir('GET', `${I}/canais/nao-existe/youtube`)).status, 404);
  assert.equal(Object.getOwnPropertyNames(Object.getPrototypeOf(fake)).filter(n => /upload|insert|update|delete|set|write/i.test(n)).length, 0);
});

// Leitura real opcional: só roda com variável explícita e uma conta JÁ autorizada no Dashboard. Nunca em CI.
test('Channel Intelligence: leitura real opcional do YouTube (MORPH_YT_REAL_CONTA)', { skip: !process.env.MORPH_YT_REAL_CONTA }, async () => {
  const { YouTube } = await import('../src/youtube.js');
  const { ClienteYouTubeReal } = await import('../src/morph/inteligencia-youtube.js');
  const dados = process.env.PAINEL_DADOS_REAL;
  assert.ok(dados, 'defina PAINEL_DADOS_REAL com a pasta de dados do Dashboard');
  const bd = new DatabaseSync(join(dados, 'painel.db'));
  const cliente = new ClienteYouTubeReal(new YouTube(bd));
  const canal = await cliente.canal(process.env.MORPH_YT_REAL_CONTA!);
  assert.ok(canal.titulo);
});
