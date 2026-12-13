import type { IncomingMessage } from 'node:http';
import { lerCorpo } from '../http.js';
import { Conexoes, ConexoesErro, type ModeloEscolhido } from './conexoes.js';

export const rotasConexoes = { base: '/api/morph/conexoes' } as const;
type Resposta = (status: number, dados: unknown) => void;

/**
 * GET  /api/morph/conexoes | /provedores/<id>/modelos | /presets | /efetivo?canal=&etapa= | /execucoes/<id>
 * POST /testes | /presets | /presets/remover | /execucoes | /execucoes/<id>/limite
 * Devolve true quando tratou o pedido. Nunca devolve chave ou segredo.
 */
export async function tratarConexoes(s: Conexoes, req: IncomingMessage, path: string, busca: URLSearchParams, json: Resposta,
  encaminhar: (execucaoId: string) => ((i: ModeloEscolhido & { motivo: string; anterior: string }) => Promise<void>) | undefined = () => undefined): Promise<boolean> {
  if (path !== rotasConexoes.base && !path.startsWith(rotasConexoes.base + '/')) return false;
  const r = path.slice(rotasConexoes.base.length).split('/').filter(Boolean).map(decodeURIComponent);
  const rota = r.join('/');
  try {
    if (req.method === 'GET') {
      if (rota === '') json(200, s.status());
      else if (r[0] === 'provedores' && r[2] === 'modelos' && r.length === 3) json(200, s.modelos(r[1]!));
      else if (rota === 'presets') json(200, s.listarPresets());
      else if (rota === 'efetivo') json(200, s.resolver(busca.get('canal') ?? '', busca.get('etapa') ?? ''));
      else if (r[0] === 'execucoes' && r.length === 2) json(200, s.execucao(r[1]!));
      else json(404, { erro: 'Rota inexistente.' });
      return true;
    }
    if (req.method === 'POST') {
      const corpo = await lerCorpo(req);
      if (rota === 'testes') json(200, await s.testar(typeof corpo.provedor === 'string' ? corpo.provedor : undefined));
      else if (rota === 'presets') json(201, s.salvarPreset(corpo));
      else if (rota === 'presets/remover') json(200, s.removerPreset(corpo));
      else if (rota === 'execucoes') json(201, s.registrarEfetivo(String(corpo.execucaoId ?? ''), String(corpo.canal ?? ''), String(corpo.etapa ?? '')));
      else if (r[0] === 'execucoes' && r[2] === 'limite' && r.length === 3) json(201, await s.registrarLimiteDeUso(r[1]!, corpo.detalhe, encaminhar(r[1]!)));
      else json(404, { erro: 'Rota inexistente.' });
      return true;
    }
    json(405, { erro: 'Método não permitido.' });
    return true;
  } catch (e) {
    if (e instanceof ConexoesErro) { json(e.status, { erro: e.message, ...(e.codigo ? { codigo: e.codigo } : {}), ...(e.extra ?? {}) }); return true; }
    throw e;
  }
}
