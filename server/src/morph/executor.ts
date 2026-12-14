import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { copyFile, cp, mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { basename, dirname, join } from 'node:path';
import { etapasMotor, type EtapaMotor, type JobRender, type RelatorioArquivo, type StreamRelatorio } from '../../../shared/morph.js';
import type { PortaMotor } from './porta.js';
import { problemasDoRelatorio } from './validacao.js';
import { argsFfmpegVertical, ehVertical, entradasVertical, problemasEntradasVertical, timeoutVerticalMs } from './vertical.js';
import { validarEditorSnapshot } from './editor-contract.js';
import { resolverSeguro } from './arquivos-seguranca.js';
import { caminhoAssetEditorValido } from '../../../shared/morph-editor-paths.js';
import { MAX_EDITOR_ASSET_BYTES } from './editor-contract.js';

/**
 * Executor de render do SamPC (ou de qualquer máquina). Sem IA: pega job da fila, roda o Motor MORPH,
 * valida o arquivo e devolve o resultado. Fala com o Dashboard só pela API da fila, com token.
 */

export class ConexaoPerdida extends Error {}

export interface RespostaFila { status: number; corpo: Record<string, unknown> }

export class ClienteFila {
  constructor(private readonly url: string, private readonly host: string, private readonly token: string) {}

  /** `Host` e `Origin` vão como o Dashboard espera (127.0.0.1:<porta>), mesmo quando o executor chega por um túnel. */
  chamar(caminho: string, corpo: Record<string, unknown> = {}): Promise<RespostaFila> {
    const alvo = new URL(caminho, this.url);
    const dados = JSON.stringify(corpo);
    return new Promise((resolve, reject) => {
      const req = request({
        host: alvo.hostname, port: alvo.port, path: alvo.pathname, method: 'POST', timeout: 15_000,
        headers: {
          Host: this.host, Origin: `http://${this.host}`, 'Content-Type': 'application/json', 'X-Painel': '1',
          Authorization: `Bearer ${this.token}`, 'Content-Length': Buffer.byteLength(dados),
        },
      }, res => {
        let texto = '';
        res.setEncoding('utf8');
        res.on('data', p => { texto += p; });
        res.on('end', () => {
          try { resolve({ status: res.statusCode ?? 0, corpo: texto ? JSON.parse(texto) : {} }); } catch { reject(new ConexaoPerdida('Resposta inválida do Dashboard.')); }
        });
      });
      req.on('timeout', () => req.destroy(new Error('tempo esgotado')));
      req.on('error', e => reject(new ConexaoPerdida(e.message)));
      req.end(dados);
    });
  }

  async asset(caminho: string, cerca: number, sha256Esperado: string): Promise<Buffer> {
    const resposta = await this.chamar(caminho, { cerca, sha256: sha256Esperado });
    if (resposta.status !== 200 || typeof resposta.corpo.base64 !== 'string' || resposta.corpo.sha256 !== sha256Esperado ||
        typeof resposta.corpo.bytes !== 'number' || resposta.corpo.bytes > MAX_EDITOR_ASSET_BYTES) throw new Definitivo('Dashboard recusou ou corrompeu um asset do snapshot editor.');
    const bytes = Buffer.from(resposta.corpo.base64, 'base64');
    if (bytes.length !== resposta.corpo.bytes || await hashBuffer(bytes) !== sha256Esperado) throw new Definitivo('SHA-256 do asset recebido diverge do snapshot.');
    return bytes;
  }
}

/**
 * Grava os assets do snapshot na cópia descartável no MESMO caminho relativo que o snapshot referencia (`relativePath`),
 * para que `linha_do_tempo.json` resolva cada `caminho` sem reescrita. Devolve os caminhos relativos gravados/confirmados.
 * `resolverSeguro` recusa traversal, absoluto, unidade, barra invertida e links simbólicos que saiam da cópia.
 */
export async function stagearAssetsEditor(pastaCopia: string, assets: { id: string; sha256: string; relativePath: string }[], baixar: (asset: { id: string; sha256: string; relativePath: string }) => Promise<Buffer>): Promise<string[]> {
  const staged: string[] = [];
  for (const asset of assets) {
    if (!caminhoAssetEditorValido(asset.relativePath)) throw new Definitivo(`Caminho de asset fora do contrato editor: ${asset.id}.`);
    const caminho = await resolverSeguro(pastaCopia, asset.relativePath, { existir: false });
    const previo = await stat(caminho).catch(() => null);
    if (previo) {
      if (!previo.isFile() || await sha256(caminho) !== asset.sha256) throw new Definitivo(`Asset remoto preexistente diverge do snapshot: ${asset.id}.`);
    } else {
      const bytes = await baixar(asset);
      await mkdir(dirname(caminho), { recursive: true });
      await writeFile(caminho, bytes, { flag: 'wx' });
    }
    if (await sha256(caminho) !== asset.sha256) throw new Definitivo(`Asset allowlisted ausente ou SHA-256 divergente: ${asset.id}.`);
    staged.push(asset.relativePath);
  }
  return staged;
}

export interface Medidas { duracao_s: number; streams: StreamRelatorio[]; volume_medio_db: number | null }

type Lancar = typeof spawn;

/** Windows: `taskkill /T /F` derruba a árvore inteira de uma vez (`filho.kill()` só atingiria o processo raiz). */
function taskkillArvore(pid: number, lancar: Lancar): void {
  const k = lancar('taskkill', ['/T', '/F', '/PID', String(pid)], { windowsHide: true, stdio: 'ignore' });
  k.on?.('error', () => undefined);
}

/** Pedido de encerramento: grupo POSIX com SIGTERM; Windows já usa a árvore (`taskkill /T /F`). */
export function encerrarProcesso(filho: Pick<ReturnType<typeof spawn>, 'pid' | 'kill'>, plataforma: NodeJS.Platform = process.platform, lancar: Lancar = spawn): void {
  try {
    if (plataforma === 'win32') {
      if (filho.pid) taskkillArvore(filho.pid, lancar); else filho.kill();
    } else if (filho.pid) process.kill(-filho.pid, 'SIGTERM');
    else filho.kill();
  } catch { /* já saiu */ }
}

/** Fallback após 2 s: SIGKILL no grupo POSIX (mesmo se o líder já saiu) ou nova rodada de `taskkill /T /F`. */
export function matarArvore(filho: Pick<ReturnType<typeof spawn>, 'pid' | 'kill'>, plataforma: NodeJS.Platform = process.platform, lancar: Lancar = spawn): void {
  try {
    if (plataforma === 'win32' && filho.pid) taskkillArvore(filho.pid, lancar);
    else if (filho.pid) process.kill(-filho.pid, 'SIGKILL');
    else filho.kill('SIGKILL');
  } catch { /* já saiu */ }
}

export function executar(
  exe: string,
  args: string[],
  timeoutMs = 120_000,
  opcoes?: { cancelado?: () => boolean; pollMs?: number },
): Promise<{ codigo: number | null; saida: string; erro: string; expirou: boolean; cancelado: boolean }> {
  return new Promise((resolve, reject) => {
    const filho = spawn(exe, args, { windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let saida = '';
    let erro = '';
    let expirou = false;
    let cancelado = false;
    let encerrando = false;
    let prazoForcado: NodeJS.Timeout | undefined;
    const encerrar = () => {
      if (encerrando) return;
      encerrando = true;
      encerrarProcesso(filho);
      prazoForcado = setTimeout(() => matarArvore(filho), 2000);
    };
    filho.stdout?.on('data', d => { saida = (saida + d).slice(-2_000_000); });
    filho.stderr?.on('data', d => { erro = (erro + d).slice(-20_000); });
    const prazo = setTimeout(() => { expirou = true; encerrar(); }, timeoutMs);
    const vigia = opcoes?.cancelado
      ? setInterval(() => { if (opcoes.cancelado!()) { cancelado = true; encerrar(); } }, opcoes.pollMs ?? 200)
      : undefined;
    const limpar = () => { clearTimeout(prazo); if (prazoForcado) clearTimeout(prazoForcado); if (vigia) clearInterval(vigia); };
    filho.once('error', e => { limpar(); reject(e); });
    // Líder saiu durante o encerramento: netos que ignoraram o SIGTERM/kill não podem sobreviver ao job.
    filho.once('exit', () => { if (encerrando) matarArvore(filho); });
    filho.once('close', codigo => { limpar(); resolve({ codigo, saida, erro, expirou, cancelado }); });
  });
}

/** Mede o arquivo com FFprobe (duração, streams, codecs) e FFmpeg `volumedetect` (áudio audível). */
export async function medirComFfmpeg(arquivo: string, ffprobe = 'ffprobe', ffmpeg = 'ffmpeg'): Promise<Medidas> {
  const p = await executar(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', arquivo]);
  if (p.expirou || p.codigo !== 0) throw new Error(`FFprobe ${p.expirou ? 'excedeu o prazo e foi encerrado' : 'não leu o arquivo'}: ${p.erro.trim().split(/\r?\n/).at(-1) ?? p.codigo}`);
  const j = JSON.parse(p.saida) as { format?: { duration?: string }; streams?: Record<string, unknown>[] };
  const streams: StreamRelatorio[] = [];
  for (const s of j.streams ?? []) {
    if (s.codec_type !== 'video' && s.codec_type !== 'audio') continue;
    // Capa de MP3/MP4 aparece como "vídeo" de um quadro: não conta.
    if (s.codec_type === 'video' && (s.disposition as Record<string, number> | undefined)?.attached_pic === 1) continue;
    const fps = typeof s.avg_frame_rate === 'string' && /^\d+\/\d+$/.test(s.avg_frame_rate) ? (() => { const [a, b] = s.avg_frame_rate.split('/').map(Number); return b ? a! / b : undefined; })() : undefined;
    const dur = Number(s.duration);
    streams.push({
      tipo: s.codec_type, codec: String(s.codec_name ?? ''),
      ...(s.codec_type === 'video' ? { largura: Number(s.width) || 0, altura: Number(s.height) || 0, ...(fps ? { fps: Math.round(fps * 100) / 100 } : {}) } : {}),
      ...(Number.isFinite(dur) && dur > 0 ? { duracao_s: dur } : {}),
    });
  }
  let volume: number | null = null;
  if (streams.some(s => s.tipo === 'audio')) {
    const v = await executar(ffmpeg, ['-hide_banner', '-nostats', '-i', arquivo, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], 600_000);
    if (v.expirou || v.codigo !== 0) throw new Error(`FFmpeg volumedetect ${v.expirou ? 'excedeu o prazo e foi encerrado' : 'falhou'}: ${v.erro.trim().split(/\r?\n/).at(-1) ?? v.codigo}`);
    const m = /mean_volume:\s*(-?[\d.]+|-inf)\s*dB/.exec(v.erro);
    volume = m ? (m[1] === '-inf' ? -200 : Number(m[1])) : null;
  }
  return { duracao_s: Number(j.format?.duration) || 0, streams, volume_medio_db: volume };
}

/** Extrai um quadro do vídeo para uma imagem nova (`-n`: nunca sobrescreve). */
export async function extrairQuadroComFfmpeg(video: string, destino: string, segundos: number, ffmpeg = 'ffmpeg'): Promise<void> {
  const r = await executar(ffmpeg, ['-hide_banner', '-nostats', '-n', '-ss', String(segundos), '-i', video, '-frames:v', '1', destino], 120_000);
  if (r.expirou || r.codigo !== 0) throw new Error(`FFmpeg ${r.expirou ? 'excedeu o prazo e foi encerrado' : 'não extraiu o quadro'}: ${r.erro.trim().split(/\r?\n/).at(-1) ?? r.codigo}`);
}

async function sha256(arquivo: string): Promise<string> {
  const h = createHash('sha256');
  for await (const pedaco of createReadStream(arquivo)) h.update(pedaco as Buffer);
  return h.digest('hex');
}

async function hashBuffer(bytes: Buffer): Promise<string> { return createHash('sha256').update(bytes).digest('hex'); }

export interface OpcoesExecutor {
  cliente: Pick<ClienteFila, 'chamar' | 'asset'>;
  nome: string;
  /** Liga o motor sob demanda (só quando há job) e devolve a porta. */
  motor: () => Promise<PortaMotor>;
  pararMotor?: () => Promise<void>;
  /** Pasta de dados do motor: aqui ficam os projetos mestre e as cópias de trabalho. */
  dados: string;
  /** Pasta das saídas validadas. Só recebe arquivos novos. */
  saida: string;
  medir: (arquivo: string) => Promise<Medidas>;
  /** Extrai um quadro de um vídeo para uma imagem nova (amostra estática). */
  extrairQuadro?: (video: string, destino: string, segundos: number) => Promise<void>;
  /** Confere (e completa, sem sobrescrever) os pacotes oficiais no root de dados antes de a amostra subir o motor. Devolve as pendências. */
  garantirCatalogo?: (estilo: string) => string[];
  /** FFmpeg do perfil 9:16 (padrão: `ffmpeg` do PATH) e o encoder de vídeo (padrão `libx264`; `h264_nvenc` onde houver GPU). */
  ffmpeg?: string;
  encoderVertical?: string;
  /** Sai quando a fila fica sem trabalho por este tempo. */
  ociosoMs?: number;
  pollMs?: number;
  /** Limite de falhas seguidas de conexão antes de desistir. */
  conexaoMs?: number;
  /** Quanto o motor pode ficar sem sair de "parado" antes de o executor desistir (ele provavelmente espera uma decisão humana ou de IA). */
  inicioMs?: number;
  log?: (texto: string) => void;
}

const SEGMENTO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const ETAPAS = new Set<string>(etapasMotor);
const dormir = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

class Abortado extends Error {}
class Definitivo extends Error {}

export class ExecutorRender {
  private readonly ociosoMs: number;
  private readonly pollMs: number;
  private readonly conexaoMs: number;
  private parado = false;
  constructor(private readonly o: OpcoesExecutor) {
    this.ociosoMs = o.ociosoMs ?? 30_000;
    this.pollMs = o.pollMs ?? 2000;
    this.conexaoMs = o.conexaoMs ?? 60_000;
  }

  parar(): void { this.parado = true; }
  private escrever(texto: string) { this.o.log?.(texto); }

  /** Laço principal: reivindica, executa, repete; sai quando a fila fica ociosa. Devolve quantos jobs terminou. */
  async rodar(): Promise<number> {
    let ultimoTrabalho = Date.now();
    let feitos = 0;
    let semConexaoDesde = 0;
    try {
      while (!this.parado) {
        let r: RespostaFila;
        try {
          r = await this.o.cliente.chamar('/api/morph/render/executor/reivindicar', { executor: this.o.nome });
          semConexaoDesde = 0;
        } catch (erro) {
          if (!(erro instanceof ConexaoPerdida)) throw erro;
          semConexaoDesde ||= Date.now();
          if (Date.now() - semConexaoDesde > this.conexaoMs) throw erro;
          await dormir(this.pollMs);
          continue;
        }
        if (r.status !== 200) throw new Error(`O Dashboard recusou a reivindicação (${r.status}): ${String(r.corpo.erro ?? '')}`);
        const job = r.corpo.job as JobRender | null;
        if (!job) {
          if (Date.now() - ultimoTrabalho > this.ociosoMs) break;
          await dormir(this.pollMs);
          continue;
        }
        await this.executarJob(job, r.corpo.cerca as number, (r.corpo.lease_ms as number) ?? 90_000);
        feitos += 1;
        ultimoTrabalho = Date.now();
      }
    } finally {
      await this.o.pararMotor?.().catch(() => undefined);
    }
    return feitos;
  }

  /** Um job do início ao fim. Nunca grava resultado sem o lease: qualquer 409 interrompe o trabalho. */
  async executarJob(job: JobRender, cerca: number, leaseMs: number): Promise<void> {
    const base = `/api/morph/render/executor/jobs/${encodeURIComponent(job.id)}`;
    const estado = { progresso: 0, mensagem: 'iniciando', perdido: false, ultimoOk: Date.now() };
    const bater = async () => {
      try {
        const r = await this.o.cliente.chamar(`${base}/heartbeat`, { cerca, progresso: estado.progresso, mensagem: estado.mensagem });
        if (r.status === 409) estado.perdido = true;
        else if (r.status === 200) estado.ultimoOk = Date.now();
      } catch { /* o túnel pode oscilar: vale até o lease acabar */ }
      if (Date.now() - estado.ultimoOk > leaseMs) estado.perdido = true;
    };
    const batimento = setInterval(() => { void bater(); }, Math.max(200, Math.floor(leaseMs / 3)));
    const registrar = (texto: string, nivel: 'info' | 'aviso' | 'erro' = 'info') => {
      this.escrever(`[${job.id.slice(0, 8)}] ${texto}`);
      return this.o.cliente.chamar(`${base}/log`, { cerca, texto, nivel }).catch(() => undefined);
    };
    let copiaProjeto: string | null = null;
    let arquivoFinal: string | null = null;
    let arquivoParcial: string | null = null;
    try {
      const entradas = job.entradas as { projeto?: unknown; ate?: unknown; desde?: unknown; arquivo?: unknown; timeout_s?: unknown };
      if (job.etapa === 'amostra') {
        arquivoFinal = await this.amostra(job, cerca, base, estado, registrar, bater);
        if (arquivoFinal) arquivoFinal = null; // concluído e aceito: fica
        return;
      }
      if (job.etapa !== 'render' && job.etapa !== 'editor') throw new Definitivo(`Etapa de job desconhecida: ${job.etapa}.`);
      const editor = job.etapa === 'editor' ? validarEditorSnapshot((job.entradas as { editor?: unknown }).editor) : null;
      const projeto = editor?.projectId ?? String(entradas.projeto ?? '');
      const ate = editor ? 'montagem' : String(entradas.ate ?? 'montagem');
      const desde = editor ? 'render_cenas' : entradas.desde === undefined ? undefined : String(entradas.desde);
      const relativo = editor ? 'saida/video_final.mp4' : String(entradas.arquivo ?? 'saida/video_final.mp4');
      if (!SEGMENTO.test(projeto)) throw new Definitivo('entradas.projeto inválido.');
      if (!ETAPAS.has(ate) || (desde !== undefined && !ETAPAS.has(desde))) throw new Definitivo('Etapa do motor inválida.');
      if (/(^|[\\/])\.\.([\\/]|$)|^[\\/]|^[A-Za-z]:/.test(relativo)) throw new Definitivo('entradas.arquivo precisa ser relativo ao projeto.');
      const mestre = join(this.o.dados, 'projetos', projeto);
      if (!(await stat(mestre).catch(() => null))?.isDirectory()) throw new Definitivo(`O projeto ${projeto} não existe na pasta de dados do motor.`);

      const vertical = ehVertical(job.entradas);
      let produzido: string;
      let pastaCopia = '';
      if (vertical) {
        // Perfil 9:16 (OCE-70): só FFmpeg sobre material já existente; o Motor MORPH importado não participa (9:16 dele é da versão paga).
        const problemasV = problemasEntradasVertical(job.entradas);
        if (problemasV.length) throw new Definitivo(problemasV.join('; ') + '.');
        const ev = entradasVertical(job.entradas);
        const fonte = join(mestre, ev.fonte);
        if (!(await stat(fonte).catch(() => null))?.isFile()) throw new Definitivo(`A fonte ${ev.fonte} não existe no projeto ${projeto}.`);
        await mkdir(join(this.o.saida, '.parciais'), { recursive: true });
        produzido = join(this.o.saida, '.parciais', `${job.id.slice(0, 8)}-t${cerca}.mp4`);
        arquivoParcial = produzido;
        estado.mensagem = 'FFmpeg vertical 9:16';
        await bater();
        if (estado.perdido) throw new Abortado();
        if (this.parado) throw new Error('O executor foi encerrado durante o render.');
        await registrar(`FFmpeg: ${ev.duracao_s} s de ${ev.fonte} a partir de ${ev.inicio_s} s, enquadrado em 1080x1920.`);
        const timeoutMs = timeoutVerticalMs(job.entradas);
        const r = await executar(
          this.o.ffmpeg ?? 'ffmpeg',
          argsFfmpegVertical(fonte, produzido, ev, this.o.encoderVertical),
          timeoutMs,
          { cancelado: () => estado.perdido || this.parado, pollMs: this.pollMs },
        );
        if (estado.perdido || (r.cancelado && !this.parado)) throw new Abortado();
        if (this.parado || r.cancelado) throw new Error('O executor foi encerrado durante o render.');
        if (r.expirou) throw new Error(`Tempo máximo do render 9:16 excedido (${Math.round(timeoutMs / 1000)} s).`);
        if (r.codigo !== 0) throw new Error(`FFmpeg falhou: ${r.erro.trim().split(/\r?\n/).at(-1) ?? r.codigo}`);
        estado.progresso = 0.9;
        estado.mensagem = 'validando o arquivo';
      } else {
      // O mestre nunca é tocado: o render roda numa cópia de trabalho, com nome próprio por tentativa.
      copiaProjeto = `${projeto}-r${job.id.slice(0, 8)}-t${cerca}`;
      pastaCopia = join(this.o.dados, 'projetos', copiaProjeto);
      estado.mensagem = 'copiando o projeto';
      await bater();
      await cp(mestre, pastaCopia, { recursive: true, errorOnExist: true, force: false });
      await registrar(`Cópia de trabalho ${copiaProjeto} criada a partir de ${projeto}.`);
      if (estado.perdido) throw new Abortado();

      if (editor) {
        await stagearAssetsEditor(pastaCopia, editor.assets, (asset) => this.o.cliente.asset(`${base}/assets/${encodeURIComponent(asset.id)}`, cerca, asset.sha256));
        // The immutable revision snapshot is applied only to the disposable remote copy.
        const { revisionHash: _revisionHash, ...documentoSnapshot } = editor.snapshot;
        await writeFile(join(pastaCopia, 'linha_do_tempo.json'), JSON.stringify(documentoSnapshot) + '\n', { flag: 'w' });
      }

      const motor = await this.o.motor();
      if (editor?.operation === 'regenerate_scene') {
        const scene = Number(editor.sceneIds[0]);
        if (!Number.isSafeInteger(scene) || scene < 0) throw new Definitivo('sceneId precisa ser um índice de cena do Motor MORPH.');
        await motor.regenerarCenaLinha(copiaProjeto, scene);
        await registrar(`Regeneração solicitada para a cena ${scene} na cópia descartável.`);
      }
      await motor.rodarEtapa(copiaProjeto, ate as EtapaMotor, desde ? { desde: desde as EtapaMotor, refazer: true } : undefined);
      await registrar(`Motor MORPH rodando até ${ate}${desde ? ` (refazendo desde ${desde})` : ''}.`);
      const limite = Date.now() + (typeof entradas.timeout_s === 'number' && entradas.timeout_s > 0 ? entradas.timeout_s : 3600) * 1000;
      const alvos = etapasMotor.slice(desde ? etapasMotor.indexOf(desde as EtapaMotor) : 0, etapasMotor.indexOf(ate as EtapaMotor) + 1);
      let vistoRodando = false;
      const inicio = Date.now();
      for (;;) {
        if (estado.perdido) { await motor.cancelar(copiaProjeto).catch(() => false); throw new Abortado(); }
        if (this.parado) { await motor.cancelar(copiaProjeto).catch(() => false); throw new Error('O executor foi encerrado durante o render.'); }
        const p = await motor.estado(copiaProjeto);
        if (!p) throw new Error('O motor perdeu o projeto durante o render.');
        const ok = p.etapas.filter(e => alvos.includes(e.nome as EtapaMotor) && e.status === 'ok').length;
        estado.progresso = Math.min(0.9, (ok / alvos.length) * 0.9);
        estado.mensagem = p.etapa_atual ? `etapa ${p.etapa_atual}` : p.estado;
        if (p.estado === 'rodando') vistoRodando = true;
        const erroEtapa = p.etapas.find(e => e.status === 'erro' || e.status === 'falhou');
        if (p.estado === 'falhou' || erroEtapa) throw new Error(`O motor falhou${erroEtapa ? ` na etapa ${erroEtapa.nome}` : ''}: ${(erroEtapa?.erro ?? p.erro ?? 'sem detalhe').slice(0, 200)}`);
        const alvoOk = p.etapas.find(e => e.nome === ate)?.status === 'ok';
        if (p.estado !== 'rodando' && alvoOk && (vistoRodando || !desde)) break;
        if (p.estado !== 'rodando' && Date.now() - inicio > (this.o.inicioMs ?? 20_000)) {
          throw new Error(`O motor parou sem concluir ${ate} (estado ${p.estado}); pode estar aguardando uma decisão que o executor não toma.`);
        }
        if (Date.now() > limite) { await motor.cancelar(copiaProjeto).catch(() => false); throw new Error(`Tempo máximo do render excedido (${ate}).`); }
        await dormir(this.pollMs);
      }

      // Arquivo novo, validado e só então declarado.
      estado.mensagem = 'validando o arquivo';
      estado.progresso = 0.92;
      produzido = join(pastaCopia, relativo);
      }
      if (editor) {
        const parcial = join(this.o.saida, '.parciais', `editor-${job.id.slice(0, 8)}-t${cerca}.mp4`);
        await mkdir(join(this.o.saida, '.parciais'), { recursive: true });
        arquivoParcial = parcial;
        const r = await executar(this.o.ffmpeg ?? 'ffmpeg', ['-hide_banner', '-nostats', '-n', '-i', produzido,
          '-map', '0:v:0', '-map', '0:a?', '-vf', 'scale=854:480:force_original_aspect_ratio=decrease,pad=854:480:(ow-iw)/2:(oh-ih)/2',
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', parcial],
        30 * 60_000, { cancelado: () => estado.perdido || this.parado, pollMs: this.pollMs });
        if (estado.perdido || r.cancelado) throw new Abortado();
        if (r.expirou || r.codigo !== 0) throw new Error(`FFmpeg 480p falhou: ${r.erro.trim().split(/\r?\n/).at(-1) ?? r.codigo}`);
        produzido = parcial;
      }
      if (!(await stat(produzido).catch(() => null))?.isFile()) throw new Error(`O motor não gerou ${relativo}.`);
      const hash = await sha256(produzido);
      const ext = (basename(produzido).match(/\.[A-Za-z0-9]+$/)?.[0] ?? '.mp4').toLowerCase();
      const nome = `${projeto.slice(0, 60).replace(/[^A-Za-z0-9._-]/g, '-')}-${job.id.slice(0, 8)}-t${cerca}-${hash.slice(0, 8)}${ext}`;
      await mkdir(this.o.saida, { recursive: true });
      arquivoFinal = join(this.o.saida, nome);
      await copyFile(produzido, arquivoFinal, constants.COPYFILE_EXCL); // falha se o nome já existe: nunca sobrescreve
      const medidas = await this.o.medir(arquivoFinal);
      const bytes = (await stat(arquivoFinal)).size;
      const relatorio: RelatorioArquivo = { nome, caminho: arquivoFinal, bytes, sha256: await sha256(arquivoFinal), ...medidas };
      const problemas = problemasDoRelatorio(relatorio, job.entradas);
      if (editor && !relatorio.streams.some(s => s.tipo === 'video' && s.largura === 854 && s.altura === 480)) problemas.push('prévia editor fora de 854x480');
      if (problemas.length) throw new Error(`O arquivo não passou na validação local: ${problemas.join('; ')}.`);
      if (relatorio.sha256 !== hash) throw new Error('O arquivo mudou durante a cópia (hash diferente).');
      if (estado.perdido) throw new Abortado();
      await registrar(`Arquivo ${nome} medido: ${relatorio.duracao_s.toFixed(1)} s, ${relatorio.streams.map(s => `${s.tipo}/${s.codec}`).join(' + ')}, ${relatorio.volume_medio_db} dB.`);
      const r = await this.o.cliente.chamar(`${base}/concluir`, { cerca, saida: relatorio });
      if (r.status !== 200) {
        await rm(arquivoFinal, { force: true });
        arquivoFinal = null;
        if (r.status === 409) throw new Abortado();
        throw new Error(`O Dashboard reprovou o arquivo (${r.status}): ${String(r.corpo.erro ?? '')}`.slice(0, 300));
      }
      arquivoFinal = null; // aceito: fica
      if (pastaCopia) await rm(pastaCopia, { recursive: true, force: true }); // a cópia de trabalho já cumpriu o papel
      copiaProjeto = null;
    } catch (erro) {
      if (erro instanceof Abortado) {
        this.escrever(`[${job.id.slice(0, 8)}] lease perdido ou job cancelado: o executor para sem gravar nada.`);
        if (arquivoFinal) await rm(arquivoFinal, { force: true }).catch(() => undefined);
      } else {
        const mensagem = erro instanceof Error ? erro.message : String(erro);
        if (arquivoFinal) await rm(arquivoFinal, { force: true }).catch(() => undefined);
        await this.o.cliente.chamar(`${base}/falhar`, { cerca, erro: mensagem.slice(0, 400), definitivo: erro instanceof Definitivo }).catch(() => undefined);
        this.escrever(`[${job.id.slice(0, 8)}] falhou: ${mensagem}`);
      }
    } finally {
      if (arquivoParcial) await rm(arquivoParcial, { force: true }).catch(() => undefined);
      clearInterval(batimento);
    }
  }

  /**
   * Amostra de um estilo de motion (OCE-64): o motor local renderiza a prévia (animada) e, para `tipo: estatica`, o executor
   * extrai um quadro. Só motor local, sem IA e sem custo. Devolve o arquivo declarado (para limpeza em caso de queda) ou null.
   */
  private async amostra(job: JobRender, cerca: number, base: string, estado: { progresso: number; mensagem: string; perdido: boolean }, registrar: (t: string, n?: 'info' | 'aviso' | 'erro') => Promise<unknown>, bater: () => Promise<void>): Promise<string | null> {
    const entradas = job.entradas as { estilo?: unknown; tipo?: unknown };
    const estilo = String(entradas.estilo ?? '');
    const tipo = entradas.tipo;
    if (!SEGMENTO.test(estilo)) throw new Definitivo('entradas.estilo inválido.');
    if (tipo !== 'animada' && tipo !== 'estatica') throw new Definitivo('entradas.tipo deve ser animada ou estatica.');
    if (tipo === 'estatica' && !this.o.extrairQuadro) throw new Definitivo('Este executor não sabe extrair quadros.');
    const faltas = this.o.garantirCatalogo?.(estilo) ?? [];
    if (faltas.length) throw new Definitivo(`Catálogo de motion ausente no root de dados do executor: ${faltas.join(' ')}`.slice(0, 400));
    await mkdir(this.o.saida, { recursive: true });
    const curto = job.id.slice(0, 8);
    const parcial = join(this.o.saida, `.amostra-${curto}-t${cerca}.parcial`);
    const quadro = join(this.o.saida, `.amostra-${curto}-t${cerca}.quadro.png`);
    let final: string | null = null;
    try {
      estado.mensagem = `renderizando a prévia de ${estilo}`;
      await bater();
      const motor = await this.o.motor();
      const { caminho } = await motor.previaDoEstilo(estilo);
      await registrar(`Motor MORPH renderizou a prévia de ${estilo}.`);
      if (estado.perdido) throw new Abortado();
      await rm(parcial, { force: true });
      await motor.baixarPrevia(caminho, parcial);
      let origem = parcial;
      let ext = '.mp4';
      if (tipo === 'estatica') {
        await rm(quadro, { force: true });
        await this.o.extrairQuadro!(parcial, quadro, 1.5);
        origem = quadro;
        ext = '.png';
      }
      estado.mensagem = 'validando a amostra';
      estado.progresso = 0.9;
      const hash = await sha256(origem);
      const nome = `amostra-${estilo.slice(0, 60).replace(/[^A-Za-z0-9._-]/g, '-')}-${tipo}-${curto}-t${cerca}-${hash.slice(0, 8)}${ext}`;
      final = join(this.o.saida, nome);
      await copyFile(origem, final, constants.COPYFILE_EXCL);
      const medidas = await this.o.medir(final);
      const relatorio: RelatorioArquivo = { nome, caminho: final, bytes: (await stat(final)).size, sha256: await sha256(final), ...medidas };
      const problemas = problemasDoRelatorio(relatorio, job.entradas);
      if (problemas.length) throw new Error(`A amostra não passou na validação local: ${problemas.join('; ')}.`);
      if (relatorio.sha256 !== hash) throw new Error('A amostra mudou durante a cópia (hash diferente).');
      if (estado.perdido) throw new Abortado();
      await registrar(`Amostra ${nome} medida: ${relatorio.streams.map(s => `${s.tipo}/${s.codec}${s.largura ? ` ${s.largura}x${s.altura}` : ''}`).join(' + ')}, ${relatorio.duracao_s.toFixed(1)} s.`);
      const r = await this.o.cliente.chamar(`${base}/concluir`, { cerca, saida: relatorio });
      if (r.status !== 200) {
        await rm(final, { force: true });
        final = null;
        if (r.status === 409) throw new Abortado();
        throw new Error(`O Dashboard reprovou a amostra (${r.status}): ${String(r.corpo.erro ?? '')}`.slice(0, 300));
      }
      return null;
    } catch (erro) {
      if (final) await rm(final, { force: true }).catch(() => undefined);
      throw erro;
    } finally {
      await rm(parcial, { force: true }).catch(() => undefined);
      await rm(quadro, { force: true }).catch(() => undefined);
    }
  }
}
