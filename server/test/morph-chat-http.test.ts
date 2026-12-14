import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, request, type IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { Chat } from '../src/morph/chat.js';
import { tratarChat } from '../src/morph/chat-rotas.js';
import { Conexoes } from '../src/morph/conexoes.js';
import { Execucao, ExecucaoErro, criarRoteadora, validarPedido } from '../src/morph/execucao.js';
import { ExecucaoFalsa } from '../src/morph/execucao-fake.js';
import { AdaptadorOrca } from '../src/morph/execucao-orca.js';
import { AdaptadorStandalone, type Lancador } from '../src/morph/standalone/adaptador.js';
import { CLIS, type CliDetectada, type CliId } from '../src/morph/standalone/clis.js';

const PORTA = '4441';
const PUBLICO = 'painel-teste.example.ts.net';
const handoff = { ids: [], caminhos: [], delta: 'Teste sintético', criterioDePronto: 'Concluir', limites: 'Sem trabalho real', destino: 'teste' };

type Resp = { status: number; corpo: any };
/** `como`: identidade do Tailscale Serve (só vale na origem pública); `!nome` forja o cabeçalho na origem local (deve ser ignorado). */
const cliente = (porta: number, hostLocal: string, publico: boolean) => (metodo: string, path: string, corpo?: unknown, como?: string) => new Promise<Resp>((resolve, reject) => {
  const usarPublico = publico && Boolean(como && !como.startsWith('!'));
  const host = usarPublico ? PUBLICO : hostLocal;
  const headers: Record<string, string> = { host };
  if (como) headers['tailscale-user-login'] = como.replace(/^!/, ''), headers['x-identidade'] = como.replace(/^!/, '');
  if (metodo !== 'GET') Object.assign(headers, { 'x-painel': '1', origin: usarPublico ? `https://${PUBLICO}` : `http://${host}`, 'content-type': 'application/json' });
  const req = request({ host: 'localhost', port: porta, path, method: metodo, headers }, res => {
    let texto = ''; res.setEncoding('utf8'); res.on('data', c => { texto += c; });
    res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: JSON.parse(texto) }));
  });
  req.on('error', reject); req.end(corpo === undefined ? undefined : JSON.stringify(corpo));
});

const A = 'aprovador-a';
const refs = [{ tipo: 'video', valor: 'ep-001' }, { tipo: 'cena', valor: '2', rotulo: 'Cena 2' }, { tipo: 'timecode', valor: '00:01:05.500' }];
const esperar = async (cond: () => Promise<boolean>) => { const fim = Date.now() + 20_000; while (Date.now() < fim) { if (await cond()) return; await new Promise(r => setTimeout(r, 25)); } assert.fail('Condição não atendida a tempo.'); };

