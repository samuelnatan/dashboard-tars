import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Linha } from '../src/fontes.js';
import { AdaptadorOrca, marcadorDoVideo, OrcaIndisponivel } from '../src/morph/execucao-orca.js';
import { ExecucaoFalsa } from '../src/morph/execucao-fake.js';
import { Execucao } from '../src/morph/execucao.js';
import { DatabaseSync } from 'node:sqlite';

const pedido = (extra: Record<string, unknown> = {}) => ({
  videoId: 'jvc-ep002', etapa: 'roteiro', titulo: 'Jardim EP02',
  handoff: { ids: ['jvc-ep002'], caminhos: ['episodios/V002/DOCS/ROTEIRO.md'], delta: 'Escrever o roteiro rev01', criterioDePronto: 'Roteiro aprovado no Review Center', limites: 'Sem publicar', destino: 'episodios/V002/DOCS' },
  ...extra,
});

test('API de execução com a Execution port fake: run, status, pergunta espelhada, resposta e cancelamento', async t => {
  const dados = await mkdtemp(join(tmpdir(), 'painel-execucao-'));
  process.env.BRAIN_ROOT = dados;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = '4414';
  process.env.PAINEL_PUBLIC_URL = '';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'desligado';
  process.env.MORPH_EXECUCAO = 'fake';
  const { server, portaExecucao } = await import('../src/main.js');
  const fake = portaExecucao as ExecucaoFalsa;
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(dados, { recursive: true, force: true }).catch(() => undefined);
  });
  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const pedir = (metodo: string, path: string, corpo?: unknown, host = '127.0.0.1:4414', escrita = true) => new Promise<{ status: number; corpo: any }>((resolve, reject) => {
    const dado = corpo === undefined ? undefined : JSON.stringify(corpo);
    const headers: Record<string, string> = { host };
    if (metodo === 'POST' && escrita) Object.assign(headers, { 'x-painel': '1', origin: `http://${host}`, 'content-type': 'application/json' });
    const req = request({ host: '127.0.0.1', port: endereco.port, path, method: metodo, headers }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: JSON.parse(texto) }));
    });
    req.on('error', reject);
    req.end(dado);
  });
  const base = '/api/morph/execucao';

  assert.equal((await pedir('GET', `${base}/capacidades`, undefined, 'example.test:4414')).status, 403);
  assert.equal((await pedir('GET', `${base}/capacidades`)).corpo.modo, 'orca');
  assert.equal((await pedir('POST', `${base}/execucoes`, pedido(), '127.0.0.1:4414', false)).status, 403, 'escrita sem cabeçalhos do painel é recusada');

  // Pedido inválido: nada chega à porta.
  for (const ruim of [pedido({ videoId: '../x' }), pedido({ etapa: 'Roteiro!' }), pedido({ handoff: { ...pedido().handoff, caminhos: ['../fora'] } }), pedido({ handoff: { ids: [] } })]) {
    assert.equal((await pedir('POST', `${base}/execucoes`, ruim)).status, 400);
  }
  assert.ok(!fake.chamadas.some(c => c.startsWith('run:')));

  // Pedidos concorrentes da mesma etapa: um único handoff, a mesma execução.
  const [p1, p2, p3] = await Promise.all([1, 2, 3].map(() => pedir('POST', `${base}/execucoes`, pedido({ videoId: 'jvc-concorrente' }))));
  assert.equal(new Set([p1!.corpo.ref.id, p2!.corpo.ref.id, p3!.corpo.ref.id]).size, 1);
  assert.equal(fake.chamadas.filter(c => c === 'run:jvc-concorrente:roteiro').length, 1);

  // run cria; repetir o pedido da mesma etapa reaproveita a execução (um Item por vídeo, sem duplicar).
  const criada = await pedir('POST', `${base}/execucoes`, pedido());
  assert.equal(criada.status, 202);
  assert.equal(criada.corpo.estado, 'na_fila');
  const id = criada.corpo.ref.id as string;
  assert.equal(typeof criada.corpo.item, 'number');
  const repetida = await pedir('POST', `${base}/execucoes`, pedido());
  assert.equal(repetida.corpo.ref.id, id);
  assert.equal(fake.chamadas.filter(c => c === 'run:jvc-ep002:roteiro').length, 1);
  const outraEtapa = await pedir('POST', `${base}/execucoes`, pedido({ etapa: 'voz' }));
  assert.equal(outraEtapa.corpo.item, criada.corpo.item, 'mesmo Item principal para o mesmo vídeo');

  assert.equal((await pedir('GET', `${base}/execucoes/${id}`)).corpo.estado, 'rodando');
  assert.equal((await pedir('GET', `${base}/execucoes/nao-existe`)).status, 404);

  // Pergunta de worker espelhada; resposta enviada e registrada; sem pergunta, recusa.
  assert.equal((await pedir('POST', `${base}/execucoes/${id}/resposta`, { decisao: 'Sim' })).status, 409);
  fake.pergunta = { texto: 'Aprova o roteiro?', opcoes: ['Sim', 'Não'] };
  const comPergunta = (await pedir('GET', `${base}/execucoes/${id}`)).corpo;
  assert.equal(comPergunta.estado, 'aguardando_resposta');
  assert.equal(comPergunta.pergunta.texto, 'Aprova o roteiro?');
  assert.deepEqual((await pedir('GET', `${base}/execucoes/${id}/decisoes`)).corpo.decisoes, [{ pergunta: 'Aprova o roteiro?', decisao: null }]);
  assert.equal((await pedir('POST', `${base}/execucoes/${id}/resposta`, { decisao: '' })).status, 400);
  assert.equal((await pedir('POST', `${base}/execucoes/${id}/resposta`, { decisao: 'Sim' })).status, 200);
  assert.ok(fake.chamadas.includes('answer:Sim'));
  assert.deepEqual((await pedir('GET', `${base}/execucoes/${id}/decisoes`)).corpo.decisoes, [{ pergunta: 'Aprova o roteiro?', decisao: 'Sim' }]);

  // Orca indisponível: erro explícito e nada marcado como feito.
  fake.indisponivel = true;
  const queda = await pedir('POST', `${base}/execucoes`, pedido({ videoId: 'jvc-ep003' }));
  assert.equal(queda.status, 503);
  assert.match(queda.corpo.erro, /Nada foi marcado como feito/);
  assert.equal((await pedir('POST', `${base}/execucoes/${id}/cancelamento`, { motivo: 'teste' })).status, 503);
  assert.notEqual((await pedir('GET', `${base}/execucoes/${id}`)).status, 200, 'status também falha explicitamente');
  fake.indisponivel = false;
  assert.equal((await pedir('GET', `${base}/execucoes/${id}`)).corpo.estado, 'rodando', 'o cancelamento que falhou não alterou o estado');
  const retry = await pedir('POST', `${base}/execucoes`, pedido({ videoId: 'jvc-ep003' }));
  assert.equal(retry.status, 202, 'a falha não deixou execução presa');

  // Cancelamento: o aceite do Orca não libera a etapa; só a confirmação do encerramento.
  const cancelando = await pedir('POST', `${base}/execucoes/${id}/cancelamento`, { motivo: 'desistência' });
  assert.equal(cancelando.corpo.estado, 'cancelando');
  assert.ok(fake.chamadas.includes('cancel:desistência'));
  assert.equal((await pedir('POST', `${base}/execucoes/${id}/cancelamento`, { motivo: 'de novo' })).status, 409);
  assert.equal((await pedir('GET', `${base}/execucoes/${id}`)).corpo.estado, 'cancelando', 'worker ainda rodando: segue cancelando');
  const reuso = await pedir('POST', `${base}/execucoes`, pedido());
  assert.equal(reuso.corpo.ref.id, id, 'nova execução da mesma etapa não é liberada antes da confirmação');
  assert.equal(fake.chamadas.filter(c => c === 'run:jvc-ep002:roteiro').length, 1);
  // Item fechado mas worker ainda vivo: segue cancelando e a etapa não é liberada.
  fake.estado = 'cancelada';
  fake.workers = [{ id: 'ctx_w', estado: 'running', encerrado: false }];
  assert.equal((await pedir('GET', `${base}/execucoes/${id}`)).corpo.estado, 'cancelando');
  assert.equal((await pedir('POST', `${base}/execucoes`, pedido())).corpo.ref.id, id);
  fake.workers = [{ id: 'ctx_w', estado: 'succeeded', encerrado: true }];
  assert.equal((await pedir('GET', `${base}/execucoes/${id}`)).corpo.estado, 'cancelada');
  fake.workers = [];
  const nova = await pedir('POST', `${base}/execucoes`, pedido());
  assert.notEqual(nova.corpo.ref.id, id, 'depois de confirmado, a etapa pode rodar de novo');
});

