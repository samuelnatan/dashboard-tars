import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { instalarBlobExclusivo } from '../src/morph/revisoes.js';

const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const json = (o: unknown) => JSON.stringify(o, null, 2);

async function escrever(raiz: string, rel: string, conteudo: string): Promise<void> {
  const alvo = join(raiz, ...rel.split('/'));
  await mkdir(join(alvo, '..'), { recursive: true });
  await writeFile(alvo, conteudo);
}

/** Brain de fixture: um canal, um episódio com dois ativos referenciados pelo manifesto. */
async function montarBrain(): Promise<{ brain: string; canal: string; pasta: string }> {
  const brain = await mkdtemp(join(tmpdir(), 'painel-rev-brain-'));
  const canal = join(brain, '02-projetos', 'CANAIS', '01-canal-a');
  await escrever(canal, 'canal/canal-dna.json', json({ contract: 'canal-dna', channel_id: 'canal-a', name: 'Canal A' }));
  const base = 'episodios/ep001';
  await escrever(canal, `${base}/episodio.json`, json({
    schema_version: 1, channel_id: 'canal-a', episode_id: 'ca-ep001', title: 'Episódio 1',
    active_version: { id: 'v001', revision: 'rev01', path: `${base}/_WORK/v001/versao.json` },
  }));
  await escrever(canal, `${base}/_WORK/v001/assets/a.bin`, 'ativo-1');
  await escrever(canal, `${base}/_WORK/v001/assets/b.bin`, 'ativo-2');
  await escrever(canal, `${base}/_WORK/v001/versao.json`, json({
    schema_version: 1, episode_id: 'ca-ep001', version: 'v001', revision: 'rev01',
    selected_assets: [
      { asset_id: 'a', sha256: sha('ativo-1'), path: `${base}/_WORK/v001/assets/a.bin` },
      { asset_id: 'b', sha256: sha('ativo-2'), path: `${base}/_WORK/v001/assets/b.bin` },
    ],
  }));
  return { brain, canal, pasta: base };
}

const ativoA = { id: 'a', sha256: sha('ativo-1'), papel: 'imagem' };
const ativoB = { id: 'b', sha256: sha('ativo-2'), papel: 'imagem' };
const timeline1 = {
  cenas: [{ id: 's1', titulo: 'Abertura' }, { id: 's2', titulo: 'Meio' }],
  clipes: [{ id: 'c1', cena: 's1', ativo: 'a', inicio: 0, fim: 4 }, { id: 'c2', cena: 's2', ativo: 'b', inicio: 4, fim: 9 }],
  audio: [{ id: 'n1', tipo: 'narracao', volume: 1 }],
  composicao: { fps: 30, formato: '16:9' },
  ativos: [ativoA, ativoB],
};
const timeline2 = {
  ...timeline1,
  cenas: [{ id: 's1', titulo: 'Abertura nova' }, { id: 's2', titulo: 'Meio' }, { id: 's3', titulo: 'Fim' }],
  clipes: [{ id: 'c1', cena: 's1', ativo: 'a', inicio: 0, fim: 5 }, { id: 'c2', cena: 's2', ativo: 'b', inicio: 5, fim: 9 }],
  audio: [{ id: 'n1', tipo: 'narracao', volume: 0.8 }],
  composicao: { fps: 30, formato: '9:16' },
};

type Resp = { status: number; corpo: any };
const PUBLICO = 'painel-teste.example.ts.net';
/**
 * `como`: identidade autenticada (Tailscale Serve, só aceita na origem pública). Por padrão é o `autor` do corpo ou da busca,
 * para que o teste exercite o caminho autenticado; `''` manda sem identidade e `'!nome'` manda o cabeçalho em host local (deve ser ignorado).
 */
