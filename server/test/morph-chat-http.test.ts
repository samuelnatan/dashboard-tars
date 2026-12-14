import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { Chat } from '../src/morph/chat.js';
import { tratarChat } from '../src/morph/chat-rotas.js';
import { Conexoes } from '../src/morph/conexoes.js';
import { Execucao } from '../src/morph/execucao.js';
import { ExecucaoFalsa } from '../src/morph/execucao-fake.js';

const PORTA = '4441';
const handoff = { ids: [], caminhos: [], delta: 'Teste sintético', criterioDePronto: 'Concluir', limites: 'Sem trabalho real', destino: 'teste' };

type Resp = { status: number; corpo: any };
const cliente = (porta: number) => (metodo: string, path: string, corpo?: unknown) => new Promise<Resp>((resolve, reject) => {
  const headers: Record<string, string> = { host: `localhost:${PORTA}` };
  if (metodo !== 'GET') Object.assign(headers, { 'x-painel': '1', origin: `http://localhost:${PORTA}`, 'content-type': 'application/json' });
  const req = request({ host: 'localhost', port: porta, path, method: metodo, headers }, res => {
    let texto = ''; res.setEncoding('utf8'); res.on('data', c => { texto += c; });
    res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: JSON.parse(texto) }));
  });
  req.on('error', reject); req.end(corpo === undefined ? undefined : JSON.stringify(corpo));
});

test('chat HTTP no modo Orca: persiste conversa e referências e envia ao TARS só o que foi selecionado', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'painel-morph-chat-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-morph-chat-db-'));
  Object.assign(process.env, { BRAIN_ROOT: brain, PAINEL_DADOS: dados, PAINEL_PORTA: PORTA, PAINEL_PUBLIC_URL: '', PAINEL_REVIEW_TEST: '0', MORPH_MOTOR: 'fake', MORPH_EXECUCAO: 'fake', MORPH_CONEXOES: 'fake' });
  const { server, execucao, portaExecucao } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, 'localhost', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });
  const addr = server.address(); assert.ok(addr && typeof addr !== 'string');
  const pedir = cliente(addr.port);
  const porta = portaExecucao as ExecucaoFalsa;

  const estado = await pedir('GET', '/api/morph/chat/estado');
  assert.equal(estado.corpo.modo, 'orca');
  const conversa = (await pedir('POST', '/api/morph/chat/conversas', {})).corpo;
  assert.equal(conversa.titulo, 'Nova conversa');
  const url = `/api/morph/chat/conversas/${conversa.id}/mensagens`;
  const refs = [{ tipo: 'video', valor: 'ep-001' }, { tipo: 'cena', valor: '2', rotulo: 'Cena 2' }, { tipo: 'timecode', valor: '00:01:05.500' }];

  assert.equal((await pedir('POST', url, { texto: 'Ajuste', referencias: refs })).status, 400, 'sem confirmação explícita');
  assert.equal((await pedir('POST', url, { texto: 'Ajuste', referencias: [...refs, { tipo: 'segredo', valor: 'x' }], confirmado: true })).status, 400, 'tipo fora da lista');
  assert.equal((await pedir('POST', url, { texto: 'Ajuste', referencias: [{ tipo: 'cena', valor: '2' }], confirmado: true })).status, 409, 'sem vídeo selecionado');
  assert.equal((await pedir('POST', url, { texto: 'Ajuste', referencias: refs, confirmado: true })).status, 409, 'vídeo sem Item: não inventa Item');
  assert.equal(porta.contextos.length, 0);

  await execucao.run({ videoId: 'ep-001', etapa: 'chat-teste', titulo: 'Vídeo', handoff });
  const item = execucao.itemDoVideo('ep-001'); assert.ok(item);
  assert.equal((await pedir('POST', url, { texto: 'Ajuste', referencias: [...refs, { tipo: 'item', valor: String(item! + 1) }], confirmado: true })).status, 409, 'Item divergente do vídeo');

  const ok = await pedir('POST', url, {
    texto: 'Reduza o movimento desta cena', referencias: refs, confirmado: true,
    contexto: 'NAO-SELECIONADO-segredo', canal: 'canal-nao-selecionado', modelo: 'fable', disponiveis: [{ tipo: 'estilo', valor: 'nao-selecionado' }],
  });
  assert.equal(ok.status, 202, JSON.stringify(ok.corpo));
  assert.equal(ok.corpo.estado, 'enviada'); assert.equal(ok.corpo.item, item); assert.equal(ok.corpo.modelo, null);
  assert.equal(porta.contextos.length, 1);
  const enviado = porta.contextos[0]!;
  assert.equal(enviado.item, item); assert.equal(enviado.pergunta, 'Reduza o movimento desta cena');
  assert.deepEqual(JSON.parse(enviado.contexto), { origem: 'chat-contextual-morph', referencias: [{ tipo: 'video', valor: 'ep-001' }, { tipo: 'cena', valor: '2', rotulo: 'Cena 2' }, { tipo: 'timecode', valor: '00:01:05.500' }] });
  assert.ok(!/nao-selecionado|NAO-SELECIONADO|fable/i.test(enviado.contexto + enviado.pergunta), 'nada além das referências selecionadas chega ao TARS');

  const lido = (await pedir('GET', `/api/morph/chat/conversas/${conversa.id}`)).corpo;
  assert.equal(lido.mensagensLista.length, 1);
  assert.deepEqual(lido.referenciasAtuais, refs);
  assert.equal(lido.titulo, 'Reduza o movimento desta cena');
  assert.equal((await pedir('GET', '/api/morph/chat/conversas')).corpo.conversas[0].mensagens, 1);

  porta.indisponivel = true;
  const fora = await pedir('POST', url, { texto: 'De novo', referencias: [refs[0]], confirmado: true });
  assert.equal(fora.status, 503);
  const depois = (await pedir('GET', `/api/morph/chat/conversas/${conversa.id}`)).corpo;
  assert.equal(depois.mensagensLista.at(-1).estado, 'falhou', 'a falha fica visível no histórico');
  assert.equal((await pedir('GET', '/api/morph/chat/conversas/00000000-0000-0000-0000-000000000000')).status, 404);
});

