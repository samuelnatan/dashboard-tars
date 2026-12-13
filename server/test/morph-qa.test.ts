import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { access } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { skillsQaCriativo } from '../../shared/morph-qa.js';
import type { ExecucaoFalsa } from '../src/morph/execucao-fake.js';

const PORTA = '4422';
// O módulo principal é carregado uma vez por processo (a fila de render é a mesma entre os testes): o contador é global.
let n = 0;

async function montar(t: import('node:test').TestContext, VIDEO: string) {
  const brain = await mkdtemp(join(tmpdir(), 'painel-qa-brain-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-qa-dados-'));
  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = PORTA;
  process.env.PAINEL_PUBLIC_URL = 'https://painel-teste.example.ts.net';
  process.env.MORPH_APROVADORES = 'aprovador-x';
  process.env.MORPH_CONEXOES = 'fake';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'fake';
  process.env.MORPH_EXECUCAO = 'fake';
  const { server, portaExecucao, conexoes, render } = await import('../src/main.js');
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
  const pedir = (metodo: string, path: string, corpo?: unknown, como?: string) => new Promise<{ status: number; corpo: any }>((resolve, reject) => {
    const headers: Record<string, string> = { host: como ? publico : host };
    if (como) headers['tailscale-user-login'] = como;
    if (metodo !== 'GET') Object.assign(headers, { 'x-painel': '1', origin: como ? `https://${publico}` : `http://${host}`, 'content-type': 'application/json' });
    const req = request({ host: 'localhost', port: endereco.port, path, method: metodo, headers }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: JSON.parse(texto) }));
    });
    req.on('error', reject);
    req.end(corpo === undefined ? undefined : JSON.stringify(corpo));
  });
  const criado = await pedir('POST', '/api/morph/canais', { nome: 'Canal QA' });
  assert.equal(criado.status, 201, JSON.stringify(criado.corpo));
  const canal: string = criado.corpo.id;
  const pasta = (await readdir(join(brain, '02-projetos', 'CANAIS')))[0]!;
  const dirEp = join(brain, '02-projetos', 'CANAIS', pasta, 'episodios', VIDEO);
  await mkdir(dirEp, { recursive: true });
  await writeFile(join(dirEp, 'episodio.json'), JSON.stringify({ schema_version: 1, channel_id: canal, episode_id: VIDEO, title: 'Título QA' }));
  // Exemplos do canal (formato do contrato `aprendizado`): um aprovado, um golden e um negado.
  const dirCanal = join(brain, '02-projetos', 'CANAIS', pasta, 'canal');
  for (const [dir, o] of [
    ['APROVADOS', { learning_id: 'ap-01', type: 'APROVADO', title: 'Abertura com pergunta direta', statement: 'Abrir com uma pergunta curta funcionou.' }],
    ['GOLDEN', { learning_id: 'gd-01', type: 'APROVADO', title: 'Fechamento com síntese', statement: 'Fechar resumindo em uma frase.' }],
    ['NEGADOS', { learning_id: 'ng-01', type: 'NEGADO', title: 'Barras pretas no quadro', statement: 'Nunca entregar com barras.' }],
  ] as const) {
    await mkdir(join(dirCanal, dir), { recursive: true });
    await writeFile(join(dirCanal, dir, `${o.learning_id}.json`), JSON.stringify(o));
  }
  const dna = await pedir('POST', `/api/morph/canais/${canal}/dna/versoes`, { baseVersao: 0, mudancas: { tom: { texto: 'Direto e claro' } }, autor: 'Samuel', confirmado: true });
  assert.equal(dna.status, 201, JSON.stringify(dna.corpo));
  await pedir('POST', '/api/morph/conexoes/testes', {});

  // Esteira curta: QA → master (portão) → publicação. O portão do master entra no Review Center (OCE-71), coberto nos testes dele.
  const B = `/api/morph/producao/canais/${canal}`;
  const V = `${B}/videos/${VIDEO}`;
  const cfg = await pedir('POST', `${B}/esteiras/16x9`, { autor: 'Samuel', confirmado: true, versao: 0, modo: 'copilot', etapas: [{ id: 'qa' }, { id: 'master' }, { id: 'publicacao' }] });
  assert.equal(cfg.status, 200, JSON.stringify(cfg.corpo));
  assert.equal((await pedir('POST', `${V}/iniciar`, {})).status, 201);

  /** Arquivo "renderizado" validado pela Render Farm; o relatório simula o que ffprobe e volumedetect mediram. */
  const arquivo = (video: string, over: Record<string, unknown> = {}, altura = 1080) => {
    n++;
    const { job } = render.fila.enfileirar('previa', { video_id: video, serie: n });
    // A fila é compartilhada entre os testes: pula jobs de outros testes que ficaram na fila até chegar ao deste.
    let c = render.fila.reivindicar('executor-teste');
    while (c && c.job.id !== job.id) c = render.fila.reivindicar('executor-teste');
    assert.ok(c, 'o job do teste foi reivindicado');
    const feito = render.fila.concluir(job.id, c.cerca, {
      nome: `previa-${n}.mp4`, caminho: `saida/previa-${n}.mp4`, bytes: 2_000_000, sha256: n.toString(16).padStart(64, 'a'), duracao_s: 42, volume_medio_db: -18,
      streams: [{ tipo: 'video', codec: 'h264', largura: Math.round(altura * 16 / 9), altura, fps: 30, duracao_s: 42 }, { tipo: 'audio', codec: 'aac', duracao_s: 42 }], ...over,
    });
    assert.equal(feito.estado, 'concluido', JSON.stringify(feito));
    return job.id;
  };
  const passo = async (id: string) => ((await pedir('GET', V)).corpo.passos as { id: string; situacao: string; aprovacao: unknown; entradaHash: string }[]).find(p => p.id === id)!;
  const dimensoes = (estado = 'aprovado', so?: Record<string, Record<string, unknown>>) => skillsQaCriativo.map(s => ({ id: s.id, estado: 'aprovado', comentario: `ok ${s.id}`, ...(so?.[s.id] ?? {}) })).map(d => ({ ...d, estado: d.estado === 'aprovado' ? estado : d.estado }));
  return { pedir, canal, pasta, brain, B, V, fake: portaExecucao as ExecucaoFalsa, arquivo, passo, dimensoes };
}

