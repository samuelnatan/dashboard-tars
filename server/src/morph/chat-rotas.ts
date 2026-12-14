import type { IncomingMessage } from 'node:http';
import { rotasChat } from '../../../shared/morph-chat.js';
import { lerCorpo, RequisicaoInvalida } from '../http.js';
import { Chat, ChatErro } from './chat.js';
import { ExecucaoErro } from './execucao.js';
import { ConexoesErro } from './conexoes.js';

type Resposta = (status: number, dados: unknown) => void;

/**
 * GET  /api/morph/chat/estado | /conversas | /conversas/<id>
 * POST /api/morph/chat/conversas {titulo?} | /conversas/<id>/mensagens {texto, referencias[], operationId?} (rascunho, nada é enviado)
 *      | /conversas/<id>/mensagens/<mid>/aprovacao {hash, confirmado: true} (despacha uma única vez) | /conversas/<id>/sincronizar
 * Toda rota exige identidade autenticada em MORPH_APROVADORES.
 * O contexto enviado nasce só de `referencias`; outros campos do corpo são ignorados. Devolve true quando tratou o pedido.
 */
export async function tratarChat(chat: Chat, req: IncomingMessage, path: string, json: Resposta, identificar: (req: IncomingMessage) => string | null = () => null): Promise<boolean> {
  if (path !== rotasChat.base && !path.startsWith(rotasChat.base + '/')) return false;
  const r = path.slice(rotasChat.base.length).split('/').filter(Boolean).map(decodeURIComponent);
  try {
    // Falha fechada em TODAS as rotas (leitura e escrita): identidade autenticada na lista de aprovadores, antes de ler corpo ou tocar a porta.
    const identidade = chat.autorizar(identificar(req));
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
      else if (r.length === 3 && r[0] === 'conversas' && r[2] === 'mensagens') json(201, chat.rascunho(r[1]!, corpo, identidade));
      else if (r.length === 5 && r[0] === 'conversas' && r[2] === 'mensagens' && r[4] === 'aprovacao') json(202, await chat.aprovar(r[1]!, r[3]!, corpo, identidade));
      else if (r.length === 3 && r[0] === 'conversas' && r[2] === 'sincronizar') json(200, await chat.sincronizar(r[1]!));
      else json(404, { erro: 'Rota inexistente.' });
      return true;
    }
    json(405, { erro: 'Método não permitido.' });
  } catch (e) {
    req.resume(); // recusas antes de ler o corpo não deixam a conexão com dados pendentes
    if (e instanceof ChatErro) json(e.status, { erro: e.message, ...(e.codigo ? { codigo: e.codigo } : {}) });
    else if (e instanceof ExecucaoErro || e instanceof ConexoesErro) json(e.status, { erro: e.message });
    else if (e instanceof RequisicaoInvalida || e instanceof SyntaxError) json(400, { erro: 'Requisição inválida.' });
    else throw e;
  }
  return true;
}
