import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { catalogoEtapas } from '../../shared/morph-producao.js';
import type { ExecucaoFalsa } from '../src/morph/execucao-fake.js';
import type { MotorFalso } from '../src/morph/fake.js';

const PORTA = '4420';

async function montar(t: import('node:test').TestContext) {
  const brain = await mkdtemp(join(tmpdir(), 'painel-prod-brain-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-prod-dados-'));
  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = PORTA;
  process.env.PAINEL_PUBLIC_URL = 'https://painel-teste.example.ts.net';
  process.env.MORPH_APROVADORES = 'aprovador-x, aprovador-y';
  process.env.MORPH_CONEXOES = 'fake';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'fake';
  process.env.MORPH_EXECUCAO = 'fake';
  const { server, portaExecucao, morph, conexoes } = await import('../src/main.js');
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
  // `como`: identidade autenticada (cabeçalho do Tailscale Serve, só aceito na origem pública configurada).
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
  const criado = await pedir('POST', '/api/morph/canais', { nome: 'Canal Produção' });
  assert.equal(criado.status, 201, JSON.stringify(criado.corpo));
  const canal: string = criado.corpo.id;
  const pasta = (await readdir(join(brain, '02-projetos', 'CANAIS')))[0]!;
  const episodio = async (id: string, extra: Record<string, unknown> = {}) => {
    const dir = join(brain, '02-projetos', 'CANAIS', pasta, 'episodios', id);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'episodio.json'), JSON.stringify({ schema_version: 1, channel_id: canal, episode_id: id, title: `Título ${id}`, ...extra }));
  };
  const dna = await pedir('POST', `/api/morph/canais/${canal}/dna/versoes`, { baseVersao: 0, mudancas: { tom: { texto: 'Direto e claro' } }, autor: 'Samuel', confirmado: true });
  assert.equal(dna.status, 201, JSON.stringify(dna.corpo));
  await pedir('POST', '/api/morph/conexoes/testes', {});
  return { pedir, canal, episodio, fake: portaExecucao as ExecucaoFalsa, motor: morph.porta as MotorFalso, brain, pasta };
}

const todas = (modo: string, extra: Record<string, Record<string, unknown>> = {}) => ({
  autor: 'Samuel', confirmado: true, modo, etapas: catalogoEtapas.map(e => ({ id: e.id, ...(extra[e.id] ?? {}) })),
});

