import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { etapasMotor, type EtapaMotor, type ProjetoMotor } from '../../shared/morph.js';
import { ARQUIVOS_EXECUTOR } from '../src/morph/despachante.js';
import { ClienteFila, ExecutorRender, medirComFfmpeg, type Medidas } from '../src/morph/executor.js';
import { MotorFalso } from '../src/morph/fake.js';
import { problemasDoRelatorio } from '../src/morph/validacao.js';
import { Backend, dormir, esperar } from './render-helpers.js';

const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const medidasBoas: Medidas = {
  duracao_s: 42.7, volume_medio_db: -17,
  streams: [{ tipo: 'video', codec: 'h264', largura: 1920, altura: 1080, fps: 30 }, { tipo: 'audio', codec: 'aac', duracao_s: 42.6 }],
};

/** Motor falso que, ao chegar na montagem, grava saida/video_final.mp4 dentro do projeto (como o motor real). */
class MotorQueGrava extends MotorFalso {
  chamadasEtapa: { id: string; ate: string; opcoes?: unknown }[] = [];
  constructor(private readonly dados: string, private readonly conteudo: string, private readonly espera = 0) { super(); }
  async estado(id: string): Promise<ProjetoMotor | null> {
    const base = await stat(join(this.dados, 'projetos', id)).catch(() => null);
    if (!base) return null;
    const p = await super.estado(id);
    if (p) return p;
    const primeira = this.rodou.get(id) === true && !this.visto.has(id);
    this.visto.add(id);
    return { id, titulo: id, formato: '16:9', estado: primeira ? 'rodando' : this.rodou.get(id) ? 'parado' : 'novo', etapa_atual: null, etapas: etapasMotor.map(nome => ({ nome, status: this.rodou.get(id) ? 'ok' : 'pendente' })) };
  }
  rodou = new Map<string, boolean>();
  visto = new Set<string>();
  async rodarEtapa(id: string, ate: EtapaMotor, opcoes?: { refazer?: boolean; desde?: EtapaMotor }) {
    this.chamadasEtapa.push({ id, ate, opcoes });
    if (this.espera) await dormir(this.espera);
    await mkdir(join(this.dados, 'projetos', id, 'saida'), { recursive: true });
    await writeFile(join(this.dados, 'projetos', id, 'saida', 'video_final.mp4'), this.conteudo);
    this.rodou.set(id, true);
  }
}

/** `relogio: true` congela o tempo do lease no Dashboard filho: só o teste o avança, então heartbeat atrasado por carga não custa o lease. */
async function ambiente(t: import('node:test').TestContext, env: Record<string, string> = {}, relogio = false) {
  const b = await Backend.criar(t, { RENDER_LEASE_MS: '1500', RENDER_BACKOFF_BASE_MS: '200', ...env }, { relogio });
  await b.iniciar();
  const dados = join(b.pasta, 'motor-dados');
  const saida = join(b.pasta, 'saida');
  await mkdir(join(dados, 'projetos', 'baseline', 'saida'), { recursive: true });
  await writeFile(join(dados, 'projetos', 'baseline', 'projeto.json'), '{"mestre":true}');
  await writeFile(join(dados, 'projetos', 'baseline', 'saida', 'video_final.mp4'), 'MESTRE-NAO-TOCAR');
  const cliente = new ClienteFila(`http://127.0.0.1:${b.porta}`, `127.0.0.1:${b.porta}`, await b.token);
  return { b, dados, saida, cliente };
}

