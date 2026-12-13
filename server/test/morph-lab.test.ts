import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Arquivos } from '../src/morph/arquivos.js';
import { BibliotecaCriativa } from '../src/morph/biblioteca/biblioteca.js';
import { BrainArquivos, type PortaBrain } from '../src/morph/brain-port.js';
import { Execucao } from '../src/morph/execucao.js';
import { ExecucaoFalsa } from '../src/morph/execucao-fake.js';
import { StudioLab } from '../src/morph/lab.js';
import { tratarLab } from '../src/morph/lab-rotas.js';
import { Memoria } from '../src/morph/memoria.js';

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

  const { server, portaExecucao, biblioteca, lab } = await import('../src/main.js');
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

  // 7. Recuperação no servidor principal com canal testemunha: interrupção após gravar vN.json e antes do índice SQLite.
  const exp2 = await pedir('POST', `${L}/experimentos`, {
    titulo: 'Recuperação de versão órfã sem tocar em canal', categoria: 'motion', estilo: 'code2mp4.brutalist',
  }, 'aprovador-a');
  assert.equal(exp2.status, 201);
  assert.equal(exp2.corpo.id, 'lab-0002');
  const v2Base = await pedir('POST', `${L}/experimentos/lab-0002/versoes`, {
    autor: 'operador-lab', entradas: ['estilo:code2mp4.brutalist'], parametros: { fps: 30 }, instrucao: 'Base inicial v1.',
  });
  assert.equal(v2Base.status, 201);

  const brainOriginal = (lab as unknown as { brain: PortaBrain }).brain;
  let falharAposEscrita = true;
  (lab as unknown as { brain: PortaBrain }).brain = {
    lerJson: rel => brainOriginal.lerJson(rel),
    listarPastas: rel => brainOriginal.listarPastas(rel),
    escreverJson: async (rel, valor, opcoes) => {
      await brainOriginal.escreverJson(rel, valor, opcoes);
      if (falharAposEscrita && rel.endsWith('/versoes/v2.json')) {
        falharAposEscrita = false;
        throw new Error('interrupção simulada após gravar v2.json e antes do índice');
      }
    },
  };
  try {
    const corpoRetry = {
      autor: 'operador-lab', entradas: ['estilo:code2mp4.brutalist'],
      parametros: { fps: 60, engine: 'gsap' }, instrucao: 'Versão 2 interrompida após escrita no TARS-BRAIN.',
    };
    const interrompida = await pedir('POST', `${L}/experimentos/lab-0002/versoes`, corpoRetry);
    assert.equal(interrompida.status, 500);
    const arqOrfao = join(brain, '04-memoria', 'morph', 'lab', 'experimentos', 'lab-0002', 'versoes', 'v2.json');
    const bytesOrfao = await readFile(arqOrfao, 'utf8');
    const jsonOrfao = JSON.parse(bytesOrfao);
    assert.equal(jsonOrfao.n, 2);

    const recuperadaRetry = await pedir('POST', `${L}/experimentos/lab-0002/versoes`, corpoRetry);
    assert.equal(recuperadaRetry.status, 201, JSON.stringify(recuperadaRetry.corpo));
    assert.deepEqual([recuperadaRetry.corpo.n, recuperadaRetry.corpo.deN, recuperadaRetry.corpo.hash], [2, 1, jsonOrfao.hash]);
    assert.equal(await readFile(arqOrfao, 'utf8'), bytesOrfao, 'v2.json não foi sobrescrito nem duplicado');

    const v3Seguinte = await pedir('POST', `${L}/experimentos/lab-0002/versoes`, {
      autor: 'operador-lab', entradas: ['estilo:code2mp4.brutalist'], parametros: { fps: 60, duracaoSeg: 5 }, instrucao: 'Versão 3 após recuperação.',
    });
    assert.equal(v3Seguinte.status, 201);
    assert.deepEqual([v3Seguinte.corpo.n, v3Seguinte.corpo.deN], [3, 2]);
    assert.deepEqual((await pedir('GET', `${L}/experimentos/lab-0002`)).corpo.versoes.map((v: { n: number }) => v.n), [1, 2, 3]);
  } finally {
    (lab as unknown as { brain: PortaBrain }).brain = brainOriginal;
  }

  // 8. Prova final: nenhum arquivo nem registro de canal, DNA, produção, revisão, memória de canal ou Review Center mudou.
  const depoisDoLab = await estadoCanal();
  assert.deepEqual(depoisDoLab, antesDoLab);
});

