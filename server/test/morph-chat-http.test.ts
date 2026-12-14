import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { Chat } from '../src/morph/chat.js';
import { tratarChat } from '../src/morph/chat-rotas.js';
import { Conexoes } from '../src/morph/conexoes.js';
import { Execucao, criarRoteadora } from '../src/morph/execucao.js';
import { ExecucaoFalsa } from '../src/morph/execucao-fake.js';
import { AdaptadorOrca } from '../src/morph/execucao-orca.js';
import { AdaptadorStandalone, type Lancador } from '../src/morph/standalone/adaptador.js';
import { CLIS, type CliDetectada } from '../src/morph/standalone/clis.js';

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

  // resposta ainda não chegou: a mensagem segue "enviada"
  const antes = (await pedir('POST', `/api/morph/chat/conversas/${conversa.id}/sincronizar`, {})).corpo;
  assert.equal(antes.mensagensLista[0].estado, 'enviada'); assert.deepEqual(antes.mensagensLista[0].respostas, []);
  const idMensagem = ok.corpo.id as string;
  assert.deepEqual(porta.correlacoes, [idMensagem], 'o marcador de correlação segue com o pedido');
  // comentários do TARS no Item: o que não cita o marcador deste pedido não é atribuído à conversa
  porta.comentarios.push({ id: 'e1', texto: 'comentário solto sobre outro assunto' }, { id: 'e2', texto: `[morph-chat:00000000-outra] resposta de outro pedido` });
  assert.equal((await pedir('POST', `/api/morph/chat/conversas/${conversa.id}/sincronizar`, {})).corpo.mensagensLista[0].respostas.length, 0);
  porta.comentarios.push({ id: 'e3', texto: `[morph-chat:${idMensagem}] Reduza a velocidade do zoom para 60%.` });
  const respondida = (await pedir('POST', `/api/morph/chat/conversas/${conversa.id}/sincronizar`, {})).corpo;
  assert.equal(respondida.mensagensLista[0].estado, 'respondida');
  assert.deepEqual(respondida.mensagensLista[0].respostas.map((r: { texto: string; origem: string }) => [r.origem, r.texto]), [['tars', 'Reduza a velocidade do zoom para 60%.']]);
  const repetida = (await pedir('POST', `/api/morph/chat/conversas/${conversa.id}/sincronizar`, {})).corpo;
  assert.equal(repetida.mensagensLista[0].respostas.length, 1, 'sincronizar é idempotente');
  assert.equal((await pedir('GET', `/api/morph/chat/conversas/${conversa.id}`)).corpo.mensagensLista[0].respostas[0].texto, 'Reduza a velocidade do zoom para 60%.', 'a resposta fica persistida');

  porta.indisponivel = true;
  const fora = await pedir('POST', url, { texto: 'De novo', referencias: [refs[0]], confirmado: true });
  assert.equal(fora.status, 503);
  const depois = (await pedir('GET', `/api/morph/chat/conversas/${conversa.id}`)).corpo;
  assert.equal(depois.mensagensLista.at(-1).estado, 'falhou', 'a falha fica visível no histórico');
  // enviada e sem resposta com o TARS fora do ar: a leitura devolve 503 e a mensagem continua pendente (nada é dado como respondido)
  porta.indisponivel = false;
  const pendente = await pedir('POST', url, { texto: 'Mais uma', referencias: [refs[0]], confirmado: true });
  assert.equal(pendente.status, 202);
  porta.indisponivel = true;
  const lendoFora = await pedir('POST', `/api/morph/chat/conversas/${conversa.id}/sincronizar`, {});
  assert.equal(lendoFora.status, 503);
  porta.indisponivel = false;
  assert.equal((await pedir('GET', `/api/morph/chat/conversas/${conversa.id}`)).corpo.mensagensLista.at(-1).estado, 'enviada');
  assert.equal((await pedir('GET', '/api/morph/chat/conversas/00000000-0000-0000-0000-000000000000')).status, 404);
});

