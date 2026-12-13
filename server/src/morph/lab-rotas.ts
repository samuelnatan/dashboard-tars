import type { IncomingMessage } from 'node:http';
import { rotasLab } from '../../../shared/morph-lab.js';
import { lerCorpo, RequisicaoInvalida } from '../http.js';
import { BibliotecaErro } from './biblioteca/biblioteca.js';
import { ExecucaoErro } from './execucao.js';
import { LabErro, type StudioLab } from './lab.js';
import { MemoriaErro } from './memoria.js';
import { RevisoesErro } from './revisoes.js';

export { rotasLab };
type Resposta = (status: number, dados: unknown) => void;

const numeroVersao = (s: string): number => (/^\d+$/.test(s) ? Number(s) : NaN);

/**
 * Rotas do Studio Lab (OCE-65) sob `/api/morph/lab`:
 *   GET  /experimentos | /experimentos/<id> | /experimentos/<id>/versoes/<n>
 *        /experimentos/<id>/execucoes?versao=<n> | /experimentos/<id>/execucoes/<idExec>
 *        /experimentos/<id>/feedback | /saidas/<sha256> | /memoria?estilo=<id>&inativos=1
 *   POST /experimentos | /experimentos/<id>/versoes | /experimentos/<id>/versoes/<n>/(reproduzir|feedback|promover)
 *        /experimentos/<id>/execucoes/<idExec>/saidas
 * Promover ao catálogo exige identidade autenticada (`identificar`); sem ela, 403.
 */
export async function tratarLab(
  s: StudioLab, req: IncomingMessage, path: string, busca: URLSearchParams, json: Resposta,
  identificar: (req: IncomingMessage) => string | null = () => null,
): Promise<boolean> {
  if (path !== rotasLab.base && !path.startsWith(rotasLab.base + '/')) return false;
  const r = path.slice(rotasLab.base.length).split('/').filter(Boolean).map(decodeURIComponent);
  try {
    if (req.method === 'GET') {
      if (r.length === 1 && r[0] === 'experimentos') json(200, s.listarExperimentos());
      else if (r.length === 2 && r[0] === 'experimentos') json(200, await s.obterExperimento(r[1]!));
      else if (r.length === 4 && r[0] === 'experimentos' && r[2] === 'versoes') json(200, await s.obterVersao(r[1]!, numeroVersao(r[3]!)));
      else if (r.length === 3 && r[0] === 'experimentos' && r[2] === 'execucoes') {
        const v = busca.get('versao');
        json(200, s.listarExecucoes(r[1]!, v === null ? undefined : numeroVersao(v)));
      }
      else if (r.length === 4 && r[0] === 'experimentos' && r[2] === 'execucoes') json(200, s.obterExecucao(r[1]!, r[3]!));
      else if (r.length === 3 && r[0] === 'experimentos' && r[2] === 'feedback') json(200, s.listarFeedback(r[1]!));
      else if (r.length === 2 && r[0] === 'saidas') json(200, await s.lerSaidaPorHash(r[1]!));
      else if (r.length === 1 && r[0] === 'memoria') json(200, await s.memoriaDoEstilo(busca.get('estilo') ?? '', busca.get('inativos') === '1'));
      else json(404, { erro: 'Rota inexistente.' });
      return true;
    }
    if (req.method === 'POST') {
      const corpo = await lerCorpo(req);
      const id = identificar(req);
      if (r.length === 1 && r[0] === 'experimentos') json(201, await s.criarExperimento(corpo, id));
      else if (r.length === 3 && r[0] === 'experimentos' && r[2] === 'versoes') json(201, await s.criarVersao(r[1]!, corpo, id));
      else if (r.length === 5 && r[0] === 'experimentos' && r[2] === 'versoes' && r[4] === 'reproduzir') json(201, await s.reproduzir(r[1]!, numeroVersao(r[3]!), corpo, id));
      else if (r.length === 5 && r[0] === 'experimentos' && r[2] === 'versoes' && r[4] === 'feedback') json(201, await s.registrarFeedback(r[1]!, numeroVersao(r[3]!), corpo, id));
      else if (r.length === 5 && r[0] === 'experimentos' && r[2] === 'versoes' && r[4] === 'promover') json(201, await s.promover(r[1]!, numeroVersao(r[3]!), corpo, id));
      else if (r.length === 5 && r[0] === 'experimentos' && r[2] === 'execucoes' && r[4] === 'saidas') json(201, await s.registrarSaida(r[1]!, r[3]!, corpo, id));
      else json(404, { erro: 'Rota inexistente.' });
      return true;
    }
    json(405, { erro: 'Método não permitido.' });
    return true;
  } catch (e) {
    if (e instanceof LabErro || e instanceof MemoriaErro || e instanceof RevisoesErro) {
      json(e.status, { erro: e.message, ...(e.codigo ? { codigo: e.codigo } : {}), ...(e.extra ?? {}) });
      return true;
    }
    if (e instanceof ExecucaoErro || e instanceof BibliotecaErro) { json(e.status, { erro: e.message }); return true; }
    if (e instanceof RequisicaoInvalida || e instanceof SyntaxError) { json(400, { erro: 'Requisição inválida.' }); return true; }
    throw e;
  }
}