test('Studio Lab (OCE-65): reconciliação determinística após interrupção entre vN.json e morph_lab_versoes (reinício, retry sem duplicata, próxima versão distinta sem perda, órfão inválido preservado e concorrência)', async t => {
  const brain = await mkdtemp(join(tmpdir(), 'painel-lab-rec-brain-'));
  const dados = await mkdtemp(join(tmpdir(), 'painel-lab-rec-dados-'));
  const arqBanco = join(dados, 'lab-rec.sqlite');
  const raizMotor = resolve(fileURLToPath(import.meta.url), '../../..', '..', 'engine', 'motor-morph');

  let interromperSe: ((rel: string) => boolean) | null = null;
  const montarSessao = async () => {
    const db = new DatabaseSync(arqBanco);
    const brainReal = new BrainArquivos(() => brain);
    const brainInterceptado: PortaBrain = {
      lerJson: rel => brainReal.lerJson(rel),
      listarPastas: rel => brainReal.listarPastas(rel),
      escreverJson: async (rel, valor, opcoes) => {
        await brainReal.escreverJson(rel, valor, opcoes);
        if (interromperSe?.(rel)) {
          interromperSe = null;
          throw new Error(`queda determinística após gravar ${rel} e antes de morph_lab_versoes`);
        }
      },
    };
    const arquivos = new Arquivos(() => brain);
    const fake = new ExecucaoFalsa();
    const execucao = new Execucao(db, fake);
    const biblioteca = new BibliotecaCriativa(db, { raizMotor });
    const memoria = new Memoria(brainReal, arquivos, db, { aprovadores: () => ['aprovador-a'] });
    const studio = new StudioLab(db, brainInterceptado, execucao, biblioteca, memoria, {
      aprovadores: () => ['aprovador-a'],
      raiz: () => brain,
    });
    const srv = createServer(async (req, res) => {
      const json = (status: number, d: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(d));
      };
      const url = new URL(req.url ?? '/', 'http://localhost');
      try {
        const login = typeof req.headers['x-identidade-teste'] === 'string' ? req.headers['x-identidade-teste'] : null;
        if (await tratarLab(studio, req, url.pathname, url.searchParams, json, () => login)) return;
        json(404, { erro: 'Rota inexistente.' });
      } catch {
        json(500, { erro: 'Falha interna.' });
      }
    });
    await new Promise<void>(r => srv.listen(0, 'localhost', r));
    const end = srv.address();
    assert.ok(end && typeof end !== 'string');
    const pedir = (metodo: 'GET' | 'POST', path: string, corpo?: unknown, identidade?: string) => new Promise<Resp>((res, rej) => {
      const dado = corpo === undefined ? undefined : JSON.stringify(corpo);
      const headers: Record<string, string | number> = {};
      if (identidade) headers['x-identidade-teste'] = identidade;
      if (dado !== undefined) Object.assign(headers, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(dado) });
      const req = request({ host: 'localhost', port: end.port, path, method: metodo, headers }, r => {
        let txt = '';
        r.setEncoding('utf8');
        r.on('data', p => { txt += p; });
        r.on('end', () => res({ status: r.statusCode ?? 0, corpo: txt ? JSON.parse(txt) : null }));
      });
      req.on('error', rej);
      if (dado !== undefined) req.write(dado);
      req.end();
    });
    const fechar = async () => {
      await new Promise<void>(r => srv.close(() => r()));
      db.close();
    };
    return { db, pedir, fechar };
  };

  let sessao = await montarSessao();
  t.after(async () => {
    await sessao.fechar().catch(() => undefined);
    for (const p of [brain, dados]) await rm(p, { recursive: true, force: true }).catch(() => undefined);
  });

  const L = '/api/morph/lab';
  const exp = await sessao.pedir('POST', `${L}/experimentos`, {
    autor: 'operador-lab', titulo: 'Experimento de recuperação determinística', categoria: 'estilo', estilo: 'code2mp4.brutalist',
  });
  assert.equal(exp.status, 201);
  assert.equal(exp.corpo.id, 'lab-0001');
  const pastaVersoes = join(brain, '04-memoria', 'morph', 'lab', 'experimentos', 'lab-0001', 'versoes');

  // 1. Queda na primeira versão (v1, MAX(n) inicial nulo) + reinício completo do banco/servidor + retry idempotente.
  const p1 = {
    autor: 'operador-lab', entradas: ['estilo:code2mp4.brutalist'],
    parametros: { fps: 30, engine: 'gsap' }, instrucao: 'Primeira versão interrompida antes do índice.',
  };
  interromperSe = rel => rel.endsWith('/versoes/v1.json');
  assert.equal((await sessao.pedir('POST', `${L}/experimentos/lab-0001/versoes`, p1)).status, 500);
  assert.equal(
    (sessao.db.prepare('SELECT COUNT(*) AS c FROM morph_lab_versoes WHERE experimento = ?').get('lab-0001') as { c: number }).c,
    0,
    'morph_lab_versoes permaneceu sem v1 após a queda',
  );
  const bytesV1Antes = await readFile(join(pastaVersoes, 'v1.json'), 'utf8');
  const v1Disco = JSON.parse(bytesV1Antes);

  // Simula reinício do processo abrindo nova conexão SQLite e nova instância de StudioLab sobre o mesmo brain/banco.
  await sessao.fechar();
  sessao = await montarSessao();

  const retryV1 = await sessao.pedir('POST', `${L}/experimentos/lab-0001/versoes`, p1);
  assert.equal(retryV1.status, 201, JSON.stringify(retryV1.corpo));
  assert.deepEqual([retryV1.corpo.n, retryV1.corpo.deN, retryV1.corpo.hash, retryV1.corpo.criadoEm], [1, null, v1Disco.hash, v1Disco.criadoEm]);
  assert.equal(await readFile(join(pastaVersoes, 'v1.json'), 'utf8'), bytesV1Antes, 'v1.json intacto, sem sobrescrita');

  // Semântica anterior preservada para versões já indexadas: repetir o mesmo corpo sem queda cria nova versão (v2, deN=1).
  const v2RepetidaIntencional = await sessao.pedir('POST', `${L}/experimentos/lab-0001/versoes`, p1);
  assert.equal(v2RepetidaIntencional.status, 201);
  assert.deepEqual([v2RepetidaIntencional.corpo.n, v2RepetidaIntencional.corpo.deN], [2, 1]);

  // 2. Queda em v3 seguida de leitura GET antes do retry: GET reconcilia v3, retry ainda reconhece v3 sem duplicar, e replay/promoção funcionam.
  const p3 = {
    autor: 'operador-lab', entradas: ['estilo:code2mp4.brutalist'],
    parametros: { fps: 60, contraste: 'alto', engine: 'gsap' }, instrucao: 'Versão 3 reconciliada na leitura antes do retry.',
  };
  interromperSe = rel => rel.endsWith('/versoes/v3.json');
  assert.equal((await sessao.pedir('POST', `${L}/experimentos/lab-0001/versoes`, p3)).status, 500);
  const v3Disco = JSON.parse(await readFile(join(pastaVersoes, 'v3.json'), 'utf8'));

  const resumoAposQueda = await sessao.pedir('GET', `${L}/experimentos/lab-0001`);
  assert.equal(resumoAposQueda.status, 200);
  assert.deepEqual(resumoAposQueda.corpo.versoes.map((v: { n: number }) => v.n), [1, 2, 3]);
  const v3Lida = await sessao.pedir('GET', `${L}/experimentos/lab-0001/versoes/3`);
  assert.equal(v3Lida.status, 200);
  assert.equal(v3Lida.corpo.hash, v3Disco.hash);

  const retryV3 = await sessao.pedir('POST', `${L}/experimentos/lab-0001/versoes`, p3);
  assert.equal(retryV3.status, 201);
  assert.deepEqual([retryV3.corpo.n, retryV3.corpo.hash], [3, v3Disco.hash], 'retry após GET não gera duplicata v4');

  const execOrig = await sessao.pedir('POST', `${L}/experimentos/lab-0001/versoes/3/reproduzir`, { autor: 'operador-lab', hash: v3Disco.hash });
  assert.equal(execOrig.status, 201);
  assert.equal(execOrig.corpo.original, true);
  assert.equal((await sessao.pedir('POST', `${L}/experimentos/lab-0001/execucoes/${execOrig.corpo.id}/saidas`, {
    autor: 'executor-falso', nome: 'amostra.html', texto: '<div>v3 recuperada</div>',
  })).status, 201);
  const execReplay = await sessao.pedir('POST', `${L}/experimentos/lab-0001/versoes/3/reproduzir`, { autor: 'operador-lab', hash: v3Disco.hash });
  assert.equal(execReplay.status, 201);
  const replaySaida = await sessao.pedir('POST', `${L}/experimentos/lab-0001/execucoes/${execReplay.corpo.id}/saidas`, {
    autor: 'executor-falso', nome: 'amostra.html', texto: '<div>v3 recuperada</div>',
  });
  assert.equal(replaySaida.corpo.comparacao, 'igual');
  assert.equal((await sessao.pedir('POST', `${L}/experimentos/lab-0001/versoes/3/feedback`, {
    autor: 'operador-lab', hash: v3Disco.hash, texto: 'Versão recuperada reproduz sem divergência.',
  })).status, 201);
  const promoV3 = await sessao.pedir('POST', `${L}/experimentos/lab-0001/versoes/3/promover`, {
    confirmado: true, hash: v3Disco.hash, nota: 'Promoção de versão recuperada.',
  }, 'aprovador-a');
  assert.equal(promoV3.status, 201, JSON.stringify(promoV3.corpo));
  assert.equal(promoV3.corpo.itemBiblioteca, 'estilo:lab-0001-v3');

  // 3. Queda em v4 com payload A seguida diretamente de payload B distinto (sem retry de A): v4 é reconciliada sem perda e B vira v5.
  interromperSe = rel => rel.endsWith('/versoes/v4.json');
  assert.equal((await sessao.pedir('POST', `${L}/experimentos/lab-0001/versoes`, {
    autor: 'operador-lab', parametros: { variante: 'A' }, instrucao: 'Variante A gravada antes da queda.',
  })).status, 500);
  const v4Disco = JSON.parse(await readFile(join(pastaVersoes, 'v4.json'), 'utf8'));

  const v5Distinta = await sessao.pedir('POST', `${L}/experimentos/lab-0001/versoes`, {
    autor: 'operador-lab', parametros: { variante: 'B' }, instrucao: 'Variante B enviada logo depois.',
  });
  assert.equal(v5Distinta.status, 201);
  assert.deepEqual([v5Distinta.corpo.n, v5Distinta.corpo.deN], [5, 4]);
  const v4Recuperada = await sessao.pedir('GET', `${L}/experimentos/lab-0001/versoes/4`);
  assert.equal(v4Recuperada.status, 200);
  assert.deepEqual([v4Recuperada.corpo.hash, v4Recuperada.corpo.instrucao], [v4Disco.hash, 'Variante A gravada antes da queda.']);

  // 4. Órfãos inválidos em disco (JSON truncado em v6.json e hash inválido/chave proibida em v7.json): nunca apagados nem sobrescritos, não entram no índice e não travam próximas versões.
  const arqTruncado = join(pastaVersoes, 'v6.json');
  const arqInvalido = join(pastaVersoes, 'v7.json');
  const conteudoTruncado = '{"contract":"morph-lab","experimento":"lab-0001","n":6';
  const conteudoInvalido = JSON.stringify({ ...v4Disco, n: 7, parametros: { canal_id: 'proibido' } }, null, 2);
  await writeFile(arqTruncado, conteudoTruncado);
  await writeFile(arqInvalido, conteudoInvalido);

  assert.deepEqual((await sessao.pedir('GET', `${L}/experimentos/lab-0001`)).corpo.versoes.map((v: { n: number }) => v.n), [1, 2, 3, 4, 5]);
  assert.equal((await sessao.pedir('GET', `${L}/experimentos/lab-0001/versoes/6`)).status, 404);
  assert.equal((await sessao.pedir('GET', `${L}/experimentos/lab-0001/versoes/7`)).status, 404);

  const v8AposOrfaosInvalidos = await sessao.pedir('POST', `${L}/experimentos/lab-0001/versoes`, {
    autor: 'operador-lab', parametros: { variante: 'C' }, instrucao: 'Segue livre em v8 sem apagar nem sobrescrever v6/v7.',
  });
  assert.equal(v8AposOrfaosInvalidos.status, 201, JSON.stringify(v8AposOrfaosInvalidos.corpo));
  assert.deepEqual([v8AposOrfaosInvalidos.corpo.n, v8AposOrfaosInvalidos.corpo.deN], [8, 5]);
  assert.equal(await readFile(arqTruncado, 'utf8'), conteudoTruncado, 'órfão truncado não foi apagado nem sobrescrito');
  assert.equal(await readFile(arqInvalido, 'utf8'), conteudoInvalido, 'órfão inválido não foi apagado nem sobrescrito');

  // 5. Concorrência após queda em v9: chamadas simultâneas reconciliam v9 e gravam as próximas versões em ordem sem perda nem conflito.
  interromperSe = rel => rel.endsWith('/versoes/v9.json');
  assert.equal((await sessao.pedir('POST', `${L}/experimentos/lab-0001/versoes`, {
    autor: 'operador-lab', parametros: { lote: 0 }, instrucao: 'Versão 9 interrompida antes de rajada concorrente.',
  })).status, 500);
  const concorrentes = await Promise.all([1, 2, 3, 4].map(i =>
    sessao.pedir('POST', `${L}/experimentos/lab-0001/versoes`, {
      autor: 'operador-lab', parametros: { lote: i }, instrucao: `Versão concorrente ${i}`,
    }),
  ));
  assert.deepEqual(concorrentes.map(r => r.status), [201, 201, 201, 201]);
  assert.deepEqual(concorrentes.map(r => r.corpo.n).sort((a, b) => a - b), [10, 11, 12, 13]);
  assert.deepEqual(
    (await sessao.pedir('GET', `${L}/experimentos/lab-0001`)).corpo.versoes.map((v: { n: number }) => v.n),
    [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13],
  );
});