test('Autopilot nunca atravessa portão: para em cada um, nada é aprovado sozinho e a publicação nunca roda', async t => {
  const { pedir, canal, episodio, fake, motor, brain, pasta } = await montar(t);
  await episodio('ep-001');
  const B = `/api/morph/producao/canais/${canal}`;
  const V = `${B}/videos/ep-001`;
  fake.estado = 'concluida';

  assert.equal((await pedir('POST', `${B}/esteiras/16x9`, { ...todas('autopilot'), versao: 0, confirmado: false })).status, 400, 'configurar exige confirmação');
  // O QA exige o job de render de um arquivo real (OCE-73): aqui fica fora da esteira e é coberto em morph-qa.test.ts.
  const cfg = await pedir('POST', `${B}/esteiras/16x9`, { ...todas('autopilot', { qa: { ativa: false } }), versao: 0 });
  assert.equal(cfg.status, 200, JSON.stringify(cfg.corpo));
  assert.equal(cfg.corpo.versao, 1);
  assert.equal((await pedir('POST', `${B}/esteiras/16x9`, { ...todas('autopilot'), versao: 0 })).status, 409, 'versão velha');
  assert.equal((await pedir('POST', `${V}/iniciar`, {})).status, 201);

  let revisaoDoPasso = { id: '', hash: '' };
  const gates = catalogoEtapas.filter(e => e.portao).map(e => e.id);
  const paradas: string[] = [];
  let aprovacoes = 0;
  for (let i = 0; i < 80; i++) {
    const r = await pedir('POST', `${V}/autopilot`, {});
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    const { etapa, motivo } = r.corpo.parou;
    paradas.push(`${etapa}:${motivo}`);
    if (motivo === 'aguardando_execucao') continue;
    // Quando para num portão, nada depois dele pode ter rodado nem estar aprovado.
    const passos = r.corpo.estado.passos as { id: string; situacao: string; aprovacao: unknown; entradaHash: string | null }[];
    const indice = passos.findIndex(p => p.id === etapa);
    for (const p of passos.slice(indice + (motivo === 'portao_aberto' ? 1 : 0))) assert.notEqual(p.situacao, 'concluida', `${p.id} concluída depois de uma parada em ${etapa}`);
    if (motivo === 'portao_aberto') {
      assert.equal(passos[indice]!.aprovacao, null, 'o portão aberto não foi aprovado pelo autopilot');
      // Uma segunda volta no mesmo portão não muda nada.
      const antes = motor.chamadas.length;
      const de_novo = await pedir('POST', `${V}/autopilot`, {});
      assert.deepEqual(de_novo.corpo.parou, r.corpo.parou);
      assert.equal(motor.chamadas.length, antes, 'repetir o autopilot num portão aberto não chama o motor');
      const hashVisto = passos[indice]!.entradaHash;
      assert.equal((await pedir('POST', `${V}/etapas/${etapa}/aprovar`, { confirmado: true, entradaHash: hashVisto }, undefined)).corpo.codigo, 'IDENTIDADE_NAO_AUTENTICADA', 'sem identidade o portão fica fechado');
      assert.equal((await pedir('POST', `${V}/etapas/${etapa}/aprovar`, { confirmado: true }, 'aprovador-x')).corpo.codigo, 'ENTRADA_HASH_OBRIGATORIO');
      assert.equal((await pedir('POST', `${V}/etapas/${etapa}/aprovar`, { entradaHash: hashVisto }, 'aprovador-x')).corpo.codigo, 'SEM_CONFIRMACAO');
      const ok = await pedir('POST', `${V}/etapas/${etapa}/aprovar`, { confirmado: true, entradaHash: hashVisto }, 'aprovador-x');
      assert.equal(ok.status, 201, JSON.stringify(ok.corpo));
      assert.equal(ok.corpo.aprovacao.autor, 'aprovador-x', 'o autor é a identidade autenticada');
      aprovacoes++;
    } else if (motivo === 'etapa_sem_integracao') {
      assert.equal((await pedir('POST', `${V}/etapas/${etapa}/rodar`, { confirmado: true })).status, 409);
      // A prévia 480p entra no Review Center: precisa de uma revisão do episódio e do manifesto da prévia (com áudio).
      let previa: Record<string, unknown> | undefined;
      let exata: Record<string, unknown> = {};
      if (etapa === 'master') {
        exata = { revisao: revisaoDoPasso.id, hash: revisaoDoPasso.hash };
      }
      if (etapa === 'previa_480p') {
        const rev = (await pedir('POST', `/api/morph/revisoes/${canal}/ep-001/revisoes`, { origem: 'IMPORTACAO', autor: 'ana', timeline: { cenas: [{ id: 's1' }] } })).corpo.revisao;
        revisaoDoPasso = rev;
        exata = { revisao: rev.id, hash: rev.hash };
        const caixa = (tipo: string, ...p: Buffer[]) => { const c = Buffer.concat(p); const h = Buffer.alloc(8); h.writeUInt32BE(8 + c.length, 0); h.write(tipo, 4, 'latin1'); return Buffer.concat([h, c]); };
        const mp4 = Buffer.concat([caixa('ftyp', Buffer.from('isom0000')), caixa('moov', caixa('trak', caixa('mdia', caixa('hdlr', Buffer.concat([Buffer.alloc(8), Buffer.from('soun'), Buffer.alloc(12)]))))), caixa('mdat', Buffer.from('x'))]);
        const dirPrevia = join(brain, '02-projetos', 'CANAIS', pasta, 'episodios', 'ep-001', '_PREVIEWS');
        await mkdir(dirPrevia, { recursive: true });
        await writeFile(join(dirPrevia, 'previa.mp4'), mp4);
        previa = { arquivo: 'episodios/ep-001/_PREVIEWS/previa.mp4', sha256: createHash('sha256').update(mp4).digest('hex'), altura: 480, duracaoS: 5, revisaoHash: rev.hash,
          camadas: { narracao: true, animacao: true, soundDesign: true }, audio: { codec: 'aac', canais: 2, picoDb: -9 } };
      }
      const concluida = await pedir('POST', `${V}/etapas/${etapa}/concluir`, { confirmado: true, referencia: `arquivo validado de ${etapa}`, ...exata, ...(previa ? { previa } : {}) }, 'aprovador-x');
      assert.equal(concluida.status, 200, JSON.stringify(concluida.corpo));
      if (previa) assert.equal(concluida.corpo.reviewEntrada.hash, previa.revisaoHash, 'a prévia entrou no Review Center com a revisão exata');
    } else if (motivo === 'publicacao_manual') break;
    else assert.fail(`parada inesperada: ${etapa}:${motivo}`);
  }
  assert.equal(paradas.at(-1), 'publicacao:publicacao_manual');
  // Paradas por portão, na ordem da esteira, uma por portão que não é a publicação.
  assert.deepEqual(paradas.filter(p => p.endsWith(':portao_aberto')).map(p => p.split(':')[0]), gates.filter(g => g !== 'publicacao'));
  assert.equal(aprovacoes, gates.length - 1);
  const final = (await pedir('GET', V)).corpo;
  assert.equal(final.passos.find((p: any) => p.id === 'publicacao').situacao, 'pendente', 'a publicação nunca foi executada');
  const rodarPublicacao = await pedir('POST', `${V}/etapas/publicacao/rodar`, { confirmado: true });
  assert.equal(rodarPublicacao.status, 409);
  assert.equal(rodarPublicacao.corpo.codigo, 'PUBLICACAO_MANUAL');
  const historico = (await pedir('GET', `${V}/historico`)).corpo.historico as { evento: string; detalhe: string | null }[];
  assert.equal(historico.filter(h => h.evento === 'portao_aprovado').length, aprovacoes);
  assert.ok(historico.filter(h => h.evento === 'portao_aprovado').every(h => h.detalhe === 'aprovador-x'), 'toda aprovação tem a identidade autenticada');
});

