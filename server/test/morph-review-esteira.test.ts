import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { catalogoEtapas } from '../../shared/morph-producao.js';

type Resp = { status: number; corpo: any; bruto?: Buffer };
const PORTA = 4438;
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const caixa = (tipo: string, ...partes: Buffer[]) => {
  const corpo = Buffer.concat(partes);
  const cab = Buffer.alloc(8);
  cab.writeUInt32BE(8 + corpo.length, 0);
  cab.write(tipo, 4, 'latin1');
  return Buffer.concat([cab, corpo]);
};
/** MP4 mínimo: só a estrutura que o servidor lê (ftyp + moov/trak/mdia/hdlr). */
const mp4 = (handlers: ('vide' | 'soun')[], extra = 'x') => {
  const hdlr = (h: string) => caixa('hdlr', Buffer.concat([Buffer.alloc(8), Buffer.from(h, 'latin1'), Buffer.alloc(12)]));
  return Buffer.concat([caixa('ftyp', Buffer.from('isom0000', 'latin1')),
    caixa('moov', ...handlers.map(h => caixa('trak', caixa('mdia', hdlr(h))))), caixa('mdat', Buffer.from(extra))]);
};

const timeline = (titulo: string) => ({
  cenas: [{ id: 's1', titulo }, { id: 's2', titulo: 'Meio' }],
  clipes: [{ id: 'c1', cena: 's1', inicio: 0, fim: 4 }, { id: 'c2', cena: 's2', inicio: 4, fim: 9 }],
  audio: [{ id: 'n1', tipo: 'narracao', volume: 1 }],
});