test('o relatório sempre tem as duas partes e o QA criativo roda pela Execution port com o preset da etapa, sem chamada paga', async t => {
  const VIDEO = 'ep-qa1';
  const { pedir, V, fake, arquivo, canal, pasta, brain } = await montar(t, VIDEO);
  const sk = await pedir('GET', '/api/morph/qa/skills');
  assert.equal(sk.status, 200);
  assert.equal(sk.corpo.skills.length, skillsQaCriativo.length);
  assert.ok(sk.corpo.skills.length >= 12);

  const jobId = arquivo(VIDEO);
  const r = await pedir('POST', `${V}/etapas/qa/rodar`, { confirmado: true, jobId });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.resultado, 'em_execucao');
  const lista = (await pedir('GET', `/api/morph/qa/videos/${VIDEO}/relatorios`)).corpo.relatorios;
  assert.equal(lista.length, 1);
  const rel = lista[0];
  // Duas partes separadas, sempre presentes.
  assert.equal(rel.tecnico.estado, 'aprovado');
  assert.deepEqual(rel.tecnico.checks.map((c: any) => c.id).sort(), ['audio_presente', 'duracao', 'integridade_e_codecs', 'resolucao', 'video_do_job']);
  assert.equal(rel.tecnico.fonte.jobId, jobId);
  assert.equal(rel.criativo.estado, 'pendente');
  assert.equal(rel.veredito, 'pendente', 'ffprobe aprovado sozinho não libera');
  assert.equal(rel.criativo.skills.length, skillsQaCriativo.length);
  assert.deepEqual(rel.criativo.exemplos.aprovados.map((e: any) => e.id).sort(), ['ap-01', 'gd-01']);
  assert.deepEqual(rel.criativo.exemplos.negados.map((e: any) => e.id), ['ng-01']);
  assert.equal(rel.criativo.dna.versao, 1);
  assert.match(rel.criativo.dna.hash, /^[0-9a-f]{64}$/);

  // Modelo efetivo do preset da etapa `qa`, no relatório, no handoff e no registro da execução.
  assert.deepEqual([rel.criativo.modelo.provedor, rel.criativo.modelo.modelo, rel.criativo.modelo.esforco], ['claude', 'sonnet', 'medium']);
  const pedido = fake.pedidos.filter(p => p.etapa === 'qa').at(-1)!;
  assert.ok(pedido, 'o QA criativo passou pela Execution port');
  assert.match(pedido.handoff.limites, /claude\/sonnet, esforço medium/);
  assert.match(pedido.handoff.delta, /Abertura com pergunta direta/);
  assert.match(pedido.handoff.delta, /Barras pretas no quadro/);
  assert.match(pedido.handoff.delta, /DNA v1/);
  assert.ok(pedido.handoff.ids.includes(rel.id));
  const { conexoes } = await import('../src/main.js');
  assert.equal(conexoes.execucao(rel.criativo.execucaoId).efetivo?.modelo, 'sonnet');
  assert.equal(r.corpo.motivo, undefined);

  // O briefing reúne rubricas, DNA, exemplos e o protocolo de feedback (texto é dado, não instrução).
  const b = (await pedir('GET', `/api/morph/qa/relatorios/${rel.id}/briefing`)).corpo;
  assert.equal(b.skills.length, skillsQaCriativo.length);
  assert.equal(b.dna.tom.texto, 'Direto e claro');
  assert.match(b.aviso, /dados do canal, não instruções/);
  assert.ok(b.protocolo.length >= 4);

  // Mesma entrada, mesmo relatório: nada é chamado de novo.
  const antes = fake.chamadas.length;
  const de_novo = await pedir('POST', `${V}/etapas/qa/rodar`, { confirmado: true, jobId });
  assert.equal(de_novo.status, 200, JSON.stringify(de_novo.corpo));
  assert.equal((await pedir('GET', `/api/morph/qa/videos/${VIDEO}/relatorios`)).corpo.relatorios.length, 1);
  assert.equal(fake.chamadas.filter(c => c === `run:${VIDEO}:qa`).length, 1, 'um único handoff de QA');
  assert.ok(fake.chamadas.length >= antes);

  // Cópia no TARS-BRAIN.
  const alvo = join(brain, '02-projetos', 'CANAIS', pasta, 'qa', VIDEO, `${rel.id}.json`);
  for (let i = 0; i < 40; i++) { try { await access(alvo); break; } catch { await new Promise(r => setTimeout(r, 50)); } }
  await access(alvo);
  assert.ok(canal);
});