test('chat HTTP no modo Orca: identidade, aprovação server-side, envio único, resposta e falhas', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'painel-morph-chat-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-morph-chat-db-'));
  Object.assign(process.env, { BRAIN_ROOT: brain, PAINEL_DADOS: dados, PAINEL_PORTA: PORTA, PAINEL_PUBLIC_URL: `https://${PUBLICO}`, PAINEL_REVIEW_TEST: '0', MORPH_MOTOR: 'fake', MORPH_EXECUCAO: 'fake', MORPH_CONEXOES: 'fake', MORPH_APROVADORES: `${A}, aprovador-b` });
  const { server, execucao, portaExecucao } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, 'localhost', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });
  const addr = server.address(); assert.ok(addr && typeof addr !== 'string');
  const pedir = cliente(addr.port, `localhost:${PORTA}`, true);
  const porta = portaExecucao as ExecucaoFalsa;
  const base = '/api/morph/chat';

  // --- identidade: leitura E escrita fecham sem identidade autenticada, e o cabeçalho forjado em origem local não vale
  for (const [m, p, c] of [['GET', `${base}/estado`], ['GET', `${base}/conversas`], ['POST', `${base}/conversas`, {}], ['GET', `${base}/conversas/00000000-0000-0000-0000-000000000000`],
    ['POST', `${base}/conversas/00000000-0000-0000-0000-000000000000/mensagens`, { texto: 'x' }], ['POST', `${base}/conversas/00000000-0000-0000-0000-000000000000/mensagens/00000000-0000-0000-0000-000000000000/aprovacao`, { confirmado: true }],
    ['POST', `${base}/conversas/00000000-0000-0000-0000-000000000000/sincronizar`, {}]] as [string, string, unknown?][]) {
    for (const como of [undefined, '!forjado', '!' + A]) {
      const r = await pedir(m, p, c, como);
      assert.equal(r.status, 403, `${m} ${p} (${como ?? 'sem identidade'})`); assert.equal(r.corpo.codigo, 'IDENTIDADE_NAO_AUTENTICADA');
    }
    assert.equal((await pedir(m, p, c, 'estranho')).corpo.codigo, 'APROVADOR_NAO_AUTORIZADO', 'autenticado, mas fora da lista de aprovadores');
  }
  const antes = process.env.MORPH_APROVADORES; process.env.MORPH_APROVADORES = '';
  const semLista = await pedir('GET', `${base}/conversas`, undefined, A);
  assert.equal(semLista.status, 503); assert.equal(semLista.corpo.codigo, 'SEM_APROVADOR_CONFIGURADO', 'sem aprovadores configurados, falha fechada');
  process.env.MORPH_APROVADORES = antes;
  assert.equal((await pedir('GET', `${base}/estado`, undefined, A)).corpo.modo, 'orca');

  const conversa = (await pedir('POST', `${base}/conversas`, {}, A)).corpo;
  const url = `${base}/conversas/${conversa.id}/mensagens`;
  await execucao.run({ videoId: 'ep-001', etapa: 'chat-teste', titulo: 'Vídeo', handoff });
  const item = execucao.itemDoVideo('ep-001'); assert.ok(item);

  // --- rascunho não envia nada; operationId torna o retry idempotente
  const op = 'op-0001-rascunho';
  const r1 = await pedir('POST', url, { texto: 'Reduza o movimento desta cena', referencias: refs, operationId: op, contexto: 'NAO-SELECIONADO-segredo', modelo: 'fable' }, A);
  assert.equal(r1.status, 201, JSON.stringify(r1.corpo)); assert.equal(r1.corpo.estado, 'aguardando_aprovacao'); assert.equal(r1.corpo.solicitadoPor, A);
  assert.equal(porta.contextos.length, 0, 'o rascunho nunca despacha');
  const r2 = await pedir('POST', url, { texto: 'Reduza o movimento desta cena', referencias: refs, operationId: op }, A);
  assert.equal(r2.corpo.id, r1.corpo.id, 'mesmo operationId = mesmo rascunho');
  assert.equal((await pedir('POST', url, { texto: 'Outro texto', referencias: refs, operationId: op }, A)).corpo.codigo, 'OPERACAO_REUSADA');
  assert.equal((await pedir('GET', `${base}/conversas/${conversa.id}`, undefined, A)).corpo.mensagensLista.length, 1);
  assert.equal((await pedir('POST', url, { texto: 'x', referencias: [{ tipo: 'segredo', valor: 'x' }] }, A)).status, 400, 'tipo fora da lista');
  const apr = `${url}/${r1.corpo.id}/aprovacao`;

  // --- aprovação ausente/errada: nada é despachado
  assert.equal((await pedir('POST', apr, { hash: r1.corpo.hash }, A)).corpo.codigo, 'SEM_CONFIRMACAO');
  assert.equal((await pedir('POST', apr, { hash: 'errado', confirmado: true }, A)).corpo.codigo, 'HASH_DIVERGENTE');
  assert.equal((await pedir('POST', apr, { hash: r1.corpo.hash, confirmado: true, aprovadoPor: 'aprovador-b' }, A)).corpo.codigo, 'IDENTIDADE_DIVERGENTE');
  assert.equal((await pedir('POST', apr, { hash: r1.corpo.hash, confirmado: true }, 'estranho')).corpo.codigo, 'APROVADOR_NAO_AUTORIZADO');
  assert.equal((await pedir('POST', apr, { hash: r1.corpo.hash, confirmado: true })).status, 403);
  assert.equal(porta.contextos.length, 0, 'sem aprovação válida nada chega ao TARS');

  // --- retry concorrente: um único despacho ao TARS, mesmo com várias aprovações simultâneas
  let liberar!: () => void;
  const segurado = new Promise<void>(res => { liberar = res; });
  porta.aoContextualizar = () => segurado;
  const corpoAprovacao = { hash: r1.corpo.hash, confirmado: true };
  const simultaneas = Promise.all([1, 2, 3, 4].map(() => pedir('POST', apr, corpoAprovacao, A)));
  await esperar(async () => (await pedir('GET', `${base}/conversas/${conversa.id}`, undefined, A)).corpo.mensagensLista[0].estado === 'despachando');
  assert.equal((await pedir('GET', `${base}/conversas/${conversa.id}`, undefined, A)).corpo.mensagensLista[0].estadoDespacho, 'claimed', 'claim persistido antes do transporte');
  const durante = await pedir('POST', apr, corpoAprovacao, 'aprovador-b');
  assert.equal(durante.status, 409); assert.equal(durante.corpo.codigo, 'DESPACHO_EM_ANDAMENTO');
  liberar(); porta.aoContextualizar = null;
  const resultados = await simultaneas;
  assert.deepEqual(resultados.map(r => r.status).sort(), [202, 409, 409, 409], JSON.stringify(resultados.map(r => r.corpo.codigo ?? r.corpo.estado)));
  assert.equal(porta.contextos.length, 1, 'exatamente um despacho');
  assert.equal(porta.correlacoes.length, 1);
  const retry = await pedir('POST', apr, corpoAprovacao, A);
  assert.equal(retry.status, 202); assert.equal(retry.corpo.estado, 'enviada'); assert.equal(porta.contextos.length, 1, 'retry depois do envio é idempotente');
  assert.equal(retry.corpo.estadoDespacho, 'sent'); assert.equal(retry.corpo.reciboDespacho, `msg-contexto-${item}`, 'recibo de transporte armazenado, sem alegar idempotência no receptor');
  const ok = retry.corpo;
  assert.equal(ok.item, item); assert.equal(ok.aprovadoPor, A); assert.equal(ok.modelo, null);
  const enviado = porta.contextos[0]!;
  assert.equal(enviado.item, item); assert.equal(enviado.pergunta, 'Reduza o movimento desta cena');
  assert.deepEqual(JSON.parse(enviado.contexto), { origem: 'chat-contextual-morph', referencias: [{ tipo: 'video', valor: 'ep-001' }, { tipo: 'cena', valor: '2', rotulo: 'Cena 2' }, { tipo: 'timecode', valor: '00:01:05.500' }] });
  assert.ok(!/nao-selecionado|NAO-SELECIONADO|fable/i.test(enviado.contexto + enviado.pergunta));

  // --- resposta recebida (só com o marcador deste pedido)
  assert.deepEqual(porta.correlacoes, [ok.id]);
  porta.comentarios.push({ id: 'e1', texto: 'comentário solto' }, { id: 'e3', texto: `[morph-chat:${ok.id}] Reduza a velocidade do zoom para 60%.` });
  const respondida = (await pedir('POST', `${base}/conversas/${conversa.id}/sincronizar`, {}, A)).corpo;
  assert.equal(respondida.mensagensLista[0].estado, 'respondida');
  assert.equal(respondida.mensagensLista[0].estadoDespacho, 'acknowledged');
  assert.deepEqual(respondida.mensagensLista[0].respostas.map((r: { texto: string; origem: string }) => [r.origem, r.texto]), [['tars', 'Reduza a velocidade do zoom para 60%.']]);
  assert.equal((await pedir('POST', `${base}/conversas/${conversa.id}/sincronizar`, {}, A)).corpo.mensagensLista[0].respostas.length, 1, 'idempotente');

  // --- Falha de transporte: estado explicitamente incerto e nenhum reenvio automático
  const r3 = await pedir('POST', url, { texto: 'Outra', referencias: [refs[0]], operationId: 'op-0002-falha' }, A);
  porta.indisponivel = true;
  const falha = await pedir('POST', `${url}/${r3.corpo.id}/aprovacao`, { hash: r3.corpo.hash, confirmado: true }, A);
  assert.equal(falha.status, 503);
  const incerta = (await pedir('GET', `${base}/conversas/${conversa.id}`, undefined, A)).corpo.mensagensLista.at(-1);
  assert.equal(incerta.estado, 'incerta'); assert.equal(incerta.estadoDespacho, 'ambiguous');
  porta.indisponivel = false;
  const total = porta.contextos.length;
  const tentarDeNovo = await pedir('POST', `${url}/${r3.corpo.id}/aprovacao`, { hash: r3.corpo.hash, confirmado: true }, A);
  assert.equal(tentarDeNovo.status, 409); assert.equal(tentarDeNovo.corpo.codigo, 'DESPACHO_INCERTO');
  assert.equal(porta.contextos.length, total, 'a mensagem que falhou pode ter chegado: não há reenvio automático');
  const r4 = await pedir('POST', url, { texto: 'Mais uma', referencias: [refs[0]] }, A);
  const aprovada = await pedir('POST', `${url}/${r4.corpo.id}/aprovacao`, { hash: r4.corpo.hash, confirmado: true }, A);
  assert.equal(aprovada.status, 202);
  porta.indisponivel = true;
  assert.equal((await pedir('POST', `${base}/conversas/${conversa.id}/sincronizar`, {}, A)).status, 503);
  porta.indisponivel = false;
  assert.equal((await pedir('GET', `${base}/conversas/${conversa.id}`, undefined, A)).corpo.mensagensLista.at(-1).estado, 'enviada');
  assert.equal((await pedir('GET', `${base}/conversas/00000000-0000-0000-0000-000000000000`, undefined, A)).status, 404);

  // O receptor pode aceitar o handoff e a confirmação do transporte se perder: a chave permanece ambígua.
  const r5 = await pedir('POST', url, { texto: 'Verifique outra coisa', referencias: [refs[0]], operationId: 'op-0003-ambig' }, A);
  porta.falharDepoisDeAceitarContexto = true;
  const queda = await pedir('POST', `${url}/${r5.corpo.id}/aprovacao`, { hash: r5.corpo.hash, confirmado: true }, A);
  assert.equal(queda.status, 503); assert.equal(queda.corpo.codigo, 'DESPACHO_INCERTO');
  const quantidadeAceita = porta.contextos.length;
  const quedaDeNovo = await pedir('POST', `${url}/${r5.corpo.id}/aprovacao`, { hash: r5.corpo.hash, confirmado: true }, A);
  assert.equal(quedaDeNovo.status, 409); assert.equal(quedaDeNovo.corpo.codigo, 'DESPACHO_INCERTO');
  assert.equal(porta.contextos.length, quantidadeAceita, 'não há resend após aceitar e perder ack');
});

