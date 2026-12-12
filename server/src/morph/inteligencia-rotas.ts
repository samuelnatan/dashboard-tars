import { rotasInteligencia } from '../../../shared/morph-inteligencia.js';
import { CanaisErro } from './canais.js';
import { InteligenciaErro, type Inteligencia } from './inteligencia.js';

type Resposta = (status: number, dados: unknown) => void;

/** Rotas do Channel Intelligence: todas GET e somente leitura. Devolve true quando tratou o pedido. */
export async function tratarInteligencia(intel: Inteligencia, metodo: string | undefined, path: string, busca: URLSearchParams, json: Resposta): Promise<boolean> {
  if (path !== rotasInteligencia.base && !path.startsWith(rotasInteligencia.base + '/')) return false;
  if (metodo !== 'GET') { json(405, { erro: 'O Channel Intelligence é somente leitura.' }); return true; }
  const p = path.slice(rotasInteligencia.base.length).split('/').filter(Boolean).map(decodeURIComponent);
  const atualizar = busca.get('atualizar') === '1';
  try {
    if (p.length === 1 && p[0] === 'orcamento') { json(200, intel.orcamento()); return true; }
    if (p.length === 1 && p[0] === 'plataformas') { json(200, { plataformas: intel.plataformas() }); return true; }
    if (p[0] === 'canais' && p.length === 3) {
      const id = p[1]!;
      if (p[2] === 'youtube') { json(200, await intel.resumo(id, atualizar)); return true; }
      if (p[2] === 'videos') { json(200, await intel.videos(id, atualizar, Number(busca.get('max') ?? 10))); return true; }
      if (p[2] === 'analytics') { json(200, await intel.analytics(id, atualizar, Number(busca.get('dias') ?? 28))); return true; }
      if (p[2] === 'calendario') { json(200, await intel.calendario(id)); return true; }
      if (p[2] === 'produtos') { json(200, await intel.produtos(id)); return true; }
      if (p[2] === 'concorrentes') { json(200, await intel.concorrentes(id, busca.get('consultar') === '1')); return true; }
    }
  } catch (erro) {
    if (erro instanceof CanaisErro || erro instanceof InteligenciaErro) { json(erro.status, { erro: erro.message }); return true; }
    throw erro;
  }
  return false;
}
