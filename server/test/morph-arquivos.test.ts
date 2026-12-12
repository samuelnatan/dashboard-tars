import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const json = (o: unknown) => JSON.stringify(o, null, 2);

async function escrever(raiz: string, rel: string, conteudo: string): Promise<void> {
  const alvo = join(raiz, ...rel.split('/'));
  await mkdir(join(alvo, '..'), { recursive: true });
  await writeFile(alvo, conteudo);
}

async function canal(canais: string, pasta: string, id: string): Promise<string> {
  const raiz = join(canais, pasta);
  await escrever(raiz, 'canal/canal-dna.json', json({ contract: 'canal-dna', channel_id: id, name: `Canal ${id}` }));
  return raiz;
}

function legado(canalId: string, episodio: string, pasta: string, extra: Record<string, unknown> = {}) {
  return {
    schema_version: 1, channel_id: canalId, episode_id: episodio, title: `Título ${episodio}`,
    active_version: { id: 'v001', revision: 'rev01', path: `episodios/${pasta}/_WORK/v001/versao.json` },
    docs: { approved_script: `episodios/${pasta}/DOCS/ROTEIRO.md` },
    cover: { final: null, candidates: [{ path: `episodios/${pasta}/CAPA/c1.jpg`, mime: 'image/jpeg' }] },
    render: { master: { path: `episodios/${pasta}/RENDER/master.mp4`, mime: 'video/mp4' } },
    ...extra,
  };
}

async function corpoEpisodio(canalRaiz: string, canalId: string, episodio: string, pasta: string, manifesto: Record<string, unknown>, ativoTexto = 'ativo-1') {
  const base = `episodios/${pasta}`;
  await escrever(canalRaiz, `${base}/episodio.json`, json(manifesto));
  await escrever(canalRaiz, `${base}/DOCS/ROTEIRO.md`, 'roteiro');
  await escrever(canalRaiz, `${base}/CAPA/c1.jpg`, 'capa');
  await escrever(canalRaiz, `${base}/RENDER/master.mp4`, 'video');
  await escrever(canalRaiz, `${base}/_WORK/v001/assets/a.bin`, ativoTexto);
  await escrever(canalRaiz, `${base}/_WORK/v001/versao.json`, json({
    schema_version: 1, episode_id: episodio, version: 'v001', revision: 'rev01',
    selected_assets: [{ asset_id: 'ativo-a', sha256: sha('ativo-1').toUpperCase(), path: `${base}/_WORK/v001/assets/a.bin` }],
  }));
  void canalId;
}

