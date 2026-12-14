import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import type { PedidoDeEtapa } from '../../shared/morph-execucao.js';
import { Execucao, ExecucaoErro, criarRoteadora } from '../src/morph/execucao.js';
import { ExecucaoFalsa } from '../src/morph/execucao-fake.js';
import { AdaptadorOrca, OrcaIndisponivel } from '../src/morph/execucao-orca.js';
import { AdaptadorStandalone, ambienteMinimo, type Lancador } from '../src/morph/standalone/adaptador.js';
import { CLIS, detectar, localizar, type CliDetectada } from '../src/morph/standalone/clis.js';
import { LeaseNegado, Leases } from '../src/morph/standalone/lease.js';
import { ModoGlobal } from '../src/morph/standalone/modo.js';
import { PortaRoteadora } from '../src/morph/standalone/roteador.js';
import type { Cli } from '../src/fontes.js';

const falsa = resolve('server', 'test', 'fixtures', 'cli-falsa.mjs');
const pedido = (etapa = 'roteiro', videoId = 'video-1'): PedidoDeEtapa => ({
  videoId, etapa, titulo: 'Vídeo de teste',
  handoff: { ids: ['OCE-54'], caminhos: ['canais/beth/roteiro.md'], delta: 'Escrever o roteiro', criterioDePronto: 'Roteiro aprovado', limites: 'Sem gasto', destino: 'canais/beth' },
});
const pronta = (id: 'codex' | 'claude' | 'antigravity' = 'claude'): CliDetectada => ({
  id, nome: id, instalado: true, executavel: `${id}.exe`, versao: '1.0.0', flagsPresentes: [...CLIS.find(c => c.id === id)!.flagsDeExecucao], prontaParaExecutar: true, loginOficial: `${id} login`, login: 'nao_verificado',
});
const esperar = async (cond: () => boolean | Promise<boolean>, ms = 30_000) => {
  const limite = Date.now() + ms;
  while (Date.now() < limite) { if (await cond()) return; await new Promise(r => setTimeout(r, 25)); }
  assert.fail('Condição não atendida a tempo.');
};
const dir = (t: import('node:test').TestContext) => mkdtemp(join(tmpdir(), 'painel-standalone-')).then(p => { t.after(() => rm(p, { recursive: true, force: true }).catch(() => undefined)); return p; });
/** Lança a CLI falsa no lugar da CLI real: nenhuma IA é chamada e nada gasta. */
const lancador = (modo: string, registro: { env?: NodeJS.ProcessEnv; cwd?: string; exe?: string; args?: string[] }[] = []): Lancador => (exe, args, op) => {
  registro.push({ env: op.env as NodeJS.ProcessEnv, cwd: String(op.cwd), exe, args: [...args] });
  return spawn(process.execPath, [falsa, modo], op);
};
const standalone = (dados: string, modo: string, extra: Partial<ConstructorParameters<typeof AdaptadorStandalone>[0]> = {}) =>
  new AdaptadorStandalone({ dados, executar: true, detectar: async () => [pronta()], lancar: lancador(modo), localizarExe: () => process.execPath, ...extra });

test('detectar lista o que está instalado sem fazer login e só devolve o nome do arquivo', async () => {
  const env = { MORPH_CLAUDE_EXE: process.execPath, MORPH_CODEX_EXE: join(tmpdir(), 'nao-existe-codex'), PATH: '' };
  const claude = await detectar(CLIS.find(c => c.id === 'claude')!, env);
  assert.equal(claude.instalado, true);
  assert.ok(claude.versao);
  assert.equal(claude.executavel, process.execPath.split(/[\\/]/).pop());
  assert.equal(claude.login, 'nao_verificado');
  assert.equal(claude.prontaParaExecutar, false, 'sem flags de modo plan e negação de prompts, Claude não fica habilitado');
  assert.ok(!JSON.stringify(claude).includes(tmpdir()), 'nenhum caminho completo vaza');
  const codex = await detectar(CLIS.find(c => c.id === 'codex')!, env);
  assert.equal(codex.instalado, false);
  assert.match(codex.loginOficial, /codex login/);

  const agyDef = CLIS.find(c => c.id === 'antigravity')!;
  const agyEnv = { MORPH_ANTIGRAVITY_EXE: process.execPath, PATH: '' };
  const agyPronta = await detectar(agyDef, agyEnv, async (_exe, args) => (
    args[0] === '--version' ? '1.5.30\n' : 'Options:\n  --input-format <fmt>\n  --output-format <fmt> (stream-json)\n  --settings <json>\n  --mode <mode> (plan)\n'
  ));
  assert.equal(agyPronta.instalado, true);
  assert.equal(agyPronta.versao, '1.5.30');
  assert.deepEqual(agyPronta.flagsPresentes, ['--input-format', '--output-format', 'stream-json', '--settings', '--mode', 'plan']);
  assert.equal(agyPronta.prontaParaExecutar, true);
  assert.equal(agyPronta.login, 'nao_verificado');
  assert.ok(!JSON.stringify(agyPronta).includes(tmpdir()), 'nenhum caminho completo vaza');

  const agySemFlags = await detectar(agyDef, agyEnv);
  assert.equal(agySemFlags.instalado, true);
  assert.deepEqual(agySemFlags.flagsPresentes, []);
  assert.equal(agySemFlags.prontaParaExecutar, false);
});

