import type { IncomingMessage } from 'node:http';
import { lerCorpo } from '../../http.js';
import { rotasBiblioteca } from '../../../../shared/morph-biblioteca.js';
import { BibliotecaErro, type BibliotecaCriativa } from './biblioteca.js';

type Resposta = (status: number, dados: unknown) => void;

/** Rotas da Creative Library. O id tem `:`; vem codificado na URL. Devolve true quando tratou o pedido. */
export async function tratarBiblioteca(b: BibliotecaCriativa, req: IncomingMessage, path: string, busca: URLSearchParams, json: Resposta): Promise<boolean> {
  if (path !== rotasBiblioteca.base && !path.startsWith(rotasBiblioteca.base + '/')) return false;
  const p = path.slice(rotasBiblioteca.base.length).split('/').filter(Boolean).map(decodeURIComponent);
  try {
    if (req.method === 'GET' && !p.length) {
      const f = Object.fromEntries(['tipo', 'estado', 'familia', 'formato', 'disponibilidade'].map(k => [k, busca.get(k) ?? undefined]));
      json(200, { itens: b.listar(f) }); return true;
    }
    if (req.method === 'GET' && p.length === 1 && p[0] === 'contagem') { json(200, b.contagem()); return true; }
    if (req.method === 'GET' && p.length === 1) { json(200, b.obter(p[0]!)); return true; }
    if (req.method === 'POST' && p.length === 2 && p[1] === 'estado') {
      const c = await lerCorpo(req);
      json(200, b.aplicarEstado(p[0]!, c.estado, c.detalhe, c.autor)); return true;
    }
  } catch (erro) {
    if (erro instanceof BibliotecaErro) { json(erro.status, { erro: erro.message }); return true; }
    throw erro;
  }
  return false;
}