test('reinício converte claim de Orca em estado ambíguo e bloqueia retry', async () => {
  const db = new DatabaseSync(':memory:'); const execucao = new Execucao(db, new ExecucaoFalsa()); const conexoes = new Conexoes(db, []);
  const opcoes = { modo: () => 'orca' as const, aprovadores: () => [A] };
  const primeiro = new Chat(db, execucao, conexoes, opcoes); const conversa = primeiro.criarConversa();
  const mensagem = primeiro.rascunho(conversa.id, { texto: 'pedido', referencias: [{ tipo: 'video', valor: 'ep-1' }] }, A);
  db.prepare("UPDATE morph_chat_mensagens SET estado = 'despachando', modo = 'orca', estado_despacho = 'claimed' WHERE id = ?").run(mensagem.id);
  const reiniciado = new Chat(db, execucao, conexoes, opcoes);
  const recuperada = reiniciado.obter(conversa.id).mensagensLista[0]!;
  assert.equal(recuperada.estado, 'incerta'); assert.equal(recuperada.estadoDespacho, 'ambiguous');
  await assert.rejects(() => reiniciado.aprovar(conversa.id, mensagem.id, { hash: mensagem.hash, confirmado: true }, A), (e: unknown) => e instanceof Error && 'codigo' in e && e.codigo === 'DESPACHO_INCERTO');
});

