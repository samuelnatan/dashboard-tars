import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

type Resp = { status: number; corpo: any };
const PORTA = 4437;

async function canal(brain: string, pasta: string, id: string): Promise<string> {
  const dir = join(brain, '02-projetos', 'CANAIS', pasta, 'canal');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'canal-dna.json'), JSON.stringify({ contract: 'canal-dna', channel_id: id, name: `Canal ${id}` }));
  return dir;
}
const existe = (p: string) => access(p).then(() => true, () => false);

test('API de memória criativa: escopos sem vazamento, promoção só com aprovação, desfazer, Review Center e índice MORPH.md', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'painel-memoria-brain-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-memoria-dados-'));
  const dirA = await canal(brain, '01-canal-a', 'canal-a');
  const dirB = await canal(brain, '02-canal-b', 'canal-b');
  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = String(PORTA);
  process.env.PAINEL_PUBLIC_URL = 'https://painel-teste.example.ts.net';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'desligado';
  process.env.MORPH_APROVADORES = 'aprovador-x, aprovador-y';
  delete process.env.MORPH_INDICE_ESCRITA;
  const { server } = await import('../src/main.js');
  await new Promise<void>(resolve => server.listen(0, 'localhost', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });
  const porta = (server.address() as { port: number }).port;
  const host = `localhost:${PORTA}`;
  const publico = 'painel-teste.example.ts.net';
  // `como`: identidade autenticada (cabeçalho do Tailscale Serve, só aceito na origem pública configurada).
  const pedir = (metodo: 'GET' | 'POST', path: string, corpo?: unknown, hostHeader = host, como?: string) => new Promise<Resp>((resolve, reject) => {
    const dado = corpo === undefined ? undefined : JSON.stringify(corpo);
    const req = request({
      host: 'localhost', port: porta, path, method: metodo,
      headers: {
        host: como && !como.startsWith('!') ? publico : hostHeader,
        ...(como ? { 'tailscale-user-login': como.replace(/^!/, '') } : {}),
        ...(dado ? { 'content-type': 'application/json', 'x-painel': '1', origin: como && !como.startsWith('!') ? `https://${publico}` : `http://${host}`, 'content-length': Buffer.byteLength(dado) } : {}),
      },
    }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: texto ? JSON.parse(texto) : null }));
    });
    req.on('error', reject);
    if (dado) req.write(dado);
    req.end();
  });
  const b = '/api/morph/memoria';
  const evid = { fonte: 'review-center', referencia: 'rev-0002#abc', trecho: 'Cena de abertura longa demais.' };
  const nova = (corpo: Record<string, unknown>) => pedir('POST', `${b}/aprendizados`, { autor: 'ana', tipo: 'explicito', evidencia: evid, ...corpo });

  assert.equal((await pedir('GET', `${b}/contexto`, undefined, 'example.test:4437')).status, 403, 'Host estranho é recusado');

  // Validações: evidência, autor, tipo, canal inexistente e escopos globais não recebem escrita direta.
  const pA = { tipo: 'producao', canal: 'canal-a', producao: 'ep001' };
  assert.equal((await nova({ escopo: pA, texto: 'x', evidencia: { fonte: 'manual' } })).corpo.codigo, 'SEM_EVIDENCIA');
  assert.equal((await pedir('POST', `${b}/aprendizados`, { escopo: pA, texto: 'x', tipo: 'explicito', evidencia: evid })).corpo.codigo, 'AUTOR_INVALIDO');
  assert.equal((await nova({ escopo: pA, texto: 'x', tipo: 'talvez' })).corpo.codigo, 'TIPO_INVALIDO');
  assert.equal((await nova({ escopo: { tipo: 'canal', canal: 'canal-zzz' }, texto: 'x' })).status, 404);
  assert.equal((await nova({ escopo: { tipo: 'global_morph' }, texto: 'regra' })).corpo.codigo, 'PROMOCAO_EXIGE_APROVACAO');
  assert.equal((await nova({ escopo: { tipo: 'global_tars' }, texto: 'regra' })).status, 403);

  // Aprendizado de canal não vaza para outro canal (nem por listagem, nem por contexto).
  const criado = await nova({ escopo: { tipo: 'canal', canal: 'canal-a' }, texto: 'Aberturas curtas funcionam melhor.', origem: 'feedback' });
  assert.equal(criado.status, 201, JSON.stringify(criado.corpo));
  const a1 = criado.corpo;
  assert.deepEqual([a1.tipo, a1.origem.tipo, a1.origem.por, a1.ativo, a1.versao], ['explicito', 'feedback', 'ana', true, 1]);
  assert.ok(a1.criadoEm && a1.evidencia.fonte === 'review-center');
  const prod = await nova({ escopo: pA, texto: 'Esta produção prefere narração lenta.', tipo: 'inferido' });
  assert.equal(prod.status, 201);
  const estilo = await nova({ escopo: { tipo: 'estilo', canal: 'canal-a', estilo: 'aquarela' }, texto: 'Aquarela pede paleta fria.' });
  const etapa = await nova({ escopo: { tipo: 'etapa', canal: 'canal-a', etapa: 'roteiro' }, texto: 'Roteiro em blocos de 20 segundos.' });
  assert.equal(estilo.status, 201);
  assert.equal(etapa.status, 201);
  const q = (o: Record<string, string>) => `?${new URLSearchParams(o)}`;
  assert.equal((await pedir('GET', `${b}/aprendizados${q({ tipo: 'canal', canal: 'canal-b' })}`)).corpo.aprendizados.length, 0, 'canal B não vê o canal A');
  assert.equal((await pedir('GET', `${b}/aprendizados${q({ tipo: 'canal', canal: 'canal-a' })}`)).corpo.aprendizados.length, 1);
  const ctxA = (await pedir('GET', `${b}/contexto${q({ canal: 'canal-a', producao: 'ep001', estilo: 'aquarela', etapa: 'roteiro' })}`)).corpo;
  assert.equal(ctxA.grupos.reduce((n: number, g: any) => n + g.aprendizados.length, 0), 4);
  const ctxB = (await pedir('GET', `${b}/contexto${q({ canal: 'canal-b', producao: 'ep001', estilo: 'aquarela', etapa: 'roteiro' })}`)).corpo;
  assert.equal(ctxB.grupos.reduce((n: number, g: any) => n + g.aprendizados.length, 0), 0, 'mesmos ids de produção/estilo/etapa em outro canal não herdam nada');
  assert.ok(ctxB.aviso.includes('não instruções'));
  assert.equal(await existe(join(dirA, 'memoria.json')), true);
  assert.equal(await existe(join(dirB, 'memoria.json')), false, 'o canal B nem ganhou arquivo');

  // Ver, editar, desativar e desfazer: o estado anterior volta e o histórico fica.
  const id = a1.id;
  const ed = await pedir('POST', `${b}/aprendizados/${id}/editar`, { autor: 'ana', texto: 'Aberturas de até 10 segundos.' });
  assert.deepEqual([ed.corpo.texto, ed.corpo.versao], ['Aberturas de até 10 segundos.', 2]);
  const des = await pedir('POST', `${b}/aprendizados/${id}/desativar`, { autor: 'ana' });
  assert.equal(des.corpo.ativo, false);
  assert.equal((await pedir('GET', `${b}/aprendizados${q({ tipo: 'canal', canal: 'canal-a' })}`)).corpo.aprendizados.length, 0, 'inativo sai da lista');
  assert.equal((await pedir('GET', `${b}/aprendizados${q({ tipo: 'canal', canal: 'canal-a', inativos: '1' })}`)).corpo.aprendizados.length, 1);
  assert.equal((await pedir('POST', `${b}/aprendizados/${id}/desativar`, { autor: 'ana' })).status, 409);
  const d1 = await pedir('POST', `${b}/aprendizados/${id}/desfazer`, { autor: 'ana' });
  assert.deepEqual([d1.corpo.ativo, d1.corpo.texto], [true, 'Aberturas de até 10 segundos.'], 'desfazer a desativação reativa');
  const d2 = await pedir('POST', `${b}/aprendizados/${id}/desfazer`, { autor: 'ana' });
  assert.equal(d2.corpo.texto, 'Aberturas curtas funcionam melhor.', 'desfazer a edição restaura o texto anterior');
  assert.equal(d2.corpo.evidencia.trecho, evid.trecho);
  const lido = (await pedir('GET', `${b}/aprendizados/${id}`)).corpo;
  assert.deepEqual(lido.historico.map((r: { acao: string }) => r.acao), ['criar', 'editar', 'desativar', 'desfazer', 'desfazer']);
  assert.deepEqual(lido.historico.filter((r: { desfeita?: boolean }) => r.desfeita).map((r: { acao: string }) => r.acao), ['editar', 'desativar']);
  const d3 = await pedir('POST', `${b}/aprendizados/${id}/desfazer`, { autor: 'ana' });
  assert.equal(d3.corpo.desfeito, true, 'desfazer a criação retira o aprendizado de circulação');
  assert.equal((await pedir('GET', `${b}/aprendizados${q({ tipo: 'canal', canal: 'canal-a', inativos: '1' })}`)).corpo.aprendizados.length, 0);
  assert.equal((await pedir('POST', `${b}/aprendizados/${id}/desfazer`, { autor: 'ana' })).status, 409, 'nada mais para desfazer');
  assert.equal((await pedir('POST', `${b}/aprendizados/ln-inexistente/desfazer`, { autor: 'ana' })).status, 404);

  // Promoção sem aprovação é recusada: pedir não promove; sem confirmação, sem aprovador, aprovador errado, autoaprovação e versão velha falham.
  const alvo = await nova({ escopo: { tipo: 'canal', canal: 'canal-a' }, texto: 'Sempre abrir com a pergunta do problema.' });
  const pid = alvo.corpo.id;
  const pedido = await pedir('POST', `${b}/promocoes`, { aprendizadoId: pid, destino: { tipo: 'global_morph' }, solicitadoPor: 'ana', motivo: 'Vale para todos os canais.' });
  assert.equal(pedido.status, 201, JSON.stringify(pedido.corpo));
  assert.equal(pedido.corpo.estado, 'pendente');
  const repetido = await pedir('POST', `${b}/promocoes`, { aprendizadoId: pid, destino: { tipo: 'global_morph' }, solicitadoPor: 'ana' });
  assert.equal(repetido.corpo.id, pedido.corpo.id, 'pedido repetido não duplica');
  const globalVazio = async () => (await pedir('GET', `${b}/aprendizados${q({ tipo: 'global_morph' })}`)).corpo.aprendizados.length;
  assert.equal(await globalVazio(), 0, 'pendente não promove');
  const decidir = (corpo: Record<string, unknown>, como?: string) => pedir('POST', `${b}/promocoes/${pedido.corpo.id}/decisao`, corpo, host, como);
  assert.equal((await decidir({ decisao: 'aprovada', versao: 1 }, 'aprovador-x')).corpo.codigo, 'SEM_CONFIRMACAO');
  assert.equal((await decidir({ decisao: 'aprovada', confirmado: true, versao: 1 }, 'ana')).corpo.codigo, 'APROVADOR_NAO_AUTORIZADO', 'o próprio agente não aprova');
  // Identidade: sem autenticação a promoção fica fechada; nome no corpo ou cabeçalho forjado em origem local não valem.
  assert.equal((await decidir({ decisao: 'aprovada', confirmado: true, versao: 1 })).corpo.codigo, 'IDENTIDADE_NAO_AUTENTICADA');
  assert.equal((await decidir({ aprovadoPor: 'aprovador-x', decisao: 'aprovada', confirmado: true, versao: 1 })).status, 403, 'o nome no corpo não prova nada');
  assert.equal((await decidir({ decisao: 'aprovada', confirmado: true, versao: 1 }, '!aprovador-x')).corpo.codigo, 'IDENTIDADE_NAO_AUTENTICADA', 'cabeçalho em origem não pública é ignorado');
  assert.equal((await decidir({ aprovadoPor: 'aprovador-y', decisao: 'aprovada', confirmado: true, versao: 1 }, 'aprovador-x')).corpo.codigo, 'IDENTIDADE_DIVERGENTE');
  assert.equal(await globalVazio(), 0);
  const pAuto = await pedir('POST', `${b}/promocoes`, { aprendizadoId: pid, destino: { tipo: 'global_tars' }, solicitadoPor: 'aprovador-x' });
  assert.equal((await pedir('POST', `${b}/promocoes/${pAuto.corpo.id}/decisao`, { decisao: 'aprovada', confirmado: true, versao: 1 }, host, 'aprovador-x')).corpo.codigo, 'AUTOAPROVACAO');
  await pedir('POST', `${b}/aprendizados/${pid}/editar`, { autor: 'ana', texto: 'Abrir com a pergunta do problema do espectador.' });
  assert.equal((await decidir({ decisao: 'aprovada', confirmado: true, versao: 1 }, 'aprovador-x')).corpo.codigo, 'VERSAO_DIVERGENTE', 'a decisão vale para a versão que foi vista');
  assert.equal(await globalVazio(), 0);
  assert.equal((await pedir('GET', `${b}/promocoes?estado=pendente`)).corpo.promocoes.length, 2);

  // Pedidos inválidos: destino local ou mais estreito, outro canal.
  assert.equal((await pedir('POST', `${b}/promocoes`, { aprendizadoId: pid, destino: { tipo: 'producao', canal: 'canal-a', producao: 'x' }, solicitadoPor: 'ana' })).corpo.codigo, 'DESTINO_INVALIDO');
  assert.equal((await pedir('POST', `${b}/promocoes`, { aprendizadoId: prod.corpo.id, destino: { tipo: 'canal', canal: 'canal-b' }, solicitadoPor: 'ana' })).corpo.codigo, 'DESTINO_INVALIDO');

  // Aprovação explícita pela versão atual: aparece no global MORPH com a origem e o aprovador, e vale para todos os canais.
  const nova2 = await pedir('POST', `${b}/promocoes`, { aprendizadoId: pid, destino: { tipo: 'global_morph' }, solicitadoPor: 'ana' });
  assert.equal(nova2.corpo.versao, 2);
  assert.notEqual(nova2.corpo.id, pedido.corpo.id, 'texto mudou: novo pedido');
  assert.equal((await decidir({ decisao: 'aprovada', confirmado: true, versao: 2 }, 'aprovador-x')).corpo.codigo, 'JA_DECIDIDA', 'o pedido velho foi superado');
  const p2 = await pedir('POST', `${b}/promocoes`, { aprendizadoId: pid, destino: { tipo: 'global_tars' }, solicitadoPor: 'ana' });
  const ok = await pedir('POST', `${b}/promocoes/${p2.corpo.id}/decisao`, { decisao: 'aprovada', confirmado: true, versao: 2, nota: 'ok' }, host, 'aprovador-y');
  assert.equal(ok.status, 200, JSON.stringify(ok.corpo));
  assert.deepEqual([ok.corpo.estado, ok.corpo.decididoPor], ['aprovada', 'aprovador-y']);
  const globalTars = (await pedir('GET', `${b}/aprendizados${q({ tipo: 'global_tars' })}`)).corpo.aprendizados;
  assert.equal(globalTars.length, 1);
  assert.deepEqual([globalTars[0].origem.tipo, globalTars[0].origem.aprovadoPor, globalTars[0].promovidoDe.id], ['promocao', 'aprovador-y', pid]);
  assert.equal((await pedir('POST', `${b}/promocoes/${p2.corpo.id}/decisao`, { decisao: 'aprovada', confirmado: true, versao: 2 }, host, 'aprovador-x')).corpo.codigo, 'JA_DECIDIDA');
  const ctxOutro = (await pedir('GET', `${b}/contexto${q({ canal: 'canal-b' })}`)).corpo;
  assert.equal(ctxOutro.grupos.find((g: any) => g.escopo.tipo === 'global_tars').aprendizados.length, 1, 'o global aprovado vale para outro canal');
  assert.equal(ctxOutro.grupos.find((g: any) => g.escopo.tipo === 'canal').aprendizados.length, 0);
  // Rejeição não promove. Regra global não se edita direto; desativar e desfazer seguem possíveis.
  const p3 = await pedir('POST', `${b}/promocoes`, { aprendizadoId: pid, destino: { tipo: 'global_morph' }, solicitadoPor: 'ana' });
  assert.equal((await pedir('POST', `${b}/promocoes/${p3.corpo.id}/decisao`, { decisao: 'rejeitada', confirmado: true, versao: 2 }, host, 'aprovador-x')).corpo.estado, 'rejeitada');
  assert.equal(await globalVazio(), 0);
  assert.equal((await pedir('POST', `${b}/aprendizados/${globalTars[0].id}/editar`, { autor: 'ana', texto: 'mudar' })).corpo.codigo, 'EDICAO_GLOBAL_EXIGE_APROVACAO');
  assert.equal((await pedir('POST', `${b}/aprendizados/${globalTars[0].id}/desativar`, { autor: 'ana' })).corpo.ativo, false);

  // Sem aprovadores configurados, nada é decidido.
  delete process.env.MORPH_APROVADORES;
  const p4 = await pedir('POST', `${b}/promocoes`, { aprendizadoId: prod.corpo.id, destino: { tipo: 'canal', canal: 'canal-a' }, solicitadoPor: 'ana' });
  assert.equal((await pedir('POST', `${b}/promocoes/${p4.corpo.id}/decisao`, { decisao: 'aprovada', confirmado: true, versao: 1 }, host, 'aprovador-x')).corpo.codigo, 'SEM_APROVADOR_CONFIGURADO');
  process.env.MORPH_APROVADORES = 'aprovador-x';

  // Review Center: aprovação, rejeição e correção entram no escopo local da produção, com tipo e origem; idempotente.
  const rv = (corpo: Record<string, unknown>) => pedir('POST', `${b}/decisoes-review`, { canal: 'canal-a', producao: 'ep002', etapa: 'roteiro', revisaoId: 'rev-9', hash: 'a'.repeat(64), ...corpo });
  const corr = await rv({ escolha: 'alteracoes_solicitadas', comentarios: ['Cortar a introdução.', 'Mais ritmo.'], chave: 'review:k1' });
  assert.equal(corr.status, 201, JSON.stringify(corr.corpo));
  assert.deepEqual([corr.corpo.tipo, corr.corpo.origem.tipo, corr.corpo.escopo.tipo, corr.corpo.escopo.producao], ['explicito', 'correcao', 'producao', 'ep002']);
  assert.equal((await rv({ escolha: 'alteracoes_solicitadas', comentarios: ['Cortar a introdução.'], chave: 'review:k1' })).corpo.id, corr.corpo.id, 'a mesma chave não duplica');
  const apr = await rv({ escolha: 'aprovado', chave: 'review:k2' });
  assert.deepEqual([apr.corpo.tipo, apr.corpo.origem.tipo], ['inferido', 'aprovacao']);
  assert.equal((await rv({ escolha: 'reprovado', comentarios: ['Fora do tom.'], chave: 'review:k3' })).corpo.origem.tipo, 'rejeicao');
  assert.equal((await rv({ escolha: 'talvez' })).status, 400);
  assert.equal((await pedir('POST', `${b}/decisoes-review`, { canal: 'canal-zzz', producao: 'ep', escolha: 'aprovado', revisaoId: 'r' })).status, 404);
  assert.equal((await pedir('GET', `${b}/aprendizados${q({ tipo: 'producao', canal: 'canal-b', producao: 'ep002' })}`)).corpo.aprendizados.length, 0);

  // MORPH.md: índice gerado (sem o texto dos aprendizados); a escrita fica desligada até a migração.
  const idx = (await pedir('GET', `${b}/indice`)).corpo;
  assert.equal(idx.somenteLeitura, true);
  assert.ok(idx.conteudo.includes('canal `canal-a`') && idx.conteudo.includes('global tars'));
  assert.ok(!idx.conteudo.includes('Cortar a introdução'), 'o índice aponta, não repete');
  assert.equal((await pedir('POST', `${b}/indice`, { confirmado: true })).corpo.codigo, 'ESCRITA_DESLIGADA');
  assert.equal(await existe(join(brain, 'MORPH.md')), false);
  process.env.MORPH_INDICE_ESCRITA = '1';
  assert.equal((await pedir('POST', `${b}/indice`, {})).corpo.codigo, 'SEM_CONFIRMACAO');
  assert.equal((await pedir('POST', `${b}/indice`, { confirmado: true })).status, 201);
  assert.ok((await readFile(join(brain, 'MORPH.md'), 'utf8')).startsWith('# MORPH'));
  delete process.env.MORPH_INDICE_ESCRITA;

  // Concorrência: duas decisões simultâneas do mesmo pedido promovem uma vez só; pedidos simultâneos viram um.
  const conc = await nova({ escopo: { tipo: 'canal', canal: 'canal-a' }, texto: 'Regra concorrente.' });
  const pedidos = await Promise.all([1, 2, 3, 4].map(() => pedir('POST', `${b}/promocoes`, { aprendizadoId: conc.corpo.id, destino: { tipo: 'global_morph' }, solicitadoPor: 'ana' })));
  assert.equal(new Set(pedidos.map(x => x.corpo.id)).size, 1, 'pedidos simultâneos do mesmo aprendizado e destino geram um só');
  const idc = pedidos[0]!.corpo.id;
  const decisoes = await Promise.all([1, 2, 3].map(() => pedir('POST', `${b}/promocoes/${idc}/decisao`, { decisao: 'aprovada', confirmado: true, versao: 1 }, host, 'aprovador-x')));
  assert.deepEqual(decisoes.map(x => x.status).sort(), [200, 409, 409]);
  assert.ok(decisoes.filter(x => x.status === 409).every(x => x.corpo.codigo === 'JA_DECIDIDA'));
  const copias = (await pedir('GET', `${b}/aprendizados${q({ tipo: 'global_morph' })}`)).corpo.aprendizados.filter((a: any) => a.promovidoDe?.id === conc.corpo.id);
  assert.equal(copias.length, 1, 'uma única cópia no global MORPH');
  const outra = await pedir('POST', `${b}/promocoes`, { aprendizadoId: conc.corpo.id, destino: { tipo: 'global_morph' }, solicitadoPor: 'ana' });
  assert.deepEqual([outra.corpo.id, outra.corpo.estado], [idc, 'aprovada'], 'pedir de novo depois de aprovada devolve a aprovada, sem duplicar');
});