const falsa = resolve('server', 'test', 'fixtures', 'cli-falsa.mjs');
const pronta = (): CliDetectada => ({ id: 'claude', nome: 'claude', instalado: true, executavel: 'claude.exe', versao: '1.0.0', flagsPresentes: [...CLIS.find(c => c.id === 'claude')!.flagsDeExecucao], prontaParaExecutar: true, loginOficial: 'claude login', login: 'nao_verificado' });
const esperar = async (cond: () => Promise<boolean>) => { const fim = Date.now() + 20_000; while (Date.now() < fim) { if (await cond()) return; await new Promise(r => setTimeout(r, 25)); } assert.fail('Condição não atendida a tempo.'); };
/** Marca o provedor "claude" como testado e com o modelo do preset padrão da engenharia (sonnet/high): preset verificado. */
const verificarPreset = (db: DatabaseSync) => db.prepare('INSERT INTO morph_conexoes_teste (provedor, testado_em, disponivel, autenticado, versao, aviso, modelos, esforcos) VALUES (?,?,?,?,?,?,?,?)')
  .run('claude', new Date().toISOString(), 1, 1, '1', null, JSON.stringify([{ id: 'sonnet', esforcos: ['high', 'medium'] }]), '[]');

async function montarStandalone(t: import('node:test').TestContext, opcoes: { executar: boolean; cli?: string; preset: boolean }) {
  const db = new DatabaseSync(':memory:');
  const dados = await mkdtemp(join(tmpdir(), 'painel-chat-standalone-'));
  const lancamentos: string[][] = [];
  const lancar: Lancador = (_exe, args, op) => { lancamentos.push(args); return spawn(process.execPath, [falsa, opcoes.cli ?? 'ok'], op); };
  const standalone = new AdaptadorStandalone({ dados, executar: opcoes.executar, detectar: async () => [pronta()], lancar, localizarExe: () => process.execPath });
  const orca = new ExecucaoFalsa();
  const roteadora = criarRoteadora(db, { MORPH_EXECUCAO: 'roteado' }, { orca, standalone });
  roteadora.modo.definir('standalone', 'teste');
  const execucao = new Execucao(db, roteadora);
  const conexoes = new Conexoes(db, []);
  if (opcoes.preset) verificarPreset(db);
  const chat = new Chat(db, execucao, conexoes, { modo: () => roteadora.modo.atual() });
  const server = createServer((req, res) => {
    const json = (status: number, d: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(d)); };
    void tratarChat(chat, req, new URL(req.url ?? '/', 'http://x').pathname, json).then(tratou => { if (!tratou) json(404, {}); });
  });
  await new Promise<void>(resolveListen => server.listen(0, 'localhost', resolveListen));
  t.after(async () => { await new Promise<void>(r => server.close(() => r())); await rm(dados, { recursive: true, force: true }).catch(() => undefined); });
  const addr = server.address(); assert.ok(addr && typeof addr !== 'string');
  const pedir = cliente(addr.port);
  const conversa = (await pedir('POST', '/api/morph/chat/conversas', { titulo: 'Standalone' })).corpo;
  return { pedir, orca, lancamentos, url: `/api/morph/chat/conversas/${conversa.id}/mensagens`, sync: `/api/morph/chat/conversas/${conversa.id}/sincronizar`, leitura: `/api/morph/chat/conversas/${conversa.id}` };
}
const corpoStandalone = { texto: 'Resuma a cena', referencias: [{ tipo: 'canal', valor: 'canal-a' }, { tipo: 'cena', valor: '2' }], confirmado: true, modelo: 'fable' };

test('chat Standalone: preset ausente/não verificado bloqueia sem chamar CLI nem TARS', async t => {
  const c = await montarStandalone(t, { executar: true, preset: false });
  const r = await c.pedir('POST', c.url, corpoStandalone);
  assert.equal(r.status, 409); assert.equal(r.corpo.codigo, 'PRESET_NAO_VERIFICADO');
  assert.equal(c.lancamentos.length, 0, 'nenhuma CLI foi lançada');
  assert.equal(c.orca.contextos.length, 0, 'nem o TARS recebeu algo');
  const m = (await c.pedir('GET', c.leitura)).corpo.mensagensLista[0];
  assert.equal(m.estado, 'nao_enviada'); assert.equal(m.modelo.verificado, false); assert.equal(m.modelo.modelo, 'sonnet', 'o modelo é o preset, nunca o "fable" do corpo');
  assert.equal((await c.pedir('GET', '/api/morph/chat/estado')).corpo.respostaDisponivel, true);
});

test('chat Standalone: resposta enviada e recebida pelo mesmo executor das etapas (CLI sintética), só com o preset verificado', async t => {
  const c = await montarStandalone(t, { executar: true, preset: true });
  const r = await c.pedir('POST', c.url, corpoStandalone);
  assert.equal(r.status, 202, JSON.stringify(r.corpo));
  assert.equal(r.corpo.estado, 'enviada'); assert.ok(r.corpo.execucaoId); assert.equal(r.corpo.modelo.verificado, true);
  assert.equal(c.orca.contextos.length, 0, 'Standalone não passa pelo TARS');
  await esperar(async () => (await c.pedir('POST', c.sync, {})).corpo.mensagensLista[0].estado === 'respondida');
  const m = (await c.pedir('GET', c.leitura)).corpo.mensagensLista[0];
  assert.equal(m.respostas.length, 1); assert.equal(m.respostas[0].origem, 'standalone');
  assert.match(m.respostas[0].texto, /^feito: Você executa a etapa "chat"/, 'a resposta é a saída completa da CLI');
  assert.equal((await c.pedir('POST', c.sync, {})).corpo.mensagensLista[0].respostas.length, 1, 'idempotente');
});