test('modos Manual, Copilot e Autopilot por canal e por etapa; esteira configurável e publicação fixa', async t => {
  const { pedir, canal, episodio, motor } = await montar(t);
  await episodio('ep-002');
  const B = `/api/morph/producao/canais/${canal}`;
  const V = `${B}/videos/ep-002`;
  const padrao = await pedir('GET', `${B}/esteiras/16x9`);
  assert.equal(padrao.corpo.origem, 'padrao');
  assert.deepEqual(padrao.corpo.etapas.map((e: any) => e.id), catalogoEtapas.map(e => e.id));
  assert.equal((await pedir('GET', `${B}/esteiras/4x3`)).status, 400);

  // A publicação não sai da esteira, não perde o portão nem vira automática.
  assert.equal((await pedir('POST', `${B}/esteiras/16x9`, { ...todas('autopilot'), versao: 0, etapas: catalogoEtapas.filter(e => e.id !== 'publicacao').map(e => ({ id: e.id })) })).status, 400);
  assert.equal((await pedir('POST', `${B}/esteiras/16x9`, { ...todas('autopilot'), versao: 0, etapas: [{ id: 'briefing' }, { id: 'inventada' }, { id: 'publicacao' }] })).status, 400);
  const curta = await pedir('POST', `${B}/esteiras/16x9`, {
    autor: 'Samuel', confirmado: true, versao: 0, modo: 'copilot',
    etapas: [{ id: 'briefing', modo: 'manual' }, { id: 'titulos' }, { id: 'narracao', modo: 'autopilot' }, { id: 'sincronia', modo: 'autopilot', portao: true }, { id: 'publicacao', portao: false, modo: 'autopilot' }],
  });
  assert.equal(curta.status, 200, JSON.stringify(curta.corpo));
  const pub = curta.corpo.etapas.at(-1);
  assert.deepEqual([pub.portao, pub.modo], [true, 'manual']);
  assert.equal((await pedir('POST', `${V}/iniciar`, {})).status, 201);
  const est = (await pedir('GET', V)).corpo;
  assert.deepEqual(est.passos.map((p: any) => p.id), ['briefing', 'titulos', 'narracao', 'sincronia', 'publicacao']);

  // Manual: a IA não executa; copilot exige confirmação; ambos param o autopilot.
  assert.equal((await pedir('POST', `${V}/etapas/briefing/rodar`, { confirmado: true })).corpo.codigo, 'MODO_MANUAL');
  assert.equal((await pedir('POST', `${V}/autopilot`, {})).corpo.parou.motivo, 'modo_manual');
  assert.equal((await pedir('POST', `${V}/etapas/briefing/concluir`, { confirmado: true }, 'aprovador-x')).status, 400, 'concluir exige a referência');
  assert.equal((await pedir('POST', `${V}/etapas/briefing/concluir`, { confirmado: true, referencia: 'briefing escrito à mão' }, 'aprovador-x')).status, 200);
  assert.equal((await pedir('POST', `${V}/etapas/titulos/rodar`, {})).corpo.codigo, 'CONFIRMACAO_NECESSARIA');
  assert.equal((await pedir('POST', `${V}/autopilot`, {})).corpo.parou.motivo, 'modo_copilot');
  assert.equal((await pedir('POST', `${V}/etapas/narracao/rodar`, {})).corpo.codigo, 'ETAPA_ANTERIOR_PENDENTE', 'ordem da esteira respeitada');
  assert.equal((await pedir('POST', `${V}/etapas/titulos/concluir`, { confirmado: true, referencia: 'títulos aprovados no papel' }, 'aprovador-x')).status, 200);

  // Narração e sincronia estão em autopilot: rodam; a sincronia é portão e o autopilot para nela.
  const base = motor.chamadas.length;
  const r = (await pedir('POST', `${V}/autopilot`, {})).corpo;
  assert.deepEqual(r.executadas.map((e: any) => e.etapa), ['narracao', 'sincronia']);
  assert.deepEqual(r.parou, { etapa: 'sincronia', motivo: 'portao_aberto' });
  assert.deepEqual(motor.chamadas.slice(base).filter((c: string) => c.startsWith('etapa:')), ['etapa:voz', 'etapa:tempos']);
});