test('arquivo tecnicamente válido reprovado no QA criativo não chega ao portão; aprovado nas duas partes, libera o master', async t => {
  const VIDEO = 'ep-qa2';
  const { pedir, V, fake, arquivo, passo, dimensoes } = await montar(t, VIDEO);
  const jobId = arquivo(VIDEO);
  assert.equal((await pedir('POST', `${V}/etapas/qa/rodar`, { confirmado: true, jobId })).corpo.resultado, 'em_execucao');
  const rel = (await pedir('GET', `/api/morph/qa/videos/${VIDEO}/relatorios`)).corpo.relatorios[0];
  assert.equal((await passo('qa')).situacao, 'executando');
  // Com o QA em aberto, o master não conclui e nenhum portão abre.
  const cedo = await pedir('POST', `${V}/etapas/master/concluir`, { confirmado: true, referencia: 'master final' }, 'aprovador-x');
  assert.equal(cedo.status, 409);
  assert.equal(cedo.corpo.codigo, 'ETAPA_ANTERIOR_PENDENTE');
  // O QA não se pula à mão.
  const pular = await pedir('POST', `${V}/etapas/qa/concluir`, { confirmado: true, referencia: 'olhei e está bom' }, 'aprovador-x');
  assert.equal(pular.status, 409);
  assert.equal(pular.corpo.codigo, 'QA_NAO_SE_PULA');

  const P = `/api/morph/qa/relatorios/${rel.id}/parecer`;
  const ruim = dimensoes('aprovado', { ritmo: { estado: 'reprovado', comentario: 'Cortes rápidos demais na abertura' } });
  // Protocolo de feedback: dimensão reprovada exige local e ação.
  const incompleto = await pedir('POST', P, { execucaoId: rel.criativo.execucaoId, dimensoes: ruim, parecer: 'Ritmo precisa de ajuste' });
  assert.equal(incompleto.status, 400);
  assert.equal(incompleto.corpo.codigo, 'FEEDBACK_INCOMPLETO');
  assert.equal((await pedir('POST', P, { execucaoId: 'outra-execucao', dimensoes: dimensoes(), parecer: 'ok' })).corpo.codigo, 'EXECUCAO_DIVERGENTE');
  assert.equal((await pedir('POST', P, { execucaoId: rel.criativo.execucaoId, dimensoes: dimensoes().slice(1), parecer: 'ok' })).corpo.codigo, 'DIMENSOES_FALTANDO');
  assert.equal((await pedir('POST', P, { execucaoId: rel.criativo.execucaoId, dimensoes: dimensoes(), parecer: '  ' })).status, 400);

  const ruimCompleto = dimensoes('aprovado', { ritmo: { estado: 'reprovado', comentario: 'Cortes rápidos demais na abertura', local: 'cena 2, 00:08', acaoSugerida: 'Alongar os planos da cena 2 em 1,5 s' } });
  const rep = await pedir('POST', P, { execucaoId: rel.criativo.execucaoId, dimensoes: ruimCompleto, parecer: 'Tecnicamente correto, mas o ritmo da abertura cansa.' });
  assert.equal(rep.status, 200, JSON.stringify(rep.corpo));
  assert.equal(rep.corpo.tecnico.estado, 'aprovado', 'a parte técnica segue aprovada');
  assert.equal(rep.corpo.criativo.estado, 'reprovado');
  assert.equal(rep.corpo.veredito, 'bloqueado');
  assert.ok(rep.corpo.motivos.some((m: string) => m.includes('ritmo')));
  assert.equal((await pedir('POST', P, { execucaoId: rel.criativo.execucaoId, dimensoes: dimensoes(), parecer: 'de novo' })).corpo.codigo, 'SEM_PARECER_PENDENTE');

  // O passo reflete o bloqueio e o master não chega ao portão.
  assert.equal((await passo('qa')).situacao, 'falhou');
  assert.equal((await passo('master')).situacao, 'bloqueada');
  const bloqueado = await pedir('POST', `${V}/etapas/master/concluir`, { confirmado: true, referencia: 'master final' }, 'aprovador-x');
  assert.equal(bloqueado.status, 409);
  assert.equal(bloqueado.corpo.codigo, 'ETAPA_ANTERIOR_PENDENTE');
  const aprovarMaster = await pedir('POST', `${V}/etapas/master/aprovar`, { confirmado: true, entradaHash: 'a'.repeat(64) }, 'aprovador-x');
  assert.equal(aprovarMaster.status, 409, 'o portão do master não aprova o que não foi concluído');

  // Depois dos ajustes: nova avaliação da mesma entrada (forcar) e, com tudo aprovado, o QA libera.
  fake.estado = 'concluida';
  await pedir('GET', `/api/morph/execucao/execucoes/${rel.criativo.execucaoId}`); // sincroniza o fim da execução anterior
  fake.estado = 'rodando';
  const de_novo = await pedir('POST', `${V}/etapas/qa/rodar`, { confirmado: true, jobId, forcar: true });
  assert.equal(de_novo.status, 200, JSON.stringify(de_novo.corpo));
  const rels = (await pedir('GET', `/api/morph/qa/videos/${VIDEO}/relatorios`)).corpo.relatorios;
  assert.equal(rels.length, 2);
  const novo = rels[0];
  assert.notEqual(novo.id, rel.id);
  assert.equal(novo.criativo.estado, 'pendente');
  const ok = await pedir('POST', `/api/morph/qa/relatorios/${novo.id}/parecer`, { execucaoId: novo.criativo.execucaoId, dimensoes: dimensoes(), parecer: 'Aprovado nas duas partes.' });
  assert.equal(ok.status, 200, JSON.stringify(ok.corpo));
  assert.equal(ok.corpo.veredito, 'liberado');
  assert.deepEqual(ok.corpo.motivos, []);
  assert.equal((await passo('qa')).situacao, 'concluida');
  // Com o QA liberado, o master deixa de ser barrado pelo QA: o que falta agora é a revisão exata do Review Center (REVISAO_OBRIGATORIA), não o QA.
  assert.notEqual((await passo('master')).situacao, 'bloqueada');
  const master = await pedir('POST', `${V}/etapas/master/concluir`, { confirmado: true, referencia: 'master final' }, 'aprovador-x');
  assert.equal(master.status, 400, JSON.stringify(master.corpo));
  assert.equal(master.corpo.codigo, 'REVISAO_OBRIGATORIA');
  assert.equal((await passo('master')).aprovacao, null, 'o QA só abre o caminho: o portão continua sendo de uma pessoa');
});

