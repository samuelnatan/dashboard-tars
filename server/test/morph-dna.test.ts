import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ExecucaoFalsa } from '../src/morph/execucao-fake.js';

const handoff = { ids: ['v1'], caminhos: ['episodios/e1/DOCS/ROTEIRO.md'], delta: 'Escrever a etapa', criterioDePronto: 'Aprovada no Review Center', limites: 'Sem publicar', destino: 'episodios/e1/DOCS' };

test('API do Channel DNA: versões imutáveis, rascunho só vigora com aprovação, compilador por etapa e versão registrada na execução', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'painel-dna-brain-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-dna-dados-'));
  const canais = join(brain, '02-projetos', 'CANAIS');
  const leg = join(canais, '04-jardim-teste');
  await mkdir(join(leg, 'canal'), { recursive: true });
  await writeFile(join(leg, 'canal', 'canal-dna.json'), JSON.stringify({
    schema_version: '1.0.0', contract: 'canal-dna', channel_id: 'jardim-teste', name: 'Jardim Teste', status: 'piloto',
    editorial: { audience: 'Quem mora em apartamento', promise: 'Jardim vertical sem erro', tone: ['direta', 'acolhedora'], narrative_structures: ['gancho e demonstração'], prohibitions: ['sem promessa de cura'] },
    voice: { persona: 'Helena', provider: 'fish', status: 'aprovada', config: { speed: 1.01 } },
    visual: { palette: { azul: '#4d6383' }, typography: 'Arial', composition_rules: ['16:9'] }, motion: { rules: ['sem reinício'] }, audio: { loudness_lufs: -16, rules: ['voz acima da música'] }, cta: { pattern: 'CTA contextual', count: 3 }, qa_rules: ['conferir sincronismo'],
  }));
  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = '4417';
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
  const host = '127.0.0.1:4417';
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
  const C = '/api/morph/canais';
  const canal = (await pedir('POST', C, { nome: 'Canal do DNA' })).corpo.id as string;
  const D = `${C}/${canal}/dna`;

  // Sem DNA ainda.
  const zero = (await pedir('GET', D)).corpo;
  assert.deepEqual([zero.versao, zero.secoes, zero.somenteLeitura], [0, {}, false]);
  assert.equal((await pedir('POST', `${D}/etapas/roteiro/executar`, { videoId: 'v1', titulo: 'V1', handoff })).status, 409, 'sem DNA vigente não executa');

  // Versão 1: só por pessoa nomeada e confirmada; feedback não entra por aqui.
  const mud1 = { tom: { texto: 'Direto e acolhedor', regras: ['sem gírias'] }, identidade_vocal: { parametros: { velocidade: 1, provedor: 'fish' } }, cores: { parametros: { paleta: ['#4d6383', '#47634f'] } } };
  assert.equal((await pedir('POST', `${D}/versoes`, { baseVersao: 0, mudancas: mud1, confirmado: true })).status, 400, 'sem autor');
  assert.equal((await pedir('POST', `${D}/versoes`, { baseVersao: 0, mudancas: mud1, autor: 'Samuel' })).status, 400, 'sem confirmação');
  assert.equal((await pedir('POST', `${D}/versoes`, { baseVersao: 0, mudancas: mud1, autor: 'Samuel', confirmado: true, origem: 'FEEDBACK' })).status, 400, 'feedback só por rascunho');
  assert.equal((await pedir('POST', `${D}/versoes`, { baseVersao: 0, mudancas: { inventada: { texto: 'x' } }, autor: 'Samuel', confirmado: true })).status, 400);
  const v1 = await pedir('POST', `${D}/versoes`, { baseVersao: 0, mudancas: mud1, autor: 'Samuel', confirmado: true, nota: 'primeira' });
  assert.equal(v1.status, 201);
  assert.deepEqual([v1.corpo.versao, v1.corpo.parentVersao, v1.corpo.origem, v1.corpo.aprovadoPor], [1, null, 'MANUAL', 'Samuel']);
  assert.ok(v1.corpo.camposAlterados.includes('tom.texto'));
  const pastaCanal = join(canais, `05-${canal}`, 'canal', 'dna');
  assert.equal(JSON.parse(await readFile(join(pastaCanal, 'vigente.json'), 'utf8')).versao, 1);
  assert.equal(JSON.parse(await readFile(join(pastaCanal, 'dna-v0001.json'), 'utf8')).hash, v1.corpo.hash);
  assert.equal((await pedir('POST', `${D}/versoes`, { baseVersao: 0, mudancas: mud1, autor: 'Samuel', confirmado: true })).status, 409, 'base desatualizada');

  // Compilador: parâmetros, prompt e "quais campos alimentaram este passo".
  const roteiro1 = (await pedir('GET', `${D}/etapas/roteiro/compilar`)).corpo;
  assert.match(roteiro1.prompt, /Direto e acolhedor/);
  assert.match(roteiro1.prompt, /- sem gírias/);
  assert.deepEqual(roteiro1.campos.map((c: any) => c.caminho), ['tom.texto', 'tom.regras']);
  assert.ok(roteiro1.secoesVazias.includes('marca'), 'a visão mostra o que falta alimentar');
  const voz1 = (await pedir('GET', `${D}/etapas/voz/compilar`)).corpo;
  assert.deepEqual(voz1.parametros['identidade_vocal.velocidade'], { valor: 1, fonte: 'identidade_vocal.parametros.velocidade' });
  const legenda = (await pedir('GET', `${D}/etapas/legenda/compilar`)).corpo;
  assert.deepEqual(Object.keys(legenda.parametros), ['cores.paleta']);
  assert.doesNotMatch(legenda.prompt, /Direto/, 'a legenda não consome o tom');
  assert.equal((await pedir('GET', `${D}/etapas/inexistente/compilar`)).status, 404);

  // Configuração não decorativa: alterar um campo muda parâmetro e prompt da etapa.
  const v2 = await pedir('POST', `${D}/versoes`, { baseVersao: 1, mudancas: { tom: { texto: 'Técnico e sério' }, identidade_vocal: { parametros: { velocidade: 1.1 } } }, autor: 'Samuel', confirmado: true });
  assert.equal(v2.corpo.versao, 2);
  assert.deepEqual(v2.corpo.camposAlterados, ['tom.texto', 'identidade_vocal.parametros.velocidade']);
  const roteiro2 = (await pedir('GET', `${D}/etapas/roteiro/compilar`)).corpo;
  assert.match(roteiro2.prompt, /Técnico e sério/);
  assert.doesNotMatch(roteiro2.prompt, /Direto e acolhedor/);
  assert.notEqual(roteiro2.dnaHash, roteiro1.dnaHash);
  assert.equal((await pedir('GET', `${D}/etapas/voz/compilar`)).corpo.parametros['identidade_vocal.velocidade'].valor, 1.1);
  assert.equal((await pedir('GET', `${D}/etapas/voz/compilar?versao=1`)).corpo.parametros['identidade_vocal.velocidade'].valor, 1, 'versão antiga continua compilável');

  // Rascunho por feedback: não vira vigente sem aprovação explícita de uma pessoa.
  const prop = await pedir('POST', `${D}/rascunhos`, { baseVersao: 2, origem: 'FEEDBACK', fonte: 'Comentário do review: o tom ficou frio', propostoPor: 'assistente', mudancas: { tom: { texto: 'Caloroso e claro' } } });
  assert.equal(prop.status, 201);
  assert.equal(prop.corpo.estado, 'aberto');
  assert.deepEqual(prop.corpo.camposAlterados, ['tom.texto']);
  const rid = prop.corpo.id as string;
  assert.equal((await pedir('GET', D)).corpo.versao, 2, 'a proposta não alterou o DNA vigente');
  assert.doesNotMatch((await pedir('GET', `${D}/etapas/roteiro/compilar`)).corpo.prompt, /Caloroso/);
  assert.equal((await pedir('POST', `${D}/rascunhos/${rid}/aprovar`, { autor: 'Samuel' })).status, 400, 'sem confirmação');
  assert.equal((await pedir('POST', `${D}/rascunhos/${rid}/aprovar`, { confirmado: true })).status, 400, 'sem autor: nada em nome de ninguém');
  assert.equal((await pedir('GET', D)).corpo.versao, 2);
  const apr = await pedir('POST', `${D}/rascunhos/${rid}/aprovar`, { autor: 'Samuel', confirmado: true });
  assert.equal(apr.status, 201);
  assert.deepEqual([apr.corpo.versao.versao, apr.corpo.versao.origem, apr.corpo.versao.aprovadoPor, apr.corpo.rascunho.estado, apr.corpo.rascunho.versaoResultante], [3, 'FEEDBACK', 'Samuel', 'aprovado', 3]);
  assert.match((await pedir('GET', `${D}/etapas/roteiro/compilar`)).corpo.prompt, /Caloroso e claro/);
  assert.equal((await pedir('POST', `${D}/rascunhos/${rid}/aprovar`, { autor: 'Samuel', confirmado: true })).status, 409, 'já decidido');

  // Rejeitar não cria versão; proposta sobre base velha não é aprovada.
  const r2 = (await pedir('POST', `${D}/rascunhos`, { baseVersao: 3, mudancas: { marca: { texto: 'Marca X' } } })).corpo.id;
  assert.equal((await pedir('POST', `${D}/rascunhos/${r2}/rejeitar`, { autor: 'Samuel', confirmado: true, motivo: 'não' })).corpo.estado, 'rejeitado');
  assert.equal((await pedir('GET', D)).corpo.versao, 3);
  const r3 = (await pedir('POST', `${D}/rascunhos`, { baseVersao: 3, mudancas: { marca: { texto: 'Marca Y' } } })).corpo.id;
  assert.equal((await pedir('POST', `${D}/versoes`, { baseVersao: 3, mudancas: { ganchos: { regras: ['pergunta no primeiro segundo'] } }, autor: 'Samuel', confirmado: true })).corpo.versao, 4);
  const velho = await pedir('POST', `${D}/rascunhos/${r3}/aprovar`, { autor: 'Samuel', confirmado: true });
  assert.equal(velho.status, 409);
  assert.equal(velho.corpo.codigo, 'BASE_DESATUALIZADA');
  assert.equal((await pedir('GET', `${D}/rascunhos/${r3}`)).corpo.estado, 'aberto');
  assert.equal((await pedir('POST', `${D}/rascunhos`, { baseVersao: 3, mudancas: { marca: { texto: 'Z' } } })).status, 409, 'proposta também parte da vigente');

  // Versão usada fica registrada na execução (e na produção).
  const ex1 = await pedir('POST', `${D}/etapas/roteiro/executar`, { videoId: 'v1', titulo: 'Vídeo 1', handoff });
  assert.equal(ex1.status, 202);
  assert.equal(ex1.corpo.dna.versao, 4);
  assert.deepEqual(ex1.corpo.dna.campos.filter((c: string) => c.startsWith('tom')), ['tom.texto', 'tom.regras']);
  const enviado = fake.pedidos.at(-1)!;
  assert.match(enviado.handoff.delta, /DNA do canal v4/);
  assert.match(enviado.handoff.delta, /Caloroso e claro/);
  assert.match(enviado.handoff.delta, /pergunta no primeiro segundo/);
  await pedir('POST', `${D}/versoes`, { baseVersao: 4, mudancas: { identidade_vocal: { parametros: { velocidade: 0.9 } } }, autor: 'Samuel', confirmado: true });
  const ex2 = await pedir('POST', `${D}/etapas/voz/executar`, { videoId: 'v1', titulo: 'Vídeo 1', handoff });
  assert.equal(ex2.corpo.dna.versao, 5);
  assert.match(fake.pedidos.at(-1)!.handoff.delta, /identidade_vocal\.velocidade=0\.9/);
  const repetida = await pedir('POST', `${D}/etapas/roteiro/executar`, { videoId: 'v1', titulo: 'Vídeo 1', handoff });
  assert.equal(repetida.corpo.execucao.ref.id, ex1.corpo.execucao.ref.id);
  assert.equal(repetida.corpo.dna.versao, 4, 'a execução aberta mantém a versão com que saiu');
  const usos = (await pedir('GET', `${D}/usos?videoId=v1`)).corpo.usos;
  assert.deepEqual(usos.map((u: any) => [u.etapa, u.versao]), [['roteiro', 4], ['voz', 5]]);
  assert.equal((await pedir('GET', `${D}/versoes`)).corpo.vigente, 5);

  // Concorrência: 5 versões sobre a mesma base, só uma vence.
  const corr = await Promise.all([1, 2, 3, 4, 5].map(i => pedir('POST', `${D}/versoes`, { baseVersao: 5, mudancas: { marca: { texto: `M${i}` } }, autor: 'Samuel', confirmado: true })));
  assert.deepEqual(corr.map(r => r.status).sort(), [201, 409, 409, 409, 409]);

  // Aprovar e rejeitar o mesmo rascunho ao mesmo tempo: só uma decisão vale e o estado nunca contradiz a versão gravada.
  for (let i = 0; i < 6; i++) {
    const vig = (await pedir('GET', `${D}/versoes`)).corpo.vigente;
    const rid2 = (await pedir('POST', `${D}/rascunhos`, { baseVersao: vig, mudancas: { marca: { texto: `Corrida ${i}` } } })).corpo.id;
    const pares = await Promise.all([
      pedir('POST', `${D}/rascunhos/${rid2}/aprovar`, { autor: 'Samuel', confirmado: true }),
      pedir('POST', `${D}/rascunhos/${rid2}/rejeitar`, { autor: 'Samuel', confirmado: true, motivo: 'não' }),
    ]);
    assert.deepEqual(pares.map(r => r.status).sort(), [201, 409], `rodada ${i}: exatamente uma decisão vence`);
    const fim = (await pedir('GET', `${D}/rascunhos/${rid2}`)).corpo;
    const vigDepois = (await pedir('GET', `${D}/versoes`)).corpo.vigente;
    if (fim.estado === 'aprovado') { assert.equal(vigDepois, vig + 1); assert.equal(fim.versaoResultante, vig + 1); }
    else { assert.equal(fim.estado, 'rejeitado'); assert.equal(vigDepois, vig, 'rejeitado não pode ter gerado versão'); assert.equal(fim.versaoResultante, null); }
  }

  // O uso da versão do DNA já está registrado quando o handoff sai; handoff recusado não deixa uso órfão.
  const janela: { usos: any[] | null } = { usos: null };
  fake.aoRodar = async () => { janela.usos = (await pedir('GET', `${D}/usos?videoId=v-janela`)).corpo.usos; };
  const exJanela = await pedir('POST', `${D}/etapas/roteiro/executar`, { videoId: 'v-janela', titulo: 'Janela', handoff });
  fake.aoRodar = null;
  assert.equal(exJanela.status, 202);
  assert.equal(janela.usos?.length, 1, 'uso gravado antes do handoff');
  assert.equal(janela.usos?.[0].versao, exJanela.corpo.dna.versao);
  assert.equal(janela.usos?.[0].execucaoId, exJanela.corpo.execucao.ref.id);
  fake.indisponivel = true;
  const recusada = await pedir('POST', `${D}/etapas/voz/executar`, { videoId: 'v-recusado', titulo: 'R', handoff });
  fake.indisponivel = false;
  assert.ok(recusada.status >= 400);
  assert.deepEqual((await pedir('GET', `${D}/usos?videoId=v-recusado`)).corpo.usos, [], 'sem execução, sem uso');

  // Canal legado (Jardim): leitura e compilação sim; escrita e execução não.
  const L = `${C}/jardim-teste/dna`;
  const leitura = (await pedir('GET', L)).corpo;
  assert.deepEqual([leitura.origem, leitura.somenteLeitura, leitura.versao], ['legado', true, 0]);
  assert.equal(leitura.secoes.publico.texto, 'Quem mora em apartamento');
  assert.deepEqual(leitura.secoes.tom.regras, ['direta', 'acolhedora']);
  const leg1 = (await pedir('GET', `${L}/etapas/roteiro/compilar`)).corpo;
  assert.match(leg1.prompt, /Jardim vertical sem erro/);
  assert.equal(leg1.origem, 'legado');
  assert.equal((await pedir('POST', `${L}/versoes`, { baseVersao: 0, mudancas: { tom: { texto: 'x' } }, autor: 'Samuel', confirmado: true })).status, 409);
  assert.equal((await pedir('POST', `${L}/rascunhos`, { baseVersao: 0, mudancas: { tom: { texto: 'x' } } })).status, 409);
  assert.equal((await pedir('POST', `${L}/etapas/roteiro/executar`, { videoId: 'v1', titulo: 'x', handoff })).status, 409);
  assert.match(await readFile(join(leg, 'canal', 'canal-dna.json'), 'utf8'), /"name":"Jardim Teste"|"name": "Jardim Teste"/, 'o arquivo legado não foi tocado');

  // Adulteração: versão vigente alterada no disco não é usada.
  const vigente = (JSON.parse(await readFile(join(pastaCanal, 'vigente.json'), 'utf8')) as { versao: number }).versao;
  assert.equal(vigente, (await pedir('GET', `${D}/versoes`)).corpo.vigente, 'vigente.json acompanha a última versão gravada (corridas incluídas)');
  const alvo = join(pastaCanal, `dna-v${String(vigente).padStart(4, '0')}.json`);
  await writeFile(alvo, (await readFile(alvo, 'utf8')).replace(/"texto": "(M\d|Corrida \d)"/, '"texto": "ADULTERADO"'));
  const adult = await pedir('GET', D);
  assert.equal(adult.status, 409);
  assert.equal(adult.corpo.codigo, 'DNA_ADULTERADO');
});
