import type { IncomingMessage } from 'node:http';
import { lerCorpo } from '../http.js';
import { Memoria, MemoriaErro } from './memoria.js';

export const rotasMemoria = { base: '/api/morph/memoria' } as const;
type Resposta = (status: number, dados: unknown) => void;

/**
 * GET  /api/morph/memoria/aprendizados?tipo=&canal=&producao=&estilo=&etapa=&inativos=1 | /aprendizados/<id> | /contexto | /promocoes?estado= | /indice
 * POST /aprendizados | /aprendizados/<id>/(editar|desativar|reativar|desfazer) | /promocoes | /promocoes/<id>/decisao | /decisoes-review | /indice
 * Devolve true quando tratou o pedido.
 */
export async function tratarMemoria(s: Memoria, req: IncomingMessage, path: string, busca: URLSearchParams, json: Resposta, identificar: (req: IncomingMessage) => string | null = () => null, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  if (path !== rotasMemoria.base && !path.startsWith(rotasMemoria.base + '/')) return false;
  const r = path.slice(rotasMemoria.base.length).split('/').filter(Boolean).map(decodeURIComponent);
  const escopoDaBusca = () => s.validarEscopo(Object.fromEntries(['tipo', 'canal', 'producao', 'estilo', 'etapa'].map(k => [k, busca.get(k) ?? undefined])));
  try {
    if (req.method === 'GET') {
      if (r[0] === 'aprendizados' && r.length === 1) {
        if (busca.get('tipo') === 'estilo' && !busca.get('canal') && busca.get('estilo')) {
          json(200, await s.listarFeedbackLab(busca.get('estilo')!, busca.get('inativos') === '1'));
        } else {
          json(200, await s.listar({ escopo: escopoDaBusca(), incluirInativos: busca.get('inativos') === '1' }));
        }
      }
      else if (r[0] === 'aprendizados' && r.length === 2) json(200, await s.obter(r[1]!));
      else if (r[0] === 'contexto' && r.length === 1) json(200, await s.contexto(Object.fromEntries(['canal', 'producao', 'estilo', 'etapa'].map(k => [k, busca.get(k) ?? undefined]))));
      else if (r[0] === 'promocoes' && r.length === 1) json(200, s.listarPromocoes(busca.get('estado') ?? undefined));
      else if (r[0] === 'indice' && r.length === 1) json(200, { caminho: 'MORPH.md', somenteLeitura: true, conteudo: await s.gerarIndice() });
      else json(404, { erro: 'Rota inexistente.' });
      return true;
    }
    if (req.method === 'POST') {
      const corpo = await lerCorpo(req);
      if (r[0] === 'aprendizados' && r.length === 1) json(201, await s.criar(corpo));
      else if (r[0] === 'aprendizados' && r.length === 3 && r[2] === 'editar') json(200, await s.editar(r[1]!, corpo));
      else if (r[0] === 'aprendizados' && r.length === 3 && r[2] === 'desativar') json(200, await s.desativar(r[1]!, corpo));
      else if (r[0] === 'aprendizados' && r.length === 3 && r[2] === 'reativar') json(200, await s.reativar(r[1]!, corpo));
      else if (r[0] === 'aprendizados' && r.length === 3 && r[2] === 'desfazer') json(200, await s.desfazer(r[1]!, corpo));
      else if (r[0] === 'promocoes' && r.length === 1) json(201, await s.solicitarPromocao(corpo, identificar(req)));
      else if (r[0] === 'promocoes' && r.length === 3 && r[2] === 'decisao') json(200, await s.decidirPromocao(r[1]!, corpo, identificar(req)));
      else if (r[0] === 'decisoes-review' && r.length === 1) {
        json(201, await s.registrarDecisaoReview({
          canal: String(corpo.canal ?? ''), producao: String(corpo.producao ?? ''), escolha: String(corpo.escolha ?? ''), revisaoId: String(corpo.revisaoId ?? ''),
          ...(typeof corpo.etapa === 'string' ? { etapa: corpo.etapa } : {}), ...(typeof corpo.hash === 'string' ? { hash: corpo.hash } : {}),
          ...(typeof corpo.autor === 'string' ? { autor: corpo.autor } : {}), ...(typeof corpo.chave === 'string' ? { chave: corpo.chave } : {}),
          comentarios: Array.isArray(corpo.comentarios) ? corpo.comentarios.filter((c): c is string => typeof c === 'string') : [],
        }));
      } else if (r[0] === 'indice' && r.length === 1) {
        // Criar o MORPH.md no TARS-BRAIN real é da migração (OCE-76): só com MORPH_INDICE_ESCRITA=1 e confirmação explícita.
        if (env.MORPH_INDICE_ESCRITA !== '1') json(403, { erro: 'A escrita do MORPH.md fica desligada até a migração (MORPH_INDICE_ESCRITA=1).', codigo: 'ESCRITA_DESLIGADA' });
        else if (corpo.confirmado !== true) json(400, { erro: 'Confirme com confirmado: true.', codigo: 'SEM_CONFIRMACAO' });
        else json(201, await s.escreverIndice());
      } else json(404, { erro: 'Rota inexistente.' });
      return true;
    }
    json(405, { erro: 'Método não permitido.' });
    return true;
  } catch (e) {
    if (e instanceof MemoriaErro) { json(e.status, { erro: e.message, ...(e.codigo ? { codigo: e.codigo } : {}), ...(e.extra ?? {}) }); return true; }
    throw e;
  }
}