test('chat HTTP no Standalone: só o preset configurado, sem chamar executor nem TARS', async t => {
  const db = new DatabaseSync(':memory:');
  const porta = new ExecucaoFalsa();
  const execucao = new Execucao(db, porta);
  const conexoes = new Conexoes(db, []);
  const chamados: unknown[] = [];
  let comExecutor = false;
  const chat = new Chat(db, execucao, conexoes, { modo: () => 'standalone', get executorStandalone() { return comExecutor ? async (p: unknown) => { chamados.push(p); } : undefined; } });
  const server = createServer((req, res) => {
    const json = (status: number, dados: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(dados)); };
    void tratarChat(chat, req, new URL(req.url ?? '/', 'http://x').pathname, json).then(tratou => { if (!tratou) json(404, {}); });
  });
  await new Promise<void>(resolve => server.listen(0, 'localhost', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const addr = server.address(); assert.ok(addr && typeof addr !== 'string');
  const pedir = cliente(addr.port);

  const estado = (await pedir('GET', '/api/morph/chat/estado')).corpo;
  assert.equal(estado.modo, 'standalone'); assert.equal(estado.respostaDisponivel, false); assert.match(estado.limite, /sem ser enviada/);
  const conversa = (await pedir('POST', '/api/morph/chat/conversas', { titulo: 'Standalone' })).corpo;
  const url = `/api/morph/chat/conversas/${conversa.id}/mensagens`;
  const corpo = { texto: 'Resuma', referencias: [{ tipo: 'canal', valor: 'canal-a' }, { tipo: 'etapa', valor: 'roteiro' }], confirmado: true, modelo: 'fable' };

  const sem = await pedir('POST', url, corpo);
  assert.equal(sem.status, 503); assert.equal(sem.corpo.codigo, 'STANDALONE_SEM_EXECUTOR_DE_CHAT');
  assert.equal(porta.contextos.length, 0, 'Standalone nunca fala com o TARS pelo chat');
  const hist = (await pedir('GET', `/api/morph/chat/conversas/${conversa.id}`)).corpo.mensagensLista;
  assert.equal(hist[0].estado, 'nao_enviada'); assert.equal(hist[0].modelo.modelo, 'opus', 'o modelo é o preset do roteiro, não o do corpo');

  comExecutor = true;
  const ok = await pedir('POST', url, corpo);
  assert.equal(ok.status, 202); assert.equal(ok.corpo.estado, 'enviada');
  assert.equal(chamados.length, 1);
  const c = chamados[0] as { modelo: { modelo: string }; referencias: unknown[] };
  assert.equal(c.modelo.modelo, 'opus'); assert.equal(c.referencias.length, 2);
  assert.equal(porta.contextos.length, 0);
});