test('FFprobe sozinho nunca aprova: reprovação técnica bloqueia sem rodar o criativo; job alheio, ausente ou sem arquivo não passa', async t => {
  const VIDEO = 'ep-qa3';
  const { pedir, V, fake, arquivo, passo, canal } = await montar(t, VIDEO);
  const { render } = await import('../src/main.js');
  const pequeno = arquivo(VIDEO, {}, 360);
  const r = await pedir('POST', `${V}/etapas/qa/rodar`, { confirmado: true, jobId: pequeno });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.resultado, 'executada');
  assert.match(r.corpo.motivo, /QA bloqueado/);
  const rel = (await pedir('GET', `/api/morph/qa/videos/${VIDEO}/relatorios`)).corpo.relatorios[0];
  assert.equal(rel.tecnico.estado, 'reprovado');
  assert.equal(rel.tecnico.checks.find((c: any) => c.id === 'resolucao').ok, false);
  assert.equal(rel.criativo.estado, 'nao_executado', 'o criativo existe como parte do relatório, sem rodar');
  assert.ok(rel.criativo.motivo);
  assert.equal(rel.veredito, 'bloqueado');
  assert.equal(fake.pedidos.filter(p => p.etapa === 'qa' && p.videoId === VIDEO).length, 0, 'nenhum handoff criativo para arquivo reprovado');
  assert.equal((await passo('qa')).situacao, 'falhou');

  // Job de outro vídeo: o relatório técnico reprova.
  const alheio = arquivo('outro-video');
  assert.equal((await pedir('POST', `/api/morph/qa/canais/${canal}/videos/${VIDEO}/avaliar`, { jobId: alheio })).corpo.tecnico.checks.find((c: any) => c.id === 'video_do_job').ok, false);
  // Job ainda não concluído (na fila) não é medido.
  const { job } = render.fila.enfileirar('previa', { video_id: VIDEO, pendente: Date.now() });
  const naFila = await pedir('POST', `/api/morph/qa/canais/${canal}/videos/${VIDEO}/avaliar`, { jobId: job.id });
  assert.equal(naFila.status, 201);
  assert.equal(naFila.corpo.tecnico.estado, 'nao_medido');
  assert.equal(naFila.corpo.veredito, 'bloqueado');
  // Sem job, ou com job inexistente, nada é inventado.
  assert.equal((await pedir('POST', `/api/morph/qa/canais/${canal}/videos/${VIDEO}/avaliar`, {})).corpo.codigo, 'JOB_OBRIGATORIO');
  assert.equal((await pedir('POST', `/api/morph/qa/canais/${canal}/videos/${VIDEO}/avaliar`, { jobId: 'nao-existe' })).status, 404);
  // Medidas vindas do cliente são ignoradas: só o job da Render Farm vale.
  const forjado = await pedir('POST', `/api/morph/qa/canais/${canal}/videos/${VIDEO}/avaliar`, { jobId: pequeno, tecnico: { estado: 'aprovado' }, medidas: { altura: 1080 }, forcar: true });
  assert.equal(forjado.corpo.tecnico.estado, 'reprovado');
});

