import type { IncomingMessage } from 'node:http';
import { RevisoesErro, type Revisoes } from './revisoes.js';

export const rotasRevisoes = { base: '/api/morph/revisoes' } as const;
type Resposta = (status: number, dados: unknown) => void;

const LIMITE = 4_000_000;
async function corpoGrande(req: IncomingMessage): Promise<Record<string, unknown>> {
  const partes: Buffer[] = [];
  let bytes = 0;
  for await (const p of req) { bytes += p.length; if (bytes > LIMITE) throw new RevisoesErro(413, 'Corpo grande demais.'); partes.push(p); }
  const v = JSON.parse(Buffer.concat(partes).toString('utf8'));
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new RevisoesErro(400, 'Envie um objeto JSON.');
  return v as Record<string, unknown>;
}

/**
 * /api/morph/revisoes/<canal>/<episodio>/...
 *   GET  revisoes | revisoes/<id|hash> | comparar?a=&b= | verificacao | rascunho?autor=
 *   POST rascunho/autosave | rascunho/descartar | revisoes | revisoes/<id>/restaurar | revisoes/<id>/decisoes | revisoes/<id>/comentarios
 * Quem age é a identidade autenticada do Dashboard (mesmo mecanismo do Review Center), nunca um nome do corpo: sem ela as ações de
 * pessoa (rascunho, revisão manual, restauração, decisão, comentário) ficam fechadas (403). Um `autor` no corpo só vale se for a
 * própria identidade. Revisões de origem IA ou IMPORTACAO, feitas por agentes da esteira, podem levar o autor como proveniência
 * quando não há identidade: não carregam decisão nenhuma.
 * Devolve true quando tratou o pedido.
 */
function autorAutenticado(req: IncomingMessage, identificar: (req: IncomingMessage) => string | null, corpo: Record<string, unknown> | null, busca: URLSearchParams | null, obrigatoria = true): string | null {
  const id = identificar(req);
  if (!id) {
    if (obrigatoria) throw new RevisoesErro(403, 'Identifique-se pelo Dashboard autenticado: nada é registrado em nome de ninguém.', 'IDENTIDADE_NAO_AUTENTICADA');
    return null;
  }
  const informado = corpo?.autor ?? busca?.get('autor') ?? undefined;
  if (informado !== undefined && informado !== null && String(informado).toLowerCase() !== id.toLowerCase()) {
    throw new RevisoesErro(403, 'O autor informado não é o da identidade autenticada.', 'IDENTIDADE_DIVERGENTE');
  }
  return id;
}

export async function tratarRevisoes(s: Revisoes, req: IncomingMessage, path: string, busca: URLSearchParams, json: Resposta, identificar: (req: IncomingMessage) => string | null = () => null): Promise<boolean> {
  if (!path.startsWith(rotasRevisoes.base + '/')) return false;
  const [canal, episodio, ...resto] = path.slice(rotasRevisoes.base.length + 1).split('/').map(decodeURIComponent);
  try {
    if (!canal || !episodio) { json(404, { erro: 'Rota inexistente.' }); return true; }
    const r = resto.join('/');
    if (req.method === 'GET') {
      if (r === 'revisoes') json(200, await s.listar(canal, episodio));
      else if (r === 'comparar') json(200, await s.comparar(canal, episodio, busca.get('a') ?? '', busca.get('b') ?? ''));
      else if (r === 'verificacao') json(200, await s.verificar(canal, episodio));
      else if (r === 'rascunho') json(200, await s.recuperar(canal, episodio, autorAutenticado(req, identificar, null, busca)));
      else if (resto[0] === 'revisoes' && resto.length === 2) json(200, await s.abrir(canal, episodio, resto[1]!));
      else json(404, { erro: 'Rota inexistente.' });
      return true;
    }
    if (req.method === 'POST') {
      const corpo = await corpoGrande(req);
      const com = () => ({ ...corpo, autor: autorAutenticado(req, identificar, corpo, null) });
      if (r === 'rascunho/autosave') json(200, await s.autosave(canal, episodio, com()));
      else if (r === 'rascunho/descartar') json(200, s.descartarRascunho(canal, episodio, com().autor));
      else if (r === 'revisoes') {
        // Revisão manual é de uma pessoa; IA e importação vêm da esteira e levam o autor como proveniência.
        const id = autorAutenticado(req, identificar, corpo, null, corpo.origem === 'MANUAL' || corpo.origem === undefined);
        json(201, await s.salvarRevisao(canal, episodio, id ? { ...corpo, autor: id } : corpo));
      }
      else if (resto[0] === 'revisoes' && resto.length === 3 && resto[2] === 'restaurar') json(201, await s.restaurar(canal, episodio, resto[1]!, com()));
      else if (resto[0] === 'revisoes' && resto.length === 3 && resto[2] === 'decisoes') json(201, await s.decidir(canal, episodio, resto[1]!, com()));
      else if (resto[0] === 'revisoes' && resto.length === 3 && resto[2] === 'comentarios') json(201, await s.comentar(canal, episodio, resto[1]!, com()));
      else json(404, { erro: 'Rota inexistente.' });
      return true;
    }
    json(405, { erro: 'Método não permitido.' });
    return true;
  } catch (e) {
    if (e instanceof RevisoesErro) { json(e.status, { erro: e.message, ...(e.codigo ? { codigo: e.codigo } : {}), ...(e.extra ?? {}) }); return true; }
    if (e instanceof SyntaxError) { json(400, { erro: 'JSON inválido.' }); return true; }
    throw e;
  }
}