test('Review Center na esteira: hash obsoleto, feedback preso à revisão, prévia 480p com áudio e identidade autenticada', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'painel-reviewest-brain-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-reviewest-dados-'));
  const canal = join(brain, '02-projetos', 'CANAIS', '01-canal-a');
  await mkdir(join(canal, 'canal'), { recursive: true });
  await writeFile(join(canal, 'canal', 'canal-dna.json'), JSON.stringify({ contract: 'canal-dna', channel_id: 'canal-a', name: 'Canal A' }));
  await mkdir(join(canal, 'episodios', 'ep001', '_PREVIEWS'), { recursive: true });
  await writeFile(join(canal, 'episodios', 'ep001', 'episodio.json'), JSON.stringify({ schema_version: 1, channel_id: 'canal-a', episode_id: 'ca-ep001', title: 'Episódio 1' }));
  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = String(PORTA);
  process.env.PAINEL_PUBLIC_URL = 'https://painel-teste.example.ts.net';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'desligado';
  const { server } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, 'localhost', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });
  const porta = (server.address() as { port: number }).port;
  const local = `localhost:${PORTA}`;
  const publico = 'painel-teste.example.ts.net';
  /** `como`: identidade autenticada (Tailscale Serve, só na origem pública); `!nome` manda o cabeçalho em host local, onde deve ser ignorado. */
  const pedir = (metodo: 'GET' | 'POST', path: string, corpo?: unknown, como?: string, extra: Record<string, string> = {}) => new Promise<Resp>((resolve, reject) => {
    const dado = corpo === undefined ? undefined : JSON.stringify(corpo);
    const auth = !!como && !como.startsWith('!');
    const req = request({
      host: 'localhost', port: porta, path, method: metodo,
      headers: {
        host: auth ? publico : local, ...(como ? { 'tailscale-user-login': como.replace(/^!/, '') } : {}), ...extra,
        ...(dado ? { 'content-type': 'application/json', 'x-painel': '1', origin: auth ? `https://${publico}` : `http://${local}`, 'content-length': Buffer.byteLength(dado) } : {}),
      },
    }, res => {
      const partes: Buffer[] = [];
      res.on('data', p => partes.push(p));
      res.on('end', () => {
        const bruto = Buffer.concat(partes);
        const texto = bruto.toString('utf8');
        resolve({ status: res.statusCode ?? 0, corpo: res.headers['content-type']?.includes('json') && texto ? JSON.parse(texto) : null, bruto });
      });
    });
    req.on('error', reject);
    if (dado) req.write(dado);
    req.end();
  });
  const rev = '/api/morph/revisoes/canal-a/ca-ep001';
  const rv = '/api/morph/review/canal-a/ca-ep001';
  const nova = async (titulo: string) => (await pedir('POST', `${rev}/revisoes`, { origem: 'IMPORTACAO', autor: 'ana', timeline: timeline(titulo) })).corpo.revisao as { id: string; hash: string };

  const r1 = await nova('Abertura');
  const previaArquivo = mp4(['vide', 'soun']);
  await writeFile(join(canal, 'episodios', 'ep001', '_PREVIEWS', 'previa.mp4'), previaArquivo);
  const manifesto = (hash: string, mudar: Record<string, unknown> = {}) => ({
    arquivo: 'episodios/ep001/_PREVIEWS/previa.mp4', sha256: sha(previaArquivo), altura: 480, duracaoS: 9, revisaoHash: hash,
    camadas: { narracao: true, animacao: true, soundDesign: true }, audio: { codec: 'aac', canais: 2, picoDb: -6 }, ...mudar,
  });

  // --- Prévia: 480p com narração, animação e sound design; prévia muda é recusada ---
  const semAudio = mp4(['vide'], 'mudo');
  await writeFile(join(canal, 'episodios', 'ep001', '_PREVIEWS', 'muda.mp4'), semAudio);
  const mudaFaixa = await pedir('POST', `${rv}/entradas`, { etapa: 'previa_480p', revisao: r1.id, previa: manifesto(r1.hash, { arquivo: 'episodios/ep001/_PREVIEWS/muda.mp4', sha256: sha(semAudio) }) });
  assert.equal(mudaFaixa.status, 422);
  assert.equal(mudaFaixa.corpo.codigo, 'PREVIA_MUDA', 'MP4 sem faixa de áudio é recusado');
  assert.equal((await pedir('POST', `${rv}/entradas`, { etapa: 'previa_480p', revisao: r1.id, previa: manifesto(r1.hash, { audio: { codec: 'aac', canais: 2, picoDb: -80 } }) })).corpo.codigo, 'PREVIA_MUDA', 'faixa silenciosa');
  assert.equal((await pedir('POST', `${rv}/entradas`, { etapa: 'previa_480p', revisao: r1.id, previa: manifesto(r1.hash, { audio: undefined }) })).corpo.codigo, 'PREVIA_MUDA', 'sem áudio declarado');
  const incompleta = await pedir('POST', `${rv}/entradas`, { etapa: 'previa_480p', revisao: r1.id, previa: manifesto(r1.hash, { camadas: { narracao: true, animacao: false, soundDesign: true } }) });
  assert.equal(incompleta.corpo.codigo, 'PREVIA_INCOMPLETA');
  assert.deepEqual(incompleta.corpo.faltam, ['animação']);
  assert.equal((await pedir('POST', `${rv}/entradas`, { etapa: 'previa_480p', revisao: r1.id, previa: manifesto(r1.hash, { altura: 1080 }) })).corpo.codigo, 'PREVIA_RESOLUCAO');
  assert.equal((await pedir('POST', `${rv}/entradas`, { etapa: 'previa_480p', revisao: r1.id, previa: manifesto(r1.hash, { sha256: sha('outro') }) })).corpo.codigo, 'PREVIA_ALTERADA');
  assert.equal((await pedir('POST', `${rv}/entradas`, { etapa: 'previa_480p', revisao: r1.id, previa: manifesto(sha('de-outra-revisao')) })).corpo.codigo, 'PREVIA_OUTRA_REVISAO');
  assert.equal((await pedir('POST', `${rv}/entradas`, { etapa: 'previa_480p', revisao: r1.id, previa: manifesto(r1.hash, { arquivo: '../fora.mp4' }) })).status, 400);
  assert.equal((await pedir('POST', `${rv}/entradas`, { etapa: 'previa_480p', revisao: r1.id })).corpo.codigo, 'PREVIA_OBRIGATORIA');
  assert.equal((await pedir('GET', `${rv}/fila`)).corpo.entradas.length, 0, 'nada recusado entra na fila');

  // --- Entrada pela esteira: link exato (id + hash) e idempotência ---
  const entrada = await pedir('POST', `${rv}/entradas`, { etapa: 'previa_480p', revisao: r1.id, registradoPor: 'esteira', previa: manifesto(r1.hash) });
  assert.equal(entrada.status, 201);
  assert.equal(entrada.corpo.entrada.situacao, 'pendente');
  assert.equal(entrada.corpo.entrada.link.hash, r1.hash);
  assert.equal(entrada.corpo.entrada.link.revisaoId, r1.id);
  assert.match(entrada.corpo.entrada.link.caminho, new RegExp(`${r1.hash}$`));
  const repetida = await pedir('POST', `${rv}/entradas`, { etapa: 'previa_480p', revisao: r1.hash, previa: manifesto(r1.hash) });
  assert.equal(repetida.status, 200);
  assert.equal(repetida.corpo.entrada.id, entrada.corpo.entrada.id, 'mesma etapa e hash: uma só entrada');
  const video = await pedir('GET', `${rv}/entradas/${entrada.corpo.entrada.id}/previa`, undefined, undefined, { range: 'bytes=0-7' });
  assert.equal(video.status, 206);
  assert.equal(video.bruto?.length, 8);

  // --- Sem identidade autenticada nada é registrado em nome de ninguém ---
  const corpoFeedback = { hash: r1.hash, texto: 'Corte seco aqui', cena: 's1', posX: 0.25, posY: 0.5, timecodeS: 3.5 };
  for (const como of [undefined, '!aprovador-x']) {
    const f = await pedir('POST', `${rv}/revisoes/${r1.id}/feedback`, { ...corpoFeedback, autor: 'impostor' }, como);
    assert.equal(f.status, 403);
    assert.equal(f.corpo.codigo, 'IDENTIDADE_NAO_AUTENTICADA');
    assert.equal((await pedir('POST', `${rv}/revisoes/${r1.id}/decisoes`, { hash: r1.hash, decisao: 'aprovada', confirmado: true, autor: 'impostor' }, como)).status, 403);
  }
  assert.equal((await pedir('GET', `${rv}/revisoes/${r1.id}`)).corpo.decisoes.length, 0);

  // --- Feedback por cena, posição e timecode preso à revisão certa ---
  const fb = await pedir('POST', `${rv}/revisoes/${r1.id}/feedback`, { ...corpoFeedback, autor: 'impostor' }, 'revisora-1');
  assert.equal(fb.status, 201);
  assert.equal(fb.corpo.hash, r1.hash);
  assert.equal((await pedir('POST', `${rv}/revisoes/${r1.id}/feedback`, { ...corpoFeedback, cena: 'inexistente' }, 'revisora-1')).corpo.codigo, 'ANCORA_INVALIDA');
  assert.equal((await pedir('POST', `${rv}/revisoes/${r1.id}/feedback`, { ...corpoFeedback, timecodeS: 10 }, 'revisora-1')).corpo.codigo, 'ANCORA_INVALIDA', 'timecode além da prévia');
  assert.equal((await pedir('POST', `${rv}/revisoes/${r1.id}/feedback`, { ...corpoFeedback, posX: 2 }, 'revisora-1')).corpo.codigo, 'ANCORA_INVALIDA');
  assert.equal((await pedir('POST', `${rv}/revisoes/${r1.id}/feedback`, { texto: 'sem hash' }, 'revisora-1')).corpo.codigo, 'HASH_AUSENTE');
  const aberta1 = (await pedir('GET', `${rv}/revisoes/${r1.hash}`)).corpo;
  assert.equal(aberta1.revisao.id, r1.id, 'abre por hash (link histórico)');
  assert.equal(aberta1.feedback.length, 1);
  assert.deepEqual([aberta1.feedback[0].autor, aberta1.feedback[0].cena, aberta1.feedback[0].posX, aberta1.feedback[0].timecodeS, aberta1.feedback[0].hash], ['revisora-1', 's1', 0.25, 3.5, r1.hash], 'autor vem da identidade, nunca do corpo');

  // --- Nova revisão: o feedback não migra; hash obsoleto retorna conflito ---
  const r2 = await nova('Abertura nova');
  assert.notEqual(r1.hash, r2.hash);
  const fila = (await pedir('GET', `${rv}/fila`)).corpo;
  assert.equal(fila.cabeca.id, r2.id);
  assert.equal(fila.entradas[0].situacao, 'superada');
  assert.equal(fila.entradas[0].atual.hash, r2.hash);
  assert.equal((await pedir('GET', `${rv}/revisoes/${r2.id}`)).corpo.feedback.length, 0, 'feedback da r1 não migrou para a r2');
  const obsoleto = await pedir('POST', `${rv}/revisoes/${r2.id}/decisoes`, { hash: r1.hash, decisao: 'aprovada', confirmado: true }, 'revisora-1');
  assert.equal(obsoleto.status, 409, 'aprovação com hash obsoleto retorna conflito');
  assert.equal(obsoleto.corpo.codigo, 'HASH_OBSOLETO');
  assert.equal(obsoleto.corpo.hash, r2.hash);
  assert.equal((await pedir('POST', `${rv}/revisoes/${r2.id}/feedback`, { ...corpoFeedback, timecodeS: 1, hash: r1.hash }, 'revisora-1')).status, 409, 'comentário com hash obsoleto também');
  const antiga = await pedir('POST', `${rv}/revisoes/${r1.id}/decisoes`, { hash: r1.hash, decisao: 'aprovada', confirmado: true }, 'revisora-1');
  assert.equal(antiga.status, 409);
  assert.equal(antiga.corpo.codigo, 'REVISAO_SUPERADA', 'só a revisão atual recebe decisão');
  // Feedback com timecode na revisão antiga continua preso a ela, no próprio link.
  const fbAntigo = await pedir('POST', `${rv}/revisoes/${r1.id}/feedback`, { hash: r1.hash, texto: 'Outro ponto', timecodeS: 7 }, 'revisora-1');
  assert.equal(fbAntigo.status, 201);
  assert.equal((await pedir('GET', `${rv}/revisoes/${r1.id}`)).corpo.feedback.map((f: any) => f.timecodeS).join(), '3.5,7');
  assert.equal((await pedir('GET', `${rv}/revisoes/${r2.id}`)).corpo.feedback.length, 0);

  // --- Decisão: confirmada, de pessoa autenticada, sobre o hash que ela viu ---
  assert.equal((await pedir('POST', `${rv}/revisoes/${r2.id}/decisoes`, { hash: r2.hash, decisao: 'aprovada' }, 'revisora-1')).corpo.codigo, 'SEM_CONFIRMACAO');
  const ok = await pedir('POST', `${rv}/revisoes/${r2.id}/decisoes`, { hash: r2.hash, decisao: 'ajuste', confirmado: true, autor: 'impostor', etapa: 'roteiro' }, 'revisora-1');
  assert.equal(ok.status, 201);
  assert.equal(ok.corpo.autor, 'revisora-1');
  assert.equal(ok.corpo.hash, r2.hash);
  assert.equal(ok.corpo.memoria, 'registrada', 'a decisão alimenta a Memória Criativa');
  const filaFim = (await pedir('GET', `${rv}/fila`)).corpo;
  assert.equal(filaFim.entradas[0].situacao, 'superada', 'a entrada da r1 segue sem decisão, nada migrou');
  assert.equal((await pedir('GET', `${rv}/revisoes/${r2.id}`)).corpo.decisoes[0].decisao, 'ajuste');

  // --- Prévia alterada no disco: decisão sobre a r2 não depende dela, mas a prévia da r1 não é mais servida ---
  await writeFile(join(canal, 'episodios', 'ep001', '_PREVIEWS', 'previa.mp4'), mp4(['vide', 'soun'], 'adulterado'));
  assert.equal((await pedir('GET', `${rv}/entradas/${entrada.corpo.entrada.id}/previa`)).status, 409);

  // --- O módulo de revisões e o Review Center legado seguem no ar ---
  assert.equal((await pedir('GET', `${rev}/revisoes`)).corpo.total, 2);
  assert.equal((await pedir('GET', `${rv}/revisoes/inexistente`)).status, 404);

  // --- Production Studio: o passo com portão coloca a revisão exata na fila do Review Center ---
  const criado = await pedir('POST', '/api/morph/canais', { nome: 'Canal Produção' });
  assert.equal(criado.status, 201, JSON.stringify(criado.corpo));
  const canalP: string = criado.corpo.id;
  const pastaP = (await readdir(join(brain, '02-projetos', 'CANAIS'))).find(n => n !== '01-canal-a')!;
  const dirP = join(brain, '02-projetos', 'CANAIS', pastaP, 'episodios', 'ep-p1');
  await mkdir(join(dirP, '_PREVIEWS'), { recursive: true });
  await writeFile(join(dirP, 'episodio.json'), JSON.stringify({ schema_version: 1, channel_id: canalP, episode_id: 'ep-p1', title: 'Produção 1' }));
  const B = `/api/morph/producao/canais/${canalP}`;
  const V = `${B}/videos/ep-p1`;
  const soPrevia = { autor: 'Samuel', confirmado: true, versao: 0, modo: 'manual', etapas: catalogoEtapas.map(e => ({ id: e.id, ativa: e.id === 'previa_480p' || e.id === 'publicacao' })) };
  assert.equal((await pedir('POST', `${B}/esteiras/16x9`, soPrevia)).status, 200);
  assert.equal((await pedir('POST', `${V}/iniciar`, {})).status, 201);
  const concluirPrevia = (corpo: Record<string, unknown>, como: string | undefined = 'revisora-1') => pedir('POST', `${V}/etapas/previa_480p/concluir`, { confirmado: true, referencia: 'prévia 480p validada', ...corpo }, como);
  assert.equal((await concluirPrevia({})).corpo.codigo, 'REVISAO_OBRIGATORIA', 'sem revisão exata a conclusão é recusada');
  const revP = (await pedir('POST', `/api/morph/revisoes/${canalP}/ep-p1/revisoes`, { origem: 'IMPORTACAO', autor: 'ana', timeline: timeline('Abertura') })).corpo.revisao as { id: string; hash: string };
  assert.ok(revP?.hash, 'revisão do episódio criada');
  const rvP = `/api/morph/review/${canalP}/ep-p1`;
  const mpP = mp4(['vide', 'soun']);
  await writeFile(join(dirP, '_PREVIEWS', 'previa.mp4'), mpP);
  const mudoP = mp4(['vide'], 'mudo');
  await writeFile(join(dirP, '_PREVIEWS', 'muda.mp4'), mudoP);
  const manP = (extra: Record<string, unknown> = {}) => ({
    arquivo: 'episodios/ep-p1/_PREVIEWS/previa.mp4', sha256: sha(mpP), altura: 480, duracaoS: 9, revisaoHash: revP.hash,
    camadas: { narracao: true, animacao: true, soundDesign: true }, audio: { codec: 'aac', canais: 2, picoDb: -6 }, ...extra,
  });
  // A revisão exata vem do passo (id e hash); a cabeça do episódio nunca é presumida.
  const exata = (r: { id: string; hash: string }, extra: Record<string, unknown> = {}) => ({ revisao: r.id, hash: r.hash, ...extra });
  assert.equal((await concluirPrevia({ previa: manP() })).corpo.codigo, 'REVISAO_OBRIGATORIA', 'sem a revisão do passo não vale a cabeça');
  assert.equal((await concluirPrevia({ revisao: revP.id, previa: manP() })).corpo.codigo, 'HASH_AUSENTE');
  assert.equal((await concluirPrevia({ revisao: revP.hash, hash: revP.hash, previa: manP() })).corpo.codigo, 'REVISAO_OBRIGATORIA', 'o id é rev-NNNN, não o hash');
  assert.equal((await concluirPrevia({ ...exata(revP, { hash: sha('outro-hash') }), previa: manP() })).corpo.codigo, 'HASH_OBSOLETO');
  assert.equal((await concluirPrevia(exata(revP))).corpo.codigo, 'PREVIA_OBRIGATORIA', 'a etapa previa_480p exige o manifesto');
  const muda = await concluirPrevia({ ...exata(revP), previa: manP({ arquivo: 'episodios/ep-p1/_PREVIEWS/muda.mp4', sha256: sha(mudoP) }) });
  assert.equal(muda.status, 422);
  assert.equal(muda.corpo.codigo, 'PREVIA_MUDA', 'a esteira não conclui o passo com prévia muda');
  assert.equal((await pedir('GET', V)).corpo.passos.find((p: any) => p.id === 'previa_480p').situacao, 'pendente');
  assert.equal((await pedir('GET', `${rvP}/fila`)).corpo.entradas.length, 0, 'nada recusado entra na fila');
  assert.equal((await concluirPrevia({ ...exata(revP), previa: manP() }, '')).status, 403, 'concluir exige identidade');
  // Uma revisão nova vira a cabeça; o passo continua preso à revisão que ele mostra, não à cabeça.
  const revP2 = (await pedir('POST', `/api/morph/revisoes/${canalP}/ep-p1/revisoes`, { origem: 'IMPORTACAO', autor: 'ana', timeline: timeline('Abertura nova') })).corpo.revisao as { id: string; hash: string };
  assert.notEqual(revP.hash, revP2.hash);
  const concluida = await concluirPrevia({ ...exata(revP), previa: manP() });
  assert.equal(concluida.status, 200, JSON.stringify(concluida.corpo));
  assert.equal(concluida.corpo.situacao, 'concluida');
  assert.equal(concluida.corpo.reviewEntrada.hash, revP.hash, 'a entrada é da revisão do passo, não da cabeça');
  assert.equal(concluida.corpo.reviewEntrada.revisaoId, revP.id);
  const filaP = (await pedir('GET', `${rvP}/fila`)).corpo;
  assert.equal(filaP.entradas.length, 1);
  assert.deepEqual([filaP.entradas[0].etapa, filaP.entradas[0].hash, filaP.entradas[0].registradoPor, filaP.entradas[0].situacao], ['previa_480p', revP.hash, 'revisora-1', 'superada']);
  assert.equal(filaP.entradas[0].atual.hash, revP2.hash);
  const velha = await pedir('POST', `${rvP}/revisoes/${revP.id}/decisoes`, { hash: revP.hash, decisao: 'aprovada', confirmado: true }, 'revisora-1');
  assert.equal(velha.corpo.codigo, 'REVISAO_SUPERADA', 'a decisão não migra para a cabeça nem vale na revisão antiga');
});