test('Antigravity recebe o prompt no protocolo stream-json de stdin', () => {
  const args = CLIS.find(c => c.id === 'antigravity')!.argsDeExecucao;
  assert.deepEqual(args.slice(0, 6), ['--input-format', 'stream-json', '--output-format', 'stream-json', '--mode', 'plan']);
  assert.equal(args[6], '--settings');
  assert.deepEqual(JSON.parse(args[7]!), { permissions: { deny: ['write_file(*)', 'command(*)', 'unsandboxed(*)', 'execute_url(*)', 'read_url(*)', 'mcp(*)'] } });
});

test('Claude usa plano e nega prompts em modo headless; help sem o gate de leitura bloqueia a CLI', async () => {
  const claude = CLIS.find(c => c.id === 'claude')!;
  assert.deepEqual(claude.argsDeExecucao, ['--print', '--permission-mode', 'plan', '--permission-prompts', 'none', '--output-format', 'text']);
  const resultado = await detectar(claude, { MORPH_CLAUDE_EXE: process.execPath, PATH: '' }, async (_exe, args) =>
    args[0] === '--version' ? '2.1.300' : 'Options: --print --permission-mode <mode> --output-format <format>');
  assert.equal(resultado.prontaParaExecutar, false, 'uma CLI sem --permission-prompts não executa');
  assert.deepEqual(resultado.flagsPresentes, ['--print', '--permission-mode']);
});

test('Antigravity: envia evento user por stdin e persiste a resposta do evento result', async t => {
  const dados = await dir(t);
  const a = standalone(dados, 'agy-stream-json', { preferida: 'antigravity', detectar: async () => [pronta('antigravity')] });
  const ref = { id: 'agy-stream', videoId: 'video-agy', etapa: 'roteiro' };
  await a.run(pedido('roteiro', 'video-agy'), ref);
  await esperar(async () => (await a.status(ref)).estado !== 'rodando');
  assert.equal((await a.status(ref)).estado, 'concluida');
  assert.match(await readFile(join(dados, 'standalone', ref.id, 'saida.txt'), 'utf8'), /^feito: Você executa a etapa/);
});

test('Antigravity: resultado sem status SUCCESS falha e não grava saída', async t => {
  const dados = await dir(t);
  const a = standalone(dados, 'agy-sem-sucesso', { preferida: 'antigravity', detectar: async () => [pronta('antigravity')] });
  const ref = { id: 'agy-fail', videoId: 'video-agy', etapa: 'roteiro' };
  await a.run(pedido('roteiro', 'video-agy'), ref);
  await esperar(async () => (await a.status(ref)).estado !== 'rodando');
  const s = await a.status(ref);
  assert.equal(s.estado, 'falhou');
  assert.match(s.detalhe ?? '', /sem resultado bem-sucedido/);
  assert.equal(await existe(join(dados, 'standalone', ref.id, 'saida.txt')), false);
});

test('Antigravity: stream-json > 1 MB com progressos, JSON inválido e UTF-8 partido entre chunks preserva o result', async t => {
  const dados = await dir(t);
  const registro: { args?: string[] }[] = [];
  const a = standalone(dados, 'agy-grande-utf8', {
    preferida: 'antigravity',
    detectar: async () => [pronta('antigravity')],
    lancar: lancador('agy-grande-utf8', registro),
  });
  const ref = { id: 'agy-grande', videoId: 'video-agy', etapa: 'roteiro' };
  await a.run(pedido('roteiro', 'video-agy'), ref);
  await esperar(async () => (await a.status(ref)).estado !== 'rodando');
  assert.deepEqual(registro[0]?.args?.slice(0, 6), ['--input-format', 'stream-json', '--output-format', 'stream-json', '--mode', 'plan']);
  const s = await a.status(ref);
  assert.equal(s.estado, 'concluida');
  assert.equal(await readFile(join(dados, 'standalone', ref.id, 'saida.txt'), 'utf8'), 'ação, coração, 🚀 — fim');
});