test('retomada por hash de entrada e regeneração parcial por bloco', async t => {
  const { pedir, canal, episodio, fake, motor } = await montar(t);
  await episodio('ep-003');
  const B = `/api/morph/producao/canais/${canal}`;
  const V = `${B}/videos/ep-003`;
  fake.estado = 'concluida';
  assert.equal((await pedir('POST', `${B}/esteiras/16x9`, {
    ...todas('copilot'), versao: 0, etapas: ['briefing', 'roteiro', 'narracao', 'sincronia', 'publicacao'].map(id => ({ id, portao: id === 'publicacao' })),
  })).status, 200);
  assert.equal((await pedir('POST', `${V}/iniciar`, {})).status, 201);
  await pedir('POST', `${V}/etapas/briefing/concluir`, { confirmado: true, referencia: 'briefing' }, 'aprovador-x');

  // Agente por bloco: a primeira vez gera tudo; mudando um bloco, só ele é regenerado e o outro é reaproveitado.
  const blocos1 = [{ id: 'cena-1', entrada: 'Abertura' }, { id: 'cena-2', entrada: 'Meio' }];
  const a = (await pedir('POST', `${V}/etapas/roteiro/rodar`, { confirmado: true, blocos: blocos1 })).corpo;
  assert.deepEqual([a.resultado, a.blocosRegenerados], ['em_execucao', ['cena-1', 'cena-2']]);
  assert.equal((await pedir('GET', V)).corpo.passos.find((p: any) => p.id === 'roteiro').situacao, 'concluida');
  const igual = (await pedir('POST', `${V}/etapas/roteiro/rodar`, { confirmado: true, blocos: blocos1 })).corpo;
  assert.equal(igual.resultado, 'pulada', 'mesma entrada: não roda de novo');
  const execucoesAntes = fake.pedidos.length;
  const b = (await pedir('POST', `${V}/etapas/roteiro/rodar`, { confirmado: true, blocos: [blocos1[0], { id: 'cena-2', entrada: 'Meio reescrito' }] })).corpo;
  assert.deepEqual([b.resultado, b.blocosRegenerados, b.blocosReaproveitados], ['em_execucao', ['cena-2'], ['cena-1']]);
  assert.equal(fake.pedidos.length, execucoesAntes + 1);
  assert.match(fake.pedidos.at(-1)!.handoff.delta, /Regenerar só os blocos: cena-2/);
  assert.match(fake.pedidos.at(-1)!.handoff.delta, /Manter os blocos: cena-1/);
  assert.match(fake.pedidos.at(-1)!.handoff.delta, /DNA do canal v1/, 'o DNA vigente entra no handoff pela esteira');
  // O agente recebe o conteúdo novo do bloco alterado e não o do bloco reaproveitado.
  assert.match(fake.pedidos.at(-1)!.handoff.delta, /--- bloco cena-2 ---\nMeio reescrito/);
  assert.ok(!fake.pedidos.at(-1)!.handoff.delta.includes('Abertura'), 'bloco reaproveitado não vai de novo');
  assert.equal((await pedir('POST', `${V}/etapas/roteiro/rodar`, { confirmado: true, blocos: [{ id: 'cena-9', entrada: 'x'.repeat(4001) }] })).corpo.codigo, 'BLOCO_GRANDE', 'nada é cortado em silêncio');

  // Motor por hash: mesma entrada não chama o motor; entrada nova roda de novo e deixa o que vem depois desatualizado.
  await pedir('GET', V); // sincroniza a execução do roteiro
  const n1 = (await pedir('POST', `${V}/etapas/narracao/rodar`, { confirmado: true, entrada: { voz: 'A' } })).corpo;
  assert.equal(n1.resultado, 'executada');
  const s1 = (await pedir('POST', `${V}/etapas/sincronia/rodar`, { confirmado: true })).corpo;
  assert.equal(s1.resultado, 'executada');
  const chamadas = motor.chamadas.length;
  assert.equal((await pedir('POST', `${V}/etapas/narracao/rodar`, { confirmado: true, entrada: { voz: 'A' } })).corpo.resultado, 'pulada');
  assert.equal((await pedir('POST', `${V}/etapas/sincronia/rodar`, { confirmado: true })).corpo.resultado, 'pulada');
  assert.equal(motor.chamadas.length, chamadas, 'nenhuma chamada ao motor em etapa com a mesma entrada');
  assert.equal((await pedir('POST', `${V}/etapas/narracao/rodar`, { confirmado: true, entrada: { voz: 'B' } })).corpo.resultado, 'executada');
  assert.equal(motor.chamadas.length, chamadas + 1);
  const depois = (await pedir('GET', V)).corpo.passos;
  assert.equal(depois.find((p: any) => p.id === 'sincronia').situacao, 'desatualizada');
  const retomada = (await pedir('POST', `${V}/etapas/sincronia/rodar`, { confirmado: true })).corpo;
  assert.equal(retomada.resultado, 'executada', 'a etapa a jusante refaz porque a entrada mudou');
});

