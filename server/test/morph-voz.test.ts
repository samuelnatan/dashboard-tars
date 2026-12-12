import assert from 'node:assert/strict';
import { createServer, request, type IncomingMessage, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { MotorFalso } from '../src/morph/fake.js';
import { AjusteInvalido, AutorizacoesGasto, ClonagemNaoAutorizada, VozDosCanais, VozOficialAusente } from '../src/morph/voz/canal.js';
import { NarracaoPorBlocos, dividirEmBlocos } from '../src/morph/voz/blocos.js';
import { LocucaoInvalida, importarLocucao } from '../src/morph/voz/locucao.js';
import { FishAudio, GastoNaoAutorizado, GoogleTts, ProvedorFalso, ProvedorIndisponivel, wavDeTeste, type AutorizacaoGasto } from '../src/morph/voz/provedores.js';
import { aplicarRoteiro, diagnosticarTempos, gerarLegendas, lerPalavrasWhisper, paraSrt, paraVtt, TemposInvalidos } from '../src/morph/voz/tempos.js';

const CHAVE = 'chave-secreta-de-teste-123';
const dir = (t: import('node:test').TestContext) => mkdtemp(join(tmpdir(), 'painel-morph-voz-')).then(p => { t.after(() => rm(p, { recursive: true, force: true }).catch(() => undefined)); return p; });
const autorizacao = (provedor: 'fish' | 'google'): AutorizacaoGasto => ({ provedor, por: 'Samuel', motivo: 'teste do sandbox', ate: new Date(Date.now() + 60_000).toISOString(), chamadas: 1 });

interface Sandbox { base: string; pedidos: { metodo: string; url: string; cabecalhos: IncomingMessage['headers']; corpo: string }[]; server: Server }
/** Sandbox local: imita a forma das respostas dos provedores. Nada sai da máquina e nada gasta. */
async function sandbox(t: import('node:test').TestContext, atender: (url: URL, corpo: string) => { status: number; corpo: unknown }): Promise<Sandbox> {
  const pedidos: Sandbox['pedidos'] = [];
  const server = createServer((req, res) => {
    let corpo = '';
    req.on('data', c => { corpo += c; });
    req.on('end', () => {
      pedidos.push({ metodo: req.method ?? '', url: req.url ?? '', cabecalhos: req.headers, corpo });
      const r = atender(new URL(req.url ?? '/', 'http://x'), corpo);
      res.writeHead(r.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(r.corpo));
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const porta = (server.address() as { port: number }).port;
  return { base: `http://127.0.0.1:${porta}`, pedidos, server };
}

test('contrato Fish Audio (sandbox): listar é leitura; gerar sem autorização não envia nada; com autorização usa reference_id e nunca amostra', async t => {
  const sb = await sandbox(t, url => url.pathname === '/model'
    ? { status: 200, corpo: { items: [{ _id: '1a975db6f1be40f4bed2bcc5e495301d', title: 'Patrick Jane', languages: ['pt'] }] } }
    : { status: 200, corpo: {} });
  const fish = new FishAudio({ chave: () => CHAVE, base: sb.base });
  assert.equal(fish.configurado(), true);
  const vozes = await fish.listarVozes({ busca: 'Patrick' });
  assert.deepEqual(vozes, [{ id: '1a975db6f1be40f4bed2bcc5e495301d', nome: 'Patrick Jane', idioma: 'pt' }]);
  assert.equal(sb.pedidos[0]?.cabecalhos.authorization, `Bearer ${CHAVE}`);
  assert.match(sb.pedidos[0]!.url, /title=Patrick/);

  await assert.rejects(() => fish.sintetizar('1a975db6f1be40f4bed2bcc5e495301d', 'Olá', null), GastoNaoAutorizado);
  await assert.rejects(() => fish.sintetizar('x', 'Olá', { ...autorizacao('fish'), ate: new Date(Date.now() - 1000).toISOString() }), GastoNaoAutorizado);
  await assert.rejects(() => fish.sintetizar('x', 'Olá', autorizacao('google') as unknown as AutorizacaoGasto), GastoNaoAutorizado);
  assert.equal(sb.pedidos.filter(p => p.url.startsWith('/v1/tts')).length, 0, 'nenhuma chamada paga sem autorização');

  const a = await fish.sintetizar('1a975db6f1be40f4bed2bcc5e495301d', 'Olá', autorizacao('fish'));
  assert.equal(a.formato, 'mp3');
  const tts = sb.pedidos.find(p => p.url.startsWith('/v1/tts'))!;
  const corpo = JSON.parse(tts.corpo) as Record<string, unknown>;
  assert.equal(corpo.reference_id, '1a975db6f1be40f4bed2bcc5e495301d');
  assert.ok(!('references' in corpo), 'nenhuma amostra de voz é enviada: não clona');
});

test('contrato Google TTS (sandbox): lista vozes por idioma e só sintetiza com autorização', async t => {
  const sb = await sandbox(t, url => url.pathname === '/v1/voices'
    ? { status: 200, corpo: { voices: [{ name: 'pt-BR-Standard-A', languageCodes: ['pt-BR'] }] } }
    : { status: 200, corpo: { audioContent: Buffer.from('mp3-falso').toString('base64') } });
  const g = new GoogleTts({ chave: () => CHAVE, base: sb.base });
  assert.deepEqual(await g.listarVozes({ idioma: 'pt-BR' }), [{ id: 'pt-BR-Standard-A', nome: 'pt-BR-Standard-A', idioma: 'pt-BR' }]);
  assert.equal(sb.pedidos[0]?.cabecalhos['x-goog-api-key'], CHAVE);
  await assert.rejects(() => g.sintetizar('pt-BR-Standard-A', 'Olá', null), GastoNaoAutorizado);
  assert.equal(sb.pedidos.filter(p => p.url.includes('synthesize')).length, 0);
  const a = await g.sintetizar('pt-BR-Standard-A', 'Olá', autorizacao('google'));
  assert.equal(a.bytes.toString(), 'mp3-falso');
});

test('provedor sem chave, chave recusada e falta de crédito viram erro claro, sem vazar a chave', async t => {
  const sem = new FishAudio({ chave: () => undefined, base: 'http://127.0.0.1:9' });
  assert.equal(sem.configurado(), false);
  await assert.rejects(() => sem.listarVozes(), /sem chave/);
  for (const [status, trecho] of [[401, /recusou a chave/], [402, /sem crédito/], [500, /respondeu 500/]] as const) {
    const sb = await sandbox(t, () => ({ status, corpo: { message: `detalhe com ${CHAVE}` } }));
    const f = new GoogleTts({ chave: () => CHAVE, base: sb.base });
    await assert.rejects(() => f.listarVozes(), (e: Error) => e instanceof ProvedorIndisponivel && trecho.test(e.message) && !e.message.includes(CHAVE));
  }
});

test('voz oficial: vem do TARS-BRAIN, nunca é trocada sozinha e falha no provedor não cai em outra voz', async t => {
  const pasta = await dir(t);
  await mkdir(join(pasta, '02-projetos', 'CANAIS', 'beth'), { recursive: true });
  await writeFile(join(pasta, '02-projetos', 'CANAIS', 'beth', 'TARS_VOICE_CONFIG.json'), JSON.stringify({ reference_id: '1a975db6f1be40f4bed2bcc5e495301d', reference_title: 'Patrick Jane' }));
  const canais = new VozDosCanais(new DatabaseSync(':memory:'), pasta);
  assert.deepEqual(canais.oficial('beth'), { provedor: 'fish', id: '1a975db6f1be40f4bed2bcc5e495301d', nome: 'Patrick Jane', origem: 'brain' });
  assert.equal(canais.oficial('outro'), null);
  assert.throws(() => canais.vozParaProducao('outro'), VozOficialAusente);

  assert.throws(() => canais.definirOficial('beth', { provedor: 'fish', id: 'abc' }, { por: 'automatico', motivo: 'melhor voz' }), AjusteInvalido);
  assert.throws(() => canais.definirOficial('beth', { provedor: 'fish', id: 'abc' }, { por: 'Samuel', motivo: '' }), AjusteInvalido);
  assert.equal(canais.oficial('beth')?.origem, 'brain', 'recusas não mudaram nada');

  const fake = new ProvedorFalso();
  fake.falharNaVoz = 'voz-a';
  canais.definirOficial('beth', { provedor: 'fake', id: 'voz-a' }, { por: 'Samuel', motivo: 'escolha dele' });
  const m = new NarracaoPorBlocos(join(pasta, 'voz'), fake);
  await assert.rejects(() => m.gerar('p1', 'Um bloco.', canais.vozParaProducao('beth').id, null), ProvedorIndisponivel);
  assert.deepEqual(fake.chamadas, ['sintetizar:voz-a'], 'a falha não tentou outra voz');
  assert.equal(canais.oficial('beth')?.id, 'voz-a');
});

test('ajustes por canal são versionados: cada gravação cria uma versão e o histórico não se perde', async () => {
  const canais = new VozDosCanais(new DatabaseSync(':memory:'));
  assert.equal(canais.ajustes('beth'), null);
  assert.equal(canais.salvarAjustes('beth', { velocidade: 1.1 }, 'mais rápida').versao, 1);
  assert.equal(canais.salvarAjustes('beth', { velocidade: 0.9, pausas: 'longas' }).versao, 2);
  assert.equal(canais.ajustes('beth')?.valores.pausas, 'longas');
  assert.deepEqual(canais.historicoAjustes('beth').map(v => v.versao), [2, 1]);
  assert.equal(canais.historicoAjustes('beth')[1]?.valores.velocidade, 1.1);
  assert.equal(canais.ajustes('outro'), null, 'ajustes de um canal não vazam para outro');
  assert.throws(() => canais.salvarAjustes('beth', { velocidade: 3 }), AjusteInvalido);
  assert.throws(() => canais.salvarAjustes('beth', { clonar: true }), AjusteInvalido);
  assert.equal(canais.ajustes('beth')?.versao, 2);
});

test('clonagem exige autorização registrada; sem ela a trava falha', async () => {
  const canais = new VozDosCanais(new DatabaseSync(':memory:'));
  assert.throws(() => canais.exigirClonagem('beth'), ClonagemNaoAutorizada);
  assert.throws(() => canais.registrarClonagem('beth', { por: '', motivo: 'x' }), AjusteInvalido);
  canais.registrarClonagem('beth', { por: 'Samuel', motivo: 'voz própria dele' });
  canais.exigirClonagem('beth');
  assert.throws(() => canais.exigirClonagem('outro'), ClonagemNaoAutorizada);
});

test('autorização de gasto: sem registro não há chamada; com registro, o saldo acaba', async () => {
  const g = new AutorizacoesGasto(new DatabaseSync(':memory:'));
  assert.equal(g.reservar('fish'), null);
  assert.throws(() => g.registrar({ provedor: 'fish', por: '', motivo: 'x', ate: new Date(Date.now() + 1000).toISOString(), chamadas: 1 }), AjusteInvalido);
  g.registrar({ provedor: 'fish', por: 'Samuel', motivo: 'amostras', ate: new Date(Date.now() + 60_000).toISOString(), chamadas: 2 });
  assert.ok(g.reservar('fish'));
  assert.ok(g.reservar('fish'));
  assert.equal(g.reservar('fish'), null);
  assert.equal(g.reservar('google'), null);
});

test('regeneração por bloco refaz só o bloco pedido e guarda as versões', async t => {
  const pasta = await dir(t);
  const fake = new ProvedorFalso();
  const m = new NarracaoPorBlocos(pasta, fake);
  const texto = ['Primeiro parágrafo.', 'Segundo parágrafo.', 'Terceiro parágrafo.'].join('\n\n');
  assert.deepEqual(dividirEmBlocos(texto, 30), ['Primeiro parágrafo.', 'Segundo parágrafo.', 'Terceiro parágrafo.']);
  const antes = await m.gerar('p1', texto.replace(/\n\n/g, '\n\n'), 'voz-a', null);
  assert.equal(antes.blocos.length, 1, 'com o limite padrão cabem num bloco só');
  const longo = ['A'.repeat(700) + '.', 'B'.repeat(700) + '.', 'C'.repeat(700) + '.'].join('\n\n');
  const g1 = await m.gerar('p2', longo, 'voz-a', null);
  assert.equal(g1.blocos.length, 3);
  const chamadas = fake.chamadas.length;
  await m.gerar('p2', longo, 'voz-a', null);
  assert.equal(fake.chamadas.length, chamadas, 'nada mudou: nada é refeito');
  const g2 = await m.regenerar('p2', 1, null);
  assert.equal(fake.chamadas.length, chamadas + 1, 'só um bloco foi refeito');
  assert.deepEqual(g2.blocos.map(b => b.versao), [1, 2, 1]);
  const arquivos = (await readdir(join(pasta, 'p2'))).sort();
  assert.ok(arquivos.includes('bloco-002-v1.wav') && arquivos.includes('bloco-002-v2.wav'), 'a versão antiga continua no disco');
  const lido = await m.ler('p2');
  assert.equal(lido?.blocos[1]?.arquivo, 'bloco-002-v2.wav');
  await assert.rejects(() => m.regenerar('p2', 9, null), /Bloco inexistente/);
});

test('amostra de teste é um WAV válido e determinístico', () => {
  const a = wavDeTeste('Olá, mundo', 'voz-a');
  assert.equal(a.subarray(0, 4).toString(), 'RIFF');
  assert.equal(a.subarray(8, 12).toString(), 'WAVE');
  assert.deepEqual(a, wavDeTeste('Olá, mundo', 'voz-a'));
  assert.notDeepEqual(a, wavDeTeste('Olá, mundo', 'voz-b'));
});

test('tempos de palavra viram legenda SRT e VTT com os tempos da fala', () => {
  const palavras = lerPalavrasWhisper({ palavras: [
    { t: 'Olá,', ini: 0.1, fim: 0.5 }, { t: 'mundo.', ini: 0.55, fim: 1.0 },
    { t: 'Esta', ini: 2.5, fim: 2.8 }, { t: 'é', ini: 2.85, fim: 2.95 }, { t: 'a', ini: 3.0, fim: 3.05 }, { t: 'legenda', ini: 3.1, fim: 3.6 },
  ] }, 4);
  const cues = gerarLegendas(palavras);
  assert.deepEqual(cues.map(c => c.texto), ['Olá, mundo.', 'Esta é a legenda']);
  assert.equal(paraSrt(cues).split('\n')[1], '00:00:00,100 --> 00:00:01,000');
  assert.match(paraVtt(cues), /^WEBVTT\n\n00:00:00\.100 --> 00:00:01\.000\nOlá, mundo\./);
  assert.throws(() => lerPalavrasWhisper({ palavras: [] }), TemposInvalidos);
  assert.throws(() => lerPalavrasWhisper({ palavras: [{ t: 'a', ini: 2, fim: 1 }] }), TemposInvalidos);
  assert.throws(() => lerPalavrasWhisper({ palavras: [{ t: 'a', ini: 5, fim: 6 }, { t: 'b', ini: 1, fim: 2 }] }), TemposInvalidos);
  assert.throws(() => lerPalavrasWhisper({ palavras: [{ t: 'a', ini: 0, fim: 99 }] }, 4), TemposInvalidos);
  const longa = gerarLegendas(Array.from({ length: 30 }, (_, i) => ({ t: 'palavra', ini: i * 0.3, fim: i * 0.3 + 0.25 })));
  assert.ok(longa.length > 1 && longa.every(c => c.texto.length <= 84 && c.fim - c.ini <= 6.5));
});

test('locução importada: só arquivo de áudio da pasta de entrada, sem sair dela, e sem custo', async t => {
  const pasta = await dir(t);
  const motor = new MotorFalso();
  const projeto = await motor.criarProjeto({ titulo: 'Teste' });
  const wav = wavDeTeste('x'.repeat(200), 'voz-a');
  await writeFile(join(pasta, 'locucao.wav'), wav);
  await writeFile(join(pasta, 'nao-audio.wav'), Buffer.alloc(5000, 65));
  await writeFile(join(pasta, 'nota.txt'), 'texto');
  const r = await importarLocucao(motor, pasta, projeto.id, 'locucao.wav');
  assert.equal(r.bytes, wav.length);
  assert.equal(motor.locucoes[0]?.nome, 'locucao.wav');
  for (const ruim of ['../fora.wav', 'sub/dentro.wav', 'nota.txt', 'inexistente.wav', 'nao-audio.wav']) {
    await assert.rejects(() => importarLocucao(motor, pasta, projeto.id, ruim), LocucaoInvalida, ruim);
  }
  assert.equal(motor.locucoes.length, 1);
});

test('rotas HTTP de voz com provedor falso: lista, amostra sem autorização de gasto, ajustes e locução', async t => {
  const pasta = await dir(t);
  await mkdir(join(pasta, 'entrada'), { recursive: true });
  await writeFile(join(pasta, 'entrada', 'locucao.wav'), wavDeTeste('x'.repeat(200), 'voz-a'));
  Object.assign(process.env, {
    BRAIN_ROOT: pasta, PAINEL_DADOS: pasta, PAINEL_PORTA: '4412', PAINEL_PUBLIC_URL: '', PAINEL_REVIEW_TEST: '0',
    MORPH_MOTOR: 'fake', MORPH_VOZ: 'fake', MORPH_LOCUCOES: join(pasta, 'entrada'),
  });
  delete process.env.FISH_AUDIO_API_KEY;
  const { server, morph } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });
  const porta = (server.address() as { port: number }).port;
  const pedir = (metodo: string, caminho: string, corpo?: unknown) => new Promise<{ status: number; corpo: any }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: porta, path: caminho, method: metodo, headers: {
      host: 'localhost:4412', ...(corpo ? { 'content-type': 'application/json', 'x-painel': '1', origin: 'http://localhost:4412' } : {}),
    } }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: texto ? JSON.parse(texto) : null }));
    });
    req.on('error', reject);
    req.end(corpo ? JSON.stringify(corpo) : undefined);
  });
  const provedores = (await pedir('GET', '/api/morph/voz/provedores')).corpo as { id: string; configurado: boolean }[];
  assert.deepEqual(provedores.map(p => p.id), ['fish', 'google', 'importada']);
  assert.equal((await pedir('GET', '/api/morph/voz/vozes?provedor=fish')).corpo.length, 2);
  assert.equal((await pedir('GET', '/api/morph/voz/vozes?provedor=nada')).status, 404);
  const amostra = await pedir('POST', '/api/morph/voz/amostra', { provedor: 'fish', voz: 'voz-a', texto: 'Olá' });
  assert.equal(amostra.status, 200);
  assert.equal(Buffer.from(amostra.corpo.base64, 'base64').subarray(0, 4).toString(), 'RIFF');
  assert.equal((await pedir('POST', '/api/morph/voz/amostra', { provedor: 'fish', voz: 'voz-a' })).status, 400);
  const v1 = await pedir('POST', '/api/morph/voz/canais/beth/ajustes', { valores: { velocidade: 1.05 }, nota: 'teste' });
  assert.equal(v1.status, 201);
  assert.equal(v1.corpo.versao, 1);
  assert.equal((await pedir('POST', '/api/morph/voz/canais/beth/ajustes', { valores: { velocidade: 9 } })).status, 400);
  const canal = (await pedir('GET', '/api/morph/voz/canais/beth')).corpo;
  assert.equal(canal.ajustes.versao, 1);
  assert.equal(canal.oficial, null);
  const projeto = await morph.porta.criarProjeto({ titulo: 'Teste' });
  assert.equal((await pedir('POST', '/api/morph/voz/locucao', { projeto: projeto.id, arquivo: 'locucao.wav' })).status, 201);
  assert.equal((await pedir('POST', '/api/morph/voz/locucao', { projeto: projeto.id, arquivo: '../x.wav' })).status, 400);
  assert.equal((await readFile(join(pasta, 'entrada', 'locucao.wav'))).length > 1000, true);
});

