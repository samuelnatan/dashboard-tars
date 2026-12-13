import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ExecucaoFalsa } from '../src/morph/execucao-fake.js';
import { avaliarRoteiro, metasDoDna } from '../src/morph/roteiro-qa.js';

const PORTA = '4441';
const CORPO_SKILL = 'CONTEUDO-SECRETO-DA-SKILL-QUE-NAO-PODE-IR-PARA-O-HANDOFF';

/** Roteiro de fixture bom: blocos B0..B2 e CTA1, fala corrida, sem instrução técnica, sem vícios de texto de IA. */
export const roteiroBom = `# Rega sem molhar

## B0 Gancho

Você já regou a planta certinho e ela amarelou do mesmo jeito? Segura essa pergunta, porque a resposta cabe em dois dedos.

## B1 O teste do dedo

Enfie o dedo na terra até a segunda junta. Se estiver seca, regue. Se ainda estiver úmida, espere mais um dia e confira de novo.

## B2 O prato embaixo do vaso

Água parada no prato apodrece a raiz em poucos dias. Esvazie o prato meia hora depois de regar e a planta agradece com folha nova.

## CTA1 Fecho

Se você quer o passo a passo completo do vaso vertical, o guia está na descrição. Até o próximo vídeo.
`;

/** Roteiro de fixture ruim: vícios de IA, documentação técnica misturada na fala, termo proibido, mesma frase de fecho e estrutura fraca. */
export const roteiroRuim = `# Roteiro ruim

## B1 Abertura

Olá pessoal, neste vídeo vamos mergulhar na rega. Não é só um hábito, é uma sinergia entre você e a planta — e isso muda tudo.

[imagem: close da folha amarela]

## B2 Meio

| Tempo | Imagem |
| --- | --- |
| 00:10 | mão regando |

Ele rega. Ele espera. Ele confere. No fundo, a questão é a sinergia da rega e isso muda tudo.
`;

async function montar(t: import('node:test').TestContext) {
  const brain = await mkdtemp(join(tmpdir(), 'painel-rot-brain-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-rot-dados-'));
  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = PORTA;
  process.env.PAINEL_PUBLIC_URL = 'https://painel-teste.example.ts.net';
  process.env.MORPH_APROVADORES = 'aprovador-x';
  process.env.MORPH_CONEXOES = 'fake';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'fake';
  process.env.MORPH_EXECUCAO = 'fake';
  const { server, portaExecucao, conexoes, roteiroSkills } = await import('../src/main.js');
  conexoes.registrar({
    id: 'claude', nome: 'CLAUDE', cobranca: 'assinatura',
    async descobrir() {
      return {
        disponivel: true, autenticado: true, versao: '1.0', aviso: null, esforcos: ['low', 'medium', 'high'],
        modelos: ['haiku', 'sonnet', 'opus'].map(id => ({ id, nome: id, esforcos: ['low', 'medium', 'high'], origem: 'catalogo' as const, oculto: false })),
      };
    },
  });
  await new Promise<void>(resolve => server.listen(0, 'localhost', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });
  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const host = `localhost:${PORTA}`;
  const publico = 'painel-teste.example.ts.net';
  const pedir = (metodo: string, path: string, corpo?: unknown, como?: string) => new Promise<{ status: number; corpo: any; texto: string; cab: Record<string, unknown> }>((resolve, reject) => {
    const headers: Record<string, string> = { host: como ? publico : host };
    if (como) headers['tailscale-user-login'] = como;
    if (metodo !== 'GET') Object.assign(headers, { 'x-painel': '1', origin: como ? `https://${publico}` : `http://${host}`, 'content-type': 'application/json' });
    const req = request({ host: 'localhost', port: endereco.port, path, method: metodo, headers }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: res.headers['content-type']?.includes('json') ? JSON.parse(texto) : null, texto, cab: res.headers }));
    });
    req.on('error', reject);
    req.end(corpo === undefined ? undefined : JSON.stringify(corpo));
  });
  const criado = await pedir('POST', '/api/morph/canais', { nome: 'Canal Roteiro' });
  assert.equal(criado.status, 201, JSON.stringify(criado.corpo));
  const canal: string = criado.corpo.id;
  const pasta = (await readdir(join(brain, '02-projetos', 'CANAIS')))[0]!;
  const raizCanal = join(brain, '02-projetos', 'CANAIS', pasta);
  const escrever = async (rel: string, conteudo: string) => { const alvo = join(raizCanal, ...rel.split('/')); await mkdir(join(alvo, '..'), { recursive: true }); await writeFile(alvo, conteudo); };
  const episodio = async (id: string) => escrever(`episodios/${id}/episodio.json`, JSON.stringify({ schema_version: 1, channel_id: canal, episode_id: id, title: `Título ${id}` }));
  const dna = await pedir('POST', `/api/morph/canais/${canal}/dna/versoes`, {
    baseVersao: 0, autor: 'Samuel', confirmado: true,
    mudancas: { tom: { texto: 'Direto e acolhedor', regras: ['Sem tom de palestra'], parametros: { termos_proibidos: ['sinergia'] } }, retencao: { parametros: { duracao_minima_s: 15, blocos_minimos: 3 } } },
  });
  assert.equal(dna.status, 201, JSON.stringify(dna.corpo));
  await pedir('POST', '/api/morph/conexoes/testes', {});
  return { pedir, canal, escrever, episodio, brain, raizCanal, pasta, fake: portaExecucao as ExecucaoFalsa, roteiroSkills };
}