test('manifesto único reconcilia episodio.json, projeto do motor e esteira', async t => {
  const { pedir, canal, episodio, fake } = await montar(t);
  await episodio('ep-004');
  await episodio('ep-005', { motor: { project_id: 'projeto-que-nao-existe' } });
  const B = `/api/morph/producao/canais/${canal}`;
  fake.estado = 'concluida';
  assert.equal((await pedir('POST', `${B}/videos/nao-existe/iniciar`, {})).status, 404, 'só existe produção para episódio com manifesto');
  assert.equal((await pedir('POST', `${B}/videos/ep-004/iniciar`, { formato: '4:3' })).status, 400);
  assert.equal((await pedir('POST', `${B}/videos/ep-004/iniciar`, {})).status, 201);
  assert.equal((await pedir('POST', `${B}/videos/ep-005/iniciar`, {})).status, 201);
  const m0 = (await pedir('GET', `${B}/videos/ep-004/manifesto`)).corpo;
  assert.equal(m0.consistente, true, JSON.stringify(m0.divergencias));

  await pedir('POST', `${B}/videos/ep-004/etapas/briefing/rodar`, { confirmado: true });
  const m = (await pedir('GET', `${B}/videos/ep-004/manifesto`)).corpo;
  assert.equal(m.contract, 'morph-producao-manifesto');
  assert.equal(m.videoId, 'ep-004');
  assert.equal(m.episodio.schema, 'legado-v1');
  assert.equal(m.somenteLeitura, true);
  assert.equal(m.esteira[0].id, 'briefing');

  const d = (await pedir('GET', `${B}/videos/ep-005/manifesto`)).corpo;
  assert.equal(d.consistente, false);
  assert.ok(d.divergencias.some((x: any) => x.codigo === 'PROJETO_AUSENTE_NO_MOTOR'));
  assert.equal((await pedir('GET', `${B}/videos/ep-004`)).status, 200);
  assert.equal((await pedir('GET', `/api/morph/producao/canais/outro-canal/videos/ep-004`)).status >= 400, true);
});

