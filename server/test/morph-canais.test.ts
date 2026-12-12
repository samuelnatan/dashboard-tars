import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ExecucaoFalsa } from '../src/morph/execucao-fake.js';

test('API do Channel Manager: criar, renomear mantendo links, vínculo YouTube separado e assistente pela Execution port', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'painel-canais-brain-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-canais-dados-'));
  const canais = join(brain, '02-projetos', 'CANAIS');
  // Canal legado (como o Jardim Vertical): só canal-dna.json e um episódio.
  const leg = join(canais, '04-jardim-teste');
  await mkdir(join(leg, 'canal'), { recursive: true });
  await writeFile(join(leg, 'canal', 'canal-dna.json'), JSON.stringify({ channel_id: 'jardim-teste', name: 'Jardim Teste', status: 'piloto' }));
  await mkdir(join(leg, 'episodios', 'e1'), { recursive: true });
  await writeFile(join(leg, 'episodios', 'e1', 'episodio.json'), JSON.stringify({ schema_version: 1, channel_id: 'jardim-teste', episode_id: 'jt-ep001', title: 'T' }));

  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = '4416';
  process.env.PAINEL_PUBLIC_URL = '';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'desligado';
  process.env.MORPH_EXECUCAO = 'fake';
  const { server, portaExecucao } = await import('../src/main.js');
  const fake = portaExecucao as ExecucaoFalsa;
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });
  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const host = '127.0.0.1:4416';
  const pedir = (metodo: string, path: string, corpo?: unknown) => new Promise<{ status: number; corpo: any }>((resolve, reject) => {
    const headers: Record<string, string> = { host };
    if (metodo === 'POST') Object.assign(headers, { 'x-painel': '1', origin: `http://${host}`, 'content-type': 'application/json' });
    const req = request({ host: '127.0.0.1', port: endereco.port, path, method: metodo, headers }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: JSON.parse(texto) }));
    });
    req.on('error', reject);
    req.end(corpo === undefined ? undefined : JSON.stringify(corpo));
  });
  const B = '/api/morph/canais';

  // Lista: o legado aparece como somente leitura.
  const l0 = (await pedir('GET', B)).corpo.canais;
  assert.deepEqual(l0.map((c: any) => [c.id, c.origem, c.somenteLeitura]), [['jardim-teste', 'legado', true]]);
  assert.equal((await pedir('POST', `${B}/jardim-teste/renomear`, { nome: 'Outro', versao: 0 })).status, 409);

  // Criação manual: id permanente, pasta numerada sem reaproveitar, arquivo no TARS-BRAIN.
  assert.equal((await pedir('POST', B, { nome: '../x' })).status, 400);
  assert.equal((await pedir('POST', B, { nome: 'Ok', perfil: { campo_inventado: 'x' } })).status, 400);
  assert.equal((await pedir('POST', B, { nome: 'Ok', idioma: 'xx_YY' })).status, 400);
  const criado = await pedir('POST', B, { nome: 'Horta Sem Segredo', idioma: 'pt-BR', perfil: { nicho: 'Hortas urbanas', formatos: ['16:9'], concorrentes: [' A ', ''] } });
  assert.equal(criado.status, 201);
  const c = criado.corpo;
  assert.equal(c.id, 'horta-sem-segredo');
  assert.deepEqual(c.perfil, { nicho: 'Hortas urbanas', formatos: ['16:9'], concorrentes: ['A'] });
  assert.equal(c.versao, 1);
  const arq = JSON.parse(await readFile(join(canais, '05-horta-sem-segredo', 'canal', 'canal.json'), 'utf8'));
  assert.equal(arq.contract, 'morph-canal');
  assert.equal(arq.channel_id, 'horta-sem-segredo');
  // Mesmo nome de novo: outro id, outra pasta, nada sobrescrito.
  const igual = (await pedir('POST', B, { nome: 'Horta sem segredo' })).corpo;
  assert.equal(igual.id, 'horta-sem-segredo-2');
  assert.equal(JSON.parse(await readFile(join(canais, '06-horta-sem-segredo-2', 'canal', 'canal.json'), 'utf8')).nome, 'Horta sem segredo');

  // O canal novo é visto também pela API de arquivos (OCE-60) pelo mesmo id.
  const arqs = (await pedir('GET', '/api/morph/arquivos/canais')).corpo.canais.map((x: any) => x.id);
  assert.ok(arqs.includes('horta-sem-segredo'));

  // Vínculo: conta que não passou pelo OAuth é recusada; com conta autorizada, vincula; unicidade; MORPH não cria conta.
  assert.equal((await pedir('POST', `${B}/horta-sem-segredo/vinculo-youtube`, { contaId: 'UC123' })).status, 404);
  const banco = new DatabaseSync(join(dados, 'painel.db'));
  banco.prepare('INSERT INTO youtube_channels(id,title,thumbnail,refresh,expiry) VALUES (?,?,?,?,?)').run('UC123', 'Canal Horta', null, 'x', 0);
  banco.close();
  const vinc = await pedir('POST', `${B}/horta-sem-segredo/vinculo-youtube`, { contaId: 'UC123' });
  assert.equal(vinc.status, 200);
  assert.deepEqual(vinc.corpo.vinculos.map((v: any) => [v.plataforma, v.contaId]), [['youtube', 'UC123']]);
  assert.equal((await pedir('POST', `${B}/horta-sem-segredo-2/vinculo-youtube`, { contaId: 'UC123' })).status, 409);
  assert.ok(!JSON.stringify(arq).includes('UC123'), 'o cadastro local não guarda conta externa');

  // Renomear: id, pasta, vínculo e links permanecem; versão otimista.
  assert.equal((await pedir('POST', `${B}/horta-sem-segredo/renomear`, { nome: 'Horta Fácil' })).status, 409, 'sem versão: recusado');
  const ren = await pedir('POST', `${B}/horta-sem-segredo/renomear`, { nome: 'Horta Fácil', versao: 1 });
  assert.equal(ren.status, 200);
  assert.equal(ren.corpo.id, 'horta-sem-segredo');
  assert.equal(ren.corpo.nome, 'Horta Fácil');
  assert.equal(ren.corpo.versao, 2);
  assert.deepEqual(ren.corpo.nomesAnteriores.map((n: any) => n.nome), ['Horta Sem Segredo']);
  assert.equal(ren.corpo.vinculos[0].contaId, 'UC123');
  assert.equal((await pedir('GET', `${B}/horta-sem-segredo`)).corpo.nome, 'Horta Fácil');
  assert.equal((await pedir('GET', '/api/morph/arquivos/canais/horta-sem-segredo/episodios')).status, 200, 'link da API de arquivos continua');
  assert.equal((await pedir('POST', `${B}/horta-sem-segredo/renomear`, { nome: 'Velho', versao: 1 })).status, 409, 'versão velha é recusada');
  const jsonDepois = JSON.parse(await readFile(join(canais, '05-horta-sem-segredo', 'canal', 'canal.json'), 'utf8'));
  assert.equal(jsonDepois.channel_id, 'horta-sem-segredo');

  // Atualização do perfil mescla campos; desvincular remove só a associação local.
  const att = await pedir('POST', `${B}/horta-sem-segredo/atualizar`, { versao: 2, etapa: 'ativo', perfil: { publico: 'Moradores de apartamento' } });
  assert.deepEqual([att.corpo.etapa, att.corpo.perfil.nicho, att.corpo.perfil.publico], ['ativo', 'Hortas urbanas', 'Moradores de apartamento']);
  assert.deepEqual((await pedir('POST', `${B}/horta-sem-segredo/vinculo-youtube/remover`, {})).corpo.vinculos, []);

  // Concorrência: atualizações com a mesma versão (só uma vence) e criações simultâneas do mesmo nome (identidades distintas).
  const base0 = (await pedir('GET', `${B}/horta-sem-segredo`)).corpo;
  const corridas = await Promise.all([1, 2, 3, 4, 5].map(i => pedir('POST', `${B}/horta-sem-segredo/atualizar`, { versao: base0.versao, perfil: { metas: `meta ${i}` } })));
  assert.deepEqual(corridas.map(r => r.status).sort(), [200, 409, 409, 409, 409]);
  assert.equal((await pedir('GET', `${B}/horta-sem-segredo`)).corpo.versao, base0.versao + 1);
  const criacoes = await Promise.all([1, 2, 3, 4, 5].map(() => pedir('POST', B, { nome: 'Canal Simultâneo' })));
  assert.deepEqual(criacoes.map(r => r.status), [201, 201, 201, 201, 201]);
  assert.equal(new Set(criacoes.map(r => r.corpo.id)).size, 5);

  // Assistente: Orca fora do ar -> erro explícito, nenhum rascunho.
  fake.indisponivel = true;
  const queda = await pedir('POST', `${B}/rascunhos`, { mensagem: 'Quero um canal de receitas' });
  assert.equal(queda.status, 503);
  assert.match(queda.corpo.erro, /Nada foi marcado como feito/);
  const contar = () => { const b = new DatabaseSync(join(dados, 'painel.db')); try { return (b.prepare('SELECT COUNT(*) AS n FROM morph_canal_rascunhos').get() as { n: number }).n; } finally { b.close(); } };
  assert.equal(contar(), 0, 'handoff recusado não deixa rascunho');
  fake.indisponivel = false;
  // Um agente rápido responde dentro do handoff: o rascunho já existe e a primeira resposta não se perde.
  let respostaRapida = 0;
  fake.aoRodar = async pedidoDeEtapa => {
    const rid0 = pedidoDeEtapa.handoff.ids[0]!;
    respostaRapida = (await pedir('POST', `${B}/rascunhos/${rid0}/perfil`, { nome: 'Receitas da Vó' })).status;
  };
  const ras = await pedir('POST', `${B}/rascunhos`, { mensagem: 'Quero um canal de receitas' });
  fake.aoRodar = null;
  assert.equal(respostaRapida, 200, 'o rascunho existia antes do handoff');
  assert.equal(ras.corpo.rascunho.nome, 'Receitas da Vó');
  assert.equal(ras.status, 202);
  const rid = ras.corpo.rascunho.id as string;
  assert.ok(fake.chamadas.some(x => x === `run:canal-${rid}:canal_assistente`));
  const semNome = (await pedir('POST', `${B}/rascunhos`, {})).corpo.rascunho.id;
  assert.equal((await pedir('POST', `${B}/rascunhos/${semNome}/confirmar`, { confirmar: true })).status, 400, 'sem nome o canal não nasce');
  assert.equal((await pedir('POST', `${B}/rascunhos/${rid}/perfil`, { perfil: { nicho: 'Culinária' } })).status, 200);
  assert.equal((await pedir('POST', `${B}/rascunhos/${rid}/confirmar`, {})).status, 400, 'confirmação explícita');
  assert.equal((await pedir('GET', B)).corpo.canais.some((x: any) => x.id === 'receitas-da-vo'), false, 'nada criado antes de confirmar');
  const conf = await pedir('POST', `${B}/rascunhos/${rid}/confirmar`, { confirmar: true });
  assert.equal(conf.status, 201);
  assert.equal(conf.corpo.id, 'receitas-da-vo');
  assert.equal((await pedir('POST', `${B}/rascunhos/${rid}/confirmar`, { confirmar: true })).status, 409, 'rascunho encerrado');
  assert.deepEqual((await pedir('GET', `${B}/receitas-da-vo`)).corpo.vinculos, [], 'canal criado pelo assistente não nasce com conta externa');
});