test('passo de roteiro: skills e DNA entram no handoff por referência, o hash acompanha as skills e nada é copiado', async t => {
  const { pedir, canal, escrever, episodio, brain, fake, roteiroSkills } = await montar(t);
  // Skills do TARS-BRAIN (fixture) e biblioteca narrativa do canal, só por referência.
  await mkdir(join(brain, '04-memoria', 'skills', 'copywriter'), { recursive: true });
  await writeFile(join(brain, '04-memoria', 'skills', 'copywriter', 'SKILL.md'), `# Copywriter\n${CORPO_SKILL}\n`);
  await escrever('canal/narrativa/NEGADOS/neg-fixture.json', JSON.stringify({ learning_id: 'neg-fixture' }));
  await escrever('planejamento/MODELO-ROTEIRO.md', '# Modelo de roteiro\n');
  await episodio('ep-001');
  const B = `/api/morph/producao/canais/${canal}`;
  const V = `${B}/videos/ep-001`;
  fake.estado = 'concluida';
  const cfg = await pedir('POST', `${B}/esteiras/16x9`, { autor: 'Samuel', confirmado: true, versao: 0, modo: 'copilot', etapas: ['briefing', 'roteiro', 'publicacao'].map(id => ({ id })) });
  assert.equal(cfg.status, 200, JSON.stringify(cfg.corpo));
  await pedir('POST', `${V}/iniciar`, {});
  await pedir('POST', `${V}/etapas/briefing/concluir`, { confirmado: true, referencia: 'briefing' }, 'aprovador-x');

  const refs = (await pedir('GET', `/api/morph/roteiros/${canal}/ep-001/skills`)).corpo;
  const por = (id: string) => refs.referencias.find((r: any) => r.id === id);
  assert.equal(por('copywriter').existe, true);
  assert.match(por('copywriter').sha256, /^[a-f0-9]{64}$/);
  assert.equal(por('humanizer').origem, 'repo', 'o Humanizer vem do guia do motor, por caminho');
  assert.equal(por('humanizer').existe, true);
  assert.equal(por('gerador-de-ganchos').existe, false, 'skill ausente é listada, não inventada');
  assert.ok(refs.ausentes.some((a: string) => a.includes('gerador-de-ganchos')));
  assert.equal(por('modelo-de-roteiro').existe, true);
  assert.ok(refs.referencias.some((r: any) => r.papel === 'biblioteca' && r.caminho === 'canal/narrativa/NEGADOS/neg-fixture.json'));
  assert.ok(!JSON.stringify(refs).includes(CORPO_SKILL), 'o conteúdo da skill não é copiado');

  assert.equal((await pedir('POST', `${V}/etapas/roteiro/rodar`, { confirmado: true })).corpo.resultado, 'em_execucao');
  const pedido = fake.pedidos.at(-1)!;
  assert.equal(pedido.etapa, 'roteiro');
  assert.ok(pedido.handoff.caminhos.includes('brain:04-memoria/skills/copywriter/SKILL.md'));
  assert.ok(pedido.handoff.caminhos.includes('repo:engine/motor-morph/guias/roteiro/humanizar.md'));
  assert.ok(pedido.handoff.caminhos.some(c => c.startsWith('brain:02-projetos/CANAIS/') && c.endsWith('/canal/narrativa/NEGADOS/neg-fixture.json')));
  assert.match(pedido.handoff.delta, /Skills e guias de roteiro \(por referência/);
  // O handoff leva o SHA-256 completo de cada skill e o hash agregado, os mesmos do endpoint de referências.
  assert.ok(pedido.handoff.delta.includes(`copywriter: brain:04-memoria/skills/copywriter/SKILL.md (sha256 ${por('copywriter').sha256})`));
  assert.ok(pedido.handoff.delta.includes(`humanizer: repo:engine/motor-morph/guias/roteiro/humanizar.md (sha256 ${por('humanizer').sha256})`));
  assert.ok(pedido.handoff.delta.includes(`Hash agregado das referências (fotografia usada neste pedido e no hash de entrada do passo): ${refs.hash}`));
  assert.match(refs.hash, /^[a-f0-9]{64}$/);
  assert.match(pedido.handoff.delta, /Não encontradas.*gerador-de-ganchos/);
  assert.match(pedido.handoff.delta, /roteiro\/ROTEIRO-NARRADO\.md/);
  assert.match(pedido.handoff.delta, /roteiro\/ESTRUTURA-NARRATIVA\.md/);
  assert.match(pedido.handoff.delta, /DNA do canal v1/, 'o DNA compilado alimenta o prompt do passo');
  assert.match(pedido.handoff.delta, /Sem tom de palestra/);
  assert.ok(!pedido.handoff.delta.includes(CORPO_SKILL), 'o handoff leva o caminho e o hash, não o conteúdo');
  assert.ok(!/[A-Z]:\\|\/Users\//.test(pedido.handoff.delta), 'sem caminho pessoal no handoff');
  const hist = (await pedir('GET', `${V}/historico`)).corpo.historico as { etapa: string; evento: string; detalhe: string }[];
  assert.ok(hist.some(h => h.etapa === 'roteiro' && h.evento === 'skills_referenciadas' && /ausentes/.test(h.detalhe)));

  // Retomada por hash: mudar uma skill torna o roteiro desatualizado.
  assert.equal((await pedir('GET', V)).corpo.passos.find((p: any) => p.id === 'roteiro').situacao, 'concluida');
  await writeFile(join(brain, '04-memoria', 'skills', 'copywriter', 'SKILL.md'), `# Copywriter\n${CORPO_SKILL} (revisada)\n`);
  assert.equal((await pedir('GET', V)).corpo.passos.find((p: any) => p.id === 'roteiro').situacao, 'desatualizada');
});

test('QA criativo do roteiro: reprova o roteiro ruim com os achados e aprova o bom; roteiro narrado e estrutura são arquivos separados', async t => {
  const { pedir, canal, escrever, episodio } = await montar(t);
  await episodio('ep-002');
  const R = `/api/morph/roteiros/${canal}/ep-002`;
  assert.equal((await pedir('GET', R)).corpo.codigo, 'SEM_ROTEIRO');
  assert.equal((await pedir('POST', `${R}/qa`, {})).status, 404);

  await escrever('episodios/ep-002/roteiro/ROTEIRO-NARRADO.md', roteiroRuim);
  await escrever('episodios/ep-002/roteiro/ESTRUTURA-NARRATIVA.md', '## B1\nImagem: close da folha.\n');
  const aberto = (await pedir('GET', R)).corpo;
  assert.equal(aberto.narrado.caminho, 'episodios/ep-002/roteiro/ROTEIRO-NARRADO.md');
  assert.equal(aberto.api.estrutura, `${R}/estrutura`);
  const texto = await pedir('GET', `${R}/narrado`);
  assert.equal(texto.status, 200);
  assert.match(String(texto.cab['content-type']), /text\/markdown/);
  assert.equal(texto.cab['x-conteudo-sha256'], aberto.narrado.sha256);
  assert.equal(texto.texto, roteiroRuim);
  assert.equal((await pedir('GET', `${R}/estrutura`)).texto.startsWith('## B1'), true);

  const ruim = (await pedir('POST', `${R}/qa`, {})).corpo;
  assert.equal(ruim.veredito, 'reprovado');
  assert.equal(ruim.criterios.naturalidade.situacao, 'reprovado');
  assert.equal(ruim.criterios.separacao.situacao, 'reprovado');
  assert.equal(ruim.criterios.coerencia_dna.situacao, 'reprovado');
  const regras = (c: string) => ruim.criterios[c].achados.map((a: any) => a.regra);
  assert.ok(regras('naturalidade').includes('nao_e_x_e_y'));
  assert.ok(regras('naturalidade').includes('pista_antes_do_ponto'));
  assert.ok(regras('naturalidade').includes('frase_de_efeito'));
  assert.ok(regras('naturalidade').includes('travessao'));
  assert.ok(regras('naturalidade').includes('mesma_abertura_em_fila'));
  assert.ok(regras('separacao').includes('documentacao_na_fala'));
  assert.ok(regras('coerencia_dna').includes('termo_proibido'));
  assert.ok(regras('estrutura').includes('blocos_minimos'));
  assert.ok(ruim.nota < 50);
  assert.equal(ruim.dna.versao, 1);
  assert.deepEqual(ruim.revisaoHumana, ['tom: Sem tom de palestra'], 'regras de texto do DNA ficam para a revisão humana');
  assert.equal((await pedir('GET', `${R}/qa`)).corpo.qa.sha256, ruim.sha256, 'o último QA vale para o roteiro de agora');

  await escrever('episodios/ep-002/roteiro/ROTEIRO-NARRADO.md', roteiroBom);
  assert.equal((await pedir('GET', `${R}/qa`)).corpo.qa, null, 'roteiro mudou: o QA antigo não vale mais');
  const bom = (await pedir('POST', `${R}/qa`, {})).corpo;
  assert.equal(bom.veredito, 'aprovado', JSON.stringify(Object.values(bom.criterios).flatMap((c: any) => c.achados)));
  assert.equal(bom.nota, 100);
  assert.equal(bom.blocos, 4);
  assert.equal(bom.criterios.coerencia_dna.situacao, 'ok');
});

test('QA do roteiro (puro): sem DNA a coerência fica não avaliada, metas do DNA e um fecho repetido reprovam', () => {
  const sem = avaliarRoteiro({ canal: 'c', episodio: 'e', caminho: 'r.md', markdown: roteiroBom });
  assert.equal(sem.veredito, 'aprovado');
  assert.equal(sem.criterios.coerencia_dna.situacao, 'nao_avaliado');
  const metas = metasDoDna({ 'retencao.ppm': { valor: 100 }, 'retencao.duracao_minima_s': { valor: 600 }, 'tom.termos_proibidos': { valor: ['folha'] }, 'x.exigir_cta': { valor: true } });
  const duro = avaliarRoteiro({ canal: 'c', episodio: 'e', caminho: 'r.md', markdown: roteiroBom, metas, dna: { versao: 2, hash: 'h', origem: 'morph' } });
  assert.deepEqual(duro.criterios.coerencia_dna.achados.map(a => a.regra).sort(), ['duracao_minima', 'termo_proibido']);
  const fecho = roteiroBom.replace('Até o próximo vídeo.', 'Confira de novo.').replace('espere mais um dia e confira de novo.', 'espere mais um dia. Confira de novo.');
  assert.equal(avaliarRoteiro({ canal: 'c', episodio: 'e', caminho: 'r.md', markdown: fecho }).criterios.naturalidade.achados.some(a => a.regra === 'mesmo_fecho_em_varios_blocos'), true);
});

test('uma só fotografia das skills por execução: o handoff e o hash de entrada usam a mesma, mesmo se um arquivo muda no meio', async t => {
  const { pedir, canal, episodio, brain, fake, roteiroSkills } = await montar(t);
  await mkdir(join(brain, '04-memoria', 'skills', 'copywriter'), { recursive: true });
  const arq = join(brain, '04-memoria', 'skills', 'copywriter', 'SKILL.md');
  await writeFile(arq, '# Copywriter v1\n');
  await episodio('ep-003');
  const B = `/api/morph/producao/canais/${canal}`;
  const V = `${B}/videos/ep-003`;
  fake.estado = 'concluida';
  assert.equal((await pedir('POST', `${B}/esteiras/16x9`, { autor: 'Samuel', confirmado: true, versao: 0, modo: 'copilot', etapas: ['briefing', 'roteiro', 'publicacao'].map(id => ({ id })) })).status, 200);
  await pedir('POST', `${V}/iniciar`, {});
  await pedir('POST', `${V}/etapas/briefing/concluir`, { confirmado: true, referencia: 'briefing' }, 'aprovador-x');
  const antes = (await pedir('GET', `/api/morph/roteiros/${canal}/ep-003/skills`)).corpo;
  // A skill muda logo depois da fotografia desta execução (simula uma edição durante o pedido).
  const original = roteiroSkills.paraHandoff.bind(roteiroSkills);
  let chamadas = 0;
  roteiroSkills.paraHandoff = async (c: string, v: string) => { chamadas++; const r = await original(c, v); await writeFile(arq, '# Copywriter v2 (editada durante o pedido)\n'); return r; };
  t.after(() => { roteiroSkills.paraHandoff = original; });
  assert.equal((await pedir('POST', `${V}/etapas/roteiro/rodar`, { confirmado: true })).corpo.resultado, 'em_execucao');
  roteiroSkills.paraHandoff = original;
  assert.equal(chamadas, 1, 'uma única fotografia por execução');
  const pedido = fake.pedidos.at(-1)!;
  assert.ok(pedido.handoff.delta.includes(`Hash agregado das referências (fotografia usada neste pedido e no hash de entrada do passo): ${antes.hash}`), 'o handoff carrega a fotografia da execução');
  // O hash de entrada guardado é o da fotografia (v1): com o arquivo já na v2, o passo aparece desatualizado em vez de dar por boa a v2.
  assert.equal((await pedir('GET', V)).corpo.passos.find((p: any) => p.id === 'roteiro').situacao, 'desatualizada');
});