function cliente(porta: number, portaHost = porta) {
  const host = `127.0.0.1:${portaHost}`;
  return (metodo: 'GET' | 'POST', path: string, corpo?: unknown, hostHeader = host, como?: string) => new Promise<Resp>((resolve, reject) => {
    const dados = corpo === undefined ? undefined : JSON.stringify(corpo);
    const autor = como ?? (corpo as { autor?: string } | undefined)?.autor ?? new URLSearchParams(path.split('?')[1] ?? '').get('autor') ?? '';
    const auth = !!autor && !autor.startsWith('!') && hostHeader === host;
    const req = request({
      host: '127.0.0.1', port: porta, path, method: metodo,
      headers: {
        host: auth ? PUBLICO : hostHeader, ...(autor ? { 'tailscale-user-login': autor.replace(/^!/, '') } : {}),
        ...(dados ? { 'content-type': 'application/json', 'x-painel': '1', origin: auth ? `https://${PUBLICO}` : `http://${host}`, 'content-length': Buffer.byteLength(dados) } : {}),
      },
    }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: texto ? JSON.parse(texto) : null }));
    });
    req.on('error', reject);
    if (dados) req.write(dados);
    req.end();
  });
}

const base = '/api/morph/revisoes/canal-a/ca-ep001';

test('API de revisões: rascunho, revisão MANUAL, comparação, restauração, aprovações presas ao hash e links históricos', async t => {
  const { brain, canal, pasta } = await montarBrain();
  const dados = await mkdtemp(join(tmpdir(), 'painel-rev-dados-'));
  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = '4413';
  process.env.PAINEL_PUBLIC_URL = `https://${PUBLICO}`;
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'desligado';
  const { server } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });
  const porta = (server.address() as { port: number }).port;
  const pedir = cliente(porta, 4413);

  assert.equal((await cliente(porta, 4413)('GET', `${base}/revisoes`, undefined, 'example.test:4413')).status, 403, 'Host estranho é recusado');
  assert.equal((await pedir('GET', `${base}/revisoes`)).corpo.total, 0);
  assert.equal((await pedir('GET', '/api/morph/revisoes/canal-zzz/x/revisoes')).status, 404);

  // Sem identidade autenticada as ações de pessoa ficam fechadas: o autor do corpo não basta e nada é atribuído a ninguém.
  assert.equal((await pedir('POST', `${base}/rascunho/autosave`, { timeline: timeline1, seq: 0 })).corpo.codigo, 'IDENTIDADE_NAO_AUTENTICADA');
  for (const [metodo, rota, corpo] of [
    ['POST', `${base}/rascunho/autosave`, { autor: 'ana', timeline: timeline1, seq: 0 }],
    ['POST', `${base}/rascunho/descartar`, { autor: 'ana' }],
    ['POST', `${base}/revisoes`, { origem: 'MANUAL', autor: 'ana' }],
    ['POST', `${base}/revisoes/rev-0001/restaurar`, { autor: 'ana' }],
    ['POST', `${base}/revisoes/rev-0001/decisoes`, { autor: 'ana', decisao: 'aprovada', confirmado: true, hash: sha('x') }],
    ['POST', `${base}/revisoes/rev-0001/comentarios`, { autor: 'ana', texto: 'oi', hash: sha('x') }],
    ['GET', `${base}/rascunho?autor=ana`, undefined],
  ] as const) {
    for (const como of ['', '!ana']) {
      const r = await pedir(metodo, rota, corpo, undefined, como);
      assert.equal(r.status, 403, `${metodo} ${rota} sem identidade (${como || 'sem cabeçalho'})`);
      assert.equal(r.corpo.codigo, 'IDENTIDADE_NAO_AUTENTICADA');
    }
  }
  // Revisão IMPORTACAO/IA, da esteira, segue aceita sem identidade (proveniência, sem poder de decisão).
  assert.equal((await pedir('POST', `${base}/revisoes`, { origem: 'MANUAL', autor: 'ana', timeline: timeline1 }, undefined, '!ana')).status, 403);
  assert.equal((await pedir('POST', `${base}/rascunho/autosave`, { autor: 'bia', timeline: timeline1, seq: 0 }, undefined, 'ana')).corpo.codigo, 'IDENTIDADE_DIVERGENTE', 'o autor do corpo precisa ser a identidade');
  assert.equal((await pedir('GET', `${base}/rascunho?autor=bia`, undefined, undefined, 'ana')).corpo.codigo, 'IDENTIDADE_DIVERGENTE');
  assert.equal((await pedir('GET', `${base}/revisoes`)).status, 200, 'leitura da lista segue aberta');
  assert.equal((await pedir('POST', `${base}/rascunho/autosave`, { autor: 'ana', timeline: { cenas: [{ id: 'x' }, { id: 'x' }] }, seq: 0 })).status, 400);

  // Autosave com controle de concorrência.
  const s1 = await pedir('POST', `${base}/rascunho/autosave`, { autor: 'ana', timeline: timeline1, seq: 0 });
  assert.equal(s1.status, 200);
  assert.equal(s1.corpo.seq, 1);
  const stale = await pedir('POST', `${base}/rascunho/autosave`, { autor: 'ana', timeline: timeline2, seq: 0 });
  assert.equal(stale.status, 409);
  assert.equal(stale.corpo.codigo, 'SEQ_DESATUALIZADA');
  assert.equal((await pedir('GET', `${base}/rascunho?autor=ana`)).corpo.rascunho.seq, 1);
  assert.equal((await pedir('GET', `${base}/rascunho?autor=bia`)).corpo.rascunho, null, 'um rascunho por autor');
  assert.equal((await pedir('GET', `${base}/revisoes`)).corpo.total, 0, 'rascunho não é revisão oficial');

  // Salvar revisão MANUAL a partir do rascunho (ativos fixados no armazenamento por hash).
  const r1 = await pedir('POST', `${base}/revisoes`, { origem: 'MANUAL', autor: 'ana', nota: 'primeira' });
  assert.equal(r1.status, 201, JSON.stringify(r1.corpo));
  const rev1 = r1.corpo.revisao;
  assert.equal(rev1.id, 'rev-0001');
  assert.equal(rev1.origin, 'MANUAL');
  assert.equal(rev1.parentId, null);
  assert.match(rev1.hash, /^[a-f0-9]{64}$/);
  assert.equal(rev1.resumoDiff.texto.startsWith('cenas: +2'), true);
  assert.equal((await pedir('GET', `${base}/rascunho?autor=ana`)).corpo.rascunho, null, 'rascunho consumido pela revisão');
  assert.equal((await pedir('POST', `${base}/revisoes`, { origem: 'MANUAL', autor: 'ana' })).corpo.codigo, 'SEM_RASCUNHO');

  // Segunda revisão MANUAL: a anterior permanece intacta e vira o parent.
  await pedir('POST', `${base}/rascunho/autosave`, { autor: 'ana', timeline: timeline2, seq: 0 });
  const r2 = await pedir('POST', `${base}/revisoes`, { origem: 'MANUAL', autor: 'ana', nota: 'segunda' });
  const rev2 = r2.corpo.revisao;
  assert.equal(rev2.id, 'rev-0002');
  assert.equal(rev2.parentId, 'rev-0001');
  assert.deepEqual(rev2.resumoDiff.cenas, { adicionados: ['s3'], removidos: [], alterados: ['s1'] });
  assert.deepEqual(rev2.resumoDiff.clipes.alterados, ['c1', 'c2']);
  assert.deepEqual(rev2.resumoDiff.audio.alterados, ['n1']);
  assert.deepEqual(rev2.resumoDiff.composicao.alteradas, ['formato']);
  const antiga = (await pedir('GET', `${base}/revisoes/rev-0001`)).corpo;
  assert.equal(antiga.revisao.hash, rev1.hash, 'a revisão anterior não mudou');
  assert.deepEqual(antiga.timeline.cenas.map((c: { id: string }) => c.id), ['s1', 's2']);

  // Origens: IA exige DNA e modelos; RESTAURACAO só pela rota própria.
  assert.equal((await pedir('POST', `${base}/revisoes`, { origem: 'IA', autor: 'tars', timeline: timeline1 })).corpo.codigo, 'IA_SEM_PROVENIENCIA');
  assert.equal((await pedir('POST', `${base}/revisoes`, { origem: 'RESTAURACAO', autor: 'ana', timeline: timeline1 })).corpo.codigo, 'ORIGEM_INVALIDA');
  const ia = await pedir('POST', `${base}/revisoes`, {
    origem: 'IA', autor: 'tars', timeline: { ...timeline2, composicao: { fps: 60, formato: '9:16' } }, dnaVersao: 'dna-v3',
    modelos: [{ etapa: 'motion', modelo: 'sonnet', esforco: 'medium' }],
  });
  assert.equal(ia.status, 201, JSON.stringify(ia.corpo));
  assert.equal(ia.corpo.revisao.origin, 'IA');
  assert.equal(ia.corpo.revisao.dnaVersao, 'dna-v3');
  assert.equal(ia.corpo.revisao.parentId, 'rev-0002');
  assert.equal((await pedir('POST', `${base}/revisoes`, { origem: 'IMPORTACAO', autor: 'ana', timeline: { ...timeline1, ativos: [{ id: 'z', sha256: sha('inexistente') }] } })).corpo.codigo, 'ASSET_AUSENTE');

  // Aprovações e comentários presos ao hash; nada é registrado sem decisão explícita.
  const hash2 = rev2.hash;
  assert.equal((await pedir('GET', `${base}/revisoes/rev-0002`)).corpo.aprovacoes.length, 0, 'nenhuma aprovação automática');
  assert.equal((await pedir('POST', `${base}/revisoes/rev-0002/decisoes`, { autor: 'ana', decisao: 'aprovada', hash: hash2 })).corpo.codigo, 'SEM_CONFIRMACAO');
  assert.equal((await pedir('POST', `${base}/revisoes/rev-0002/decisoes`, { autor: 'ana', decisao: 'aprovada', confirmado: true, hash: rev1.hash })).corpo.codigo, 'HASH_DIVERGENTE');
  assert.equal((await pedir('POST', `${base}/revisoes/rev-0002/decisoes`, { decisao: 'aprovada', confirmado: true, hash: hash2 })).corpo.codigo, 'IDENTIDADE_NAO_AUTENTICADA');
  const ap = await pedir('POST', `${base}/revisoes/rev-0002/decisoes`, { autor: 'ana', decisao: 'aprovada', confirmado: true, hash: hash2 });
  assert.equal(ap.status, 201);
  const cm = await pedir('POST', `${base}/revisoes/${hash2}/comentarios`, { autor: 'ana', texto: 'Cena 3 longa', cena: 's3', posX: 0.4, posY: 0.2, timecodeS: 12.5, hash: hash2 });
  assert.equal(cm.status, 201);
  assert.equal((await pedir('GET', `${base}/revisoes/rev-0002`)).corpo.comentarios[0].timecodeS, 12.5);

  // Restauração: nova revisão derivada; nada posterior apagado; aprovação não migra.
  const rest = await pedir('POST', `${base}/revisoes/rev-0001/restaurar`, { autor: 'ana' });
  assert.equal(rest.status, 201, JSON.stringify(rest.corpo));
  const rev4 = rest.corpo.revisao;
  assert.equal(rev4.id, 'rev-0004');
  assert.equal(rev4.origin, 'RESTAURACAO');
  assert.equal(rev4.parentId, 'rev-0001');
  assert.equal(rev4.restauradaDe, 'rev-0001');
  assert.equal(rev4.timeline.sha256, rev1.timeline.sha256, 'mesma timeline, mesmo blob');
  assert.notEqual(rev4.hash, rev1.hash, 'hash próprio: aprovações não migram');
  const hist = (await pedir('GET', `${base}/revisoes`)).corpo;
  assert.equal(hist.total, 4);
  assert.deepEqual(hist.revisoes.map((r: { id: string }) => r.id), ['rev-0001', 'rev-0002', 'rev-0003', 'rev-0004']);
  assert.equal(hist.cabeca, 'rev-0004');
  assert.equal(hist.revisoes[3].aprovacoes, 0);
  assert.equal(hist.revisoes[1].aprovacoes, 1, 'a aprovação continua na revisão que o Samuel viu');
  assert.equal((await pedir('POST', `${base}/revisoes/rev-0099/restaurar`, { autor: 'ana' })).status, 404);

  // Comparação lado a lado.
  const cmp = (await pedir('GET', `${base}/comparar?a=rev-0001&b=rev-0002`)).corpo;
  assert.equal(cmp.a.id, 'rev-0001');
  assert.equal(cmp.b.id, 'rev-0002');
  assert.deepEqual(cmp.diff.cenas.adicionados, ['s3']);
  assert.equal(cmp.a.timeline.composicao.formato, '16:9');
  assert.equal(cmp.b.timeline.composicao.formato, '9:16');
  assert.equal((await pedir('GET', `${base}/comparar?a=rev-0001&b=rev-0004`)).corpo.diff.total, 0, 'restaurada é igual à original');

  // Links históricos: por id e por hash, mesmo depois de remover o arquivo "atual" do episódio.
  await rm(join(canal, ...pasta.split('/'), '_WORK', 'v001', 'assets', 'a.bin'));
  await rm(join(canal, ...pasta.split('/'), '_WORK', 'v001', 'assets', 'b.bin'));
  const porHash = await pedir('GET', `${base}/revisoes/${rev1.hash}`);
  assert.equal(porHash.status, 200);
  assert.equal(porHash.corpo.revisao.id, 'rev-0001');
  assert.equal(porHash.corpo.atual, false);
  assert.equal((await pedir('GET', `${base}/revisoes/rev-0001`)).corpo.timeline.cenas.length, 2);
  assert.equal((await pedir('GET', `${base}/verificacao`)).corpo.ok, true, 'blobs por hash seguem íntegros');
  assert.equal((await readFile(join(canal, '_ASSETS', 'sha256', sha('ativo-1').slice(0, 2), sha('ativo-1')), 'utf8')), 'ativo-1', 'ativo guardado uma vez no armazenamento por hash');

  // Adulteração: a revisão deixa de ser restaurável ou aprovável.
  const arq = join(canal, ...pasta.split('/'), 'revisoes', 'rev-0003.json');
  await writeFile(arq, (await readFile(arq, 'utf8')).replace('"autor": "tars"', '"autor": "outra"'));
  assert.equal((await pedir('POST', `${base}/revisoes/rev-0003/restaurar`, { autor: 'ana' })).corpo.codigo, 'REVISAO_ADULTERADA');
  const adulterada = (await pedir('GET', `${base}/revisoes/rev-0003`)).corpo.revisao;
  const comentarioRecusado = await pedir('POST', `${base}/revisoes/rev-0003/comentarios`, { autor: 'ana', texto: 'x', hash: adulterada.hash });
  assert.equal(comentarioRecusado.status, 409);
  assert.equal(comentarioRecusado.corpo.codigo, 'REVISAO_ADULTERADA');
  assert.equal((await pedir('POST', `${base}/revisoes/rev-0003/decisoes`, { autor: 'ana', decisao: 'aprovada', confirmado: true, hash: adulterada.hash })).corpo.codigo, 'REVISAO_ADULTERADA');
  assert.equal((await pedir('GET', `${base}/verificacao`)).corpo.problemas[0].codigo, 'REVISAO_ADULTERADA');
  assert.equal((await pedir('GET', `${base}/revisoes`)).corpo.revisoes[2].integra, false);

  // Rascunho defasado: a base não é mais a revisão atual.
  await pedir('POST', `${base}/rascunho/autosave`, { autor: 'caio', timeline: timeline1, seq: 0 });
  await pedir('POST', `${base}/revisoes`, { origem: 'IMPORTACAO', autor: 'ana', timeline: timeline2 });
  const rec = (await pedir('GET', `${base}/rascunho?autor=caio`)).corpo;
  assert.equal(rec.defasado, true);
  assert.equal((await pedir('POST', `${base}/revisoes`, { origem: 'MANUAL', autor: 'caio' })).corpo.codigo, 'BASE_DESATUALIZADA');
  assert.equal((await pedir('POST', `${base}/rascunho/descartar`, { autor: 'caio' })).corpo.descartado, true);

  await pedir('POST', `${base}/rascunho/autosave`, { autor: 'ana', timeline: timeline1, seq: 0 });
  const snapshotRev = (await pedir('POST', `${base}/revisoes`, { origem: 'MANUAL', autor: 'ana', preservarRascunho: true })).corpo.revisao;
  const rascunhoMantido = (await pedir('GET', `${base}/rascunho?autor=ana`)).corpo;
  assert.deepEqual(rascunhoMantido.rascunho.timeline, timeline1);
  assert.equal(rascunhoMantido.rascunho.baseRevisaoId, snapshotRev.id);
  assert.equal(rascunhoMantido.defasado, false);
});