test('adaptador Orca: comandos montados a partir do CLI e descoberta por --help', async () => {
  const ajuda: Record<string, string> = {
    '--version': '1.4.287\n',
    'bot list --help': 'orca bot list\n\nUsage: orca bot list [--json]\n',
    'bot item list --help': 'Usage: orca bot item list [--bot <name>] [--all] [--link <ref>] [--limit <n>] [--cursor <c>]\n',
    'bot item show --help': 'Usage: orca bot item show <id> [--json]\n',
    'bot work list --help': 'Usage: orca bot work list [--bot <name>]\n',
    'orchestration send --help': 'Usage: orca orchestration send --subject <t> [--to x] [--item <n>] [--type <t>] [--body <t>]\n',
    'orchestration worker-show --help': 'Usage: orca orchestration worker-show --dispatch <id>\n',
    // worker-stop ausente: a capacidade precisa cair, nunca ser presumida.
  };
  const chamadas: string[][] = [];
  const cli = async (...args: string[]): Promise<Linha> => {
    chamadas.push(args);
    if (args[0] === 'bot' && args[1] === 'list') return { bots: [{ name: 'TARS', paused: false }] };
    if (args[1] === 'item' && args[2] === 'list') return { items: [{ number: 7, title: `MORPH — Jardim ${marcadorDoVideo('jvc-ep002')}`, status: 'in_progress' }] };
    if (args[1] === 'item' && args[2] === 'show') return { item: { number: 7, status: 'needs_you', question: { text: 'Aprova?', decisions: [{ replies: [{ label: 'Sim' }, { label: 'Não' }] }] }, links: [{ kind: 'dispatch', ref: 'ctx_a', latest: 'ctx_b' }] } };
    if (args[1] === 'worker-show') return { state: 'working' };
    return { messageId: 'msg_1' };
  };
  const texto = async (...args: string[]) => { const v = ajuda[args.join(' ')]; if (v === undefined) throw new Error('sem comando'); return v; };
  const orca = new AdaptadorOrca({ agenteCentral: 'TARS', cli, texto });

  const cap = await orca.capabilities();
  assert.equal(cap.disponivel, false);
  assert.equal(cap.comandos.find(c => c.comando === 'orchestration worker-stop')?.disponivel, false);
  assert.equal(cap.comandos.find(c => c.comando === 'orchestration send')?.disponivel, true);
  assert.deepEqual(cap.agenteCentral, { nome: 'TARS', encontrado: true, pausado: false });

  const ref = { id: 'x1', videoId: 'jvc-ep002', etapa: 'roteiro' };
  const r = await orca.run(pedido() as never, ref);
  assert.equal(r.item, 7);
  const envio = chamadas.find(c => c[1] === 'send')!;
  assert.deepEqual(envio.slice(0, 8), ['orchestration', 'send', '--to', 'bot:TARS', '--type', 'handoff', '--subject', 'MORPH roteiro — jvc-ep002']);
  assert.ok(envio.includes('--item') && envio.includes('7'));
  assert.match(envio[envio.indexOf('--body') + 1]!, /Pronto quando: Roteiro aprovado/);
  const contextual = await orca.contextualizar(7, '{"cena":2,"bloco":3}', 'Reduza o movimento');
  assert.deepEqual(contextual, { item: 7, mensagem: 'msg_1', cursor: null });
  assert.deepEqual(chamadas.at(-1), ['orchestration', 'send', '--to', 'bot:TARS', '--item', '7', '--type', 'handoff', '--subject', 'MORPH — pedido contextual', '--body', 'Pedido contextual do editor MORPH. Responda com uma sugestão; não inicie worker nem altere arquivos.\nContexto selecionado: {"cena":2,"bloco":3}\nPedido: Reduza o movimento']);

  const s = await orca.status(ref, 7);
  assert.equal(s.estado, 'aguardando_resposta');
  assert.deepEqual(s.pergunta, { texto: 'Aprova?', opcoes: ['Sim', 'Não'] });
  assert.deepEqual(s.workers, [{ id: 'ctx_b', estado: 'working', encerrado: null }]);

  // Itens em várias páginas: o marcador é achado além dos 100 mais recentes.
  const paginas = [
    { items: [{ number: 1, title: 'outro', status: 'done' }], nextCursor: 'p2' },
    { items: [{ number: 9, title: `MORPH — Antigo ${marcadorDoVideo('jvc-antigo')}`, status: 'in_progress' }], nextCursor: null },
  ];
  const pag = new AdaptadorOrca({ agenteCentral: 'TARS', texto, cli: async (...args) => { const i = args.includes('--cursor') ? 1 : 0; return paginas[i]!; } });
  assert.equal((await pag.itemDoVideo('jvc-antigo'))?.number, 9);

  // Paginação sem teto: 80 páginas e só então o Item; cursor repetido falha explicitamente em vez de dizer "não existe".
  let n = 0;
  const longa = new AdaptadorOrca({ agenteCentral: 'TARS', texto, cli: async () => {
    n++;
    return n < 80 ? { items: [], nextCursor: `c${n}` } : { items: [{ number: 3, title: `x ${marcadorDoVideo('jvc-fundo')}`, status: 'done' }], nextCursor: null };
  } });
  assert.equal((await longa.itemDoVideo('jvc-fundo'))?.number, 3);
  const laco = new AdaptadorOrca({ agenteCentral: 'TARS', texto, cli: async () => ({ items: [], nextCursor: 'igual' }) });
  await assert.rejects(laco.itemDoVideo('jvc-x'), OrcaIndisponivel);

  // Orca fora do ar: erro explícito.
  const fora = new AdaptadorOrca({ agenteCentral: 'TARS', cli: async () => { throw new Error('x'); }, texto: async () => { throw new Error('x'); } });
  await assert.rejects(fora.run(pedido() as never, ref), OrcaIndisponivel);
  const capFora = await fora.capabilities();
  assert.equal(capFora.disponivel, false);
  assert.equal(capFora.agenteCentral.encontrado, false);
});