const falsa = resolve('server', 'test', 'fixtures', 'cli-falsa.mjs');
const pronta = (id: CliId = 'claude', comFlagsModelo = true): CliDetectada => {
  const def = CLIS.find(c => c.id === id)!;
  return { id, nome: id, instalado: true, executavel: `${id}.exe`, versao: '1.0.0', flagsPresentes: [...def.flagsDeExecucao], ...(comFlagsModelo ? { flagsModeloPresentes: [...def.flagsDeModelo] } : { flagsModeloPresentes: [] }), prontaParaExecutar: true, loginOficial: `${id} login`, login: 'nao_verificado' };
};
/** Provedor "claude", modelo sonnet/high (o padrão da engenharia): preset verificado pela última descoberta. */
const verificarPreset = (db: DatabaseSync, provedor = 'claude', modelo = 'sonnet', esforco = 'high') => db.prepare('INSERT OR REPLACE INTO morph_conexoes_teste (provedor, testado_em, disponivel, autenticado, versao, aviso, modelos, esforcos) VALUES (?,?,?,?,?,?,?,?)')
  .run(provedor, new Date().toISOString(), 1, 1, '1', null, JSON.stringify([{ id: modelo, esforcos: [esforco, 'medium'] }]), '[]');

interface OpcoesStandalone { executar: boolean; cli?: string; preset: boolean; detectadas?: CliDetectada[]; preferida?: CliId | null; porta?: 'roteadora' | 'fake'; portaoDeteccao?: Promise<void> }
async function montarStandalone(t: import('node:test').TestContext, o: OpcoesStandalone) {
  const db = new DatabaseSync(':memory:');
  const dados = await mkdtemp(join(tmpdir(), 'painel-chat-standalone-'));
  const lancamentos: { exe: string; args: string[] }[] = [];
  const lancar: Lancador = (exe, args, op) => { lancamentos.push({ exe, args }); return spawn(process.execPath, [falsa, o.cli ?? 'ok'], op); };
  let deteccoes = 0;
  const standalone = new AdaptadorStandalone({ dados, executar: o.executar, detectar: async () => { deteccoes++; await o.portaoDeteccao; return o.detectadas ?? [pronta()]; }, lancar, localizarExe: () => process.execPath, preferida: o.preferida ?? null });
  const orca = new ExecucaoFalsa();
  const roteadora = criarRoteadora(db, { MORPH_EXECUCAO: 'roteado' }, { orca, standalone });
  roteadora.modo.definir('standalone', 'teste');
  const execucao = new Execucao(db, o.porta === 'fake' ? orca : roteadora);
  const conexoes = new Conexoes(db, []);
  if (o.preset) verificarPreset(db);
  const chat = new Chat(db, execucao, conexoes, { modo: () => 'standalone', aprovadores: () => [A] });
  const server = createServer((req, res) => {
    const json = (status: number, d: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(d)); };
    const quem = (r: IncomingMessage) => (typeof r.headers['x-identidade'] === 'string' ? r.headers['x-identidade'] : null);
    void tratarChat(chat, req, new URL(req.url ?? '/', 'http://x').pathname, json, quem).then(tratou => { if (!tratou) json(404, {}); });
  });
  await new Promise<void>(resolveListen => server.listen(0, 'localhost', resolveListen));
  t.after(async () => { await new Promise<void>(r => server.close(() => r())); await rm(dados, { recursive: true, force: true }).catch(() => undefined); });
  const addr = server.address(); assert.ok(addr && typeof addr !== 'string');
  const http = cliente(addr.port, `localhost:${PORTA}`, false);
  const pedir = (m: string, p: string, c?: unknown) => http(m, p, c, A);
  const conversa = (await pedir('POST', '/api/morph/chat/conversas', { titulo: 'Standalone' })).corpo;
  const url = `/api/morph/chat/conversas/${conversa.id}/mensagens`;
  const enviar = async (corpo: Record<string, unknown> = {}) => {
    const rascunho = await pedir('POST', url, { texto: 'Resuma a cena', referencias: [{ tipo: 'canal', valor: 'canal-a' }, { tipo: 'cena', valor: '2' }], modelo: 'fable', ...corpo });
    assert.equal(rascunho.status, 201, JSON.stringify(rascunho.corpo));
    const aprovacao = await pedir('POST', `${url}/${rascunho.corpo.id}/aprovacao`, { hash: rascunho.corpo.hash, confirmado: true });
    return { rascunho: rascunho.corpo, aprovacao };
  };
  return { pedir, orca, db, execucao, lancamentos, deteccoes: () => deteccoes, enviar, sem: http, url: `/api/morph/chat/conversas/${conversa.id}`, sync: `/api/morph/chat/conversas/${conversa.id}/sincronizar`, leitura: `/api/morph/chat/conversas/${conversa.id}`, aprovacaoUrl: (id: string) => `${url}/${id}/aprovacao` };
}

