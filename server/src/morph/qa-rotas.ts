import type { IncomingMessage } from 'node:http';
import { rotasQa } from '../../../shared/morph-qa.js';
import { lerCorpo } from '../http.js';
import { CanaisErro } from './canais.js';
import { ExecucaoErro } from './execucao.js';
import { QaErro, type Qa } from './qa.js';

type Resposta = (status: number, dados: unknown) => void;

/** Rotas do QA técnico e criativo sob /api/morph/qa. Nenhuma aprova portão, publica ou altera DNA. */
export async function tratarQa(qa: Qa, req: IncomingMessage, path: string, json: Resposta): Promise<boolean> {
  if (path !== rotasQa.base && !path.startsWith(rotasQa.base + '/')) return false;
  const p = path.slice(rotasQa.base.length).split('/').filter(Boolean).map(decodeURIComponent);
  const get = req.method === 'GET', post = req.method === 'POST';
  try {
    if (get && p.length === 1 && p[0] === 'skills') { json(200, qa.skills()); return true; }
    if (get && p.length === 3 && p[0] === 'videos' && p[2] === 'relatorios') { json(200, { relatorios: qa.relatorios(p[1]!) }); return true; }
    if (get && p.length === 2 && p[0] === 'relatorios') { json(200, qa.relatorio(p[1]!)); return true; }
    if (get && p.length === 3 && p[0] === 'relatorios' && p[2] === 'briefing') { json(200, qa.briefing(p[1]!)); return true; }
    if (post && p.length === 3 && p[0] === 'relatorios' && p[2] === 'parecer') { json(200, await qa.parecer(p[1]!, await lerCorpo(req))); return true; }
    if (post && p.length === 5 && p[0] === 'canais' && p[2] === 'videos' && p[4] === 'avaliar') {
      const corpo = await lerCorpo(req);
      json(201, await qa.iniciar({ canal: p[1]!, video: p[3]!, jobId: corpo.jobId, forcar: corpo.forcar === true }));
      return true;
    }
  } catch (erro) {
    if (erro instanceof QaErro) { json(erro.status, { erro: erro.message, ...(erro.codigo ? { codigo: erro.codigo } : {}) }); return true; }
    if (erro instanceof CanaisErro || erro instanceof ExecucaoErro) { json(erro.status, { erro: erro.message }); return true; }
    throw erro;
  }
  return false;
}