test('Antigravity: status FAILED com exit code 0 preserva detalhe e reconhece SEM_LOGIN', async t => {
  const dados = await dir(t);
  const a1 = standalone(dados, 'agy-falha-detalhe', { preferida: 'antigravity', detectar: async () => [pronta('antigravity')] });
  const r1 = { id: 'agy-f1', videoId: 'video-agy', etapa: 'roteiro' };
  await a1.run(pedido('roteiro', 'video-agy'), r1);
  await esperar(async () => (await a1.status(r1)).estado !== 'rodando');
  const s1 = await a1.status(r1);
  assert.equal(s1.estado, 'falhou');
  assert.match(s1.detalhe ?? '', /quota exceeded on upstream/);

  const a2 = standalone(dados, 'agy-falha-semlogin', { preferida: 'antigravity', detectar: async () => [pronta('antigravity')] });
  const r2 = { id: 'agy-f2', videoId: 'video-agy', etapa: 'roteiro' };
  await a2.run(pedido('roteiro', 'video-agy'), r2);
  await esperar(async () => (await a2.status(r2)).estado !== 'rodando');
  const s2 = await a2.status(r2);
  assert.equal(s2.estado, 'falhou');
  assert.match(s2.detalhe ?? '', /sem login válido/);

  const a3 = standalone(dados, 'agy-stderr-semlogin-stdout-longo', { preferida: 'antigravity', detectar: async () => [pronta('antigravity')] });
  const r3 = { id: 'agy-f3', videoId: 'video-agy', etapa: 'roteiro' };
  await a3.run(pedido('roteiro', 'video-agy'), r3);
  await esperar(async () => (await a3.status(r3)).estado !== 'rodando');
  assert.match((await a3.status(r3)).detalhe ?? '', /sem login válido/);

  const a4 = standalone(dados, 'agy-multiplos-result', { preferida: 'antigravity', detectar: async () => [pronta('antigravity')] });
  const r4 = { id: 'agy-f4', videoId: 'video-agy', etapa: 'roteiro' };
  await a4.run(pedido('roteiro', 'video-agy'), r4);
  await esperar(async () => (await a4.status(r4)).estado !== 'rodando');
  const s4 = await a4.status(r4);
  assert.equal(s4.estado, 'falhou');
  assert.match(s4.detalhe ?? '', /segundo falhou/);
  assert.equal(await existe(join(dados, 'standalone', r4.id, 'saida.txt')), false);
});

test('falha ao persistir saida.txt propaga erro e não marca execução nem lease como concluídos', async t => {
  const dados = await dir(t);
  const l = new Leases(new DatabaseSync(':memory:'));
  const libera = join(dados, 'libera-erro-escrita');
  const a = standalone(dados, `segura:${libera}`);
  const lease = l.adquirir('v-err', 'roteiro', 'claude');
  const ref = { id: 'erro-escrita', videoId: 'v-err', etapa: 'roteiro' };
  await a.run(pedido('roteiro', 'v-err'), ref, {
    renovar: () => l.renovar('v-err', 'roteiro', 'claude', lease.token),
    finalizar: () => l.concluir('v-err', 'roteiro', 'claude', lease.token),
  });
  await rm(join(dados, 'standalone', ref.id), { recursive: true, force: true });
  await writeFile(libera, '');
  await esperar(async () => (await a.status(ref)).estado !== 'rodando');
  const s = await a.status(ref);
  assert.equal(s.estado, 'falhou');
  assert.match(s.detalhe ?? '', /Falha ao gravar saída/);
  assert.equal(l.atual('v-err', 'roteiro')?.estado, 'ativo', 'lease não foi marcado concluído quando a escrita falhou');
});

test('o Claude Code de dentro do app desktop nunca é usado', async t => {
  const pasta = await dir(t);
  await mkdir(join(pasta, 'Claude-Data', 'x'), { recursive: true });
  const exe = join(pasta, 'Claude-Data', 'x', process.platform === 'win32' ? 'claude.exe' : 'claude');
  await writeFile(exe, 'x');
  assert.equal(localizar(CLIS.find(c => c.id === 'claude')!, { PATH: join(pasta, 'Claude-Data', 'x'), PATHEXT: '.EXE', USERPROFILE: pasta, HOME: pasta }), null);
});