test('chat Standalone: sem identidade nada é lido, rascunhado nem executado', async t => {
  const c = await montarStandalone(t, { executar: true, preset: true });
  for (const [m, p] of [['GET', '/api/morph/chat/conversas'], ['POST', c.url + '/mensagens'], ['POST', c.sync]] as const) assert.equal((await c.sem(m, p, m === 'GET' ? undefined : { texto: 'x' })).status, 403);
  assert.equal(c.lancamentos.length, 0);
});

test('chat Standalone: preset ausente bloqueia sem lançar CLI; depois de corrigido, a mesma aprovação despacha', async t => {
  const c = await montarStandalone(t, { executar: true, preset: false });
  const { rascunho, aprovacao } = await c.enviar();
  assert.equal(aprovacao.status, 409); assert.equal(aprovacao.corpo.codigo, 'PRESET_NAO_VERIFICADO');
  assert.equal(c.lancamentos.length, 0, 'nenhuma CLI foi lançada'); assert.equal(c.orca.contextos.length, 0, 'nem o TARS recebeu algo');
  const m = (await c.pedir('GET', c.leitura)).corpo.mensagensLista[0];
  assert.equal(m.estado, 'nao_enviada'); assert.equal(m.modelo.verificado, false); assert.equal(m.modelo.modelo, 'sonnet', 'o modelo é o preset, nunca o "fable" do corpo');
  verificarPreset(c.db);
  const de_novo = await c.pedir('POST', c.aprovacaoUrl(rascunho.id), { hash: rascunho.hash, confirmado: true });
  assert.equal(de_novo.status, 202, JSON.stringify(de_novo.corpo)); assert.equal(de_novo.corpo.estado, 'enviada');
  assert.equal(c.lancamentos.length, 1);
});

