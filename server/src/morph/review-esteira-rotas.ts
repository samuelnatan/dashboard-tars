import { createReadStream } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { rotasReviewEsteira } from '../../../shared/morph-review.js';
import { lerCorpo, RequisicaoInvalida } from '../http.js';
import { MemoriaErro } from './memoria.js';
import { ArquivosErro } from './arquivos.js';
import { ReviewEsteiraErro, type ReviewEsteira } from './review-esteira.js';
import { RevisoesErro } from './revisoes.js';

export { rotasReviewEsteira };
type Resposta = (status: number, dados: unknown) => void;

/**
 * /api/morph/review/<canal>/<episodio>/...
 *   GET  fila | revisoes/<id|hash> | entradas/<n>/previa (vídeo, com Range)
 *   POST entradas | revisoes/<id|hash>/feedback | revisoes/<id|hash>/decisoes
 * Feedback e decisão exigem identidade autenticada (`identificar`); sem ela, 403. A identidade nunca vem do corpo.
 */
export async function tratarReviewEsteira(
  s: ReviewEsteira, req: IncomingMessage, res: ServerResponse, path: string, json: Resposta, identificar: (req: IncomingMessage) => string | null,
): Promise<boolean> {
  if (!path.startsWith(rotasReviewEsteira.base + '/')) return false;
  const [canal, episodio, ...r] = path.slice(rotasReviewEsteira.base.length + 1).split('/').map(decodeURIComponent);
  try {
    if (!canal || !episodio) { json(404, { erro: 'Rota inexistente.' }); return true; }
    if (req.method === 'GET') {
      if (r.length === 1 && r[0] === 'fila') json(200, await s.fila(canal, episodio));
      else if (r.length === 2 && r[0] === 'revisoes') json(200, await s.abrir(canal, episodio, r[1]!));
      else if (r.length === 3 && r[0] === 'entradas' && r[2] === 'previa' && /^\d+$/.test(r[1]!)) await enviarPrevia(s, req, res, canal, episodio, Number(r[1]));
      else json(404, { erro: 'Rota inexistente.' });
      return true;
    }
    if (req.method === 'POST') {
      const corpo = await lerCorpo(req);
      if (r.length === 1 && r[0] === 'entradas') {
        const v = await s.registrarEntrada(canal, episodio, corpo);
        json(v.criada ? 201 : 200, v);
      } else if (r.length === 3 && r[0] === 'revisoes' && (r[2] === 'feedback' || r[2] === 'decisoes')) {
        const autor = identificar(req);
        if (!autor) { json(403, { erro: 'Identifique-se pelo Dashboard autenticado: nada é registrado em nome de ninguém.', codigo: 'IDENTIDADE_NAO_AUTENTICADA' }); return true; }
        if (r[2] === 'feedback') json(201, await s.comentar(canal, episodio, r[1]!, autor, corpo));
        else json(201, await s.decidir(canal, episodio, r[1]!, autor, corpo));
      } else json(404, { erro: 'Rota inexistente.' });
      return true;
    }
    json(405, { erro: 'Método não permitido.' });
    return true;
  } catch (e) {
    if (e instanceof RevisoesErro || e instanceof ReviewEsteiraErro) { json(e.status, { erro: e.message, ...(e.codigo ? { codigo: e.codigo } : {}), ...(e.extra ?? {}) }); return true; }
    if (e instanceof ArquivosErro || e instanceof MemoriaErro) { json((e as { status: number }).status, { erro: e.message }); return true; }
    if (e instanceof RequisicaoInvalida || e instanceof SyntaxError) { json(400, { erro: 'Requisição inválida.' }); return true; }
    throw e;
  }
}

async function enviarPrevia(s: ReviewEsteira, req: IncomingMessage, res: ServerResponse, canal: string, episodio: string, id: number): Promise<void> {
  const { caminho, bytes } = await s.arquivoVerificado(canal, episodio, id);
  const faixa = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
  let inicio = 0, fim = bytes - 1, status = 200;
  if (faixa && (faixa[1] || faixa[2])) {
    inicio = faixa[1] ? Number(faixa[1]) : Math.max(0, bytes - Number(faixa[2]));
    fim = faixa[1] && faixa[2] ? Math.min(Number(faixa[2]), bytes - 1) : bytes - 1;
    if (inicio > fim || inicio >= bytes) { res.writeHead(416, { 'content-range': `bytes */${bytes}` }); res.end(); return; }
    status = 206;
  }
  res.writeHead(status, {
    'content-type': 'video/mp4', 'content-length': fim - inicio + 1, 'accept-ranges': 'bytes', 'cache-control': 'private, no-store',
    ...(status === 206 ? { 'content-range': `bytes ${inicio}-${fim}/${bytes}` } : {}),
  });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(caminho, { start: inicio, end: fim }).on('error', () => res.destroy()).pipe(res);
}