test('API de arquivos: legado e canônico carregam sem duplicar, validação, plano de migração e segurança de paths', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'painel-arquivos-brain-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-arquivos-dados-'));
  const fora = await mkdtemp(join(tmpdir(), 'painel-arquivos-fora-'));
  await writeFile(join(fora, 'segredo.md'), 'segredo');
  const canais = join(brain, '02-projetos', 'CANAIS');

  // ch-a: EP legado + a mesma identidade em pasta canônica (declara legacy_paths) + um EP só legado.
  const a = await canal(canais, '01-canal-a', 'canal-a');
  await corpoEpisodio(a, 'canal-a', 'ca-ep001', '01-teste', legado('canal-a', 'ca-ep001', '01-teste'));
  await corpoEpisodio(a, 'canal-a', 'ca-ep001', 'V001', {
    ...legado('canal-a', 'ca-ep001', 'V001'), contract: 'morph-episodio', schema_version: 2, legacy_paths: ['episodios/01-teste'],
  });
  await corpoEpisodio(a, 'canal-a', 'ca-ep002', '02-so-legado', legado('canal-a', 'ca-ep002', '02-so-legado'), 'adulterado');

  // ch-b: mesmo ID em duas pastas sem declaração: nunca se escolhe por data.
  const b = await canal(canais, '02-canal-b', 'canal-b');
  await corpoEpisodio(b, 'canal-b', 'cb-ep001', 'x1', legado('canal-b', 'cb-ep001', 'x1'));
  await corpoEpisodio(b, 'canal-b', 'cb-ep001', 'x2', legado('canal-b', 'cb-ep001', 'x2'));

  // ch-c: paths hostis.
  const c = await canal(canais, '03-canal-c', 'canal-c');
  await corpoEpisodio(c, 'canal-c', 'cc-ep001', 'tr', legado('canal-c', 'cc-ep001', 'tr', { docs: { x: '../../../fora.md' } }));
  await corpoEpisodio(c, 'canal-c', 'cc-ep002', 'abs', legado('canal-c', 'cc-ep002', 'abs', { docs: { x: 'C:/Windows/win.ini' } }));
  await corpoEpisodio(c, 'canal-c', 'cc-ep003', 'bar', legado('canal-c', 'cc-ep003', 'bar', { docs: { x: 'episodios\\bar\\DOCS\\ROTEIRO.md' } }));
  await corpoEpisodio(c, 'canal-c', 'cc-ep004', 'lnk', legado('canal-c', 'cc-ep004', 'lnk', { docs: { x: 'episodios/lnk/DOCS/ext/segredo.md' } }));
  await symlink(fora, join(c, 'episodios', 'lnk', 'DOCS', 'ext'), process.platform === 'win32' ? 'junction' : 'dir');

  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = '4412';
  process.env.PAINEL_PUBLIC_URL = '';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'desligado';
  const { server } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    for (const p of [brain, dados, fora]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });
  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const pedir = (path: string, host = '127.0.0.1:4412') => new Promise<{ status: number; corpo: any }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: endereco.port, path, headers: { host } }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: JSON.parse(texto) }));
    });
    req.on('error', reject);
    req.end();
  });
  const base = '/api/morph/arquivos/canais';

  assert.equal((await pedir(base, 'example.test:4412')).status, 403, 'Host estranho é recusado');
  const lista = await pedir(base);
  assert.deepEqual(lista.corpo.canais.map((x: { id: string }) => x.id), ['canal-a', 'canal-b', 'canal-c']);

  // Legado e novo: um único ca-ep001, pelo manifesto canônico, com a pasta legada como alias.
  const eps = (await pedir(`${base}/canal-a/episodios`)).corpo;
  assert.deepEqual(eps.episodios.map((e: { episodio: string; pasta: string }) => [e.episodio, e.pasta]), [['ca-ep001', 'episodios/V001'], ['ca-ep002', 'episodios/02-so-legado']]);
  assert.equal(eps.problemas.length, 0);
  assert.deepEqual(eps.episodios[0].aliases, ['episodios/01-teste']);
  const um = (await pedir(`${base}/canal-a/episodios/ca-ep001`)).corpo;
  assert.equal(um.schema, 'morph-episodio-v2');
  assert.deepEqual(um.versaoAtiva, { id: 'v001', revisao: 'rev01', caminho: 'episodios/V001/_WORK/v001/versao.json' }, 'versão corrente vem do manifesto, não da data');
  assert.ok(um.caminhos.some((x: { classe: string; pasta: string }) => x.classe === 'entregavel' && x.pasta === 'RENDER'));
  assert.ok(um.caminhos.some((x: { classe: string; pasta: string }) => x.classe === 'evidencia' && x.pasta === '_WORK'));
  const leg = (await pedir(`${base}/canal-a/episodios/ca-ep002`)).corpo;
  assert.equal(leg.schema, 'legado-v1');
  assert.equal((await pedir(`${base}/canal-a/episodios/nao-existe`)).status, 404);
  assert.equal((await pedir(`${base}/canal-zzz/episodios`)).status, 404);

  // Validação: estrutura ok; hash adulterado só aparece com hashes=1.
  const ok = (await pedir(`${base}/canal-a/episodios/ca-ep001/validacao?hashes=1`)).corpo;
  assert.equal(ok.ok, true, JSON.stringify(ok.problemas));
  const ruim = (await pedir(`${base}/canal-a/episodios/ca-ep002/validacao?hashes=1`)).corpo;
  assert.deepEqual(ruim.problemas.map((p: { codigo: string }) => p.codigo), ['HASH_DIVERGENTE']);
  assert.equal((await pedir(`${base}/canal-a/episodios/ca-ep002/validacao`)).corpo.ok, true);

  // ID duplicado sem legacy_paths: erro explícito, nada escolhido.
  const dup = (await pedir(`${base}/canal-b/episodios`)).corpo;
  assert.equal(dup.problemas[0].codigo, 'ID_DUPLICADO');
  assert.equal((await pedir(`${base}/canal-b/episodios/cb-ep001`)).status, 409);

  // Segurança de paths: traversal, absoluto, barra invertida e junction para fora da raiz.
  const insegurosLista = (await pedir(`${base}/canal-c/episodios`)).corpo;
  const porCaminho = new Map(insegurosLista.problemas.map((p: { caminho: string; codigo: string }) => [p.caminho, p.codigo]));
  for (const pasta of ['tr', 'abs', 'bar']) assert.equal(porCaminho.get(`episodios/${pasta}/episodio.json`), 'CAMINHO_INSEGURO', pasta);
  const lnk = (await pedir(`${base}/canal-c/episodios/cc-ep004/validacao`)).corpo;
  assert.equal(lnk.ok, false);
  assert.ok(lnk.problemas.some((p: { codigo: string; caminho: string }) => p.codigo === 'CAMINHO_INSEGURO' && p.caminho.endsWith('ext/segredo.md')));
  assert.ok(!JSON.stringify(lnk).includes('segredo' + 'segredo'));

  // Plano de migração: só leitura, mapa, dependências, rollback e recusas.
  const plano = (await pedir(`${base}/canal-a/episodios/ca-ep002/plano-migracao?destino=episodios/ca-ep002&hashes=1`)).corpo;
  assert.equal(plano.somenteLeitura, true);
  assert.equal(plano.dependenciasOk, true);
  assert.equal(plano.destinoOcupado, false);
  const entrada = plano.mapa.find((m: { origem: string }) => m.origem.endsWith('RENDER/master.mp4'));
  assert.deepEqual([entrada.destino, entrada.sha256, entrada.classe], ['episodios/ca-ep002/RENDER/master.mp4', sha('video'), 'entregavel']);
  assert.deepEqual(plano.rollback.find((r: { origem: string }) => r.origem === entrada.destino), { origem: entrada.destino, destino: entrada.origem });
  for (const destino of ['../fora', 'episodios/02-so-legado/novo', '/abs', 'outra/pasta', 'episodios/..']) {
    assert.equal((await pedir(`${base}/canal-a/episodios/ca-ep002/plano-migracao?destino=${encodeURIComponent(destino)}`)).status, 400, destino);
  }
  const comLink = (await pedir(`${base}/canal-c/episodios/cc-ep004/plano-migracao?destino=episodios/novo`)).corpo;
  assert.ok(comLink.linksIgnorados.includes('episodios/lnk/DOCS/ext'));
  assert.ok(comLink.mapa.every((m: { origem: string }) => !m.origem.includes('/ext/')), 'o conteúdo atrás do link não entra no mapa');
});