test('chat Standalone: o preset determina provedor/modelo/esforço executados (argv da CLI) e a resposta chega da mesma execução', async t => {
  const c = await montarStandalone(t, { executar: true, preset: true, detectadas: [pronta('codex'), pronta('claude')] });
  const { aprovacao } = await c.enviar();
  assert.equal(aprovacao.status, 202, JSON.stringify(aprovacao.corpo));
  assert.equal(aprovacao.corpo.estado, 'enviada'); assert.equal(aprovacao.corpo.modelo.verificado, true); assert.equal(c.orca.contextos.length, 0, 'Standalone não passa pelo TARS');
  assert.equal(c.lancamentos.length, 1);
  assert.deepEqual(c.lancamentos[0]!.args, ['--model', 'sonnet', '--effort', 'high', '--print', '--permission-mode', 'plan', '--permission-prompts', 'none', '--output-format', 'text'], 'Claude fica em modo somente leitura no headless e usa o modelo/esforço do preset');
  await esperar(async () => (await c.pedir('POST', c.sync, {})).corpo.mensagensLista[0].estado === 'respondida');
  const m = (await c.pedir('GET', c.leitura)).corpo.mensagensLista[0];
  assert.equal(m.respostas.length, 1); assert.equal(m.respostas[0].origem, 'standalone');
  assert.match(m.respostas[0].texto, /^feito: Você executa a etapa "chat"/);
  assert.equal((await c.pedir('POST', c.sync, {})).corpo.mensagensLista[0].respostas.length, 1, 'idempotente');
});

test('chat Standalone: provedor incompatível ou CLI que não honra o preset é rejeitado sem executar e sem registrar sucesso', async t => {
  // 1. só o Codex está pronto, mas o preset autorizado é Claude: nunca cai para o Codex
  const so_codex = await montarStandalone(t, { executar: true, preset: true, detectadas: [pronta('codex')] });
  const r1 = await so_codex.enviar();
  assert.equal(r1.aprovacao.status, 503); assert.equal(r1.aprovacao.corpo.codigo, 'EXECUTOR_REJEITADO'); assert.match(r1.aprovacao.corpo.erro, /nenhuma outra CLI/);
  assert.equal(so_codex.lancamentos.length, 0);
  // 1b. Claude detectado, mas sem o modo plan/negação headless obrigatório: provider fica indisponível.
  const claudeSemModo = { ...pronta('claude'), flagsPresentes: ['--print'], prontaParaExecutar: false };
  const semSomenteLeitura = await montarStandalone(t, { executar: true, preset: true, detectadas: [claudeSemModo] });
  const bloqueioModo = await semSomenteLeitura.enviar();
  assert.equal(bloqueioModo.aprovacao.status, 503); assert.equal(bloqueioModo.aprovacao.corpo.codigo, 'EXECUTOR_REJEITADO');
  assert.equal(semSomenteLeitura.lancamentos.length, 0, 'sem política somente leitura não há processo');
  // 2. MORPH_STANDALONE_CLI aponta para outra CLI que o preset: diverge, rejeita
  const preferida = await montarStandalone(t, { executar: true, preset: true, detectadas: [pronta('codex'), pronta('claude')], preferida: 'codex' });
  const r2 = await preferida.enviar();
  assert.equal(r2.aprovacao.status, 409); assert.match(r2.aprovacao.corpo.erro, /MORPH_STANDALONE_CLI \(codex\) diverge/);
  assert.equal(preferida.lancamentos.length, 0);
  // 3. a CLI não expõe as flags de modelo/esforço: não consegue honrar o preset
  const sem_flags = await montarStandalone(t, { executar: true, preset: true, detectadas: [pronta('claude', false)] });
  const r3 = await sem_flags.enviar();
  assert.equal(r3.aprovacao.status, 422); assert.match(r3.aprovacao.corpo.erro, /não consigo honrar sonnet\/high/);
  assert.equal(sem_flags.lancamentos.length, 0);
  // 4. preset de um provedor sem CLI direta (ex.: fish) e porta que não limita a CLI: bloqueio explícito
  const sem_cli = await montarStandalone(t, { executar: true, preset: true });
  sem_cli.db.prepare('INSERT INTO morph_presets (canal, etapa, provedor, modelo, esforco, atualizado_por, atualizado_em) VALUES (?,?,?,?,?,?,?)').run('*', 'engenharia', 'fish', 'm', 'e', 'teste', new Date().toISOString());
  verificarPreset(sem_cli.db, 'fish', 'm', 'e');
  assert.equal((await sem_cli.enviar()).aprovacao.corpo.codigo, 'PROVEDOR_SEM_CLI');
  const porta_fraca = await montarStandalone(t, { executar: true, preset: true, porta: 'fake' });
  assert.equal((await porta_fraca.enviar()).aprovacao.corpo.codigo, 'EXECUTOR_NAO_HONRA_PRESET');
  for (const c of [so_codex, preferida, sem_flags, sem_cli, porta_fraca]) {
    const ms = (await c.pedir('GET', c.leitura)).corpo.mensagensLista;
    assert.ok(ms.every((m: { estado: string; respostas: unknown[]; execucaoId: unknown }) => m.estado === 'nao_enviada' && m.respostas.length === 0 && m.execucaoId === null), 'nenhum sucesso registrado');
  }
});