// Saída real do whisper_gpu.py do Motor MORPH (Whisper small, GPU da SamPC) sobre uma locução importada de 8,33 s.
const real = (janela: number) => JSON.parse(readFileSync(join(process.cwd(), 'server', 'test', 'fixtures', `tempos-whisper-janela${janela}.json`), 'utf8')) as { palavras: { t: string; ini: number; fim: number }[] };
const ROTEIRO_REAL = 'Olha, eu posso até fazer isso, mas vamos combinar. Alguém precisa pensar antes de apertar o botão. Respira! Agora sim, vamos nessa!';

test('tempos reais do Whisper: a escuta de janela longa sai torta e a conferência pega; a janela curta vira legenda correta', () => {
  const longa = lerPalavrasWhisper(real(28));
  const problemas = diagnosticarTempos(longa, 8.33);
  assert.ok(problemas.some(p => /depois do fim do áudio/.test(p)) && problemas.some(p => /passa da duração/.test(p)), problemas.join('; '));
  assert.throws(() => lerPalavrasWhisper(real(28), 8.33), TemposInvalidos);

  const curta = lerPalavrasWhisper(real(6), 8.33);
  assert.deepEqual(diagnosticarTempos(curta, 8.33), [], 'sem sobreposição, sem letra quebrada e sem tempo além do áudio');
  const palavras = aplicarRoteiro(curta, ROTEIRO_REAL);
  assert.deepEqual(palavras.map(p => p.ini), curta.map(p => p.ini), 'o roteiro troca o texto, nunca os tempos');
  assert.equal(diagnosticarTempos([{ t: 'a\uFFFDb', ini: 0, fim: 1 }], 2).length, 1, 'letra quebrada é acusada');
  const cues = gerarLegendas(palavras);
  assert.ok(cues.length >= 3 && cues.length <= 6);
  assert.equal(cues.map(c => c.texto).join(' '), ROTEIRO_REAL);
  assert.ok(cues.every((c, i) => c.fim > c.ini && (i === 0 || c.ini >= cues[i - 1]!.fim - 0.05)));
  assert.match(paraSrt(cues), /Alguém precisa pensar/);
  assert.throws(() => aplicarRoteiro(curta, 'só três palavras'), TemposInvalidos);
});