test('execução real de CLI só roda quando ligada; ligada, usa ambiente mínimo e grava a saída', async t => {
  const dados = await dir(t);
  const desligada = standalone(dados, 'ok', { executar: false });
  await assert.rejects(() => desligada.run(pedido(), { id: 'r0', videoId: 'video-1', etapa: 'roteiro' }), /desligada/);
  assert.equal((await desligada.capabilities()).disponivel, false);

  const registro: { env?: NodeJS.ProcessEnv }[] = [];
  process.env.MORPH_SEGREDO_TESTE = 'valor-que-nao-pode-passar';
  t.after(() => { delete process.env.MORPH_SEGREDO_TESTE; });
  const a = standalone(dados, 'ambiente', { lancar: lancador('ambiente', registro), env: process.env });
  const ref = { id: 'r1', videoId: 'video-1', etapa: 'roteiro' };
  await a.run(pedido(), ref);
  await esperar(async () => (await a.status(ref)).estado !== 'rodando');
  assert.equal((await a.status(ref)).estado, 'concluida');
  const passou = Object.keys(registro[0]!.env!);
  assert.ok(!passou.includes('MORPH_SEGREDO_TESTE'), 'variável do Dashboard não passa para a CLI');
  assert.ok(passou.includes('PATH') || passou.includes('Path'));
  assert.equal(JSON.stringify(ambienteMinimo({ PATH: 'x', GITHUB_TOKEN: 'y', OPENAI_API_KEY: 'z' })), '{"PATH":"x"}');
});

test('CLI sem login falha com a instrução do fluxo oficial, sem guardar nada', async t => {
  const dados = await dir(t);
  const a = standalone(dados, 'semlogin');
  const ref = { id: 'r2', videoId: 'video-1', etapa: 'roteiro' };
  await a.run(pedido(), ref);
  await esperar(async () => (await a.status(ref)).estado !== 'rodando');
  const s = await a.status(ref);
  assert.equal(s.estado, 'falhou');
  assert.match(s.detalhe ?? '', /Entre pelo fluxo oficial: claude/);
  assert.match(s.detalhe ?? '', /não faz login/);
});

test('cancelar derruba o processo da CLI e o estado fica cancelada', async t => {
  const a = standalone(await dir(t), 'lento');
  const ref = { id: 'r3', videoId: 'video-1', etapa: 'roteiro' };
  await a.run(pedido(), ref);
  await a.cancel(ref);
  assert.equal((await a.status(ref)).estado, 'cancelada');
  await assert.rejects(() => a.answer(), /não faz perguntas/);
});

test('modo global persiste no SQLite, registra a troca e não mexe nos dados do MORPH', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE morph_canais (id TEXT); CREATE TABLE morph_presets (id TEXT); INSERT INTO morph_canais VALUES (\'beth\'); INSERT INTO morph_presets VALUES (\'p1\')');
  const m = new ModoGlobal(db, 'orca');
  assert.equal(m.atual(), 'orca');
  m.definir('standalone', 'painel');
  assert.equal(new ModoGlobal(db, 'orca').atual(), 'standalone', 'sobrevive a um novo processo');
  m.definir('standalone', 'painel');
  m.definir('orca', 'painel');
  assert.deepEqual(m.historico().map(h => `${h.de}>${h.para}`), ['orca>standalone', 'standalone>orca']);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM morph_canais').get() as { n: number }).n, 1);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM morph_presets').get() as { n: number }).n, 1);
  assert.throws(() => m.definir('outro' as never, 'x'), /Modo inválido/);
});