test('chat Standalone: execução real desligada, CLI quebrada e resposta em andamento ficam explícitas', async t => {
  const desligado = await montarStandalone(t, { executar: false, preset: true });
  const r = await desligado.enviar();
  assert.equal(r.aprovacao.status, 403); assert.match(r.aprovacao.corpo.erro, /desligada/);
  assert.equal(desligado.lancamentos.length, 0);
  assert.equal((await desligado.pedir('GET', '/api/morph/chat/estado')).corpo.respostaDisponivel, false);

  const quebrada = await montarStandalone(t, { executar: true, preset: true, cli: 'erro' });
  assert.equal((await quebrada.enviar()).aprovacao.status, 202);
  await esperar(async () => (await quebrada.pedir('POST', quebrada.sync, {})).corpo.mensagensLista[0].estado === 'falhou');
  const m = (await quebrada.pedir('GET', quebrada.leitura)).corpo.mensagensLista[0];
  assert.deepEqual(m.respostas, []); assert.match(m.detalhe, /código 2/);

  const lenta = await montarStandalone(t, { executar: true, preset: true, cli: 'lento' });
  assert.equal((await lenta.enviar()).aprovacao.status, 202);
  const segunda = await lenta.enviar({ texto: 'Outra' });
  assert.equal(segunda.aprovacao.status, 409); assert.equal(segunda.aprovacao.corpo.codigo, 'RESPOSTA_EM_ANDAMENTO');
});

test('chat Standalone: execução chat já aberta (outra rota/preset) nunca é reaproveitada pela aprovação', async t => {
  const c = await montarStandalone(t, { executar: true, preset: true });
  const video = { tipo: 'video', valor: 'ep-001' };
  // a rota HTTP genérica não abre a etapa reservada "chat"
  assert.throws(() => validarPedido({ videoId: 'ep-001', etapa: 'chat', handoff }), (e: unknown) => e instanceof ExecucaoErro && e.status === 400);
  // mesmo assim, uma execução chat aberta sem preset (sobra, outra conversa, escrita direta) existe para o mesmo vídeo
  const generica = await c.execucao.run({ videoId: 'ep-001', etapa: 'chat', titulo: 'Genérica', handoff });
  assert.equal(c.lancamentos.length, 1, 'a execução genérica lançou a CLI padrão uma vez, sem executor autorizado');
  const antes = c.lancamentos.length;
  const { rascunho, aprovacao } = await c.enviar({ referencias: [video, { tipo: 'canal', valor: 'canal-a' }] });
  assert.equal(aprovacao.status, 409, JSON.stringify(aprovacao.corpo)); assert.equal(aprovacao.corpo.codigo, 'EXECUCAO_CHAT_EXISTENTE');
  assert.equal(c.lancamentos.length, antes, 'nenhuma CLI/ferramenta extra foi executada');
  const m = (await c.pedir('GET', c.leitura)).corpo.mensagensLista[0];
  assert.equal(m.estado, 'nao_enviada'); assert.equal(m.execucaoId, null); assert.equal(m.respostas.length, 0);
  assert.equal(c.db.prepare('SELECT COUNT(*) AS n FROM morph_execucoes WHERE video_id = ?').get('ep-001')!.n, 1, 'nenhuma reserva nova');
  assert.equal(c.db.prepare('SELECT COUNT(*) AS n FROM morph_execucao_modelos').get()!.n, 0, 'o preset não é registrado como efetivo');
  // com a execução antiga encerrada, a mesma aprovação (mesmo hash) despacha numa reserva nova ligada à mensagem
  c.db.prepare("UPDATE morph_execucoes SET estado = 'falhou' WHERE id = ?").run(generica.ref.id);
  const de_novo = await c.pedir('POST', c.aprovacaoUrl(rascunho.id), { hash: rascunho.hash, confirmado: true });
  assert.equal(de_novo.status, 202, JSON.stringify(de_novo.corpo));
  assert.notEqual(de_novo.corpo.execucaoId, generica.ref.id); assert.equal(c.lancamentos.length, antes + 1);
  assert.deepEqual(c.lancamentos.at(-1)!.args.slice(0, 4), ['--model', 'sonnet', '--effort', 'high']);
  // retry idempotente: nada novo é lançado
  assert.equal((await c.pedir('POST', c.aprovacaoUrl(rascunho.id), { hash: rascunho.hash, confirmado: true })).status, 202);
  assert.equal(c.lancamentos.length, antes + 1);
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
  const corpo = envio[envio.indexOf('--body') + 1]!;
  assert.match(corpo, /comece com \[morph-chat:m1\]/);
  assert.match(corpo, /Chave idempotente: morph-chat:m1/);
  const r = await orca.respostasContextuais(5, 'e10', 'm1');
  assert.deepEqual(r.map(x => [x.id, x.texto]), [['e14', 'Resposta certa.']]);
  assert.ok(chamadas.every(a => a[0] !== 'orchestration' || a === envio), 'a leitura não envia nada');
});