test('chat Standalone: execução real desligada e falha da CLI ficam explícitas (403/falhou), sem simular sucesso', async t => {
  const desligado = await montarStandalone(t, { executar: false, preset: true });
  const r = await desligado.pedir('POST', desligado.url, corpoStandalone);
  assert.equal(r.status, 403); assert.match(r.corpo.erro, /desligada/);
  assert.equal(desligado.lancamentos.length, 0);
  assert.equal((await desligado.pedir('GET', desligado.leitura)).corpo.mensagensLista[0].estado, 'falhou');
  assert.equal((await desligado.pedir('GET', '/api/morph/chat/estado')).corpo.respostaDisponivel, false);

  const quebrada = await montarStandalone(t, { executar: true, preset: true, cli: 'erro' });
  assert.equal((await quebrada.pedir('POST', quebrada.url, corpoStandalone)).status, 202);
  await esperar(async () => (await quebrada.pedir('POST', quebrada.sync, {})).corpo.mensagensLista[0].estado === 'falhou');
  const m = (await quebrada.pedir('GET', quebrada.leitura)).corpo.mensagensLista[0];
  assert.deepEqual(m.respostas, []); assert.match(m.detalhe, /código 2/);
});

test('chat Standalone: nova mensagem durante resposta em andamento não reaproveita a execução aberta', async t => {
  const c = await montarStandalone(t, { executar: true, preset: true, cli: 'lento' });
  assert.equal((await c.pedir('POST', c.url, corpoStandalone)).status, 202);
  const segunda = await c.pedir('POST', c.url, { ...corpoStandalone, texto: 'Outra' });
  assert.equal(segunda.status, 409); assert.equal(segunda.corpo.codigo, 'RESPOSTA_EM_ANDAMENTO');
  assert.equal((await c.pedir('GET', c.leitura)).corpo.mensagensLista.length, 1, 'a segunda não foi gravada como enviada');
});

test('AdaptadorOrca lê a resposta do TARS só de comentários do bot dono do Item, depois do cursor e com o marcador do pedido', async () => {
  const chamadas: string[][] = [];
  const dono = { botId: 'bot-tars' };
  const ev = (id: string, ator: unknown, text: string, kind = 'commented') => ({ id, kind, actor: ator, data: { text }, at: 1_800_000_000_000 });
  const cli = (async (...args: string[]) => {
    chamadas.push(args);
    if (args.includes('--after') && args[args.indexOf('--after') + 1] === 'e10') {
      return { item: { owner: dono, lastEventId: 'e14' }, events: [ev('e11', { kind: 'bot', botId: 'bot-tars' }, 'sem marcador'), ev('e12', { kind: 'bot', botId: 'outro-bot' }, '[morph-chat:m1] de outro bot'), ev('e13', { kind: 'user' }, '[morph-chat:m1] de pessoa')], nextCursor: 'e13' };
    }
    if (args.includes('--after') && args[args.indexOf('--after') + 1] === 'e13') return { item: { owner: dono }, events: [ev('e14', { kind: 'bot', botId: 'bot-tars' }, '[morph-chat:m1]  Resposta certa.')] };
    return { item: { owner: dono, lastEventId: 'e10' }, events: [] };
  }) as never;
  const orca = new AdaptadorOrca({ agenteCentral: 'TARS', cli });
  const env = await orca.contextualizar(5, '{}', 'pergunta', 'm1');
  assert.equal(env.cursor, 'e10', 'o cursor é o último evento do Item antes do envio');
  const envio = chamadas.find(a => a[0] === 'orchestration')!;
  assert.match(envio[envio.indexOf('--body') + 1]!, /comece com \[morph-chat:m1\]/);
  const r = await orca.respostasContextuais(5, 'e10', 'm1');
  assert.deepEqual(r.map(x => [x.id, x.texto]), [['e14', 'Resposta certa.']]);
  assert.ok(chamadas.every(a => a[0] !== 'orchestration' || a === envio), 'a leitura não envia nada');
});