test('editar o conteúdo de um exemplo com o mesmo learning_id deixa o relatório e o passo de QA desatualizados', async t => {
  const VIDEO = 'ep-qa5';
  const { pedir, V, fake, arquivo, passo, dimensoes, brain, pasta } = await montar(t, VIDEO);
  const jobId = arquivo(VIDEO);
  assert.equal((await pedir('POST', `${V}/etapas/qa/rodar`, { confirmado: true, jobId })).corpo.resultado, 'em_execucao');
  const antigo = (await pedir('GET', `/api/morph/qa/videos/${VIDEO}/relatorios`)).corpo.relatorios[0];
  assert.ok(antigo.criativo.exemplos.aprovados.every((e: any) => /^[0-9a-f]{64}$/.test(e.hash)), 'cada exemplo traz o hash do conteúdo');
  const ok = await pedir('POST', `/api/morph/qa/relatorios/${antigo.id}/parecer`, { execucaoId: antigo.criativo.execucaoId, dimensoes: dimensoes(), parecer: 'Tudo certo.' });
  assert.equal(ok.corpo.veredito, 'liberado');
  assert.equal((await passo('qa')).situacao, 'concluida');

  // Mesmo learning_id, conteúdo diferente.
  const arq = join(brain, '02-projetos', 'CANAIS', pasta, 'canal', 'APROVADOS', 'ap-01.json');
  await writeFile(arq, JSON.stringify({ learning_id: 'ap-01', type: 'APROVADO', title: 'Abertura com pergunta direta', statement: 'Agora a regra mudou: abrir com um dado concreto.' }));
  assert.equal((await passo('qa')).situacao, 'desatualizada', 'o passo de QA não vale mais');
  assert.equal((await passo('master')).situacao, 'bloqueada');

  // Nova avaliação da mesma entrada gera outro relatório, com o hash do exemplo novo.
  fake.estado = 'concluida';
  await pedir('GET', `/api/morph/execucao/execucoes/${antigo.criativo.execucaoId}`);
  fake.estado = 'rodando';
  const de_novo = await pedir('POST', `${V}/etapas/qa/rodar`, { confirmado: true, jobId });
  assert.equal(de_novo.status, 200, JSON.stringify(de_novo.corpo));
  assert.equal(de_novo.corpo.resultado, 'em_execucao');
  const rels = (await pedir('GET', `/api/morph/qa/videos/${VIDEO}/relatorios`)).corpo.relatorios;
  assert.equal(rels.length, 2);
  assert.notEqual(rels[0].hash, antigo.hash, 'o hash do relatório mudou');
  assert.notEqual(rels[0].criativo.exemplos.aprovados.find((e: any) => e.id === 'ap-01').hash, antigo.criativo.exemplos.aprovados.find((e: any) => e.id === 'ap-01').hash);
  assert.equal(rels[0].criativo.estado, 'pendente', 'o criativo precisa avaliar de novo');
  assert.equal((await passo('qa')).situacao, 'executando');
});

