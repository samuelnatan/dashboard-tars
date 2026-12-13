import type { IncomingMessage } from 'node:http';
import { lerCorpo } from '../http.js';
import { CanaisErro } from './canais.js';
import { DnaErro, type DnaDosCanais } from './dna.js';
import { ExecucaoErro, validarPedido } from './execucao.js';

type Resposta = (status: number, dados: unknown) => void;

/**
 * Rotas do DNA: `/api/morph/canais/<id>/dna...`. Devolve true quando tratou o pedido. Nenhuma rota promove rascunho sem
 * `autor` e `confirmado: true`.
 */
export async function tratarDna(dna: DnaDosCanais, req: IncomingMessage, path: string, busca: URLSearchParams, json: Resposta): Promise<boolean> {
  const m = /^\/api\/morph\/canais\/([^/]+)\/dna(?:\/(.*))?$/.exec(path);
  if (!m) return false;
  const id = decodeURIComponent(m[1]!);
  const p = (m[2] ?? '').split('/').filter(Boolean).map(decodeURIComponent);
  try {
    const get = req.method === 'GET', post = req.method === 'POST';
    if (get && !p.length) { json(200, await dna.atual(id)); return true; }
    if (get && p[0] === 'etapas' && p.length === 1) { json(200, { etapas: dna.etapas() }); return true; }
    if (get && p[0] === 'etapas' && p[2] === 'compilar') {
      const v = busca.get('versao');
      json(200, await dna.compilar(id, p[1]!, v === null ? undefined : Number(v))); return true;
    }
    if (post && p[0] === 'etapas' && p[2] === 'executar') {
      const corpo = await lerCorpo(req);
      json(202, await dna.executarEtapa(id, p[1]!, validarPedido({ ...corpo, etapa: p[1] }))); return true;
    }
    if (get && p[0] === 'versoes' && p.length === 1) { json(200, await dna.versoes(id)); return true; }
    if (get && p[0] === 'versoes' && p.length === 2) { json(200, await dna.versao(id, Number(p[1]))); return true; }
    if (post && p[0] === 'versoes' && p.length === 1) { json(201, await dna.criarVersao(id, await lerCorpo(req))); return true; }
    if (get && p[0] === 'rascunhos' && p.length === 1) { json(200, { rascunhos: await dna.rascunhos(id) }); return true; }
    if (post && p[0] === 'rascunhos' && p.length === 1) { json(201, await dna.propor(id, await lerCorpo(req))); return true; }
    if (get && p[0] === 'rascunhos' && p.length === 2) { json(200, await dna.rascunho(id, p[1]!)); return true; }
    if (post && p[0] === 'rascunhos' && p[2] === 'aprovar') { json(201, await dna.aprovar(id, p[1]!, await lerCorpo(req))); return true; }
    if (post && p[0] === 'rascunhos' && p[2] === 'rejeitar') { json(200, await dna.rejeitar(id, p[1]!, await lerCorpo(req))); return true; }
    if (get && p[0] === 'usos') { json(200, { usos: dna.usos(id, busca.get('videoId') ?? undefined) }); return true; }
  } catch (erro) {
    if (erro instanceof DnaErro) { json(erro.status, { erro: erro.message, ...(erro.codigo ? { codigo: erro.codigo } : {}) }); return true; }
    if (erro instanceof CanaisErro || erro instanceof ExecucaoErro) { json(erro.status, { erro: erro.message }); return true; }
    throw erro;
  }
  return false;
}