test('o preset efetivo (modelo e esforço) entra no hash de entrada, no handoff e no registro da execução', async t => {
  const { pedir, canal, episodio, fake } = await montar(t);
  await episodio('ep-006');
  const B = `/api/morph/producao/canais/${canal}`;
  const V = `${B}/videos/ep-006`;
  fake.estado = 'concluida';
  assert.equal((await pedir('POST', `${B}/esteiras/16x9`, { ...todas('copilot'), versao: 0, etapas: ['briefing', 'titulos', 'publicacao'].map(id => ({ id })) })).status, 200);
  assert.equal((await pedir('POST', `${V}/iniciar`, {})).status, 201);
  const antes = (await pedir('POST', `${V}/etapas/briefing/rodar`, { confirmado: true })).corpo;
  assert.equal(antes.resultado, 'em_execucao');
  assert.match(fake.pedidos.at(-1)!.handoff.limites, /Modelo efetivo: claude\/sonnet, esforço medium/);
  const exec = (await pedir('GET', V)).corpo.passos.find((p: any) => p.id === 'briefing');
  assert.equal(exec.situacao, 'concluida');
  const registro = (await pedir('GET', `/api/morph/conexoes/execucoes/${exec.execucaoId}`)).corpo;
  assert.equal(registro.efetivo.modelo, 'sonnet');
  assert.equal((await pedir('POST', `${V}/etapas/briefing/rodar`, { confirmado: true })).corpo.resultado, 'pulada', 'mesmo preset, mesma entrada');
  const hashAntes = exec.entradaHash;

  // Só o preset muda (a entrada enviada é a mesma): a etapa deixa de valer e roda de novo com o modelo novo.
  const salvo = await pedir('POST', '/api/morph/conexoes/presets', { autor: 'aprovador-x', escopo: 'canal', canal, provedor: 'claude', modelo: 'haiku', esforco: 'low' });
  assert.equal(salvo.status, 201, JSON.stringify(salvo.corpo));
  const depois = (await pedir('GET', V)).corpo.passos.find((p: any) => p.id === 'briefing');
  assert.equal(depois.situacao, 'desatualizada');
  const rodou = (await pedir('POST', `${V}/etapas/briefing/rodar`, { confirmado: true })).corpo;
  assert.equal(rodou.resultado, 'em_execucao');
  assert.match(fake.pedidos.at(-1)!.handoff.limites, /claude\/haiku, esforço low/);
  const novo = (await pedir('GET', V)).corpo.passos.find((p: any) => p.id === 'briefing');
  assert.notEqual(novo.entradaHash, hashAntes);
});

