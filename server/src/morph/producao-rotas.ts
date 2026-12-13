import type { IncomingMessage } from 'node:http';
import { catalogoEtapas, rotasProducao } from '../../../shared/morph-producao.js';
import { lerCorpo } from '../http.js';
import { ArquivosErro } from './arquivos.js';
import { CanaisErro } from './canais.js';
import { DnaErro } from './dna.js';
import { ExecucaoErro } from './execucao.js';
import { formatoDaRota, ProducaoErro, type Producao } from './producao.js';

type Resposta = (status: number, dados: unknown) => void;

/**
 * Rotas do Production Studio sob /api/morph/producao. Nenhuma rota aprova portão sem `autor` e `confirmado: true`,
 * e nenhuma publica.
 */
export async function tratarProducao(prod: Producao, req: IncomingMessage, path: string, json: Resposta, identidade: (req: IncomingMessage) => string | null = () => null): Promise<boolean> {
  if (path !== rotasProducao.base && !path.startsWith(rotasProducao.base + '/')) return false;
  const p = path.slice(rotasProducao.base.length).split('/').filter(Boolean).map(decodeURIComponent);
  const get = req.method === 'GET', post = req.method === 'POST';
  try {
    if (get && p.length === 1 && p[0] === 'etapas-padrao') { json(200, { etapas: catalogoEtapas }); return true; }
    if (p[0] !== 'canais' || p.length < 3) return false;
    const canal = p[1]!;
    if (p[2] === 'esteiras' && p.length === 4) {
      if (get) { json(200, await prod.esteira(canal, formatoDaRota(p[3]!))); return true; }
      if (post) { json(200, await prod.salvarEsteira(canal, formatoDaRota(p[3]!), await lerCorpo(req))); return true; }
    }
    if (p[2] !== 'videos' || p.length < 4) return false;
    const video = p[3]!;
    if (post && p.length === 5 && p[4] === 'iniciar') { json(201, await prod.iniciar(canal, video, await lerCorpo(req))); return true; }
    if (get && p.length === 4) { json(200, await prod.estado(canal, video)); return true; }
    if (get && p.length === 5 && p[4] === 'manifesto') { json(200, await prod.manifesto(canal, video)); return true; }
    if (get && p.length === 5 && p[4] === 'historico') { json(200, { historico: prod.historico(video) }); return true; }
    if (post && p.length === 5 && p[4] === 'autopilot') { json(200, await prod.autopilot(canal, video)); return true; }
    if (post && p.length === 7 && p[4] === 'etapas') {
      const etapa = p[5]!;
      if (p[6] === 'rodar') { json(200, await prod.rodar(canal, video, etapa, await lerCorpo(req))); return true; }
      if (p[6] === 'concluir') { json(200, await prod.concluir(canal, video, etapa, await lerCorpo(req), identidade(req))); return true; }
      if (p[6] === 'aprovar') { json(201, await prod.aprovar(canal, video, etapa, await lerCorpo(req), identidade(req))); return true; }
    }
  } catch (erro) {
    if (erro instanceof ProducaoErro || erro instanceof DnaErro) { json(erro.status, { erro: erro.message, ...(erro.codigo ? { codigo: erro.codigo } : {}) }); return true; }
    if (erro instanceof CanaisErro || erro instanceof ExecucaoErro || erro instanceof ArquivosErro) { json(erro.status, { erro: erro.message }); return true; }
    throw erro;
  }
  return false;
}
