import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import type { ExecucaoFalsa } from '../src/morph/execucao-fake.js';

type Resp = { status: number; corpo: any };
const PORTA = '4439';

async function instantaneoArvore(raiz: string): Promise<Record<string, { bytes: number; sha256: string }>> {
  const mapa: Record<string, { bytes: number; sha256: string }> = {};
  async function andar(dir: string): Promise<void> {
    const entradas = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entradas.sort((a, b) => a.name.localeCompare(b.name))) {
      const cheio = join(dir, e.name);
      if (e.isDirectory()) await andar(cheio);
      else if (e.isFile()) {
        const buf = await readFile(cheio);
        mapa[relative(raiz, cheio).replaceAll('\\', '/')] = {
          bytes: buf.length,
          sha256: createHash('sha256').update(buf).digest('hex'),
        };
      }
    }
  }
  await andar(raiz);
  return mapa;
}

test('Studio Lab (OCE-65): versões imutáveis, reprodução por hash, feedback na memória de estilo, promoção só com identidade autenticada e zero alteração em canais', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'painel-lab-brain-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-lab-dados-'));
  process.env.BRAIN_ROOT = brain;
  process.env.PAINEL_DADOS = dados;
  process.env.PAINEL_PORTA = PORTA;
  process.env.PAINEL_PUBLIC_URL = 'https://painel-teste.example.ts.net';
  process.env.PAINEL_REVIEW_TEST = '0';
  process.env.MORPH_MOTOR = 'fake';
  process.env.MORPH_EXECUCAO = 'fake';
  process.env.MORPH_CONEXOES = 'fake';
  process.env.MORPH_APROVADORES = 'aprovador-a, aprovador-b';

  const { server, portaExecucao, biblioteca } = await import('../src/main.js');
  const fake = portaExecucao as ExecucaoFalsa;
  await new Promise<void>(resolve => server.listen(0, 'localhost', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });

  const endereco = server.address();
  assert.ok(endereco && typeof endereco !== 'string');
  const host = `localhost:${PORTA}`;
  const publico = 'painel-teste.example.ts.net';

  // `como`: identidade autenticada pelo Tailscale Serve (aceita só na origem pública); `!login` forja o cabeçalho em origem local.
  const pedir = (metodo: 'GET' | 'POST' | 'PUT', path: string, corpo?: unknown, como?: string, hostCustom?: string) => new Promise<Resp>((resolve, reject) => {
    const publicoAtivo = Boolean(como && !como.startsWith('!'));
    const hostHeader = hostCustom ?? (publicoAtivo ? publico : host);
    const dado = corpo === undefined ? undefined : JSON.stringify(corpo);
    const headers: Record<string, string | number> = { host: hostHeader };
    if (como) headers['tailscale-user-login'] = como.replace(/^!/, '');
    if (metodo !== 'GET') {
      Object.assign(headers, {
        'x-painel': '1',
        origin: publicoAtivo ? `https://${publico}` : `http://${hostHeader}`,
        'content-type': 'application/json',
        ...(dado !== undefined ? { 'content-length': Buffer.byteLength(dado) } : {}),
      });
    }
    const req = request({ host: 'localhost', port: endereco.port, path, method: metodo, headers }, res => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', p => { texto += p; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, corpo: texto ? JSON.parse(texto) : null }));
    });
    req.on('error', reject);
    if (dado !== undefined) req.write(dado);
    req.end();
  });

  // 1. Monta um canal real com DNA, episódio, produção iniciada, revisão e memória para provar que nada dele muda.
  const criadoCanal = await pedir('POST', '/api/morph/canais', { nome: 'Canal Testemunha' });
  assert.equal(criadoCanal.status, 201, JSON.stringify(criadoCanal.corpo));
  const canalId: string = criadoCanal.corpo.id;
  const pastaCanal = (await readdir(join(brain, '02-projetos', 'CANAIS')))[0]!;
  const dirEpisodio = join(brain, '02-projetos', 'CANAIS', pastaCanal, 'episodios', 'ep-001');
  await mkdir(dirEpisodio, { recursive: true });
  await writeFile(join(dirEpisodio, 'episodio.json'), JSON.stringify({
    schema_version: 1, channel_id: canalId, episode_id: 'ep-001', title: 'Episódio Testemunha',
  }));
  assert.equal((await pedir('POST', `/api/morph/canais/${canalId}/dna/versoes`, {
    baseVersao: 0, mudancas: { tom: { texto: 'Objetivo e calmo' } }, autor: 'operador-canal', confirmado: true,
  })).status, 201);
  assert.equal((await pedir('POST', `/api/morph/producao/canais/${canalId}/videos/ep-001/iniciar`, {})).status, 201);
  assert.equal((await pedir('POST', `/api/morph/revisoes/${canalId}/ep-001/revisoes`, {
    origem: 'IA', autor: 'agente-esteira', dnaVersao: 'v1', modelos: [{ etapa: 'motion', modelo: 'sonnet', esforco: 'medium' }],
    timeline: { cenas: [{ id: 'c1', titulo: 'Cena 1' }], clipes: [], audio: [], composicao: { fps: 30 } },
  })).status, 201);
  assert.equal((await pedir('POST', '/api/morph/memoria/aprendizados', {
    autor: 'operador-canal', tipo: 'explicito', escopo: { tipo: 'estilo', canal: canalId, estilo: 'code2mp4.brutalist' },
    texto: 'Regra exclusiva do canal testemunha.', evidencia: { fonte: 'review-center', referencia: 'rev-0001' },
  })).status, 201);

  const pastaCanais = join(brain, '02-projetos', 'CANAIS');
  const estadoCanal = async () => ({
    arquivos: await instantaneoArvore(pastaCanais),
    canais: (await pedir('GET', '/api/morph/canais')).corpo,
    dna: (await pedir('GET', `/api/morph/canais/${canalId}/dna`)).corpo,
    producao: (await pedir('GET', `/api/morph/producao/canais/${canalId}/videos/ep-001`)).corpo,
    historicoProducao: (await pedir('GET', `/api/morph/producao/canais/${canalId}/videos/ep-001/historico`)).corpo,
    revisoes: (await pedir('GET', `/api/morph/revisoes/${canalId}/ep-001/revisoes`)).corpo,
    memoriaContexto: (await pedir('GET', `/api/morph/memoria/contexto?canal=${canalId}&estilo=code2mp4.brutalist&producao=ep-001`)).corpo,
    reviewCenter: (await pedir('GET', '/api/revisoes')).corpo,
  });
  const antesDoLab = await estadoCanal();
  const contagemBibliotecaAntes = (await pedir('GET', '/api/morph/biblioteca/contagem')).corpo;
  const pedidosAntes = fake.pedidos.length;

  const L = '/api/morph/lab';

  // 2. Fronteira e guardas: Host inválido, método proibido, ausência de autor, chaves de canal, Fable, OmniVoice e trava paga.
  assert.equal((await pedir('GET', `${L}/experimentos`, undefined, undefined, `example.test:${PORTA}`)).status, 403);
  assert.equal((await pedir('PUT', `${L}/experimentos`, {})).status, 405);
  assert.equal((await pedir('POST', `${L}/experimentos`, { titulo: 'Sem autor', categoria: 'motion' })).corpo.codigo, 'AUTOR_INVALIDO');
  assert.equal((await pedir('POST', `${L}/experimentos`, { titulo: 'Divergente', categoria: 'motion', autor: 'outro' }, 'aprovador-a')).corpo.codigo, 'IDENTIDADE_DIVERGENTE');
  assert.equal((await pedir('POST', `${L}/experimentos`, {
    autor: 'operador-lab', titulo: 'Com canal', categoria: 'motion', canal: canalId,
  })).corpo.codigo, 'CANAL_PROIBIDO');
  assert.equal((await pedir('POST', `${L}/experimentos`, {
    autor: 'operador-lab', titulo: 'Teste OmniVoice local', categoria: 'voz',
  })).corpo.codigo, 'ESCOPO_EXCLUIDO');

  // 3. Criar experimento sem canal e duas versões imutáveis com hash determinístico.
  const exp1 = await pedir('POST', `${L}/experimentos`, {
    titulo: 'Transição tipográfica brutalista', categoria: 'estilo', estilo: 'code2mp4.brutalist', nota: 'Exploração de ritmo seco.',
  }, 'aprovador-a');
  assert.equal(exp1.status, 201, JSON.stringify(exp1.corpo));
  assert.deepEqual([exp1.corpo.id, exp1.corpo.criadoPor, exp1.corpo.estilo], ['lab-0001', 'aprovador-a', 'code2mp4.brutalist']);

  // Chaves de canal aninhadas em parâmetros, modelo Fable e item travado na biblioteca são recusados na criação de versão.
  assert.equal((await pedir('POST', `${L}/experimentos/lab-0001/versoes`, {
    autor: 'operador-lab', instrucao: 'Tentar vincular', parametros: { aninhado: { video_id: 'ep-001' } },
  })).corpo.codigo, 'CANAL_PROIBIDO');
  assert.equal((await pedir('POST', `${L}/experimentos/lab-0001/versoes`, {
    autor: 'operador-lab', instrucao: 'Rodar com Fable', parametros: { modelo: 'fable' },
  })).corpo.codigo, 'MODELO_PROIBIDO');
  assert.equal((await pedir('POST', `${L}/experimentos/lab-0001/versoes`, {
    autor: 'operador-lab', instrucao: 'Item ausente', entradas: ['estilo:inexistente'],
  })).corpo.codigo, 'ENTRADA_INEXISTENTE');

  // Simula um item indisponível (travado/versão paga) no catálogo em memória para provar que o Lab não contorna a trava.
  (biblioteca as unknown as { entradas: Map<string, unknown> }).entradas.set('estilo:travado-pago', {
    ...biblioteca.obter('estilo:code2mp4.brutalist'),
    id: 'estilo:travado-pago', aliases: [], disponibilidade: 'indisponivel', motivoIndisponibilidade: 'Exclusivo da versão paga',
    estado: 'importado', evidencia: 'nenhuma',
  });
  assert.equal((await pedir('POST', `${L}/experimentos/lab-0001/versoes`, {
    autor: 'operador-lab', instrucao: 'Tentar usar item pago', entradas: ['estilo:travado-pago'],
  })).corpo.codigo, 'ENTRADA_INDISPONIVEL');
  biblioteca.carregar();

  const v1 = await pedir('POST', `${L}/experimentos/lab-0001/versoes`, {
    autor: 'operador-lab',
    entradas: ['estilo:code2mp4.brutalist'],
    parametros: { fps: 30, duracaoSeg: 4, contraste: 'alto', engine: 'gsap' },
    instrucao: 'Gerar cartão de abertura com corte seco em 4 segundos.',
  });
  assert.equal(v1.status, 201, JSON.stringify(v1.corpo));
  assert.equal(v1.corpo.n, 1);
  assert.equal(v1.corpo.deN, null);
  assert.match(v1.corpo.hash, /^[a-f0-9]{64}$/);
  assert.equal(v1.corpo.entradas[0].id, 'estilo:code2mp4.brutalist');

  const v2 = await pedir('POST', `${L}/experimentos/lab-0001/versoes`, {
    autor: 'operador-lab',
    entradas: ['estilo:code2mp4.brutalist'],
    parametros: { fps: 60, duracaoSeg: 3, contraste: 'medio', engine: 'gsap' },
    instrucao: 'Variação mais curta a 60 quadros.',
  });
  assert.equal(v2.status, 201);
  assert.deepEqual([v2.corpo.n, v2.corpo.deN], [2, 1]);
  assert.notEqual(v2.corpo.hash, v1.corpo.hash);

  // 4. Reprodução pela versão (com executor falso, sem chamada paga) e armazenamento/comparação de saídas por hash.
  assert.equal((await pedir('POST', `${L}/experimentos/lab-0001/versoes/1/reproduzir`, { autor: 'operador-lab' })).corpo.codigo, 'HASH_OBRIGATORIO');
  assert.equal((await pedir('POST', `${L}/experimentos/lab-0001/versoes/1/reproduzir`, {
    autor: 'operador-lab', hash: '0'.repeat(64),
  })).corpo.codigo, 'HASH_DIVERGENTE');

  const exec1 = await pedir('POST', `${L}/experimentos/lab-0001/versoes/1/reproduzir`, {
    autor: 'operador-lab', hash: v1.corpo.hash,
  });
  assert.equal(exec1.status, 201, JSON.stringify(exec1.corpo));
  assert.equal(exec1.corpo.original, true);
  assert.equal(exec1.corpo.versaoHash, v1.corpo.hash);
  assert.equal(fake.pedidos.length, pedidosAntes + 1);
  assert.equal(fake.pedidos.at(-1)?.etapa, 'lab_estilo');
  assert.ok(fake.pedidos.at(-1)?.handoff.limites.includes('sem chamada paga'));

  // Antes de registrar saída, não se pode promover (`SEM_RESULTADO`).
  assert.equal((await pedir('POST', `${L}/experimentos/lab-0001/versoes/1/promover`, {
    confirmado: true, hash: v1.corpo.hash,
  }, 'aprovador-a')).corpo.codigo, 'SEM_RESULTADO');

  const htmlOriginal = '<section class="brutalist"><h1>Abertura</h1></section>';
  const binOriginal = Buffer.from([0, 15, 240, 255]).toString('base64');
  const s1a = await pedir('POST', `${L}/experimentos/lab-0001/execucoes/${exec1.corpo.id}/saidas`, {
    autor: 'executor-falso', nome: 'cena-abertura.html', texto: htmlOriginal,
  });
  assert.equal(s1a.status, 201, JSON.stringify(s1a.corpo));
  const s1b = await pedir('POST', `${L}/experimentos/lab-0001/execucoes/${exec1.corpo.id}/saidas`, {
    autor: 'executor-falso', nome: 'curva.bin', base64: binOriginal,
  });
  assert.equal(s1b.status, 201);
  assert.equal(s1b.corpo.saidas.length, 2);
  assert.equal((await pedir('POST', `${L}/experimentos/lab-0001/execucoes/${exec1.corpo.id}/saidas`, {
    autor: 'executor-falso', nome: 'cena-abertura.html', texto: 'outra',
  })).corpo.codigo, 'SAIDA_JA_REGISTRADA');

  const shaHtml = s1b.corpo.saidas.find((s: { nome: string }) => s.nome === 'cena-abertura.html').sha256;
  const lidaPorHash = await pedir('GET', `${L}/saidas/${shaHtml}`);
  assert.equal(lidaPorHash.status, 200);
  assert.deepEqual([lidaPorHash.corpo.sha256, lidaPorHash.corpo.texto], [shaHtml, htmlOriginal]);

  // Segunda execução (reprodução da mesma versão v1): dispara nova execução no executor falso e compara hashes com a original.
  const exec2 = await pedir('POST', `${L}/experimentos/lab-0001/versoes/1/reproduzir`, {
    autor: 'operador-lab', hash: v1.corpo.hash,
  });
  assert.equal(exec2.status, 201);
  assert.equal(exec2.corpo.original, false);
  assert.notEqual(exec2.corpo.execucaoId, exec1.corpo.execucaoId, 'cada reprodução gera uma execução distinta na Execution port');
  assert.equal(fake.pedidos.length, pedidosAntes + 2);
  assert.equal(exec2.corpo.comparacao, 'pendente');

  await pedir('POST', `${L}/experimentos/lab-0001/execucoes/${exec2.corpo.id}/saidas`, {
    autor: 'executor-falso', nome: 'cena-abertura.html', texto: htmlOriginal,
  });
  const s2Fim = await pedir('POST', `${L}/experimentos/lab-0001/execucoes/${exec2.corpo.id}/saidas`, {
    autor: 'executor-falso', nome: 'curva.bin', base64: binOriginal,
  });
  assert.equal(s2Fim.corpo.comparacao, 'igual');
  assert.deepEqual(s2Fim.corpo.diferencas, []);

  // Terceira execução com saída divergente acusa exatamente a diferença por hash.
  const exec3 = await pedir('POST', `${L}/experimentos/lab-0001/versoes/1/reproduzir`, {
    autor: 'operador-lab', hash: v1.corpo.hash,
  });
  const s3Fim = await pedir('POST', `${L}/experimentos/lab-0001/execucoes/${exec3.corpo.id}/saidas`, {
    autor: 'executor-falso', nome: 'cena-abertura.html', texto: '<section class="brutalist"><h1>Mudou</h1></section>',
  });
  assert.equal(s3Fim.corpo.comparacao, 'diferente');
  assert.equal(s3Fim.corpo.diferencas.length, 2, 'cena-abertura.html mudou e curva.bin faltou');
  assert.equal((await pedir('GET', `${L}/experimentos/lab-0001/execucoes?versao=1`)).corpo.execucoes.length, 3);

  // Adulteração de v2 em disco bloqueia leitura, reprodução e promoção por hash.
  const arqV2 = join(brain, '04-memoria', 'morph', 'lab', 'experimentos', 'lab-0001', 'versoes', 'v2.json');
  const v2Disco = JSON.parse(await readFile(arqV2, 'utf8'));
  v2Disco.instrucao = 'Instrução adulterada direto no disco';
  await writeFile(arqV2, JSON.stringify(v2Disco, null, 2));
  assert.equal((await pedir('GET', `${L}/experimentos/lab-0001/versoes/2`)).corpo.codigo, 'VERSAO_ADULTERADA');
  assert.equal((await pedir('POST', `${L}/experimentos/lab-0001/versoes/2/reproduzir`, {
    autor: 'operador-lab', hash: v2.corpo.hash,
  })).corpo.codigo, 'VERSAO_ADULTERADA');

  // 5. Feedback entra na Creative Memory no escopo do estilo (sem canal) e não contamina o contexto de nenhum canal.
  const fb = await pedir('POST', `${L}/experimentos/lab-0001/versoes/1/feedback`, {
    hash: v1.corpo.hash, texto: 'Corte seco em 4s mantém legibilidade alta em títulos curtos.',
  }, 'aprovador-a');
  assert.equal(fb.status, 201, JSON.stringify(fb.corpo));
  assert.ok(fb.corpo.aprendizadoId.startsWith('ln-'));
  assert.equal((await pedir('GET', `${L}/experimentos/lab-0001/feedback`)).corpo.feedback.length, 1);

  const memLab = await pedir('GET', `${L}/memoria?estilo=code2mp4.brutalist`);
  assert.equal(memLab.status, 200);
  assert.deepEqual(memLab.corpo.escopo, { tipo: 'estilo', estilo: 'code2mp4.brutalist' });
  assert.equal(memLab.corpo.aprendizados.length, 1);
  assert.equal(memLab.corpo.aprendizados[0].id, fb.corpo.aprendizadoId);
  assert.equal(memLab.corpo.aprendizados[0].evidencia.fonte, 'studio-lab');

  const memViaRotaMemoria = await pedir('GET', '/api/morph/memoria/aprendizados?tipo=estilo&estilo=code2mp4.brutalist');
  assert.equal(memViaRotaMemoria.status, 200);
  assert.equal(memViaRotaMemoria.corpo.aprendizados[0].id, fb.corpo.aprendizadoId);

  // 6. Promoção à Creative Library oficial: fechada sem identidade autenticada; aberta só para aprovador autenticado.
  const promover = (corpo: Record<string, unknown>, como?: string) =>
    pedir('POST', `${L}/experimentos/lab-0001/versoes/1/promover`, corpo, como);

  assert.equal((await promover({ confirmado: true, hash: v1.corpo.hash })).corpo.codigo, 'IDENTIDADE_NAO_AUTENTICADA');
  assert.equal((await promover({ aprovadoPor: 'aprovador-a', autor: 'aprovador-a', confirmado: true, hash: v1.corpo.hash })).status, 403, 'nome no corpo não autentica');
  assert.equal((await promover({ confirmado: true, hash: v1.corpo.hash }, '!aprovador-a')).corpo.codigo, 'IDENTIDADE_NAO_AUTENTICADA', 'cabeçalho em loopback é ignorado');
  assert.equal((await promover({ confirmado: true, hash: v1.corpo.hash }, 'operador-lab')).corpo.codigo, 'APROVADOR_NAO_AUTORIZADO');
  assert.equal((await promover({ aprovadoPor: 'aprovador-b', confirmado: true, hash: v1.corpo.hash }, 'aprovador-a')).corpo.codigo, 'IDENTIDADE_DIVERGENTE');
  assert.equal((await promover({ hash: v1.corpo.hash }, 'aprovador-a')).corpo.codigo, 'SEM_CONFIRMACAO');
  assert.equal((await promover({ confirmado: true, hash: 'f'.repeat(64) }, 'aprovador-a')).corpo.codigo, 'HASH_DIVERGENTE');

  delete process.env.MORPH_APROVADORES;
  assert.equal((await promover({ confirmado: true, hash: v1.corpo.hash }, 'aprovador-a')).corpo.codigo, 'SEM_APROVADOR_CONFIGURADO');
  process.env.MORPH_APROVADORES = 'aprovador-a, aprovador-b';

  assert.equal((await pedir('GET', '/api/morph/biblioteca/contagem')).corpo.total, contagemBibliotecaAntes.total, 'nenhuma tentativa recusada alterou o catálogo');

  // Aprovação válida (inclusive sob chamadas simultâneas: só uma promove, as demais recebem 409 JA_PROMOVIDA).
  const tentativas = await Promise.all([
    promover({ confirmado: true, hash: v1.corpo.hash, nota: 'Aprovado para reuso no catálogo.' }, 'aprovador-a'),
    promover({ confirmado: true, hash: v1.corpo.hash, nota: 'Corrida.' }, 'aprovador-b'),
  ]);
  assert.deepEqual(tentativas.map(r => r.status).sort(), [201, 409]);
  const aprovada = tentativas.find(r => r.status === 201)!;
  const recusada = tentativas.find(r => r.status === 409)!;
  assert.equal(recusada.corpo.codigo, 'JA_PROMOVIDA');
  assert.deepEqual(
    [aprovada.corpo.itemBiblioteca, aprovada.corpo.promovidoPor, aprovada.corpo.versaoHash],
    ['estilo:lab-0001-v1', aprovada.corpo.promovidoPor, v1.corpo.hash],
  );

  const itemCat = await pedir('GET', `/api/morph/biblioteca/${encodeURIComponent('estilo:lab-0001-v1')}`);
  assert.equal(itemCat.status, 200, JSON.stringify(itemCat.corpo));
  assert.deepEqual(
    [itemCat.corpo.proveniencia.fonte, itemCat.corpo.estado, itemCat.corpo.evidencia, itemCat.corpo.licenca.categoria, itemCat.corpo.engine],
    ['studio-lab', 'importado', 'nenhuma', 'propria', 'gsap'],
  );
  assert.equal(itemCat.corpo.amostras.length, 2);
  const contagemDepois = (await pedir('GET', '/api/morph/biblioteca/contagem')).corpo;
  assert.equal(contagemDepois.total, contagemBibliotecaAntes.total + 1);
  assert.equal(contagemDepois.porEstado.importado, contagemBibliotecaAntes.porEstado.importado + 1);

  const resumoExp = await pedir('GET', `${L}/experimentos/lab-0001`);
  assert.equal(resumoExp.corpo.versoes.length, 2);
  assert.equal(resumoExp.corpo.promocoes.length, 1);

  // 7. Prova final: nenhum arquivo nem registro de canal, DNA, produção, revisão, memória de canal ou Review Center mudou.
  const depoisDoLab = await estadoCanal();
  assert.deepEqual(depoisDoLab, antesDoLab);
});