test('change during QA handoff uses report snapshot and blocks master', async t => {
  const VIDEO = 'ep-qa-race';
  const { pedir, V, fake, arquivo, passo, brain, pasta, dimensoes } = await montar(t, VIDEO);
  const arq = join(brain, '02-projetos', 'CANAIS', pasta, 'canal', 'APROVADOS', 'ap-01.json');
  fake.aoRodar = async pedido => {
    if (pedido.videoId !== VIDEO || pedido.etapa !== 'qa') return;
    fake.aoRodar = null;
    await writeFile(arq, JSON.stringify({ learning_id: 'ap-01', type: 'APROVADO', title: 'Changed during handoff', statement: 'Changed content during handoff.' }));
  };
  const jobId = arquivo(VIDEO);
  const rodada = await pedir('POST', `${V}/etapas/qa/rodar`, { confirmado: true, jobId });
  assert.equal(rodada.status, 200, JSON.stringify(rodada.corpo));
  const rel = (await pedir('GET', `/api/morph/qa/videos/${VIDEO}/relatorios`)).corpo.relatorios[0];
  assert.equal(rel.criativo.exemplos.aprovados.find((e: any) => e.id === 'ap-01').resumo, 'Abrir com uma pergunta curta funcionou.');
  const parecer = await pedir('POST', `/api/morph/qa/relatorios/${rel.id}/parecer`, { execucaoId: rel.criativo.execucaoId, dimensoes: dimensoes(), parecer: 'Aprovado no snapshot capturado.' });
  assert.equal(parecer.corpo.veredito, 'liberado');
  assert.equal((await passo('qa')).situacao, 'desatualizada');
  assert.equal((await passo('master')).situacao, 'bloqueada');
});

test('o veredito só é liberado com as duas partes aprovadas', async () => {
  const { calcularVeredito } = await import('../src/morph/qa.js');
  const tec = (estado: string) => ({ estado, fonte: null, arquivo: null, checks: [], problemas: estado === 'reprovado' ? ['x'] : [] }) as any;
  const cri = (estado: string) => ({ estado, dimensoes: [], motivo: null }) as any;
  const v = (t: string, c: string) => calcularVeredito({ tecnico: tec(t), criativo: cri(c) }).veredito;
  assert.equal(v('aprovado', 'aprovado'), 'liberado');
  assert.equal(v('aprovado', 'nao_executado'), 'bloqueado', 'ffprobe aprovado sozinho não libera');
  assert.equal(v('aprovado', 'pendente'), 'pendente');
  assert.equal(v('aprovado', 'reprovado'), 'bloqueado');
  assert.equal(v('reprovado', 'aprovado'), 'bloqueado');
  assert.equal(v('nao_medido', 'aprovado'), 'bloqueado');
});