test('executor: renderiza numa cópia, grava com nome novo, valida e conclui — master intacto, sem sobrescrever', async t => {
  const { b, dados, saida, cliente } = await ambiente(t, {}, true);
  const motor = new MotorQueGrava(dados, 'VIDEO-RENDERIZADO-1');
  const executor = new ExecutorRender({ cliente, nome: 'sampc-teste', motor: async () => motor, dados, saida, medir: async () => medidasBoas, ociosoMs: 200, pollMs: 50 });
  const job1 = await b.enfileirar({ projeto: 'baseline', ate: 'montagem', desde: 'render_cenas' });
  const job2 = await b.enfileirar({ projeto: 'baseline', ate: 'montagem', desde: 'render_cenas', revisao: 2 });
  assert.equal(await executor.rodar(), 2);

  const [a, c] = [await b.job(job1.id), await b.job(job2.id)];
  assert.equal(a.estado, 'concluido');
  assert.equal(c.estado, 'concluido');
  assert.notEqual(a.saida!.nome, c.saida!.nome, 'cada render ganha nome próprio');
  assert.match(a.saida!.nome, new RegExp(`^baseline-${job1.id.slice(0, 8)}-t1-${sha('VIDEO-RENDERIZADO-1').slice(0, 8)}\\.mp4$`));
  assert.equal(a.saida!.sha256, sha('VIDEO-RENDERIZADO-1'));
  assert.equal(await readFile(a.saida!.caminho, 'utf8'), 'VIDEO-RENDERIZADO-1');
  assert.equal((await readdir(saida)).length, 2);
  // O mestre não mudou, e nenhuma cópia de trabalho sobrou depois do sucesso.
  assert.equal(await readFile(join(dados, 'projetos', 'baseline', 'saida', 'video_final.mp4'), 'utf8'), 'MESTRE-NAO-TOCAR');
  assert.deepEqual(await readdir(join(dados, 'projetos')), ['baseline']);
  assert.deepEqual(motor.chamadasEtapa.map(x => [x.ate, x.opcoes]), [['montagem', { desde: 'render_cenas', refazer: true }], ['montagem', { desde: 'render_cenas', refazer: true }]]);
  assert.ok(motor.chamadasEtapa.every(x => x.id !== 'baseline'), 'o motor nunca roda no projeto mestre');
});

test('executor: erro do motor volta o job para a fila; entrada inválida falha de vez; nada fica disponível', async t => {
  const { b, dados, saida, cliente } = await ambiente(t, { RENDER_MAX_TENTATIVAS: '5', RENDER_BACKOFF_BASE_MS: '5000' });
  const motor = new MotorQueGrava(dados, 'X');
  motor.rodarEtapa = async () => { throw new Error('motor caiu'); };
  const executor = new ExecutorRender({ cliente, nome: 'sampc-teste', motor: async () => motor, dados, saida, medir: async () => medidasBoas, ociosoMs: 150, pollMs: 50 });
  const ruim = await b.enfileirar({ projeto: 'baseline' });
  const inexistente = await b.enfileirar({ projeto: 'nao-existe' });
  const traversal = await b.enfileirar({ projeto: 'baseline', arquivo: '../../../etc/passwd', ate: 'montagem' });
  await executor.rodar();
  assert.equal((await b.job(ruim.id)).estado, 'pendente');
  assert.match((await b.job(ruim.id)).erro ?? '', /motor caiu/);
  assert.equal((await b.job(inexistente.id)).estado, 'falhou');
  assert.match((await b.job(inexistente.id)).erro ?? '', /não existe/);
  assert.equal((await b.job(traversal.id)).estado, 'falhou');
  assert.match((await b.job(traversal.id)).erro ?? '', /relativo ao projeto/);
  assert.deepEqual(await readdir(saida).catch(() => []), []);
});

test('executor antigo: perde o lease durante o render e volta tarde — não grava resultado nem deixa arquivo', async t => {
  const { b, dados, saida, cliente } = await ambiente(t, { RENDER_LEASE_MS: '600' }, true);
  const parado = new MotorQueGrava(dados, 'VELHO', 3000); // render lento
  // Executor velho: heartbeats bloqueados (SamPC "congelado") — simulados trocando o cliente por um que não bate.
  let congelado = false;
  const clienteCongelavel = { asset: cliente.asset.bind(cliente), chamar: async (caminho: string, corpo?: Record<string, unknown>) => {
    if (congelado && /heartbeat/.test(caminho)) throw new Error('sem rede');
    return cliente.chamar(caminho, corpo);
  } };
  const velho = new ExecutorRender({ cliente: clienteCongelavel, nome: 'sampc-velho', motor: async () => parado, dados, saida, medir: async () => medidasBoas, ociosoMs: 100, pollMs: 50 });
  const job = await b.enfileirar({ projeto: 'baseline', ate: 'montagem' });
  const rodando = velho.rodar();
  await esperar(async () => (await b.job(job.id)).estado === 'executando');
  congelado = true;
  b.avancar(601); // sem heartbeat, o relógio do teste passa do lease: ele vence sem depender da velocidade da máquina

  // Outro executor assume depois do vencimento e conclui.
  const novo = new MotorQueGrava(dados, 'NOVO');
  const executorNovo = new ExecutorRender({ cliente, nome: 'sampc-novo', motor: async () => novo, dados, saida, medir: async () => medidasBoas, ociosoMs: 1500, pollMs: 50 });
  await esperar(async () => (await b.job(job.id)).estado === 'pendente', 30_000);
  b.avancar(1000); // passa o backoff (200 ms)
  await executorNovo.rodar();
  const feito = await b.job(job.id);
  assert.equal(feito.estado, 'concluido');
  assert.equal(feito.saida?.sha256, sha('NOVO'));
  assert.equal(feito.saida?.executor, 'sampc-novo');

  await rodando; // o velho acorda (o render dele termina) e tenta gravar: não pode
  const depois = await b.job(job.id);
  assert.equal(depois.saida?.sha256, sha('NOVO'), 'o resultado do executor antigo não substituiu o novo');
  assert.equal((await readdir(saida)).length, 1, 'o arquivo do executor antigo não ficou');
  assert.equal(await readFile(depois.saida!.caminho, 'utf8'), 'NOVO');
});

