import type { IncomingMessage, ServerResponse } from 'node:http';
import { rotasRoteiro } from '../../../shared/morph-roteiro.js';
import { DnaErro } from './dna.js';
import { RoteiroErro, type Roteiros } from './roteiro.js';

type Resposta = (status: number, dados: unknown) => void;

/**
 * /api/morph/roteiros/<canal>/<episodio>
 *   GET  (metadados) | narrado | estrutura (texto markdown para o Document Reader) | skills | qa (último, do roteiro de agora)
 *   POST qa (avalia o roteiro narrado agora)
 * Nada aqui aprova portão: o QA é um sinal para a pessoa que aprova.
 */
export async function tratarRoteiros(s: Roteiros, req: IncomingMessage, res: ServerResponse, path: string, json: Resposta): Promise<boolean> {
  if (!path.startsWith(rotasRoteiro.base + '/')) return false;
  const [canal, episodio, ...r] = path.slice(rotasRoteiro.base.length + 1).split('/').map(decodeURIComponent);
  try {
    if (!canal || !episodio || r.length > 1) { json(404, { erro: 'Rota inexistente.' }); return true; }
    const sub = r[0];
    if (req.method === 'GET') {
      if (!sub) json(200, await s.abrir(canal, episodio));
      else if (sub === 'narrado' || sub === 'estrutura') {
        const { texto, sha256 } = await s.ler(canal, episodio, sub);
        res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'private, no-store', 'x-conteudo-sha256': sha256, 'x-content-type-options': 'nosniff' });
        res.end(texto);
      } else if (sub === 'skills') json(200, await s.skills.referencias(canal));
      else if (sub === 'qa') json(200, { qa: await s.ultimoQa(canal, episodio) });
      else json(404, { erro: 'Rota inexistente.' });
      return true;
    }
    if (req.method === 'POST' && sub === 'qa') { json(200, await s.qa(canal, episodio)); return true; }
    json(req.method === 'GET' || req.method === 'POST' ? 404 : 405, { erro: req.method === 'GET' || req.method === 'POST' ? 'Rota inexistente.' : 'Método não permitido.' });
    return true;
  } catch (e) {
    if (e instanceof RoteiroErro) { json(e.status, { erro: e.message, ...(e.codigo ? { codigo: e.codigo } : {}) }); return true; }
    if (e instanceof DnaErro) { json(e.status, { erro: e.message }); return true; }
    throw e;
  }
}