test('lease: um dono por etapa; quem perdeu o lease não conclui; concluída não roda de novo', () => {
  let agora = 1_000_000;
  const l = new Leases(new DatabaseSync(':memory:'), () => agora, 60_000);
  const a = l.adquirir('v', 'roteiro', 'orca');
  assert.throws(() => l.adquirir('v', 'roteiro', 'claude'), LeaseNegado, 'dono vivo');
  agora += 61_000;
  assert.throws(() => l.adquirir('v', 'roteiro', 'claude', { autorizada: false, motivo: 'x' }), /não está pré-autorizado/);
  const b = l.adquirir('v', 'roteiro', 'claude', { autorizada: true, motivo: 'contingência: teste' });
  assert.equal(b.token, a.token + 1);
  assert.equal(l.concluir('v', 'roteiro', 'orca', a.token), false, 'executor antigo é barrado');
  assert.equal(l.renovar('v', 'roteiro', 'orca', a.token), false);
  assert.equal(l.concluir('v', 'roteiro', 'claude', b.token), true);
  assert.equal(l.concluir('v', 'roteiro', 'claude', b.token), false, 'nunca duas vezes');
  assert.throws(() => l.adquirir('v', 'roteiro', 'orca'), /já foi concluída/);
  l.reabrir('v', 'roteiro');
  assert.equal(l.adquirir('v', 'roteiro', 'orca').token, 3);
  assert.deepEqual(l.trocas('v').map(t => `${t.de ?? '-'}>${t.para}#${t.token}`), ['->orca#1', 'orca>claude#2', 'claude>orca#3']);
  assert.equal(l.vivo('v', 'outra'), false);
});

function montar(t: import('node:test').TestContext, extra: { modo?: 'orca' | 'standalone'; etapas?: string[]; cli?: string; agora?: () => number } = {}) {
  const db = new DatabaseSync(':memory:');
  const orca = new ExecucaoFalsa();
  const dados = mkdtemp(join(tmpdir(), 'painel-standalone-')).then(p => { t.after(() => rm(p, { recursive: true, force: true }).catch(() => undefined)); return p; });
  return dados.then(pasta => {
    const roteadora = criarRoteadora(db, { MORPH_EXECUCAO: 'roteado', MORPH_ETAPAS_CONTINGENCIA: (extra.etapas ?? ['roteiro']).join(',') }, {
      orca, standalone: standalone(pasta, extra.cli ?? 'ok'), ...(extra.agora ? { agora: extra.agora } : {}),
    });
    roteadora.modo.definir(extra.modo ?? 'orca', 'teste');
    return { db, orca, roteadora, execucao: new Execucao(db, roteadora) };
  });
}