test('aprovação de portão: identidade autenticada, aprovador configurado, hash visto obrigatório e hash obsoleto dá conflito', async t => {
  const { pedir, canal, episodio, fake } = await montar(t);
  await episodio('ep-007');
  const B = `/api/morph/producao/canais/${canal}`;
  const V = `${B}/videos/ep-007`;
  fake.estado = 'concluida';
  assert.equal((await pedir('POST', `${B}/esteiras/16x9`, { ...todas('copilot'), versao: 0, etapas: ['briefing', 'roteiro', 'publicacao'].map(id => ({ id })) })).status, 200);
  await pedir('POST', `${V}/iniciar`, {});
  await pedir('POST', `${V}/etapas/briefing/concluir`, { confirmado: true, referencia: 'v1' }, 'aprovador-x');
  assert.equal((await pedir('POST', `${V}/etapas/roteiro/rodar`, { confirmado: true, entrada: { texto: 'v1' } })).corpo.resultado, 'em_execucao');
  const visto = (await pedir('GET', V)).corpo.passos.find((p: any) => p.id === 'roteiro');
  assert.equal(visto.situacao, 'concluida');

  // Quem pode: só a identidade autenticada e listada; o nome do corpo nunca vale.
  assert.equal((await pedir('POST', `${V}/etapas/roteiro/aprovar`, { confirmado: true, entradaHash: visto.entradaHash, autor: 'aprovador-x' })).corpo.codigo, 'IDENTIDADE_NAO_AUTENTICADA', 'nome no corpo não é identidade');
  assert.equal((await pedir('POST', `${V}/etapas/roteiro/aprovar`, { confirmado: true, entradaHash: visto.entradaHash, autor: 'aprovador-y' }, 'aprovador-x')).corpo.codigo, 'IDENTIDADE_DIVERGENTE');
  assert.equal((await pedir('POST', `${V}/etapas/roteiro/aprovar`, { confirmado: true, entradaHash: visto.entradaHash }, 'qualquer-um')).corpo.codigo, 'APROVADOR_NAO_AUTORIZADO');
  assert.equal((await pedir('POST', `${V}/etapas/roteiro/concluir`, { confirmado: true, referencia: 'x', autor: 'aprovador-x' })).corpo.codigo, 'IDENTIDADE_NAO_AUTENTICADA');

  // Hash obrigatório e exato; a entrada mudou depois da revisão: conflito, nada gravado.
  assert.equal((await pedir('POST', `${V}/etapas/roteiro/aprovar`, { confirmado: true }, 'aprovador-x')).corpo.codigo, 'ENTRADA_HASH_OBRIGATORIO');
  assert.equal((await pedir('POST', `${V}/etapas/roteiro/aprovar`, { confirmado: true, entradaHash: 'abc' }, 'aprovador-x')).status, 400);
  assert.equal((await pedir('POST', `${V}/etapas/roteiro/rodar`, { confirmado: true, entrada: { texto: 'v2' } })).corpo.resultado, 'em_execucao');
  await pedir('GET', V);
  const conflito = await pedir('POST', `${V}/etapas/roteiro/aprovar`, { confirmado: true, entradaHash: visto.entradaHash }, 'aprovador-x');
  assert.equal(conflito.status, 409);
  assert.equal(conflito.corpo.codigo, 'ENTRADA_MUDOU');
  assert.equal((await pedir('GET', V)).corpo.passos.find((p: any) => p.id === 'roteiro').aprovacao, null);
  const atual = (await pedir('GET', V)).corpo.passos.find((p: any) => p.id === 'roteiro');
  const ok = await pedir('POST', `${V}/etapas/roteiro/aprovar`, { confirmado: true, entradaHash: atual.entradaHash }, 'Aprovador-X');
  assert.equal(ok.status, 201, JSON.stringify(ok.corpo));
  assert.equal(ok.corpo.aprovacao.autor, 'aprovador-x');
  assert.equal((await pedir('POST', `${V}/etapas/roteiro/aprovar`, { confirmado: true, entradaHash: atual.entradaHash }, 'aprovador-y')).status, 409, 'o portão já foi aprovado');
});