test('migração do índice único: instalação com execuções abertas duplicadas não aborta e mantém só a mais recente', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE morph_execucoes (id TEXT PRIMARY KEY, video_id TEXT NOT NULL, etapa TEXT NOT NULL, titulo TEXT NOT NULL, item INTEGER, mensagem TEXT,
    estado TEXT NOT NULL, criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL)`);
  const ins = db.prepare('INSERT INTO morph_execucoes VALUES (?,?,?,?,?,?,?,?,?)');
  ins.run('a', 'v1', 'roteiro', 't', 1, 'm', 'rodando', '2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z');
  ins.run('b', 'v1', 'roteiro', 't', 1, 'm', 'aguardando_resposta', '2026-12-01T10:01:00Z', '2026-12-01T11:00:00Z');
  ins.run('c', 'v1', 'roteiro', 't', 1, 'm', 'na_fila', '2026-12-01T10:02:00Z', '2026-12-01T10:30:00Z');
  ins.run('d', 'v1', 'voz', 't', 1, 'm', 'rodando', '2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z');
  ins.run('e', 'v1', 'roteiro', 't', 1, 'm', 'cancelada', '2026-11-01T10:00:00Z', '2026-11-01T10:00:00Z');
  const execucao = new Execucao(db, new ExecucaoFalsa());
  assert.equal(execucao.duplicatasResolvidas, 2);
  const estados = Object.fromEntries((db.prepare('SELECT id, estado FROM morph_execucoes').all() as { id: string; estado: string }[]).map(r => [r.id, r.estado]));
  assert.deepEqual(estados, { a: 'falhou', b: 'aguardando_resposta', c: 'falhou', d: 'rodando', e: 'cancelada' });
  assert.equal(new Execucao(db, new ExecucaoFalsa()).duplicatasResolvidas, 0, 'idempotente na segunda inicialização');
  assert.throws(() => ins.run('f', 'v1', 'roteiro', 't', null, null, 'na_fila', 'x', 'x'), 'o índice passa a impedir novas duplicatas');
});