async function esperarPronto(porta: number): Promise<void> {
  for (let i = 0; i < 100; i++) {
    try { if ((await cliente(porta)('GET', '/api/saude')).status === 200) return; } catch { /* ainda subindo */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('servidor filho não subiu');
}

test('queda no meio do autosave: o rascunho gravado antes é recuperado íntegro ao reabrir', async t => {
  const { brain } = await montarBrain();
  const dados = await mkdtemp(join(tmpdir(), 'painel-rev-queda-'));
  const porta = 4432;
  const principal = fileURLToPath(new URL('../src/main.js', import.meta.url));
  const filhos: ChildProcess[] = [];
  t.after(async () => {
    for (const f of filhos) f.kill();
    await new Promise(r => setTimeout(r, 200));
    for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });
  const subir = async (queda?: string) => {
    const filho = spawn(process.execPath, [principal], {
      env: {
        ...process.env, BRAIN_ROOT: brain, PAINEL_DADOS: dados, PAINEL_PORTA: String(porta), PAINEL_PUBLIC_URL: `https://${PUBLICO}`,
        PAINEL_REVIEW_TEST: '1', MORPH_MOTOR: 'desligado', ...(queda ? { MORPH_REVISOES_QUEDA: queda } : {}),
      },
      stdio: 'ignore',
    });
    filhos.push(filho);
    const saiu = new Promise<number | null>(resolve => filho.on('exit', codigo => resolve(codigo)));
    await esperarPronto(porta);
    return { filho, saiu };
  };
  const api = cliente(porta);

  // Primeira sessão: o 1º autosave conclui; o 2º é interrompido por morte do processo antes do COMMIT.
  const um = await subir('meio-autosave:2');
  const ok = await api('POST', `${base}/rascunho/autosave`, { autor: 'ana', timeline: timeline1, seq: 0 });
  assert.equal(ok.corpo.seq, 1);
  await assert.rejects(api('POST', `${base}/rascunho/autosave`, { autor: 'ana', timeline: timeline2, seq: 1 }));
  assert.equal(await um.saiu, 137, 'o processo morreu no meio do autosave');

  // Reabertura: o rascunho está íntegro, no estado do último autosave concluído.
  const dois = await subir();
  const rec = (await api('GET', `${base}/rascunho?autor=ana`)).corpo;
  assert.equal(rec.integro, true);
  assert.equal(rec.rascunho.seq, 1);
  assert.equal(rec.rascunho.hash, ok.corpo.hash);
  assert.deepEqual(rec.rascunho.timeline.cenas, timeline1.cenas);
  assert.equal(rec.defasado, false);

  // E o trabalho continua dali, virando revisão oficial.
  const seguinte = await api('POST', `${base}/rascunho/autosave`, { autor: 'ana', timeline: timeline2, seq: 1 });
  assert.equal(seguinte.corpo.seq, 2);
  const rev = await api('POST', `${base}/revisoes`, { origem: 'MANUAL', autor: 'ana' });
  assert.equal(rev.status, 201, JSON.stringify(rev.corpo));
  assert.equal(rev.corpo.revisao.resumoDiff.cenas.adicionados.length, 3);
  dois.filho.kill();
});

test('blobs por hash: gravação concorrente é exclusiva, nunca sobrescreve e confere o conteúdo existente', async t => {
  const pasta = await mkdtemp(join(tmpdir(), 'painel-rev-blob-'));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  const conteudo = Buffer.from('conteudo-do-blob');
  const hash = sha('conteudo-do-blob');
  const alvo = join(pasta, 'sha256', hash.slice(0, 2), hash);

  // 25 escritores simultâneos: exatamente um cria, os outros reconhecem o existente.
  const resultados = await Promise.all(Array.from({ length: 25 }, () => instalarBlobExclusivo(alvo, hash, conteudo)));
  assert.equal(resultados.filter(r => r === 'criado').length, 1);
  assert.equal(resultados.filter(r => r === 'existente').length, 24);
  assert.equal(await readFile(alvo, 'utf8'), 'conteudo-do-blob');
  assert.equal((await import('node:fs/promises').then(m => m.readdir(join(pasta, 'sha256', hash.slice(0, 2))))).length, 1, 'sem temporários sobrando');

  // Um blob existente com conteúdo diferente nunca é sobrescrito: erro explícito.
  await writeFile(alvo, 'adulterado');
  await assert.rejects(instalarBlobExclusivo(alvo, hash, conteudo), (e: { codigo?: string }) => e.codigo === 'BLOB_DIVERGENTE');
  assert.equal(await readFile(alvo, 'utf8'), 'adulterado', 'o destino não foi tocado');
});