test('chat Standalone: aprovações simultâneas de mensagens distintas do mesmo vídeo lançam uma só CLI; o perdedor recebe 409 determinístico', async t => {
  let liberar!: () => void;
  const portao = new Promise<void>(r => { liberar = r; });
  const c = await montarStandalone(t, { executar: true, preset: true, cli: 'lento', portaoDeteccao: portao });
  const aprovar = async (video: string, texto: string) => {
    const rascunho = await c.pedir('POST', c.url + '/mensagens', { texto, referencias: [{ tipo: 'video', valor: video }, { tipo: 'canal', valor: 'canal-a' }] });
    assert.equal(rascunho.status, 201, JSON.stringify(rascunho.corpo));
    return { rascunho: rascunho.corpo, enviar: () => c.pedir('POST', c.aprovacaoUrl(rascunho.corpo.id), { hash: rascunho.corpo.hash, confirmado: true }) };
  };
  const a = await aprovar('ep-001', 'Primeira pergunta');
  const b = await aprovar('ep-001', 'Segunda pergunta');
  const outro = await aprovar('ep-002', 'Vídeo não relacionado');
  // a detecção da CLI fica parada: a primeira execução já reservou a linha, mas ainda não tem o lease da CLI
  const pa = a.enviar();
  await esperar(async () => c.deteccoes() >= 1);
  const pb = b.enviar();
  const po = outro.enviar();
  const rb = await Promise.race([pb, new Promise<never>((_, rej) => setTimeout(() => { liberar(); rej(new Error('o perdedor ficou esperando a detecção da CLI em vez de receber o conflito')); }, 3000).unref())]); // responde sem esperar a detecção: nem chega a ela
  assert.equal(rb.status, 409, JSON.stringify(rb.corpo)); assert.equal(rb.corpo.codigo, 'APROVACAO_EM_ANDAMENTO');
  await esperar(async () => c.deteccoes() === 2); // a = ep-001 e o vídeo não relacionado; b nunca detectou
  await new Promise(r => setTimeout(r, 100));
  assert.equal(c.deteccoes(), 2, 'o perdedor não chegou a detectar/lançar CLI');
  assert.equal(c.lancamentos.length, 0);
  const abertas = c.db.prepare("SELECT id FROM morph_execucoes WHERE video_id = 'ep-001' AND etapa = 'chat' AND estado NOT IN ('concluida', 'cancelada', 'falhou')").all();
  assert.equal(abertas.length, 1, 'a reserva do vencedor não foi invalidada');
  liberar();
  const [ra, ro] = await Promise.all([pa, po]);
  assert.equal(ra.status, 202, JSON.stringify(ra.corpo)); assert.equal(ra.corpo.estado, 'enviada');
  assert.equal(ro.status, 202, `um vídeo não relacionado nunca é bloqueado: ${JSON.stringify(ro.corpo)}`);
  assert.equal(c.lancamentos.length, 2, 'uma CLI para ep-001 e uma para ep-002');
  assert.deepEqual(c.lancamentos[0]!.args.slice(0, 4), ['--model', 'sonnet', '--effort', 'high'], 'preset exato');
  assert.equal(c.db.prepare("SELECT COUNT(*) AS n FROM morph_execucoes WHERE video_id = 'ep-001'").get()!.n, 1);
  const perdedora = (await c.pedir('GET', c.leitura)).corpo.mensagensLista.find((m: { id: string }) => m.id === b.rascunho.id);
  assert.equal(perdedora.estado, 'nao_enviada'); assert.equal(perdedora.execucaoId, null);
  // retry do perdedor: determinístico (a resposta do vencedor ainda está em andamento) e nada é lançado
  for (let i = 0; i < 2; i++) {
    const retry = await b.enviar();
    assert.equal(retry.status, 409); assert.equal(retry.corpo.codigo, 'RESPOSTA_EM_ANDAMENTO');
  }
  // retry do vencedor: idempotente, devolve a mesma execução sem novo lançamento
  const retryA = await a.enviar();
  assert.equal(retryA.status, 202); assert.equal(retryA.corpo.execucaoId, ra.corpo.execucaoId);
  assert.equal(c.lancamentos.length, 2, 'nenhum lançamento extra');
});
