import type { IncomingMessage } from 'node:http';
import { rotasChat } from '../../../shared/morph-chat.js';
import { lerCorpo, RequisicaoInvalida } from '../http.js';
import { Chat, ChatErro } from './chat.js';
import { ExecucaoErro } from './execucao.js';
import { ConexoesErro } from './conexoes.js';

type Resposta = (status: number, dados: unknown) => void;

/**
 * GET  /api/morph/chat/estado | /conversas | /conversas/<id>
 * POST /api/morph/chat/conversas {titulo?} | /conversas/<id>/mensagens {texto, referencias[], confirmado: true} | /conversas/<id>/sincronizar
 * O contexto enviado nasce só de `referencias`; outros campos do corpo são ignorados. Devolve true quando tratou o pedido.
 */
export async function tratarChat(chat: Chat, req: IncomingMessage, path: string, json: Resposta): Promise<boolean> {
  if (path !== rotasChat.base && !path.startsWith(rotasChat.base + '/')) return false;
  const r = path.slice(rotasChat.base.length).split('/').filter(Boolean).map(decodeURIComponent);
  try {
    if (req.method === 'GET') {
      if (r.length === 1 && r[0] === 'estado') json(200, await chat.estado());
      else if (r.length === 1 && r[0] === 'conversas') json(200, { conversas: chat.listar() });
      else if (r.length === 2 && r[0] === 'conversas') json(200, chat.obter(r[1]!));
      else json(404, { erro: 'Rota inexistente.' });
      return true;
    }
    if (req.method === 'POST') {
      const corpo = await lerCorpo(req);
      if (r.length === 1 && r[0] === 'conversas') json(201, chat.criarConversa(corpo.titulo));
      else if (r.length === 3 && r[0] === 'conversas' && r[2] === 'mensagens') json(202, await chat.enviar(r[1]!, corpo));
      else if (r.length === 3 && r[0] === 'conversas' && r[2] === 'sincronizar') json(200, await chat.sincronizar(r[1]!));
      else json(404, { erro: 'Rota inexistente.' });
      return true;
    }
    json(405, { erro: 'Método não permitido.' });
  } catch (e) {
    if (e instanceof ChatErro) json(e.status, { erro: e.message, ...(e.codigo ? { codigo: e.codigo } : {}) });
    else if (e instanceof ExecucaoErro || e instanceof ConexoesErro) json(e.status, { erro: e.message });
    else if (e instanceof RequisicaoInvalida || e instanceof SyntaxError) json(400, { erro: 'Requisição inválida.' });
    else throw e;
  }
  return true;
}