test('executor: cancelar o job interrompe o render e não grava nada', async t => {
  const { b, dados, saida, cliente } = await ambiente(t, { RENDER_LEASE_MS: '600' });
  const motor = new MotorQueGrava(dados, 'X', 2500);
  const executor = new ExecutorRender({ cliente, nome: 'sampc-teste', motor: async () => motor, dados, saida, medir: async () => medidasBoas, ociosoMs: 100, pollMs: 50 });
  const job = await b.enfileirar({ projeto: 'baseline' });
  const rodando = executor.rodar();
  await esperar(async () => (await b.job(job.id)).estado === 'executando');
  assert.equal((await b.post(`/api/morph/render/jobs/${job.id}/cancelar`)).corpo.job.estado, 'cancelado');
  await rodando;
  assert.equal((await b.job(job.id)).estado, 'cancelado');
  assert.equal((await b.job(job.id)).saida, null);
  assert.deepEqual(await readdir(saida).catch(() => []), []);
});

const temFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0;
test('FFprobe real: aceita MP4 H.264+AAC e reprova vídeo sem áudio e áudio mudo', { skip: !temFfmpeg && 'ffmpeg/ffprobe ausentes' }, async t => {
  const { mkdtemp } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const pasta = await mkdtemp(join(tmpdir(), 'painel-ffprobe-'));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  const gerar = (nome: string, ...extra: string[]) => {
    const arquivo = join(pasta, nome);
    const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=15:duration=2', ...extra, arquivo]);
    assert.equal(r.status, 0, String(r.stderr));
    return arquivo;
  };
  const relatorio = async (arquivo: string) => ({ nome: 'x-t1-abcdef12.mp4', caminho: arquivo, bytes: (await stat(arquivo)).size, sha256: 'c'.repeat(64), ...(await medirComFfmpeg(arquivo)) });

  const bom = await relatorio(gerar('bom.mp4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'libx264', '-c:a', 'aac', '-shortest'));
  assert.deepEqual(problemasDoRelatorio(bom), []);
  assert.ok(bom.duracao_s > 1.5 && bom.duracao_s < 2.6);
  assert.deepEqual(bom.streams.map(s => `${s.tipo}/${s.codec}`).sort(), ['audio/aac', 'video/h264']);

  const mudo = await relatorio(gerar('mudo.mp4', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '2', '-c:v', 'libx264', '-c:a', 'aac', '-shortest'));
  assert.match(problemasDoRelatorio(mudo).join('|'), /mudo/);
  const semAudio = await relatorio(gerar('sem-audio.mp4', '-c:v', 'libx264', '-an'));
  assert.match(problemasDoRelatorio(semAudio).join('|'), /sem stream de áudio/);
  await assert.rejects(() => medirComFfmpeg(join(pasta, 'inexistente.mp4')), /FFprobe não leu/);
});

test('o pacote enviado ao SamPC contém todos os módulos de que o executor depende (sem node:sqlite nem o servidor)', async () => {
  const raiz = join(import.meta.dirname, '..', '..');
  const visitados = new Set<string>();
  const visitar = async (rel: string): Promise<void> => {
    if (visitados.has(rel)) return;
    visitados.add(rel);
    const texto = await readFile(join(raiz, rel), 'utf8');
    for (const m of texto.matchAll(/(?:from|import)\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      await visitar(join(rel, '..', m[1]!).replaceAll('\\', '/').replace(/^\.\//, ''));
    }
    assert.ok(!/node:sqlite/.test(texto), `${rel} puxaria o SQLite para o SamPC`);
  };
  await visitar('server/src/morph/executor-main.js');
  const normal = (p: string) => p.replaceAll('\\', '/');
  for (const f of [...visitados].map(normal)) assert.ok((ARQUIVOS_EXECUTOR as readonly string[]).includes(f), `${f} falta em ARQUIVOS_EXECUTOR`);
});