test('Orca indisponível → contingência por CLI direta → reconciliação na volta do Orca', async t => {
  const { orca, roteadora, execucao } = await montar(t);
  orca.indisponivel = true;
  const s0 = await execucao.run(pedido('roteiro'));
  assert.equal(s0.estado, 'na_fila');
  await esperar(async () => (await execucao.status(s0.ref.id)).estado === 'concluida');
  const troca = roteadora.leases.trocas('video-1');
  assert.deepEqual(troca.map(x => x.para), ['orca', 'claude'], 'o lease do Orca foi liberado e a CLI assumiu');
  assert.match(troca[1]!.motivo, /^contingência: Orca indisponível/);
  assert.equal(roteadora.leases.pendentesDeReconciliacao().length, 1);

  // Orca ainda fora: nada é reconciliado e a pendência fica
  assert.deepEqual(await roteadora.reconciliar(), { reconciliadas: 0, pendentes: 1 });
  orca.indisponivel = false;
  assert.deepEqual(await roteadora.reconciliar(), { reconciliadas: 1, pendentes: 0 });
  assert.deepEqual(orca.chamadas.filter(c => c.startsWith('reconciliar')), ['reconciliar:video-1:roteiro']);
  assert.match(orca.reconciliacoes[0]!, /^claude#2:feito: /);
  assert.deepEqual(await roteadora.reconciliar(), { reconciliadas: 0, pendentes: 0 });
  assert.equal(roteadora.leases.trocas()[1]!.reconciliada, true);
});

test('reconciliação ponta a ponta usa AdaptadorOrca e preserva a chave no retry após resposta perdida', async t => {
  const { orca, roteadora, execucao } = await montar(t);
  const videoId = 'video-synthetic-oce54-reconcile-001';
  const itemSintetico = 9146;
  const envios: string[][] = [];
  const chavesAceitas = new Set<string>();
  const adaptadorOrca = new AdaptadorOrca({
    agenteCentral: 'TARS-CONTINGENCY-TEST-ONLY',
    cli: (async (...args: string[]) => {
      if (args[0] === 'bot' && args[1] === 'item' && args[2] === 'list') {
        return { items: [{ number: itemSintetico, status: 'in_progress', title: `MORPH [morph:video=${videoId}]` }] };
      }
      if (args[0] === 'orchestration' && args[1] === 'send') {
        envios.push([...args]);
        const corpo = args[args.indexOf('--body') + 1] ?? '';
        const chave = /Chave idempotente: ([^\s(]+)/.exec(corpo)?.[1];
        assert.ok(chave, 'a reconciliação envia uma chave idempotente');
        const jaAceita = chavesAceitas.has(chave);
        chavesAceitas.add(chave);
        if (envios.length === 1) throw new Error('resposta perdida depois do aceite sintético');
        assert.ok(jaAceita, 'o retry deve reutilizar a chave já aceita');
        return { messageId: 'synthetic-message-1' };
      }
      throw new Error(`comando Orca inesperado no stub sintético: ${args.join(' ')}`);
    }) as Cli,
  });
  // O percurso de indisponibilidade e fallback continua usando o fake local; na volta,
  // exercita-se o AdaptadorOrca real contra uma CLI injetada que nunca toca a instalação Orca.
  orca.reconciliar = info => adaptadorOrca.reconciliar(info);
  orca.indisponivel = true;
  const exec = await execucao.run(pedido('roteiro', videoId));
  await esperar(async () => (await execucao.status(exec.ref.id)).estado === 'concluida');
  orca.indisponivel = false;

  assert.deepEqual(await roteadora.reconciliar(), { reconciliadas: 0, pendentes: 1 });
  assert.deepEqual(await roteadora.reconciliar(), { reconciliadas: 1, pendentes: 0 });
  assert.deepEqual(await roteadora.reconciliar(), { reconciliadas: 0, pendentes: 0 });
  assert.equal(envios.length, 2, 'só houve retry da mensagem sintética aceita');
  const enviados = envios.map(args => ({
    para: args[args.indexOf('--to') + 1],
    item: args[args.indexOf('--item') + 1],
    corpo: args[args.indexOf('--body') + 1] ?? '',
  }));
  assert.deepEqual(enviados.map(e => e.para), ['bot:TARS-CONTINGENCY-TEST-ONLY', 'bot:TARS-CONTINGENCY-TEST-ONLY']);
  assert.deepEqual(enviados.map(e => e.item), [String(itemSintetico), String(itemSintetico)]);
  const chaves = enviados.map(e => /Chave idempotente: ([^\s(]+)/.exec(e.corpo)?.[1]);
  assert.deepEqual(chaves, [`morph-reconciliacao:${videoId}/roteiro/2`, `morph-reconciliacao:${videoId}/roteiro/2`]);
  assert.ok(enviados.every(e => /não execute a etapa de novo/.test(e.corpo)));
});

test('contingência só vale para etapa pré-autorizada; as outras param com o erro do Orca', async t => {
  const { orca, execucao } = await montar(t, { etapas: ['roteiro'] });
  orca.indisponivel = true;
  await assert.rejects(() => execucao.run(pedido('render_cenas')), (e: unknown) => e instanceof ExecucaoErro && e.status === 503 && /não está pré-autorizada/.test(e.message));
  const { orca: o2, execucao: e2 } = await montar(t, { etapas: [] });
  o2.indisponivel = true;
  await assert.rejects(() => e2.run(pedido('roteiro')), /pré-autorizada/);
});

test('executor antigo volta depois de perder o lease e é impedido de duplicar a execução', async t => {
  let agora = 5_000_000;
  const { orca, roteadora, execucao, db } = await montar(t, { agora: () => agora });
  const velha = await execucao.run(pedido('roteiro')); // o Orca aceita: lease do Orca
  assert.equal(roteadora.leases.atual('video-1', 'roteiro')?.executor, 'orca');
  assert.equal((await execucao.run(pedido('roteiro'))).ref.id, velha.ref.id, 'com o dono vivo, repetir devolve a mesma execução');

  agora += 20 * 60_000; // o Orca some e o lease vence
  orca.indisponivel = true;
  const nova = await execucao.run(pedido('roteiro'));
  assert.notEqual(nova.ref.id, velha.ref.id);
  assert.equal((db.prepare('SELECT estado FROM morph_execucoes WHERE id = ?').get(velha.ref.id) as { estado: string }).estado, 'falhou');
  const lease = roteadora.leases.atual('video-1', 'roteiro')!;
  assert.equal(lease.executor, 'claude');
  assert.equal(lease.token, 3, 'o Orca tentou e liberou o lease 2 antes da CLI assumir');

  // o Orca volta e a execução antiga diz "concluída": o resultado é descartado e o Orca é mandado cancelar
  orca.indisponivel = false;
  orca.estado = 'concluida';
  const antigo = await roteadora.status({ id: velha.ref.id, videoId: 'video-1', etapa: 'roteiro' }, null);
  assert.equal(antigo.estado, 'cancelada');
  assert.match(antigo.detalhe ?? '', /perdeu o lease/);
  assert.ok(orca.chamadas.some(c => c.startsWith('cancel:lease perdido')));
  assert.equal(roteadora.leases.concluir('video-1', 'roteiro', 'orca', 1), false);

  await esperar(async () => (await execucao.status(nova.ref.id)).estado === 'concluida');
  assert.equal(roteadora.leases.atual('video-1', 'roteiro')?.estado, 'concluido');
  await assert.rejects(() => execucao.run(pedido('roteiro')), /já foi concluída/);
  assert.equal(orca.chamadas.filter(c => c.startsWith('run:')).length, 1, 'o Orca rodou a etapa uma vez só');
});

test('modo standalone roda direto pela CLI e a troca de modo não perde execuções nem trocas', async t => {
  const { orca, roteadora, execucao } = await montar(t, { modo: 'standalone' });
  const s = await execucao.run(pedido('direcao', 'video-2'));
  await esperar(async () => (await execucao.status(s.ref.id)).estado === 'concluida');
  assert.deepEqual(orca.chamadas, [], 'nenhuma chamada ao Orca em modo standalone');
  roteadora.modo.definir('orca', 'teste');
  assert.equal((await execucao.status(s.ref.id)).estado, 'concluida');
  assert.equal(roteadora.leases.trocas('video-2').length, 1);
  const cap = await execucao.capacidades();
  assert.equal(cap.modo, 'orca');
  assert.equal(cap.modoPersistido, 'orca');
});

const existe = (p: string) => readFile(p).then(() => true, () => false);

test('lease: vencido não conclui nem renova, mesmo sem outro executor ter assumido', () => {
  let agora = 1_000_000;
  const l = new Leases(new DatabaseSync(':memory:'), () => agora, 60_000);
  const a = l.adquirir('v', 'roteiro', 'claude');
  assert.equal(l.eDono('v', 'roteiro', 'claude', a.token), true);
  agora += 61_000; // venceu, ninguém assumiu
  assert.equal(l.eDono('v', 'roteiro', 'claude', a.token), false);
  assert.equal(l.renovar('v', 'roteiro', 'claude', a.token), false, 'lease vencido não ressuscita');
  assert.equal(l.concluir('v', 'roteiro', 'claude', a.token), false, 'conclusão fora do prazo é rejeitada');
});

/** Guarda do lease para os testes: conta as batidas e usa o relógio injetado, sem tempo fixo. */
const guardaDe = (l: Leases, token: number, batidas: { n: number }) => ({
  renovar: () => { batidas.n++; return l.renovar('v', 'roteiro', 'claude', token); },
  finalizar: () => l.concluir('v', 'roteiro', 'claude', token),
});

test('CLI longa mantém o lease com a batida e conclui mesmo passando do prazo do lease', async t => {
  const dados = await dir(t);
  let agora = 1_000_000;
  const l = new Leases(new DatabaseSync(':memory:'), () => agora, 1000);
  const libera = join(dados, 'libera');
  const a = standalone(dados, `segura:${libera}`, { batidaMs: 20 });
  const lease = l.adquirir('v', 'roteiro', 'claude');
  const ref = { id: 'longa', videoId: 'v', etapa: 'roteiro' };
  const batidas = { n: 0 };
  await a.run(pedido('roteiro', 'v'), ref, guardaDe(l, lease.token, batidas));
  // o relógio anda 3 s (três prazos do lease) em passos menores que o prazo; cada passo espera a batida que o renova
  for (let i = 0; i < 5; i++) {
    const antes = batidas.n;
    agora += 600;
    await esperar(() => batidas.n > antes);
    assert.equal((await a.status(ref)).estado, 'rodando', 'a batida manteve o lease vivo');
  }
  assert.ok(agora - 1_000_000 > 2 * l.ttlMs, 'passou do prazo original várias vezes');
  await writeFile(libera, '');
  await esperar(async () => (await a.status(ref)).estado !== 'rodando');
  assert.equal((await a.status(ref)).estado, 'concluida');
  assert.equal(l.atual('v', 'roteiro')?.estado, 'concluido');
  assert.equal(await existe(join(dados, 'standalone', 'longa', 'saida.txt')), true);
});

test('processo antigo barrado no ponto de gravação: com outro dono, a saída não é gravada', async t => {
  const dados = await dir(t);
  let agora = 1_000_000;
  const l = new Leases(new DatabaseSync(':memory:'), () => agora, 60_000);
  const libera = join(dados, 'libera');
  const a = standalone(dados, `segura:${libera}`, { batidaMs: 60 * 60_000 }); // sem batida: só o ponto de gravação protege
  const velho = l.adquirir('v', 'roteiro', 'claude');
  const ref = { id: 'velho', videoId: 'v', etapa: 'roteiro' };
  await a.run(pedido('roteiro', 'v'), ref, guardaDe(l, velho.token, { n: 0 }));
  agora += 61_000;
  const novo = l.adquirir('v', 'roteiro', 'orca', { autorizada: true, motivo: 'teste' });
  await writeFile(libera, ''); // só agora o processo antigo termina, com o lease já de outro dono
  await esperar(async () => (await a.status(ref)).estado !== 'rodando');
  const s = await a.status(ref);
  assert.equal(s.estado, 'cancelada');
  assert.match(s.detalhe ?? '', /Lease perdido/);
  assert.equal(await existe(join(dados, 'standalone', 'velho', 'saida.txt')), false, 'nada gravado pelo processo antigo');
  assert.equal(l.atual('v', 'roteiro')?.token, novo.token);
  assert.equal(l.atual('v', 'roteiro')?.estado, 'ativo', 'o novo dono segue intacto');
});

test('a batida derruba a CLI quando o lease é perdido, sem esperar o fim do processo', async t => {
  const dados = await dir(t);
  let agora = 1_000_000;
  const l = new Leases(new DatabaseSync(':memory:'), () => agora, 60_000);
  const a = standalone(dados, `segura:${join(dados, 'nunca')}`, { batidaMs: 20 }); // a CLI nunca é liberada: só a batida a encerra
  const velho = l.adquirir('v', 'roteiro', 'claude');
  const ref = { id: 'derrubada', videoId: 'v', etapa: 'roteiro' };
  await a.run(pedido('roteiro', 'v'), ref, guardaDe(l, velho.token, { n: 0 }));
  agora += 61_000;
  l.adquirir('v', 'roteiro', 'orca', { autorizada: true, motivo: 'teste' });
  await esperar(async () => (await a.status(ref)).estado === 'cancelada');
  assert.match((await a.status(ref)).detalhe ?? '', /Lease perdido/);
  assert.equal(await existe(join(dados, 'standalone', 'derrubada', 'saida.txt')), false);
});

test('reconciliação com resposta perdida reenvia a mesma chave e o Orca não cria trabalho novo', async t => {
  const { orca, roteadora, execucao } = await montar(t);
  orca.indisponivel = true;
  const s0 = await execucao.run(pedido('roteiro'));
  await esperar(async () => (await execucao.status(s0.ref.id)).estado === 'concluida');
  orca.indisponivel = false;
  orca.falharDepoisDeAceitar = true; // o Orca aceita a mensagem mas a conexão cai antes da resposta
  assert.deepEqual(await roteadora.reconciliar(), { reconciliadas: 0, pendentes: 1 });
  assert.equal(orca.reconciliacoes.length, 1);
  assert.deepEqual(await roteadora.reconciliar(), { reconciliadas: 1, pendentes: 0 });
  assert.equal(orca.reconciliacoes.length, 1, 'o retry não duplicou o trabalho');
  assert.equal(orca.chavesRecebidas.length, 2);
  assert.equal(orca.chavesRecebidas[0], orca.chavesRecebidas[1], 'mesma chave nas duas tentativas');
  assert.match(orca.chavesRecebidas[0]!, /^morph-reconciliacao:video-1\/roteiro\/\d+$/);
});

test('o código do Standalone não lê credenciais das CLIs', async () => {
  for (const arq of ['adaptador.ts', 'clis.ts', 'lease.ts', 'modo.ts', 'roteador.ts']) {
    const fonte = await readFile(join('server', 'src', 'morph', 'standalone', arq), 'utf8');
    assert.ok(!/auth\.json|credentials\.json|\.codex[\\/'"]|\.claude[\\/'"]|keychain|readFile\(.*(token|senha|password)/i.test(fonte), `${arq} toca em credencial`);
    assert.ok(!/['"]login['"]\s*[,\]]/.test(fonte.replace(/loginOficial[^\n]*/g, '')), `${arq} executaria um login`);
  }
});
