import { timingSafeEqual } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { rotasMorph } from '../../../shared/morph.js';
import { lerCorpo } from '../http.js';
import type { Despachante } from './despachante.js';
import type { Recebedor } from './recebedor.js';
import { ErroFila, type FilaRender } from './fila.js';
import { MAX_EDITOR_ASSET_BYTES } from './editor-contract.js';

export interface ContextoRender {
  fila: FilaRender;
  despachante: Despachante | null;
  recebedor: Recebedor | null;
  /** Token que o executor apresenta; nunca aparece em resposta nem em log. */
  token: string;
  editorAsset?: (jobId: string, assetId: string, sha256: string) => Promise<Buffer>;
}

type Responder = (status: number, dados: unknown) => void;

function tokenValido(req: IncomingMessage, esperado: string): boolean {
  const cabecalho = req.headers.authorization ?? '';
  const m = /^Bearer ([0-9a-f]{48})$/.exec(cabecalho);
  if (!m || !esperado) return false;
  const a = Buffer.from(m[1]!);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

const base = rotasMorph.render;

/**
 * Rotas da Render Farm. Devolve false quando o caminho não é dela.
 * - Operador (Dashboard): criar, listar, ver, cancelar e retentar jobs; atrás da validação de Host e das regras de escrita do servidor.
 * - Executor: reivindicar, heartbeat, log, concluir e falhar; exigem o token do executor (Bearer).
 */
export async function rotasRender(req: IncomingMessage, path: string, ctx: ContextoRender, json: Responder, res?: ServerResponse): Promise<boolean> {
  if (path !== base && !path.startsWith(`${base}/`)) return false;
  const resto = path.slice(base.length).split('/').filter(Boolean);
  const metodo = req.method ?? 'GET';
  try {
    if (resto[0] === 'executor') {
      if (!tokenValido(req, ctx.token)) { json(401, { erro: 'Credencial do executor ausente ou inválida.' }); return true; }
      return await rotasExecutor(req, resto.slice(1), metodo, ctx, json);
    }
    if (!resto.length && metodo === 'GET') { json(200, { jobs: ctx.fila.listar(), despachante: ctx.despachante?.estado() ?? null, recebidos: ctx.recebedor?.listar() ?? [], erro_recebimento: ctx.recebedor?.ultimoErro ?? null }); return true; }
    if (resto[0] === 'jobs') {
      if (resto.length === 1 && metodo === 'POST') {
        const corpo = await lerCorpo(req);
        if (corpo.etapa === 'editor') { json(403, { erro: 'Jobs editor só podem ser criados pelo contrato de revisão OCE-67.' }); return true; }
        const { job, reaproveitado } = ctx.fila.enfileirar(String(corpo.etapa ?? ''), (corpo.entradas ?? {}) as Record<string, unknown>);
        ctx.despachante?.acordar();
        json(reaproveitado ? 200 : 201, { job, reaproveitado });
        return true;
      }
      const id = resto[1];
      if (id && resto.length === 3 && resto[2] === 'arquivo' && metodo === 'GET') {
        if (ctx.fila.obter(id).etapa === 'editor') { json(404, { erro: 'Prévia editor só está disponível pelo gate de revisão.' }); return true; }
        const caminho = ctx.recebedor?.arquivoRecebido(id);
        if (!caminho || !res) { json(404, { erro: 'Prévia recebida indisponível.' }); return true; }
        const tamanho = (await stat(caminho)).size;
        res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': tamanho, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        createReadStream(caminho).pipe(res);
        return true;
      }
      if (id && resto.length === 2 && metodo === 'GET') { json(200, { job: ctx.fila.obter(id), logs: ctx.fila.logs(id), recebido: ctx.recebedor?.obter(id) ?? null }); return true; }
      if (id && resto.length === 3 && metodo === 'POST' && resto[2] === 'cancelar') { json(200, { job: ctx.fila.cancelar(id) }); return true; }
      if (id && resto.length === 3 && metodo === 'POST' && resto[2] === 'receber') {
        if (!ctx.recebedor) { json(503, { erro: 'Sem executor configurado: não há arquivo remoto para receber.' }); return true; }
        json(200, { recebido: await ctx.recebedor.receber(id) });
        return true;
      }
      if (id && resto.length === 3 && metodo === 'POST' && resto[2] === 'retentar') {
        const job = ctx.fila.retentar(id);
        ctx.despachante?.acordar();
        json(200, { job });
        return true;
      }
    }
  } catch (erro) {
    if (erro instanceof ErroFila) { json(erro.status, { erro: erro.message, codigo: erro.codigo }); return true; }
    throw erro;
  }
  return false;
}

async function rotasExecutor(req: IncomingMessage, resto: string[], metodo: string, ctx: ContextoRender, json: Responder): Promise<boolean> {
  if (metodo !== 'POST') return false;
  if (resto.length === 1 && resto[0] === 'reivindicar') {
    const corpo = await lerCorpo(req);
    const r = ctx.fila.reivindicar(String(corpo.executor ?? ''));
    json(200, r ? { job: r.job, cerca: r.cerca, lease_ms: ctx.fila.leaseMs } : { job: null });
    return true;
  }
  if (resto[0] === 'jobs' && resto[1] && resto.length === 3) {
    const id = resto[1];
    const corpo = await lerCorpo(req);
    switch (resto[2]) {
      case 'heartbeat': json(200, ctx.fila.heartbeat(id, corpo.cerca, corpo.progresso, corpo.mensagem)); return true;
      case 'log': ctx.fila.registrar(id, corpo.cerca, corpo.texto, corpo.nivel); json(200, { ok: true }); return true;
      case 'concluir': {
        const job = ctx.fila.concluir(id, corpo.cerca, corpo.saida);
        // Reprovado na validação: o arquivo NÃO fica disponível; o job já voltou para a fila (ou falhou).
        json(job.estado === 'concluido' ? 200 : 422, job.estado === 'concluido' ? { job } : { erro: job.erro, codigo: 'validacao', job });
        return true;
      }
      case 'falhar': json(200, { job: ctx.fila.falhar(id, corpo.cerca, corpo.erro, corpo.definitivo === true) }); return true;
    }
  }
  if (resto[0] === 'jobs' && resto[1] && resto[2] === 'assets' && resto[3] && resto.length === 4 && ctx.editorAsset) {
    const corpo = await lerCorpo(req);
    const sha = String(corpo.sha256 ?? '');
    ctx.fila.validarAssetEditor(resto[1], corpo.cerca, resto[3], sha);
    const bytes = await ctx.editorAsset(resto[1], resto[3], sha);
    if (bytes.length > MAX_EDITOR_ASSET_BYTES) { json(413, { erro: 'Asset editor excede o limite antes da codificação base64.' }); return true; }
    json(200, { assetId: resto[3], sha256: sha, bytes: bytes.length, base64: bytes.toString('base64') });
    return true;
  }
  return false;
}
